import json
from datetime import date
from pathlib import Path
from typing import Any
import httpx
import numpy as np
import pandas as pd
from rdkit import Chem
from rdkit.Chem.Scaffolds import MurckoScaffold

from app.core.config import BASE_DIR

RAW_DIR = BASE_DIR / "data" / "raw"
PROCESSED_DIR = BASE_DIR / "data" / "processed"
RAW_DIR.mkdir(parents=True, exist_ok=True)
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

TARGET_TO_UNIPROT = {
    "CHEMBL1849": "P9WGR1",    # M. tuberculosis inhA
    "CHEMBL2006": "P9WGY9",    # M. tuberculosis rpoB
    "CHEMBL3804751": "P9WJF1", # M. tuberculosis dprE1
    "CHEMBL1908385": "P9WI81", # M. tuberculosis pknB
    "CHEMBL203": "P00533",     # Human EGFR
    "CHEMBL4247": "Q9UM73",    # Human ALK
    "CHEMBL5145": "P15056",    # Human BRAF
    "CHEMBL1862": "P00519",    # Human ABL1
    "CHEMBL2971": "O60674",    # Human JAK2
}


def fetch_chembl_activities(max_per_target: int = 450) -> list[dict[str, Any]]:
    """
    Download real experimental bioactivity records from ChEMBL REST API
    for the target panel and save raw JSON before cleaning.
    """
    all_records: list[dict[str, Any]] = []
    headers = {"User-Agent": "VeriDrug-MLPipeline/1.0", "Accept": "application/json"}

    with httpx.Client(timeout=25.0, headers=headers) as client:
        for t_chembl, uniprot_id in TARGET_TO_UNIPROT.items():
            fetched_for_target = 0
            offset = 0
            page_size = 200
            while fetched_for_target < max_per_target:
                url = "https://www.ebi.ac.uk/chembl/api/data/activity.json"
                params = {
                    "target_chembl_id": t_chembl,
                    "standard_type__in": "IC50,Ki,Kd,EC50",
                    "limit": min(page_size, max_per_target - fetched_for_target),
                    "offset": offset,
                }
                resp = client.get(url, params=params)
                resp.raise_for_status()
                data = resp.json()
                acts = data.get("activities", [])
                if not acts:
                    break
                for a in acts:
                    a["_mapped_uniprot_id"] = uniprot_id
                all_records.extend(acts)
                fetched_for_target += len(acts)
                offset += len(acts)
                if not data.get("page_meta", {}).get("next"):
                    break

    raw_path = RAW_DIR / "chembl_bioactivities_raw.json"
    raw_path.write_text(json.dumps({
        "extraction_date": date.today().isoformat(),
        "source": "ChEMBL REST API",
        "record_count": len(all_records),
        "records": all_records,
    }))
    return all_records


def _compute_pchembl_or_none(row: dict[str, Any]) -> tuple[float | None, str]:
    pchembl = row.get("pchembl_value")
    rel = (row.get("standard_relation") or "").strip()
    units = (row.get("standard_units") or "").strip()
    val = row.get("standard_value")

    if pchembl is not None:
        try:
            return float(pchembl), "chembl_standardized"
        except (TypeError, ValueError):
            pass

    # Standardize nM censored or exact measurements when pChEMBL was omitted by ChEMBL (e.g. '>' censored inactives)
    if val is not None and units == "nM":
        try:
            v = float(val)
            if v > 0:
                computed = round(9.0 - float(np.log10(v)), 3)
                if rel in {">", ">="}:
                    return computed, "censored_inactive_standardized"
                if rel in {"=", "<", "<="}:
                    return computed, "derived_from_nM"
        except (TypeError, ValueError):
            pass
    return None, "unconvertible"


