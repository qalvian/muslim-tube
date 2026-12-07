import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  clearIndexedDbPersistence,
} from 'firebase/firestore';
import {
  SUPERADMIN_PERMISSIONS,
  resolveAdminPermissions,
  type SessionResponse,
} from '@muslimtube/shared';
import { invalidateAdminCache } from '@/lib/adminCache';
import { AdminApiError, adminApi, clearAdmin2faToken, setAdmin2faToken } from '@/lib/api';
import { MOCK_ADMIN_SESSION } from '@/lib/devPreview';
import { isDevPreviewEnabled } from '@/lib/env';
import { getFirebaseAuth, getFirebaseDb } from '@/lib/firebase';
import { hydrateNativeAdmin2fa } from '@/lib/secureSession';
import { useDialog } from '@/overlays';
import { StepUp2faDialog } from './StepUp2faDialog';
import { AdminAuthContext, type AdminAuthContextValue, type AdminUser } from './adminAuthContext';

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const devPreview = isDevPreviewEnabled();
  const { alert, toast } = useDialog();

  const [ready, setReady] = useState(devPreview);
  const [user, setUser] = useState<AdminUser | null>(() => {
    if (!devPreview) return null;
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const previewView = params?.get('view');
    const previewTotpEnabled = previewView === 'enroll2fa' ? false : true;
    const previewTotpVerified = previewView === 'enroll2fa' || previewView === 'challenge2fa' ? false : true;
    return {
      uid: MOCK_ADMIN_SESSION.uid,
      email: MOCK_ADMIN_SESSION.email,
      name: 'Haadi (Superadmin)',
      photoURL: null,
      role: 'superadmin',
      permissions: SUPERADMIN_PERMISSIONS,
      totpEnabled: previewTotpEnabled,
      totpVerified: previewTotpVerified,
    };
  });
  const [accessDenied, setAccessDenied] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [stepUpState, setStepUpState] = useState<{ open: boolean; actionLabel?: string }>({
    open: false,
  });
  const stepUpResolverRef = useRef<{
    resolve: (code: string) => void;
    reject: (err: Error) => void;
  } | null>(null);

  const handleSignOut = useCallback(
    async (reason?: string, markDenied = false) => {
      if (!devPreview) {
        await adminApi('/api/admin/2fa/logout', { method: 'POST', requireAuth: false }).catch(
          () => {},
        );
      }
      await clearAdmin2faToken();
      invalidateAdminCache();
      try {
        window.sessionStorage.clear();
      } catch {
        // ignore storage restrictions
      }
      if (!devPreview) {
        await signOut(getFirebaseAuth()).catch(() => {});
        await clearIndexedDbPersistence(getFirebaseDb()).catch(() => {});
      }
      if (markDenied) setAccessDenied(true);
      setSessionError(null);
      setUser(null);
      if (reason) toast({ message: reason, tone: 'info' });
    },
    [devPreview, toast],
  );

  const hydrate = useCallback(async (firebaseUser: User | null) => {
    if (!firebaseUser) {
      setSessionError(null);
      setUser(null);
      setReady(true);
      return;
    }

    try {
      setSessionError(null);
      await hydrateNativeAdmin2fa(firebaseUser.uid);
      const session = await adminApi<SessionResponse>('/api/session', { method: 'POST' });
      if (session.roleUpdated) {
        await firebaseUser.getIdToken(true);
      }

      if (session.suspended || (session.role !== 'admin' && session.role !== 'superadmin')) {
        await clearAdmin2faToken();
        invalidateAdminCache();
        setAccessDenied(true);
        await signOut(getFirebaseAuth()).catch(() => {});
        setUser(null);
      } else {
        setAccessDenied(false);
        const totpEnabled = session.totpEnabled === true;
        setUser({
          uid: firebaseUser.uid,
          email: firebaseUser.email ?? session.email,
          name: firebaseUser.displayName ?? session.email,
          photoURL: firebaseUser.photoURL,
          role: session.role,
          permissions: session.permissions ?? resolveAdminPermissions(session.role),
          totpEnabled,
          // Mandatory policy: staff are verified only when 2FA is active AND current token verified
          totpVerified: totpEnabled && session.totpVerified === true,
        });
      }
    } catch (err) {
      const isAuthDenied =
        err instanceof AdminApiError &&
        (err.status === 401 ||
          (err.status === 403 && (err.code === 'FORBIDDEN' || err.code === 'ACCOUNT_SUSPENDED')));
      if (isAuthDenied) {
        await clearAdmin2faToken();
        invalidateAdminCache();
        setAccessDenied(true);
        await signOut(getFirebaseAuth()).catch(() => {});
        setUser(null);
      } else {
        setSessionError(
          err instanceof Error
            ? err.message
            : 'Unable to reach the MuslimTube server. Check your connection and try again.',
        );
      }
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    if (devPreview) return;
    const onTotpRequired = () => {
      setUser((prev) =>
        prev ? { ...prev, totpEnabled: true, totpVerified: false } : prev,
      );
    };
    const onSessionInvalidated = () => {
      void handleSignOut('Your admin access was revoked or ended.', true);
    };
    window.addEventListener('muslimtube:totp-required', onTotpRequired);
    window.addEventListener('muslimtube:session-invalidated', onSessionInvalidated);
    return () => {
      window.removeEventListener('muslimtube:totp-required', onTotpRequired);
      window.removeEventListener('muslimtube:session-invalidated', onSessionInvalidated);
    };
  }, [devPreview, handleSignOut]);

  useEffect(() => {
    if (devPreview) return;
    return onAuthStateChanged(getFirebaseAuth(), (u) => {
      void hydrate(u);
    });
  }, [devPreview, hydrate]);

  const signIn = useCallback(async () => {
    if (devPreview) {
      setAccessDenied(false);
      setUser({
        uid: MOCK_ADMIN_SESSION.uid,
        email: MOCK_ADMIN_SESSION.email,
        name: 'Haadi (Superadmin)',
        photoURL: null,
        role: 'superadmin',
        permissions: SUPERADMIN_PERMISSIONS,
        totpEnabled: false,
        totpVerified: false,
      });
      return;
    }

    setSigningIn(true);
    setAccessDenied(false);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(getFirebaseAuth(), provider);
      await hydrate(cred.user);
    } catch (err) {
      await alert({
        title: 'Sign-in failed',
        message: err instanceof Error ? err.message : 'Could not sign in with Google.',
      });
    } finally {
      setSigningIn(false);
    }
  }, [alert, devPreview, hydrate]);

  const runWithStepUp = useCallback(
    async <T,>(actionLabel: string, fn: (stepupCode: string) => Promise<T>): Promise<T> => {
      if (devPreview) {
        return fn('000000');
      }
      const code = await new Promise<string>((resolve, reject) => {
        stepUpResolverRef.current = { resolve, reject };
        setStepUpState({ open: true, actionLabel });
      });
      return fn(code);
    },
    [devPreview],
  );

  const verifyTotp = useCallback(
    async (input: string | { code?: string; recoveryCode?: string }) => {
      if (!user) return;
      const body = typeof input === 'string' ? { code: input } : input;
      if (devPreview) {
        setUser((prev) => (prev ? { ...prev, totpEnabled: true, totpVerified: true } : prev));
        return;
      }
      const res = await adminApi<{ verified: boolean; token?: string }>('/api/admin/2fa/verify', {
        method: 'POST',
        body,
      });
      await setAdmin2faToken(user.uid, res.token);
      setUser((prev) => (prev ? { ...prev, totpEnabled: true, totpVerified: true } : prev));
    },
    [devPreview, user],
  );

  const completeTotpEnrollment = useCallback(
    (token?: string) => {
      if (!user) return;
      if (!devPreview && token) {
        void setAdmin2faToken(user.uid, token);
      }
      setUser((prev) => (prev ? { ...prev, totpEnabled: true, totpVerified: true } : prev));
    },
    [devPreview, user],
  );

  const refreshSession = useCallback(async () => {
    if (devPreview) return;
    const current = getFirebaseAuth().currentUser;
    if (current) {
      await hydrate(current);
    }
  }, [devPreview, hydrate]);

  const value = useMemo<AdminAuthContextValue>(
    () => ({
      ready,
      user,
      accessDenied,
      sessionError,
      signingIn,
      signIn,
      signOut: () => handleSignOut(),
      runWithStepUp,
      verifyTotp,
      completeTotpEnrollment,
      refreshSession,
    }),
    [
      ready,
      user,
      accessDenied,
      sessionError,
      signingIn,
      signIn,
      handleSignOut,
      runWithStepUp,
      verifyTotp,
      completeTotpEnrollment,
      refreshSession,
    ],
  );

  return (
    <AdminAuthContext.Provider value={value}>
      {children}
      <StepUp2faDialog
        open={stepUpState.open}
        actionLabel={stepUpState.actionLabel}
        onCancel={() => {
          setStepUpState({ open: false });
          stepUpResolverRef.current?.reject(new Error('Security confirmation cancelled.'));
          stepUpResolverRef.current = null;
        }}
        onConfirm={(code) => {
          setStepUpState({ open: false });
          stepUpResolverRef.current?.resolve(code);
          stepUpResolverRef.current = null;
        }}
      />
    </AdminAuthContext.Provider>
  );
}
