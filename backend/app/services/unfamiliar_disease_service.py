import asyncio
from datetime import datetime, timezone
from typing import Any
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.biology import Disease, DiseaseSynonym, Gene, Pathway, Protein, Target, DiseasePathway
from app.models.evidence import EvidenceRecord, KnowledgeEdge
from app.services.connectors.scientific_clients import (
    search_chembl_molecules,
    search_ols4_disease,
    search_reactome_pathways,
    search_uniprot_proteins,
)


async def investigate_unfamiliar_disease(db: AsyncSession, query: str) -> dict[str, Any]:
    """
    1. Detect whether the query matches a local disease or synonym.
    2. If absent locally, query permitted external sources (OLS4 MONDO/DOID, UniProtKB, ChEMBL, Reactome).
    3. Separate verified facts from missing information and hypotheses without inventing content.
    """
    clean_q = query.strip()
    if not clean_q:
        raise ValueError("Disease query cannot be empty.")

    pattern = f"%{clean_q}%"
    syn_subq = select(DiseaseSynonym.disease_id).where(DiseaseSynonym.synonym.ilike(pattern))
    local_res = await db.execute(
        select(Disease)
        .options(selectinload(Disease.synonyms))
        .where(
            or_(
                Disease.name.ilike(pattern),
                Disease.canonical_name.ilike(pattern),
                Disease.mondo_id.ilike(pattern),
                Disease.id.in_(syn_subq),
            )
        )
    )
    local_matches = local_res.scalars().unique().all()

    if local_matches:
        matched = local_matches[0]
        is_synonym = clean_q.lower() not in matched.name.lower()
        return {
            "query": clean_q,
            "resolution_status": "synonym_resolved_locally" if is_synonym else "found_in_local_repository",
            "is_unfamiliar": False,
            "local_match": {
                "id": matched.id,
                "name": matched.name,
                "mondo_id": matched.mondo_id,
                "doid_id": matched.doid_id,
                "synonyms": [s.synonym for s in matched.synonyms],
                "description": matched.description,
            },
            "verified_facts": [
                {
                    "claim": f"Resolved '{clean_q}' to local verified disease '{matched.name}' ({matched.mondo_id}).",
                    "source": "Local Repository (MONDO/DOID)",
                    "evidence_category": "literature_supported",
                }
            ],
            "hypotheses": [],
            "missing_information": [],
            "external_sources_queried": [],
        }

    # Absent from local repository -> query external permitted sources concurrently
    ols_res, uniprot_res, chembl_res, reactome_res = await asyncio.gather(
        search_ols4_disease(clean_q),
        search_uniprot_proteins(clean_q, limit=5),
        search_chembl_molecules(clean_q, limit=5),
        search_reactome_pathways(clean_q),
    )

    verified_facts: list[dict[str, Any]] = []
    missing_information: list[str] = []
    hypotheses: list[dict[str, Any]] = []

    ontology_terms = ols_res.get("terms", [])
    if ontology_terms:
        top = ontology_terms[0]
        verified_facts.append({
            "claim": f"Ontology identity: {top.get('label')} ({top.get('obo_id') or top.get('iri')}).",
            "source": ols_res["source"],
            "stable_identifier": top.get("obo_id") or top.get("iri"),
            "evidence_category": "literature_supported",
            "retrieved_at": ols_res.get("retrieved_at"),
        })
    else:
        missing_information.append(
            f"No MONDO/DOID ontology match returned for '{clean_q}' (OLS4 status: {ols_res.get('status')})."
        )

    proteins = uniprot_res.get("proteins", [])
    if proteins:
        for p in proteins[:4]:
            verified_facts.append({
                "claim": f"Reviewed protein entry {p['gene_symbol']} ({p['uniprot_id']}, {p['organism']}, {p['sequence_length']} aa).",
                "source": "UniProtKB",
                "stable_identifier": p["uniprot_id"],
                "evidence_category": "literature_supported",
                "retrieved_at": uniprot_res.get("retrieved_at"),
            })
    else:
        missing_information.append(f"No reviewed UniProtKB proteins returned for keyword '{clean_q}'.")

    pathways = reactome_res.get("pathways", [])
    if pathways:
        for pw in pathways[:4]:
            verified_facts.append({
                "claim": f"Pathway candidate {pw.get('name')} ({pw.get('stable_id')}).",
                "source": "Reactome",
                "stable_identifier": pw.get("stable_id"),
                "evidence_category": "literature_supported",
                "retrieved_at": reactome_res.get("retrieved_at"),
            })
    else:
        missing_information.append(
            f"Reactome pathways unavailable or empty ({reactome_res.get('error') or 'no hits'}). Do not infer biochemical cascade without manual curation."
        )

    molecules = chembl_res.get("molecules", [])
    if not molecules:
        missing_information.append(f"No ChEMBL molecules matched keyword '{clean_q}'.")

    if proteins and not molecules:
        hypotheses.append({
            "claim": (
                f"Retrieved proteins ({', '.join(p['uniprot_id'] for p in proteins[:3])}) can be screened "
                "computationally via VeriDrug's XGBoost DTI pipeline, though no direct disease-drug link is confirmed yet."
            ),
            "evidence_category": "ai_hypothesis",
        })

    return {
        "query": clean_q,
        "resolution_status": "external_investigation_completed",
        "is_unfamiliar": True,
        "note": "Absent from local repository; absence of local records does not imply absence of scientific literature.",
        "ontology_candidates": ontology_terms,
        "protein_candidates": proteins,
        "pathway_candidates": pathways,
        "molecule_candidates": molecules,
        "verified_facts": verified_facts,
        "hypotheses": hypotheses,
        "missing_information": missing_information,
        "external_sources_queried": [
            {"source": ols_res["source"], "status": ols_res["status"], "error": ols_res.get("error")},
            {"source": uniprot_res["source"], "status": uniprot_res["status"], "error": uniprot_res.get("error")},
            {"source": reactome_res["source"], "status": reactome_res["status"], "error": reactome_res.get("error")},
            {"source": chembl_res["source"], "status": chembl_res["status"], "error": chembl_res.get("error")},
        ],
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
    }


