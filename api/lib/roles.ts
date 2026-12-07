import type { Role } from '@muslimtube/shared';
import { getServerEnv } from './env.js';
import { getAdminAuth, getAdminDb } from './firebase.js';

const ASCII_EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

export function normalizeStrictEmail(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const nfkc = raw.normalize('NFKC').trim().toLowerCase();
  if (!ASCII_EMAIL_REGEX.test(nfkc)) return '';
  return nfkc;
}

export function isSuperadminEmail(email: string): boolean {
  const clean = normalizeStrictEmail(email);
  if (!clean) return false;
  const target = normalizeStrictEmail(getServerEnv().superadminEmail);
  if (!target) return false;
  // Exact canonical match only (rejects plus-addressing variants or Unicode homographs)
  return clean === target;
}

export async function resolveAndSyncUserRole(params: {
  uid: string;
  email: string;
  emailVerified: boolean;
  provider: string;
  currentRole: Role;
  displayName?: string;
}): Promise<{ role: Role; roleUpdated: boolean }> {
  const { uid, email, emailVerified, provider, currentRole, displayName } = params;
  const auth = getAdminAuth();
  const db = getAdminDb();

  if (!emailVerified || provider !== 'google.com' || !email) {
    return { role: currentRole, roleUpdated: false };
  }

  const emailLower = normalizeStrictEmail(email);
  if (!emailLower) {
    return { role: currentRole, roleUpdated: false };
  }

  if (isSuperadminEmail(emailLower)) {
    let roleUpdated = false;
    if (currentRole !== 'superadmin') {
      await auth.setCustomUserClaims(uid, { role: 'superadmin' });
      roleUpdated = true;
    }
    const roleDocRef = db.collection('roles').doc(uid);
    const existingRoleDoc = await roleDocRef.get();
    if (!existingRoleDoc.exists || existingRoleDoc.data()?.role !== 'superadmin') {
      await roleDocRef.set(
        {
          role: 'superadmin',
          email: emailLower,
          name: displayName || 'Superadmin',
          appointedBy: 'system',
          createdAt: existingRoleDoc.exists ? (existingRoleDoc.data()?.createdAt ?? Date.now()) : Date.now(),
        },
        { merge: true },
      );
    }
    return { role: 'superadmin', roleUpdated };
  }

  // Check existing role doc or pre-approved admin invite (handles users promoted while logged in)
  if (currentRole === 'user') {
    const existingRoleSnap = await db.collection('roles').doc(uid).get();
    const docRole = existingRoleSnap.exists ? existingRoleSnap.data()?.role : null;
    if (docRole === 'admin') {
      await auth.setCustomUserClaims(uid, { role: 'admin' });
      return { role: 'admin', roleUpdated: true };
    }

    const inviteRef = db.collection('adminInvites').doc(emailLower);
    const inviteSnap = await inviteRef.get();
    if (inviteSnap.exists) {
      const invitedBy = String(inviteSnap.data()?.invitedBy ?? 'superadmin');
      await auth.setCustomUserClaims(uid, { role: 'admin' });
      await db
        .collection('roles')
        .doc(uid)
        .set({
          role: 'admin',
          email: emailLower,
          name: displayName || emailLower.split('@')[0],
          appointedBy: invitedBy,
          createdAt: Date.now(),
        });
      await inviteRef.delete();
      return { role: 'admin', roleUpdated: true };
    }
  }

  return { role: currentRole, roleUpdated: false };
}
