import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import torch
from rdkit import Chem, RDLogger
from scipy.stats import pearsonr
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    f1_score,
    mean_absolute_error,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
    root_mean_squared_error,
)

from app.core.config import BASE_DIR
from app.ml.dataset_builder import PROCESSED_DIR
from app.ml.featurizer import (
    COMPOUND_DESC_NAMES,
    MORGAN_N_BITS,
    PROTEIN_FEATURE_NAMES,
    build_feature_matrix,
    extract_compound_features,
    extract_protein_features,
)
from app.ml.train_dti import DualEncoderDTI, _scaffold_split_indices

UNIPROT_FILE = BASE_DIR / "data" / "raw" / "uniprot_proteins.json"
ARTIFACTS_DIR = BASE_DIR / "app" / "ml" / "artifacts"


def _predict_probs_from_bundle(model_type: str, bundle: Any, X: np.ndarray) -> tuple[np.ndarray, float]:
    """Run deterministic inference across sklearn/XGBoost/PyTorch DTI classifiers."""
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
            probs = torch.sigmoid(net(xt[:, :comp_dim], xt[:, comp_dim:])).numpy()
        return probs, threshold

    model = bundle["model"] if isinstance(bundle, dict) else bundle
    threshold = float(bundle.get("threshold", 0.5)) if isinstance(bundle, dict) else 0.5
    raw_p = model.predict_proba(X)[:, 1]
    calibrator = bundle.get("calibrator") if isinstance(bundle, dict) else None
    if calibrator is not None:
        eps = 1e-6
        p_clip = np.clip(raw_p, eps, 1.0 - eps)
        logits = np.log(p_clip / (1.0 - p_clip)).reshape(-1, 1)
        probs = calibrator.predict_proba(logits)[:, 1]
        return probs, threshold
    return raw_p, threshold


