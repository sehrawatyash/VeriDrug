from datetime import datetime
from typing import Optional
from pydantic import BaseModel, EmailStr, Field


class UserRegisterRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(..., min_length=2, max_length=120)
    organization: str = Field(default="Academic Pharmacology Lab", max_length=160)
    password: str = Field(..., min_length=8, max_length=128)
    research_focus: Optional[str] = Field(default=None, max_length=200)


class UserLoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class UserProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    organization: Optional[str] = Field(default=None, max_length=160)
    research_focus: Optional[str] = Field(default=None, max_length=200)


class UserOut(BaseModel):
    id: int
    email: EmailStr
    full_name: str
    organization: str
    role: str
    is_active: bool
    research_focus: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut
