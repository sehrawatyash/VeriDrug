import math
from typing import Any, Optional
from rdkit import Chem, DataStructs
from rdkit.Chem import AllChem, Crippen, Descriptors, FilterCatalog, QED, rdMolDescriptors
from rdkit.Chem.Draw import rdMolDraw2D
from rdkit.Chem.Scaffolds import MurckoScaffold


def _build_filter_catalog(catalog_name: str) -> FilterCatalog.FilterCatalog:
    params = FilterCatalog.FilterCatalogParams()
    if catalog_name == "PAINS":
        params.AddCatalog(FilterCatalog.FilterCatalogParams.FilterCatalogs.PAINS)
    elif catalog_name == "BRENK":
        params.AddCatalog(FilterCatalog.FilterCatalogParams.FilterCatalogs.BRENK)
    return FilterCatalog.FilterCatalog(params)


_PAINS_CATALOG = _build_filter_catalog("PAINS")
_BRENK_CATALOG = _build_filter_catalog("BRENK")


def parse_smiles(smiles: str) -> Optional[Chem.Mol]:
    if not smiles or not smiles.strip():
        return None
    mol = Chem.MolFromSmiles(smiles.strip())
    return mol


def render_molecule_svg(smiles: str, width: int = 340, height: int = 230) -> str:
    mol = parse_smiles(smiles)
    if mol is None:
        raise ValueError("Invalid SMILES string provided for SVG rendering.")
    Chem.rdDepictor.Compute2DCoords(mol)
    drawer = rdMolDraw2D.MolDraw2DSVG(width, height)
    opts = drawer.drawOptions()
    opts.clearBackground = False
    drawer.DrawMolecule(mol)
    drawer.FinishDrawing()
    return drawer.GetDrawingText()


def compute_morgan_fp(mol: Chem.Mol, radius: int = 2, n_bits: int = 2048):
    gen = AllChem.GetMorganGenerator(radius=radius, fpSize=n_bits)
    return gen.GetFingerprint(mol)


def compute_rdkit_profile(smiles: str) -> dict[str, Any]:
    mol = parse_smiles(smiles)
    if mol is None:
        raise ValueError(f"Invalid SMILES string: {smiles}")

    canonical_smiles = Chem.MolToSmiles(mol, canonical=True)
    inchikey = Chem.MolToInchiKey(mol)
    formula = rdMolDescriptors.CalcMolFormula(mol)
    mw = round(float(Descriptors.MolWt(mol)), 3)
    logp = round(float(Crippen.MolLogP(mol)), 3)
    tpsa = round(float(rdMolDescriptors.CalcTPSA(mol)), 3)
    hbd = int(rdMolDescriptors.CalcNumHBD(mol))
    hba = int(rdMolDescriptors.CalcNumHBA(mol))
    rotatable_bonds = int(rdMolDescriptors.CalcNumRotatableBonds(mol))
    aromatic_rings = int(rdMolDescriptors.CalcNumAromaticRings(mol))
    heavy_atoms = int(mol.GetNumHeavyAtoms())
    fraction_csp3 = round(float(rdMolDescriptors.CalcFractionCSP3(mol)), 3)
    bertz_ct = round(float(Descriptors.BertzCT(mol)), 2)
    formal_charge = int(Chem.GetFormalCharge(mol))
    qed_score = round(float(QED.qed(mol)), 3)

    try:
        scaffold_mol = MurckoScaffold.GetScaffoldForMol(mol)
        scaffold_smiles = Chem.MolToSmiles(scaffold_mol, canonical=True) if scaffold_mol else ""
        scaffold_smiles = scaffold_smiles or canonical_smiles
    except Exception:
        scaffold_smiles = canonical_smiles

    lipinski_violations = sum([
        mw > 500.0,
        logp > 5.0,
        hbd > 5,
        hba > 10,
    ])
    veber_pass = (tpsa <= 140.0) and (rotatable_bonds <= 10)

    pains_matches = [entry.GetDescription() for entry in _PAINS_CATALOG.GetMatches(mol)]
    brenk_matches = [entry.GetDescription() for entry in _BRENK_CATALOG.GetMatches(mol)]

    return {
        "canonical_smiles": canonical_smiles,
        "inchikey": inchikey,
        "molecular_formula": formula,
        "molecular_weight": mw,
        "logp": logp,
        "tpsa": tpsa,
        "hbd": hbd,
        "hba": hba,
        "rotatable_bonds": rotatable_bonds,
        "aromatic_rings": aromatic_rings,
        "heavy_atoms": heavy_atoms,
        "fraction_csp3": fraction_csp3,
        "bertz_ct": bertz_ct,
        "formal_charge": formal_charge,
        "qed_score": qed_score,
        "scaffold_smiles": scaffold_smiles,
        "lipinski_violations": lipinski_violations,
        "lipinski_pass": lipinski_violations <= 1,
        "veber_pass": veber_pass,
        "pains_alerts": pains_matches,
        "brenk_alerts": brenk_matches,
    }


