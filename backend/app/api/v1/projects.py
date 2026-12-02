from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user_optional
from app.models.project import ResearchProject
from app.models.user import User
from app.schemas.project import ProjectCreate, ProjectOut, ProjectUpdate
from app.services.audit_service import record_audit_event

router = APIRouter(prefix="/projects", tags=["Research Projects"])

WORKFLOW_STAGES = [
    "disease_intelligence",
    "pathophysiology",
    "biochemistry_pathways",
    "target_discovery",
    "target_validation",
    "pharmacology",
    "medicinal_chemistry",
    "virtual_screening",
    "drug_target_prediction",
    "molecular_optimisation",
    "admet_toxicity",
    "candidate_ranking",
    "research_report",
]


@router.get("", response_model=list[ProjectOut])
async def list_projects(
    limit: int = 50,
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(ResearchProject).order_by(desc(ResearchProject.updated_at)).limit(min(limit, 100))
    )
    return [ProjectOut.model_validate(p) for p in res.scalars().all()]


@router.post("", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
async def create_project(
    payload: ProjectCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
):
    initial_workflow = {stage: "pending" for stage in WORKFLOW_STAGES}
    initial_workflow["disease_intelligence"] = "in_progress"
    project = ResearchProject(
        owner_id=current_user.id if current_user else None,
        disease_id=payload.disease_id,
        title=payload.title.strip(),
        research_question=payload.research_question.strip(),
        description=payload.description,
        status="active",
        current_stage="disease_intelligence",
        workflow_state=initial_workflow,
    )
    db.add(project)
    await db.flush()
    await record_audit_event(
        db,
        action="project_created",
        resource_type="research_project",
        resource_id=str(project.id),
        user_id=current_user.id if current_user else None,
        status_code=201,
        details={"title": project.title},
    )
    await db.commit()
    await db.refresh(project)
    return ProjectOut.model_validate(project)


@router.get("/{project_id}", response_model=ProjectOut)
async def get_project(project_id: int, db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(ResearchProject).where(ResearchProject.id == project_id))
    project = res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Research project not found.")
    return ProjectOut.model_validate(project)


@router.patch("/{project_id}", response_model=ProjectOut)
async def update_project(
    project_id: int,
    payload: ProjectUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
):
    res = await db.execute(select(ResearchProject).where(ResearchProject.id == project_id))
    project = res.scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Research project not found.")

    if payload.title is not None:
        project.title = payload.title.strip()
    if payload.research_question is not None:
        project.research_question = payload.research_question.strip()
    if payload.description is not None:
        project.description = payload.description
    if payload.disease_id is not None:
        project.disease_id = payload.disease_id
    if payload.status is not None:
        project.status = payload.status
    if payload.current_stage is not None:
        project.current_stage = payload.current_stage
    if payload.workflow_state is not None:
        merged = dict(project.workflow_state or {})
        merged.update(payload.workflow_state)
        project.workflow_state = merged

    await record_audit_event(
        db,
        action="project_updated",
        resource_type="research_project",
        resource_id=str(project.id),
        user_id=current_user.id if current_user else None,
        details={"current_stage": project.current_stage, "status": project.status},
    )
    await db.commit()
    await db.refresh(project)
    return ProjectOut.model_validate(project)
