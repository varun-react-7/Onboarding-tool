from pydantic import BaseModel
from typing import Optional, List, Dict, Any
from datetime import date


# ── Pricing Models ────────────────────────────────────────────────────────────

class PricingModelCreate(BaseModel):
    name:                         str
    model_type:                   str   # 'fixed','milestone','retainer','hourly','hybrid'
    currency:                     Optional[str]   = "INR"
    total_amount:                 Optional[float] = None
    payment_schedule:             Optional[List[Dict[str, Any]]] = []
    hourly_rate:                  Optional[float] = None
    monthly_retainer:             Optional[float] = None
    overage_rate:                 Optional[float] = None
    tax_label:                    Optional[str]   = "GST"
    tax_rate:                     Optional[float] = 18.0
    late_payment_penalty_percent: Optional[float] = 2.0
    is_default:                   Optional[bool]  = False


class PricingModelUpdate(BaseModel):
    name:                         Optional[str]   = None
    model_type:                   Optional[str]   = None
    currency:                     Optional[str]   = None
    total_amount:                 Optional[float] = None
    payment_schedule:             Optional[List[Dict[str, Any]]] = None
    hourly_rate:                  Optional[float] = None
    monthly_retainer:             Optional[float] = None
    overage_rate:                 Optional[float] = None
    tax_label:                    Optional[str]   = None
    tax_rate:                     Optional[float] = None
    late_payment_penalty_percent: Optional[float] = None
    is_default:                   Optional[bool]  = None
    is_active:                    Optional[bool]  = None


# ── Contract Clauses ──────────────────────────────────────────────────────────

class ClauseCreate(BaseModel):
    category:      str    # 'ip_rights','confidentiality','warranty','payment','termination','liability','governing_law','other'
    title:         str
    body:          str
    is_required:   Optional[bool] = False
    display_order: Optional[int]  = 0


class ClauseUpdate(BaseModel):
    category:      Optional[str]  = None
    title:         Optional[str]  = None
    body:          Optional[str]  = None
    is_required:   Optional[bool] = None
    is_active:     Optional[bool] = None
    display_order: Optional[int]  = None


# ── Company Config ────────────────────────────────────────────────────────────

class CompanyConfigUpdate(BaseModel):
    contract_company_name:    Optional[str] = None
    contract_company_email:   Optional[str] = None
    contract_company_phone:   Optional[str] = None
    contract_company_address: Optional[str] = None
    contract_company_website: Optional[str] = None
    contract_ceo_name:        Optional[str] = None
    active_contract_agent_id: Optional[str] = None


# ── Contract Generation ───────────────────────────────────────────────────────

class ContractWizardConfig(BaseModel):
    effective_date:             str              # 'YYYY-MM-DD'
    pricing_model_id:           Optional[str]   = None
    signatory_agency_name:      Optional[str]   = None
    signatory_agency_title:     Optional[str]   = "CEO"
    signatory_client_name:      Optional[str]   = None
    signatory_client_title:     Optional[str]   = None
    included_clause_ids:        Optional[List[str]] = []
    custom_variables:           Optional[Dict[str, Any]] = {}
    additional_terms:           Optional[str]   = ""
    generate_signature:         Optional[bool]  = True



class ContractGenerateRequest(BaseModel):
    project_id:      str
    client_id:       str
    contract_config: ContractWizardConfig


# ── Contract Status Update ────────────────────────────────────────────────────

class ContractStatusUpdate(BaseModel):
    status: str   # 'draft','sent','under_review','signed','cancelled'
