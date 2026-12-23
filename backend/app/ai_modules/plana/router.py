from fastapi import APIRouter

from app.ai_modules.plana import projects, tutor, tutor_analysis, tutor_assist

router = APIRouter(prefix="/api/plana", tags=["PLANA"])
router.include_router(projects.router)
router.include_router(tutor.router)
router.include_router(tutor_assist.router)
router.include_router(tutor_analysis.router)
