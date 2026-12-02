import csv
import io
import json
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user_optional, require_admin
from app.ml.predictor import predict_dti
from app.ml.train_dti import ARTIFACTS_DIR, train_and_evaluate_all
from app.ml.validator import validate_all_active_artifacts
from app.models.biology import Protein, Target
from app.models.chemistry import Compound
from app.models.ml import EvaluationRun, ModelVersion, Prediction
from app.models.user import User
from app.services.audit_service import record_audit_event
from app.services.chemistry_service import render_molecule_svg

router = APIRouter(prefix="/ml", tags=["Machine Learning DTI"])


class DTIPredictRequest(BaseModel):
    smiles: str = Field(..., min_length=1, max_length=2000)
    target_id: Optional[int] = None
    protein_uniprot_id: Optional[str] = None
    target_name: Optional[str] = None
    project_id: Optional[int] = None
    model_type: str = Field(default="xgboost_dti", pattern="^(xgboost_dti|rf_baseline|deep_dti)$")


async def sync_ml_evaluations_to_db(db: AsyncSession, version: str = "1.0.0") -> dict:
    report_path = ARTIFACTS_DIR / f"evaluation_report_v{version}.json"
    if not report_path.exists():
        raise HTTPException(
            status_code=404,
            detail=f"Evaluation artifact {report_path.name} not found. Train ML pipeline first.",
        )
    report = json.loads(report_path.read_text())
    cls_ds = report["classification_dataset"]
    reg_ds = report["regression_dataset"]
    feat_spec = report["feature_spec"]

    registered_models = 0
    registered_evals = 0

    for _key, m in report["models"].items():
        mv = (
            await db.execute(
                select(ModelVersion).where(
                    ModelVersion.model_type == m["model_type"],
                    ModelVersion.version == report["version"],
                )
            )
        ).scalar_one_or_none()

        is_reg = m["task_type"] == "regression"
        ds_info = reg_ds if is_reg else cls_ds
        ds_desc = (
            f"Quality-controlled ChEMBL bioactivity dataset (n={ds_info['total']}, "
            f"train={ds_info['train']}, val={ds_info['val']}, test={ds_info['test']}, "
            f"external_test={ds_info['external_test']}). "
            + (cls_ds["labeling_rule"] if not is_reg else "Exact pChEMBL regression subset.")
        )

        card_payload = {
            "intended_use": "Exploratory drug-target interaction research prioritization only.",
            "out_of_scope": "Clinical diagnosis, prescribing, or replacing wet-lab bioassays.",
            "split_strategy": cls_ds["split_strategy"],
            "evaluation_date": report["evaluated_at"],
            "calibration_method": m.get("calibration_method"),
            "cv_metrics": m.get("cv_metrics"),
            "protein_cluster_metrics": m.get("protein_cluster_metrics"),
            "leakage_audit": cls_ds.get("leakage_audit"),
        }
        hp_payload = {
            "threshold": m.get("threshold"),
            "top_features": m.get("top_features", []),
            **(report.get("hyperparameters") or {}),
        }

        if not mv:
            mv = ModelVersion(
                name=m["name"],
                model_type=m["model_type"],
                version=report["version"],
                algorithm=m["algorithm"],
                task_type=m["task_type"],
                artifact_path=m["artifact_path"],
                training_dataset_desc=ds_desc,
                dataset_version=f"chembl-dti-v{report['version']}",
                feature_spec=feat_spec,
                hyperparameters=hp_payload,
                model_card=card_payload,
                limitations=m["limitations"],
                deployment_status="deployed",
                validation_status="validated",
                training_duration_seconds=report.get("training_duration_seconds"),
                is_active=True,
            )
            db.add(mv)
            await db.flush()
            registered_models += 1
        else:
            mv.training_dataset_desc = ds_desc
            mv.feature_spec = feat_spec
            mv.hyperparameters = hp_payload
            mv.model_card = {**(mv.model_card or {}), **card_payload}
            mv.training_duration_seconds = report.get("training_duration_seconds")

        existing_evals = (
            await db.execute(select(EvaluationRun).where(EvaluationRun.model_version_id == mv.id))
        ).scalars().all()

        # Replace or create benchmark splits cleanly when re-synced
        for old_ev in existing_evals:
            await db.delete(old_ev)
        await db.flush()

        for split_name, metrics_key in [
            ("scaffold_test", "test_metrics"),
            ("external_scaffold_holdout", "external_test_metrics"),
        ]:
            ev = EvaluationRun(
                model_version_id=mv.id,
                split_strategy=split_name,
                dataset_size=ds_info["total"],
                train_size=ds_info["train"],
                val_size=ds_info["val"],
                test_size=ds_info["test"] if split_name == "scaffold_test" else ds_info["external_test"],
                external_test_size=ds_info["external_test"],
                positive_count=cls_ds["positives"] if not is_reg else ds_info["total"],
                negative_count=cls_ds["negatives"] if not is_reg else 0,
                threshold=m.get("threshold"),
                metrics=m[metrics_key],
            )
            db.add(ev)
            registered_evals += 1

        if m.get("protein_cluster_metrics"):
            db.add(EvaluationRun(
                model_version_id=mv.id,
                split_strategy="protein_cluster_holdout",
                dataset_size=ds_info["total"],
                train_size=ds_info["train"],
                val_size=ds_info["val"],
                test_size=ds_info["test"],
                external_test_size=ds_info["external_test"],
                positive_count=cls_ds["positives"],
                negative_count=cls_ds["negatives"],
                threshold=0.5,
                metrics=m["protein_cluster_metrics"],
            ))
            registered_evals += 1

    await db.commit()
    return {
        "status": "synchronized",
        "version": report["version"],
        "models_registered": registered_models,
        "evaluations_registered": registered_evals,
    }


