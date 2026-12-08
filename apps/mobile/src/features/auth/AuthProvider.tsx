import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { onAuthStateChanged, type User } from 'firebase/auth';
import type { Role, SessionResponse, UserProfile } from '@muslimtube/shared';
import { MOCK_USER_PROFILE } from '@/lib/devPreview';
import { isDevPreviewEnabled } from '@/lib/env';
import { getFirebaseAuth } from '@/lib/firebase';
import { clearCommentsCache } from '@/lib/commentsCache';
import {
  startNativePushNotifications,
  unregisterPushNotificationsForUser,
} from '@/lib/pushNotifications';
import { invalidateStaffBadgesCache } from '@/lib/staffBadges';
import { useDialog } from '@/overlays';
import { AuthContext, type AuthContextValue, type AuthUserSummary } from './authContext';
import {
  fetchUserProfile,
  signInWithGoogle,
  signOutAll,
  syncServerSession,
} from './authService';

function toSummary(user: User): AuthUserSummary {
  return {
    uid: user.uid,
    email: user.email ?? '',
    displayName: user.displayName,
    photoURL: user.photoURL,
  };
}

const LEGACY_SESSION_CACHE_PREFIX = 'mt_session_cache_v2_';
const QUOTA_CACHE_PREFIX = 'mt_ux_quota_v1_';
const PROFILE_CACHE_PREFIX = 'mt_profile_cache_v1_';

type CachedQuotaSnapshot = Pick<
  SessionResponse,
  | 'remainingToday'
  | 'dailyLimit'
  | 'nextAvailableAt'
  | 'remainingTextToday'
  | 'dailyTextLimit'
  | 'nextTextAvailableAt'
  | 'remainingReelsToday'
  | 'dailyReelLimit'
  | 'nextReelAvailableAt'
  | 'streak'
>;

function extractQuotaSnapshot(session: SessionResponse): CachedQuotaSnapshot {
  return {
    remainingToday: session.remainingToday,
    dailyLimit: session.dailyLimit,
    nextAvailableAt: session.nextAvailableAt,
    remainingTextToday: session.remainingTextToday,
    dailyTextLimit: session.dailyTextLimit,
    nextTextAvailableAt: session.nextTextAvailableAt,
    remainingReelsToday: session.remainingReelsToday,
    dailyReelLimit: session.dailyReelLimit,
    nextReelAvailableAt: session.nextReelAvailableAt,
    streak: session.streak,
  };
}

function claimRoleFromToken(claims: Record<string, unknown>): Role {
  if (claims.role === 'superadmin') return 'superadmin';
  if (claims.role === 'admin') return 'admin';
  return 'user';
}

function readCachedJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeCachedJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const devPreview = isDevPreviewEnabled();
  const { alert, toast } = useDialog();
  const lastBgSyncRef = useRef(0);

  const [ready, setReady] = useState(devPreview);
  const [profileLoading, setProfileLoading] = useState(false);
  const inflightHydrateRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);
  const [user, setUser] = useState<AuthUserSummary | null>(() =>
    devPreview
      ? {
          uid: MOCK_USER_PROFILE.uid,
          email: MOCK_USER_PROFILE.email,
          displayName: MOCK_USER_PROFILE.name,
          photoURL: MOCK_USER_PROFILE.photoURL,
        }
      : null,
  );
  const [profile, setProfileState] = useState<UserProfile | null>(() =>
    devPreview ? MOCK_USER_PROFILE : null,
  );
  const [session, setSession] = useState<SessionResponse | null>(() =>
    devPreview
      ? {
          uid: MOCK_USER_PROFILE.uid,
          email: MOCK_USER_PROFILE.email,
          role: 'user',
          roleUpdated: false,
          suspended: false,
          remainingToday: 2,
          dailyLimit: 2,
          nextAvailableAt: null,
          remainingTextToday: 5,
          dailyTextLimit: 5,
          nextTextAvailableAt: null,
          streak: {
            current: 3,
            longest: 5,
            postedToday: true,
            weekDays: [false, true, false, false, true, true, true],
          },
        }
      : null,
  );
  const [signingIn, setSigningIn] = useState(false);

  const hydrateUser = useCallback(async (firebaseUser: User | null) => {
    if (!firebaseUser) {
      inflightHydrateRef.current = null;
      setUser(null);
      setProfileState(null);
      setSession(null);
      setProfileLoading(false);
      setReady(true);
      return;
    }

    if (inflightHydrateRef.current && inflightHydrateRef.current.uid === firebaseUser.uid) {
      return inflightHydrateRef.current.promise;
    }

    const runHydration = async () => {
      const cachedProfile = readCachedJson<UserProfile>(`${PROFILE_CACHE_PREFIX}${firebaseUser.uid}`);
      const cachedQuota = readCachedJson<CachedQuotaSnapshot>(`${QUOTA_CACHE_PREFIX}${firebaseUser.uid}`);
      const hasCompletedCachedProfile = Boolean(cachedProfile?.profileCompleted);

      setUser(toSummary(firebaseUser));
      if (!hasCompletedCachedProfile) {
        setProfileLoading(true);
      }

      // Hydrate non-privileged display state quickly while fetching verified server session.
      // Security-sensitive fields (role, suspended) NEVER come from localStorage.
      try {
        localStorage.removeItem(`${LEGACY_SESSION_CACHE_PREFIX}${firebaseUser.uid}`);
      } catch {
        // ignore
      }

      const tokenResult = await firebaseUser.getIdTokenResult().catch(() => null);
      const verifiedTokenRole = tokenResult ? claimRoleFromToken(tokenResult.claims) : 'user';
      const optimisticSession: SessionResponse | null = cachedQuota
        ? {
            uid: firebaseUser.uid,
            email: firebaseUser.email ?? '',
            role: verifiedTokenRole,
            roleUpdated: false,
            suspended: false,
            ...cachedQuota,
          }
        : null;

      if (cachedProfile) setProfileState(cachedProfile);
      if (optimisticSession) setSession(optimisticSession);
      if (hasCompletedCachedProfile && optimisticSession) setReady(true);

      try {
        const [loadedProfile, syncedSession] = await Promise.all([
          fetchUserProfile(firebaseUser.uid).catch(() => cachedProfile),
          syncServerSession(firebaseUser).catch(() => optimisticSession),
        ]);
        setProfileState(loadedProfile ?? null);
        setSession(syncedSession ?? null);
        if (loadedProfile) writeCachedJson(`${PROFILE_CACHE_PREFIX}${firebaseUser.uid}`, loadedProfile);
        if (syncedSession) {
          writeCachedJson(
            `${QUOTA_CACHE_PREFIX}${firebaseUser.uid}`,
            extractQuotaSnapshot(syncedSession),
          );
          if (syncedSession.roleUpdated) {
            invalidateStaffBadgesCache();
          }
        }
      } finally {
        setProfileLoading(false);
        setReady(true);
        if (inflightHydrateRef.current?.uid === firebaseUser.uid) {
          inflightHydrateRef.current = null;
        }
      }
    };

    const promise = runHydration();
    inflightHydrateRef.current = { uid: firebaseUser.uid, promise };
    return promise;
  }, []);

  useEffect(() => {
    if (devPreview) return;
    const auth = getFirebaseAuth();
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      void hydrateUser(firebaseUser);
    });
    return unsub;
  }, [devPreview, hydrateUser]);

  const signIn = useCallback(async () => {
    if (devPreview) {
      setUser({
        uid: MOCK_USER_PROFILE.uid,
        email: MOCK_USER_PROFILE.email,
        displayName: MOCK_USER_PROFILE.name,
        photoURL: MOCK_USER_PROFILE.photoURL,
      });
      setProfileState(MOCK_USER_PROFILE);
      return;
    }

    setSigningIn(true);
    try {
      const signedInUser = await signInWithGoogle();
      await hydrateUser(signedInUser);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const lower = msg.toLowerCase();
      if (lower.includes('cancel') || lower.includes('popup-closed-by-user')) {
        toast({ message: 'Sign-in cancelled', tone: 'info' });
      } else if (!navigator.onLine || lower.includes('network')) {
        await alert({
          title: 'No connection',
          message: 'Check your internet connection and try signing in again.',
        });
      } else {
        await alert({
          title: 'Could not sign in',
          message: msg || 'Please try again in a moment.',
        });
      }
    } finally {
      setSigningIn(false);
    }
  }, [devPreview, hydrateUser, alert, toast]);

  const handleSignOut = useCallback(async () => {
    if (devPreview) {
      setUser(null);
      setProfileState(null);
      setSession(null);
      return;
    }
    const uid = getFirebaseAuth().currentUser?.uid;
    await unregisterPushNotificationsForUser();
    invalidateStaffBadgesCache();
    clearCommentsCache();
    await signOutAll();
    try {
      sessionStorage.clear();
    } catch {
      // ignore storage errors
    }
    if (uid) {
      try {
        localStorage.removeItem(`${PROFILE_CACHE_PREFIX}${uid}`);
        localStorage.removeItem(`${QUOTA_CACHE_PREFIX}${uid}`);
        localStorage.removeItem(`${LEGACY_SESSION_CACHE_PREFIX}${uid}`);
      } catch {
        // ignore
      }
    }
    setUser(null);
    setProfileState(null);
    setSession(null);
  }, [devPreview]);

  const refreshSession = useCallback(async () => {
    if (devPreview) return;
    const current = getFirebaseAuth().currentUser;
    if (!current) return;
    const synced = await syncServerSession(current);
    setSession((prev) => {
      if (
        prev &&
        prev.role === 'user' &&
        (synced.role === 'admin' || synced.role === 'superadmin')
      ) {
        toast({ message: 'Your admin access has been approved!', tone: 'success' });
      }
      return synced;
    });
    invalidateStaffBadgesCache();
    writeCachedJson(`${QUOTA_CACHE_PREFIX}${current.uid}`, extractQuotaSnapshot(synced));
  }, [devPreview, toast]);

  // Register FCM push token once authenticated & active on native Android
  useEffect(() => {
    if (devPreview || !user?.uid) return;
    return startNativePushNotifications(user.uid);
  }, [devPreview, user?.uid]);

  // Periodically check role upgrade on foreground resume when user has pending/regular status
  useEffect(() => {
    if (devPreview || !user || session?.role !== 'user') return;

    const maybeSyncOnResume = () => {
      const now = Date.now();
      if (now - lastBgSyncRef.current < 25_000) return;
      lastBgSyncRef.current = now;
      void refreshSession().catch(() => {});
    };

    if (!Capacitor.isNativePlatform()) {
      const onVis = () => {
        if (document.visibilityState === 'visible') maybeSyncOnResume();
      };
      document.addEventListener('visibilitychange', onVis);
      return () => document.removeEventListener('visibilitychange', onVis);
    }

    const listener = CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) maybeSyncOnResume();
    });
    return () => {
      void listener.then((h) => h.remove());
    };
  }, [devPreview, refreshSession, session?.role, user]);

  const consumeLocalUploadQuota = useCallback(() => {
    setSession((prev) =>
      prev
        ? {
            ...prev,
            remainingToday: Math.max(0, prev.remainingToday - 1),
          }
        : prev,
    );
  }, []);

  const consumeLocalTextQuota = useCallback(() => {
    setSession((prev) =>
      prev
        ? {
            ...prev,
            remainingTextToday: Math.max(0, (prev.remainingTextToday ?? 5) - 1),
          }
        : prev,
    );
  }, []);

  const consumeLocalReelQuota = useCallback((count = 1) => {
    setSession((prev) =>
      prev
        ? {
            ...prev,
            remainingReelsToday: Math.max(0, (prev.remainingReelsToday ?? 100) - count),
          }
        : prev,
    );
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      profileLoading,
      user,
      profile,
      session,
      signingIn,
      signIn,
      signOut: handleSignOut,
      refreshSession,
      setProfile: setProfileState,
      consumeLocalUploadQuota,
      consumeLocalTextQuota,
      consumeLocalReelQuota,
    }),
    [
      ready,
      profileLoading,
      user,
      profile,
      session,
      signingIn,
      signIn,
      handleSignOut,
      refreshSession,
      consumeLocalUploadQuota,
      consumeLocalTextQuota,
      consumeLocalReelQuota,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
