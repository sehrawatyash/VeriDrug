from datetime import datetime, timezone
from typing import Any, Optional
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Disease(Base):
    __tablename__ = "diseases"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    mondo_id: Mapped[Optional[str]] = mapped_column(String(64), unique=True, nullable=True, index=True)
    doid_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    canonical_name: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(128), default="General", nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    pathophysiology_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    epidemiology_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_unfamiliar_reviewed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    verification_status: Mapped[str] = mapped_column(String(64), default="verified", nullable=False)
    source_id: Mapped[Optional[int]] = mapped_column(ForeignKey("scientific_sources.id", ondelete="SET NULL"), nullable=True)
    raw_payload: Mapped[Optional[dict[str, Any]]] = mapped_column(JSONB, nullable=True)
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    synonyms = relationship("DiseaseSynonym", back_populates="disease", cascade="all, delete-orphan")
    targets = relationship("Target", back_populates="disease")


class DiseaseSynonym(Base):
    __tablename__ = "disease_synonyms"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    disease_id: Mapped[int] = mapped_column(ForeignKey("diseases.id", ondelete="CASCADE"), nullable=False, index=True)
    synonym: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    synonym_type: Mapped[str] = mapped_column(String(64), default="exact", nullable=False)
    source_db: Mapped[str] = mapped_column(String(64), default="MONDO", nullable=False)

    disease = relationship("Disease", back_populates="synonyms")


class Gene(Base):
    __tablename__ = "genes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    hgnc_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    ensembl_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    ncbi_gene_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    symbol: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    chromosome: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    organism: Mapped[str] = mapped_column(String(128), default="Homo sapiens", nullable=False)
    summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    source_id: Mapped[Optional[int]] = mapped_column(ForeignKey("scientific_sources.id", ondelete="SET NULL"), nullable=True)
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Protein(Base):
    __tablename__ = "proteins"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    uniprot_id: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    gene_id: Mapped[Optional[int]] = mapped_column(ForeignKey("genes.id", ondelete="SET NULL"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    organism: Mapped[str] = mapped_column(String(128), nullable=False)
    sequence: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    sequence_length: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    function_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    pdb_ids: Mapped[Optional[list[str]]] = mapped_column(JSONB, nullable=True)
    ec_number: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    source_id: Mapped[Optional[int]] = mapped_column(ForeignKey("scientific_sources.id", ondelete="SET NULL"), nullable=True)
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    gene = relationship("Gene")


class Pathway(Base):
    __tablename__ = "pathways"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    stable_id: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    source_db: Mapped[str] = mapped_column(String(64), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(128), default="Biochemical Pathway", nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    biochemical_steps: Mapped[Optional[list[dict[str, Any]]]] = mapped_column(JSONB, nullable=True)
    source_id: Mapped[Optional[int]] = mapped_column(ForeignKey("scientific_sources.id", ondelete="SET NULL"), nullable=True)
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Target(Base):
    __tablename__ = "targets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    chembl_target_id: Mapped[Optional[str]] = mapped_column(String(64), unique=True, nullable=True, index=True)
    protein_id: Mapped[Optional[int]] = mapped_column(ForeignKey("proteins.id", ondelete="SET NULL"), nullable=True, index=True)
    disease_id: Mapped[Optional[int]] = mapped_column(ForeignKey("diseases.id", ondelete="SET NULL"), nullable=True, index=True)
    symbol: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    target_type: Mapped[str] = mapped_column(String(64), default="SINGLE PROTEIN", nullable=False)
    organism: Mapped[str] = mapped_column(String(128), nullable=False)
    tractability_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    genetic_association_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    validation_tier: Mapped[str] = mapped_column(String(64), default="literature_supported", nullable=False)
    validation_evidence_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    mechanism_of_action: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    source_id: Mapped[Optional[int]] = mapped_column(ForeignKey("scientific_sources.id", ondelete="SET NULL"), nullable=True)
    retrieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    protein = relationship("Protein")
    disease = relationship("Disease", back_populates="targets")


class DiseaseGene(Base):
    __tablename__ = "disease_genes"
    __table_args__ = (UniqueConstraint("disease_id", "gene_id", name="uq_disease_gene"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    disease_id: Mapped[int] = mapped_column(ForeignKey("diseases.id", ondelete="CASCADE"), nullable=False, index=True)
    gene_id: Mapped[int] = mapped_column(ForeignKey("genes.id", ondelete="CASCADE"), nullable=False, index=True)
    association_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    evidence_category: Mapped[str] = mapped_column(String(64), default="literature_supported", nullable=False)
    source_ref: Mapped[str] = mapped_column(String(128), default="UniProt/MONDO", nullable=False)


class DiseasePathway(Base):
    __tablename__ = "disease_pathways"
    __table_args__ = (UniqueConstraint("disease_id", "pathway_id", name="uq_disease_pathway"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    disease_id: Mapped[int] = mapped_column(ForeignKey("diseases.id", ondelete="CASCADE"), nullable=False, index=True)
    pathway_id: Mapped[int] = mapped_column(ForeignKey("pathways.id", ondelete="CASCADE"), nullable=False, index=True)
    relevance_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    evidence_category: Mapped[str] = mapped_column(String(64), default="literature_supported", nullable=False)
    source_ref: Mapped[str] = mapped_column(String(128), default="Reactome/GO", nullable=False)
