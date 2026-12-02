from datetime import date
import pytest
from sqlalchemy import inspect
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Disease,
    HistoricalTBRecord,
    ScientificSource,
    Target,
)


@pytest.mark.asyncio
async def test_all_core_tables_created(db_session: AsyncSession):
    conn = await db_session.connection()
    table_names = await conn.run_sync(lambda sync_conn: inspect(sync_conn).get_table_names())
    expected_tables = {
        "users",
        "audit_logs",
        "research_projects",
        "diseases",
        "disease_synonyms",
        "genes",
        "proteins",
        "pathways",
        "targets",
        "disease_genes",
        "disease_pathways",
        "compounds",
        "drugs",
        "assays",
        "bioactivity_measurements",
        "scientific_sources",
        "evidence_records",
        "knowledge_edges",
        "model_versions",
        "evaluation_runs",
        "predictions",
        "historical_tb_records",
        "historical_answer_keys",
        "historical_evaluation_runs",
        "research_reports",
    }
    assert expected_tables.issubset(set(table_names))


@pytest.mark.asyncio
async def test_insert_disease_and_historical_tb_isolation(db_session: AsyncSession):
    src = ScientificSource(
        key="mondo",
        name="MONDO Disease Ontology",
        base_url="https://www.ebi.ac.uk/ols4/api/ontologies/mondo",
        license_name="CC BY 4.0",
        historical_coverage="Current curated ontology",
        rate_limit_notes="Polite User-Agent",
    )
    db_session.add(src)
    await db_session.flush()

    disease = Disease(
        mondo_id="MONDO:0018076",
        name="Tuberculosis",
        canonical_name="tuberculosis",
        category="Infectious Disease",
        source_id=src.id,
    )
    db_session.add(disease)
    await db_session.flush()

    target = Target(
        chembl_target_id="CHEMBL1849",
        disease_id=disease.id,
        symbol="inhA",
        name="Enoyl-[acyl-carrier-protein] reductase [NADH]",
        organism="Mycobacterium tuberculosis",
    )
    db_session.add(target)

    hist = HistoricalTBRecord(
        record_key="tb_1994_inha",
        title="Banerjee et al. 1994 — inhA target of isoniazid",
        entity_type="target",
        summary="Identification of inhA gene encoding target of isoniazid and ethionamide.",
        source_name="Science",
        stable_identifier="PMID:8290967",
        publication_date=date(1994, 1, 14),
        source_version="Science 1994;263(5144):227-230",
        is_permitted=True,
        cutoff_date=date(1999, 12, 31),
        raw_file_ref="historical_tb/raw_1994.json",
        cleaned_payload={"gene": "inhA"},
    )
    db_session.add(hist)
    await db_session.commit()
    assert disease.id is not None
    assert target.id is not None
    assert hist.is_permitted is True
