# VeriDrug ML Methodology & Benchmarks

## Dataset Extraction & Quality Rules
- **Source**: ChEMBL REST API (`backend/data/raw/chembl_bioactivities_raw.json`, 2,494 raw activities across 9 targets: `CHEMBL1849`, `CHEMBL2006`, `CHEMBL3804751`, `CHEMBL1908385`, `CHEMBL203`, `CHEMBL4247`, `CHEMBL5145`, `CHEMBL1862`, `CHEMBL2971`).
- **Cleaning & Deduplication (`backend/data/processed/dti_cleaned_dataset.csv`)**: 1,816 deduplicated compound–target pairs (median `pChEMBL` aggregation by `(InChIKey, target_chembl_id)`).
- **Binary Classification Rules (`n=1,613`; 805 active, 808 inactive)**:
  - Positive (`1`): `pChEMBL >= 6.0` with exact or upper-bounded relation (`=`, `<`, `<=`).
  - Negative (`0`): confirmed weak/inactive `pChEMBL < 5.5` (`=`, `>`, `>=`).
  - Borderline `[5.5, 6.0)` (`n=203`): excluded from binary classification; retained in exact `pChEMBL` regression (`n=1,361`).

## Features (`1,064` dimensions total)
- **Compound (`1,036` dims)**: RDKit 1024-bit Morgan fingerprint (radius 2) + 12 physicochemical descriptors (`MolWt`, `MolLogP`, `TPSA`, `NumHBD`, `NumHBA`, `NumRotatableBonds`, `NumAromaticRings`, `FractionCSP3`, `HeavyAtomCount`, `BertzCT`, `FormalCharge`, `QED`).
- **Protein (`28` dims)**: 20 amino acid composition frequencies + `log1p(length)`, hydrophobic/polar/pos-charged/neg-charged/aromatic fractions, net charge proxy, and Kyte–Doolittle GRAVY hydropathy. Optional ESM-2 hook available via `ENABLE_ESM2_EMBEDDINGS`.

## Measured Evaluation Results (`v1.0.0`, Bemis–Murcko Disjoint Scaffold Splits)
- **XGBoost Primary Classifier (Platt-Calibrated)**:
  - Internal Scaffold Test (`n=248`): ROC-AUC `0.8630`, PR-AUC `0.8029`, F1 `0.7059`, Brier `0.1104`
  - External Scaffold Holdout (`n=182`): ROC-AUC `0.8423`, PR-AUC `0.9203`, F1 `0.7033`, Brier `0.1837`
  - Unseen Protein-Cluster Holdout (`P9WI81`, `Q9UM73`): ROC-AUC `0.6709`, PR-AUC `0.5586`, F1 `0.4702`
- **Random Forest Baseline**:
  - Internal Scaffold Test: ROC-AUC `0.9041`, PR-AUC `0.8191`, F1 `0.6435`, Brier `0.1119`
  - External Scaffold Holdout: ROC-AUC `0.8063`, PR-AUC `0.9020`, F1 `0.7033`, Brier `0.1860`
- **DeepDTI Dual-Encoder PyTorch MLP**:
  - Internal Scaffold Test: ROC-AUC `0.9070`, PR-AUC `0.8029`, F1 `0.7485`, Brier `0.1377`
  - External Scaffold Holdout: ROC-AUC `0.7933`, PR-AUC `0.8949`, F1 `0.7349`, Brier `0.2282`
- **XGBoost pChEMBL Bioactivity Regressor**:
  - Internal Scaffold Test (`n=98`): MAE `0.7656`, RMSE `0.9721`, R² `0.3139`
  - External Scaffold Holdout (`n=120`): MAE `0.8699`, RMSE `1.1351`, R² `0.1324`
