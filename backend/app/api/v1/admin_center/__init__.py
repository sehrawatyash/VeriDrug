from fastapi import APIRouter, Depends

from app.api.v1.admin_center.data_pipeline import router as data_pipeline_router
from app.api.v1.admin_center.governance import router as governance_router
from app.api.v1.admin_center.ml_ops import router as ml_ops_router
from app.api.v1.admin_center.overview import router as overview_router
from app.core.security import require_admin

admin_center_router = APIRouter(
    prefix="/admin-center",
    tags=["Admin Control Center"],
    dependencies=[Depends(require_admin)],
)
admin_center_router.include_router(overview_router)
admin_center_router.include_router(ml_ops_router)
admin_center_router.include_router(data_pipeline_router)
admin_center_router.include_router(governance_router)