def compute_admet_profile(smiles: str) -> dict[str, Any]:
    """
    Transparent RDKit physicochemical / structural-alert ADMET estimation.
    Explicitly marked as computational heuristic estimation, not wet-lab assay data.
    """
    desc = compute_rdkit_profile(smiles)
    mw = desc["molecular_weight"]
    logp = desc["logp"]
    tpsa = desc["tpsa"]
    hbd = desc["hbd"]
    hba = desc["hba"]
    rot = desc["rotatable_bonds"]

    # Delaney ESOL aqueous solubility approximation: logS = 0.16 - 0.63*cLogP - 0.0062*MW + 0.066*RB - 0.74*AP
    mol = parse_smiles(smiles)
    assert mol is not None
    aromatic_atoms = sum(1 for a in mol.GetAtoms() if a.GetIsAromatic())
    ap = aromatic_atoms / max(1, mol.GetNumHeavyAtoms())
    esol_logs = round(0.16 - 0.63 * logp - 0.0062 * mw + 0.066 * rot - 0.74 * ap, 2)

    # Egan BOILED-Egg GI absorption & BBB window
    gi_absorption = "High" if (tpsa <= 131.6 and logp <= 5.88) else "Low"
    bbb_permeant = (tpsa <= 90.0) and (-0.5 <= logp <= 5.0) and (mw <= 450.0)

    # Structural & physicochemical toxicity alerts
    has_basic_amine = mol.HasSubstructMatch(Chem.MolFromSmarts("[NX3;H2,H1,H0;!$(NC=O)]"))
    herg_risk = "Elevated" if (logp > 3.7 and has_basic_amine and mw > 300) else ("Moderate" if logp > 3.5 else "Low")
    cyp_inhibition_risk = "Elevated" if (logp > 3.5 and desc["aromatic_rings"] >= 3) else "Low"

    pains_count = len(desc["pains_alerts"])
    brenk_count = len(desc["brenk_alerts"])
    mutagenicity_alert = pains_count > 0 or any("nitro" in a.lower() or "azo" in a.lower() or "michael" in a.lower() for a in desc["brenk_alerts"])

    # Normalized ADMET composite score [0, 1]
    penalties = (
        0.18 * (1 if gi_absorption == "Low" else 0)
        + 0.15 * (1 if esol_logs < -5.5 else 0)
        + 0.20 * (1 if herg_risk == "Elevated" else (0.08 if herg_risk == "Moderate" else 0))
        + 0.15 * (1 if cyp_inhibition_risk == "Elevated" else 0)
        + 0.25 * (1 if pains_count > 0 or mutagenicity_alert else 0)
        + 0.10 * min(desc["lipinski_violations"], 2) * 0.5
    )
    admet_score = round(max(0.05, 1.0 - penalties), 3)

    return {
        "canonical_smiles": desc["canonical_smiles"],
        "esol_log_s": esol_logs,
        "solubility_class": "Soluble" if esol_logs >= -4.0 else ("Moderately soluble" if esol_logs >= -5.5 else "Poorly soluble"),
        "gi_absorption": gi_absorption,
        "bbb_permeant": bbb_permeant,
        "herg_risk": herg_risk,
        "cyp_inhibition_risk": cyp_inhibition_risk,
        "mutagenicity_structural_alert": mutagenicity_alert,
        "pains_alerts": desc["pains_alerts"],
        "brenk_alerts": desc["brenk_alerts"],
        "lipinski_pass": desc["lipinski_pass"],
        "veber_pass": desc["veber_pass"],
        "qed_score": desc["qed_score"],
        "admet_composite_score": admet_score,
        "methodology_note": (
            "Computed via RDKit Delaney ESOL, Egan/BOILED-Egg physicochemical windows, "
            "PAINS/Brenk SMARTS alert catalogs, and lipophilic-amine hERG heuristics. "
            "These are computational estimations requiring experimental ADME/Tox assays."
        ),
        "evidence_category": "computational_prediction",
    }


