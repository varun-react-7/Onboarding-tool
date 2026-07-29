export interface FeatureFlag {
  id: string;
  key: string;
  label: string;
  is_enabled: boolean;
  description: string | null;
}
