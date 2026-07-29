export interface DashboardStats {
  total_tokens: number;
  total_interactions: number;
  by_agent: Array<{ agent_name: string; model: string; total_tokens: number }>;
  by_purpose: Array<{ purpose: string; total_tokens: number }>;
  by_client: Array<{ client_name: string; total_tokens: number }>;
  by_project: Array<{ project_name: string; total_tokens: number }>;
  by_doc_type: Array<{ artifact_type: string; doc_count: number; total_tokens: number }>;
}

export interface DetailedArtifactTrace {
  id: string;
  artifact_type: string;
  is_regeneration: boolean;
  client_name?: string;
  ai_breakdown: Array<{
    purpose?: string;
    tokens?: number;
    latency_ms?: number;
    agent_name?: string;
  }>;
}
