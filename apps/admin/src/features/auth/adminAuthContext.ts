import { createContext, useContext } from 'react';
import type { AdminPermissions, Role } from '@muslimtube/shared';

export interface AdminUser {
  uid: string;
  email: string;
  name: string;
  photoURL: string | null;
  role: Role;
  permissions: AdminPermissions;
  totpEnabled: boolean;
  totpVerified: boolean;
}

export interface AdminAuthContextValue {
  ready: boolean;
  user: AdminUser | null;
  accessDenied: boolean;
  sessionError: string | null;
  signingIn: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  runWithStepUp: <T>(actionLabel: string, fn: (stepupCode: string) => Promise<T>) => Promise<T>;
  verifyTotp: (input: string | { code?: string; recoveryCode?: string }) => Promise<void>;
  completeTotpEnrollment: (token?: string) => void;
  refreshSession: () => Promise<void>;
}

export const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  return ctx;
}
