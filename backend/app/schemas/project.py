from datetime import datetime
from typing import Any, Optional
from pydantic import BaseModel, Field


class ProjectCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=255)
    research_question: str = Field(..., min_length=5, max_length=2000)
    description: Optional[str] = Field(default=None, max_length=4000)
    disease_id: Optional[int] = None


class ProjectUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=255)
    research_question: Optional[str] = Field(default=None, min_length=5, max_length=2000)
    description: Optional[str] = None
    disease_id: Optional[int] = None
    status: Optional[str] = None
    current_stage: Optional[str] = None
    workflow_state: Optional[dict[str, Any]] = None


class ProjectOut(BaseModel):
    id: int
    owner_id: Optional[int] = None
    disease_id: Optional[int] = None
    title: str
    research_question: str
    description: Optional[str] = None
    status: str
    current_stage: str
    workflow_state: dict[str, Any]
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
