import json
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user_optional
from app.models.report import ResearchReport
from app.models.user import User
from app.services.audit_service import record_audit_event
from app.services.report_service import (
    generate_scientific_report,
    render_report_html,
    render_report_pdf,
)

router = APIRouter(prefix="/reports", tags=["Scientific Reports"])


class ReportCreateRequest(BaseModel):
    disease_id: int
    project_id: Optional[int] = None
    research_question: Optional[str] = None


@router.get("")
async def list_reports(limit: int = 30, db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(select(ResearchReport).order_by(desc(ResearchReport.generated_at)).limit(min(limit, 100)))
    ).scalars().all()
    return [
        {
            "id": r.id,
            "disease_id": r.disease_id,
            "project_id": r.project_id,
            "title": r.title,
            "research_question": r.research_question,
            "model_versions_used": r.model_versions_used,
            "generated_at": r.generated_at.isoformat(),
        }
        for r in rows
    ]


@router.post("/generate")
async def create_report(
    payload: ReportCreateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
):
    try:
        report = await generate_scientific_report(
            db,
            disease_id=payload.disease_id,
            project_id=payload.project_id,
            research_question=payload.research_question,
            user_id=current_user.id if current_user else None,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    await record_audit_event(
        db,
        action="report_generated",
        resource_type="research_report",
        resource_id=str(report.id),
        user_id=current_user.id if current_user else None,
        details={"disease_id": payload.disease_id},
    )
    await db.commit()
    return {
        "id": report.id,
        "title": report.title,
        "research_question": report.research_question,
        "report_markdown": report.report_markdown,
        "report_json": report.report_json,
        "model_versions_used": report.model_versions_used,
        "generated_at": report.generated_at.isoformat(),
    }


@router.get("/{report_id}")
async def get_report(report_id: int, db: AsyncSession = Depends(get_db)):
    report = (await db.execute(select(ResearchReport).where(ResearchReport.id == report_id))).scalar_one_or_none()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")
    return {
        "id": report.id,
        "title": report.title,
        "research_question": report.research_question,
        "report_markdown": report.report_markdown,
        "report_json": report.report_json,
        "model_versions_used": report.model_versions_used,
        "generated_at": report.generated_at.isoformat(),
    }


@router.get("/{report_id}/export")
async def export_report(
    report_id: int,
    format: str = "markdown",
    db: AsyncSession = Depends(get_db),
):
    report = (await db.execute(select(ResearchReport).where(ResearchReport.id == report_id))).scalar_one_or_none()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")

    if format == "markdown":
        return Response(
            content=report.report_markdown,
            media_type="text/markdown",
            headers={"Content-Disposition": f"attachment; filename=veridrug_report_{report.id}.md"},
        )
    if format == "html":
        return Response(
            content=render_report_html(report),
            media_type="text/html",
            headers={"Content-Disposition": f"attachment; filename=veridrug_report_{report.id}.html"},
        )
    if format == "json":
        return Response(
            content=json.dumps(report.report_json, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f"attachment; filename=veridrug_report_{report.id}.json"},
        )
    if format == "pdf":
        pdf_bytes = render_report_pdf(report)
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f"attachment; filename=veridrug_report_{report.id}.pdf"},
        )
    raise HTTPException(status_code=400, detail="Unsupported export format. Choose markdown, html, json, or pdf.")
