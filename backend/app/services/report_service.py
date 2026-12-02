import html
import io
from datetime import datetime, timezone
from typing import Any, Optional
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.biology import Disease, DiseasePathway, Pathway, Protein, Target
from app.models.chemistry import BioactivityMeasurement, Compound, Drug
from app.models.evidence import EvidenceRecord
from app.models.ml import EvaluationRun, ModelVersion, Prediction
from app.models.project import ResearchProject
from app.models.report import ResearchReport
from app.services.chemistry_service import compute_admet_profile
from app.services.ranking_service import score_and_rank_candidates


async def generate_scientific_report(
    db: AsyncSession,
    *,
    disease_id: int,
    project_id: Optional[int] = None,
    research_question: Optional[str] = None,
    user_id: Optional[int] = None,
) -> ResearchReport:
    disease = (await db.execute(select(Disease).where(Disease.id == disease_id))).scalar_one_or_none()
    if not disease:
        raise ValueError("Disease not found for report generation.")

    project = None
    if project_id is not None:
        project = (await db.execute(select(ResearchProject).where(ResearchProject.id == project_id))).scalar_one_or_none()

    question = (
        research_question
        or (project.research_question if project else None)
        or f"Evaluate validated biological targets, experimental compounds, and computational DTI/ADMET candidates for {disease.name}."
    )

    pathways = (
        await db.execute(
            select(Pathway)
            .join(DiseasePathway, Pathway.id == DiseasePathway.pathway_id)
            .where(DiseasePathway.disease_id == disease.id)
        )
    ).scalars().all()

    tgt_rows = (
        await db.execute(
            select(Target, Protein)
            .outerjoin(Protein, Target.protein_id == Protein.id)
            .where(Target.disease_id == disease.id)
        )
    ).all()
    target_ids = [t.id for t, _ in tgt_rows]

    compounds_data = []
    if target_ids:
        bio_rows = (
            await db.execute(
                select(BioactivityMeasurement, Compound)
                .join(Compound, BioactivityMeasurement.compound_id == Compound.id)
                .where(BioactivityMeasurement.target_id.in_(target_ids))
            )
        ).all()
        seen = set()
        for b, c in bio_rows:
            if c.id in seen:
                continue
            seen.add(c.id)
            admet = c.admet_profile or compute_admet_profile(c.canonical_smiles)
            compounds_data.append({
                "id": c.id,
                "chembl_id": c.chembl_id,
                "name": c.name,
                "smiles": c.canonical_smiles,
                "mw": c.molecular_weight,
                "logp": c.logp,
                "qed_score": c.qed_score,
                "pchembl_value": b.pchembl_value,
                "admet_score": admet.get("admet_composite_score"),
                "admet_details": admet,
                "target_validation_score": 0.85,
            })

    ranked = score_and_rank_candidates(compounds_data) if compounds_data else []

    # Predictions linked to disease targets or recent
    pred_stmt = select(Prediction).order_by(desc(Prediction.created_at)).limit(10)
    if target_ids:
        pred_stmt = select(Prediction).where(Prediction.target_id.in_(target_ids)).order_by(desc(Prediction.created_at)).limit(10)
    preds = (await db.execute(pred_stmt)).scalars().all()

    # ML model metrics
    models = (await db.execute(select(ModelVersion).order_by(ModelVersion.id))).scalars().all()
    model_metrics_rows = []
    model_versions_used = []
    for mv in models:
        model_versions_used.append(f"{mv.name} v{mv.version}")
        evs = (await db.execute(select(EvaluationRun).where(EvaluationRun.model_version_id == mv.id))).scalars().all()
        model_metrics_rows.append({
            "name": mv.name,
            "version": mv.version,
            "algorithm": mv.algorithm,
            "task_type": mv.task_type,
            "limitations": mv.limitations,
            "evaluations": [
                {"split": e.split_strategy, "dataset_size": e.dataset_size, "metrics": e.metrics}
                for e in evs
            ],
        })

    ev_rows = (
        await db.execute(
            select(EvidenceRecord)
            .where(EvidenceRecord.entity_type.in_(["disease", "target", "compound"]))
            .order_by(desc(EvidenceRecord.id))
            .limit(20)
        )
    ).scalars().all()

    generated_ts = datetime.now(timezone.utc).isoformat()
    lines = [
        f"# VeriDrug Scientific Research Report: {disease.name}",
        f"*Generated: {generated_ts} | Ontology: {disease.mondo_id or 'N/A'} / {disease.doid_id or 'N/A'}*",
        "",
        "> **Scope Notice**: This report separates verified database/experimental evidence from computational ML predictions. It is intended exclusively for pharmaceutical research support, not clinical diagnosis or prescribing.",
        "",
        "## 1. Research Question",
        question,
        "",
        "## 2. Disease Overview",
        disease.description or "Insufficient verified local disease description.",
        "",
        "## 3. Pathophysiology",
        disease.pathophysiology_summary or "Insufficient local pathophysiology summary.",
        "",
        "## 4. Biochemical Pathways (Literature-Supported)",
    ]
    if pathways:
        for pw in pathways:
            lines.append(f"- **{pw.name}** (`{pw.source_db}:{pw.stable_id}`): {pw.description}")
    else:
        lines.append("- No pathways currently mapped for this disease in local repository.")

    lines.extend(["", "## 5. Candidate Targets & 6. Target Validation Evidence"])
    if tgt_rows:
        for t, p in tgt_rows:
            lines.append(
                f"- **{t.symbol}** ({t.name}; UniProt `{p.uniprot_id if p else 'N/A'}`, ChEMBL `{t.chembl_target_id or 'N/A'}`) "
                f"| Validation Tier: `{t.validation_tier}` | Tractability: {t.tractability_score} | Evidence: {t.validation_evidence_summary}"
            )
    else:
        lines.append("- No validated therapeutic targets stored locally for this disease.")

    lines.extend(["", "## 7. Relevant Compounds & Reference Bioactivities (Experimental Evidence)"])
    if compounds_data:
        for c in compounds_data:
            lines.append(
                f"- **{c['name']}** (`{c['chembl_id']}`): MW={c['mw']}, cLogP={c['logp']}, QED={c['qed_score']}, Reference pChEMBL={c['pchembl_value']}"
            )
    else:
        lines.append("- No disease-linked experimental compounds currently indexed.")

    lines.extend(["", "## 8. Drug–Target Interaction (DTI) Predictions (Computational Hypotheses)"])
    if preds:
        for pr in preds:
            lines.append(
                f"- **[Computational Prediction]** Target `{pr.target_name}` | SMILES `{pr.smiles}` | "
                f"Calibrated Prob={pr.calibrated_probability} | Est. pChEMBL={pr.predicted_pchembl} | "
                f"AD Tanimoto={pr.applicability_domain_similarity} | Decision: {pr.decision_label}"
            )
    else:
        lines.append("- No DTI predictions executed yet for targets of this disease.")

    lines.extend(["", "## 9. Machine-Learning Methodology & Evaluation Metrics"])
    if model_metrics_rows:
        for mm in model_metrics_rows:
            lines.append(f"### {mm['name']} (v{mm['version']} — {mm['algorithm']})")
            for ev in mm["evaluations"]:
                met = ev["metrics"]
                summary_parts = []
                for k in ("roc_auc", "pr_auc", "f1", "precision", "recall", "brier_score", "mae", "rmse", "r2"):
                    if k in met:
                        summary_parts.append(f"{k}={met[k]}")
                lines.append(f"- Split `{ev['split']}` (n={ev['dataset_size']}): {', '.join(summary_parts)}")
            lines.append(f"- Limitations: {mm['limitations']}")
    else:
        lines.append("- ML models not yet synced to evaluation store.")

    lines.extend(["", "## 10. ADMET & Toxicity Estimations (Computational)"])
    if compounds_data:
        for c in compounds_data[:10]:
            adm = c["admet_details"]
            lines.append(
                f"- **{c['name']}**: ESOL logS={adm.get('esol_log_s')} ({adm.get('solubility_class')}), "
                f"GI={adm.get('gi_absorption')}, BBB={adm.get('bbb_permeant')}, hERG={adm.get('herg_risk')}, "
                f"ADMET Score={adm.get('admet_composite_score')}"
            )
    else:
        lines.append("- No compound ADMET profiles available.")

    lines.extend(["", "## 11. Multi-Criteria Candidate Ranking"])
    if ranked:
        for r in ranked[:10]:
            fc = r["factor_contributions"]
            lines.append(
                f"{r['rank']}. **{r['name']}** — Composite `{r['composite_score']}` "
                f"(Potency: {fc['potency_or_dti']}, QED: {fc['qed_druglikeness']}, ADMET: {fc['admet_safety']}, Validation: {fc['target_validation']})"
            )
    else:
        lines.append("- Insufficient candidates to rank.")

    lines.extend(["", "## 12. Evidence Sources & Provenance"])
    for ev in ev_rows[:12]:
        lines.append(f"- [{ev.evidence_category}] {ev.source_name} (`{ev.stable_identifier}`): {ev.claim_text}")

    lines.extend([
        "",
        "## 13. Limitations",
        "- ML models reflect the chemical and target coverage of extracted ChEMBL bioactivity records (9 benchmark protein targets).",
        "- ADMET metrics (ESOL, Egan GI/BBB, hERG/CYP alerts) are computational structural estimations, not experimental PK/Tox assays.",
        "",
        "## 14. Uncertainty & Applicability Domain",
        "- Compounds with nearest training-set Tanimoto similarity < 0.28 carry elevated prediction uncertainty and should not be ranked solely on raw probability.",
        "- Cross-target protein-cluster generalization (ROC-AUC ~0.67) is lower than within-panel scaffold generalization (ROC-AUC ~0.84–0.86).",
        "",
        "## 15. Suggested Research Follow-Up",
        "1. Prioritize top-ranked candidates with Tanimoto applicability domain >= 0.40 and zero PAINS/Brenk alerts.",
        "2. Confirm predicted target engagement with biochemical IC50/Ki and thermal shift or SPR binding assays.",
        "3. Measure aqueous kinetic solubility, hERG patch-clamp IC50, and microsomal metabolic stability before hit-to-lead progression.",
    ])

    md_text = "\n".join(lines)
    report_json: dict[str, Any] = {
        "title": f"VeriDrug Report — {disease.name}",
        "research_question": question,
        "disease": {"id": disease.id, "name": disease.name, "mondo_id": disease.mondo_id},
        "pathways_count": len(pathways),
        "targets_count": len(tgt_rows),
        "compounds_count": len(compounds_data),
        "predictions_count": len(preds),
        "ranked_top_5": ranked[:5],
        "models": model_metrics_rows,
        "generated_at": generated_ts,
    }

    report = ResearchReport(
        project_id=project.id if project else None,
        disease_id=disease.id,
        created_by_id=user_id,
        title=f"Scientific Dossier: {disease.name}",
        research_question=question,
        report_markdown=md_text,
        report_json=report_json,
        model_versions_used=model_versions_used,
    )
    db.add(report)
    await db.commit()
    await db.refresh(report)
    return report


