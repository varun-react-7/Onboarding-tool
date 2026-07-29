// --- CORE ENTITIES ---

export interface User {
  id: string;
  email: string;
  created_at?: string;
}

export interface Session {
  access_token: string;
  token_type: string;
  user: User;
}

export interface Client {
  id: string;
  name: string;
  email: string;
  phone: string;
  address?: string;
  company_website?: string;
  industry?: string;
  company_size?: string; // 'Solo' | '2-10' | '11-50' | '51-200' | '200+'
  country?: string;
  created_at: string;
  updated_at?: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  status: string;
  client_id: string;
  client_name?: string;
  client_email?: string;
  client_phone?: string;
  client_address?: string;
  pricing_model_id?: string | null;
  pricing_model_name?: string;
  start_date?: string; // 'YYYY-MM-DD'
  end_date?: string;   // 'YYYY-MM-DD'
  created_at: string;
  updated_at?: string;
}

// --- AI & CONTENT ENTITIES ---

export interface Agent {
  id: string;
  name: string;
  model: string;
  created_at?: string;
}

export interface Document {
  id: string;
  client_id: string;
  project_id: string;
  name: string;
  file_type: string;
  storage_path?: string;
  category?: string;
  created_at: string;
}

export interface Artifact {
  id: string;
  client_id: string;
  project_id: string;
  agent_id?: string;
  artifact_type: string;
  status: string;
  content?: string;
  trace_id?: string;
  storage_path?: string;
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  agent_name?: string;
  created_at: string;
  updated_at?: string;
}

// --- CONTRACT ENTITIES ---

export interface Contract {
  id: string;
  project_id: string;
  client_id: string;
  pricing_model_id?: string;
  created_by?: string;
  contract_reference: string;
  status: 'draft' | 'sent' | 'under_review' | 'signed' | 'cancelled';
  contract_config?: Record<string, any>;
  pricing_snapshot?: Record<string, any>;
  client_snapshot?: Record<string, any>;
  company_snapshot?: Record<string, any>;
  ai_model_used?: string;
  prompt_tokens?: number;
  completion_tokens?: number;
  file_path?: string;
  sent_at?: string;
  signed_at?: string;
  cancelled_at?: string;
  created_at: string;
  updated_at?: string;
}

export interface ContractClause {
  id: string;
  category: string;
  title: string;
  body: string;
  is_required: boolean;
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at?: string;
}

export interface PricingModel {
  id: string;
  name: string;
  model_type: 'fixed' | 'milestone' | 'retainer' | 'hourly' | 'hybrid';
  currency: string;
  total_amount?: number;
  payment_schedule?: Array<{ milestone: string; amount: number; due: string }>;
  hourly_rate?: number;
  monthly_retainer?: number;
  overage_rate?: number;
  tax_label: string;
  tax_rate: number;
  late_payment_penalty_percent: number;
  is_default: boolean;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
}

export interface CompanyConfig {
  contract_company_name?: string;
  contract_company_email?: string;
  contract_company_phone?: string;
  contract_company_address?: string;
  contract_company_website?: string;
  contract_ceo_name?: string;
  active_contract_agent_id?: string;
}

// --- SYSTEM ---

export interface FeatureFlag {
  id: string;
  key: string;
  label: string;
  is_enabled: boolean;
  description?: string;
}

export interface SystemPrompt {
  id: string;
  purpose: string;
  label: string;
  prompt: string;
  description?: string;
  updated_at: string;
}
