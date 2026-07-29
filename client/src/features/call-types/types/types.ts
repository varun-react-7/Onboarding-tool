export type ParameterType = 'evaluation' | 'coaching' | 'checklist' | 'insight';

export interface CallTypeParameter {
  id: string;
  call_type_id: string;
  parameter_key: string;
  label: string;
  description: string | null;
  prompt_fragment: string;
  parameter_type: ParameterType;
  is_required: boolean;
  display_order: number;
}

export interface CallType {
  id: string;
  name: string;
  description: string | null;
  color: string;
  icon: string;
  is_active: boolean;
  display_order: number;
  parameter_count: number;
}

export interface AnalysisResult {
  what_you_did?: string;
  mistakes?: string[];
  pros?: string[];
  cons?: string[];
  avoid_next_time?: string[];
  parameter_scores?: Record<string, string>;
  overall_rating?: string;
  next_steps?: string[];
}

export interface TranscriptAnalysis {
  id: string;
  document_id: string;
  project_id: string;
  call_type_id: string | null;
  call_type_name?: string;
  call_type_color?: string;
  analysis_result: any;
  model_used?: string;
  created_at: string;
}
