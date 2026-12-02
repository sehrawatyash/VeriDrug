from fastapi import APIRouter, Depends
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import get_current_user, require_admin
from app.models.user import AuditLog, User

router = APIRouter(prefix="/admin", tags=["Settings & Audit Logs"])


@router.get("/settings")
async def get_platform_settings():
    settings = get_settings()
    return {
        "app_name": settings.APP_NAME,
        "environment": settings.APP_ENV,
        "historical_tb_cutoff_date": settings.HISTORICAL_TB_CUTOFF_DATE,
        "enable_external_live_apis": settings.ENABLE_EXTERNAL_LIVE_APIS,
        "enable_esm2_embeddings": settings.ENABLE_ESM2_EMBEDDINGS,
        "rate_limit_requests_per_minute": settings.RATE_LIMIT_REQUESTS_PER_MINUTE,
        "jwt_algorithm": settings.JWT_ALGORITHM,
        "access_token_expire_minutes": settings.ACCESS_TOKEN_EXPIRE_MINUTES,
    }


@router.get("/audit-logs")
async def list_all_audit_logs(
    limit: int = 100,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(select(AuditLog).order_by(desc(AuditLog.created_at)).limit(min(limit, 250)))
    ).scalars().all()
    return [
        {
            "id": a.id,
            "user_id": a.user_id,
            "action": a.action,
            "resource_type": a.resource_type,
            "resource_id": a.resource_id,
            "status_code": a.status_code,
            "ip_address": a.ip_address,
            "details": a.details or {},
            "created_at": a.created_at.isoformat(),
        }
        for a in rows
    ]


@router.get("/audit-logs/me")
async def list_my_audit_logs(
    limit: int = 50,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(AuditLog)
            .where(AuditLog.user_id == current_user.id)
            .order_by(desc(AuditLog.created_at))
            .limit(min(limit, 100))
        )
    ).scalars().all()
    return [
        {
            "id": a.id,
            "action": a.action,
            "resource_type": a.resource_type,
            "resource_id": a.resource_id,
            "status_code": a.status_code,
            "details": a.details or {},
            "created_at": a.created_at.isoformat(),
        }
        for a in rows
    ]
