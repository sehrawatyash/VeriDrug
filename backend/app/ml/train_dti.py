import json
import os
os.environ.setdefault("KMP_DUPLICATE_LIB_OK", "TRUE")
os.environ.setdefault("OMP_NUM_THREADS", "1")
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from rdkit import Chem
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    precision_recall_curve,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
    roc_curve,
    root_mean_squared_error,
)
from sklearn.model_selection import GroupShuffleSplit
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier, XGBRegressor

from app.core.config import BASE_DIR
from app.ml.dataset_builder import PROCESSED_DIR, clean_and_build_dataset, fetch_chembl_activities
from app.ml.featurizer import (
    COMPOUND_DESC_NAMES,
    MORGAN_N_BITS,
    PROTEIN_FEATURE_NAMES,
    build_feature_matrix,
    get_all_feature_names,
    get_feature_metadata,
)

ARTIFACTS_DIR = BASE_DIR / "app" / "ml" / "artifacts"
ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
UNIPROT_FILE = BASE_DIR / "data" / "raw" / "uniprot_proteins.json"


class DualEncoderDTI(nn.Module):
    """PyTorch Dual-Encoder MLP comparator inspired by DeepPurpose MLP architecture."""

    def __init__(self, comp_dim: int, prot_dim: int):
        super().__init__()
        self.comp_net = nn.Sequential(
            nn.Linear(comp_dim, 256),
            nn.LayerNorm(256),
            nn.ReLU(),
            nn.Dropout(0.2),
            nn.Linear(256, 128),
            nn.ReLU(),
        )
        self.prot_net = nn.Sequential(
            nn.Linear(prot_dim, 64),
            nn.LayerNorm(64),
            nn.ReLU(),
            nn.Dropout(0.1),
            nn.Linear(64, 64),
            nn.ReLU(),
        )
        self.head = nn.Sequential(
            nn.Linear(128 + 64, 128),
            nn.ReLU(),
            nn.Dropout(0.2),
            nn.Linear(128, 1),
        )

    def forward(self, x_comp: torch.Tensor, x_prot: torch.Tensor) -> torch.Tensor:
        c = self.comp_net(x_comp)
        p = self.prot_net(x_prot)
        return self.head(torch.cat([c, p], dim=1)).squeeze(-1)


def _sample_curve(x_vals: np.ndarray, y_vals: np.ndarray, max_pts: int = 35) -> list[dict[str, float]]:
    if len(x_vals) == 0:
        return []
    idx = np.linspace(0, len(x_vals) - 1, min(max_pts, len(x_vals)), dtype=int)
    return [{"x": round(float(x_vals[i]), 4), "y": round(float(y_vals[i]), 4)} for i in idx]


def _calibration_bins(y_true: np.ndarray, probs: np.ndarray, n_bins: int = 8) -> list[dict[str, Any]]:
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    bins = []
    for i in range(n_bins):
        lo, hi = edges[i], edges[i + 1]
        mask = (probs >= lo) & (probs <= hi if i == n_bins - 1 else probs < hi)
        cnt = int(mask.sum())
        if cnt > 0:
            bins.append({
                "bin": f"{lo:.2f}-{hi:.2f}",
                "mean_predicted": round(float(probs[mask].mean()), 4),
                "fraction_positive": round(float(y_true[mask].mean()), 4),
                "count": cnt,
            })
    return bins


def _evaluate_binary(y_true: np.ndarray, probs: np.ndarray, threshold: float = 0.5) -> dict[str, Any]:
    preds = (probs >= threshold).astype(int)
    fpr, tpr, _ = roc_curve(y_true, probs)
    prec_curve, rec_curve, _ = precision_recall_curve(y_true, probs)
    cm = confusion_matrix(y_true, preds, labels=[0, 1]).tolist()
    return {
        "roc_auc": round(float(roc_auc_score(y_true, probs)), 4),
        "pr_auc": round(float(average_precision_score(y_true, probs)), 4),
        "precision": round(float(precision_score(y_true, preds, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, preds, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, preds, zero_division=0)), 4),
        "brier_score": round(float(brier_score_loss(y_true, probs)), 4),
        "confusion_matrix": cm,
        "roc_curve": _sample_curve(fpr, tpr),
        "pr_curve": _sample_curve(rec_curve[::-1], prec_curve[::-1]),
        "calibration_bins": _calibration_bins(y_true, probs),
        "positive_rate": round(float(y_true.mean()), 4),
    }


