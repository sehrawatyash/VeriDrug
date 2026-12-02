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
