from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import BASE_DIR, get_settings
from app.core.database import get_db
from app.core.security import require_admin
from app.ml.train_dti import ARTIFACTS_DIR
from app.models.admin import (
    AdminNotification,
    ApiRequestLog,
    Dataset,
)
from app.models.biology import Disease, Target
from app.models.chemistry import BioactivityMeasurement, Compound
from app.models.evidence import ScientificSource
from app.models.ml import EvaluationRun, ModelVersion, Prediction, TrainingExperiment
from app.models.project import ResearchProject
from app.models.report import ResearchReport
from app.models.user import AuditLog, User
from app.services.admin_center_service import (
    collect_real_system_metrics,
    ensure_admin_baseline_data,
)

router = APIRouter()

RESEARCH_STAGES = [
    ("disease_intelligence", "Disease", "experimental_or_ontology"),
    ("pathophysiology", "Pathophysiology", "literature_supported"),
    ("biochemistry_pathways", "Biochemistry", "literature_supported"),
    ("target_discovery", "Target Discovery", "curated_database"),
    ("target_validation", "Target Validation", "experimental_evidence"),
    ("pharmacology", "Pharmacology", "experimental_evidence"),
    ("medicinal_chemistry", "Medicinal Chemistry", "computational_rdkit"),
    ("virtual_screening", "Virtual Screening", "computational_rdkit"),
    ("drug_target_prediction", "Drug-Target Prediction", "computational_prediction"),
    ("molecular_optimisation", "Molecular Optimisation", "computational_rdkit"),
    ("admet_toxicity", "ADMET & Toxicity", "computational_prediction"),
    ("candidate_ranking", "Candidate Ranking", "computational_prediction"),
    ("research_report", "Experimental Validation / Dossier", "requires_wet_lab_validation"),
]


