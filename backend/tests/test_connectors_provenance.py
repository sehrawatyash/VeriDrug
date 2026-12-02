import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_sources_and_unfamiliar_disease_workflow(auth_client: AsyncClient, monkeypatch):
    client = auth_client
    await client.post("/api/v1/diseases/seed-baseline")

    # 1. Sources listing & provenance ledger
    src_resp = await client.get("/api/v1/sources")
    assert src_resp.status_code == 200
    sources = src_resp.json()["sources"]
    keys = {s["key"] for s in sources}
    assert {"chembl", "pubchem", "uniprot", "mondo", "doid", "reactome", "go", "pdb", "tdc", "ncbi_taxonomy"}.issubset(keys)

    ev_resp = await client.get("/api/v1/sources/evidence")
    assert ev_resp.status_code == 200
    assert len(ev_resp.json()) >= 5

    # 2. Local synonym detection ("TB" resolves locally to Tuberculosis)
    syn = await client.post("/api/v1/diseases/unfamiliar/investigate", json={"query": "TB"})
    assert syn.status_code == 200
    assert syn.json()["is_unfamiliar"] is False
    assert syn.json()["resolution_status"] == "synonym_resolved_locally"

    # 3. Unfamiliar disease external lookup (deterministic mocked external connector responses so tests stay offline-safe)
    from app.services import unfamiliar_disease_service as uds

    async def fake_ols(_q: str):
        return {
            "source": "MONDO / DOID (EBI OLS4)",
            "status": "ok",
            "terms": [{"ontology": "MONDO", "obo_id": "MONDO:0009061", "label": "cystic fibrosis", "description": "Autosomal recessive CFTR chloride channel disorder", "synonyms": ["CF", "Mucoviscidosis"]}],
            "retrieved_at": "2026-12-02T00:00:00Z",
        }

    async def fake_uniprot(_q: str, limit: int = 5):
        return {
            "source": "UniProtKB",
            "status": "ok",
            "proteins": [{"uniprot_id": "P13569", "name": "Cystic fibrosis transmembrane conductance regulator", "gene_symbol": "CFTR", "organism": "Homo sapiens", "sequence_length": 1480, "sequence": "MQRSPLEKASVVSKLFFSWTRPILRKGYRQRLE", "pdb_ids": ["5UAK"]}],
            "retrieved_at": "2026-12-02T00:00:00Z",
        }

    async def fake_chembl(_q: str, limit: int = 5):
        return {"source": "ChEMBL", "status": "ok", "molecules": [], "retrieved_at": "2026-12-02T00:00:00Z"}

    async def fake_reactome(_q: str):
        return {"source": "Reactome", "status": "unavailable", "pathways": [], "error": "Simulated timeout"}

    monkeypatch.setattr(uds, "search_ols4_disease", fake_ols)
    monkeypatch.setattr(uds, "search_uniprot_proteins", fake_uniprot)
    monkeypatch.setattr(uds, "search_chembl_molecules", fake_chembl)
    monkeypatch.setattr(uds, "search_reactome_pathways", fake_reactome)

    ext = await client.post("/api/v1/diseases/unfamiliar/investigate", json={"query": "Cystic Fibrosis"})
    assert ext.status_code == 200
    body = ext.json()
    assert body["is_unfamiliar"] is True
    assert len(body["verified_facts"]) >= 2
    assert len(body["missing_information"]) >= 2
    assert len(body["hypotheses"]) >= 1

    # 4. Save reviewed unfamiliar disease profile
    save = await client.post(
        "/api/v1/diseases/unfamiliar/save",
        json={
            "name": "cystic fibrosis",
            "mondo_id": "MONDO:0009061",
            "description": "CFTR disorder",
            "synonyms": ["CF", "Mucoviscidosis"],
            "proteins": body["protein_candidates"],
        },
    )
    assert save.status_code == 200
    assert save.json()["mondo_id"] == "MONDO:0009061"
