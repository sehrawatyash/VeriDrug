from datetime import datetime, timezone
from typing import Any, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import BASE_DIR
from app.core.database import get_db
from app.models.evidence import EvidenceRecord, ScientificSource
from app.services.connectors.scientific_clients import probe_source_connectivity
from app.services.seed_service import ensure_scientific_sources

router = APIRouter(prefix="/sources", tags=["Sources & Provenance"])


class EvidenceCreate(BaseModel):
    entity_type: str
    entity_id: str
    claim_text: str = Field(..., min_length=5)
    source_name: str
    stable_identifier: str
    evidence_category: str
    measurement_value: Optional[str] = None
    measurement_units: Optional[str] = None


@router.get("")
async def list_sources(db: AsyncSession = Depends(get_db)):
    await ensure_scientific_sources(db)
    await db.commit()
    res = await db.execute(select(ScientificSource).order_by(ScientificSource.id))
    sources = res.scalars().all()

    raw_dir = BASE_DIR / "data" / "raw"
    processed_dir = BASE_DIR / "data" / "processed"
    raw_files = sorted([p.name for p in raw_dir.glob("*") if p.is_file()]) if raw_dir.exists() else []
    processed_files = sorted([p.name for p in processed_dir.glob("*") if p.is_file()]) if processed_dir.exists() else []

    return {
        "sources": [
            {
                "id": s.id,
                "key": s.key,
                "name": s.name,
                "base_url": s.base_url,
                "license_name": s.license_name,
                "license_url": s.license_url,
                "historical_coverage": s.historical_coverage,
                "rate_limit_notes": s.rate_limit_notes,
                "status": s.status,
                "last_synced_at": s.last_synced_at.isoformat() if s.last_synced_at else None,
                "record_count": s.record_count,
            }
            for s in sources
        ],
        "storage": {
            "raw_data_dir": str(raw_dir.relative_to(BASE_DIR.parent)),
            "processed_data_dir": str(processed_dir.relative_to(BASE_DIR.parent)),
            "raw_files": raw_files,
            "processed_files": processed_files,
        },
    }


@router.post("/{source_key}/check")
async def check_source(source_key: str, db: AsyncSession = Depends(get_db)):
    src = (await db.execute(select(ScientificSource).where(ScientificSource.key == source_key))).scalar_one_or_none()
    if not src:
        raise HTTPException(status_code=404, detail="Scientific source not found.")
    probe = await probe_source_connectivity(source_key)
    src.status = "reachable" if probe.get("reachable") else "degraded"
    src.last_synced_at = datetime.now(timezone.utc)
    await db.commit()
    return {**probe, "status": src.status, "checked_at": src.last_synced_at.isoformat()}


@router.get("/evidence")
async def list_evidence_records(
    category: str = "",
    entity_type: str = "",
    limit: int = 100,
    db: AsyncSession = Depends(get_db),
):
    stmt = select(EvidenceRecord)
    if category.strip():
        stmt = stmt.where(EvidenceRecord.evidence_category == category.strip())
    if entity_type.strip():
        stmt = stmt.where(EvidenceRecord.entity_type == entity_type.strip())
    res = await db.execute(stmt.order_by(desc(EvidenceRecord.id)).limit(min(limit, 200)))
    return [
        {
            "id": e.id,
            "entity_type": e.entity_type,
            "entity_id": e.entity_id,
            "claim_text": e.claim_text,
            "source_name": e.source_name,
            "stable_identifier": e.stable_identifier,
            "publication_date": e.publication_date.isoformat() if e.publication_date else None,
            "retrieval_date": e.retrieval_date.isoformat(),
            "measurement_value": e.measurement_value,
            "measurement_units": e.measurement_units,
            "evidence_category": e.evidence_category,
            "data_quality_flag": e.data_quality_flag,
        }
        for e in res.scalars().all()
    ]