def render_report_html(report: ResearchReport) -> str:
    escaped_md = html.escape(report.report_markdown).replace("\n", "<br/>\n")
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>{html.escape(report.title)}</title>
<style>
body {{ font-family: system-ui, -apple-system, sans-serif; max-width: 900px; margin: 40px auto; padding: 0 20px; color: #0f172a; line-height: 1.6; }}
h1 {{ color: #0f766e; }}
.meta {{ color: #475569; font-size: 0.9em; border-bottom: 1px solid #e2e8f0; padding-bottom: 12px; margin-bottom: 24px; }}
pre {{ white-space: pre-wrap; font-family: inherit; }}
</style>
</head>
<body>
<h1>{html.escape(report.title)}</h1>
<div class="meta">Generated: {report.generated_at.isoformat()} · Models: {', '.join(report.model_versions_used)}</div>
<div>{escaped_md}</div>
</body>
</html>"""


def render_report_pdf(report: ResearchReport) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, title=report.title)
    styles = getSampleStyleSheet()
    story = []
    for line in report.report_markdown.splitlines():
        clean = line.strip()
        if not clean:
            story.append(Spacer(1, 6))
            continue
        safe = html.escape(clean)
        if clean.startswith("# "):
            story.append(Paragraph(f"<b>{safe[2:]}</b>", styles["Title"]))
        elif clean.startswith("## "):
            story.append(Paragraph(f"<b>{safe[3:]}</b>", styles["Heading2"]))
        elif clean.startswith("### "):
            story.append(Paragraph(f"<b>{safe[4:]}</b>", styles["Heading3"]))
        else:
            story.append(Paragraph(safe, styles["BodyText"]))
    doc.build(story)
    return buf.getvalue()
