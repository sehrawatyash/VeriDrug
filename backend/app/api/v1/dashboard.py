from fastapi import APIRouter, Depends
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.biology import Disease, Gene, Pathway, Protein, Target
from app.models.chemistry import BioactivityMeasurement, Compound, Drug
from app.models.evidence import EvidenceRecord, KnowledgeEdge, ScientificSource
from app.models.historical import HistoricalEvaluationRun, HistoricalTBRecord
from app.models.ml import EvaluationRun, ModelVersion, Prediction
from app.models.project import ResearchProject

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/summary")
async def get_dashboard_summary(db: AsyncSession = Depends(get_db)):
    counts = {
        "projects": (await db.execute(select(func.count(ResearchProject.id)))).scalar_one(),
        "diseases": (await db.execute(select(func.count(Disease.id)))).scalar_one(),
        "genes": (await db.execute(select(func.count(Gene.id)))).scalar_one(),
        "proteins": (await db.execute(select(func.count(Protein.id)))).scalar_one(),
        "pathways": (await db.execute(select(func.count(Pathway.id)))).scalar_one(),
        "targets": (await db.execute(select(func.count(Target.id)))).scalar_one(),
        "compounds": (await db.execute(select(func.count(Compound.id)))).scalar_one(),
        "drugs": (await db.execute(select(func.count(Drug.id)))).scalar_one(),
        "bioactivity_measurements": (await db.execute(select(func.count(BioactivityMeasurement.id)))).scalar_one(),
        "knowledge_edges": (await db.execute(select(func.count(KnowledgeEdge.id)))).scalar_one(),
        "predictions": (await db.execute(select(func.count(Prediction.id)))).scalar_one(),
        "sources": (await db.execute(select(func.count(ScientificSource.id)))).scalar_one(),
        "historical_tb_records": (await db.execute(select(func.count(HistoricalTBRecord.id)))).scalar_one(),
    }

    recent_projects_res = await db.execute(
        select(ResearchProject).order_by(desc(ResearchProject.updated_at)).limit(5)
    )
    recent_projects = [
        {
            "id": p.id,
            "title": p.title,
            "disease_id": p.disease_id,
            "status": p.status,
            "current_stage": p.current_stage,
            "workflow_state": p.workflow_state,
            "updated_at": p.updated_at.isoformat(),
        }
        for p in recent_projects_res.scalars().all()
    ]

    recent_predictions_res = await db.execute(
        select(Prediction).order_by(desc(Prediction.created_at)).limit(6)
    )
    recent_predictions = [
        {
            "id": pred.id,
            "smiles": pred.smiles,
            "target_name": pred.target_name,
            "protein_uniprot_id": pred.protein_uniprot_id,
            "raw_score": pred.raw_score,
            "calibrated_probability": pred.calibrated_probability,
            "predicted_pchembl": pred.predicted_pchembl,
            "decision_label": pred.decision_label,
            "applicability_domain_similarity": pred.applicability_domain_similarity,
            "created_at": pred.created_at.isoformat(),
        }
        for pred in recent_predictions_res.scalars().all()
    ]

    eval_rows = (
        await db.execute(
            select(EvaluationRun, ModelVersion)
            .join(ModelVersion, EvaluationRun.model_version_id == ModelVersion.id)
            .order_by(desc(EvaluationRun.evaluated_at))
            .limit(6)
        )
    ).all()
    model_summaries = [
        {
            "model_id": mv.id,
            "name": mv.name,
            "model_type": mv.model_type,
            "version": mv.version,
            "task_type": mv.task_type,
            "split_strategy": ev.split_strategy,
            "dataset_size": ev.dataset_size,
            "metrics": ev.metrics,
            "evaluated_at": ev.evaluated_at.isoformat(),
        }
        for ev, mv in eval_rows
    ]

    ev_cat_rows = (
        await db.execute(
            select(EvidenceRecord.evidence_category, func.count(EvidenceRecord.id))
            .group_by(EvidenceRecord.evidence_category)
        )
    ).all()
    evidence_breakdown = {cat: cnt for cat, cnt in ev_cat_rows}

    hist_eval_res = await db.execute(
        select(HistoricalEvaluationRun).order_by(desc(HistoricalEvaluationRun.evaluated_at)).limit(1)
    )
    latest_hist = hist_eval_res.scalar_one_or_none()

    return {
        "counts": counts,
        "recent_projects": recent_projects,
        "recent_predictions": recent_predictions,
        "model_summaries": model_summaries,
        "evidence_breakdown": evidence_breakdown,
        "latest_historical_eval": (
            {
                "cutoff_date": latest_hist.cutoff_date.isoformat(),
                "factual_coverage": latest_hist.factual_coverage,
                "evidence_retrieval_rate": latest_hist.evidence_retrieval_rate,
                "excluded_post_cutoff_count": latest_hist.excluded_post_cutoff_count,
                "post_cutoff_leakage_detected": latest_hist.post_cutoff_leakage_detected,
            }
            if latest_hist
            else None
        ),
        "research_disclaimer": (
            "VeriDrug is a computational pharmaceutical research-support platform. "
            "Predictions and automated syntheses are not clinical, diagnostic, or regulatory guidance."
        ),
    }
