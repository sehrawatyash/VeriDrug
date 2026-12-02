from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.historical import HistoricalAnswerKey, HistoricalEvaluationRun, HistoricalTBRecord
from app.services.historical_tb_service import (
    STRICT_CUTOFF,
    evaluate_historical_benchmark,
    ingest_historical_tb_corpus,
    query_historical_tb,
)

router = APIRouter(prefix="/historical-tb", tags=["Historical TB Evaluation (Cutoff <= 1999-12-31)"])


class HistoricalEvalRequest(BaseModel):
    benchmark_id: str = "tb_pre2000_firstline_targets"


@router.post("/ingest")
async def ingest_corpus(db: AsyncSession = Depends(get_db)):
    return await ingest_historical_tb_corpus(db)


@router.get("/status")
async def historical_status(db: AsyncSession = Depends(get_db)):
    all_rows = (await db.execute(select(HistoricalTBRecord))).scalars().all()
    if not all_rows:
        await ingest_historical_tb_corpus(db)
        all_rows = (await db.execute(select(HistoricalTBRecord))).scalars().all()

    permitted = [r for r in all_rows if r.is_permitted and r.publication_date <= STRICT_CUTOFF]
    excluded = [r for r in all_rows if not r.is_permitted or r.publication_date > STRICT_CUTOFF]

    benchmarks = (await db.execute(select(HistoricalAnswerKey.benchmark_id, HistoricalAnswerKey.question))).all()
    recent_runs = (
        await db.execute(select(HistoricalEvaluationRun).order_by(desc(HistoricalEvaluationRun.evaluated_at)).limit(10))
    ).scalars().all()

    return {
        "cutoff_date": STRICT_CUTOFF.isoformat(),
        "total_records": len(all_rows),
        "permitted_records": len(permitted),
        "excluded_post_cutoff_records": len(excluded),
        # Return only metadata keys & dates for audit transparency — never mix into retrieval answers
        "excluded_audit_summary": [
            {
                "record_key": r.record_key,
                "publication_date": r.publication_date.isoformat(),
                "exclusion_reason": r.exclusion_reason,
            }
            for r in excluded
        ],
        "benchmarks": [{"benchmark_id": b[0], "question": b[1]} for b in benchmarks],
        "recent_evaluations": [
            {
                "id": run.id,
                "benchmark_id": run.benchmark_id,
                "cutoff_date": run.cutoff_date.isoformat(),
                "factual_coverage": run.factual_coverage,
                "evidence_retrieval_rate": run.evidence_retrieval_rate,
                "excluded_post_cutoff_count": run.excluded_post_cutoff_count,
                "post_cutoff_leakage_detected": run.post_cutoff_leakage_detected,
                "evaluated_at": run.evaluated_at.isoformat(),
            }
            for run in recent_runs
        ],
    }


@router.get("/query")
async def query_historical(q: str = "", db: AsyncSession = Depends(get_db)):
    existing = (await db.execute(select(HistoricalTBRecord.id).limit(1))).scalar_one_or_none()
    if not existing:
        await ingest_historical_tb_corpus(db)
    return await query_historical_tb(db, q)


@router.post("/evaluate")
async def run_evaluation(payload: HistoricalEvalRequest, db: AsyncSession = Depends(get_db)):
    existing = (await db.execute(select(HistoricalTBRecord.id).limit(1))).scalar_one_or_none()
    if not existing:
        await ingest_historical_tb_corpus(db)
    try:
        return await evaluate_historical_benchmark(db, payload.benchmark_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
