import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_complete_end_to_end_researcher_workflow(auth_client: AsyncClient):
    client = auth_client
    # 1. Initialize complete demo environment via API without editing DB manually
    init_resp = await client.post("/api/v1/demo/initialize")
    assert init_resp.status_code == 200
    init_data = init_resp.json()
    assert init_data["status"] == "ready"
    assert init_data["historical_leakage"] is False

    # 2. Verify presentation overview
    ov = await client.get("/api/v1/demo/overview")
    assert ov.status_code == 200
    assert ov.json()["initialized"] is True
    assert ov.json()["evaluated_models_count"] == 4

    # 3. Create a new research project
    proj = await client.post(
        "/api/v1/projects",
        json={
            "title": "E2E NSCLC Candidate Triage",
            "research_question": "Rank EGFR inhibitors with ADMET and calibrated DTI prediction.",
        },
    )
    assert proj.status_code == 201
    proj_id = proj.json()["id"]

    # 4. Search NSCLC disease & inspect workflow
    diseases = (await client.get("/api/v1/diseases?q=NSCLC")).json()
    nsclc_id = diseases[0]["id"]
    wf = (await client.get(f"/api/v1/diseases/{nsclc_id}/workflow")).json()
    egfr_target_id = wf["targets"][0]["id"]

    # 5. Run live XGBoost DTI prediction linked to project
    pred = await client.post(
        "/api/v1/ml/predict",
        json={
            "project_id": proj_id,
            "target_id": egfr_target_id,
            "smiles": "COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1",
        },
    )
    assert pred.status_code == 200
    assert pred.json()["calibrated_probability"] > 0.5

    # 6. Rank candidates & generate report
    rank = await client.post("/api/v1/compounds/rank", json={})
    assert rank.status_code == 200
    assert len(rank.json()["ranked_candidates"]) >= 10

    rep = await client.post(
        "/api/v1/reports/generate",
        json={"disease_id": nsclc_id, "project_id": proj_id},
    )
    assert rep.status_code == 200
    assert "VeriDrug Scientific Research Report" in rep.json()["report_markdown"]

    # 7. Dashboard reflects live aggregated records
    dash = (await client.get("/api/v1/dashboard/summary")).json()
    assert dash["counts"]["diseases"] >= 3
    assert dash["counts"]["predictions"] >= 3
    assert len(dash["model_summaries"]) >= 1
