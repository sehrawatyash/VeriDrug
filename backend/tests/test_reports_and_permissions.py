import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_reports_export_and_rbac_audit_permissions(client: AsyncClient, researcher_user, admin_user):
    _, r_token = researcher_user
    _, a_token = admin_user
    r_headers = {"Authorization": f"Bearer {r_token}"}

    await client.post("/api/v1/diseases/seed-baseline", headers=r_headers)
    await client.post("/api/v1/ml/register-evaluations", headers=r_headers)

    diseases = (await client.get("/api/v1/diseases?q=Tuberculosis", headers=r_headers)).json()
    tb_id = diseases[0]["id"]

    # 1. Generate scientific report
    gen = await client.post(
        "/api/v1/reports/generate",
        json={"disease_id": tb_id},
        headers=r_headers,
    )
    assert gen.status_code == 200
    rep = gen.json()
    md = rep["report_markdown"]
    for required_heading in [
        "1. Research Question",
        "2. Disease Overview",
        "3. Pathophysiology",
        "4. Biochemical Pathways",
        "5. Candidate Targets",
        "8. Drug–Target Interaction",
        "9. Machine-Learning Methodology",
        "10. ADMET & Toxicity",
        "11. Multi-Criteria Candidate Ranking",
        "13. Limitations",
        "14. Uncertainty",
        "15. Suggested Research Follow-Up",
    ]:
        assert required_heading in md

    # 2. Export Markdown, HTML, JSON, PDF (authenticated + unauthenticated rejected)
    unauth_pdf = await client.get(f"/api/v1/reports/{rep['id']}/export?format=pdf")
    assert unauth_pdf.status_code == 401

    for fmt, prefix in [
        ("markdown", "# VeriDrug Scientific Research Report"),
        ("html", "<!DOCTYPE html>"),
        ("json", '"ranked_top_5"'),
    ]:
        ex = await client.get(f"/api/v1/reports/{rep['id']}/export?format={fmt}", headers=r_headers)
        assert ex.status_code == 200
        assert prefix in ex.text

    pdf_resp = await client.get(f"/api/v1/reports/{rep['id']}/export?format=pdf", headers=r_headers)
    assert pdf_resp.status_code == 200
    assert pdf_resp.content.startswith(b"%PDF-")

    # 3. RBAC enforcement on audit logs and ML retrain
    anon_audit = await client.get("/api/v1/admin/audit-logs")
    assert anon_audit.status_code == 401

    res_audit = await client.get("/api/v1/admin/audit-logs", headers={"Authorization": f"Bearer {r_token}"})
    assert res_audit.status_code == 403

    res_own_audit = await client.get("/api/v1/admin/audit-logs/me", headers={"Authorization": f"Bearer {r_token}"})
    assert res_own_audit.status_code == 200
    assert any(log["action"] == "report_generated" for log in res_own_audit.json())

    res_retrain = await client.post("/api/v1/ml/train", headers={"Authorization": f"Bearer {r_token}"})
    assert res_retrain.status_code == 403

    adm_audit = await client.get("/api/v1/admin/audit-logs", headers={"Authorization": f"Bearer {a_token}"})
    assert adm_audit.status_code == 200
    assert len(adm_audit.json()) >= 1

    # 4. Settings readout requires auth and never exposes SECRET_KEY
    anon_cfg = await client.get("/api/v1/admin/settings")
    assert anon_cfg.status_code == 401
    cfg = await client.get("/api/v1/admin/settings", headers=r_headers)
    assert cfg.status_code == 200
    assert "secret_key" not in cfg.text.lower()
