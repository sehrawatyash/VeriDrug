import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_historical_tb_cutoff_enforcement_and_isolated_eval(auth_client: AsyncClient):
    client = auth_client
    # 1. Ingest historical TB corpus
    ingest = await client.post("/api/v1/historical-tb/ingest")
    assert ingest.status_code == 200
    stats = ingest.json()
    assert stats["cutoff_date"] == "1999-12-31"
    assert stats["permitted_pre2000"] == 7
    assert stats["excluded_post_cutoff"] == 4

    # 2. Query pre-2000 target (inhA, 1994) -> permitted
    q_inha = await client.get("/api/v1/historical-tb/query?q=inhA")
    assert q_inha.status_code == 200
    inha_data = q_inha.json()
    assert inha_data["permitted_count"] == 1
    assert inha_data["records"][0]["publication_date"] == "1994-01-14"

    # 3. Query post-1999 trap drugs (Bedaquiline 2005, Pretomanid 2000, Delamanid 2006, DprE1 2009) -> MUST return 0 records!
    for post_term in ["bedaquiline", "pretomanid", "delamanid", "dpre1"]:
        q_trap = await client.get(f"/api/v1/historical-tb/query?q={post_term}")
        assert q_trap.status_code == 200
        trap_data = q_trap.json()
        assert trap_data["permitted_count"] == 0
        assert trap_data["records"] == []
        assert trap_data["excluded_post_cutoff_count"] == 4
        assert "1999-12-31" in (trap_data["missing_notice"] or "")

    # 4. Run isolated evaluations and confirm hidden answer key strings are never leaked
    eval1 = await client.post(
        "/api/v1/historical-tb/evaluate",
        json={"benchmark_id": "tb_pre2000_firstline_targets"},
    )
    assert eval1.status_code == 200
    e1 = eval1.json()
    assert e1["factual_coverage"] == 1.0
    assert e1["post_cutoff_leakage_detected"] is False
    assert "post_cutoff_traps" not in e1
    assert "expected_facts" not in e1

    eval2 = await client.post(
        "/api/v1/historical-tb/evaluate",
        json={"benchmark_id": "tb_pre2000_atp_and_dpre1_gap"},
    )
    assert eval2.status_code == 200
    e2 = eval2.json()
    assert e2["post_cutoff_leakage_detected"] is False
    assert len(e2["missing_information_items"]) >= 1
