from datetime import datetime, timedelta, timezone
import uuid
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    require_admin,
    verify_password,
)
from app.models.user import User, UserSession
from app.schemas.auth import (
    TokenResponse,
    UserLoginRequest,
    UserOut,
    UserProfileUpdate,
    UserRegisterRequest,
)
from app.services.audit_service import record_audit_event

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register_user(
    payload: UserRegisterRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    settings = get_settings()
    existing = await db.execute(select(User).where(User.email == payload.email.lower().strip()))
    if existing.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    now = _utcnow()
    user = User(
        email=payload.email.lower().strip(),
        full_name=payload.full_name.strip(),
        organization=payload.organization.strip(),
        role="researcher",  # Public registration always assigns standard researcher role
        hashed_password=hash_password(payload.password),
        research_focus=payload.research_focus,
        last_login_at=now,
    )
    db.add(user)
    await db.flush()

    jti = uuid.uuid4().hex
    db.add(
        UserSession(
            user_id=user.id,
            jti=jti,
            ip_address=request.client.host if request.client else None,
            user_agent=(request.headers.get("user-agent") or "")[:240],
            expires_at=now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
        )
    )
    await record_audit_event(
        db,
        action="user_register",
        resource_type="user",
        resource_id=str(user.id),
        user_id=user.id,
        status_code=201,
        ip_address=request.client.host if request.client else None,
        details={"email": user.email, "role": user.role},
    )
    await db.commit()
    await db.refresh(user)

    token = create_access_token(
        subject=str(user.id),
        role=user.role,
        jti=jti,
        token_version=user.token_version,
    )
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.post("/login", response_model=TokenResponse)
async def login(
    payload: UserLoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    settings = get_settings()
    clean_email = payload.email.lower().strip()
    result = await db.execute(select(User).where(User.email == clean_email))
    user = result.scalar_one_or_none()
    if not user or not verify_password(payload.password, user.hashed_password):
        await record_audit_event(
            db,
            action="user_login_failed",
            resource_type="auth",
            status_code=401,
            ip_address=request.client.host if request.client else None,
            details={"email": clean_email},
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is deactivated. Contact an administrator.",
        )

    now = _utcnow()
    user.last_login_at = now
    jti = uuid.uuid4().hex
    db.add(
        UserSession(
            user_id=user.id,
            jti=jti,
            ip_address=request.client.host if request.client else None,
            user_agent=(request.headers.get("user-agent") or "")[:240],
            expires_at=now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
        )
    )
    await record_audit_event(
        db,
        action="user_login",
        resource_type="user",
        resource_id=str(user.id),
        user_id=user.id,
        status_code=200,
        ip_address=request.client.host if request.client else None,
        details={"role": user.role},
    )
    await db.commit()

    token = create_access_token(
        subject=str(user.id),
        role=user.role,
        jti=jti,
        token_version=user.token_version,
    )
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
async def get_profile(current_user: User = Depends(get_current_user)):
    return UserOut.model_validate(current_user)


@router.patch("/me", response_model=UserOut)
async def update_profile(
    payload: UserProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.organization is not None:
        current_user.organization = payload.organization.strip()
    if payload.research_focus is not None:
        current_user.research_focus = payload.research_focus.strip()
    await record_audit_event(
        db,
        action="profile_updated",
        resource_type="user",
        resource_id=str(current_user.id),
        user_id=current_user.id,
    )
    await db.commit()
    await db.refresh(current_user)
    return UserOut.model_validate(current_user)


@router.get("/users", response_model=list[UserOut])
async def list_users(
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(User).order_by(User.id))
    return [UserOut.model_validate(u) for u in res.scalars().all()]
