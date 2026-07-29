from fastapi import APIRouter, Depends
from src.api.impact_analysis.model import ImpactAnalysisRequest, ImpactDecisionRequest
from src.api.impact_analysis.controller import ImpactAnalysisController
from src.api.auth.service import AuthService

router = APIRouter()


@router.post("/analyze")
async def run_impact_analysis(
    request: ImpactAnalysisRequest,
    user: dict = Depends(AuthService.get_current_user)
):
    """Trigger impact analysis comparing new content against existing project documents."""
    return await ImpactAnalysisController.run_analysis(request)


@router.get("/project/{project_id}")
async def get_project_analyses(
    project_id: str,
    user: dict = Depends(AuthService.get_current_user)
):
    """Get all impact analyses for a project."""
    return await ImpactAnalysisController.get_analyses_for_project(project_id)


@router.get("/project/{project_id}/latest")
async def get_latest_analysis(
    project_id: str,
    user: dict = Depends(AuthService.get_current_user)
):
    """Get the most recent impact analysis for a project."""
    return await ImpactAnalysisController.get_latest_analysis(project_id)


@router.get("/project/{project_id}/document-types")
async def get_project_document_types(
    project_id: str,
    user: dict = Depends(AuthService.get_current_user)
):
    """Get all available document types for a project that can be analyzed."""
    return await ImpactAnalysisController.get_project_document_types(project_id)


@router.put("/{analysis_id}/decide")
async def update_analysis_decision(
    analysis_id: str,
    request: ImpactDecisionRequest,
    user: dict = Depends(AuthService.get_current_user)
):
    """Record user decision (confirmed/rejected) on an impact analysis."""
    return await ImpactAnalysisController.update_decision(analysis_id, request)
