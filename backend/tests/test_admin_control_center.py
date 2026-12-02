import io
import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_admin_control_center_rbac_and_all_endpoints(client: AsyncClient, researcher_user, admin_user):
    _, r_token = researcher_user
    _, a_token = admin_user
    r_headers = {"Authorization": f"Bearer {r_token}"}
    a_headers = {"Authorization": f"Bearer {a_token}"}

    # 1. Anonymous & non-admin blocked from admin-center routes
    assert (await client.get("/api/v1/admin-center/overview")).status_code == 401
    assert (await client.get("/api/v1/admin-center/overview", headers=r_headers)).status_code == 403
    assert (await client.get("/api/v1/admin-center/users", headers=r_headers)).status_code == 403
    assert (await client.get("/api/v1/admin-center/security/overview", headers=r_headers)).status_code == 403

    # Seed baseline & ML models as admin
    await client.post("/api/v1/diseases/seed-baseline", headers=a_headers)
    await client.post("/api/v1/ml/register-evaluations", headers=a_headers)

    # 2. Overview, Notifications, Search
    ov = await client.get("/api/v1/admin-center/overview", headers=a_headers)
    assert ov.status_code == 200
    ov_data = ov.json()
    assert ov_data["summary_cards"]["total_diseases"] >= 3
    assert ov_data["system_health"]["database_connected"] is True
    assert len(ov_data["research_stages"]) == 13

    notif = await client.get("/api/v1/admin-center/notifications", headers=a_headers)
    assert notif.status_code == 200
    assert len(notif.json()["items"]) >= 1

    search = await client.get("/api/v1/admin-center/search?q=Tuberculosis", headers=a_headers)
    assert search.status_code == 200
    assert len(search.json()["results"]) >= 1

    # 3. Architecture & Monitoring
    arch = await client.get("/api/v1/admin-center/architecture", headers=a_headers)
    assert arch.status_code == 200
    assert len(arch.json()["components"]) == 10

    mon = await client.get("/api/v1/admin-center/monitoring", headers=a_headers)
    assert mon.status_code == 200
    assert mon.json()["metrics"]["cpu_usage_percent"] >= 0.0

    # 4. Model Registry + Unvalidated Deployment Gate
    reg = await client.post(
        "/api/v1/admin-center/models/register",
        data={
            "name": "Experimental Unvalidated Model",
            "model_type": "xgboost_dti",
            "version": "0.0.1-test",
            "algorithm": "XGBoost",
            "task_type": "classification",
            "limitations": "Test unvalidated",
        },
        headers=a_headers,
    )
    assert reg.status_code == 201 or reg.status_code == 200
    unval_id = reg.json()["id"]

    blocked_deploy = await client.post(
        f"/api/v1/admin-center/models/{unval_id}/lifecycle",
        json={"action": "deploy", "reason": "Attempt unvalidated deploy"},
        headers=a_headers,
    )
    assert blocked_deploy.status_code == 409

    # Explicit override permits deployment
    ov_ok = await client.post(
        f"/api/v1/admin-center/models/{unval_id}/lifecycle",
        json={"action": "approve_override", "reason": "Authorized sandbox override"},
        headers=a_headers,
    )
    assert ov_ok.status_code == 200
    dep_ok = await client.post(
        f"/api/v1/admin-center/models/{unval_id}/lifecycle",
        json={"action": "deploy", "reason": "Deploy after override"},
        headers=a_headers,
    )
    assert dep_ok.status_code == 200
    assert dep_ok.json()["deployment_status"] == "deployed"

    # 5. Dataset Import with duplicate & invalid SMILES detection
    csv_payload = (
        "name,smiles,target_chembl_id\n"
        "Isoniazid,NNC(=O)c1ccncc1,CHEMBL1849\n"
        "Isoniazid_Dup,NNC(=O)c1ccncc1,CHEMBL1849\n"
        "BrokenMol,NOT_VALID_SMILES,CHEMBL1849\n"
    )
    imp = await client.post(
        "/api/v1/admin-center/datasets/import",
        data={"name": "Test TB Upload", "category": "bioactivity", "source_key": "upload", "version": "v1.0"},
        files={"file": ("tb_test.csv", io.BytesIO(csv_payload.encode()), "text/csv")},
        headers=a_headers,
    )
    assert imp.status_code == 200
    imp_data = imp.json()
    assert imp_data["record_count"] == 1
    assert imp_data["duplicate_count"] == 1
    assert imp_data["failed_record_count"] == 1
    assert imp_data["validation_status"] == "partial_warnings"

    # 6. Discovery Pipeline, API Registry, Users, Company, Security, Settings, Admin Reports
    pipe = await client.get("/api/v1/admin-center/pipeline/tasks", headers=a_headers)
    assert pipe.status_code == 200
    assert pipe.json()["total"] >= 2

    apis = await client.get("/api/v1/admin-center/apis", headers=a_headers)
    assert apis.status_code == 200
    assert len(apis.json()["endpoints"]) >= 20

    # Admin creating a scientist user; non-super_admin cannot create super_admin
    forbidden_sa = await client.post(
        "/api/v1/admin-center/users",
        json={"email": "sa@veridrug.org", "full_name": "SA", "role": "super_admin", "password": "Password123!"},
        headers=a_headers,
    )
    assert forbidden_sa.status_code == 403

    new_sci = await client.post(
        "/api/v1/admin-center/users",
        json={"email": "scientist@veridrug.org", "full_name": "Dr. Scientist", "role": "scientist", "password": "Password123!"},
        headers=a_headers,
    )
    assert new_sci.status_code == 201

    comp_patch = await client.patch(
        "/api/v1/admin-center/company",
        json={"website": "https://veridrug.org"},
        headers=a_headers,
    )
    assert comp_patch.status_code == 200

    sec = await client.get("/api/v1/admin-center/security/overview", headers=a_headers)
    assert sec.status_code == 200

    set_upd = await client.patch(
        "/api/v1/admin-center/settings/rate_limit_requests_per_minute",
        json={"value_json": {"value": 240}},
        headers=a_headers,
    )
    assert set_upd.status_code == 200

    pdf_rep = await client.post(
        "/api/v1/admin-center/reports/export",
        json={"report_type": "model_performance", "format": "pdf"},
        headers=a_headers,
    )
    assert pdf_rep.status_code == 200
    assert pdf_rep.content.startswith(b"%PDF-")

    csv_rep = await client.post(
        "/api/v1/admin-center/reports/export",
        json={"report_type": "dataset_quality", "format": "csv"},
        headers=a_headers,
    )
    assert csv_rep.status_code == 200
    assert "VeriDrug AI Admin Report" in csv_rep.text


