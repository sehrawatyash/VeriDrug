from datetime import date, datetime, timezone
from typing import Any, Optional
from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class ScientificSource(Base):
    __tablename__ = "scientific_sources"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    key: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    base_url: Mapped[str] = mapped_column(String(512), nullable=False)
    license_name: Mapped[str] = mapped_column(String(255), nullable=False)
    license_url: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    historical_coverage: Mapped[str] = mapped_column(String(255), nullable=False)
    rate_limit_notes: Mapped[str] = mapped_column(String(255), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="configured", nullable=False)
    last_synced_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    record_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    raw_cache_path: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)


class EvidenceRecord(Base):
    __tablename__ = "evidence_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    entity_id: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    claim_text: Mapped[str] = mapped_column(Text, nullable=False)
    source_id: Mapped[Optional[int]] = mapped_column(ForeignKey("scientific_sources.id", ondelete="SET NULL"), nullable=True)
    source_name: Mapped[str] = mapped_column(String(128), nullable=False)
    stable_identifier: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    publication_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    retrieval_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    measurement_value: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    measurement_units: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    # experimental_evidence | literature_supported | computational_prediction | ai_hypothesis | insufficient_evidence
    evidence_category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    data_quality_flag: Mapped[str] = mapped_column(String(64), default="verified", nullable=False)
    provenance_metadata: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class KnowledgeEdge(Base):
    __tablename__ = "knowledge_edges"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    source_node_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    source_node_key: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    source_label: Mapped[str] = mapped_column(String(255), nullable=False)
    target_node_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    target_node_key: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    target_label: Mapped[str] = mapped_column(String(255), nullable=False)
    relation_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    evidence_category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    is_experimental: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    confidence_note: Mapped[str] = mapped_column(String(255), nullable=False)
    source_ref: Mapped[str] = mapped_column(String(128), nullable=False)
    stable_identifier: Mapped[str] = mapped_column(String(128), nullable=False)
    publication_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    metadata_json: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB, nullable=True)
