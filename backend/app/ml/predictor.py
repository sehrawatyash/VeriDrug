import json
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from rdkit import Chem, DataStructs
from rdkit.Chem import AllChem

from app.core.config import BASE_DIR
from app.ml.featurizer import (
    COMPOUND_DESC_NAMES,
    MORGAN_N_BITS,
    extract_compound_features,
    extract_protein_features,
)

ARTIFACTS_DIR = BASE_DIR / "app" / "ml" / "artifacts"


def load_latest_artifacts(version: str = "1.0.0") -> dict[str, Any]:
    xgb_path = ARTIFACTS_DIR / f"xgb_dti_v{version}.joblib"
    reg_path = ARTIFACTS_DIR / f"xgb_pchembl_v{version}.joblib"
    fps_path = ARTIFACTS_DIR / f"train_fps_v{version}.joblib"
    report_path = ARTIFACTS_DIR / f"evaluation_report_v{version}.json"
    if not xgb_path.exists():
        raise FileNotFoundError(
            "Trained ML model artifacts not found. Run ML training pipeline first."
        )
    return {
        "xgb_bundle": joblib.load(xgb_path),
        "reg_bundle": joblib.load(reg_path) if reg_path.exists() else None,
        "train_fps": joblib.load(fps_path) if fps_path.exists() else [],
        "report": json.loads(report_path.read_text()) if report_path.exists() else {},
    }


def predict_dti(
    smiles: str,
    protein_sequence: str,
    target_name: str,
    protein_uniprot_id: str | None = None,
    version: str = "1.0.0",
) -> dict[str, Any]:
    artifacts = load_latest_artifacts(version=version)
    mol = Chem.MolFromSmiles(smiles.strip())
    if mol is None:
        raise ValueError(f"Invalid SMILES string: {smiles}")
    canonical_smiles = Chem.MolToSmiles(mol, canonical=True)

    comp_vec, desc_map = extract_compound_features(canonical_smiles)
    prot_vec = extract_protein_features(protein_sequence)
    X = np.concatenate([comp_vec, prot_vec]).reshape(1, -1).astype(np.float32)

    xgb_bundle = artifacts["xgb_bundle"]
    xgb_model = xgb_bundle["model"]
    calibrator = xgb_bundle["calibrator"]
    threshold = float(xgb_bundle["threshold"])

    raw_prob = float(xgb_model.predict_proba(X)[0, 1])
    eps = 1e-6
    p_clip = float(np.clip(raw_prob, eps, 1 - eps))
    logit = np.array([[np.log(p_clip / (1.0 - p_clip))]])
    cal_prob = float(calibrator.predict_proba(logit)[0, 1])

    predicted_pchembl = None
    if artifacts["reg_bundle"]:
        reg_model = artifacts["reg_bundle"]["model"]
        predicted_pchembl = round(float(reg_model.predict(X)[0]), 3)

    # Applicability domain: max Tanimoto similarity to ChEMBL training compounds
    gen = AllChem.GetMorganGenerator(radius=2, fpSize=MORGAN_N_BITS)
    q_fp = gen.GetFingerprint(mol)
    train_fps = artifacts["train_fps"]
    if train_fps:
        sims = DataStructs.BulkTanimotoSimilarity(q_fp, train_fps)
        max_sim = round(float(max(sims)), 4)
    else:
        max_sim = 0.0

    if max_sim >= 0.45:
        ad_warning = None
    elif max_sim >= 0.28:
        ad_warning = f"Moderate applicability-domain distance (nearest training Tanimoto = {max_sim:.2f}). Interpret with caution."
    else:
        ad_warning = f"Out-of-domain chemical scaffold (nearest training Tanimoto = {max_sim:.2f} < 0.28). Prediction reliability is reduced."

    if not protein_sequence or len(protein_sequence) < 20:
        ad_warning = "Protein sequence unavailable; sequence-derived features defaulted to zero vector."

    decision = "Predicted Active" if cal_prob >= threshold else "Predicted Inactive"

    return {
        "canonical_smiles": canonical_smiles,
        "target_name": target_name,
        "protein_uniprot_id": protein_uniprot_id,
        "model_version": version,
        "algorithm": "XGBoost DTI Classifier (Platt-Calibrated)",
        "raw_score": round(raw_prob, 4),
        "calibrated_probability": round(cal_prob, 4),
        "decision_threshold": threshold,
        "decision_label": decision,
        "predicted_pchembl": predicted_pchembl,
        "applicability_domain_similarity": max_sim,
        "applicability_warning": ad_warning,
        "molecular_descriptors": {k: round(v, 3) for k, v in desc_map.items()},
        "top_global_features": xgb_bundle.get("top_features", [])[:8],
        "evidence_category": "computational_prediction",
        "disclaimer": (
            "Computational prediction only (XGBoost DTI + Platt calibration + XGBoost pChEMBL regressor). "
            "Not an experimentally confirmed drug-target interaction or clinical potency measurement."
        ),
    }