def _scaffold_split_indices(df: pd.DataFrame, seed: int = 42) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """
    Create disjoint Bemis-Murcko scaffold splits:
    - 65% train, 15% val, 10% test, 10% independent external_test
    """
    groups = df["murcko_scaffold"].values
    idx_all = np.arange(len(df))

    gss1 = GroupShuffleSplit(n_splits=1, test_size=0.20, random_state=seed)
    train_val_rel, test_ext_rel = next(gss1.split(idx_all, df["binary_label"].values, groups=groups))

    # Split test_ext into 50% internal test and 50% external test by scaffold
    sub_groups_te = groups[test_ext_rel]
    gss_te = GroupShuffleSplit(n_splits=1, test_size=0.50, random_state=seed + 1)
    test_rel, ext_rel = next(gss_te.split(test_ext_rel, df["binary_label"].values[test_ext_rel], groups=sub_groups_te))
    test_idx = test_ext_rel[test_rel]
    ext_idx = test_ext_rel[ext_rel]

    # Split train_val into 80% train and 20% val by scaffold (~64% / 16% total)
    sub_groups_tv = groups[train_val_rel]
    gss_tv = GroupShuffleSplit(n_splits=1, test_size=0.20, random_state=seed + 2)
    tr_rel, va_rel = next(gss_tv.split(train_val_rel, df["binary_label"].values[train_val_rel], groups=sub_groups_tv))
    train_idx = train_val_rel[tr_rel]
    val_idx = train_val_rel[va_rel]

    return train_idx, val_idx, test_idx, ext_idx


def _tune_threshold(y_val: np.ndarray, probs_val: np.ndarray) -> float:
    best_t, best_f1 = 0.5, -1.0
    for t in np.linspace(0.30, 0.70, 21):
        f = f1_score(y_val, (probs_val >= t).astype(int), zero_division=0)
        if f > best_f1:
            best_f1 = f
            best_t = float(t)
    return round(best_t, 2)


