import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_ml_models_evaluations_and_prediction_workflow(auth_client: AsyncClient):
    client = auth_client
    # Seed baseline proteins/targets first
    await client.post("/api/v1/diseases/seed-baseline")

    # 1. Register / fetch ML models and evaluations synced from real trained ChEMBL artifacts
    sync_resp = await client.post("/api/v1/ml/register-evaluations")
    assert sync_resp.status_code == 200

    models_resp = await client.get("/api/v1/ml/models")
    assert models_resp.status_code == 200
    models = models_resp.json()
    assert len(models) == 4
    types = {m["model_type"] for m in models}
    assert {"xgboost_dti", "rf_baseline", "deep_dti", "xgboost_regressor"} == types
    for m in models:
        assert len(m["evaluations"]) >= 2
        assert m["limitations"]

    # 2. Fetch a real target (e.g., inhA or EGFR) and run DTI prediction
    targets = (await client.get("/api/v1/targets?q=EGFR")).json()
    assert len(targets) >= 1
    egfr_id = targets[0]["id"]

    pred_resp = await client.post(
        "/api/v1/ml/predict",
        json={
            "target_id": egfr_id,
            "smiles": "COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1",
        },
    )
    assert pred_resp.status_code == 200
    pred = pred_resp.json()
    assert 0.0 <= pred["calibrated_probability"] <= 1.0
    assert pred["predicted_pchembl"] is not None
    assert pred["evidence_category"] == "computational_prediction"
    assert "not an experimentally confirmed" in pred["disclaimer"].lower()
    assert "<svg" in pred["svg"]

    # 3. Verify out-of-domain warning triggers on unusual scaffold
    odd_pred = await client.post(
        "/api/v1/ml/predict",
        json={
            "target_id": egfr_id,
            "smiles": "CCCCCCCCCCCCCCCCCCCC(=O)O",
        },
    )
    assert odd_pred.status_code == 200
    assert odd_pred.json()["applicability_warning"] is not None

    # 4. CSV export works
    csv_resp = await client.get("/api/v1/ml/predictions?format=csv")
    assert csv_resp.status_code == 200
    assert "calibrated_probability" in csv_resp.text


async def test_ml_validation_suite_and_multimodel_predict(auth_client, db_session):
    from app.services.seed_service import seed_baseline_scientific_data

    await seed_baseline_scientific_data(db_session)
    reg_resp = await auth_client.post("/api/v1/ml/register-evaluations")
    assert reg_resp.status_code == 200

    # 1. Live validation endpoint executes real artifact, leakage, benchmark, and biological gates
    val_resp = await auth_client.post("/api/v1/ml/validate")
    assert val_resp.status_code == 200
    val_body = val_resp.json()
    assert val_body["overall_passed"] is True
    assert val_body["models_checked"] == 4
    expected_gates = {
        "artifact_integrity",
        "feature_schema_compatibility",
        "zero_scaffold_leakage",
        "benchmark_quality_gates",
        "biological_sanity_check",
    }
    for res in val_body["results"]:
        assert res["passed"] is True
        gate_ids = {chk["id"] for chk in res["checks"]}
        assert expected_gates.issubset(gate_ids)

    # 2. All three classification models run real inference and return consensus breakdown + local signals
    gefitinib = "COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1"
    for m_type in ("xgboost_dti", "rf_baseline", "deep_dti"):
        pred_resp = await auth_client.post(
            "/api/v1/ml/predict",
            json={
                "protein_uniprot_id": "P00533",
                "smiles": gefitinib,
                "model_type": m_type,
            },
        )
        assert pred_resp.status_code == 200, pred_resp.text
        pred = pred_resp.json()
        assert pred["model_type"] == m_type
        assert pred["model_validation_status"] == "validated"
        assert pred["inference_ms"] >= 0
        assert 0.0 <= pred["consensus_probability"] <= 1.0
        assert len(pred["model_breakdown"]) == 3
        assert len(pred["local_feature_signals"]) >= 1
        assert pred["decision_label"] == "Predicted Active"


async def test_ml_registry_enforcement_and_failed_validation(client, db_session, admin_user):
    from sqlalchemy import select

    from app.core.config import BASE_DIR
    from app.models.ml import ModelVersion
    from app.services.seed_service import seed_baseline_scientific_data

    _, admin_token = admin_user
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    await seed_baseline_scientific_data(db_session)
    assert (await client.post("/api/v1/ml/register-evaluations", headers=admin_headers)).status_code == 200

    rf_mv = (
        await db_session.execute(
            select(ModelVersion).where(
                ModelVersion.model_type == "rf_baseline",
                ModelVersion.version == "1.0.0",
            )
        )
    ).scalar_one()

    gefitinib = "COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1"

    # 1. Deactivating rf_baseline in Model Registry blocks inference with HTTP 503
    deact = await client.post(
        f"/api/v1/admin-center/models/{rf_mv.id}/lifecycle",
        headers=admin_headers,
        json={"action": "deactivate", "reason": "Pytest registry enforcement check"},
    )
    assert deact.status_code == 200

    blocked = await client.post(
        "/api/v1/ml/predict",
        headers=admin_headers,
        json={
            "protein_uniprot_id": "P00533",
            "smiles": gefitinib,
            "model_type": "rf_baseline",
        },
    )
    assert blocked.status_code == 503

    # Re-deploy restores live inference
    redeploy = await client.post(
        f"/api/v1/admin-center/models/{rf_mv.id}/lifecycle",
        headers=admin_headers,
        json={"action": "deploy", "reason": "Restore verified RF model"},
    )
    assert redeploy.status_code == 200
    restored = await client.post(
        "/api/v1/ml/predict",
        headers=admin_headers,
        json={
            "protein_uniprot_id": "P00533",
            "smiles": gefitinib,
            "model_type": "rf_baseline",
        },
    )
    assert restored.status_code == 200

    # 2. Registering an unvalidated stub model fails live validate-run and blocks deploy (409)
    stub_path = BASE_DIR / "app/ml/artifacts/custom_xgboost_dti_v9.9.9-pytest.json"
    try:
        reg_stub = await client.post(
            "/api/v1/admin-center/models/register",
            headers=admin_headers,
            data={
                "name": "Unverified Stub XGB",
                "model_type": "xgboost_dti",
                "version": "9.9.9-pytest",
                "algorithm": "XGBoost",
                "task_type": "classification",
                "limitations": "Invalid stub for pytest",
            },
        )
        assert reg_stub.status_code == 200
        stub_id = reg_stub.json()["id"]

        val_fail = await client.post(
            f"/api/v1/admin-center/models/{stub_id}/validate-run",
            headers=admin_headers,
        )
        assert val_fail.status_code == 200
        fail_body = val_fail.json()
        assert fail_body["passed"] is False
        assert fail_body["validation_status"] == "validation_failed"

        deploy_blocked = await client.post(
            f"/api/v1/admin-center/models/{stub_id}/lifecycle",
            headers=admin_headers,
            json={"action": "deploy", "reason": "Should be rejected when validation failed"},
        )
        assert deploy_blocked.status_code == 409
    finally:
        if stub_path.exists():
            stub_path.unlink()