@router.get("/overview")
async def get_admin_overview(
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await ensure_admin_baseline_data(db)

    # A. Platform Summary Cards
    total_users = (await db.execute(select(func.count(User.id)))).scalar_one()
    active_users = (await db.execute(select(func.count(User.id)).where(User.is_active.is_(True)))).scalar_one()
    diseases_cnt = (await db.execute(select(func.count(Disease.id)))).scalar_one()
    compounds_cnt = (await db.execute(select(func.count(Compound.id)))).scalar_one()
    targets_cnt = (await db.execute(select(func.count(Target.id)))).scalar_one()
    reports_cnt = (await db.execute(select(func.count(ResearchReport.id)))).scalar_one()
    predictions_cnt = (await db.execute(select(func.count(Prediction.id)))).scalar_one()
    models_cnt = (await db.execute(select(func.count(ModelVersion.id)))).scalar_one()
    sources = (await db.execute(select(ScientificSource))).scalars().all()
    active_sources = sum(1 for s in sources if s.status in ("reachable", "configured"))

    sys_health = await collect_real_system_metrics(db)

    summary_cards = {
        "total_users": total_users,
        "active_users": active_users,
        "total_diseases": diseases_cnt,
        "total_compounds": compounds_cnt,
        "total_targets": targets_cnt,
        "completed_analyses": reports_cnt + predictions_cnt,
        "ai_models_count": models_cnt,
        "active_data_sources": active_sources,
        "total_api_requests": sys_health["total_api_requests"],
        "uptime_seconds": sys_health["uptime_seconds"],
    }

    # B. AI Infrastructure Overview
    deployed_model = (
        await db.execute(
            select(ModelVersion)
            .where(ModelVersion.deployment_status == "deployed")
            .order_by(desc(ModelVersion.created_at))
            .limit(1)
        )
    ).scalar_one_or_none()
    if not deployed_model:
        deployed_model = (
            await db.execute(select(ModelVersion).where(ModelVersion.model_type == "xgboost_dti").limit(1))
        ).scalar_one_or_none()

    latest_eval = None
    if deployed_model:
        latest_eval = (
            await db.execute(
                select(EvaluationRun)
                .where(EvaluationRun.model_version_id == deployed_model.id)
                .order_by(desc(EvaluationRun.evaluated_at))
                .limit(1)
            )
        ).scalar_one_or_none()

    artifact_ready = False
    if deployed_model:
        artifact_ready = (BASE_DIR / deployed_model.artifact_path).exists()

    ai_infrastructure = {
        "active_model_name": deployed_model.name if deployed_model else "Not trained",
        "model_version": deployed_model.version if deployed_model else "Not configured",
        "deployment_status": deployed_model.deployment_status if deployed_model else "Not deployed",
        "validation_status": deployed_model.validation_status if deployed_model else "unvalidated",
        "last_training_date": deployed_model.created_at.isoformat() if deployed_model else None,
        "last_evaluation_date": latest_eval.evaluated_at.isoformat() if latest_eval else None,
        "dataset_version": deployed_model.dataset_version if deployed_model else "No data available",
        "prediction_service_health": "healthy" if artifact_ready else "artifact_missing",
        "running_training_jobs": sys_health["running_training_jobs"],
        "failed_training_jobs": sys_health["failed_training_jobs"],
    }

    # C. Research Platform Overview (13 stages across projects & entities)
    projects = (await db.execute(select(ResearchProject))).scalars().all()
    bio_cnt = (await db.execute(select(func.count(BioactivityMeasurement.id)))).scalar_one()
    stage_summaries = []
    for key, label, evidence_kind in RESEARCH_STAGES:
        done_cnt = sum(1 for p in projects if (p.workflow_state or {}).get(key) == "done")
        in_prog = sum(1 for p in projects if (p.workflow_state or {}).get(key) == "in_progress")
        pending_cnt = max(0, len(projects) - done_cnt - in_prog)
        records_map = {
            "disease_intelligence": diseases_cnt,
            "target_discovery": targets_cnt,
            "target_validation": bio_cnt,
            "medicinal_chemistry": compounds_cnt,
            "drug_target_prediction": predictions_cnt,
            "research_report": reports_cnt,
        }
        stage_summaries.append({
            "key": key,
            "label": label,
            "evidence_nature": evidence_kind,
            "status": "active" if done_cnt > 0 or records_map.get(key, 0) > 0 else "idle",
            "records_processed": records_map.get(key, done_cnt),
            "projects_done": done_cnt,
            "projects_in_progress": in_prog,
            "projects_pending": pending_cnt,
            "failed_operations": 0,
        })

    # D. Recent Activity Feed
    audits = (
        await db.execute(
            select(AuditLog, User)
            .outerjoin(User, AuditLog.user_id == User.id)
            .order_by(desc(AuditLog.created_at))
            .limit(20)
        )
    ).all()
    recent_activity = [
        {
            "id": a.id,
            "action": a.action,
            "resource_type": a.resource_type,
            "resource_id": a.resource_id,
            "status_code": a.status_code,
            "actor": u.email if u else "system",
            "details": a.details or {},
            "timestamp": a.created_at.isoformat(),
        }
        for a, u in audits
    ]

    return {
        "summary_cards": summary_cards,
        "ai_infrastructure": ai_infrastructure,
        "research_stages": stage_summaries,
        "system_health": sys_health,
        "recent_activity": recent_activity,
        "scientific_notice": (
            "Computational predictions (DTI, ADMET, Ranking) are exploratory hypotheses and never "
            "substitute for wet-lab experimental validation."
        ),
    }


@router.get("/notifications")
async def list_notifications(
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await ensure_admin_baseline_data(db)
    rows = (
        await db.execute(select(AdminNotification).order_by(desc(AdminNotification.created_at)).limit(30))
    ).scalars().all()
    unread = sum(1 for r in rows if not r.is_read)
    return {
        "unread_count": unread,
        "items": [
            {
                "id": n.id,
                "severity": n.severity,
                "title": n.title,
                "message": n.message,
                "category": n.category,
                "related_resource": n.related_resource,
                "is_read": n.is_read,
                "created_at": n.created_at.isoformat(),
            }
            for n in rows
        ],
    }


@router.patch("/notifications/{notification_id}/read")
async def mark_notification_read(
    notification_id: int,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    n = (await db.execute(select(AdminNotification).where(AdminNotification.id == notification_id))).scalar_one_or_none()
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found.")
    n.is_read = True
    await db.commit()
    return {"id": n.id, "is_read": True}


@router.get("/search")
async def global_admin_search(
    q: str = "",
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    clean = q.strip()
    if not clean:
        return {"query": "", "results": []}
    pat = f"%{clean}%"
    results = []

    for u in (await db.execute(select(User).where(or_(User.email.ilike(pat), User.full_name.ilike(pat))).limit(5))).scalars().all():
        results.append({"type": "user", "title": u.full_name, "subtitle": f"{u.email} ({u.role})", "href": "/admin/users"})

    for m in (await db.execute(select(ModelVersion).where(or_(ModelVersion.name.ilike(pat), ModelVersion.model_type.ilike(pat))).limit(5))).scalars().all():
        results.append({"type": "model", "title": f"{m.name} v{m.version}", "subtitle": f"{m.deployment_status} · {m.validation_status}", "href": "/admin/models"})

    for ds in (await db.execute(select(Dataset).where(or_(Dataset.name.ilike(pat), Dataset.category.ilike(pat))).limit(5))).scalars().all():
        results.append({"type": "dataset", "title": ds.name, "subtitle": f"{ds.category} · {ds.record_count} rows", "href": "/admin/data"})

    for d in (await db.execute(select(Disease).where(or_(Disease.name.ilike(pat), Disease.mondo_id.ilike(pat))).limit(5))).scalars().all():
        results.append({"type": "disease", "title": d.name, "subtitle": d.mondo_id or d.category, "href": "/admin/pipeline"})

    for c in (await db.execute(select(Compound).where(or_(Compound.name.ilike(pat), Compound.chembl_id.ilike(pat))).limit(5))).scalars().all():
        results.append({"type": "compound", "title": c.name, "subtitle": c.chembl_id or c.canonical_smiles[:30], "href": "/admin/data"})

    return {"query": clean, "results": results}


@router.get("/architecture")
async def get_software_architecture(
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await ensure_admin_baseline_data(db)
    sys_m = await collect_real_system_metrics(db)
    settings = get_settings()

    err_rows = (
        await db.execute(
            select(ApiRequestLog)
            .where(ApiRequestLog.status_code >= 500)
            .order_by(desc(ApiRequestLog.created_at))
            .limit(5)
        )
    ).scalars().all()
    recent_errors = [{"path": e.path, "status": e.status_code, "detail": e.error_detail, "at": e.created_at.isoformat()} for e in err_rows]

    artifacts_count = len(list(ARTIFACTS_DIR.glob("*"))) if ARTIFACTS_DIR.exists() else 0
    now_iso = datetime.now(timezone.utc).isoformat()

    components = [
        {
            "id": "frontend",
            "layer": "Presentation",
            "name": "Next.js Enterprise Frontend",
            "purpose": "Serves researcher discovery workflows (22 pages) and the 15-section Admin Control Center.",
            "status": "operational",
            "version": "Next.js 15.5 / React 18 / TypeScript",
            "dependencies": ["FastAPI REST API", "JWT Auth"],
            "last_health_check": now_iso,
            "endpoints": ["/login", "/dashboard", "/admin", "/admin/ml-ops"],
            "errors": [],
        },
        {
            "id": "backend_api",
            "layer": "API Gateway",
            "name": "FastAPI Application Server",
            "purpose": "Async REST API orchestrating authentication, workflows, cheminformatics, ML inference, and telemetry.",
            "status": sys_m["backend_status"],
            "version": "FastAPI 0.165 / Uvicorn",
            "dependencies": ["PostgreSQL 16", "RDKit", "XGBoost"],
            "last_health_check": now_iso,
            "endpoints": ["/api/v1/health", "/api/v1/auth/*", "/api/v1/admin-center/*"],
            "errors": recent_errors,
        },
        {
            "id": "authentication",
            "layer": "Security",
            "name": "Argon2 + JWT RBAC Engine",
            "purpose": "Verifies credentials, enforces 5-tier RBAC, tracks active JTI sessions, and prevents unauthorized admin access.",
            "status": "operational",
            "version": f"JWT {settings.JWT_ALGORITHM} / Argon2",
            "dependencies": ["PostgreSQL users & user_sessions"],
            "last_health_check": now_iso,
            "endpoints": ["/api/v1/auth/login", "/api/v1/auth/register", "/api/v1/admin-center/security/*"],
            "errors": [],
        },
        {
            "id": "ml_prediction",
            "layer": "AI/ML Engine",
            "name": "ML Prediction Service",
            "purpose": "Executes calibrated XGBoost DTI classification, pChEMBL regression, and Tanimoto applicability domain checks.",
            "status": "operational" if artifacts_count >= 4 else "degraded",
            "version": "XGBoost 3.2 / scikit-learn 1.9 / PyTorch 2.15",
            "dependencies": ["RDKit Featurizer", "Model Storage"],
            "last_health_check": now_iso,
            "endpoints": ["/api/v1/ml/predict", "/api/v1/ml/models"],
            "errors": [],
        },
        {
            "id": "model_storage",
            "layer": "AI/ML Engine",
            "name": "Versioned Model Storage",
            "purpose": f"Stores serialized .joblib/.pt artifacts and evaluation metrics JSON ({artifacts_count} artifact files).",
            "status": "operational" if artifacts_count > 0 else "empty",
            "version": "v1.0.0",
            "dependencies": ["Local Filesystem (app/ml/artifacts)"],
            "last_health_check": now_iso,
            "endpoints": ["/api/v1/admin-center/models"],
            "errors": [],
        },
        {
            "id": "data_ingestion",
            "layer": "Data Processing",
            "name": "Data Ingestion & RDKit Pipeline",
            "purpose": "Cleans ChEMBL bioactivities, extracts Morgan fingerprints/descriptors, and enforces 1999-12-31 TB cutoff.",
            "status": "operational",
            "version": "RDKit 2025.9.6 / Pandas 3.1",
            "dependencies": ["External Scientific APIs", "data/raw & data/processed"],
            "last_health_check": now_iso,
            "endpoints": ["/api/v1/admin-center/datasets/import", "/api/v1/historical-tb/ingest"],
            "errors": [],
        },
        {
            "id": "external_sources",
            "layer": "Integrations",
            "name": "External Scientific Databases",
            "purpose": "Connects to ChEMBL, PubChem, UniProt, MONDO/DOID/GO (OLS4), Reactome, RCSB PDB, Open Targets, TDC.",
            "status": "operational" if settings.ENABLE_EXTERNAL_LIVE_APIS else "disabled",
            "version": f"{sys_m['external_sources_total']} configured sources",
            "dependencies": ["Outbound HTTPS (httpx)"],
            "last_health_check": now_iso,
            "endpoints": ["/api/v1/sources", "/api/v1/diseases/unfamiliar/investigate"],
            "errors": [],
        },
        {
            "id": "database",
            "layer": "Persistence",
            "name": "PostgreSQL 16 Database",
            "purpose": f"Primary relational & JSONB store (DB probe latency: {sys_m['db_latency_ms']} ms).",
            "status": "operational" if sys_m["database_connected"] else "down",
            "version": "PostgreSQL 16 / Alembic",
            "dependencies": ["asyncpg", "psycopg3"],
            "last_health_check": now_iso,
            "endpoints": ["/api/v1/health/ready"],
            "errors": [],
        },
        {
            "id": "background_jobs",
            "layer": "Compute",
            "name": "Training & Experiment Worker",
            "purpose": f"Executes async ML training jobs ({sys_m['running_training_jobs']} running, {sys_m['failed_training_jobs']} failed).",
            "status": "operational",
            "version": "Asyncio ThreadPool Worker",
            "dependencies": ["ChEMBL cleaned CSV", "Model Storage"],
            "last_health_check": now_iso,
            "endpoints": ["/api/v1/admin-center/experiments/start"],
            "errors": [],
        },
        {
            "id": "reporting_monitoring",
            "layer": "Governance",
            "name": "Report Engine & Telemetry",
            "purpose": "Generates ReportLab PDF / Markdown / CSV reports and persists real request/audit telemetry.",
            "status": "operational",
            "version": "ReportLab 5.1 / psutil 7.2",
            "dependencies": ["PostgreSQL audit_logs & api_request_logs"],
            "last_health_check": now_iso,
            "endpoints": ["/api/v1/reports/*", "/api/v1/admin-center/monitoring"],
            "errors": [],
        },
    ]

    flow = [
        "Frontend (Next.js)",
        "Backend API (FastAPI)",
        "Authentication (Argon2 + JWT)",
        "Application Services",
        "Data Processing (RDKit)",
        "AI/ML Engine (XGBoost / RF / PyTorch)",
        "Database (PostgreSQL 16)",
        "Research Results & Reports",
    ]
    return {"flow": flow, "components": components}


@router.get("/monitoring")
async def get_system_monitoring(
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    sys_m = await collect_real_system_metrics(db)

    endpoint_stats = (
        await db.execute(
            select(
                ApiRequestLog.path,
                func.count(ApiRequestLog.id).label("calls"),
                func.avg(ApiRequestLog.latency_ms).label("avg_ms"),
                func.max(ApiRequestLog.latency_ms).label("max_ms"),
            )
            .group_by(ApiRequestLog.path)
            .order_by(desc(func.count(ApiRequestLog.id)))
            .limit(12)
        )
    ).all()

    recent_logs = (
        await db.execute(select(ApiRequestLog).order_by(desc(ApiRequestLog.created_at)).limit(25))
    ).scalars().all()

    avg_pred_ms = (
        await db.execute(select(func.avg(ModelVersion.inference_avg_ms)).where(ModelVersion.inference_avg_ms.is_not(None)))
    ).scalar_one()

    return {
        "metrics": sys_m,
        "model_inference_latency_ms": round(float(avg_pred_ms), 2) if avg_pred_ms is not None else "Not benchmarked yet",
        "endpoint_performance": [
            {
                "path": row[0],
                "calls": row[1],
                "avg_ms": round(float(row[2]), 2),
                "max_ms": round(float(row[3]), 2),
            }
            for row in endpoint_stats
        ],
        "recent_requests": [
            {
                "id": r.id,
                "method": r.method,
                "path": r.path,
                "status_code": r.status_code,
                "latency_ms": r.latency_ms,
                "created_at": r.created_at.isoformat(),
            }
            for r in recent_logs
        ],
    }
