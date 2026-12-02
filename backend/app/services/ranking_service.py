from typing import Any


def score_and_rank_candidates(
    candidates: list[dict[str, Any]],
    weights: dict[str, float] | None = None,
) -> list[dict[str, Any]]:
    """
    Transparent, configurable multi-criteria candidate ranking.
    Returns exact per-factor normalized contributions so every rank is explainable.
    """
    default_weights = {
        "potency_or_dti": 0.40,
        "qed_druglikeness": 0.25,
        "admet_safety": 0.25,
        "target_validation": 0.10,
    }
    w = {**default_weights, **(weights or {})}
    total_w = sum(max(0.0, v) for v in w.values()) or 1.0
    norm_w = {k: max(0.0, v) / total_w for k, v in w.items()}

    ranked = []
    for item in candidates:
        # Normalize potency (either predicted DTI prob in [0,1] or experimental pChEMBL scaled over [4,10])
        if item.get("dti_probability") is not None:
            potency_norm = max(0.0, min(1.0, float(item["dti_probability"])))
            potency_source = "dti_model_score"
        elif item.get("pchembl_value") is not None:
            potency_norm = max(0.0, min(1.0, (float(item["pchembl_value"]) - 4.0) / 6.0))
            potency_source = "experimental_pchembl"
        else:
            potency_norm = 0.0
            potency_source = "missing"

        qed_norm = max(0.0, min(1.0, float(item.get("qed_score") or 0.0)))
        admet_norm = max(0.0, min(1.0, float(item.get("admet_score") or 0.5)))
        val_norm = max(0.0, min(1.0, float(item.get("target_validation_score") or 0.5)))

        contrib = {
            "potency_or_dti": round(potency_norm * norm_w["potency_or_dti"], 4),
            "qed_druglikeness": round(qed_norm * norm_w["qed_druglikeness"], 4),
            "admet_safety": round(admet_norm * norm_w["admet_safety"], 4),
            "target_validation": round(val_norm * norm_w["target_validation"], 4),
        }
        composite = round(sum(contrib.values()), 4)

        ranked.append({
            **item,
            "composite_score": composite,
            "potency_source": potency_source,
            "factor_contributions": contrib,
            "normalized_weights": {k: round(v, 3) for k, v in norm_w.items()},
            "ranking_disclaimer": "Composite multi-criteria ranking is a computational prioritization aid, not experimental validation.",
        })

    ranked.sort(key=lambda r: r["composite_score"], reverse=True)
    for idx, row in enumerate(ranked, start=1):
        row["rank"] = idx
    return ranked
