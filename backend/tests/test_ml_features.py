import numpy as np
import pytest
from app.ml.featurizer import (
    COMPOUND_DESC_NAMES,
    MORGAN_N_BITS,
    PROTEIN_FEATURE_NAMES,
    build_feature_matrix,
    extract_compound_features,
    extract_protein_features,
)


def test_featurizer_dimensions_and_determinism():
    vec1, desc1 = extract_compound_features("NNC(=O)c1ccncc1")
    vec2, desc2 = extract_compound_features("NNC(=O)c1ccncc1")
    assert vec1.shape == (MORGAN_N_BITS + len(COMPOUND_DESC_NAMES),)
    assert np.allclose(vec1, vec2)
    assert desc1["MolWt"] == pytest.approx(137.142, abs=0.1)
    assert desc1 == desc2

    pvec = extract_protein_features("MTGLLDGKRILVSGIITDSSIAFHIARVAQEQGAQLVLTGFDRLRLIQRITDR")
    assert pvec.shape == (len(PROTEIN_FEATURE_NAMES),)
    # 20 amino acid composition fractions should sum to 1.0
    assert np.isclose(pvec[:20].sum(), 1.0, atol=1e-5)

    mat = build_feature_matrix(
        ["NNC(=O)c1ccncc1", "Cc1nccnc1C(=O)N"],
        ["MTGLLDGKRILVSG", "MKKAVINGEQIRSISDLHQ"],
    )
    assert mat.shape == (2, MORGAN_N_BITS + len(COMPOUND_DESC_NAMES) + len(PROTEIN_FEATURE_NAMES))


def test_featurizer_rejects_invalid_smiles():
    with pytest.raises(ValueError):
        extract_compound_features("NOT_A_VALID_SMILES_XYZ")
