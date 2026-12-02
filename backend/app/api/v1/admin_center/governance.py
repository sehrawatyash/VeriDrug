import csv
from datetime import datetime, timedelta, timezone
import html
import io
import json
from typing import Any, Optional
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.routing import APIRoute
from pydantic import BaseModel, EmailStr, Field
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer
from sqlalchemy import desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import VALID_ROLES, hash_password, require_admin
from app.models.admin import (
    AdminNotification,
    ApiRequestLog,
    CompanyProfile,
    Dataset,
    PlatformSetting,
)
from app.models.ml import EvaluationRun, ModelVersion, TrainingExperiment
from app.models.user import AuditLog, User, UserSession
from app.services.admin_center_service import (
    collect_real_system_metrics,
    ensure_admin_baseline_data,
)
from app.services.audit_service import record_audit_event

router = APIRouter()


class AdminUserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(..., min_length=2, max_length=160)
    organization: str = Field(default="VeriDrug AI Research", max_length=200)
    role: str = Field(default="researcher")
    password: str = Field(..., min_length=8, max_length=128)
    research_focus: Optional[str] = None


class AdminUserUpdate(BaseModel):
    role: Optional[str] = None
    is_active: Optional[bool] = None
    organization: Optional[str] = None
    research_focus: Optional[str] = None


class AdminResetPassword(BaseModel):
    new_password: str = Field(..., min_length=8, max_length=128)


class CompanyProfileUpdate(BaseModel):
    company_name: Optional[str] = None
    tagline: Optional[str] = None
    description: Optional[str] = None
    mission: Optional[str] = None
    vision: Optional[str] = None
    industry: Optional[str] = None
    website: Optional[str] = None
    contact_email: Optional[str] = None
    contact_phone: Optional[str] = None
    registered_address: Optional[str] = None
    subscription_tier: Optional[str] = None
    departments: Optional[list[dict[str, Any]]] = None
    usage_limits: Optional[dict[str, Any]] = None


class SettingUpdateRequest(BaseModel):
    value_json: dict[str, Any]


class AdminReportRequest(BaseModel):
    report_type: str = Field(
        ...,
        pattern="^(platform_usage|user_activity|dataset_quality|model_performance|training_experiments|pipeline_performance|api_usage|system_health|security_events)$",
    )
    format: str = Field(default="csv", pattern="^(csv|pdf|json)$")


