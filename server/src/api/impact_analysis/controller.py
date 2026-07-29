from fastapi import HTTPException
from src.api.impact_analysis.service import ImpactAnalysisService
from src.api.impact_analysis.model import ImpactAnalysisRequest, ImpactDecisionRequest


class ImpactAnalysisController:

    @staticmethod
    async def run_analysis(request: ImpactAnalysisRequest):
        try:
            return await ImpactAnalysisService.run_analysis(
                project_id=request.project_id,
                client_id=request.client_id,
                trigger_type=request.trigger_type,
                document_id=request.document_id,
                content_override=request.content,
                selected_document_types=request.selected_document_types
            )
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_project_document_types(project_id: str):
        try:
            return await ImpactAnalysisService.get_project_document_types(project_id)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_analyses_for_project(project_id: str):
        try:
            return await ImpactAnalysisService.get_analyses_for_project(project_id)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def get_latest_analysis(project_id: str):
        try:
            return await ImpactAnalysisService.get_latest_analysis(project_id)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def update_decision(analysis_id: str, request: ImpactDecisionRequest):
        try:
            return await ImpactAnalysisService.update_decision(analysis_id, request.decision)
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))