@pytest.mark.asyncio
async def test_super_admin_experiments_and_session_revocation(client: AsyncClient, db_session, admin_user):
    from app.core.security import hash_password
    from app.models import User

    _, a_token = admin_user
    a_headers = {"Authorization": f"Bearer {a_token}"}

    # List experiments and available datasets
    exps = await client.get("/api/v1/admin-center/experiments", headers=a_headers)
    assert exps.status_code == 200
    assert "experiments" in exps.json()
    assert "available_datasets" in exps.json()

    # Seed super_admin directly and sign in via /auth/login to create a UserSession row
    sa = User(
        email="superadmin@veridrug.org",
        full_name="Root Super Administrator",
        organization="VeriDrug Platform Governance",
        role="super_admin",
        hashed_password=hash_password("VeriDrugSuper2026!"),
    )
    db_session.add(sa)
    await db_session.commit()

    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "superadmin@veridrug.org", "password": "VeriDrugSuper2026!"},
    )
    assert login_resp.status_code == 200
    sa_token = login_resp.json()["access_token"]
    sa_headers = {"Authorization": f"Bearer {sa_token}"}

    # Super admin can create another super_admin
    created_sa2 = await client.post(
        "/api/v1/admin-center/users",
        json={
            "email": "superadmin2@veridrug.org",
            "full_name": "Secondary Super Admin",
            "role": "super_admin",
            "password": "Password123!",
        },
        headers=sa_headers,
    )
    assert created_sa2.status_code == 201

    # Verify session exists in security overview, then revoke it and confirm token becomes invalid
    sec = await client.get("/api/v1/admin-center/security/overview", headers=sa_headers)
    assert sec.status_code == 200
    sessions = [s for s in sec.json()["active_sessions"] if s["email"] == "superadmin@veridrug.org" and not s["is_revoked"]]
    assert len(sessions) >= 1
    sess_id = sessions[0]["id"]

    rev = await client.post(f"/api/v1/admin-center/security/sessions/{sess_id}/revoke", headers=a_headers)
    assert rev.status_code == 200
    assert rev.json()["is_revoked"] is True

    me_after = await client.get("/api/v1/auth/me", headers=sa_headers)
    assert me_after.status_code == 401

