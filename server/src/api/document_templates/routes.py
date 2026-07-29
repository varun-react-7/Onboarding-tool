from fastapi import APIRouter, Depends, Query
from typing import Optional
from src.api.document_templates.model import DocumentTemplate
from src.api.document_templates.controller import DocumentTemplateController
from src.api.auth.service import AuthService

router = APIRouter()

@router.get("/")
@router.get("")
async def get_templates(
    page: Optional[int] = Query(None),
    limit: Optional[int] = Query(None),
    user: dict = Depends(AuthService.get_current_user)
):
    return await DocumentTemplateController.get_templates(page, limit)

@router.post("/")
async def create_template(template: DocumentTemplate, user: dict = Depends(AuthService.get_current_user)):
    return await DocumentTemplateController.create_template(template)

@router.put("/{template_id}")
async def update_template(template_id: str, template: DocumentTemplate, user: dict = Depends(AuthService.get_current_user)):
    return await DocumentTemplateController.update_template(template_id, template)

@router.delete("/{template_id}")
async def delete_template_route(template_id: str, user: dict = Depends(AuthService.get_current_user)):
    return await DocumentTemplateController.delete_template(template_id)
