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
