from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import desc, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.chemistry import BioactivityMeasurement, Compound, Drug
from app.models.evidence import EvidenceRecord
from app.models.ml import Prediction
from app.schemas.workflow import (
    CandidateRankRequest,
    OptimiseRequest,
    SimilarityScreenRequest,
    SmilesAnalyzeRequest,
)
from app.services.chemistry_service import (
    compute_admet_profile,
    compute_rdkit_profile,
    generate_analogues,
    render_molecule_svg,
    tanimoto_similarity,
)
from app.services.ranking_service import score_and_rank_candidates

router = APIRouter(prefix="/compounds", tags=["Compounds & Chemistry"])


def _serialize_compound(c: Compound) -> dict:
    return {
        "id": c.id,
        "chembl_id": c.chembl_id,
        "pubchem_cid": c.pubchem_cid,
        "name": c.name,
        "canonical_smiles": c.canonical_smiles,
        "inchikey": c.inchikey,
        "molecular_formula": c.molecular_formula,
        "molecular_weight": c.molecular_weight,
        "logp": c.logp,
        "tpsa": c.tpsa,
        "hbd": c.hbd,
        "hba": c.hba,
        "rotatable_bonds": c.rotatable_bonds,
        "qed_score": c.qed_score,
        "scaffold_smiles": c.scaffold_smiles,
        "rdkit_descriptors": c.rdkit_descriptors or {},
        "admet_profile": c.admet_profile or {},
        "retrieved_at": c.retrieved_at.isoformat(),
    }


@router.get("")
async def list_compounds(
    q: str = "",
    limit: int = 50,
    offset: int = 0,
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Compound)
    if q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Compound.name.ilike(pattern),
                Compound.chembl_id.ilike(pattern),
                Compound.canonical_smiles.ilike(pattern),
                Compound.inchikey.ilike(pattern),
            )
        )
    stmt = stmt.order_by(Compound.id).offset(offset).limit(min(limit, 100))
    res = await db.execute(stmt)
    return [_serialize_compound(c) for c in res.scalars().all()]


@router.get("/{compound_id}")
async def get_compound_detail(compound_id: int, db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(Compound).where(Compound.id == compound_id))
    c = res.scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Compound not found.")

    drugs_res = await db.execute(select(Drug).where(Drug.compound_id == c.id))
    bio_res = await db.execute(
        select(BioactivityMeasurement)
        .where(BioactivityMeasurement.compound_id == c.id)
        .limit(30)
    )
    ev_res = await db.execute(
        select(EvidenceRecord)
        .where(EvidenceRecord.entity_type == "compound", EvidenceRecord.entity_id == str(c.id))
    )

    return {
        **_serialize_compound(c),
        "svg": render_molecule_svg(c.canonical_smiles),
        "drugs": [
            {
                "id": d.id,
                "name": d.name,
                "chembl_id": d.chembl_id,
                "clinical_phase": d.clinical_phase,
                "approval_status": d.approval_status,
                "mechanism_of_action": d.mechanism_of_action,
                "indications": d.indications or [],
                "pharmacology_summary": d.pharmacology_summary,
                "pharmacokinetics": d.pharmacokinetics or {},
            }
            for d in drugs_res.scalars().all()
        ],
        "bioactivities": [
            {
                "id": b.id,
                "target_chembl_id": b.target_chembl_id,
                "protein_uniprot_id": b.protein_uniprot_id,
                "assay_chembl_id": b.assay_chembl_id,
                "standard_type": b.standard_type,
                "standard_relation": b.standard_relation,
                "standard_value": b.standard_value,
                "standard_units": b.standard_units,
                "pchembl_value": b.pchembl_value,
                "activity_label": b.activity_label,
                "publication_ref": b.publication_ref,
                "publication_year": b.publication_year,
            }
            for b in bio_res.scalars().all()
        ],
        "evidence": [
            {
                "id": e.id,
                "claim_text": e.claim_text,
                "source_name": e.source_name,
                "stable_identifier": e.stable_identifier,
                "evidence_category": e.evidence_category,
                "data_quality_flag": e.data_quality_flag,
            }
            for e in ev_res.scalars().all()
        ],
    }


@router.get("/{compound_id}/svg")
async def get_compound_svg(compound_id: int, db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(Compound).where(Compound.id == compound_id))
    c = res.scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Compound not found.")
    svg = render_molecule_svg(c.canonical_smiles)
    return Response(content=svg, media_type="image/svg+xml")


@router.post("/analyze")
async def analyze_smiles(payload: SmilesAnalyzeRequest):
    try:
        profile = compute_rdkit_profile(payload.smiles)
        admet = compute_admet_profile(payload.smiles)
        svg = render_molecule_svg(profile["canonical_smiles"])
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    return {
        "name": payload.name or "Query Molecule",
        "rdkit_descriptors": profile,
        "admet_profile": admet,
        "svg": svg,
        "evidence_category": "computational_prediction",
    }


