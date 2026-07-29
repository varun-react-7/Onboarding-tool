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

export interface Agent {
  id: string;
  name: string;
  model: string;
  apiKey?: string;
  api_key?: string;
  system_prompt?: string;
  temperature?: number;
  inputTokenCostPerMillion?: number;
  outputTokenCostPerMillion?: number;
  created_at?: string;
}
