import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
import httpx

from app.core.config import BASE_DIR, get_settings

RAW_CONNECTOR_DIR = BASE_DIR / "data" / "raw" / "connectors"
RAW_CONNECTOR_DIR.mkdir(parents=True, exist_ok=True)


def _headers() -> dict[str, str]:
    settings = get_settings()
    return {"User-Agent": settings.SCIENTIFIC_API_USER_AGENT, "Accept": "application/json"}


def _save_raw_snapshot(source_key: str, query_slug: str, payload: Any) -> str:
    safe_slug = "".join(c if c.isalnum() or c in "-_" else "_" for c in query_slug)[:60]
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    path = RAW_CONNECTOR_DIR / f"{source_key}_{safe_slug}_{ts}.json"
    path.write_text(json.dumps(payload, indent=2, default=str))
    return str(path.relative_to(BASE_DIR))


async def search_ols4_disease(query: str) -> dict[str, Any]:
    """Query EBI OLS4 for MONDO and DOID disease ontology matches."""
    settings = get_settings()
    if not settings.ENABLE_EXTERNAL_LIVE_APIS:
        return {"source": "MONDO/DOID (OLS4)", "status": "disabled", "terms": [], "error": "External API calls disabled"}

    url = "https://www.ebi.ac.uk/ols4/api/search"
    params = {"q": query, "ontology": "mondo,doid", "rows": 5, "exact": "false"}
    try:
        async with httpx.AsyncClient(timeout=settings.SCIENTIFIC_API_TIMEOUT_SECONDS) as client:
            r = await client.get(url, params=params, headers=_headers())
            r.raise_for_status()
            data = r.json()
        raw_path = _save_raw_snapshot("ols4", query, data)
        docs = data.get("response", {}).get("docs", [])
        terms = []
        for doc in docs:
            terms.append({
                "ontology": (doc.get("ontology_name") or "").upper(),
                "obo_id": doc.get("obo_id"),
                "label": doc.get("label"),
                "description": (doc.get("description") or [""])[0] if isinstance(doc.get("description"), list) else doc.get("description"),
                "synonyms": doc.get("synonym") or [],
                "iri": doc.get("iri"),
            })
        return {
            "source": "MONDO / DOID (EBI OLS4)",
            "status": "ok",
            "terms": terms,
            "raw_snapshot": raw_path,
            "retrieved_at": datetime.now(timezone.utc).isoformat(),
        }
    except Exception as exc:
        return {"source": "MONDO / DOID (EBI OLS4)", "status": "unavailable", "terms": [], "error": str(exc)}


async def search_uniprot_proteins(query: str, limit: int = 5) -> dict[str, Any]:
    """Query reviewed UniProtKB entries matching a disease or target keyword."""
    settings = get_settings()
    if not settings.ENABLE_EXTERNAL_LIVE_APIS:
        return {"source": "UniProtKB", "status": "disabled", "proteins": [], "error": "External API calls disabled"}

    url = "https://rest.uniprot.org/uniprotkb/search"
    params = {
        "query": f"({query}) AND (reviewed:true)",
        "size": limit,
        "format": "json",
    }
    try:
        async with httpx.AsyncClient(timeout=settings.SCIENTIFIC_API_TIMEOUT_SECONDS) as client:
            r = await client.get(url, params=params, headers=_headers())
            r.raise_for_status()
            data = r.json()
        raw_path = _save_raw_snapshot("uniprot", query, data)
        proteins = []
        for entry in data.get("results", []):
            acc = entry.get("primaryAccession")
            pname = (
                entry.get("proteinDescription", {})
                .get("recommendedName", {})
                .get("fullName", {})
                .get("value")
                or acc
            )
            genes = [g.get("geneName", {}).get("value") for g in entry.get("genes", []) if g.get("geneName")]
            org = entry.get("organism", {}).get("scientificName", "")
            seq = entry.get("sequence", {}).get("value", "")
            pdbs = [x.get("id") for x in entry.get("uniProtKBCrossReferences", []) if x.get("database") == "PDB"][:6]
            proteins.append({
                "uniprot_id": acc,
                "name": pname,
                "gene_symbol": genes[0] if genes else acc,
                "organism": org,
                "sequence_length": len(seq),
                "sequence": seq,
                "pdb_ids": pdbs,
            })
        return {
            "source": "UniProtKB",
            "status": "ok",
            "proteins": proteins,
            "raw_snapshot": raw_path,
            "retrieved_at": datetime.now(timezone.utc).isoformat(),
        }
    except Exception as exc:
        return {"source": "UniProtKB", "status": "unavailable", "proteins": [], "error": str(exc)}


