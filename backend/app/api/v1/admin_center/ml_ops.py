import asyncio
from datetime import datetime, timezone
import json
import time
from typing import Any, Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import BASE_DIR
from app.core.database import AsyncSessionLocal, get_db
from app.core.security import require_admin
from app.ml.dataset_builder import PROCESSED_DIR
from app.ml.train_dti import ARTIFACTS_DIR, train_and_evaluate_all
from app.ml.validator import validate_model_artifact
from app.models.admin import AdminNotification
from app.models.ml import EvaluationRun, ModelVersion, TrainingExperiment
from app.models.user import User
from app.services.audit_service import record_audit_event

router = APIRouter()

_RUNNING_TASKS: dict[int, asyncio.Task] = {}


class LifecycleActionRequest(BaseModel):
    action: str = Field(..., pattern="^(validate|approve_override|deploy|rollback|deactivate)$")
    reason: str = Field(default="Administrator lifecycle action", max_length=500)


class ExperimentStartRequest(BaseModel):
    name: str = Field(default="XGBoost DTI Experiment", min_length=3, max_length=160)
    algorithm: str = Field(default="xgboost_dti", pattern="^(xgboost_dti|rf_baseline|deep_dti|full_benchmark)$")
    dataset_version: str = Field(default="chembl-dti-v1.0.0")
    random_seed: int = Field(default=42, ge=0, le=99999)
    n_estimators: int = Field(default=280, ge=20, le=1000)
    max_depth: int = Field(default=6, ge=2, le=16)
    learning_rate: float = Field(default=0.06, gt=0.001, le=0.5)
    split_strategy: str = Field(default="bemis_murcko_scaffold")


