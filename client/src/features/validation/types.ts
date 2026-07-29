// Validation types used across the validation feature

export interface ValidationIssue {
  severity: 'high' | 'medium' | 'low';
  section_path: string;
  title: string;
  description: string;
  suggestion: string;
}

export interface ValidationArtifactReport {
  rating: number;
  is_consistent: boolean;
  issues: ValidationIssue[];
  strengths: string[];
  gaps: string[];
}

export interface CrossDocumentConflict {
  severity: 'high' | 'medium' | 'low';
  documents: string[];
  description: string;
  affected_paths: string[];
}

export interface ValidationReport {
  overall_rating: number;
  overall_summary: string;
  artifacts: Record<string, ValidationArtifactReport>;
  cross_document_conflicts: CrossDocumentConflict[];
}

export interface ValidationResult {
  id: string;
  project_id: string;
  artifact_id: string;
  artifact_type: string;
  config_id: string;
  agent_id?: string;
  agent_name?: string;
  is_consistent: boolean;
  critique: string;
  score: number | null;
  report: ValidationReport | null;
  created_at: string;
}

export interface ValidationRun {
  run_at: string;
  overall_rating: number;
  artifacts: ValidationResult[];
}

export interface ValidationProjectResults {
  project_id: string;
  runs: ValidationRun[];
}

export interface ValidationConfig {
  id: string;
  name: string;
  prompt: string;
  is_active: boolean;
  updated_at?: string;
}