def train_and_evaluate_all(version: str = "1.0.0") -> dict[str, Any]:
    csv_path = PROCESSED_DIR / "dti_cleaned_dataset.csv"
    if csv_path.exists():
        df_all = pd.read_csv(csv_path)
    else:
        raw = fetch_chembl_activities(max_per_target=350)
        df_all = clean_and_build_dataset(raw)

    uniprot_map = json.loads(UNIPROT_FILE.read_text()) if UNIPROT_FILE.exists() else {}
    df_all["protein_sequence"] = df_all["protein_uniprot_id"].map(
        lambda acc: uniprot_map.get(str(acc), {}).get("sequence", "")
    )
    df_all = df_all[df_all["protein_sequence"].str.len() > 20].reset_index(drop=True)

    # Classification dataset (explicit documented active vs inactive only)
    df_cls = df_all[df_all["binary_label"].isin([0, 1])].reset_index(drop=True)
    X_cls = build_feature_matrix(
        df_cls["canonical_smiles"].tolist(),
        df_cls["protein_sequence"].tolist(),
    )
    y_cls = df_cls["binary_label"].values.astype(int)

    train_idx, val_idx, test_idx, ext_idx = _scaffold_split_indices(df_cls, seed=42)
    X_train, y_train = X_cls[train_idx], y_cls[train_idx]
    X_val, y_val = X_cls[val_idx], y_cls[val_idx]
    X_test, y_test = X_cls[test_idx], y_cls[test_idx]
    X_ext, y_ext = X_cls[ext_idx], y_cls[ext_idx]

    n_pos = int((y_train == 1).sum())
    n_neg = int((y_train == 0).sum())
    scale_pos_weight = round(n_neg / max(1, n_pos), 3)

    # 1. Random Forest Baseline
    rf = RandomForestClassifier(
        n_estimators=220,
        max_depth=24,
        min_samples_leaf=2,
        class_weight="balanced",
        random_state=42,
        n_jobs=1,
    )
    rf.fit(X_train, y_train)
    rf_val_probs = rf.predict_proba(X_val)[:, 1]
    rf_thresh = _tune_threshold(y_val, rf_val_probs)
    rf_test_metrics = _evaluate_binary(y_test, rf.predict_proba(X_test)[:, 1], rf_thresh)
    rf_ext_metrics = _evaluate_binary(y_ext, rf.predict_proba(X_ext)[:, 1], rf_thresh)

    # 2. XGBoost Primary DTI Classifier + Platt Sigmoid Calibration on Val Split
    xgb_clf = XGBClassifier(
        n_estimators=280,
        max_depth=6,
        learning_rate=0.06,
        subsample=0.85,
        colsample_bytree=0.75,
        min_child_weight=2,
        scale_pos_weight=scale_pos_weight,
        eval_metric="logloss",
        random_state=42,
        n_jobs=1,
    )
    xgb_clf.fit(X_train, y_train, eval_set=[(X_val, y_val)], verbose=False)

    raw_val_probs = xgb_clf.predict_proba(X_val)[:, 1]
    eps = 1e-6
    val_logits = np.log(np.clip(raw_val_probs, eps, 1 - eps) / (1 - np.clip(raw_val_probs, eps, 1 - eps))).reshape(-1, 1)
    calibrator = LogisticRegression()
    calibrator.fit(val_logits, y_val)

    def _xgb_cal_probs(X_in: np.ndarray) -> np.ndarray:
        p = np.clip(xgb_clf.predict_proba(X_in)[:, 1], eps, 1 - eps)
        logits = np.log(p / (1 - p)).reshape(-1, 1)
        return calibrator.predict_proba(logits)[:, 1]

    xgb_thresh = _tune_threshold(y_val, _xgb_cal_probs(X_val))
    xgb_test_metrics = _evaluate_binary(y_test, _xgb_cal_probs(X_test), xgb_thresh)
    xgb_ext_metrics = _evaluate_binary(y_ext, _xgb_cal_probs(X_ext), xgb_thresh)

    # Feature importance
    feat_names = get_all_feature_names()
    importances = xgb_clf.feature_importances_
    top_idx = np.argsort(importances)[::-1][:15]
    top_features = [
        {"feature": feat_names[int(i)], "importance": round(float(importances[int(i)]), 4)}
        for i in top_idx
    ]

    # Protein-cluster generalization check for XGBoost (hold out 2 diverse targets: P9WI81 + Q9UM73)
    cluster_targets = {"P9WI81", "Q9UM73"}
    cluster_test_mask = df_cls["protein_uniprot_id"].isin(cluster_targets).values
    cluster_train_mask = ~cluster_test_mask
    cluster_metrics = None
    if cluster_test_mask.sum() >= 30 and len(np.unique(y_cls[cluster_test_mask])) == 2:
        xgb_cluster = XGBClassifier(
            n_estimators=200,
            max_depth=5,
            learning_rate=0.06,
            scale_pos_weight=scale_pos_weight,
            eval_metric="logloss",
            random_state=42,
            n_jobs=1,
        )
        xgb_cluster.fit(X_cls[cluster_train_mask], y_cls[cluster_train_mask])
        c_probs = xgb_cluster.predict_proba(X_cls[cluster_test_mask])[:, 1]
        cluster_metrics = _evaluate_binary(y_cls[cluster_test_mask], c_probs, 0.5)
        cluster_metrics["held_out_targets"] = sorted(cluster_targets)

    # 3. PyTorch Dual-Encoder MLP Comparator (DeepPurpose-style architecture)
    comp_dim = MORGAN_N_BITS + len(COMPOUND_DESC_NAMES)
    prot_dim = len(PROTEIN_FEATURE_NAMES)
    scaler = StandardScaler()
    X_train_s = scaler.fit_transform(X_train)
    X_val_s = scaler.transform(X_val)
    X_test_s = scaler.transform(X_test)
    X_ext_s = scaler.transform(X_ext)

    torch.manual_seed(42)
    deep_model = DualEncoderDTI(comp_dim, prot_dim)
    optimizer = torch.optim.AdamW(deep_model.parameters(), lr=1e-3, weight_decay=1e-4)
    criterion = nn.BCEWithLogitsLoss(pos_weight=torch.tensor([scale_pos_weight], dtype=torch.float32))

    X_tr_t = torch.tensor(X_train_s, dtype=torch.float32)
    y_tr_t = torch.tensor(y_train, dtype=torch.float32)
    X_va_t = torch.tensor(X_val_s, dtype=torch.float32)

    best_val_auc = -1.0
    best_state = None
    batch_size = 128
    for _epoch in range(25):
        deep_model.train()
        perm = torch.randperm(len(X_tr_t))
        for start in range(0, len(X_tr_t), batch_size):
            b_idx = perm[start : start + batch_size]
            xb = X_tr_t[b_idx]
            yb = y_tr_t[b_idx]
            optimizer.zero_grad()
            logits = deep_model(xb[:, :comp_dim], xb[:, comp_dim:])
            loss = criterion(logits, yb)
            loss.backward()
            optimizer.step()

        deep_model.eval()
        with torch.no_grad():
            val_logits_t = deep_model(X_va_t[:, :comp_dim], X_va_t[:, comp_dim:])
            val_p = torch.sigmoid(val_logits_t).numpy()
            v_auc = roc_auc_score(y_val, val_p)
            if v_auc > best_val_auc:
                best_val_auc = v_auc
                best_state = {k: v.clone() for k, v in deep_model.state_dict().items()}

    if best_state:
        deep_model.load_state_dict(best_state)
    deep_model.eval()
    with torch.no_grad():
        deep_val_p = torch.sigmoid(deep_model(X_va_t[:, :comp_dim], X_va_t[:, comp_dim:])).numpy()
        deep_thresh = _tune_threshold(y_val, deep_val_p)
        X_te_t = torch.tensor(X_test_s, dtype=torch.float32)
        X_ex_t = torch.tensor(X_ext_s, dtype=torch.float32)
        deep_test_p = torch.sigmoid(deep_model(X_te_t[:, :comp_dim], X_te_t[:, comp_dim:])).numpy()
        deep_ext_p = torch.sigmoid(deep_model(X_ex_t[:, :comp_dim], X_ex_t[:, comp_dim:])).numpy()

    deep_test_metrics = _evaluate_binary(y_test, deep_test_p, deep_thresh)
    deep_ext_metrics = _evaluate_binary(y_ext, deep_ext_p, deep_thresh)

    # 4. XGBoost Bioactivity Regressor (pChEMBL) on exact measurements
    df_reg = df_all[df_all["is_exact_regression"] == 1].reset_index(drop=True)
    X_reg = build_feature_matrix(df_reg["canonical_smiles"].tolist(), df_reg["protein_sequence"].tolist())
    y_reg = df_reg["pchembl_value"].values.astype(float)
    df_reg_dummy = df_reg.copy()
    df_reg_dummy["binary_label"] = (df_reg_dummy["pchembl_value"] >= 6.0).astype(int)
    r_tr, r_va, r_te, r_ex = _scaffold_split_indices(df_reg_dummy, seed=99)

    xgb_reg = XGBRegressor(
        n_estimators=260,
        max_depth=6,
        learning_rate=0.05,
        subsample=0.85,
        colsample_bytree=0.75,
        random_state=42,
        n_jobs=1,
    )
    xgb_reg.fit(X_reg[r_tr], y_reg[r_tr], eval_set=[(X_reg[r_va], y_reg[r_va])], verbose=False)
    reg_test_preds = xgb_reg.predict(X_reg[r_te])
    reg_ext_preds = xgb_reg.predict(X_reg[r_ex])

    reg_test_metrics = {
        "mae": round(float(mean_absolute_error(y_reg[r_te], reg_test_preds)), 4),
        "rmse": round(float(root_mean_squared_error(y_reg[r_te], reg_test_preds)), 4),
        "r2": round(float(r2_score(y_reg[r_te], reg_test_preds)), 4),
    }
    reg_ext_metrics = {
        "mae": round(float(mean_absolute_error(y_reg[r_ex], reg_ext_preds)), 4),
        "rmse": round(float(root_mean_squared_error(y_reg[r_ex], reg_ext_preds)), 4),
        "r2": round(float(r2_score(y_reg[r_ex], reg_ext_preds)), 4),
    }

    # Save training compound fingerprints for Tanimoto applicability domain checking at inference time
    train_smiles_unique = sorted(set(df_cls.iloc[train_idx]["canonical_smiles"].tolist()))
    train_fps = []
    gen = Chem.AllChem.GetMorganGenerator(radius=2, fpSize=MORGAN_N_BITS)
    for smi in train_smiles_unique:
        m = Chem.MolFromSmiles(smi)
        if m is not None:
            train_fps.append(gen.GetFingerprint(m))

    # Persist artifacts
    xgb_path = ARTIFACTS_DIR / f"xgb_dti_v{version}.joblib"
    rf_path = ARTIFACTS_DIR / f"rf_dti_v{version}.joblib"
    deep_path = ARTIFACTS_DIR / f"deep_dti_v{version}.pt"
    reg_path = ARTIFACTS_DIR / f"xgb_pchembl_v{version}.joblib"
    fps_path = ARTIFACTS_DIR / f"train_fps_v{version}.joblib"

    joblib.dump({"model": xgb_clf, "calibrator": calibrator, "threshold": xgb_thresh, "top_features": top_features}, xgb_path)
    joblib.dump({"model": rf, "threshold": rf_thresh}, rf_path)
    torch.save({"state_dict": deep_model.state_dict(), "scaler": scaler, "comp_dim": comp_dim, "prot_dim": prot_dim, "threshold": deep_thresh}, deep_path)
    joblib.dump({"model": xgb_reg}, reg_path)
    joblib.dump(train_fps, fps_path)

    eval_time = datetime.now(timezone.utc).isoformat()
    report = {
        "version": version,
        "evaluated_at": eval_time,
        "feature_spec": get_feature_metadata(),
        "classification_dataset": {
            "total": int(len(df_cls)),
            "train": int(len(train_idx)),
            "val": int(len(val_idx)),
            "test": int(len(test_idx)),
            "external_test": int(len(ext_idx)),
            "positives": int((y_cls == 1).sum()),
            "negatives": int((y_cls == 0).sum()),
            "labeling_rule": "Active: pChEMBL >= 6.0 (=, <, <=); Inactive: pChEMBL < 5.5 (=, >, >=); borderline [5.5, 6.0) excluded.",
            "split_strategy": "Bemis-Murcko scaffold disjoint split + independent external scaffold holdout",
        },
        "regression_dataset": {
            "total": int(len(df_reg)),
            "train": int(len(r_tr)),
            "val": int(len(r_va)),
            "test": int(len(r_te)),
            "external_test": int(len(r_ex)),
        },
        "models": {
            "xgb_primary": {
                "name": "XGBoost Primary DTI Classifier (Platt-Calibrated)",
                "model_type": "xgboost_dti",
                "algorithm": "XGBClassifier + Sigmoid Calibration",
                "task_type": "classification",
                "artifact_path": str(xgb_path.relative_to(BASE_DIR)),
                "threshold": xgb_thresh,
                "test_metrics": xgb_test_metrics,
                "external_test_metrics": xgb_ext_metrics,
                "protein_cluster_metrics": cluster_metrics,
                "top_features": top_features,
                "limitations": "Trained on 9 ChEMBL protein targets; out-of-domain scaffolds (max Tanimoto < 0.30) carry elevated uncertainty.",
            },
            "rf_baseline": {
                "name": "Random Forest DTI Baseline",
                "model_type": "rf_baseline",
                "algorithm": "RandomForestClassifier",
                "task_type": "classification",
                "artifact_path": str(rf_path.relative_to(BASE_DIR)),
                "threshold": rf_thresh,
                "test_metrics": rf_test_metrics,
                "external_test_metrics": rf_ext_metrics,
                "limitations": "Higher variance on sparse Morgan fingerprint bits; uncalibrated raw class proportions.",
            },
            "deep_dti_mlp": {
                "name": "DeepDTI Dual-Encoder Neural Comparator",
                "model_type": "deep_dti",
                "algorithm": "PyTorch Dual-Encoder MLP (DeepPurpose-pattern)",
                "task_type": "classification",
                "artifact_path": str(deep_path.relative_to(BASE_DIR)),
                "threshold": deep_thresh,
                "test_metrics": deep_test_metrics,
                "external_test_metrics": deep_ext_metrics,
                "limitations": "Requires feature standardization and benefits from larger multi-thousand-target training corpora.",
            },
            "xgb_pchembl_regressor": {
                "name": "XGBoost pChEMBL Bioactivity Regressor",
                "model_type": "xgboost_regressor",
                "algorithm": "XGBRegressor",
                "task_type": "regression",
                "artifact_path": str(reg_path.relative_to(BASE_DIR)),
                "test_metrics": reg_test_metrics,
                "external_test_metrics": reg_ext_metrics,
                "limitations": "Estimates computational pIC50/pKi only; never equivalent to experimental biochemical IC50/Ki.",
            },
        },
    }
    (ARTIFACTS_DIR / f"evaluation_report_v{version}.json").write_text(json.dumps(report, indent=2))
    return report