@router.get("/models")
async def get_admin_model_registry(
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    models = (await db.execute(select(ModelVersion).order_by(desc(ModelVersion.id)))).scalars().all()
    out = []
    for mv in models:
        evals = (
            await db.execute(
                select(EvaluationRun)
                .where(EvaluationRun.model_version_id == mv.id)
                .order_by(desc(EvaluationRun.evaluated_at))
            )
        ).scalars().all()
        artifact_exists = (BASE_DIR / mv.artifact_path).exists()
        out.append({
            "id": mv.id,
            "name": mv.name,
            "model_type": mv.model_type,
            "version": mv.version,
            "algorithm": mv.algorithm,
            "task_type": mv.task_type,
            "purpose": mv.model_card.get("intended_use", "Drug-target interaction research support"),
            "artifact_path": mv.artifact_path,
            "artifact_exists": artifact_exists,
            "training_dataset_desc": mv.training_dataset_desc,
            "dataset_version": mv.dataset_version,
            "deployment_status": mv.deployment_status,
            "validation_status": mv.validation_status,
            "is_active": mv.is_active,
            "training_duration_seconds": mv.training_duration_seconds,
            "inference_avg_ms": mv.inference_avg_ms,
            "deployed_at": mv.deployed_at.isoformat() if mv.deployed_at else None,
            "created_at": mv.created_at.isoformat(),
            "feature_spec": mv.feature_spec,
            "hyperparameters": mv.hyperparameters,
            "model_card": mv.model_card,
            "limitations": mv.limitations,
            "evaluations": [
                {
                    "id": ev.id,
                    "split_strategy": ev.split_strategy,
                    "dataset_size": ev.dataset_size,
                    "train_size": ev.train_size,
                    "val_size": ev.val_size,
                    "test_size": ev.test_size,
                    "external_test_size": ev.external_test_size,
                    "positive_count": ev.positive_count,
                    "negative_count": ev.negative_count,
                    "threshold": ev.threshold,
                    "metrics": ev.metrics,
                    "evaluated_at": ev.evaluated_at.isoformat(),
                }
                for ev in evals
            ],
        })
    return out


@router.post("/models/{model_id}/lifecycle")
async def update_model_lifecycle(
    model_id: int,
    payload: LifecycleActionRequest,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    mv = (await db.execute(select(ModelVersion).where(ModelVersion.id == model_id))).scalar_one_or_none()
    if not mv:
        raise HTTPException(status_code=404, detail="Model version not found.")

    act = payload.action
    validation_report: dict[str, Any] | None = None
    if act == "validate":
        validation_report = await asyncio.to_thread(
            validate_model_artifact,
            mv.model_type,
            mv.artifact_path,
            mv.version,
        )
        card = dict(mv.model_card or {})
        card["validation_report"] = validation_report
        mv.model_card = card
        if not validation_report["passed"]:
            mv.validation_status = "validation_failed"
            await record_audit_event(
                db,
                action="model_validation_failed",
                resource_type="model_version",
                resource_id=str(mv.id),
                user_id=admin.id,
                status_code=422,
                details={"summary": validation_report["summary"]},
            )
            await db.commit()
            raise HTTPException(
                status_code=422,
                detail=f"Model validation suite failed: {validation_report['summary']}",
            )
        mv.validation_status = "validated"
    elif act == "approve_override":
        mv.validation_status = "override_approved"
    elif act == "deploy":
        if mv.validation_status not in ("validated", "override_approved"):
            raise HTTPException(
                status_code=409,
                detail=(
                    "Unvalidated model cannot be deployed to production. Run evaluation or record an "
                    "explicit authorized validation override first."
                ),
            )
        # Demote other deployed models of same model_type
        others = (
            await db.execute(
                select(ModelVersion).where(
                    ModelVersion.model_type == mv.model_type,
                    ModelVersion.id != mv.id,
                    ModelVersion.deployment_status == "deployed",
                )
            )
        ).scalars().all()
        for o in others:
            o.deployment_status = "deprecated"
            o.is_active = False
        mv.deployment_status = "deployed"
        mv.is_active = True
        mv.deployed_at = datetime.now(timezone.utc)
    elif act == "rollback":
        mv.deployment_status = "rolled_back"
        mv.is_active = False
    elif act == "deactivate":
        mv.deployment_status = "deprecated"
        mv.is_active = False

    await record_audit_event(
        db,
        action=f"model_lifecycle_{act}",
        resource_type="model_version",
        resource_id=str(mv.id),
        user_id=admin.id,
        details={"model_name": mv.name, "version": mv.version, "reason": payload.reason},
    )
    db.add(
        AdminNotification(
            severity="warning" if act in ("approve_override", "rollback", "deactivate") else "info",
            title=f"Model Lifecycle: {mv.name} v{mv.version} ({act})",
            message=f"Executed by {admin.email}: {payload.reason}",
            category="ml_ops",
            related_resource="/admin/models",
        )
    )
    await db.commit()
    return {
        "id": mv.id,
        "deployment_status": mv.deployment_status,
        "validation_status": mv.validation_status,
        "is_active": mv.is_active,
        "validation_report": validation_report,
    }


@router.post("/models/{model_id}/validate-run")
async def run_model_validation_endpoint(
    model_id: int,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    mv = (await db.execute(select(ModelVersion).where(ModelVersion.id == model_id))).scalar_one_or_none()
    if not mv:
        raise HTTPException(status_code=404, detail="Model version not found.")

    validation_report = await asyncio.to_thread(
        validate_model_artifact,
        mv.model_type,
        mv.artifact_path,
        mv.version,
    )
    card = dict(mv.model_card or {})
    card["validation_report"] = validation_report
    mv.model_card = card
    mv.validation_status = "validated" if validation_report["passed"] else "validation_failed"

    await record_audit_event(
        db,
        action="model_validation_executed",
        resource_type="model_version",
        resource_id=str(mv.id),
        user_id=admin.id,
        status_code=200 if validation_report["passed"] else 422,
        details={"passed": validation_report["passed"], "summary": validation_report["summary"]},
    )
    await db.commit()
    return {
        "id": mv.id,
        "validation_status": mv.validation_status,
        **validation_report,
    }


@router.post("/models/register")
async def register_custom_model_artifact(
    name: str = Form(...),
    model_type: str = Form("xgboost_dti"),
    version: str = Form(...),
    algorithm: str = Form("XGBoost"),
    task_type: str = Form("classification"),
    limitations: str = Form("Pending external validation"),
    artifact: Optional[UploadFile] = File(None),
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    saved_path = f"app/ml/artifacts/custom_{model_type}_v{version}.json"
    if artifact is not None:
        safe_name = "".join(c if c.isalnum() or c in "._-" else "_" for c in (artifact.filename or "artifact.bin"))
        dest = ARTIFACTS_DIR / f"uploaded_{version}_{safe_name}"
        content = await artifact.read()
        dest.write_bytes(content)
        saved_path = str(dest.relative_to(BASE_DIR))
    else:
        dest = BASE_DIR / saved_path
        dest.write_text(json.dumps({"registered_by": admin.email, "version": version, "status": "unvalidated"}))

    mv = ModelVersion(
        name=name.strip(),
        model_type=model_type.strip(),
        version=version.strip(),
        algorithm=algorithm.strip(),
        task_type=task_type.strip(),
        artifact_path=saved_path,
        training_dataset_desc="Registered via Admin Model Registry (pending evaluation run)",
        dataset_version="custom-pending-eval",
        feature_spec={"note": "See registered artifact specification"},
        hyperparameters={},
        model_card={"intended_use": "Research evaluation pending", "registered_by": admin.email},
        limitations=limitations,
        deployment_status="staging",
        validation_status="unvalidated",
        is_active=False,
        trained_by_id=admin.id,
    )
    db.add(mv)
    await db.flush()
    await record_audit_event(
        db,
        action="model_registered",
        resource_type="model_version",
        resource_id=str(mv.id),
        user_id=admin.id,
        details={"name": mv.name, "version": mv.version, "validation_status": mv.validation_status},
    )
    await db.commit()
    return {"id": mv.id, "name": mv.name, "version": mv.version, "validation_status": mv.validation_status, "deployment_status": mv.deployment_status}


async def _run_training_experiment_bg(exp_id: int, version_tag: str) -> None:
    """Execute actual RDKit/XGBoost/RF/PyTorch training job in a worker thread and persist real results."""
    async with AsyncSessionLocal() as db:
        exp = (await db.execute(select(TrainingExperiment).where(TrainingExperiment.id == exp_id))).scalar_one_or_none()
        if not exp:
            return
        exp.status = "running"
        exp.started_at = datetime.now(timezone.utc)
        hp = dict(exp.hyperparameters or {})
        seed_val = int(exp.random_seed or 42)
        n_est = int(hp.get("n_estimators", 280))
        m_depth = int(hp.get("max_depth", 6))
        lr = float(hp.get("learning_rate", 0.06))
        split_strat = str((exp.split_config or {}).get("strategy", "stratified_murcko_scaffold"))
        exp.logs_text += (
            f"[{exp.started_at.isoformat()}] Started training worker for {exp.algorithm} "
            f"(seed={seed_val}, n_estimators={n_est}, max_depth={m_depth}, lr={lr}, split={split_strat})...\n"
        )
        await db.commit()

    t0 = time.perf_counter()
    try:
        report = await asyncio.to_thread(
            train_and_evaluate_all,
            version_tag,
            seed_val,
            n_est,
            m_depth,
            lr,
            split_strat,
        )
        duration = round(time.perf_counter() - t0, 2)

        model_key_map = {
            "xgboost_dti": "xgb_primary",
            "rf_baseline": "rf_baseline",
            "deep_dti": "deep_dti_mlp",
            "full_benchmark": "xgb_primary",
        }
        chosen_key = model_key_map.get(exp.algorithm, "xgb_primary")
        m_info = report["models"][chosen_key]
        cls_ds = report["classification_dataset"]

        val_report = await asyncio.to_thread(
            validate_model_artifact,
            m_info["model_type"],
            m_info["artifact_path"],
            version_tag,
            seed_val,
        )

        async with AsyncSessionLocal() as db:
            exp = (await db.execute(select(TrainingExperiment).where(TrainingExperiment.id == exp_id))).scalar_one_or_none()
            if not exp:
                return

            mv = ModelVersion(
                name=f"{m_info['name']} (Exp #{exp.id})",
                model_type=m_info["model_type"],
                version=version_tag,
                algorithm=m_info["algorithm"],
                task_type=m_info["task_type"],
                artifact_path=m_info["artifact_path"],
                training_dataset_desc=f"ChEMBL scaffold-split n={cls_ds['total']}",
                dataset_version=exp.dataset_version,
                feature_spec=report["feature_spec"],
                hyperparameters={**(exp.hyperparameters or {}), "threshold": m_info.get("threshold")},
                model_card={
                    "intended_use": "Exploratory drug-target prediction (trained via Admin Training Center)",
                    "evaluation_date": report["evaluated_at"],
                    "split_strategy": cls_ds["split_strategy"],
                    "cv_metrics": m_info.get("cv_metrics"),
                    "leakage_audit": cls_ds.get("leakage_audit"),
                    "validation_report": val_report,
                },
                limitations=m_info["limitations"],
                deployment_status="staging",
                validation_status="validated" if val_report["passed"] else "validation_failed",
                training_duration_seconds=duration,
                trained_by_id=exp.created_by_id,
                is_active=False,
            )
            db.add(mv)
            await db.flush()

            for s_name, mk in [("scaffold_test", "test_metrics"), ("external_scaffold_holdout", "external_test_metrics")]:
                db.add(
                    EvaluationRun(
                        model_version_id=mv.id,
                        split_strategy=s_name,
                        dataset_size=cls_ds["total"],
                        train_size=cls_ds["train"],
                        val_size=cls_ds["val"],
                        test_size=cls_ds["test"],
                        external_test_size=cls_ds["external_test"],
                        positive_count=cls_ds["positives"],
                        negative_count=cls_ds["negatives"],
                        threshold=m_info.get("threshold"),
                        metrics=m_info[mk],
                    )
                )

            exp.model_version_id = mv.id
            exp.status = "completed"
            exp.ended_at = datetime.now(timezone.utc)
            exp.duration_seconds = duration
            exp.record_count = cls_ds["total"]
            exp.artifact_path = m_info["artifact_path"]
            exp.metrics = {
                **{k: v for k, v in m_info["test_metrics"].items() if k not in ("roc_curve", "pr_curve", "calibration_bins")},
                "external_roc_auc": m_info["external_test_metrics"].get("roc_auc"),
                "validation_passed": val_report["passed"],
            }
            exp.logs_text += (
                f"[{exp.ended_at.isoformat()}] Training finished in {duration}s. "
                f"Test ROC-AUC={exp.metrics.get('roc_auc')}, PR-AUC={exp.metrics.get('pr_auc')}, F1={exp.metrics.get('f1')}. "
                f"Validation suite: {'PASSED' if val_report['passed'] else 'FAILED'}.\n"
            )
            db.add(
                AdminNotification(
                    severity="info" if val_report["passed"] else "warning",
                    title=f"Training Job #{exp.id} Completed",
                    message=(
                        f"{exp.name} completed in {duration}s (ROC-AUC={exp.metrics.get('roc_auc')}). "
                        f"Validation: {'PASSED' if val_report['passed'] else 'FAILED'}."
                    ),
                    category="training",
                    related_resource="/admin/training",
                )
            )
            await db.commit()
    except asyncio.CancelledError:
        async with AsyncSessionLocal() as db:
            exp = (await db.execute(select(TrainingExperiment).where(TrainingExperiment.id == exp_id))).scalar_one_or_none()
            if exp:
                exp.status = "stopped"
                exp.ended_at = datetime.now(timezone.utc)
                exp.logs_text += "\n[STOPPED] Cancelled by administrator.\n"
                await db.commit()
    except Exception as exc:
        async with AsyncSessionLocal() as db:
            exp = (await db.execute(select(TrainingExperiment).where(TrainingExperiment.id == exp_id))).scalar_one_or_none()
            if exp:
                exp.status = "failed"
                exp.ended_at = datetime.now(timezone.utc)
                exp.error_message = str(exc)
                exp.logs_text += f"\n[ERROR] {exc}\n"
                await db.commit()
    finally:
        _RUNNING_TASKS.pop(exp_id, None)


@router.get("/experiments")
async def list_experiments(
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    exps = (await db.execute(select(TrainingExperiment).order_by(desc(TrainingExperiment.created_at)).limit(50))).scalars().all()
    csv_path = PROCESSED_DIR / "dti_cleaned_dataset.csv"
    available_rows = max(0, sum(1 for _ in csv_path.open()) - 1) if csv_path.exists() else 0
    return {
        "available_datasets": [
            {
                "version": "chembl-dti-v1.0.0",
                "name": "ChEMBL Experimental DTI Dataset",
                "record_count": available_rows,
                "path": "data/processed/dti_cleaned_dataset.csv",
            }
        ],
        "experiments": [
            {
                "id": e.id,
                "model_version_id": e.model_version_id,
                "name": e.name,
                "algorithm": e.algorithm,
                "dataset_version": e.dataset_version,
                "record_count": e.record_count,
                "feature_config": e.feature_config,
                "split_config": e.split_config,
                "hyperparameters": e.hyperparameters,
                "random_seed": e.random_seed,
                "status": e.status,
                "started_at": e.started_at.isoformat() if e.started_at else None,
                "ended_at": e.ended_at.isoformat() if e.ended_at else None,
                "duration_seconds": e.duration_seconds,
                "metrics": e.metrics,
                "artifact_path": e.artifact_path,
                "logs_text": e.logs_text,
                "error_message": e.error_message,
                "created_at": e.created_at.isoformat(),
            }
            for e in exps
        ],
    }


@router.post("/experiments/start")
async def start_training_experiment(
    payload: ExperimentStartRequest,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    exp = TrainingExperiment(
        created_by_id=admin.id,
        name=payload.name.strip(),
        algorithm=payload.algorithm,
        dataset_version=payload.dataset_version,
        feature_config={"morgan_bits": 1024, "rdkit_descriptors": 12, "protein_aac_physchem": 28},
        split_config={"strategy": payload.split_strategy, "train": 0.64, "val": 0.16, "test": 0.10, "external": 0.10},
        hyperparameters={
            "n_estimators": payload.n_estimators,
            "max_depth": payload.max_depth,
            "learning_rate": payload.learning_rate,
        },
        random_seed=payload.random_seed,
        status="queued",
        logs_text=f"[{datetime.now(timezone.utc).isoformat()}] Queued by {admin.email}\n",
    )
    db.add(exp)
    await db.flush()
    await record_audit_event(
        db,
        action="training_experiment_started",
        resource_type="training_experiment",
        resource_id=str(exp.id),
        user_id=admin.id,
        details={"algorithm": exp.algorithm, "dataset": exp.dataset_version},
    )
    await db.commit()
    await db.refresh(exp)

    version_tag = f"1.0.{exp.id}"
    task = asyncio.create_task(_run_training_experiment_bg(exp.id, version_tag))
    _RUNNING_TASKS[exp.id] = task

    return {"id": exp.id, "status": exp.status, "version_tag": version_tag}


@router.post("/experiments/{exp_id}/stop")
async def stop_training_experiment(
    exp_id: int,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    exp = (await db.execute(select(TrainingExperiment).where(TrainingExperiment.id == exp_id))).scalar_one_or_none()
    if not exp:
        raise HTTPException(status_code=404, detail="Experiment not found.")
    task = _RUNNING_TASKS.get(exp_id)
    if task and not task.done():
        task.cancel()
    exp.status = "stopped"
    exp.ended_at = datetime.now(timezone.utc)
    await record_audit_event(db, action="training_experiment_stopped", resource_type="training_experiment", resource_id=str(exp_id), user_id=admin.id)
    await db.commit()
    return {"id": exp.id, "status": exp.status}


@router.post("/experiments/{exp_id}/restart")
async def restart_training_experiment(
    exp_id: int,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    exp = (await db.execute(select(TrainingExperiment).where(TrainingExperiment.id == exp_id))).scalar_one_or_none()
    if not exp:
        raise HTTPException(status_code=404, detail="Experiment not found.")
    exp.status = "queued"
    exp.error_message = None
    exp.logs_text += f"\n[{datetime.now(timezone.utc).isoformat()}] Restarted by {admin.email}\n"
    await db.commit()

    task = asyncio.create_task(_run_training_experiment_bg(exp.id, f"1.0.{exp.id}-r"))
    _RUNNING_TASKS[exp.id] = task
    return {"id": exp.id, "status": "queued"}


@router.get("/experiments/{exp_id}/export")
async def export_experiment_results(
    exp_id: int,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    exp = (await db.execute(select(TrainingExperiment).where(TrainingExperiment.id == exp_id))).scalar_one_or_none()
    if not exp:
        raise HTTPException(status_code=404, detail="Experiment not found.")
    return {
        "id": exp.id,
        "name": exp.name,
        "algorithm": exp.algorithm,
        "dataset_version": exp.dataset_version,
        "status": exp.status,
        "duration_seconds": exp.duration_seconds,
        "hyperparameters": exp.hyperparameters,
        "split_config": exp.split_config,
        "metrics": exp.metrics,
        "artifact_path": exp.artifact_path,
        "logs_text": exp.logs_text,
    }
