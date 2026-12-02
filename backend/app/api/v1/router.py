from fastapi import APIRouter, Depends
from app.api.v1.admin import router as admin_router
from app.api.v1.admin_center import admin_center_router
from app.api.v1.auth import router as auth_router
from app.api.v1.compounds import router as compounds_router
from app.api.v1.dashboard import router as dashboard_router
from app.api.v1.demo import router as demo_router
from app.api.v1.diseases import router as diseases_router
from app.api.v1.graph import router as graph_router
from app.api.v1.health import router as health_router
from app.api.v1.historical_tb import router as historical_tb_router
from app.api.v1.ml import router as ml_router
from app.api.v1.projects import router as projects_router
from app.api.v1.reports import router as reports_router
from app.api.v1.sources import router as sources_router
from app.api.v1.targets import router as targets_router
from app.core.security import get_current_user

auth_required = [Depends(get_current_user)]

api_router = APIRouter()
# Public health & auth entrypoints
api_router.include_router(health_router)
api_router.include_router(auth_router)

# Authenticated pharmaceutical research endpoints
api_router.include_router(dashboard_router, dependencies=auth_required)
api_router.include_router(projects_router, dependencies=auth_required)
api_router.include_router(diseases_router, dependencies=auth_required)
api_router.include_router(targets_router, dependencies=auth_required)
api_router.include_router(compounds_router, dependencies=auth_required)
api_router.include_router(sources_router, dependencies=auth_required)
api_router.include_router(ml_router, dependencies=auth_required)
api_router.include_router(graph_router, dependencies=auth_required)
api_router.include_router(historical_tb_router, dependencies=auth_required)
api_router.include_router(reports_router, dependencies=auth_required)
api_router.include_router(admin_router, dependencies=auth_required)
api_router.include_router(admin_center_router, dependencies=auth_required)
api_router.include_router(demo_router, dependencies=auth_required)
