import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_disease_workflow_and_chemistry_endpoints(auth_client: AsyncClient):
    client = auth_client
    # 1. Seed baseline data
    seed_resp = await client.post("/api/v1/diseases/seed-baseline")
    assert seed_resp.status_code == 200
    assert seed_resp.json()["diseases"] == 3

    # 2. Search disease by synonym
    syn_resp = await client.get("/api/v1/diseases?q=NSCLC")
    assert syn_resp.status_code == 200
    diseases = syn_resp.json()
    assert len(diseases) == 1
    assert diseases[0]["mondo_id"] == "MONDO:0005233"

    # 3. Full disease workflow retrieval
    wf_resp = await client.get(f"/api/v1/diseases/{diseases[0]['id']}/workflow")
    assert wf_resp.status_code == 200
    wf = wf_resp.json()
    assert len(wf["pathways"]) >= 1
    assert len(wf["targets"]) >= 2
    assert len(wf["compounds"]) >= 2
    assert len(wf["drugs"]) >= 2

    # 4. Target prioritization & pharmacology
    tgt_resp = await client.get("/api/v1/targets?min_tractability=0.7")
    assert tgt_resp.status_code == 200
    targets = tgt_resp.json()
    assert len(targets) >= 5
    assert targets[0]["priority_score"] >= targets[-1]["priority_score"]

    drugs_resp = await client.get("/api/v1/targets/pharmacology/drugs?q=Isoniazid")
    assert drugs_resp.status_code == 200
    assert len(drugs_resp.json()) == 1

    # 5. RDKit SMILES analysis (valid + invalid)
    ana = await client.post("/api/v1/compounds/analyze", json={"smiles": "NNC(=O)c1ccncc1", "name": "Isoniazid"})
    assert ana.status_code == 200
    ana_data = ana.json()
    assert "<svg" in ana_data["svg"]
    assert ana_data["rdkit_descriptors"]["molecular_formula"] == "C6H7N3O"
    assert ana_data["admet_profile"]["evidence_category"] == "computational_prediction"

    bad = await client.post("/api/v1/compounds/analyze", json={"smiles": "INVALID_SMILES_123"})
    assert bad.status_code == 422

    # 6. Virtual similarity screening
    screen = await client.post(
        "/api/v1/compounds/similarity-screen",
        json={"query_smiles": "NNC(=O)c1ccncc1", "min_tanimoto": 0.2},
    )
    assert screen.status_code == 200
    assert screen.json()["total_hits"] >= 1

    # 7. Molecular optimisation
    opt = await client.post("/api/v1/compounds/optimise", json={"smiles": "COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1"})
    assert opt.status_code == 200
    assert len(opt.json()["analogues"]) >= 3

    # 8. Candidate ranking with factor contributions
    rank = await client.post("/api/v1/compounds/rank", json={})
    assert rank.status_code == 200
    ranked = rank.json()["ranked_candidates"]
    assert len(ranked) >= 10
    assert ranked[0]["rank"] == 1
    assert "factor_contributions" in ranked[0]
