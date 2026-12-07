import type { VercelRequest } from '@vercel/node';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { RECENT_AUTH_WINDOW_SEC, type Role, type StaffRole } from '@muslimtube/shared';
import { getAdminAuth, getAdminDb, getExpectedProjectId } from './firebase.js';
import { ApiError } from './http.js';

export interface AuthContext {
  uid: string;
  email: string;
  emailVerified: boolean;
  provider: string;
  role: Role;
  authTime: number;
  token: DecodedIdToken;
}

export function extractRoleFromToken(token: DecodedIdToken): Role {
  const claim = token.role;
  if (claim === 'superadmin') return 'superadmin';
  if (claim === 'admin') return 'admin';
  return 'user';
}

export async function requireAuth(req: VercelRequest): Promise<AuthContext> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Sign in is required.');
  }

  const idToken = header.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 8192) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Sign in is required.');
  }

  const adminAuth = getAdminAuth();
  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth.verifyIdToken(idToken, true);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const code = (err as { code?: string })?.code ?? '';
    if (code === 'auth/id-token-revoked') {
      throw new ApiError(401, 'TOKEN_REVOKED', 'Your session was revoked. Please sign in again.');
    }
    throw new ApiError(401, 'INVALID_TOKEN', 'Invalid or expired session. Please sign in again.');
  }

  const expectedProjectId = getExpectedProjectId();
  if (expectedProjectId && decoded.aud && decoded.aud !== expectedProjectId) {
    throw new ApiError(401, 'INVALID_TOKEN', 'Session token belongs to a different project.');
  }

  if (!decoded.uid || typeof decoded.uid !== 'string' || decoded.uid.length > 128) {
    throw new ApiError(401, 'INVALID_TOKEN', 'Invalid session identity.');
  }

  const email = typeof decoded.email === 'string' ? decoded.email.normalize('NFKC').trim().toLowerCase() : '';
  const provider =
    typeof decoded.firebase?.sign_in_provider === 'string'
      ? decoded.firebase.sign_in_provider
      : '';

  return {
    uid: decoded.uid,
    email,
    emailVerified: decoded.email_verified === true,
    provider,
    role: extractRoleFromToken(decoded),
    authTime: typeof decoded.auth_time === 'number' ? decoded.auth_time : 0,
    token: decoded,
  };
}

export async function requireStaff(req: VercelRequest): Promise<AuthContext & { role: StaffRole }> {
  const auth = await requireAuth(req);
  if (auth.role !== 'admin' && auth.role !== 'superadmin') {
    throw new ApiError(403, 'FORBIDDEN', 'Staff access is required.');
  }
  if (!auth.emailVerified || !auth.email) {
    throw new ApiError(403, 'FORBIDDEN', 'Verified Google account email is required.');
  }
  return auth as AuthContext & { role: StaffRole };
}

export async function requireSuperadmin(
  req: VercelRequest,
): Promise<AuthContext & { role: 'superadmin' }> {
  const auth = await requireStaff(req);
  if (auth.role !== 'superadmin') {
    throw new ApiError(403, 'FORBIDDEN', 'Superadmin access is required.');
  }
  return auth as AuthContext & { role: 'superadmin' };
}

export function requireRecentAuth(auth: AuthContext): void {
  const nowSec = Math.floor(Date.now() / 1000);
  if (!auth.authTime || nowSec - auth.authTime > RECENT_AUTH_WINDOW_SEC) {
    throw new ApiError(
      403,
      'REAUTH_REQUIRED',
      'For security, please sign in again before performing this action.',
    );
  }
}

export async function assertNotSuspended(uid: string): Promise<void> {
  const snap = await getAdminDb().collection('users').doc(uid).get();
  if (snap.exists && snap.data()?.suspended === true) {
    throw new ApiError(
      403,
      'ACCOUNT_SUSPENDED',
      'Your account is currently suspended. Contact an administrator if you believe this is a mistake.',
    );
  }
}