def tanimoto_similarity(smiles_a: str, smiles_b: str) -> float:
    mol_a = parse_smiles(smiles_a)
    mol_b = parse_smiles(smiles_b)
    if mol_a is None or mol_b is None:
        raise ValueError("Invalid SMILES provided for similarity calculation.")
    fp_a = compute_morgan_fp(mol_a)
    fp_b = compute_morgan_fp(mol_b)
    return round(float(DataStructs.TanimotoSimilarity(fp_a, fp_b)), 4)


def generate_analogues(smiles: str) -> list[dict[str, Any]]:
    """
    Generate chemically valid medicinal chemistry optimisation analogues using RDKit
    substructure reactions (bioisosteric/functional-group modifications) and compute property deltas.
    """
    base_mol = parse_smiles(smiles)
    if base_mol is None:
        raise ValueError("Invalid SMILES string provided for analogue optimisation.")

    base_profile = compute_rdkit_profile(smiles)
    base_admet = compute_admet_profile(smiles)

    transforms: list[tuple[str, str, str]] = [
        ("Aromatic C-H -> C-F (metabolic blocking)", "[cH:1]>>[c:1]F", "Block CYP-mediated oxidative metabolism on aryl ring"),
        ("Aromatic C-H -> C-OH (polar solubilization)", "[cH:1]>>[c:1]O", "Lower LogP and introduce H-bond donor/acceptor"),
        ("Aromatic C-H -> C-CH3 (methyl magic scan)", "[cH:1]>>[c:1]C", "Probe hydrophobic pocket complementarity"),
        ("Phenyl CH -> Pyridine N (TPSA tuning)", "[c:1][cH:2][c:3]>>[c:1][n:2][c:3]", "Reduce lipophilicity and modulate pKa/solubility"),
        ("Primary amine -> Acetamide (attenuate hERG/basicity)", "[NX3;H2:1]>>[NX3;H1:1]C(=O)C", "Mask basic amine to reduce hERG risk and reactivity"),
        ("Carboxylic acid -> Methyl ester (prodrug/permeability)", "[CX3:1](=[OX1])[OX2H1]>>[CX3:1](=[OX1])[OX2]C", "Reduce polarity for passive membrane permeability"),
        ("Aromatic methoxy -> Hydroxy (demethylation)", "[c:1][OX2][CH3]>>[c:1][OX2H1]", "Expose phenolic H-bond donor and lower MW"),
    ]

    seen_smiles = {base_profile["canonical_smiles"]}
    candidates: list[dict[str, Any]] = []

    for label, smarts, rationale in transforms:
        try:
            rxn = AllChem.ReactionFromSmarts(smarts)
            products = rxn.RunReactants((base_mol,))
        except Exception:
            continue

        added_for_rule = 0
        for prod_tuple in products:
            if added_for_rule >= 2:
                break
            prod = prod_tuple[0]
            try:
                Chem.SanitizeMol(prod)
                cand_smi = Chem.MolToSmiles(prod, canonical=True)
            except Exception:
                continue
            if cand_smi in seen_smiles:
                continue
            seen_smiles.add(cand_smi)
            prof = compute_rdkit_profile(cand_smi)
            admet = compute_admet_profile(cand_smi)
            sim = tanimoto_similarity(base_profile["canonical_smiles"], cand_smi)
            candidates.append({
                "transformation": label,
                "rationale": rationale,
                "smiles": cand_smi,
                "tanimoto_to_parent": sim,
                "molecular_weight": prof["molecular_weight"],
                "delta_mw": round(prof["molecular_weight"] - base_profile["molecular_weight"], 2),
                "logp": prof["logp"],
                "delta_logp": round(prof["logp"] - base_profile["logp"], 2),
                "tpsa": prof["tpsa"],
                "delta_tpsa": round(prof["tpsa"] - base_profile["tpsa"], 2),
                "qed_score": prof["qed_score"],
                "delta_qed": round(prof["qed_score"] - base_profile["qed_score"], 3),
                "admet_score": admet["admet_composite_score"],
                "lipinski_pass": prof["lipinski_pass"],
                "pains_count": len(prof["pains_alerts"]),
                "svg": render_molecule_svg(cand_smi, width=260, height=170),
                "evidence_category": "computational_prediction",
            })
            added_for_rule += 1

    candidates.sort(key=lambda c: (c["qed_score"] + c["admet_score"]), reverse=True)
    return candidates
