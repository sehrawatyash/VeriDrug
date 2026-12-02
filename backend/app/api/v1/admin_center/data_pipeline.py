import csv
from datetime import datetime, timezone
import io
import json
from typing import Any
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from rdkit import Chem
from sqlalchemy import desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import BASE_DIR
from app.core.database import get_db
from app.core.security import require_admin
from app.models.admin import Dataset
from app.models.biology import Disease, Target
from app.models.chemistry import BioactivityMeasurement, Compound
from app.models.ml import ModelVersion, Prediction
from app.models.project import ResearchProject
from app.models.report import ResearchReport
from app.models.user import User
from app.services.admin_center_service import ensure_admin_baseline_data
from app.services.audit_service import record_audit_event

router = APIRouter()

DATA_CATEGORIES = [
    "disease", "gene", "protein", "pathway", "compound", "bioactivity",
    "dti", "pharmacology", "medchem", "admet", "toxicity", "clinical_evidence",
]


@router.get("/datasets")
async def list_datasets(
    category: str = "",
    q: str = "",
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    await ensure_admin_baseline_data(db)
    stmt = select(Dataset)
    if category.strip():
        stmt = stmt.where(Dataset.category == category.strip())
    if q.strip():
        pat = f"%{q.strip()}%"
        stmt = stmt.where(or_(Dataset.name.ilike(pat), Dataset.source_key.ilike(pat)))
    rows = (await db.execute(stmt.order_by(Dataset.id))).scalars().all()
    return {
        "categories": DATA_CATEGORIES,
        "datasets": [
            {
                "id": d.id,
                "name": d.name,
                "category": d.category,
                "source_key": d.source_key,
                "version": d.version,
                "data_format": d.data_format,
                "record_count": d.record_count,
                "duplicate_count": d.duplicate_count,
                "failed_record_count": d.failed_record_count,
                "validation_status": d.validation_status,
                "availability": d.availability,
                "raw_path": d.raw_path,
                "processed_path": d.processed_path,
                "provenance_summary": d.provenance_summary,
                "quality_report": d.quality_report,
                "version_history": d.version_history,
                "last_synced_at": d.last_synced_at.isoformat() if d.last_synced_at else None,
                "imported_at": d.imported_at.isoformat(),
            }
            for d in rows
        ],
    }


@router.get("/datasets/{dataset_id}")
async def inspect_dataset(
    dataset_id: int,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    d = (await db.execute(select(Dataset).where(Dataset.id == dataset_id))).scalar_one_or_none()
    if not d:
        raise HTTPException(status_code=404, detail="Dataset not found.")

    preview_rows: list[dict[str, Any]] = []
    if d.processed_path and (BASE_DIR / d.processed_path).exists():
        p = BASE_DIR / d.processed_path
        if p.suffix == ".csv":
            with p.open() as f:
                reader = csv.DictReader(f)
                for idx, row in enumerate(reader):
                    if idx >= 15:
                        break
                    preview_rows.append(dict(row))
        elif p.suffix == ".json":
            try:
                raw_json = json.loads(p.read_text())
                if isinstance(raw_json, dict) and isinstance(raw_json.get("records"), list):
                    preview_rows = raw_json["records"][:15]
            except Exception:
                pass
    elif d.category == "disease":
        preview_rows = [{"id": r.id, "name": r.name, "mondo_id": r.mondo_id} for r in (await db.execute(select(Disease).limit(15))).scalars().all()]
    elif d.category in ("compound", "medchem", "admet", "toxicity"):
        preview_rows = [{"id": r.id, "name": r.name, "chembl_id": r.chembl_id, "mw": r.molecular_weight} for r in (await db.execute(select(Compound).limit(15))).scalars().all()]

    return {
        "dataset": {
            "id": d.id,
            "name": d.name,
            "category": d.category,
            "source_key": d.source_key,
            "version": d.version,
            "data_format": d.data_format,
            "record_count": d.record_count,
            "duplicate_count": d.duplicate_count,
            "failed_record_count": d.failed_record_count,
            "validation_status": d.validation_status,
            "raw_path": d.raw_path,
            "processed_path": d.processed_path,
            "provenance_summary": d.provenance_summary,
            "quality_report": d.quality_report,
            "version_history": d.version_history,
        },
        "preview_rows": preview_rows,
    }


@router.post("/datasets/import")
async def import_and_validate_dataset(
    name: str = Form(...),
    category: str = Form("compound"),
    source_key: str = Form("custom_upload"),
    version: str = Form("v1.0.0"),
    file: UploadFile = File(...),
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """
    Import CSV or JSON dataset, preserve raw file immutably under data/raw/imports/,
    run schema/SMILES validation + duplicate detection, and store cleaned records separately under data/processed/imports/.
    """
    raw_dir = BASE_DIR / "data" / "raw" / "imports"
    proc_dir = BASE_DIR / "data" / "processed" / "imports"
    raw_dir.mkdir(parents=True, exist_ok=True)
    proc_dir.mkdir(parents=True, exist_ok=True)

    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    safe_fname = "".join(c if c.isalnum() or c in "._-" else "_" for c in (file.filename or "upload.csv"))
    content = await file.read()
    raw_path = raw_dir / f"{ts}_{safe_fname}"
    raw_path.write_bytes(content)

    text_body = content.decode("utf-8", errors="replace")
    rows: list[dict[str, Any]] = []
    data_format = "CSV"
    if safe_fname.lower().endswith(".json"):
        data_format = "JSON"
        parsed = json.loads(text_body)
        rows = parsed if isinstance(parsed, list) else parsed.get("records", [])
    else:
        reader = csv.DictReader(io.StringIO(text_body))
        rows = [dict(r) for r in reader]

    if not rows:
        raise HTTPException(status_code=422, detail="Uploaded dataset contains zero parseable records.")

    seen_keys = set()
    duplicates = 0
    failed_records: list[dict[str, Any]] = []
    cleaned_records: list[dict[str, Any]] = []

    for idx, row in enumerate(rows, start=1):
        smiles = (row.get("smiles") or row.get("canonical_smiles") or "").strip()
        if smiles:
            mol = Chem.MolFromSmiles(smiles)
            if mol is None:
                failed_records.append({"row": idx, "reason": "Invalid RDKit SMILES", "value": smiles[:60]})
                continue
            can = Chem.MolToSmiles(mol, canonical=True)
            row["canonical_smiles"] = can
            dedup_key = f"{can}|{row.get('target_chembl_id', '')}"
        else:
            dedup_key = json.dumps(row, sort_keys=True)

        if dedup_key in seen_keys:
            duplicates += 1
            continue
        seen_keys.add(dedup_key)
        cleaned_records.append(row)

    proc_path = proc_dir / f"{ts}_cleaned_{safe_fname}.json"
    proc_path.write_text(json.dumps({"records": cleaned_records}, indent=2))

    val_status = "validated" if not failed_records else ("partial_warnings" if cleaned_records else "validation_failed")
    ds = Dataset(
        name=name.strip(),
        category=category if category in DATA_CATEGORIES else "compound",
        source_key=source_key.strip(),
        version=version.strip(),
        data_format=data_format,
        record_count=len(cleaned_records),
        duplicate_count=duplicates,
        failed_record_count=len(failed_records),
        validation_status=val_status,
        availability="available" if cleaned_records else "invalid",
        raw_path=str(raw_path.relative_to(BASE_DIR)),
        processed_path=str(proc_path.relative_to(BASE_DIR)),
        provenance_summary=f"Uploaded by {admin.email}; raw immutable snapshot preserved separately.",
        quality_report={
            "total_raw_rows": len(rows),
            "valid_unique_rows": len(cleaned_records),
            "duplicates_removed": duplicates,
            "failed_rows_sample": failed_records[:15],
        },
        version_history=[{"version": version.strip(), "records": len(cleaned_records), "status": val_status, "at": ts}],
        last_synced_at=datetime.now(timezone.utc),
    )
    db.add(ds)
    await db.flush()
    await record_audit_event(
        db,
        action="dataset_imported",
        resource_type="dataset",
        resource_id=str(ds.id),
        user_id=admin.id,
        details={"name": ds.name, "records": ds.record_count, "duplicates": duplicates, "failed": len(failed_records)},
    )
    await db.commit()
    return {
        "id": ds.id,
        "name": ds.name,
        "record_count": ds.record_count,
        "duplicate_count": duplicates,
        "failed_record_count": len(failed_records),
        "validation_status": val_status,
        "raw_path": ds.raw_path,
        "processed_path": ds.processed_path,
    }


@router.post("/datasets/{dataset_id}/validate")
async def revalidate_dataset(
    dataset_id: int,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    ds = (await db.execute(select(Dataset).where(Dataset.id == dataset_id))).scalar_one_or_none()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found.")

    ds.last_synced_at = datetime.now(timezone.utc)
    if ds.record_count > 0 and ds.failed_record_count == 0:
        ds.validation_status = "validated"
    elif ds.record_count > 0:
        ds.validation_status = "partial_warnings"
    else:
        ds.validation_status = "empty"

    await record_audit_event(
        db,
        action="dataset_revalidated",
        resource_type="dataset",
        resource_id=str(ds.id),
        user_id=admin.id,
        details={"validation_status": ds.validation_status},
    )
    await db.commit()
    return {"id": ds.id, "validation_status": ds.validation_status, "last_synced_at": ds.last_synced_at.isoformat()}


@router.get("/pipeline/tasks")
async def list_discovery_pipeline_tasks(
    stage: str = "",
    status: str = "",
    q: str = "",
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(ResearchProject, Disease)
        .outerjoin(Disease, ResearchProject.disease_id == Disease.id)
    )
    if stage.strip():
        stmt = stmt.where(ResearchProject.current_stage == stage.strip())
    if status.strip():
        stmt = stmt.where(ResearchProject.status == status.strip())
    if q.strip():
        pat = f"%{q.strip()}%"
        stmt = stmt.where(or_(ResearchProject.title.ilike(pat), ResearchProject.research_question.ilike(pat), Disease.name.ilike(pat)))

    rows = (await db.execute(stmt.order_by(desc(ResearchProject.updated_at)))).all()
    active_model = (
        await db.execute(select(ModelVersion).where(ModelVersion.deployment_status == "deployed").limit(1))
    ).scalar_one_or_none()

    tasks = []
    for proj, dis in rows:
        targets = (
            await db.execute(select(Target.symbol).where(Target.disease_id == dis.id))
        ).scalars().all() if dis else []
        preds_cnt = (
            await db.execute(select(func.count(Prediction.id)).where(Prediction.project_id == proj.id))
        ).scalar_one()
        rep_cnt = (
            await db.execute(select(func.count(ResearchReport.id)).where(ResearchReport.project_id == proj.id))
        ).scalar_one()

        warnings = []
        if not dis:
            warnings.append("No disease entity linked yet")
        if dis and not targets:
            warnings.append("No therapeutic targets resolved for disease")

        tasks.append({
            "task_id": proj.id,
            "title": proj.title,
            "research_question": proj.research_question,
            "disease": dis.name if dis else "Unassigned",
            "disease_mondo_id": dis.mondo_id if dis else None,
            "targets": targets,
            "compound_predictions_count": preds_cnt,
            "reports_count": rep_cnt,
            "current_stage": proj.current_stage,
            "processing_status": proj.status,
            "workflow_state": proj.workflow_state,
            "model_version_used": f"{active_model.name} v{active_model.version}" if active_model else "Not assigned",
            "data_sources_used": ["MONDO/DOID", "UniProtKB", "ChEMBL", "Reactome/GO"],
            "warnings": warnings,
            "created_at": proj.created_at.isoformat(),
            "updated_at": proj.updated_at.isoformat(),
        })
    return {"total": len(tasks), "tasks": tasks}
