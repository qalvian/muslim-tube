import { Capacitor, registerPlugin } from '@capacitor/core';

interface SecureSessionPlugin {
  saveToken(options: { uid: string; token: string }): Promise<void>;
  getToken(): Promise<{ uid?: string; token?: string }>;
  clearToken(): Promise<void>;
  isBiometricAvailable(): Promise<{ available: boolean }>;
}

const SecureSession = registerPlugin<SecureSessionPlugin>('SecureSession');

let memoryNativeToken: { uid: string; token: string } | null = null;

export async function hydrateNativeAdmin2fa(expectedUid: string): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const res = await SecureSession.getToken();
    if (res?.uid === expectedUid && typeof res.token === 'string' && res.token) {
      memoryNativeToken = { uid: res.uid, token: res.token };
      return res.token;
    }
    memoryNativeToken = null;
    return null;
  } catch {
    memoryNativeToken = null;
    return null;
  }
}

export function getCachedNativeAdmin2fa(uid: string): string | null {
  if (!Capacitor.isNativePlatform()) return null;
  if (memoryNativeToken?.uid === uid) return memoryNativeToken.token;
  return null;
}

export async function saveNativeAdmin2fa(uid: string, token: string): Promise<void> {
  if (!Capacitor.isNativePlatform() || !token) return;
  memoryNativeToken = { uid, token };
  try {
    await SecureSession.saveToken({ uid, token });
  } catch {
    // ignore hardware keystore write errors cleanly
  }
}

export async function clearNativeAdmin2fa(): Promise<void> {
  memoryNativeToken = null;
  if (!Capacitor.isNativePlatform()) return;
  try {
    await SecureSession.clearToken();
  } catch {
    // ignore
  }
}

export async function checkAdminBiometricHardware(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const res = await SecureSession.isBiometricAvailable();
    return res?.available === true;
  } catch {
    return false;
  }
}
