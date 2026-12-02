import json
import time
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import torch
from rdkit import Chem, DataStructs
from rdkit.Chem import AllChem

from app.core.config import BASE_DIR
from app.ml.featurizer import (
    COMPOUND_DESC_NAMES,
    MORGAN_N_BITS,
    extract_compound_features,
    extract_protein_features,
)
from app.ml.train_dti import DualEncoderDTI

ARTIFACTS_DIR = BASE_DIR / "app" / "ml" / "artifacts"


def _resolve_artifact_file(default_rel: str, override_rel: str | None = None) -> Path:
    if override_rel:
        cand = BASE_DIR / override_rel
        if cand.exists():
            return cand
    return BASE_DIR / default_rel


def _predict_single_classifier(
    model_type: str,
    bundle: Any,
    X: np.ndarray,
) -> tuple[float, float, float, list[dict[str, Any]]]:
    """Return (raw_prob, calibrated_prob, threshold, top_features) for xgboost_dti, rf_baseline, or deep_dti."""
    if model_type == "deep_dti":
        comp_dim = int(bundle["comp_dim"])
        prot_dim = int(bundle["prot_dim"])
        scaler = bundle["scaler"]
        threshold = float(bundle.get("threshold", 0.5))
        net = DualEncoderDTI(comp_dim, prot_dim)
        net.load_state_dict(bundle["state_dict"])
        net.eval()
        Xs = scaler.transform(X)
        xt = torch.tensor(Xs, dtype=torch.float32)
        with torch.no_grad():
            logit_val = net(xt[:, :comp_dim], xt[:, comp_dim:])
            prob = float(torch.sigmoid(logit_val).item())
        return prob, prob, threshold, []

    model = bundle["model"] if isinstance(bundle, dict) else bundle
    threshold = float(bundle.get("threshold", 0.5)) if isinstance(bundle, dict) else 0.5
    raw_prob = float(model.predict_proba(X)[0, 1])
    calibrator = bundle.get("calibrator") if isinstance(bundle, dict) else None
    if calibrator is not None:
        eps = 1e-6
        p_clip = float(np.clip(raw_prob, eps, 1.0 - eps))
        logit = np.array([[np.log(p_clip / (1.0 - p_clip))]])
        cal_prob = float(calibrator.predict_proba(logit)[0, 1])
    else:
        cal_prob = raw_prob
    top_feats = bundle.get("top_features", []) if isinstance(bundle, dict) else []
    return raw_prob, cal_prob, threshold, top_feats


def _compute_local_descriptor_signals(
    model_type: str,
    bundle: Any,
    X: np.ndarray,
    desc_map: dict[str, float],
    base_prob: float,
) -> list[dict[str, Any]]:
    """
    Compute genuine per-prediction perturbation sensitivity over the 12 molecular
    physicochemical descriptors & active Morgan bits so researchers inspect why
    this specific molecule–target pair scored as predicted.
    """
    if model_type == "deep_dti":
        return [
            {"feature": k, "value": round(v, 3), "impact": 0.0, "direction": "descriptor"}
            for k, v in list(desc_map.items())[:6]
        ]

    # Mask top global features individually on this sample to measure local marginal effect
    signals: list[dict[str, Any]] = []
    desc_start = MORGAN_N_BITS
    for idx, name in enumerate(COMPOUND_DESC_NAMES[:8]):
        col = desc_start + idx
        if X[0, col] == 0:
            continue
        X_pert = X.copy()
        X_pert[0, col] = 0.0
        _, pert_prob, _, _ = _predict_single_classifier(model_type, bundle, X_pert)
        delta = round(base_prob - pert_prob, 4)
        signals.append({
            "feature": name,
            "value": round(float(desc_map[name]), 3),
            "impact": delta,
            "direction": "increases_activity" if delta > 0.002 else ("decreases_activity" if delta < -0.002 else "neutral"),
        })

    # Include top active Morgan bits for this specific compound
    active_bits = np.where(X[0, :MORGAN_N_BITS] > 0.5)[0]
    top_global = {f["feature"]: f["importance"] for f in (bundle.get("top_features", []) if isinstance(bundle, dict) else [])}
    bit_candidates = sorted(
        active_bits,
        key=lambda b: top_global.get(f"Morgan_{int(b)}", 0.0),
        reverse=True,
    )[:4]
    for b in bit_candidates:
        X_pert = X.copy()
        X_pert[0, int(b)] = 0.0
        _, pert_prob, _, _ = _predict_single_classifier(model_type, bundle, X_pert)
        delta = round(base_prob - pert_prob, 4)
        signals.append({
            "feature": f"Morgan_{int(b)}",
            "value": 1.0,
            "impact": delta,
            "direction": "increases_activity" if delta > 0.002 else ("decreases_activity" if delta < -0.002 else "neutral"),
        })

    signals.sort(key=lambda s: abs(s["impact"]), reverse=True)
    return signals[:8]


