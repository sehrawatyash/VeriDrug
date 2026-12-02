from typing import Any, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.models.biology import (
    Disease,
    DiseaseGene,
    DiseasePathway,
    DiseaseSynonym,
    Gene,
    Pathway,
    Protein,
    Target,
)
from app.models.chemistry import BioactivityMeasurement, Compound, Drug
from app.models.evidence import EvidenceRecord
from app.services.seed_service import seed_baseline_scientific_data
from app.services.unfamiliar_disease_service import (
    investigate_unfamiliar_disease,
    save_reviewed_unfamiliar_disease,
)

router = APIRouter(prefix="/diseases", tags=["Diseases & Pathways"])


class UnfamiliarQueryRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=200)


class SaveUnfamiliarRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    mondo_id: Optional[str] = None
    doid_id: Optional[str] = None
    category: Optional[str] = None
    description: Optional[str] = None
    pathophysiology_summary: Optional[str] = None
    verification_status: str = "partial"
    synonyms: list[str] = Field(default_factory=list)
    proteins: list[dict[str, Any]] = Field(default_factory=list)
    pathways: list[dict[str, Any]] = Field(default_factory=list)
    raw_payload: Optional[dict[str, Any]] = None


@router.post("/unfamiliar/investigate")
async def investigate_unfamiliar(
    payload: UnfamiliarQueryRequest,
    db: AsyncSession = Depends(get_db),
):
    try:
        return await investigate_unfamiliar_disease(db, payload.query)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/unfamiliar/save")
async def save_unfamiliar(
    payload: SaveUnfamiliarRequest,
    db: AsyncSession = Depends(get_db),
):
    saved = await save_reviewed_unfamiliar_disease(db, payload.model_dump())
    return {"id": saved.id, "name": saved.name, "mondo_id": saved.mondo_id, "status": "saved"}


def _serialize_disease(d: Disease, synonyms: list[str] | None = None) -> dict:
    return {
        "id": d.id,
        "mondo_id": d.mondo_id,
        "doid_id": d.doid_id,
        "name": d.name,
        "canonical_name": d.canonical_name,
        "category": d.category,
        "description": d.description,
        "pathophysiology_summary": d.pathophysiology_summary,
        "epidemiology_notes": d.epidemiology_notes,
        "is_unfamiliar_reviewed": d.is_unfamiliar_reviewed,
        "verification_status": d.verification_status,
        "synonyms": synonyms if synonyms is not None else [s.synonym for s in (d.synonyms or [])],
        "retrieved_at": d.retrieved_at.isoformat(),
    }


@router.post("/seed-baseline")
async def seed_baseline(db: AsyncSession = Depends(get_db)):
    summary = await seed_baseline_scientific_data(db)
    return summary


@router.get("")
async def search_diseases(
    q: str = "",
    limit: int = 50,
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Disease).options(selectinload(Disease.synonyms))
    if q.strip():
        pattern = f"%{q.strip()}%"
        syn_subq = select(DiseaseSynonym.disease_id).where(DiseaseSynonym.synonym.ilike(pattern))
        stmt = stmt.where(
            or_(
                Disease.name.ilike(pattern),
                Disease.canonical_name.ilike(pattern),
                Disease.mondo_id.ilike(pattern),
                Disease.doid_id.ilike(pattern),
                Disease.id.in_(syn_subq),
            )
        )
    stmt = stmt.order_by(Disease.id).limit(min(limit, 100))
    res = await db.execute(stmt)
    return [_serialize_disease(d) for d in res.scalars().unique().all()]


@router.get("/pathways/all")
async def list_pathways(
    q: str = "",
    disease_id: int | None = None,
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Pathway)
    if disease_id is not None:
        pw_ids = select(DiseasePathway.pathway_id).where(DiseasePathway.disease_id == disease_id)
        stmt = stmt.where(Pathway.id.in_(pw_ids))
    if q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(or_(Pathway.name.ilike(pattern), Pathway.stable_id.ilike(pattern), Pathway.category.ilike(pattern)))
    res = await db.execute(stmt.order_by(Pathway.id))
    return [
        {
            "id": p.id,
            "stable_id": p.stable_id,
            "source_db": p.source_db,
            "name": p.name,
            "category": p.category,
            "description": p.description,
            "biochemical_steps": p.biochemical_steps or [],
        }
        for p in res.scalars().all()
    ]


@router.get("/{disease_id}")
async def get_disease(disease_id: int, db: AsyncSession = Depends(get_db)):
    res = await db.execute(
        select(Disease).options(selectinload(Disease.synonyms)).where(Disease.id == disease_id)
    )
    d = res.scalar_one_or_none()
    if not d:
        raise HTTPException(status_code=404, detail="Disease not found.")
    return _serialize_disease(d)


