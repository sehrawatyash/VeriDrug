import math
from typing import Any
import numpy as np
from rdkit import Chem
from rdkit.Chem import AllChem, Crippen, Descriptors, QED, rdMolDescriptors

from app.core.config import get_settings

AMINO_ACIDS = list("ACDEFGHIKLMNPQRSTVWY")
HYDROPHOBIC = set("AVILMFYW")
POLAR_UNCHARGED = set("STNQCY")
POS_CHARGED = set("KRH")
NEG_CHARGED = set("DE")
AROMATIC = set("FWY")

# Kyte-Doolittle hydropathy values
KD_HYDROPATHY = {
    "A": 1.8, "C": 2.5, "D": -3.5, "E": -3.5, "F": 2.8,
    "G": -0.4, "H": -3.2, "I": 4.5, "K": -3.9, "L": 3.8,
    "M": 1.9, "N": -3.5, "P": -1.6, "Q": -3.5, "R": -4.5,
    "S": -0.8, "T": -0.7, "V": 4.2, "W": -0.9, "Y": -1.3,
}

MORGAN_N_BITS = 1024
COMPOUND_DESC_NAMES = [
    "MolWt",
    "MolLogP",
    "TPSA",
    "NumHBD",
    "NumHBA",
    "NumRotatableBonds",
    "NumAromaticRings",
    "FractionCSP3",
    "HeavyAtomCount",
    "BertzCT",
    "FormalCharge",
    "QED",
]

PROTEIN_FEATURE_NAMES = (
    [f"AAC_{aa}" for aa in AMINO_ACIDS]
    + [
        "Prot_LogLen",
        "Prot_HydrophobicFrac",
        "Prot_PolarFrac",
        "Prot_PosChargedFrac",
        "Prot_NegChargedFrac",
        "Prot_AromaticFrac",
        "Prot_NetChargeProxy",
        "Prot_GRAVY",
    ]
)


def extract_compound_features(smiles: str) -> tuple[np.ndarray, dict[str, float]]:
    mol = Chem.MolFromSmiles(smiles.strip())
    if mol is None:
        raise ValueError(f"Invalid SMILES for ML featurization: {smiles}")

    gen = AllChem.GetMorganGenerator(radius=2, fpSize=MORGAN_N_BITS)
    fp = np.array(gen.GetFingerprint(mol), dtype=np.float32)

    desc_map = {
        "MolWt": float(Descriptors.MolWt(mol)),
        "MolLogP": float(Crippen.MolLogP(mol)),
        "TPSA": float(rdMolDescriptors.CalcTPSA(mol)),
        "NumHBD": float(rdMolDescriptors.CalcNumHBD(mol)),
        "NumHBA": float(rdMolDescriptors.CalcNumHBA(mol)),
        "NumRotatableBonds": float(rdMolDescriptors.CalcNumRotatableBonds(mol)),
        "NumAromaticRings": float(rdMolDescriptors.CalcNumAromaticRings(mol)),
        "FractionCSP3": float(rdMolDescriptors.CalcFractionCSP3(mol)),
        "HeavyAtomCount": float(mol.GetNumHeavyAtoms()),
        "BertzCT": float(Descriptors.BertzCT(mol)),
        "FormalCharge": float(Chem.GetFormalCharge(mol)),
        "QED": float(QED.qed(mol)),
    }
    desc_vec = np.array([desc_map[k] for k in COMPOUND_DESC_NAMES], dtype=np.float32)
    return np.concatenate([fp, desc_vec]), desc_map


def extract_protein_features(sequence: str) -> np.ndarray:
    """
    Reproducible sequence-derived protein descriptor vector (28 features):
    - 20 canonical amino acid frequencies
    - Log sequence length, physicochemical class fractions, net charge proxy, GRAVY hydropathy
    """
    seq = "".join(ch for ch in (sequence or "").upper() if ch.isalpha())
    n = max(1, len(seq))

    aac = [seq.count(aa) / n for aa in AMINO_ACIDS]
    hydrophobic = sum(1 for c in seq if c in HYDROPHOBIC) / n
    polar = sum(1 for c in seq if c in POLAR_UNCHARGED) / n
    pos = sum(1 for c in seq if c in POS_CHARGED) / n
    neg = sum(1 for c in seq if c in NEG_CHARGED) / n
    arom = sum(1 for c in seq if c in AROMATIC) / n
    net_charge = pos - neg
    gravy = sum(KD_HYDROPATHY.get(c, 0.0) for c in seq) / n

    phys = [
        math.log1p(len(seq)),
        hydrophobic,
        polar,
        pos,
        neg,
        arom,
        net_charge,
        gravy,
    ]
    return np.array(aac + phys, dtype=np.float32)


def get_feature_metadata() -> dict[str, Any]:
    settings = get_settings()
    return {
        "compound_morgan_bits": MORGAN_N_BITS,
        "compound_morgan_radius": 2,
        "compound_descriptors": COMPOUND_DESC_NAMES,
        "protein_features": PROTEIN_FEATURE_NAMES,
        "total_feature_dim": MORGAN_N_BITS + len(COMPOUND_DESC_NAMES) + len(PROTEIN_FEATURE_NAMES),
        "esm2_embeddings_enabled": settings.ENABLE_ESM2_EMBEDDINGS,
        "esm2_note": (
            "Optional ESM-2 protein embedding path is disabled by default for deterministic CPU footprint; "
            "sequence-derived AAC + physicochemical + GRAVY descriptors are active."
        ),
    }


def build_feature_matrix(smiles_list: list[str], protein_sequences: list[str]) -> np.ndarray:
    rows = []
    # Cache protein vectors by sequence so batch extraction is very fast
    prot_cache: dict[str, np.ndarray] = {}
    for smi, seq in zip(smiles_list, protein_sequences):
        comp_vec, _ = extract_compound_features(smi)
        if seq not in prot_cache:
            prot_cache[seq] = extract_protein_features(seq)
        rows.append(np.concatenate([comp_vec, prot_cache[seq]]))
    return np.vstack(rows).astype(np.float32)


def get_all_feature_names() -> list[str]:
    return (
        [f"Morgan_{i}" for i in range(MORGAN_N_BITS)]
        + COMPOUND_DESC_NAMES
        + PROTEIN_FEATURE_NAMES
    )