def clean_and_build_dataset(raw_records: list[dict[str, Any]] | None = None) -> pd.DataFrame:
    """
    Clean raw ChEMBL records:
    - Validate canonical SMILES & Murcko scaffold with RDKit
    - Standardize potency into pChEMBL
    - Apply documented experimental activity rules (never treat missing data as negative)
    - Deduplicate compound-target pairs using median pChEMBL
    """
    if raw_records is None:
        raw_path = RAW_DIR / "chembl_bioactivities_raw.json"
        if not raw_path.exists():
            raw_records = fetch_chembl_activities()
        else:
            raw_records = json.loads(raw_path.read_text())["records"]

    extraction_date = date.today().isoformat()
    cleaned_rows: list[dict[str, Any]] = []

    for rec in raw_records:
        smi = rec.get("canonical_smiles")
        if not smi:
            continue
        mol = Chem.MolFromSmiles(smi)
        if mol is None:
            continue

        # Quality flag check
        validity_comment = rec.get("data_validity_comment")
        if validity_comment and "Outside typical range" not in str(validity_comment):
            quality_flag = f"flagged:{validity_comment}"
            # Exclude invalid/duplicate-flagged records from ML training
            if "potential" in str(validity_comment).lower() or "error" in str(validity_comment).lower():
                continue
        else:
            quality_flag = "verified"

        pchembl_val, pot_note = _compute_pchembl_or_none(rec)
        if pchembl_val is None:
            continue

        rel = (rec.get("standard_relation") or "").strip()
        # Documented activity labeling rules:
        # Positive (1): exact or upper-bounded potent affinity pChEMBL >= 6.0 (<= 1 uM)
        # Negative (0): confirmed weak/inactive pChEMBL < 5.5 (> 3.16 uM), including '>' censored >= 3162 nM
        # Borderline [5.5, 6.0): excluded from binary label to prevent ambiguous threshold noise
        if pchembl_val >= 6.0 and rel in {"=", "<", "<=", ""}:
            binary_label = 1
        elif pchembl_val < 5.5 and rel in {"=", ">", ">=", ""}:
            binary_label = 0
        else:
            binary_label = -1  # ambiguous or mismatched relation

        can_smi = Chem.MolToSmiles(mol, canonical=True)
        inchikey = Chem.MolToInchiKey(mol)
        try:
            scaf = Chem.MolToSmiles(MurckoScaffold.GetScaffoldForMol(mol), canonical=True) or can_smi
        except Exception:
            scaf = can_smi

        cleaned_rows.append({
            "compound_chembl_id": rec.get("molecule_chembl_id"),
            "canonical_smiles": can_smi,
            "inchikey": inchikey,
            "murcko_scaffold": scaf,
            "protein_uniprot_id": rec.get("_mapped_uniprot_id") or TARGET_TO_UNIPROT.get(rec.get("target_chembl_id", "")),
            "target_chembl_id": rec.get("target_chembl_id"),
            "target_name": rec.get("target_pref_name") or rec.get("target_chembl_id"),
            "organism": rec.get("target_organism") or "",
            "assay_chembl_id": rec.get("assay_chembl_id"),
            "assay_type": rec.get("assay_type") or "B",
            "standard_type": rec.get("standard_type"),
            "standard_relation": rel or "=",
            "standard_value": rec.get("standard_value"),
            "standard_units": rec.get("standard_units"),
            "pchembl_value": round(float(pchembl_val), 3),
            "binary_label": binary_label,
            "is_exact_regression": 1 if (rel == "=" and rec.get("pchembl_value") is not None) else 0,
            "document_chembl_id": rec.get("document_chembl_id"),
            "publication_year": rec.get("document_year"),
            "source": "ChEMBL",
            "data_extraction_date": extraction_date,
            "quality_flags": f"{quality_flag};{pot_note}",
        })

    df = pd.DataFrame(cleaned_rows)
    if df.empty:
        raise RuntimeError("No valid ChEMBL records survived cleaning.")

    df["standard_value"] = pd.to_numeric(df["standard_value"], errors="coerce")
    df["pchembl_value"] = pd.to_numeric(df["pchembl_value"], errors="coerce")

    # Deduplicate on (inchikey, target_chembl_id) keeping median pChEMBL and resolving binary label deterministically
    df = df.sort_values("pchembl_value", ascending=False)
    grouped = df.groupby(["inchikey", "target_chembl_id"], as_index=False).agg({
        "compound_chembl_id": "first",
        "canonical_smiles": "first",
        "murcko_scaffold": "first",
        "protein_uniprot_id": "first",
        "target_name": "first",
        "organism": "first",
        "assay_chembl_id": "first",
        "assay_type": "first",
        "standard_type": "first",
        "standard_relation": "first",
        "standard_value": "median",
        "standard_units": "first",
        "pchembl_value": "median",
        "is_exact_regression": "max",
        "document_chembl_id": "first",
        "publication_year": "first",
        "source": "first",
        "data_extraction_date": "first",
        "quality_flags": "first",
    })

    # Re-apply binary rule after median aggregation
    def _relabel(row):
        p = float(row["pchembl_value"])
        rel = str(row["standard_relation"]).strip()
        if p >= 6.0 and rel in {"=", "<", "<=", ""}:
            return 1
        if p < 5.5 and rel in {"=", ">", ">=", ""}:
            return 0
        return -1

    grouped["binary_label"] = grouped.apply(_relabel, axis=1)
    out_csv = PROCESSED_DIR / "dti_cleaned_dataset.csv"
    grouped.to_csv(out_csv, index=False)
    return grouped