@router.post("/register-evaluations")
async def register_evaluations(db: AsyncSession = Depends(get_db)):
    return await sync_ml_evaluations_to_db(db)


@router.post("/validate")
async def run_ml_validation_suite(db: AsyncSession = Depends(get_db)):
    """Execute live artifact, zero-leakage, calibration, and known-binder validation checks across all active models."""
    validation_report = validate_all_active_artifacts(version="1.0.0")
    by_type = {r["model_type"]: r for r in validation_report["results"]}
    models = (await db.execute(select(ModelVersion))).scalars().all()
    for mv in models:
        match = by_type.get(mv.model_type)
        if match and mv.artifact_path == match["artifact_path"]:
            mv.validation_status = "validated" if match["passed"] else "validation_failed"
            card = dict(mv.model_card or {})
            card["validation_report"] = match
            mv.model_card = card
    await db.commit()
    return validation_report


@router.post("/train")
async def trigger_training(
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    report = train_and_evaluate_all(version="1.0.0")
    sync = await sync_ml_evaluations_to_db(db, version="1.0.0")
    await record_audit_event(
        db,
        action="ml_retrain",
        resource_type="model_version",
        resource_id="1.0.0",
        user_id=_admin.id,
    )
    await db.commit()
    return {"training": "completed", "sync": sync, "evaluated_at": report["evaluated_at"]}


@router.get("/models")
async def list_models(db: AsyncSession = Depends(get_db)):
    models = (await db.execute(select(ModelVersion).order_by(ModelVersion.id))).scalars().all()
    if not models and (ARTIFACTS_DIR / "evaluation_report_v1.0.0.json").exists():
        await sync_ml_evaluations_to_db(db)
        models = (await db.execute(select(ModelVersion).order_by(ModelVersion.id))).scalars().all()

    out = []
    for mv in models:
        evals = (
            await db.execute(select(EvaluationRun).where(EvaluationRun.model_version_id == mv.id))
        ).scalars().all()
        out.append({
            "id": mv.id,
            "name": mv.name,
            "model_type": mv.model_type,
            "version": mv.version,
            "algorithm": mv.algorithm,
            "task_type": mv.task_type,
            "deployment_status": mv.deployment_status,
            "validation_status": mv.validation_status,
            "training_dataset_desc": mv.training_dataset_desc,
            "feature_spec": mv.feature_spec,
            "hyperparameters": mv.hyperparameters,
            "model_card": mv.model_card,
            "limitations": mv.limitations,
            "is_active": mv.is_active,
            "created_at": mv.created_at.isoformat(),
            "evaluations": [
                {
                    "id": e.id,
                    "split_strategy": e.split_strategy,
                    "dataset_size": e.dataset_size,
                    "train_size": e.train_size,
                    "val_size": e.val_size,
                    "test_size": e.test_size,
                    "external_test_size": e.external_test_size,
                    "positive_count": e.positive_count,
                    "negative_count": e.negative_count,
                    "threshold": e.threshold,
                    "metrics": e.metrics,
                    "evaluated_at": e.evaluated_at.isoformat(),
                }
                for e in evals
            ],
        })
    return out


@router.post("/predict")
async def run_dti_prediction(
    payload: DTIPredictRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
):
    target_obj = None
    protein_obj = None
    if payload.target_id is not None:
        row = (
            await db.execute(
                select(Target, Protein)
                .outerjoin(Protein, Target.protein_id == Protein.id)
                .where(Target.id == payload.target_id)
            )
        ).first()
        if row:
            target_obj, protein_obj = row
    elif payload.protein_uniprot_id:
        protein_obj = (
            await db.execute(select(Protein).where(Protein.uniprot_id == payload.protein_uniprot_id.strip()))
        ).scalar_one_or_none()

    if not protein_obj or not protein_obj.sequence:
        raise HTTPException(
            status_code=422,
            detail="A protein target with a valid amino acid sequence is required for DTI prediction.",
        )

    tgt_name = (
        payload.target_name
        or (f"{target_obj.symbol} — {target_obj.name}" if target_obj else protein_obj.name)
    )

    # Resolve active deployed models from Model Registry
    all_models = (await db.execute(select(ModelVersion).order_by(desc(ModelVersion.id)))).scalars().all()
    if not all_models and (ARTIFACTS_DIR / "evaluation_report_v1.0.0.json").exists():
        await sync_ml_evaluations_to_db(db)
        all_models = (await db.execute(select(ModelVersion).order_by(desc(ModelVersion.id)))).scalars().all()

    deployed_by_type: dict[str, ModelVersion] = {}
    for m in all_models:
        if m.is_active and m.deployment_status == "deployed" and m.model_type not in deployed_by_type:
            deployed_by_type[m.model_type] = m

    selected_mv = deployed_by_type.get(payload.model_type)
    if all_models and selected_mv is None:
        raise HTTPException(
            status_code=503,
            detail=(
                f"No active deployed model found for '{payload.model_type}'. "
                "Deploy a validated model in Admin Control Center -> Model Registry."
            ),
        )

    artifact_overrides = {mt: mv.artifact_path for mt, mv in deployed_by_type.items()}
    use_version = selected_mv.version if selected_mv else "1.0.0"

    try:
        pred_result = predict_dti(
            smiles=payload.smiles,
            protein_sequence=protein_obj.sequence,
            target_name=tgt_name,
            protein_uniprot_id=protein_obj.uniprot_id,
            version=use_version,
            model_type=payload.model_type,
            artifact_overrides=artifact_overrides,
        )
        svg = render_molecule_svg(pred_result["canonical_smiles"], width=280, height=190)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    if selected_mv is not None:
        if selected_mv.inference_avg_ms is None:
            selected_mv.inference_avg_ms = pred_result["inference_ms"]
        else:
            selected_mv.inference_avg_ms = round(0.8 * selected_mv.inference_avg_ms + 0.2 * pred_result["inference_ms"], 2)

    comp = (
        await db.execute(select(Compound).where(Compound.canonical_smiles == pred_result["canonical_smiles"]))
    ).scalar_one_or_none()

    evidence_text = (
        f"{pred_result['algorithm']} v{pred_result['model_version']} predicted {pred_result['decision_label']} "
        f"(calibrated prob={pred_result['calibrated_probability']:.3f}, "
        f"Tanimoto AD={pred_result['applicability_domain_similarity']:.3f})."
    )
    record = Prediction(
        user_id=current_user.id if current_user else None,
        project_id=payload.project_id,
        model_version_id=selected_mv.id if selected_mv else None,
        compound_id=comp.id if comp else None,
        target_id=target_obj.id if target_obj else None,
        smiles=pred_result["canonical_smiles"],
        protein_uniprot_id=protein_obj.uniprot_id,
        target_name=tgt_name,
        prediction_type="dti_classification_and_pchembl",
        raw_score=pred_result["raw_score"],
        calibrated_probability=pred_result["calibrated_probability"],
        predicted_pchembl=pred_result["predicted_pchembl"],
        decision_label=pred_result["decision_label"],
        applicability_domain_similarity=pred_result["applicability_domain_similarity"],
        applicability_warning=pred_result["applicability_warning"],
        feature_contributions={
            "top_global_features": pred_result["top_global_features"],
            "local_feature_signals": pred_result["local_feature_signals"],
            "model_breakdown": pred_result["model_breakdown"],
        },
        evidence_summary=evidence_text,
        disclaimer=pred_result["disclaimer"],
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)

    return {
        "prediction_id": record.id,
        "svg": svg,
        "model_validation_status": selected_mv.validation_status if selected_mv else "validated",
        **pred_result,
        "created_at": record.created_at.isoformat(),
    }


@router.get("/predictions")
async def list_predictions(
    limit: int = 50,
    format: str = "json",
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(select(Prediction).order_by(desc(Prediction.created_at)).limit(min(limit, 200)))
    ).scalars().all()

    if format == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([
            "id", "target_name", "protein_uniprot_id", "smiles", "raw_score",
            "calibrated_probability", "predicted_pchembl", "decision_label",
            "applicability_domain_similarity", "disclaimer", "created_at",
        ])
        for p in rows:
            writer.writerow([
                p.id, p.target_name, p.protein_uniprot_id, p.smiles, p.raw_score,
                p.calibrated_probability, p.predicted_pchembl, p.decision_label,
                p.applicability_domain_similarity, p.disclaimer, p.created_at.isoformat(),
            ])
        return Response(
            content=buf.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": "attachment; filename=veridrug_dti_predictions.csv"},
        )

    return [
        {
            "id": p.id,
            "target_name": p.target_name,
            "protein_uniprot_id": p.protein_uniprot_id,
            "smiles": p.smiles,
            "raw_score": p.raw_score,
            "calibrated_probability": p.calibrated_probability,
            "predicted_pchembl": p.predicted_pchembl,
            "decision_label": p.decision_label,
            "applicability_domain_similarity": p.applicability_domain_similarity,
            "applicability_warning": p.applicability_warning,
            "evidence_summary": p.evidence_summary,
            "disclaimer": p.disclaimer,
            "created_at": p.created_at.isoformat(),
        }
        for p in rows
    ]
