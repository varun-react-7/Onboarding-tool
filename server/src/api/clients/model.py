from pydantic import BaseModel
from typing import Optional


class ClientCreate(BaseModel):
    name:             Optional[str] = None   # Optional — stored as "Unnamed Client" if blank
    email:            str                    # Required
    phone:            str                    # Required
    address:          Optional[str] = None
    company_website:  Optional[str] = None
    industry:         Optional[str] = None
    company_size:     Optional[str] = None   # 'Solo','2-10','11-50','51-200','200+'
    country:          Optional[str] = None


class ClientUpdate(BaseModel):
    name:             Optional[str] = None
    email:            Optional[str] = None
    phone:            Optional[str] = None
    address:          Optional[str] = None
    company_website:  Optional[str] = None
    industry:         Optional[str] = None
    company_size:     Optional[str] = None
    country:          Optional[str] = None


class DocumentCreate(BaseModel):
    client_id:    str
    name:         str
    file_type:    str
    storage_path: Optional[str] = None


class ArtifactGenerateRequest(BaseModel):
    client_id:     str
    artifact_type: str
