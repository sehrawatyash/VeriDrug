import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_knowledge_graph_query_filtering_and_expand(auth_client: AsyncClient):
    client = auth_client
    await client.post("/api/v1/diseases/seed-baseline")

    # 1. Full graph query
    full = await client.get("/api/v1/graph/query")
    assert full.status_code == 200
    data = full.json()
    assert data["total_nodes"] >= 15
    assert data["total_edges"] >= 15

    # 2. Filter experimental only vs computational only
    exp = await client.get("/api/v1/graph/query?evidence_filter=experimental")
    assert exp.status_code == 200
    assert all(e["is_experimental"] for e in exp.json()["edges"])

    # 3. Expand a specific node (MONDO:0018076 Tuberculosis)
    expand = await client.get("/api/v1/graph/expand?node_key=MONDO:0018076")
    assert expand.status_code == 200
    assert len(expand.json()["edges"]) >= 4
