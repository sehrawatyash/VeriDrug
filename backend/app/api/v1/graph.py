from fastapi import APIRouter, Depends
from sqlalchemy import desc, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.evidence import EvidenceRecord, KnowledgeEdge
from app.models.ml import Prediction

router = APIRouter(prefix="/graph", tags=["Knowledge Graph"])


def _edge_to_dict(e: KnowledgeEdge) -> dict:
    return {
        "id": f"edge-{e.id}",
        "source": f"{e.source_node_type}:{e.source_node_key}",
        "target": f"{e.target_node_type}:{e.target_node_key}",
        "source_type": e.source_node_type,
        "source_key": e.source_node_key,
        "source_label": e.source_label,
        "target_type": e.target_node_type,
        "target_key": e.target_node_key,
        "target_label": e.target_label,
        "relation_type": e.relation_type,
        "evidence_category": e.evidence_category,
        "is_experimental": e.is_experimental,
        "confidence_note": e.confidence_note,
        "source_ref": e.source_ref,
        "stable_identifier": e.stable_identifier,
        "publication_date": e.publication_date.isoformat() if e.publication_date else None,
    }


def _collect_nodes(edges: list[dict]) -> list[dict]:
    nodes_map: dict[str, dict] = {}
    for ed in edges:
        if ed["source"] not in nodes_map:
            nodes_map[ed["source"]] = {
                "id": ed["source"],
                "node_type": ed["source_type"],
                "node_key": ed["source_key"],
                "label": ed["source_label"],
            }
        if ed["target"] not in nodes_map:
            nodes_map[ed["target"]] = {
                "id": ed["target"],
                "node_type": ed["target_type"],
                "node_key": ed["target_key"],
                "label": ed["target_label"],
            }
    return list(nodes_map.values())


@router.get("/query")
async def query_knowledge_graph(
    q: str = "",
    node_type: str = "",
    evidence_filter: str = "all",  # all | experimental | literature | computational
    include_predictions: bool = True,
    limit: int = 80,
    db: AsyncSession = Depends(get_db),
):
    stmt = select(KnowledgeEdge)
    if q.strip():
        pat = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                KnowledgeEdge.source_label.ilike(pat),
                KnowledgeEdge.target_label.ilike(pat),
                KnowledgeEdge.source_node_key.ilike(pat),
                KnowledgeEdge.target_node_key.ilike(pat),
                KnowledgeEdge.relation_type.ilike(pat),
            )
        )
    if node_type.strip():
        nt = node_type.strip()
        stmt = stmt.where(
            or_(KnowledgeEdge.source_node_type == nt, KnowledgeEdge.target_node_type == nt)
        )
    if evidence_filter == "experimental":
        stmt = stmt.where(KnowledgeEdge.is_experimental.is_(True))
    elif evidence_filter == "literature":
        stmt = stmt.where(KnowledgeEdge.evidence_category == "literature_supported")
    elif evidence_filter == "computational":
        stmt = stmt.where(KnowledgeEdge.evidence_category == "computational_prediction")

    res = await db.execute(stmt.order_by(KnowledgeEdge.id).limit(min(limit, 150)))
    edges = [_edge_to_dict(e) for e in res.scalars().all()]

    # Optionally include latest ML DTI predictions as explicitly tagged computational edges
    if include_predictions and evidence_filter in ("all", "computational"):
        pred_stmt = select(Prediction).order_by(desc(Prediction.created_at)).limit(12)
        preds = (await db.execute(pred_stmt)).scalars().all()
        for p in preds:
            if q.strip():
                ql = q.strip().lower()
                if ql not in p.target_name.lower() and ql not in p.smiles.lower():
                    continue
            c_key = p.smiles[:18]
            t_key = p.protein_uniprot_id or p.target_name
            edges.append({
                "id": f"pred-{p.id}",
                "source": f"compound:{c_key}",
                "target": f"protein:{t_key}",
                "source_type": "compound",
                "source_key": c_key,
                "source_label": f"Query ({c_key}...)",
                "target_type": "protein",
                "target_key": t_key,
                "target_label": p.target_name,
                "relation_type": "PREDICTED_DTI",
                "evidence_category": "computational_prediction",
                "is_experimental": False,
                "confidence_note": f"Calibrated prob={p.calibrated_probability or p.raw_score:.3f}, AD={p.applicability_domain_similarity:.2f}",
                "source_ref": "VeriDrug XGBoost DTI",
                "stable_identifier": f"PRED:{p.id}",
                "publication_date": None,
            })

    nodes = _collect_nodes(edges)
    return {
        "total_nodes": len(nodes),
        "total_edges": len(edges),
        "nodes": nodes,
        "edges": edges,
    }


@router.get("/expand")
async def expand_node(
    node_key: str,
    db: AsyncSession = Depends(get_db),
):
    stmt = select(KnowledgeEdge).where(
        or_(
            KnowledgeEdge.source_node_key == node_key,
            KnowledgeEdge.target_node_key == node_key,
        )
    )
    res = await db.execute(stmt.limit(60))
    edges = [_edge_to_dict(e) for e in res.scalars().all()]
    ev_res = await db.execute(
        select(EvidenceRecord)
        .where(
            or_(
                EvidenceRecord.stable_identifier.ilike(f"%{node_key}%"),
                EvidenceRecord.claim_text.ilike(f"%{node_key}%"),
            )
        )
        .limit(15)
    )
    evidence = [
        {
            "id": ev.id,
            "claim_text": ev.claim_text,
            "source_name": ev.source_name,
            "stable_identifier": ev.stable_identifier,
            "evidence_category": ev.evidence_category,
        }
        for ev in ev_res.scalars().all()
    ]
    return {
        "node_key": node_key,
        "nodes": _collect_nodes(edges),
        "edges": edges,
        "supporting_evidence": evidence,
    }