async def search_chembl_molecules(query: str, limit: int = 5) -> dict[str, Any]:
    """Query ChEMBL molecule search endpoint."""
    settings = get_settings()
    if not settings.ENABLE_EXTERNAL_LIVE_APIS:
        return {"source": "ChEMBL", "status": "disabled", "molecules": [], "error": "External API calls disabled"}

    url = "https://www.ebi.ac.uk/chembl/api/data/molecule/search.json"
    try:
        async with httpx.AsyncClient(timeout=settings.SCIENTIFIC_API_TIMEOUT_SECONDS) as client:
            r = await client.get(url, params={"q": query, "limit": limit}, headers=_headers())
            r.raise_for_status()
            data = r.json()
        raw_path = _save_raw_snapshot("chembl", query, data)
        mols = []
        for m in data.get("molecules", []):
            struct = m.get("molecule_structures") or {}
            mols.append({
                "chembl_id": m.get("molecule_chembl_id"),
                "pref_name": m.get("pref_name") or m.get("molecule_chembl_id"),
                "max_phase": m.get("max_phase"),
                "canonical_smiles": struct.get("canonical_smiles"),
                "first_approval": m.get("first_approval"),
            })
        return {
            "source": "ChEMBL",
            "status": "ok",
            "molecules": mols,
            "raw_snapshot": raw_path,
            "retrieved_at": datetime.now(timezone.utc).isoformat(),
        }
    except Exception as exc:
        return {"source": "ChEMBL", "status": "unavailable", "molecules": [], "error": str(exc)}


async def search_reactome_pathways(query: str) -> dict[str, Any]:
    """Query Reactome ContentService with graceful timeout handling."""
    settings = get_settings()
    if not settings.ENABLE_EXTERNAL_LIVE_APIS:
        return {"source": "Reactome", "status": "disabled", "pathways": [], "error": "External API calls disabled"}

    url = "https://reactome.org/ContentService/search/query"
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            r = await client.get(url, params={"query": query, "types": "Pathway", "cluster": "true"}, headers=_headers())
            r.raise_for_status()
            data = r.json()
        raw_path = _save_raw_snapshot("reactome", query, data)
        pathways = []
        for grp in data.get("results", []):
            for ent in grp.get("entries", [])[:5]:
                pathways.append({
                    "stable_id": ent.get("stId"),
                    "name": ent.get("name"),
                    "species": ent.get("species"),
                })
        return {
            "source": "Reactome",
            "status": "ok",
            "pathways": pathways[:6],
            "raw_snapshot": raw_path,
            "retrieved_at": datetime.now(timezone.utc).isoformat(),
        }
    except Exception as exc:
        return {"source": "Reactome", "status": "unavailable", "pathways": [], "error": str(exc)}


async def fetch_pubchem_compound(name: str) -> dict[str, Any]:
    settings = get_settings()
    if not settings.ENABLE_EXTERNAL_LIVE_APIS:
        return {"source": "PubChem", "status": "disabled", "error": "External API calls disabled"}

    url = f"https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/{name}/property/CanonicalSMILES,MolecularFormula,MolecularWeight/JSON"
    try:
        async with httpx.AsyncClient(timeout=settings.SCIENTIFIC_API_TIMEOUT_SECONDS) as client:
            r = await client.get(url, headers=_headers())
            r.raise_for_status()
            data = r.json()
        props = data.get("PropertyTable", {}).get("Properties", [])
        return {"source": "PubChem", "status": "ok", "properties": props[0] if props else None}
    except Exception as exc:
        return {"source": "PubChem", "status": "unavailable", "error": str(exc)}


async def probe_source_connectivity(source_key: str) -> dict[str, Any]:
    """Verify live reachability of a registered scientific source."""
    probes = {
        "chembl": "https://www.ebi.ac.uk/chembl/api/data/status.json",
        "uniprot": "https://rest.uniprot.org/uniprotkb/P9WGR1.json",
        "pubchem": "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/isoniazid/cids/JSON",
        "mondo": "https://www.ebi.ac.uk/ols4/api/ontologies/mondo",
        "doid": "https://www.ebi.ac.uk/ols4/api/ontologies/doid",
        "go": "https://www.ebi.ac.uk/ols4/api/ontologies/go",
        "reactome": "https://reactome.org/ContentService/data/database/version",
        "pdb": "https://data.rcsb.org/rest/v1/core/entry/4TZK",
        "ncbi_taxonomy": "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=taxonomy&id=1773&retmode=json",
        "tdc": "https://tdcommons.ai",
    }
    url = probes.get(source_key)
    if not url:
        return {"key": source_key, "reachable": False, "detail": "Unknown source key"}
    try:
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
            r = await client.get(url, headers=_headers())
            return {"key": source_key, "reachable": r.status_code < 400, "http_status": r.status_code}
    except Exception as exc:
        return {"key": source_key, "reachable": False, "detail": str(exc)}