@router.get("/{disease_id}/workflow")
async def get_disease_workflow(disease_id: int, db: AsyncSession = Depends(get_db)):
    res = await db.execute(
        select(Disease).options(selectinload(Disease.synonyms)).where(Disease.id == disease_id)
    )
    disease = res.scalar_one_or_none()
    if not disease:
        raise HTTPException(status_code=404, detail="Disease not found.")

    # Pathways
    pw_rows = (
        await db.execute(
            select(Pathway, DiseasePathway)
            .join(DiseasePathway, Pathway.id == DiseasePathway.pathway_id)
            .where(DiseasePathway.disease_id == disease.id)
        )
    ).all()
    pathways = [
        {
            "id": pw.id,
            "stable_id": pw.stable_id,
            "source_db": pw.source_db,
            "name": pw.name,
            "category": pw.category,
            "description": pw.description,
            "biochemical_steps": pw.biochemical_steps or [],
            "evidence_category": dp.evidence_category,
            "source_ref": dp.source_ref,
        }
        for pw, dp in pw_rows
    ]

    # Genes
    gene_rows = (
        await db.execute(
            select(Gene, DiseaseGene)
            .join(DiseaseGene, Gene.id == DiseaseGene.gene_id)
            .where(DiseaseGene.disease_id == disease.id)
        )
    ).all()
    genes = [
        {
            "id": g.id,
            "symbol": g.symbol,
            "name": g.name,
            "organism": g.organism,
            "summary": g.summary,
            "association_score": dg.association_score,
            "evidence_category": dg.evidence_category,
            "source_ref": dg.source_ref,
        }
        for g, dg in gene_rows
    ]

    # Targets + Proteins
    tgt_rows = (
        await db.execute(
            select(Target, Protein)
            .outerjoin(Protein, Target.protein_id == Protein.id)
            .where(Target.disease_id == disease.id)
        )
    ).all()
    targets = []
    target_ids = []
    for t, p in tgt_rows:
        target_ids.append(t.id)
        targets.append({
            "id": t.id,
            "chembl_target_id": t.chembl_target_id,
            "symbol": t.symbol,
            "name": t.name,
            "organism": t.organism,
            "tractability_score": t.tractability_score,
            "genetic_association_score": t.genetic_association_score,
            "validation_tier": t.validation_tier,
            "validation_evidence_summary": t.validation_evidence_summary,
            "mechanism_of_action": t.mechanism_of_action,
            "uniprot_id": p.uniprot_id if p else None,
            "pdb_ids": p.pdb_ids if p else [],
            "sequence_length": p.sequence_length if p else 0,
        })

    # Compounds & Drugs linked via BioactivityMeasurement
    compounds = []
    drugs = []
    if target_ids:
        bio_rows = (
            await db.execute(
                select(BioactivityMeasurement, Compound)
                .join(Compound, BioactivityMeasurement.compound_id == Compound.id)
                .where(BioactivityMeasurement.target_id.in_(target_ids))
            )
        ).all()
        seen_comp_ids = set()
        for b, c in bio_rows:
            if c.id in seen_comp_ids:
                continue
            seen_comp_ids.add(c.id)
            compounds.append({
                "id": c.id,
                "chembl_id": c.chembl_id,
                "name": c.name,
                "canonical_smiles": c.canonical_smiles,
                "molecular_weight": c.molecular_weight,
                "logp": c.logp,
                "qed_score": c.qed_score,
                "pchembl_value": b.pchembl_value,
                "target_chembl_id": b.target_chembl_id,
                "activity_label": b.activity_label,
                "admet_composite_score": (c.admet_profile or {}).get("admet_composite_score"),
            })
            dr_res = await db.execute(select(Drug).where(Drug.compound_id == c.id))
            for dr in dr_res.scalars().all():
                drugs.append({
                    "id": dr.id,
                    "name": dr.name,
                    "chembl_id": dr.chembl_id,
                    "clinical_phase": dr.clinical_phase,
                    "approval_status": dr.approval_status,
                    "mechanism_of_action": dr.mechanism_of_action,
                })

    ev_res = await db.execute(
        select(EvidenceRecord).where(EvidenceRecord.entity_type == "disease", EvidenceRecord.entity_id == str(disease.id))
    )
    evidence = [
        {
            "id": e.id,
            "claim_text": e.claim_text,
            "source_name": e.source_name,
            "stable_identifier": e.stable_identifier,
            "evidence_category": e.evidence_category,
            "data_quality_flag": e.data_quality_flag,
        }
        for e in ev_res.scalars().all()
    ]

    return {
        "disease": _serialize_disease(disease),
        "pathways": pathways,
        "genes": genes,
        "targets": targets,
        "compounds": compounds,
        "drugs": drugs,
        "evidence": evidence,
    }
