from typing import Any, Optional
from pydantic import BaseModel, Field


class SmilesAnalyzeRequest(BaseModel):
    smiles: str = Field(..., min_length=1, max_length=2000)
    name: Optional[str] = Field(default=None, max_length=255)


class SimilarityScreenRequest(BaseModel):
    query_smiles: str = Field(..., min_length=1, max_length=2000)
    min_tanimoto: float = Field(default=0.15, ge=0.0, le=1.0)
    max_mw: Optional[float] = Field(default=None, gt=0)
    max_logp: Optional[float] = None
    lipinski_only: bool = False


class OptimiseRequest(BaseModel):
    smiles: str = Field(..., min_length=1, max_length=2000)


class CandidateRankInput(BaseModel):
    candidate_id: Optional[int] = None
    name: str
    smiles: str
    dti_probability: Optional[float] = None
    pchembl_value: Optional[float] = None
    target_validation_score: Optional[float] = None


class CandidateRankRequest(BaseModel):
    candidates: Optional[list[CandidateRankInput]] = None
    disease_id: Optional[int] = None
    weights: Optional[dict[str, float]] = None
