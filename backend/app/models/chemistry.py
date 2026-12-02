from datetime import date, datetime, timezone
from typing import Any, Optional
from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Compound(Base):
    __tablename__ = "compounds"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    chembl_id: Mapped[Optional[str]] = mapped_column(String(64), unique=True, nullable=True, index=True)
    pubchem_cid: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    canonical_smiles: Mapped[str] = mapped_column(Text, nullable=False)
    inchikey: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    molecular_formula: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    molecular_weight: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    logp: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    tpsa: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    hbd: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    hba: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    rotatable_bonds: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    qed_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    scaffold_smiles: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    rdkit_descriptors: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB, nullable=True)
    admet_profile: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB, nullable=True)
    source_id: Mapped[Optional[int]] = mapped_column(ForeignKey("scientific_sources.id", ondelete="SET NULL"), nullable=True)
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    drugs = relationship("Drug", back_populates="compound")


class Drug(Base):
    __tablename__ = "drugs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    compound_id: Mapped[Optional[int]] = mapped_column(ForeignKey("compounds.id", ondelete="SET NULL"), nullable=True, index=True)
    chembl_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    clinical_phase: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    approval_status: Mapped[str] = mapped_column(String(64), default="investigational", nullable=False)
    mechanism_of_action: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    indications: Mapped[Optional[list[str]]] = mapped_column(JSONB, nullable=True)
    pharmacology_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    pharmacokinetics: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB, nullable=True)
    source_id: Mapped[Optional[int]] = mapped_column(ForeignKey("scientific_sources.id", ondelete="SET NULL"), nullable=True)
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    compound = relationship("Compound", back_populates="drugs")


class Assay(Base):
    __tablename__ = "assays"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    chembl_assay_id: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    assay_type: Mapped[str] = mapped_column(String(32), default="B", nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    organism: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    target_chembl_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    confidence_score: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    document_chembl_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    pubmed_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    publication_year: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    source_id: Mapped[Optional[int]] = mapped_column(ForeignKey("scientific_sources.id", ondelete="SET NULL"), nullable=True)
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class BioactivityMeasurement(Base):
    __tablename__ = "bioactivity_measurements"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    compound_id: Mapped[Optional[int]] = mapped_column(ForeignKey("compounds.id", ondelete="SET NULL"), nullable=True, index=True)
    target_id: Mapped[Optional[int]] = mapped_column(ForeignKey("targets.id", ondelete="SET NULL"), nullable=True, index=True)
    assay_id: Mapped[Optional[int]] = mapped_column(ForeignKey("assays.id", ondelete="SET NULL"), nullable=True, index=True)
    compound_chembl_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    protein_uniprot_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    target_chembl_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    assay_chembl_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    standard_type: Mapped[str] = mapped_column(String(32), nullable=False)
    standard_relation: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    standard_value: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    standard_units: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    pchembl_value: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    activity_label: Mapped[str] = mapped_column(String(32), default="inconclusive", nullable=False, index=True)
    organism: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    publication_ref: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    publication_year: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    data_extraction_date: Mapped[date] = mapped_column(Date, default=date.today, nullable=False)
    quality_flag: Mapped[str] = mapped_column(String(64), default="verified", nullable=False)
    is_valid_for_training: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    source_id: Mapped[Optional[int]] = mapped_column(ForeignKey("scientific_sources.id", ondelete="SET NULL"), nullable=True)
