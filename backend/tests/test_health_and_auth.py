import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_health_endpoints(client: AsyncClient):
    resp = await client.get("/api/v1/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["service"] == "VeriDrug"
    assert body["historical_tb_cutoff"] == "1999-12-31"

    ready = await client.get("/api/v1/health/ready")
    assert ready.status_code == 200
    assert ready.json()["database"] == "connected"


@pytest.mark.asyncio
async def test_protected_routes_require_valid_authentication(client: AsyncClient):
    for path in [
        "/api/v1/dashboard/summary",
        "/api/v1/projects",
        "/api/v1/diseases",
        "/api/v1/targets",
        "/api/v1/compounds",
        "/api/v1/ml/models",
        "/api/v1/graph/query",
        "/api/v1/historical-tb/status",
        "/api/v1/reports",
    ]:
        unauth = await client.get(path)
        assert unauth.status_code == 401, f"Expected 401 for {path}"

        bad_tok = await client.get(path, headers={"Authorization": "Bearer invalid.jwt.token"})
        assert bad_tok.status_code == 401, f"Expected 401 on invalid token for {path}"


@pytest.mark.asyncio
async def test_register_login_invalid_credentials_and_rbac(client: AsyncClient, researcher_user, admin_user):
    # Invalid email format -> 422
    bad_fmt = await client.post(
        "/api/v1/auth/login",
        json={"email": "not-an-email", "password": "Password123!"},
    )
    assert bad_fmt.status_code == 422

    # Wrong password for existing researcher -> 401
    wrong_pw = await client.post(
        "/api/v1/auth/login",
        json={"email": "researcher@veridrug.org", "password": "WrongPassword999"},
    )
    assert wrong_pw.status_code == 401
    assert "invalid email or password" in wrong_pw.json()["detail"].lower()

    # Unknown email -> 401
    unknown_email = await client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@veridrug.org", "password": "SomePassword123!"},
    )
    assert unknown_email.status_code == 401
    assert "invalid email or password" in unknown_email.json()["detail"].lower()

    # Register new researcher
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "new.chemist@veridrug.org",
            "full_name": "Dr. Kai Patel",
            "organization": "Translational MedChem",
            "password": "StrongPassword99!",
            "research_focus": "Kinase inhibitors",
        },
    )
    assert reg.status_code == 201
    data = reg.json()
    assert data["user"]["role"] == "researcher"
    assert data["access_token"]

    # Duplicate email returns 409
    dup = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "new.chemist@veridrug.org",
            "full_name": "Dup User",
            "password": "StrongPassword99!",
        },
    )
    assert dup.status_code == 409

    # Login succeeds and unlocks protected dashboard
    login_resp = await client.post(
        "/api/v1/auth/login",
        json={"email": "new.chemist@veridrug.org", "password": "StrongPassword99!"},
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]

    dash = await client.get("/api/v1/dashboard/summary", headers={"Authorization": f"Bearer {token}"})
    assert dash.status_code == 200

    # Profile read
    me_resp = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "new.chemist@veridrug.org"

    # Researcher cannot list all users (admin only)
    _, r_token = researcher_user
    forbidden = await client.get("/api/v1/auth/users", headers={"Authorization": f"Bearer {r_token}"})
    assert forbidden.status_code == 403

    # Admin can list users
    _, a_token = admin_user
    allowed = await client.get("/api/v1/auth/users", headers={"Authorization": f"Bearer {a_token}"})
    assert allowed.status_code == 200
    assert len(allowed.json()) >= 3
