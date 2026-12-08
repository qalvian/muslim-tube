import { createContext, useContext } from 'react';
import type { SessionResponse, UserProfile } from '@muslimtube/shared';

export interface AuthUserSummary {
  uid: string;
  email: string;
  displayName: string | null;
  photoURL: string | null;
}

export interface AuthContextValue {
  ready: boolean;
  profileLoading: boolean;
  user: AuthUserSummary | null;
  profile: UserProfile | null;
  session: SessionResponse | null;
  signingIn: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
  setProfile: (profile: UserProfile) => void;
  consumeLocalUploadQuota: () => void;
  consumeLocalTextQuota: () => void;
  consumeLocalReelQuota: (count?: number) => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