def validate_model_artifact(
    model_type: str,
    artifact_path: str,
    version: str = "1.0.0",
    seed: int = 42,
) -> dict[str, Any]:
    """
    Execute an actual artifact verification & holdout validation suite on disk weights:
    1. Artifact existence & deserialization
    2. Feature schema (1064-dim) & invalid SMILES rejection
    3. Disjoint Bemis-Murcko scaffold zero-leakage check
    4. Live holdout discrimination / calibration / regression gates
    5. Positive vs negative ChEMBL reference separation sanity check
    """
    checks: list[dict[str, Any]] = []
    full_path = BASE_DIR / artifact_path
    loaded_bundle: Any = None

    # 1. Artifact Integrity
    try:
        if not full_path.exists():
            raise FileNotFoundError(f"Artifact file missing: {artifact_path}")
        if model_type == "deep_dti" or str(full_path).endswith(".pt"):
            loaded_bundle = torch.load(full_path, map_location="cpu", weights_only=False)
        else:
            loaded_bundle = joblib.load(full_path)
        checks.append({
            "id": "artifact_integrity",
            "name": "Artifact File & Weight Deserialization",
            "passed": True,
            "metric": f"{round(full_path.stat().st_size / 1024.0, 1)} KB",
            "threshold": "Readable non-empty artifact",
            "detail": f"Loaded {artifact_path} cleanly.",
        })
    except Exception as exc:
        checks.append({
            "id": "artifact_integrity",
            "name": "Artifact File & Weight Deserialization",
            "passed": False,
            "metric": "Load failed",
            "threshold": "Readable non-empty artifact",
            "detail": str(exc),
        })
        return {
            "passed": False,
            "validated_at": datetime.now(timezone.utc).isoformat(),
            "model_type": model_type,
            "version": version,
            "artifact_path": artifact_path,
            "checks": checks,
            "live_metrics": {},
            "summary": "Validation failed at artifact loading stage.",
        }

    # 2. Feature Schema & Invalid SMILES Guard
    expected_dim = MORGAN_N_BITS + len(COMPOUND_DESC_NAMES) + len(PROTEIN_FEATURE_NAMES)
    schema_ok = True
    schema_detail = f"Verified {expected_dim}-dim vector (1024 Morgan + 12 RDKit + 28 Protein)."
    try:
        uniprot_map = json.loads(UNIPROT_FILE.read_text()) if UNIPROT_FILE.exists() else {}
        egfr_seq = uniprot_map.get("P00533", {}).get("sequence", "MRPSGTAGAALLALLAALCPASRALEEKKVCQGTSNKLTQLGTFEDHFLSLQRMFNNCEVVLGNLEITYVQRNYDLSFLKTIQEVAGYVLIALNTVERIPLENLQIIRGNMYYENSYALAVLSNYDANKTGLKELPMRNLQEILHGAVRFSNNPALCNVESIQWRDIVSSDFLSNMSMDFQNHLGSCQKCDPSCPNGSCWGAGEENCQKLTKIICAQQCSGRCRGKSPSDCCHNQCAAGCTGPRESDCLVCRKFRDEATCKDTCPPLMLYNPTTYQMDVNPEGKYSFGATCVKKCPRNYVVTDHGSCVRACGADSYEMEEDGVRKCKKCEGPCRKVCNGIGIGEFKDSLSINATNIKHFKNCTSISGDLHILPVAFRGDSFTHTPPLDPQELDILKTVKEITGFLLIQAWPENRTDLHAFENLEIIRGRTKQHGQFSLAVVSLNITSLGLRSLKEISDGDVIISGNKNLCYANTINWKKLFGTSGQKTKIISNRGENSCKATGQVCHALCSPEGCWGPEPRDCVSCRNVSRGRECVDKCNLLEGEPREFVENSECIQCHPECLPQAMNITCTGRGPDNCIQCAHYIDGPHCVKTCPAGVMGENNTLVWKYADAGHVCHLCHPNCTYGCTGPGLEGCPTNGPKIPSIATGMVGALLLLLVVALGIGLFMRRRHIVRKRTLRRLLQERELVEPLTPSGEAPNQALLRILKETEFKKIKVLGSGAFGTVYKGLWIPEGEKVKIPVAIKELREATSPKANKEILDEAYVMASVDNPHVCRLLGICLTSTVQLITQLMPFGCLLDYVREHKDNIGSQYLLNWCVQIAKGMNYLEDRRLVHRDLAARNVLVKTPQHVKITDFGLAKLLGAEEKEYHAEGGKVPIKWMALESILHRIYTHQSDVWSYGVTVWELMTFGSKPYDGIPASEISSILEKGERLPQPPICTIDVYMIMVKCWMIDADSRPKFRELIIEFSKMARDPQRYLVIQGDERMHLPSPTDSNFYRALMDEEDMDDVVDADEYLIPQQGFFSSPSTSRTPLLSSLSATSNNSTVACIDRNGLQSCPIKEDSFLQRYSSDPTGALTEDSIDDTFLPVPEYINQSVPKRPAGSVQNPVYHNQPLNPAPSRDPHYQDPHSTAVGNPEYLNTVQPTCVNSTFDSPAHWAQKGSHQISLDNPDYQQDFFPKEAKPNGIFKGSTAENAEYLRVAPQSSEFIGA")
        comp_v, _ = extract_compound_features("COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1")
        prot_v = extract_protein_features(egfr_seq)
        X_smoke = np.concatenate([comp_v, prot_v]).reshape(1, -1).astype(np.float32)
        if X_smoke.shape[1] != expected_dim:
            raise ValueError(f"Expected {expected_dim} features, got {X_smoke.shape[1]}")
        if model_type == "xgboost_regressor":
            reg_model = loaded_bundle["model"] if isinstance(loaded_bundle, dict) else loaded_bundle
            val_out = float(reg_model.predict(X_smoke)[0])
            if not (-2.0 <= val_out <= 16.0):
                raise ValueError(f"Out-of-bounds regression output: {val_out}")
        else:
            p_smoke, _ = _predict_probs_from_bundle(model_type, loaded_bundle, X_smoke)
            if not (0.0 <= float(p_smoke[0]) <= 1.0):
                raise ValueError(f"Invalid probability output: {p_smoke[0]}")

        rejected_invalid = False
        RDLogger.DisableLog("rdApp.error")
        try:
            extract_compound_features("INVALID_SMILES_$$$")
        except ValueError:
            rejected_invalid = True
        finally:
            RDLogger.EnableLog("rdApp.error")
        if not rejected_invalid:
            raise ValueError("Featurizer failed to reject invalid SMILES input.")
    except Exception as exc:
        schema_ok = False
        schema_detail = str(exc)

    checks.append({
        "id": "feature_schema_compatibility",
        "name": "Feature Schema (1064-dim) & Input Guard",
        "passed": schema_ok,
        "metric": f"{expected_dim} dims",
        "threshold": "Exact 1064-dim & invalid SMILES rejected",
        "detail": schema_detail,
    })

    # 3 & 4. Live Holdout Evaluation & Scaffold Leakage Check against dti_cleaned_dataset.csv
    csv_path = PROCESSED_DIR / "dti_cleaned_dataset.csv"
    if not csv_path.exists():
        checks.append({
            "id": "holdout_dataset",
            "name": "Holdout Benchmark Dataset Availability",
            "passed": False,
            "metric": "Missing",
            "threshold": "Cleaned ChEMBL CSV required",
            "detail": "backend/data/processed/dti_cleaned_dataset.csv not found.",
        })
        return {
            "passed": False,
            "validated_at": datetime.now(timezone.utc).isoformat(),
            "model_type": model_type,
            "version": version,
            "artifact_path": artifact_path,
            "checks": checks,
            "live_metrics": {},
            "summary": "Validation failed: cleaned dataset missing.",
        }

    df_all = pd.read_csv(csv_path)
    uniprot_map = json.loads(UNIPROT_FILE.read_text()) if UNIPROT_FILE.exists() else {}
    df_all["protein_sequence"] = df_all["protein_uniprot_id"].map(
        lambda acc: uniprot_map.get(str(acc), {}).get("sequence", "")
    )
    df_all = df_all[df_all["protein_sequence"].str.len() > 20].reset_index(drop=True)

    use_seed = int(loaded_bundle.get("seed", seed)) if isinstance(loaded_bundle, dict) else seed
    live_metrics: dict[str, Any] = {}

    if model_type == "xgboost_regressor":
        df_reg = df_all[df_all["is_exact_regression"] == 1].reset_index(drop=True)
        df_reg_dummy = df_reg.copy()
        df_reg_dummy["binary_label"] = pd.qcut(df_reg_dummy["pchembl_value"], q=2, labels=[0, 1]).astype(int)
        r_tr, r_va, r_te, r_ex = _scaffold_split_indices(df_reg_dummy, seed=use_seed + 17)

        scaf = df_reg["murcko_scaffold"].astype(str).values
        shared = len(set(scaf[r_tr]) & (set(scaf[r_te]) | set(scaf[r_ex])))
        checks.append({
            "id": "zero_scaffold_leakage",
            "name": "Bemis-Murcko Zero Scaffold Leakage",
            "passed": shared == 0,
            "metric": f"{shared} shared scaffolds",
            "threshold": "0 shared between train and test/external",
            "detail": f"Train={len(r_tr)}, Test={len(r_te)}, External={len(r_ex)}.",
        })

        X_te = build_feature_matrix(df_reg.iloc[r_te]["canonical_smiles"].tolist(), df_reg.iloc[r_te]["protein_sequence"].tolist())
        y_te = df_reg.iloc[r_te]["pchembl_value"].values.astype(float)
        X_ex = build_feature_matrix(df_reg.iloc[r_ex]["canonical_smiles"].tolist(), df_reg.iloc[r_ex]["protein_sequence"].tolist())
        y_ex = df_reg.iloc[r_ex]["pchembl_value"].values.astype(float)

        reg_model = loaded_bundle["model"] if isinstance(loaded_bundle, dict) else loaded_bundle
        preds_te = reg_model.predict(X_te)
        preds_ex = reg_model.predict(X_ex)
        mae = float(mean_absolute_error(y_te, preds_te))
        rmse = float(root_mean_squared_error(y_te, preds_te))
        r2 = float(r2_score(y_te, preds_te))
        pr = float(pearsonr(y_te, preds_te).statistic) if len(y_te) > 2 else 0.0
        ext_mae = float(mean_absolute_error(y_ex, preds_ex))
        live_metrics = {
            "test_mae": round(mae, 4),
            "test_rmse": round(rmse, 4),
            "test_r2": round(r2, 4),
            "test_pearson_r": round(pr, 4),
            "external_mae": round(ext_mae, 4),
            "pred_std": round(float(np.std(preds_te)), 4),
        }
        gate_pass = mae <= 1.25 and rmse <= 1.55 and pr >= 0.35 and float(np.std(preds_te)) > 0.1
        checks.append({
            "id": "benchmark_quality_gates",
            "name": "Regression Accuracy & Correlation Gates",
            "passed": gate_pass,
            "metric": f"MAE={mae:.3f}, RMSE={rmse:.3f}, r={pr:.3f}, R²={r2:.3f}",
            "threshold": "MAE<=1.25, RMSE<=1.55, Pearson r>=0.35",
            "detail": f"Evaluated live on {len(y_te)} test and {len(y_ex)} external ChEMBL compounds.",
        })
    else:
        df_cls = df_all[df_all["binary_label"].isin([0, 1])].reset_index(drop=True)
        tr_i, va_i, te_i, ex_i = _scaffold_split_indices(df_cls, seed=use_seed)
        scaf = df_cls["murcko_scaffold"].astype(str).values
        shared = len(set(scaf[tr_i]) & (set(scaf[te_i]) | set(scaf[ex_i])))
        checks.append({
            "id": "zero_scaffold_leakage",
            "name": "Bemis-Murcko Zero Scaffold Leakage",
            "passed": shared == 0,
            "metric": f"{shared} shared scaffolds",
            "threshold": "0 shared between train and test/external",
            "detail": f"Train={len(tr_i)}, Val={len(va_i)}, Test={len(te_i)}, External={len(ex_i)}.",
        })

        X_te = build_feature_matrix(df_cls.iloc[te_i]["canonical_smiles"].tolist(), df_cls.iloc[te_i]["protein_sequence"].tolist())
        y_te = df_cls.iloc[te_i]["binary_label"].values.astype(int)
        X_ex = build_feature_matrix(df_cls.iloc[ex_i]["canonical_smiles"].tolist(), df_cls.iloc[ex_i]["protein_sequence"].tolist())
        y_ex = df_cls.iloc[ex_i]["binary_label"].values.astype(int)

        probs_te, thresh = _predict_probs_from_bundle(model_type, loaded_bundle, X_te)
        probs_ex, _ = _predict_probs_from_bundle(model_type, loaded_bundle, X_ex)

        te_auc = float(roc_auc_score(y_te, probs_te))
        te_pr = float(average_precision_score(y_te, probs_te))
        te_f1 = float(f1_score(y_te, (probs_te >= thresh).astype(int), zero_division=0))
        te_brier = float(brier_score_loss(y_te, probs_te))
        ex_auc = float(roc_auc_score(y_ex, probs_ex))
        ex_pr = float(average_precision_score(y_ex, probs_ex))
        p_std = float(np.std(probs_te))

        live_metrics = {
            "test_roc_auc": round(te_auc, 4),
            "test_pr_auc": round(te_pr, 4),
            "test_f1": round(te_f1, 4),
            "test_brier": round(te_brier, 4),
            "external_roc_auc": round(ex_auc, 4),
            "external_pr_auc": round(ex_pr, 4),
            "threshold": thresh,
            "pred_std": round(p_std, 4),
        }

        gate_pass = (
            te_auc >= 0.72
            and te_pr >= 0.65
            and ex_auc >= 0.70
            and te_brier <= 0.25
            and p_std >= 0.05
        )
        checks.append({
            "id": "benchmark_quality_gates",
            "name": "Holdout Discrimination & Calibration Gates",
            "passed": gate_pass,
            "metric": f"Test AUC={te_auc:.3f}, Ext AUC={ex_auc:.3f}, PR={te_pr:.3f}, Brier={te_brier:.3f}",
            "threshold": "Test AUC>=0.72, Ext AUC>=0.70, PR>=0.65, Brier<=0.25",
            "detail": f"Live inference verified on held-out Test (n={len(y_te)}) & External (n={len(y_ex)}).",
        })

        # 5. Biological Reference Separation (Held-out High-Potency Positives vs Confirmed Inactives)
        test_df = df_cls.iloc[te_i].copy()
        test_df["_prob"] = probs_te
        high_pos = test_df[test_df["binary_label"] == 1]["_prob"]
        low_neg = test_df[test_df["binary_label"] == 0]["_prob"]
        pos_mean = float(high_pos.mean()) if len(high_pos) else 0.0
        neg_mean = float(low_neg.mean()) if len(low_neg) else 1.0
        sep = pos_mean - neg_mean
        checks.append({
            "id": "biological_sanity_check",
            "name": "Active vs Inactive Separation (Unseen Scaffolds)",
            "passed": sep >= 0.25 and pos_mean > neg_mean,
            "metric": f"Pos mean={pos_mean:.3f}, Neg mean={neg_mean:.3f}, Delta={sep:.3f}",
            "threshold": "Mean probability separation Delta >= 0.25",
            "detail": "Verifies unseen ChEMBL actives score well above unseen ChEMBL inactives.",
        })

    if model_type == "xgboost_regressor":
        test_df = df_reg.iloc[r_te].copy()
        test_df["_pred"] = preds_te
        high_pos = test_df[test_df["pchembl_value"] >= 7.0]["_pred"]
        low_neg = test_df[test_df["pchembl_value"] <= 5.0]["_pred"]
        pos_mean = float(high_pos.mean()) if len(high_pos) else 0.0
        neg_mean = float(low_neg.mean()) if len(low_neg) else 0.0
        sep = pos_mean - neg_mean
        checks.append({
            "id": "biological_sanity_check",
            "name": "Potent vs Weak pChEMBL Separation",
            "passed": sep >= 0.6,
            "metric": f"Potent (>=7) pred={pos_mean:.2f}, Weak (<=5) pred={neg_mean:.2f}, Delta={sep:.2f}",
            "threshold": "Mean pChEMBL delta >= 0.60 log units",
            "detail": "Verifies predicted pChEMBL separates potent binders from weak compounds.",
        })

    all_passed = all(c["passed"] for c in checks)
    return {
        "passed": all_passed,
        "validated_at": datetime.now(timezone.utc).isoformat(),
        "model_type": model_type,
        "version": version,
        "artifact_path": artifact_path,
        "checks": checks,
        "live_metrics": live_metrics,
        "summary": (
            f"All {len(checks)} ML validation gates passed for {model_type} v{version}."
            if all_passed
            else f"{sum(1 for c in checks if not c['passed'])} of {len(checks)} validation checks failed."
        ),
    }


def validate_all_active_artifacts(version: str = "1.0.0") -> dict[str, Any]:
    """Validate all four baseline trained model artifacts in one pass."""
    specs = [
        ("xgboost_dti", f"app/ml/artifacts/xgb_dti_v{version}.joblib"),
        ("rf_baseline", f"app/ml/artifacts/rf_dti_v{version}.joblib"),
        ("deep_dti", f"app/ml/artifacts/deep_dti_v{version}.pt"),
        ("xgboost_regressor", f"app/ml/artifacts/xgb_pchembl_v{version}.joblib"),
    ]
    results = [validate_model_artifact(mt, path, version=version) for mt, path in specs]
    overall = all(r["passed"] for r in results)
    return {
        "overall_passed": overall,
        "validated_at": datetime.now(timezone.utc).isoformat(),
        "version": version,
        "models_checked": len(results),
        "results": results,
    }