@router.get("/apis")
async def get_api_registry_and_metrics(
    request: Request,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    settings = get_settings()
    logs = (await db.execute(select(ApiRequestLog))).scalars().all()
    by_path: dict[str, list[ApiRequestLog]] = {}
    for log in logs:
        by_path.setdefault(log.path, []).append(log)

    auth_failures = sum(1 for l in logs if l.status_code in (401, 403))
    failed_reqs = sum(1 for l in logs if l.status_code >= 400)

    openapi_paths = request.app.openapi().get("paths", {})
    registry = []
    for path, path_item in openapi_paths.items():
        if not path.startswith("/api/v1"):
            continue
        methods = sorted(m.upper() for m in path_item.keys() if m.lower() in {"get", "post", "put", "patch", "delete"})
        first_op = path_item.get(methods[0].lower(), {}) if methods else {}
        matched_logs = by_path.get(path, [])
        last_used = max((l.created_at for l in matched_logs), default=None)
        avg_lat = (
            round(sum(l.latency_ms for l in matched_logs) / len(matched_logs), 2)
            if matched_logs
            else None
        )
        requires_auth = not (
            path.startswith("/api/v1/health")
            or path in ("/api/v1/auth/login", "/api/v1/auth/register")
        )
        registry.append({
            "name": first_op.get("operationId") or path.split("/")[-1],
            "methods": methods,
            "route": path,
            "description": first_op.get("summary") or first_op.get("description") or path,
            "auth_required": requires_auth,
            "status": "active",
            "requests_count": len(matched_logs),
            "avg_latency_ms": avg_lat,
            "last_used_at": last_used.isoformat() if last_used else None,
        })

    registry.sort(key=lambda r: (r["requests_count"], r["route"]), reverse=True)
    return {
        "total_requests": len(logs),
        "failed_requests": failed_reqs,
        "auth_failures": auth_failures,
        "rate_limit_rpm": settings.RATE_LIMIT_REQUESTS_PER_MINUTE,
        "external_apis_enabled": settings.ENABLE_EXTERNAL_LIVE_APIS,
        "endpoints": registry,
    }


@router.get("/users")
async def list_admin_users(
    q: str = "",
    role: str = "",
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(User)
    if q.strip():
        pat = f"%{q.strip()}%"
        stmt = stmt.where(or_(User.email.ilike(pat), User.full_name.ilike(pat), User.organization.ilike(pat)))
    if role.strip():
        stmt = stmt.where(User.role == role.strip())
    users = (await db.execute(stmt.order_by(User.id))).scalars().all()

    out = []
    for u in users:
        act_cnt = (
            await db.execute(select(func.count(AuditLog.id)).where(AuditLog.user_id == u.id))
        ).scalar_one()
        out.append({
            "id": u.id,
            "email": u.email,
            "full_name": u.full_name,
            "organization": u.organization,
            "role": u.role,
            "is_active": u.is_active,
            "research_focus": u.research_focus,
            "activity_count": act_cnt,
            "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None,
            "created_at": u.created_at.isoformat(),
        })
    return {"roles": sorted(VALID_ROLES), "users": out}


@router.post("/users", status_code=201)
async def create_admin_managed_user(
    payload: AdminUserCreate,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    if payload.role not in VALID_ROLES:
        raise HTTPException(status_code=422, detail=f"Invalid role. Allowed: {sorted(VALID_ROLES)}")
    if payload.role == "super_admin" and admin.role != "super_admin":
        raise HTTPException(status_code=403, detail="Only Super Admin may create another Super Admin.")

    clean_email = payload.email.lower().strip()
    if (await db.execute(select(User).where(User.email == clean_email))).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    u = User(
        email=clean_email,
        full_name=payload.full_name.strip(),
        organization=payload.organization.strip(),
        role=payload.role,
        hashed_password=hash_password(payload.password),
        research_focus=payload.research_focus,
    )
    db.add(u)
    await db.flush()
    await record_audit_event(
        db,
        action="admin_user_created",
        resource_type="user",
        resource_id=str(u.id),
        user_id=admin.id,
        status_code=201,
        details={"target_email": u.email, "role": u.role},
    )
    await db.commit()
    return {"id": u.id, "email": u.email, "role": u.role, "is_active": u.is_active}


@router.patch("/users/{user_id}")
async def update_admin_user(
    user_id: int,
    payload: AdminUserUpdate,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    u = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not u:
        raise HTTPException(status_code=404, detail="User not found.")

    if payload.role is not None:
        if payload.role not in VALID_ROLES:
            raise HTTPException(status_code=422, detail=f"Invalid role: {payload.role}")
        if (payload.role == "super_admin" or u.role == "super_admin") and admin.role != "super_admin":
            raise HTTPException(status_code=403, detail="Super Admin privilege required to modify super_admin roles.")
        u.role = payload.role
        u.token_version += 1  # Force re-authentication on role change
    if payload.is_active is not None:
        if u.id == admin.id and payload.is_active is False:
            raise HTTPException(status_code=400, detail="Administrators cannot deactivate their own active account.")
        u.is_active = payload.is_active
        if not payload.is_active:
            u.token_version += 1
    if payload.organization is not None:
        u.organization = payload.organization.strip()
    if payload.research_focus is not None:
        u.research_focus = payload.research_focus.strip()

    await record_audit_event(
        db,
        action="admin_user_updated",
        resource_type="user",
        resource_id=str(u.id),
        user_id=admin.id,
        details={"role": u.role, "is_active": u.is_active},
    )
    await db.commit()
    return {"id": u.id, "email": u.email, "role": u.role, "is_active": u.is_active}


@router.post("/users/{user_id}/reset-access")
async def reset_user_access(
    user_id: int,
    payload: AdminResetPassword,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    u = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not u:
        raise HTTPException(status_code=404, detail="User not found.")
    u.hashed_password = hash_password(payload.new_password)
    u.token_version += 1
    # Revoke active sessions
    sessions = (await db.execute(select(UserSession).where(UserSession.user_id == u.id, UserSession.is_revoked.is_(False)))).scalars().all()
    for s in sessions:
        s.is_revoked = True
    await record_audit_event(
        db,
        action="admin_password_access_reset",
        resource_type="user",
        resource_id=str(u.id),
        user_id=admin.id,
        details={"sessions_revoked": len(sessions)},
    )
    await db.commit()
    return {"id": u.id, "status": "access_reset_and_sessions_revoked", "sessions_revoked": len(sessions)}


@router.get("/company")
async def get_company_profile(
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await ensure_admin_baseline_data(db)
    comp = (await db.execute(select(CompanyProfile).limit(1))).scalar_one()
    return {
        "id": comp.id,
        "company_name": comp.company_name,
        "tagline": comp.tagline,
        "description": comp.description,
        "mission": comp.mission,
        "vision": comp.vision,
        "industry": comp.industry,
        "website": comp.website,
        "contact_email": comp.contact_email,
        "contact_phone": comp.contact_phone,
        "registered_address": comp.registered_address,
        "departments": comp.departments,
        "subscription_tier": comp.subscription_tier,
        "usage_limits": comp.usage_limits,
        "software_version": comp.software_version,
        "release_history": comp.release_history,
        "updated_at": comp.updated_at.isoformat(),
    }


@router.patch("/company")
async def update_company_profile(
    payload: CompanyProfileUpdate,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await ensure_admin_baseline_data(db)
    comp = (await db.execute(select(CompanyProfile).limit(1))).scalar_one()
    for field, val in payload.model_dump(exclude_none=True).items():
        setattr(comp, field, val)
    await record_audit_event(
        db,
        action="company_profile_updated",
        resource_type="company_profile",
        resource_id=str(comp.id),
        user_id=admin.id,
    )
    await db.commit()
    await db.refresh(comp)
    return {"status": "updated", "company_name": comp.company_name, "updated_at": comp.updated_at.isoformat()}


@router.get("/security/overview")
async def get_security_overview(
    action_filter: str = "",
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    sessions_rows = (
        await db.execute(
            select(UserSession, User)
            .join(User, UserSession.user_id == User.id)
            .order_by(desc(UserSession.last_seen_at))
            .limit(40)
        )
    ).all()
    active_sessions = [
        {
            "id": s.id,
            "user_id": u.id,
            "email": u.email,
            "role": u.role,
            "ip_address": s.ip_address,
            "user_agent": s.user_agent,
            "is_revoked": s.is_revoked,
            "created_at": s.created_at.isoformat(),
            "last_seen_at": s.last_seen_at.isoformat(),
            "expires_at": s.expires_at.isoformat(),
        }
        for s, u in sessions_rows
    ]

    stmt = select(AuditLog, User).outerjoin(User, AuditLog.user_id == User.id)
    if action_filter.strip():
        stmt = stmt.where(AuditLog.action.ilike(f"%{action_filter.strip()}%"))
    audit_rows = (await db.execute(stmt.order_by(desc(AuditLog.created_at)).limit(100))).all()
    audit_logs = [
        {
            "id": a.id,
            "action": a.action,
            "resource_type": a.resource_type,
            "resource_id": a.resource_id,
            "status_code": a.status_code,
            "actor": u.email if u else (a.details or {}).get("email", "anonymous"),
            "ip_address": a.ip_address,
            "details": a.details or {},
            "created_at": a.created_at.isoformat(),
        }
        for a, u in audit_rows
    ]

    failed_logins = sum(1 for a in audit_logs if a["action"] == "user_login_failed")
    role_changes = [a for a in audit_logs if "user_updated" in a["action"] or "role" in a["action"]]

    return {
        "failed_login_count": failed_logins,
        "active_session_count": sum(1 for s in active_sessions if not s["is_revoked"]),
        "role_changes_count": len(role_changes),
        "active_sessions": active_sessions,
        "audit_logs": audit_logs,
    }


@router.post("/security/sessions/{session_id}/revoke")
async def revoke_session(
    session_id: int,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    sess = (await db.execute(select(UserSession).where(UserSession.id == session_id))).scalar_one_or_none()
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found.")
    sess.is_revoked = True
    await record_audit_event(
        db,
        action="session_revoked",
        resource_type="user_session",
        resource_id=str(sess.id),
        user_id=admin.id,
        details={"target_user_id": sess.user_id},
    )
    await db.commit()
    return {"id": sess.id, "is_revoked": True}


@router.get("/security/audit-export")
async def export_audit_logs(
    format: str = "csv",
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(AuditLog, User)
            .outerjoin(User, AuditLog.user_id == User.id)
            .order_by(desc(AuditLog.created_at))
            .limit(500)
        )
    ).all()
    if format == "json":
        payload = [
            {
                "id": a.id,
                "action": a.action,
                "resource_type": a.resource_type,
                "resource_id": a.resource_id,
                "status_code": a.status_code,
                "actor": u.email if u else None,
                "details": a.details or {},
                "created_at": a.created_at.isoformat(),
            }
            for a, u in rows
        ]
        return Response(
            content=json.dumps(payload, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": "attachment; filename=veridrug_audit_logs.json"},
        )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["id", "action", "resource_type", "resource_id", "status_code", "actor", "ip_address", "created_at"])
    for a, u in rows:
        writer.writerow([a.id, a.action, a.resource_type, a.resource_id, a.status_code, u.email if u else "", a.ip_address or "", a.created_at.isoformat()])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=veridrug_audit_logs.csv"},
    )


@router.get("/settings")
async def list_platform_settings(
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await ensure_admin_baseline_data(db)
    rows = (
        await db.execute(select(PlatformSetting).where(PlatformSetting.is_sensitive.is_(False)).order_by(PlatformSetting.category, PlatformSetting.key))
    ).scalars().all()
    return [
        {
            "id": s.id,
            "category": s.category,
            "key": s.key,
            "value_json": s.value_json,
            "description": s.description,
            "updated_at": s.updated_at.isoformat(),
        }
        for s in rows
    ]


@router.patch("/settings/{key}")
async def update_platform_setting(
    key: str,
    payload: SettingUpdateRequest,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    setting = (await db.execute(select(PlatformSetting).where(PlatformSetting.key == key))).scalar_one_or_none()
    if not setting:
        raise HTTPException(status_code=404, detail="Setting not found.")
    if setting.is_sensitive:
        raise HTTPException(status_code=403, detail="Sensitive environment secrets cannot be modified or exposed here.")
    setting.value_json = payload.value_json
    setting.updated_by_id = admin.id
    await record_audit_event(
        db,
        action="platform_setting_updated",
        resource_type="platform_setting",
        resource_id=key,
        user_id=admin.id,
        details={"new_value": payload.value_json},
    )
    await db.commit()
    return {"key": setting.key, "value_json": setting.value_json, "updated_at": setting.updated_at.isoformat()}


@router.post("/reports/export")
async def export_admin_analytics_report(
    payload: AdminReportRequest,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    now_iso = datetime.now(timezone.utc).isoformat()
    rtype = payload.report_type
    headers: list[str] = []
    rows_data: list[list[Any]] = []
    source_desc = "PostgreSQL VeriDrug Repository"

    if rtype in ("platform_usage", "system_health"):
        m = await collect_real_system_metrics(db)
        headers = ["metric", "value"]
        rows_data = [[k, v] for k, v in m.items()]
        source_desc = "PostgreSQL + psutil OS telemetry"
    elif rtype == "user_activity":
        headers = ["id", "email", "role", "is_active", "last_login_at"]
        for u in (await db.execute(select(User).order_by(User.id))).scalars().all():
            rows_data.append([u.id, u.email, u.role, u.is_active, u.last_login_at.isoformat() if u.last_login_at else "Never"])
    elif rtype == "dataset_quality":
        headers = ["name", "category", "source", "version", "records", "duplicates", "failed", "status"]
        for d in (await db.execute(select(Dataset).order_by(Dataset.id))).scalars().all():
            rows_data.append([d.name, d.category, d.source_key, d.version, d.record_count, d.duplicate_count, d.failed_record_count, d.validation_status])
    elif rtype in ("model_performance", "training_experiments"):
        headers = ["model_name", "version", "split", "dataset_size", "roc_auc", "pr_auc", "f1", "mae", "r2"]
        evals = (
            await db.execute(select(ModelVersion, EvaluationRun).join(EvaluationRun, ModelVersion.id == EvaluationRun.model_version_id))
        ).all()
        for mv, ev in evals:
            met = ev.metrics or {}
            rows_data.append([mv.name, mv.version, ev.split_strategy, ev.dataset_size, met.get("roc_auc", ""), met.get("pr_auc", ""), met.get("f1", ""), met.get("mae", ""), met.get("r2", "")])
    elif rtype == "api_usage":
        headers = ["method", "path", "status_code", "latency_ms", "created_at"]
        for r in (await db.execute(select(ApiRequestLog).order_by(desc(ApiRequestLog.created_at)).limit(200))).scalars().all():
            rows_data.append([r.method, r.path, r.status_code, r.latency_ms, r.created_at.isoformat()])
    else:
        headers = ["id", "action", "resource", "status_code", "created_at"]
        for a in (await db.execute(select(AuditLog).order_by(desc(AuditLog.created_at)).limit(200))).scalars().all():
            rows_data.append([a.id, a.action, f"{a.resource_type}:{a.resource_id or ''}", a.status_code, a.created_at.isoformat()])

    await record_audit_event(
        db,
        action="admin_report_exported",
        resource_type="admin_report",
        resource_id=rtype,
        user_id=admin.id,
        details={"format": payload.format, "rows": len(rows_data)},
    )
    await db.commit()

    if payload.format == "json":
        return Response(
            content=json.dumps({
                "report_type": rtype,
                "generated_at": now_iso,
                "generated_by": admin.email,
                "data_source": source_desc,
                "columns": headers,
                "rows": rows_data,
            }, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f"attachment; filename=veridrug_{rtype}.json"},
        )

    if payload.format == "csv":
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(["# VeriDrug AI Admin Report", rtype, "Generated", now_iso, "Source", source_desc])
        w.writerow(headers)
        for row in rows_data:
            w.writerow(row)
        return Response(
            content=buf.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename=veridrug_{rtype}.csv"},
        )

    # PDF via ReportLab
    pdf_buf = io.BytesIO()
    doc = SimpleDocTemplate(pdf_buf, pagesize=letter, title=f"VeriDrug Admin Report: {rtype}")
    styles = getSampleStyleSheet()
    story = [
        Paragraph(f"<b>VeriDrug AI Admin Report: {html.escape(rtype)}</b>", styles["Title"]),
        Paragraph(f"Generated: {html.escape(now_iso)} | Admin: {html.escape(admin.email)} | Source: {html.escape(source_desc)}", styles["BodyText"]),
        Spacer(1, 10),
        Paragraph(" | ".join(html.escape(str(h)) for h in headers), styles["Heading3"]),
    ]
    for row in rows_data[:80]:
        story.append(Paragraph(" | ".join(html.escape(str(c)) for c in row), styles["BodyText"]))
    doc.build(story)
    return Response(
        content=pdf_buf.getvalue(),
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=veridrug_{rtype}.pdf"},
    )
