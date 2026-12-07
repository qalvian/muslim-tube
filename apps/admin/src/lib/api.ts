import { Capacitor } from '@capacitor/core';
import type { ApiErrorBody } from '@muslimtube/shared';
import { invalidateAdminCache } from './adminCache';
import { mockAdminApi } from './devPreview';
import { isDevPreviewEnabled, validateAdminEnv } from './env';
import { getFirebaseAuth } from './firebase';
import {
  clearNativeAdmin2fa,
  getCachedNativeAdmin2fa,
  saveNativeAdmin2fa,
} from './secureSession';

export class AdminApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function setAdmin2faToken(uid: string, token?: string): Promise<void> {
  if (!token) return;
  await saveNativeAdmin2fa(uid, token);
}

export async function clearAdmin2faToken(): Promise<void> {
  await clearNativeAdmin2fa();
}

export async function adminApi<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    stepupCode?: string;
    requireAuth?: boolean;
  } = {},
): Promise<T> {
  if (isDevPreviewEnabled()) {
    return mockAdminApi<T>(path, options.method ?? 'GET', options.body);
  }

  const { env } = validateAdminEnv();
  const isNative = Capacitor.isNativePlatform();
  const headers: Record<string, string> = {
    'X-Admin-Client': isNative ? 'native-android' : 'web-admin',
  };

  let currentUid: string | null = null;
  if (options.requireAuth !== false) {
    const user = getFirebaseAuth().currentUser;
    if (!user) {
      throw new AdminApiError(401, 'UNAUTHORIZED', 'Please sign in to continue.');
    }
    currentUid = user.uid;
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;

    const nativeTwoFaToken = getCachedNativeAdmin2fa(user.uid);
    if (nativeTwoFaToken) {
      headers['X-Admin-2FA'] = nativeTwoFaToken;
    }
  }

  if (options.stepupCode) {
    headers['X-Admin-2FA-Stepup'] = options.stepupCode;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let res: Response;
  try {
    res = await fetch(`${env.apiBaseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      credentials: 'include',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new AdminApiError(0, 'NETWORK_ERROR', 'Network error. Please check your connection.');
  }

  const refreshedToken = res.headers.get('X-Admin-2FA-Refresh');
  if (refreshedToken && currentUid) {
    await saveNativeAdmin2fa(currentUid, refreshedToken);
  }

  if (!res.ok) {
    let parsed: ApiErrorBody | null;
    try {
      parsed = (await res.json()) as ApiErrorBody;
    } catch {
      parsed = null;
    }
    const errCode = parsed?.error?.code ?? 'REQUEST_FAILED';
    if (
      res.status === 401 ||
      (res.status === 403 && (errCode === 'FORBIDDEN' || errCode === 'ACCOUNT_SUSPENDED'))
    ) {
      invalidateAdminCache();
      await clearAdmin2faToken();
      window.dispatchEvent(new CustomEvent('muslimtube:session-invalidated', { detail: { code: errCode } }));
    } else if (
      res.status === 403 &&
      (errCode === 'TOTP_REQUIRED' || errCode === 'TOTP_ENROLLMENT_REQUIRED')
    ) {
      await clearAdmin2faToken();
      window.dispatchEvent(new CustomEvent('muslimtube:totp-required', { detail: { code: errCode } }));
    }
    throw new AdminApiError(
      res.status,
      errCode,
      parsed?.error?.message ?? 'Request failed.',
    );
  }

  return (await res.json()) as T;
}
