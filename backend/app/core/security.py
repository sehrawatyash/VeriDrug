from datetime import datetime, timedelta, timezone
from typing import Any, Optional
import uuid
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db

pwd_context = CryptContext(schemes=["argon2"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)

VALID_ROLES = {"super_admin", "admin", "researcher", "scientist", "viewer"}
ADMIN_ROLES = {"super_admin", "admin"}


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def create_access_token(
    subject: str,
    role: str,
    expires_delta: Optional[timedelta] = None,
    extra: Optional[dict[str, Any]] = None,
    jti: Optional[str] = None,
    token_version: int = 1,
) -> str:
    settings = get_settings()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    payload: dict[str, Any] = {
        "sub": subject,
        "role": role,
        "jti": jti or uuid.uuid4().hex,
        "ver": token_version,
        "exp": expire,
    }
    if extra:
        payload.update(extra)
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])


async def _resolve_user_from_token(token: str, db: AsyncSession):
    from app.models.user import User, UserSession

    payload = decode_access_token(token)
    user_id = payload.get("sub")
    if user_id is None:
        return None

    result = await db.execute(select(User).where(User.id == int(user_id)))
    user = result.scalar_one_or_none()
    if not user or not user.is_active:
        return None

    token_ver = payload.get("ver")
    if token_ver is not None and int(token_ver) != int(user.token_version or 1):
        return None

    jti = payload.get("jti")
    if jti:
        sess = (await db.execute(select(UserSession).where(UserSession.jti == jti))).scalar_one_or_none()
        if sess is not None:
            if sess.is_revoked:
                return None
            sess.last_seen_at = datetime.now(timezone.utc)
    return user


async def get_current_user_optional(
    token: Optional[str] = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
):
    if not token:
        return None
    try:
        return await _resolve_user_from_token(token, db)
    except (JWTError, ValueError):
        return None


async def get_current_user(
    token: Optional[str] = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication credentials are missing or invalid.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if not token:
        raise credentials_exception
    try:
        user = await _resolve_user_from_token(token, db)
    except (JWTError, ValueError):
        raise credentials_exception
    if user is None:
        raise credentials_exception
    return user


async def require_admin(user=Depends(get_current_user)):
    if user.role not in ADMIN_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator role is required for this operation.",
        )
    return user


async def require_super_admin(user=Depends(get_current_user)):
    if user.role != "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super Administrator role is required for this operation.",
        )
    return user
