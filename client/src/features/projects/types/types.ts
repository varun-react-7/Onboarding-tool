export interface Project {
  id: string;
  name: string;
  description: string;
  status: string;
  client_id: string;
  client_name?: string;
  pricing_model_id?: string | null;
  pricing_model_name?: string;
  client_email?: string;
  client_phone?: string;
  client_address?: string;
  start_date?: string;
  end_date?: string;
  created_at: string;
  updated_at?: string;
}

export interface AppDocument {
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
  project_id?: string;
  agent_id?: string;
  artifact_type: string;
  status: string;
  content?: string;
  trace_id?: string;
  storage_path?: string;
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  accurate_tokens?: number;
  agent_name?: string;
  generated_by?: string;
  model?: string;
  created_at: string;
  updated_at?: string;
  is_regeneration?: boolean;
  client_name?: string;
  project_name?: string;
}

export interface Template {
  id: string;
  name: string;
  description: string;
  prompt: string;
  agent_id?: string;
}

export interface MajorChange {
  section: string;
  current_content_preview: string;
  predicted_change: string;
  impact_level: 'high' | 'medium' | 'low';
}

export interface ImpactResult {
  affected_document: string;
  severity: 'high' | 'medium' | 'low';
  summary: string;
  major_changes: MajorChange[];
  unchanged_sections_count: number;
  total_sections_analyzed: number;
}

export interface ImpactAnalysis {
  id: string;
  project_id: string;
  trigger_type: string;
  impact_results: ImpactResult[];
  status: string;
  user_decision: string | null;
  created_at: string;
}
