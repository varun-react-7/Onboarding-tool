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
