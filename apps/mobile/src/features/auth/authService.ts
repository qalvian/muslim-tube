import { Capacitor } from '@capacitor/core';
import {
  GoogleAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { clearIndexedDbPersistence, doc, getDoc } from 'firebase/firestore';
import type { SessionResponse, UserProfile } from '@muslimtube/shared';
import { apiRequest } from '@/lib/api';
import { getFirebaseAuth, getFirebaseDb } from '@/lib/firebase';

export async function signInWithGoogle(): Promise<User> {
  const auth = getFirebaseAuth();

  if (Capacitor.isNativePlatform()) {
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    const result = await FirebaseAuthentication.signInWithGoogle();
    const idToken = result.credential?.idToken;
    if (!idToken) {
      throw new Error('Google sign-in did not return an ID token.');
    }
    const credential = GoogleAuthProvider.credential(idToken);
    const userCred = await signInWithCredential(auth, credential);
    return userCred.user;
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const userCred = await signInWithPopup(auth, provider);
  return userCred.user;
}

export async function reauthenticateGoogleUser(): Promise<void> {
  const auth = getFirebaseAuth();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('No active user session.');
  }

  if (Capacitor.isNativePlatform()) {
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    const result = await FirebaseAuthentication.signInWithGoogle();
    const idToken = result.credential?.idToken;
    if (!idToken) {
      throw new Error('Google re-authentication cancelled.');
    }
    const credential = GoogleAuthProvider.credential(idToken);
    await reauthenticateWithCredential(user, credential);
    return;
  }

  const provider = new GoogleAuthProvider();
  await reauthenticateWithPopup(user, provider);
}

export async function signOutAll(): Promise<void> {
  const auth = getFirebaseAuth();
  if (Capacitor.isNativePlatform()) {
    try {
      const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
      await FirebaseAuthentication.signOut();
    } catch {
      // continue signing out web Firebase SDK
    }
  }
  await signOut(auth);
  await clearIndexedDbPersistence(getFirebaseDb()).catch(() => {});
}

export async function syncServerSession(user: User): Promise<SessionResponse> {
  const res = await apiRequest<SessionResponse>('/api/session', { method: 'POST' });
  if (res.roleUpdated) {
    await user.getIdToken(true);
  }
  return res;
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getDoc(doc(getFirebaseDb(), 'users', uid));
  if (!snap.exists()) return null;
  const data = snap.data() as Omit<UserProfile, 'uid'>;
  return { uid, ...data };
}
