export interface Permission {
  id: string;
  name: string;
  slug: string;
  children?: Permission[];
}

export interface Role {
  id: string;
  name: string;
  description?: string;
  permission_count?: number;
}

export interface UserRole {
  user_id: string;
  email: string;
  role_id: string | null;
  role_name?: string;
}
