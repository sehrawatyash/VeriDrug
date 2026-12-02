from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.biology import Disease, Protein, Target
from app.models.chemistry import BioactivityMeasurement, Compound, Drug
from app.models.evidence import EvidenceRecord

router = APIRouter(prefix="/targets", tags=["Targets & Pharmacology"])


@router.get("")
async def list_targets(
    q: str = "",
    disease_id: int | None = None,
    min_tractability: float = 0.0,
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(Target, Protein, Disease)
        .outerjoin(Protein, Target.protein_id == Protein.id)
        .outerjoin(Disease, Target.disease_id == Disease.id)
    )
    if disease_id is not None:
        stmt = stmt.where(Target.disease_id == disease_id)
    if min_tractability > 0:
        stmt = stmt.where(Target.tractability_score >= min_tractability)
    if q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Target.symbol.ilike(pattern),
                Target.name.ilike(pattern),
                Target.chembl_target_id.ilike(pattern),
                Protein.uniprot_id.ilike(pattern),
            )
        )

    rows = (await db.execute(stmt.order_by(Target.id))).all()
    results = []
    for t, p, d in rows:
        tract = t.tractability_score or 0.5
        gen = t.genetic_association_score or 0.5
        priority = round(0.55 * gen + 0.45 * tract, 3)
        results.append({
            "id": t.id,
            "chembl_target_id": t.chembl_target_id,
            "symbol": t.symbol,
            "name": t.name,
            "target_type": t.target_type,
            "organism": t.organism,
            "disease_id": t.disease_id,
            "disease_name": d.name if d else None,
            "uniprot_id": p.uniprot_id if p else None,
            "sequence_length": p.sequence_length if p else 0,
            "pdb_ids": p.pdb_ids if p else [],
            "tractability_score": t.tractability_score,
            "genetic_association_score": t.genetic_association_score,
            "priority_score": priority,
            "validation_tier": t.validation_tier,
            "validation_evidence_summary": t.validation_evidence_summary,
            "mechanism_of_action": t.mechanism_of_action,
        })
    results.sort(key=lambda r: r["priority_score"], reverse=True)
    return results


@router.get("/pharmacology/drugs")
async def list_drugs(q: str = "", db: AsyncSession = Depends(get_db)):
    stmt = select(Drug, Compound).outerjoin(Compound, Drug.compound_id == Compound.id)
    if q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(or_(Drug.name.ilike(pattern), Drug.mechanism_of_action.ilike(pattern)))
    rows = (await db.execute(stmt.order_by(Drug.id))).all()
    return [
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
            "canonical_smiles": c.canonical_smiles if c else None,
            "molecular_weight": c.molecular_weight if c else None,
            "logp": c.logp if c else None,
        }
        for d, c in rows
    ]


@router.get("/{target_id}")
async def get_target_detail(target_id: int, db: AsyncSession = Depends(get_db)):
    row = (
        await db.execute(
            select(Target, Protein, Disease)
            .outerjoin(Protein, Target.protein_id == Protein.id)
            .outerjoin(Disease, Target.disease_id == Disease.id)
            .where(Target.id == target_id)
        )
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Target not found.")
    t, p, d = row

    bio_rows = (
        await db.execute(
            select(BioactivityMeasurement, Compound)
            .outerjoin(Compound, BioactivityMeasurement.compound_id == Compound.id)
            .where(BioactivityMeasurement.target_id == t.id)
            .limit(40)
        )
    ).all()
    ev_res = await db.execute(
        select(EvidenceRecord).where(EvidenceRecord.entity_type == "target", EvidenceRecord.entity_id == str(t.id))
    )

    return {
        "id": t.id,
        "chembl_target_id": t.chembl_target_id,
        "symbol": t.symbol,
        "name": t.name,
        "organism": t.organism,
        "disease_name": d.name if d else None,
        "uniprot_id": p.uniprot_id if p else None,
        "sequence": p.sequence if p else None,
        "sequence_length": p.sequence_length if p else 0,
        "function_summary": p.function_summary if p else None,
        "pdb_ids": p.pdb_ids if p else [],
        "tractability_score": t.tractability_score,
        "genetic_association_score": t.genetic_association_score,
        "validation_tier": t.validation_tier,
        "validation_evidence_summary": t.validation_evidence_summary,
        "mechanism_of_action": t.mechanism_of_action,
        "bioactivities": [
            {
                "id": b.id,
                "compound_chembl_id": b.compound_chembl_id,
                "compound_name": c.name if c else b.compound_chembl_id,
                "canonical_smiles": c.canonical_smiles if c else None,
                "standard_type": b.standard_type,
                "standard_value": b.standard_value,
                "standard_units": b.standard_units,
                "pchembl_value": b.pchembl_value,
                "activity_label": b.activity_label,
                "publication_ref": b.publication_ref,
                "publication_year": b.publication_year,
            }
            for b, c in bio_rows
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
