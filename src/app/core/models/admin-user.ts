export type AdminRole =
    | 'super_admin'
    | 'admin'
    | 'editor';

export interface AdminUser {
    id: string;
    email: string;
    role: AdminRole;
    name: string | null;
    created_at: string;
    updated_at: string;
}