@router.post("/similarity-screen")
async def similarity_screen(
    payload: SimilarityScreenRequest,
    db: AsyncSession = Depends(get_db),
):
    try:
        query_profile = compute_rdkit_profile(payload.query_smiles)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    res = await db.execute(select(Compound))
    hits = []
    for c in res.scalars().all():
        if payload.max_mw is not None and (c.molecular_weight or 0) > payload.max_mw:
            continue
        if payload.max_logp is not None and (c.logp or 0) > payload.max_logp:
            continue
        if payload.lipinski_only and c.rdkit_descriptors:
            if not c.rdkit_descriptors.get("lipinski_pass", True):
                continue
        sim = tanimoto_similarity(query_profile["canonical_smiles"], c.canonical_smiles)
        if sim >= payload.min_tanimoto:
            hits.append({
                **_serialize_compound(c),
                "tanimoto_similarity": sim,
                "svg": render_molecule_svg(c.canonical_smiles, width=220, height=150),
            })

    hits.sort(key=lambda h: h["tanimoto_similarity"], reverse=True)
    return {
        "query_canonical_smiles": query_profile["canonical_smiles"],
        "query_scaffold": query_profile["scaffold_smiles"],
        "total_hits": len(hits),
        "hits": hits,
    }


@router.post("/optimise")
async def optimise_molecule(payload: OptimiseRequest):
    try:
        parent = compute_rdkit_profile(payload.smiles)
        parent_admet = compute_admet_profile(payload.smiles)
        parent_svg = render_molecule_svg(parent["canonical_smiles"], width=280, height=190)
        analogues = generate_analogues(payload.smiles)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    return {
        "parent": {
            **parent,
            "admet_composite_score": parent_admet["admet_composite_score"],
            "svg": parent_svg,
        },
        "analogues": analogues,
        "disclaimer": (
            "Generated analogues use deterministic RDKit medicinal chemistry transforms. "
            "Synthetic feasibility, binding affinity, and metabolic stability require experimental verification."
        ),
    }


@router.post("/admet")
async def evaluate_admet(payload: SmilesAnalyzeRequest):
    try:
        admet = compute_admet_profile(payload.smiles)
        profile = compute_rdkit_profile(payload.smiles)
        svg = render_molecule_svg(profile["canonical_smiles"], width=260, height=180)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    return {
        "name": payload.name or "Query Compound",
        "rdkit_descriptors": profile,
        "admet": admet,
        "svg": svg,
    }


@router.post("/rank")
async def rank_candidates(
    payload: CandidateRankRequest,
    db: AsyncSession = Depends(get_db),
):
    candidate_dicts: list[dict] = []

    if payload.candidates:
        for item in payload.candidates:
            try:
                prof = compute_rdkit_profile(item.smiles)
                admet = compute_admet_profile(item.smiles)
            except ValueError as exc:
                raise HTTPException(status_code=422, detail=f"Invalid SMILES for {item.name}: {exc}") from exc
            candidate_dicts.append({
                "candidate_id": item.candidate_id,
                "name": item.name,
                "smiles": prof["canonical_smiles"],
                "qed_score": prof["qed_score"],
                "admet_score": admet["admet_composite_score"],
                "lipinski_pass": prof["lipinski_pass"],
                "dti_probability": item.dti_probability,
                "pchembl_value": item.pchembl_value,
                "target_validation_score": item.target_validation_score or 0.65,
            })
    else:
        # Rank compounds from repository combined with their latest bioactivity or DTI prediction
        comp_res = await db.execute(select(Compound).order_by(Compound.id).limit(30))
        compounds = comp_res.scalars().all()
        for c in compounds:
            bio_res = await db.execute(
                select(BioactivityMeasurement)
                .where(BioactivityMeasurement.compound_id == c.id, BioactivityMeasurement.pchembl_value.is_not(None))
                .order_by(desc(BioactivityMeasurement.pchembl_value))
                .limit(1)
            )
            top_bio = bio_res.scalar_one_or_none()

            pred_res = await db.execute(
                select(Prediction)
                .where(Prediction.compound_id == c.id)
                .order_by(desc(Prediction.created_at))
                .limit(1)
            )
            top_pred = pred_res.scalar_one_or_none()

            admet_score = (c.admet_profile or {}).get("admet_composite_score")
            if admet_score is None:
                admet_score = compute_admet_profile(c.canonical_smiles)["admet_composite_score"]

            candidate_dicts.append({
                "candidate_id": c.id,
                "chembl_id": c.chembl_id,
                "name": c.name,
                "smiles": c.canonical_smiles,
                "qed_score": c.qed_score,
                "admet_score": admet_score,
                "lipinski_pass": (c.rdkit_descriptors or {}).get("lipinski_pass", True),
                "pchembl_value": top_bio.pchembl_value if top_bio else None,
                "dti_probability": (
                    top_pred.calibrated_probability or top_pred.raw_score
                    if top_pred
                    else None
                ),
                "target_validation_score": 0.82 if top_bio else 0.55,
            })

    ranked = score_and_rank_candidates(candidate_dicts, weights=payload.weights)
    return {
        "weights": payload.weights
        or {
            "potency_or_dti": 0.40,
            "qed_druglikeness": 0.25,
            "admet_safety": 0.25,
            "target_validation": 0.10,
        },
        "total_candidates": len(ranked),
        "ranked_candidates": ranked,
    }