async def save_reviewed_unfamiliar_disease(
    db: AsyncSession,
    payload: dict[str, Any],
) -> Disease:
    """Persist a researcher-reviewed unfamiliar disease profile with provenance."""
    mondo_id = payload.get("mondo_id")
    if mondo_id:
        existing = (await db.execute(select(Disease).where(Disease.mondo_id == mondo_id))).scalar_one_or_none()
        if existing:
            return existing

    name = payload["name"].strip()
    d = Disease(
        mondo_id=mondo_id,
        doid_id=payload.get("doid_id"),
        name=name,
        canonical_name=name.lower(),
        category=payload.get("category") or "Reviewed Unfamiliar Disease",
        description=payload.get("description") or "Researcher-reviewed external disease profile.",
        pathophysiology_summary=payload.get("pathophysiology_summary") or "Insufficient verified local pathophysiology; see external references.",
        is_unfamiliar_reviewed=True,
        verification_status=payload.get("verification_status") or "partial",
        raw_payload=payload.get("raw_payload"),
    )
    db.add(d)
    await db.flush()

    for syn in payload.get("synonyms", [])[:15]:
        if syn and syn.strip():
            db.add(DiseaseSynonym(disease_id=d.id, synonym=syn.strip(), synonym_type="external", source_db="OLS4"))

    for prot_data in payload.get("proteins", [])[:5]:
        acc = prot_data.get("uniprot_id")
        if not acc:
            continue
        prot = (await db.execute(select(Protein).where(Protein.uniprot_id == acc))).scalar_one_or_none()
        if not prot:
            sym = prot_data.get("gene_symbol") or acc
            gene = (await db.execute(select(Gene).where(Gene.symbol == sym))).scalar_one_or_none()
            if not gene:
                gene = Gene(symbol=sym, name=prot_data.get("name") or sym, organism=prot_data.get("organism") or "Homo sapiens")
                db.add(gene)
                await db.flush()
            prot = Protein(
                uniprot_id=acc,
                gene_id=gene.id,
                name=prot_data.get("name") or acc,
                organism=prot_data.get("organism") or "Homo sapiens",
                sequence=prot_data.get("sequence") or "",
                sequence_length=int(prot_data.get("sequence_length") or 0),
                pdb_ids=prot_data.get("pdb_ids") or [],
            )
            db.add(prot)
            await db.flush()

        tgt = Target(
            protein_id=prot.id,
            disease_id=d.id,
            symbol=prot_data.get("gene_symbol") or acc,
            name=prot_data.get("name") or acc,
            organism=prot_data.get("organism") or "Homo sapiens",
            validation_tier="literature_supported",
            validation_evidence_summary="Imported from UniProtKB during unfamiliar disease review.",
        )
        db.add(tgt)
        db.add(KnowledgeEdge(
            source_node_type="disease",
            source_node_key=mondo_id or d.canonical_name,
            source_label=d.name,
            target_node_type="protein",
            target_node_key=acc,
            target_label=f"{prot_data.get('gene_symbol') or acc} ({acc})",
            relation_type="CANDIDATE_PROTEIN",
            evidence_category="literature_supported",
            is_experimental=False,
            confidence_note="Imported via unfamiliar disease investigation",
            source_ref="UniProtKB",
            stable_identifier=acc,
        ))

    for pw_data in payload.get("pathways", [])[:5]:
        sid = pw_data.get("stable_id")
        if not sid:
            continue
        pw = (await db.execute(select(Pathway).where(Pathway.stable_id == sid))).scalar_one_or_none()
        if not pw:
            pw = Pathway(
                stable_id=sid,
                source_db="Reactome",
                name=pw_data.get("name") or sid,
                description="Retrieved from Reactome ContentService.",
            )
            db.add(pw)
            await db.flush()
        db.add(DiseasePathway(disease_id=d.id, pathway_id=pw.id, evidence_category="literature_supported", source_ref=f"Reactome:{sid}"))

    db.add(EvidenceRecord(
        entity_type="disease",
        entity_id=str(d.id),
        claim_text=f"Reviewed unfamiliar disease profile saved for {d.name} ({mondo_id or 'no MONDO ID'}).",
        source_name="OLS4 / UniProtKB / Reactome",
        stable_identifier=mondo_id or d.canonical_name,
        evidence_category="literature_supported",
        data_quality_flag="researcher_reviewed",
    ))

    await db.commit()
    await db.refresh(d)
    return d
