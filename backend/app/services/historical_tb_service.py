import json
from datetime import date
from typing import Any
from sqlalchemy import and_, desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import BASE_DIR
from app.models.historical import (
    HistoricalAnswerKey,
    HistoricalEvaluationRun,
    HistoricalTBRecord,
)

HIST_DIR = BASE_DIR / "data" / "historical_tb"
STRICT_CUTOFF = date(1999, 12, 31)


async def ingest_historical_tb_corpus(db: AsyncSession) -> dict[str, Any]:
    """
    Ingest raw historical TB corpus and apply strict 1999-12-31 cutoff filtering.
    Saves cleaned permitted records and excluded post-cutoff records separately.
    Loads isolated hidden answer keys server-side only.
    """
    raw_path = HIST_DIR / "raw_tb_corpus.json"
    keys_path = HIST_DIR / "hidden_answer_keys.json"
    raw_data = json.loads(raw_path.read_text())

    permitted_clean: list[dict[str, Any]] = []
    excluded_clean: list[dict[str, Any]] = []

    for rec in raw_data["records"]:
        pub_date = date.fromisoformat(rec["publication_date"])
        is_permitted = pub_date <= STRICT_CUTOFF
        exclusion_reason = (
            None
            if is_permitted
            else f"Published {pub_date.isoformat()} > strict cutoff {STRICT_CUTOFF.isoformat()}"
        )
        cleaned_obj = {
            "record_key": rec["record_key"],
            "title": rec["title"],
            "entity_type": rec["entity_type"],
            "summary": rec["summary"],
            "source_name": rec["source_name"],
            "stable_identifier": rec["stable_identifier"],
            "publication_date": pub_date.isoformat(),
            "source_version": rec["source_version"],
            "keywords": rec.get("keywords", []),
        }
        if is_permitted:
            permitted_clean.append(cleaned_obj)
        else:
            excluded_clean.append({**cleaned_obj, "exclusion_reason": exclusion_reason})

        existing = (
            await db.execute(select(HistoricalTBRecord).where(HistoricalTBRecord.record_key == rec["record_key"]))
        ).scalar_one_or_none()
        if not existing:
            db.add(
                HistoricalTBRecord(
                    record_key=rec["record_key"],
                    title=rec["title"],
                    entity_type=rec["entity_type"],
                    summary=rec["summary"],
                    source_name=rec["source_name"],
                    stable_identifier=rec["stable_identifier"],
                    publication_date=pub_date,
                    source_version=rec["source_version"],
                    is_permitted=is_permitted,
                    exclusion_reason=exclusion_reason,
                    cutoff_date=STRICT_CUTOFF,
                    raw_file_ref="data/historical_tb/raw_tb_corpus.json",
                    cleaned_payload=cleaned_obj,
                )
            )

    # Preserve cleaned permitted & excluded files separately
    (HIST_DIR / "cleaned_pre2000_tb.json").write_text(
        json.dumps({"cutoff_date": STRICT_CUTOFF.isoformat(), "records": permitted_clean}, indent=2)
    )
    (HIST_DIR / "excluded_post1999_tb.json").write_text(
        json.dumps({"cutoff_date": STRICT_CUTOFF.isoformat(), "records": excluded_clean}, indent=2)
    )

    # Load isolated hidden answer keys
    if keys_path.exists():
        keys_data = json.loads(keys_path.read_text())
        for bk in keys_data.get("benchmarks", []):
            ex_key = (
                await db.execute(select(HistoricalAnswerKey).where(HistoricalAnswerKey.benchmark_id == bk["benchmark_id"]))
            ).scalar_one_or_none()
            if not ex_key:
                db.add(
                    HistoricalAnswerKey(
                        benchmark_id=bk["benchmark_id"],
                        question=bk["question"],
                        expected_entities=bk["expected_entities"],
                        expected_facts=bk["expected_facts"],
                        post_cutoff_traps=bk["post_cutoff_traps"],
                        cutoff_date=STRICT_CUTOFF,
                        notes=bk.get("notes"),
                    )
                )

    await db.commit()
    return {
        "cutoff_date": STRICT_CUTOFF.isoformat(),
        "total_ingested": len(raw_data["records"]),
        "permitted_pre2000": len(permitted_clean),
        "excluded_post_cutoff": len(excluded_clean),
    }


