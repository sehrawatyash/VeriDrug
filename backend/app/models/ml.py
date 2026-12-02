from datetime import datetime, timezone
from typing import Any, Optional
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class ModelVersion(Base):
    __tablename__ = "model_versions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    model_type: Mapped[str] = mapped_column(String(64), nullable=False)
    version: Mapped[str] = mapped_column(String(64), nullable=False)
    algorithm: Mapped[str] = mapped_column(String(128), nullable=False)
    task_type: Mapped[str] = mapped_column(String(32), nullable=False)
    artifact_path: Mapped[str] = mapped_column(String(512), nullable=False)
    training_dataset_desc: Mapped[str] = mapped_column(Text, nullable=False)
    dataset_version: Mapped[str] = mapped_column(String(64), default="chembl-dti-v1.0.0", server_default="chembl-dti-v1.0.0", nullable=False)
    feature_spec: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    hyperparameters: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    model_card: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    limitations: Mapped[str] = mapped_column(Text, nullable=False)
    # staging | validated | deployed | deprecated | rolled_back
    deployment_status: Mapped[str] = mapped_column(String(32), default="deployed", server_default="deployed", nullable=False)
    # unvalidated | validated | override_approved
    validation_status: Mapped[str] = mapped_column(String(32), default="validated", server_default="validated", nullable=False)
    training_duration_seconds: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    inference_avg_ms: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    deployed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    trained_by_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    evaluations = relationship("EvaluationRun", back_populates="model_version")


class EvaluationRun(Base):
    __tablename__ = "evaluation_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    model_version_id: Mapped[int] = mapped_column(ForeignKey("model_versions.id", ondelete="CASCADE"), nullable=False, index=True)
    split_strategy: Mapped[str] = mapped_column(String(128), nullable=False)
    dataset_size: Mapped[int] = mapped_column(Integer, nullable=False)
    train_size: Mapped[int] = mapped_column(Integer, nullable=False)
    val_size: Mapped[int] = mapped_column(Integer, nullable=False)
    test_size: Mapped[int] = mapped_column(Integer, nullable=False)
    external_test_size: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    positive_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    negative_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    threshold: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    metrics: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    evaluated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    model_version = relationship("ModelVersion", back_populates="evaluations")


class TrainingExperiment(Base):
    __tablename__ = "training_experiments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    model_version_id: Mapped[Optional[int]] = mapped_column(ForeignKey("model_versions.id", ondelete="SET NULL"), nullable=True)
    created_by_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    algorithm: Mapped[str] = mapped_column(String(64), nullable=False)
    dataset_version: Mapped[str] = mapped_column(String(64), nullable=False)
    record_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    feature_config: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    split_config: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    hyperparameters: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    random_seed: Mapped[int] = mapped_column(Integer, default=42, nullable=False)
    # queued | running | completed | failed | stopped
    status: Mapped[str] = mapped_column(String(32), default="queued", nullable=False, index=True)
    started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    ended_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_seconds: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    metrics: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    artifact_path: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    logs_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Prediction(Base):
    __tablename__ = "predictions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    project_id: Mapped[Optional[int]] = mapped_column(ForeignKey("research_projects.id", ondelete="SET NULL"), nullable=True, index=True)
    model_version_id: Mapped[Optional[int]] = mapped_column(ForeignKey("model_versions.id", ondelete="SET NULL"), nullable=True, index=True)
    compound_id: Mapped[Optional[int]] = mapped_column(ForeignKey("compounds.id", ondelete="SET NULL"), nullable=True, index=True)
    target_id: Mapped[Optional[int]] = mapped_column(ForeignKey("targets.id", ondelete="SET NULL"), nullable=True, index=True)
    smiles: Mapped[str] = mapped_column(Text, nullable=False)
    protein_uniprot_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    target_name: Mapped[str] = mapped_column(String(255), nullable=False)
    prediction_type: Mapped[str] = mapped_column(String(64), default="dti_classification", nullable=False)
    raw_score: Mapped[float] = mapped_column(Float, nullable=False)
    calibrated_probability: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    predicted_pchembl: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    decision_label: Mapped[str] = mapped_column(String(64), nullable=False)
    applicability_domain_similarity: Mapped[float] = mapped_column(Float, nullable=False)
    applicability_warning: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    feature_contributions: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB, nullable=True)
    evidence_summary: Mapped[str] = mapped_column(Text, nullable=False)
    disclaimer: Mapped[str] = mapped_column(
        Text,
        default="Computational prediction only — not an experimentally confirmed drug-target interaction.",
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