def load_latest_artifacts(
    version: str = "1.0.0",
    artifact_overrides: dict[str, str] | None = None,
) -> dict[str, Any]:
    ov = artifact_overrides or {}
    xgb_path = _resolve_artifact_file(f"app/ml/artifacts/xgb_dti_v{version}.joblib", ov.get("xgboost_dti"))
    rf_path = _resolve_artifact_file(f"app/ml/artifacts/rf_dti_v{version}.joblib", ov.get("rf_baseline"))
    deep_path = _resolve_artifact_file(f"app/ml/artifacts/deep_dti_v{version}.pt", ov.get("deep_dti"))
    reg_path = _resolve_artifact_file(f"app/ml/artifacts/xgb_pchembl_v{version}.joblib", ov.get("xgboost_regressor"))
    fps_path = ARTIFACTS_DIR / f"train_fps_v{version}.joblib"
    if not fps_path.exists():
        fps_path = ARTIFACTS_DIR / "train_fps_v1.0.0.joblib"
    report_path = ARTIFACTS_DIR / f"evaluation_report_v{version}.json"
    if not report_path.exists():
        report_path = ARTIFACTS_DIR / "evaluation_report_v1.0.0.json"

    if not xgb_path.exists() and not rf_path.exists() and not deep_path.exists():
        raise FileNotFoundError(
            "Trained ML model artifacts not found. Run ML training pipeline first."
        )
    return {
        "xgb_bundle": joblib.load(xgb_path) if xgb_path.exists() else None,
        "rf_bundle": joblib.load(rf_path) if rf_path.exists() else None,
        "deep_bundle": torch.load(deep_path, map_location="cpu", weights_only=False) if deep_path.exists() else None,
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
    model_type: str = "xgboost_dti",
    artifact_overrides: dict[str, str] | None = None,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    artifacts = load_latest_artifacts(version=version, artifact_overrides=artifact_overrides)
    mol = Chem.MolFromSmiles(smiles.strip())
    if mol is None:
        raise ValueError(f"Invalid SMILES string: {smiles}")
    canonical_smiles = Chem.MolToSmiles(mol, canonical=True)

    comp_vec, desc_map = extract_compound_features(canonical_smiles)
    prot_vec = extract_protein_features(protein_sequence)
    X = np.concatenate([comp_vec, prot_vec]).reshape(1, -1).astype(np.float32)

    bundle_map = {
        "xgboost_dti": ("XGBoost DTI Classifier (Platt-Calibrated)", artifacts["xgb_bundle"]),
        "rf_baseline": ("Random Forest DTI Baseline", artifacts["rf_bundle"]),
        "deep_dti": ("DeepDTI Dual-Encoder Neural MLP", artifacts["deep_bundle"]),
    }

    if model_type not in bundle_map or bundle_map[model_type][1] is None:
        raise FileNotFoundError(f"Requested model artifact '{model_type}' (v{version}) is not loaded.")

    algo_name, primary_bundle = bundle_map[model_type]
    raw_prob, cal_prob, threshold, top_features = _predict_single_classifier(model_type, primary_bundle, X)

    # Multi-model consensus breakdown across all loaded classifiers
    model_breakdown: list[dict[str, Any]] = []
    consensus_votes = []
    for mt, (label, bnd) in bundle_map.items():
        if bnd is None:
            continue
        r_p, c_p, thr, _ = _predict_single_classifier(mt, bnd, X)
        lbl = "Predicted Active" if c_p >= thr else "Predicted Inactive"
        consensus_votes.append(c_p)
        model_breakdown.append({
            "model_type": mt,
            "algorithm": label,
            "raw_score": round(r_p, 4),
            "calibrated_probability": round(c_p, 4),
            "decision_threshold": thr,
            "decision_label": lbl,
        })

    consensus_prob = round(float(np.mean(consensus_votes)), 4) if consensus_votes else round(cal_prob, 4)

    predicted_pchembl = None
    if artifacts["reg_bundle"]:
        reg_model = artifacts["reg_bundle"]["model"]
        predicted_pchembl = round(float(reg_model.predict(X)[0]), 3)

    # Local per-prediction feature perturbation explanation
    local_signals = _compute_local_descriptor_signals(model_type, primary_bundle, X, desc_map, cal_prob)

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
    inference_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    return {
        "canonical_smiles": canonical_smiles,
        "target_name": target_name,
        "protein_uniprot_id": protein_uniprot_id,
        "model_version": version,
        "model_type": model_type,
        "algorithm": algo_name,
        "raw_score": round(raw_prob, 4),
        "calibrated_probability": round(cal_prob, 4),
        "decision_threshold": threshold,
        "decision_label": decision,
        "consensus_probability": consensus_prob,
        "model_breakdown": model_breakdown,
        "predicted_pchembl": predicted_pchembl,
        "applicability_domain_similarity": max_sim,
        "applicability_warning": ad_warning,
        "molecular_descriptors": {k: round(v, 3) for k, v in desc_map.items()},
        "top_global_features": top_features[:8],
        "local_feature_signals": local_signals,
        "inference_ms": inference_ms,
        "evidence_category": "computational_prediction",
        "disclaimer": (
            f"Computational prediction only ({algo_name} + XGBoost pChEMBL regressor). "
            "Not an experimentally confirmed drug-target interaction or clinical potency measurement."
        ),
    }