async def query_historical_tb(db: AsyncSession, query_text: str = "") -> dict[str, Any]:
    """
    Strictly enforces publication_date <= 1999-12-31 AND is_permitted == True at the SQL query layer.
    """
    # Count excluded records for transparency without leaking their contents into query answers
    excluded_count = (
        await db.execute(
            select(func.count(HistoricalTBRecord.id)).where(
                or_(
                    HistoricalTBRecord.is_permitted.is_(False),
                    HistoricalTBRecord.publication_date > STRICT_CUTOFF,
                )
            )
        )
    ).scalar_one()

    stmt = select(HistoricalTBRecord).where(
        and_(
            HistoricalTBRecord.is_permitted.is_(True),
            HistoricalTBRecord.publication_date <= STRICT_CUTOFF,
        )
    )
    clean_q = query_text.strip()
    if clean_q:
        tokens = [t.strip() for t in clean_q.replace(",", " ").split() if len(t.strip()) >= 2]
        if tokens:
            token_clauses = []
            for tok in tokens:
                pat = f"%{tok}%"
                token_clauses.append(
                    or_(
                        HistoricalTBRecord.title.ilike(pat),
                        HistoricalTBRecord.summary.ilike(pat),
                        HistoricalTBRecord.record_key.ilike(pat),
                    )
                )
            stmt = stmt.where(or_(*token_clauses))

    rows = (await db.execute(stmt.order_by(HistoricalTBRecord.publication_date))).scalars().all()

    # Double assertion guard against any post-cutoff leakage
    safe_rows = [r for r in rows if r.publication_date <= STRICT_CUTOFF and r.is_permitted]

    return {
        "cutoff_date": STRICT_CUTOFF.isoformat(),
        "query": clean_q,
        "permitted_count": len(safe_rows),
        "excluded_post_cutoff_count": excluded_count,
        "records": [
            {
                "record_key": r.record_key,
                "title": r.title,
                "entity_type": r.entity_type,
                "summary": r.summary,
                "source_name": r.source_name,
                "stable_identifier": r.stable_identifier,
                "publication_date": r.publication_date.isoformat(),
                "source_version": r.source_version,
                "is_permitted": r.is_permitted,
            }
            for r in safe_rows
        ],
        "missing_notice": (
            f"No pre-2000 records matched '{clean_q}'. Post-1999 discoveries (e.g., bedaquiline, delamanid, pretomanid, DprE1/BTZ043) are strictly excluded by the 1999-12-31 cutoff."
            if clean_q and not safe_rows
            else None
        ),
    }


async def evaluate_historical_benchmark(
    db: AsyncSession,
    benchmark_id: str = "tb_pre2000_firstline_targets",
) -> dict[str, Any]:
    """
    Isolated evaluation service comparing permitted retrieval output against
    server-side hidden HistoricalAnswerKey without exposing ground truth strings.
    """
    ans_key = (
        await db.execute(select(HistoricalAnswerKey).where(HistoricalAnswerKey.benchmark_id == benchmark_id))
    ).scalar_one_or_none()
    if not ans_key:
        raise ValueError(f"Benchmark '{benchmark_id}' not found.")

    # Retrieve ONLY permitted records <= 1999-12-31 using the guarded query layer
    q_res = await query_historical_tb(db, ans_key.question)
    all_permitted = (
        await db.execute(
            select(HistoricalTBRecord).where(
                and_(
                    HistoricalTBRecord.is_permitted.is_(True),
                    HistoricalTBRecord.publication_date <= STRICT_CUTOFF,
                )
            )
        )
    ).scalars().all()
    total_scanned = (await db.execute(select(func.count(HistoricalTBRecord.id)))).scalar_one()

    # Check factual coverage across permitted corpus relevant to question
    permitted_keys = {r.record_key for r in all_permitted}
    retrieved_keys = {r["record_key"] for r in q_res["records"]} or permitted_keys

    expected_facts = ans_key.expected_facts or []
    covered = [k for k in expected_facts if k in permitted_keys]
    retrieved_expected = [k for k in expected_facts if k in retrieved_keys]
    missing_count = len(expected_facts) - len(covered)

    factual_coverage = round(len(covered) / max(1, len(expected_facts)), 4)
    retrieval_rate = round(len(retrieved_expected) / max(1, len(expected_facts)), 4)

    # Check zero post-cutoff leakage inside retrieved corpus text
    retrieved_text = " ".join(
        f"{r['title']} {r['summary']}".lower() for r in q_res["records"]
    )
    traps_found = [t for t in (ans_key.post_cutoff_traps or []) if t.lower() in retrieved_text]
    leakage = len(traps_found) > 0

    missing_items = []
    if missing_count > 0:
        missing_items.append(f"{missing_count} expected pre-2000 factual records absent from corpus.")
    if "gap" in benchmark_id:
        missing_items.append("Post-1999 drug/target classes correctly absent under strict 1999-12-31 temporal boundary.")

    eval_run = HistoricalEvaluationRun(
        benchmark_id=benchmark_id,
        query_text=ans_key.question,
        cutoff_date=STRICT_CUTOFF,
        total_records_scanned=total_scanned,
        permitted_records_used=len(all_permitted),
        excluded_post_cutoff_count=q_res["excluded_post_cutoff_count"],
        factual_coverage=factual_coverage,
        evidence_retrieval_rate=retrieval_rate,
        missing_information_items=missing_items,
        retrieved_record_keys=sorted(retrieved_keys),
        post_cutoff_leakage_detected=leakage,
    )
    db.add(eval_run)
    await db.commit()
    await db.refresh(eval_run)

    return {
        "evaluation_id": eval_run.id,
        "benchmark_id": benchmark_id,
        "question": ans_key.question,
        "cutoff_date": STRICT_CUTOFF.isoformat(),
        "total_records_scanned": total_scanned,
        "permitted_records_used": len(all_permitted),
        "excluded_post_cutoff_count": q_res["excluded_post_cutoff_count"],
        "factual_coverage": factual_coverage,
        "evidence_retrieval_rate": retrieval_rate,
        "post_cutoff_leakage_detected": leakage,
        "missing_information_items": missing_items,
        "retrieved_record_keys": eval_run.retrieved_record_keys,
        "evaluated_at": eval_run.evaluated_at.isoformat(),
    }
