from datetime import date, datetime, timezone
from typing import Any, Optional
from sqlalchemy import Boolean, Date, DateTime, Float, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class HistoricalTBRecord(Base):
    """Strictly isolated Historical TB knowledge store (cutoff <= 1999-12-31)."""

    __tablename__ = "historical_tb_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    record_key: Mapped[str] = mapped_column(String(128), unique=True, nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    source_name: Mapped[str] = mapped_column(String(128), nullable=False)
    stable_identifier: Mapped[str] = mapped_column(String(128), nullable=False)
    publication_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    source_version: Mapped[str] = mapped_column(String(64), nullable=False)
    is_permitted: Mapped[bool] = mapped_column(Boolean, nullable=False, index=True)
    exclusion_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    cutoff_date: Mapped[date] = mapped_column(Date, default=date(1999, 12, 31), nullable=False)
    raw_file_ref: Mapped[str] = mapped_column(String(255), nullable=False)
    cleaned_payload: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)


class HistoricalAnswerKey(Base):
    """Server-side isolated evaluation ground truth; NEVER returned by query or public endpoints."""

    __tablename__ = "historical_answer_keys"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    benchmark_id: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    question: Mapped[str] = mapped_column(Text, nullable=False)
    expected_entities: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    expected_facts: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    post_cutoff_traps: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    cutoff_date: Mapped[date] = mapped_column(Date, default=date(1999, 12, 31), nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class HistoricalEvaluationRun(Base):
    __tablename__ = "historical_evaluation_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    benchmark_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    query_text: Mapped[str] = mapped_column(Text, nullable=False)
    cutoff_date: Mapped[date] = mapped_column(Date, default=date(1999, 12, 31), nullable=False)
    total_records_scanned: Mapped[int] = mapped_column(Integer, nullable=False)
    permitted_records_used: Mapped[int] = mapped_column(Integer, nullable=False)
    excluded_post_cutoff_count: Mapped[int] = mapped_column(Integer, nullable=False)
    factual_coverage: Mapped[float] = mapped_column(Float, nullable=False)
    evidence_retrieval_rate: Mapped[float] = mapped_column(Float, nullable=False)
    missing_information_items: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    retrieved_record_keys: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    post_cutoff_leakage_detected: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    evaluated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
