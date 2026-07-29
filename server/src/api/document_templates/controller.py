from fastapi import HTTPException
from src.api.document_templates.service import DocumentTemplateService
from src.api.document_templates.model import DocumentTemplate

class DocumentTemplateController:
    @staticmethod
    async def get_templates(page: int = None, limit: int = None):
        try:
            return await DocumentTemplateService.get_templates(page, limit)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def create_template(template: DocumentTemplate):
        try:
            return await DocumentTemplateService.create_template(template.dict())
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def update_template(template_id: str, template: DocumentTemplate):
        try:
            return await DocumentTemplateService.update_template(template_id, template.dict())
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    @staticmethod
    async def delete_template(template_id: str):
        try:
            return await DocumentTemplateService.delete_template(template_id)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))
