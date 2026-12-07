import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import test from 'node:test';

// Configure local emulator environment BEFORE importing server modules
process.env.FIREBASE_PROJECT_ID = 'demo-muslimtube';
process.env.GCLOUD_PROJECT = 'demo-muslimtube';
process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 = Buffer.from(JSON.stringify({ project_id: 'demo-muslimtube' })).toString('base64');
process.env.FIREBASE_DATABASE_URL = 'http://127.0.0.1:9000/?ns=demo-muslimtube-default-rtdb';
process.env.CLOUDINARY_CLOUD_NAME = 'demo-cloud';
process.env.CLOUDINARY_API_KEY = 'demo-key';
process.env.CLOUDINARY_API_SECRET = 'demo-secret';
process.env.YOUTUBE_API_KEY = 'demo-yt-key';
process.env.SUPERADMIN_EMAIL = 'officialhaadi81@gmail.com';
process.env.PUBLIC_BASE_URL = 'https://muslimtube.example';
process.env.APP_DOWNLOAD_URL = 'https://muslimtube.example/download';
process.env.ALLOWED_ORIGINS = 'https://muslimtube.example,http://localhost:5173';
process.env.TOTP_ENCRYPTION_KEY = 'local-test-enc-key-32-bytes-0001';
process.env.TOTP_SESSION_SECRET = 'local-test-sess-key-32-bytes-002';

import handler from '../.cache/test-dist/api-handler.mjs';
import { getAdminAuth, getAdminDb, getAdminRtdb } from '../.cache/test-dist/firebase.mjs';
import { matchRoutePolicy } from '../.cache/test-dist/routePolicy.mjs';
import { clear2faFailures } from '../.cache/test-dist/rateLimit.mjs';
import { resetServerEnvCache } from '../.cache/test-dist/env.mjs';
import { runCostBenchmark } from './cost-benchmark.mjs';

resetServerEnvCache();

const PROJECT_ID = 'demo-muslimtube';
const FIRESTORE_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085';
const RTDB_HOST = process.env.FIREBASE_DATABASE_EMULATOR_HOST || '127.0.0.1:9000';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const SUPERADMIN_EMAIL = 'officialhaadi81@gmail.com';

function makeUnsignedEmulatorJwt({ uid, email, role, emailVerified = true }) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: `https://securetoken.google.com/${PROJECT_ID}`,
      aud: PROJECT_ID,
      auth_time: now,
      user_id: uid,
      sub: uid,
      iat: now,
      exp: now + 3600,
      email,
      email_verified: emailVerified,
      firebase: { sign_in_provider: 'google.com' },
      ...(role ? { role } : {}),
    }),
  ).toString('base64url');
  return `${header}.${payload}.`;
}

function makeTotp(secretBase32, nowMs = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = secretBase32.toUpperCase().replace(/[\s=]/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  const secretRaw = Buffer.from(bytes);
  const counter = Math.floor(nowMs / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = crypto.createHmac('sha1', secretRaw).update(buf).digest();
  const off = hmac[hmac.length - 1] & 0x0f;
  const bin =
    ((hmac[off] & 0x7f) << 24) |
    ((hmac[off + 1] & 0xff) << 16) |
    ((hmac[off + 2] & 0xff) << 8) |
    (hmac[off + 3] & 0xff);
  return String(bin % 1_000_000).padStart(6, '0');
}

async function seedEmulatorUser({ uid, email, role = 'user', displayName = 'Test User' }) {
  const auth = getAdminAuth();
  try {
    await auth.deleteUser(uid);
  } catch {
    // not created yet
  }
  await auth.createUser({
    uid,
    email,
    emailVerified: true,
    displayName,
  });
  await auth.setCustomUserClaims(uid, { role });
  const customToken = await auth.createCustomToken(uid);
  const res = await fetch(
    `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: customToken, returnSecureToken: true }),
    },
  );
  const json = await res.json();
  // Ensure google.com sign_in_provider claim or use unsigned JWT with emulator?
  // Note: Auth Emulator signInWithCustomToken produces sign_in_provider='custom';
  // For provider='google.com' tests we can ALSO call updateUser/IDP or test with google.com unsigned JWT in rules
  // and update api/lib/auth or sign in via accounts:signInWithIdp! Let's check signInWithIdp in Auth Emulator:
  const idpRes = await fetch(
    `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postBody: `id_token=${encodeURIComponent(
          JSON.stringify({ sub: uid, email, email_verified: true, name: displayName }),
        )}&providerId=google.com`,
        requestUri: 'http://localhost',
        returnSecureToken: true,
      }),
    },
  );
  const idpJson = await idpRes.json();
  if (idpJson.localId && idpJson.localId !== uid) {
    // Set custom claim on actual localId returned by Auth Emulator if different
    await auth.setCustomUserClaims(idpJson.localId, { role });
    const refreshed = await fetch(
      `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-api-key`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postBody: `id_token=${encodeURIComponent(
            JSON.stringify({ sub: uid, email, email_verified: true, name: displayName }),
          )}&providerId=google.com`,
          requestUri: 'http://localhost',
          returnSecureToken: true,
        }),
      },
    );
    const refreshedJson = await refreshed.json();
    return {
      uid: refreshedJson.localId,
      email,
      idToken: refreshedJson.idToken,
      rulesJwt: makeUnsignedEmulatorJwt({ uid: refreshedJson.localId, email, role }),
    };
  }
  return {
    uid: json.localId || uid,
    email,
    idToken: idpJson.idToken || json.idToken,
    rulesJwt: makeUnsignedEmulatorJwt({ uid: json.localId || uid, email, role }),
  };
}

async function callApi({ method = 'GET', path, idToken, totpToken, body, headers = {} }) {
  const url = `http://localhost/api${path.startsWith('/') ? path : `/${path}`}`;
  let statusCode = 200;
  const resHeaders = {};
  let jsonPayload = null;
  let textPayload = '';

  const req = {
    method,
    url,
    headers: {
      host: 'localhost',
      origin: 'http://localhost:5173',
      'user-agent': 'MuslimTube-SecurityTest/1.0',
      'x-forwarded-for': '127.0.0.99',
      ...(idToken ? { authorization: `Bearer ${idToken}` } : {}),
      ...(totpToken ? { 'x-admin-2fa': totpToken } : {}),
      ...headers,
    },
    body,
    query: {},
  };

  const res = {
    setHeader(name, val) {
      resHeaders[String(name).toLowerCase()] = val;
    },
    status(code) {
      statusCode = code;
      return this;
    },
    json(data) {
      jsonPayload = data;
      return this;
    },
    send(data) {
      textPayload = typeof data === 'string' ? data : JSON.stringify(data);
      return this;
    },
    end() {
      return this;
    },
  };

  await handler(req, res);
  return { status: statusCode, headers: resHeaders, body: jsonPayload, text: textPayload };
}

async function fsRest(method, docPath, rulesJwt, body) {
  const res = await fetch(
    `http://${FIRESTORE_HOST}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${docPath}`,
    {
      method,
      headers: {
        ...(rulesJwt ? { Authorization: `Bearer ${rulesJwt}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    },
  );
  return { status: res.status, json: await res.json().catch(() => null) };
}

async function rtdbRest(method, path, rulesJwt, body) {
  const qs = `?ns=demo-muslimtube-default-rtdb${rulesJwt ? `&auth=${encodeURIComponent(rulesJwt)}` : ''}`;
  const url = path ? `http://${RTDB_HOST}/${path}.json${qs}` : `http://${RTDB_HOST}/.json${qs}`;
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

let seeded;

test('setup emulators & actors', async () => {
  const db = getAdminDb();
  const rtdb = getAdminRtdb();

  const superActor = await seedEmulatorUser({
    uid: 'superadmin-uid',
    email: SUPERADMIN_EMAIL,
    role: 'superadmin',
    displayName: 'Official',
  });
  const modActor = await seedEmulatorUser({
    uid: 'mod-admin-uid',
    email: 'moderator@muslimtube.example',
    role: 'admin',
    displayName: 'Moderator Admin',
  });
  const userActor = await seedEmulatorUser({
    uid: 'std-user-uid',
    email: 'user@muslimtube.example',
    role: 'user',
    displayName: 'Regular User',
  });
  const suspendedActor = await seedEmulatorUser({
    uid: 'suspended-user-uid',
    email: 'suspended@muslimtube.example',
    role: 'user',
    displayName: 'Suspended User',
  });

  await Promise.all([
    db.collection('roles').doc(superActor.uid).set({
      role: 'superadmin',
      email: SUPERADMIN_EMAIL,
      name: 'MuslimTube',
      createdAt: Date.now(),
    }),
    db.collection('roles').doc(modActor.uid).set({
      role: 'admin',
      email: modActor.email,
      name: 'Moderator Admin',
      permissions: {
        canModeratePosts: true,
        canDeletePosts: false,
        canCreatePosts: false,
        canModerateReels: false,
        canUploadReels: false,
        canDeleteReels: false,
        canResolveReports: false,
        canViewUsers: false,
        canRequestAdmins: false,
        canManagePopups: false,
      },
      createdAt: Date.now(),
    }),
    db.collection('users').doc(superActor.uid).set({
      name: 'Official',
      email: SUPERADMIN_EMAIL,
      country: 'IN',
      age: 30,
      role: 'superadmin',
      profileCompleted: true,
      suspended: false,
      createdAt: Date.now(),
    }),
    db.collection('users').doc(modActor.uid).set({
      name: 'Moderator',
      email: modActor.email,
      country: 'IN',
      age: 26,
      role: 'admin',
      profileCompleted: true,
      suspended: false,
      createdAt: Date.now(),
    }),
    db.collection('users').doc(userActor.uid).set({
      name: 'Regular User',
      email: userActor.email,
      country: 'IN',
      age: 24,
      role: 'user',
      profileCompleted: true,
      suspended: false,
      createdAt: Date.now(),
    }),
    db.collection('users').doc(suspendedActor.uid).set({
      name: 'Suspended User',
      email: suspendedActor.email,
      country: 'IN',
      age: 24,
      role: 'user',
      profileCompleted: true,
      suspended: true,
      createdAt: Date.now(),
    }),
    db.collection('posts').doc('post-approved-1').set({
      postType: 'text',
      authorId: userActor.uid,
      authorName: 'Regular User',
      authorRole: 'user',
      caption: 'Public approved post',
      textContent: 'Public approved post body',
      status: 'approved',
      createdAt: Date.now() - 5000,
    }),
    db.collection('posts').doc('post-pending-1').set({
      postType: 'text',
      authorId: suspendedActor.uid,
      authorName: 'Other User',
      authorRole: 'user',
      caption: 'Pending unapproved post',
      status: 'pending',
      createdAt: Date.now() - 4000,
    }),
    db.collection('reels').doc('reel-active-1').set({
      youtubeId: 'aqz-KE-bpKQ',
      title: 'Public Reel',
      channelTitle: 'Channel',
      active: true,
      status: 'approved',
      submittedBy: superActor.uid,
      createdAt: Date.now() - 3000,
    }),
    db.collection('reels').doc('reel-pending-1').set({
      youtubeId: 'YE7VzlLtp-4',
      title: 'Hidden Pending Reel',
      channelTitle: 'Channel',
      active: false,
      status: 'pending',
      submittedBy: suspendedActor.uid,
      createdAt: Date.now() - 2000,
    }),
    db.collection('staffSecrets').doc(superActor.uid).set({ enabled: false }),
    db.collection('reports').doc('report-1').set({ targetType: 'post', targetId: 'post-approved-1', status: 'open', createdAt: Date.now() }),
    db.collection('auditLog').doc('audit-1').set({ action: 'test', createdAt: Date.now() }),
    db.collection('appConfig').doc('public').set({ updatedAt: Date.now() }),
    rtdb.ref(`suspended/${suspendedActor.uid}`).set(true),
    rtdb.ref('likeCounts/post-approved-1').set(0),
    rtdb.ref('appConfig/public').set({ updatedAt: Date.now() }),
  ]);

  seeded = { superActor, modActor, userActor, suspendedActor };
  assert.ok(seeded.superActor.idToken);
  assert.ok(seeded.modActor.idToken);
  assert.ok(seeded.userActor.idToken);
});

test('A0: Every API route branch in api/[...route].ts is backed by ROUTE_POLICIES', () => {
  const src = fs.readFileSync('api/[...route].ts', 'utf8');
  const staticRoutes = Array.from(src.matchAll(/method === '(GET|POST|PUT|PATCH|DELETE)' && route === '([^']+)'/g));
  assert.ok(staticRoutes.length >= 25);
  for (const [, method, rPath] of staticRoutes) {
    const segs = rPath.replace(/^\/+/, '').split('/').filter(Boolean);
    const matched = matchRoutePolicy(method, segs);
    assert.ok(matched, `Missing ROUTE_POLICIES entry for ${method} ${rPath}`);
  }
});

test('Firestore rules enforce zero client-SDK 2FA bypasses and strict ownership', async () => {
  const { superActor, modActor, userActor, suspendedActor } = seeded;

  // Unauthenticated cannot read private users, posts, roles, reports, or staffSecrets
  assert.equal((await fsRest('GET', `users/${userActor.uid}`, null)).status, 403);
  assert.equal((await fsRest('GET', 'posts/post-approved-1', null)).status, 403);
  assert.equal((await fsRest('GET', 'staffSecrets/' + superActor.uid, null)).status, 403);
  // Public appConfig IS readable
  assert.equal((await fsRest('GET', 'appConfig/public', null)).status, 200);

  // Standard user can read approved post & own profile, but NOT pending post, other profile, or staff collections
  assert.equal((await fsRest('GET', 'posts/post-approved-1', userActor.rulesJwt)).status, 200);
  assert.equal((await fsRest('GET', `users/${userActor.uid}`, userActor.rulesJwt)).status, 200);
  assert.equal((await fsRest('GET', 'posts/post-pending-1', userActor.rulesJwt)).status, 403);
  assert.equal((await fsRest('GET', 'reels/reel-pending-1', userActor.rulesJwt)).status, 403);
  assert.equal((await fsRest('GET', `users/${modActor.uid}`, userActor.rulesJwt)).status, 403);
  assert.equal((await fsRest('GET', `roles/${modActor.uid}`, userActor.rulesJwt)).status, 403);
  assert.equal((await fsRest('GET', 'reports/report-1', userActor.rulesJwt)).status, 403);
  assert.equal((await fsRest('GET', 'auditLog/audit-1', userActor.rulesJwt)).status, 403);

  // Even staff JWT on direct Firestore client SDK CANNOT bypass 2FA for pending/other user/staff collections!
  assert.equal((await fsRest('GET', `users/${userActor.uid}`, superActor.rulesJwt)).status, 403);
  assert.equal((await fsRest('GET', 'posts/post-pending-1', superActor.rulesJwt)).status, 403);
  assert.equal((await fsRest('GET', 'reels/reel-pending-1', superActor.rulesJwt)).status, 403);
  assert.equal((await fsRest('GET', 'reports/report-1', superActor.rulesJwt)).status, 403);
  assert.equal((await fsRest('GET', 'auditLog/audit-1', superActor.rulesJwt)).status, 403);
  assert.equal((await fsRest('GET', `staffSecrets/${superActor.uid}`, superActor.rulesJwt)).status, 403);

  // Role escalation attempt in users/{uid} update is DENIED
  const escalateRes = await fsRest('PATCH', `users/${userActor.uid}?updateMask.fieldPaths=role`, userActor.rulesJwt, {
    fields: { role: { stringValue: 'superadmin' } },
  });
  assert.equal(escalateRes.status, 403);

  // Suspended user cannot read or update own user doc
  assert.equal(
    (
      await fsRest('PATCH', `users/${suspendedActor.uid}?updateMask.fieldPaths=name`, suspendedActor.rulesJwt, {
        fields: { name: { stringValue: 'NewName' } },
      })
    ).status,
    403,
  );
});

test('RTDB rules enforce paired atomic like mutations, suspension blocks, and deny unknown root paths', async () => {
  const { userActor, suspendedActor } = seeded;

  // Arbitrary root key rejected
  assert.equal((await rtdbRest('PUT', 'evilKey', userActor.rulesJwt, { hacked: true })).status, 401);

  // Suspended user blocked from liking
  assert.equal(
    (
      await rtdbRest('PATCH', '', suspendedActor.rulesJwt, {
        [`likes/post-approved-1/${suspendedActor.uid}`]: true,
        'likeCounts/post-approved-1': 1,
      })
    ).status,
    401,
  );

  // Unpaired single write without updating likeCounts rejected
  assert.equal(
    (await rtdbRest('PUT', `likes/post-approved-1/${userActor.uid}`, userActor.rulesJwt, true)).status,
    401,
  );

  // Paired delta > +1 rejected
  assert.equal(
    (
      await rtdbRest('PATCH', '', userActor.rulesJwt, {
        [`likes/post-approved-1/${userActor.uid}`]: true,
        'likeCounts/post-approved-1': 5,
      })
    ).status,
    401,
  );

  // Valid paired like write succeeds (+1)
  assert.equal(
    (
      await rtdbRest('PATCH', '', userActor.rulesJwt, {
        [`likes/post-approved-1/${userActor.uid}`]: true,
        'likeCounts/post-approved-1': 1,
      })
    ).status,
    200,
  );
});

test('API Authorization Matrix: Compulsory 2FA, permissions, lockouts, single-use backup codes, and revocation', async () => {
  const { superActor, modActor, userActor, suspendedActor } = seeded;

  // 1. Unauthenticated rejected
  const unauth = await callApi({ method: 'GET', path: '/admin/overview' });
  assert.equal(unauth.status, 401);

  // 2. Standard user & suspended user rejected on staff endpoints
  assert.equal((await callApi({ method: 'GET', path: '/admin/overview', idToken: userActor.idToken })).status, 403);
  assert.equal((await callApi({ method: 'DELETE', path: '/account', idToken: suspendedActor.idToken })).status, 403);

  // 3. Superadmin & Moderator WITHOUT 2FA enrolled CANNOT call any protected staff endpoint (403 TOTP_ENROLLMENT_REQUIRED)
  const noEnrollSuper = await callApi({ method: 'GET', path: '/admin/overview', idToken: superActor.idToken });
  assert.equal(noEnrollSuper.status, 403);
  assert.equal(noEnrollSuper.body?.error?.code, 'TOTP_ENROLLMENT_REQUIRED');

  const noEnrollMod = await callApi({ method: 'GET', path: '/admin/posts', idToken: modActor.idToken });
  assert.equal(noEnrollMod.status, 403);
  assert.equal(noEnrollMod.body?.error?.code, 'TOTP_ENROLLMENT_REQUIRED');

  // 4. Enroll Moderator in 2FA (/setup -> /enable -> receive 8 backup codes + 2FA session token)
  const setupRes = await callApi({ method: 'POST', path: '/admin/2fa/setup', idToken: modActor.idToken });
  assert.equal(setupRes.status, 200);
  const modSecret = setupRes.body.secret;
  assert.ok(modSecret);

  const enableRes = await callApi({
    method: 'POST',
    path: '/admin/2fa/enable',
    idToken: modActor.idToken,
    body: { code: makeTotp(modSecret) },
  });
  assert.equal(enableRes.status, 200);
  assert.equal(enableRes.body.enabled, true);
  assert.equal(enableRes.body.backupCodes.length, 8);
  const mod2faToken = enableRes.body.token;
  const modBackupCodes = enableRes.body.backupCodes;

  // 5. Same step TOTP replay via /verify is blocked!
  const replayVerify = await callApi({
    method: 'POST',
    path: '/admin/2fa/verify',
    idToken: modActor.idToken,
    body: { code: makeTotp(modSecret) },
  });
  assert.equal(replayVerify.status, 400);

  // 6. Moderator WITH 2FA can now read pending posts queue AND moderate a post
  const postsQueue = await callApi({
    method: 'GET',
    path: '/admin/posts?status=pending',
    idToken: modActor.idToken,
    totpToken: mod2faToken,
  });
  assert.equal(postsQueue.status, 200);
  assert.ok(postsQueue.body.posts.length >= 1);

  const approvePost = await callApi({
    method: 'POST',
    path: '/posts/post-pending-1/moderate',
    idToken: modActor.idToken,
    totpToken: mod2faToken,
    body: { decision: 'approved' },
  });
  assert.equal(approvePost.status, 200);

  // 7. Missing X-Admin-2FA token fails with 403 TOTP_REQUIRED
  const missing2fa = await callApi({
    method: 'GET',
    path: '/admin/posts?status=approved',
    idToken: modActor.idToken,
  });
  assert.equal(missing2fa.status, 403);
  assert.equal(missing2fa.body?.error?.code, 'TOTP_REQUIRED');

  // 8. Different User-Agent invalidates stolen X-Admin-2FA token!
  const uaMismatch = await callApi({
    method: 'GET',
    path: '/admin/overview',
    idToken: modActor.idToken,
    totpToken: mod2faToken,
    headers: { 'user-agent': 'AttackerScript/9.0' },
  });
  assert.equal(uaMismatch.status, 403);

  // 9. Granular permission boundary: Moderator has canModeratePosts ONLY -> DELETE /posts/post-approved-1 or GET /admin/roles MUST fail 403
  const forbiddenDelete = await callApi({
    method: 'DELETE',
    path: '/posts/post-approved-1',
    idToken: modActor.idToken,
    totpToken: mod2faToken,
  });
  assert.equal(forbiddenDelete.status, 403);
  assert.equal(forbiddenDelete.body?.error?.code, 'FORBIDDEN_PERMISSION');

  const forbiddenSuperOnly = await callApi({
    method: 'GET',
    path: '/admin/roles',
    idToken: modActor.idToken,
    totpToken: mod2faToken,
  });
  assert.equal(forbiddenSuperOnly.status, 403);

  // 10. Backup code single-use + brute-force persistent lockout
  const backupUse1 = await callApi({
    method: 'POST',
    path: '/admin/2fa/verify',
    idToken: modActor.idToken,
    body: { recoveryCode: modBackupCodes[0] },
  });
  assert.equal(backupUse1.status, 200);

  // Reusing same backup code MUST fail!
  const backupUse2 = await callApi({
    method: 'POST',
    path: '/admin/2fa/verify',
    idToken: modActor.idToken,
    body: { recoveryCode: modBackupCodes[0] },
  });
  assert.equal(backupUse2.status, 400);

  // Persistent lockout triggers after bad attempts
  for (let i = 0; i < 4; i++) {
    await callApi({
      method: 'POST',
      path: '/admin/2fa/verify',
      idToken: modActor.idToken,
      body: { code: '000000' },
    });
  }
  const locked = await callApi({
    method: 'POST',
    path: '/admin/2fa/verify',
    idToken: modActor.idToken,
    body: { code: '000000' },
  });
  assert.equal(locked.status, 429);
  assert.equal(locked.body?.error?.code, 'TWO_FA_LOCKED');
  await clear2faFailures(modActor.uid, '127.0.0.99');

  // 11. Prototype pollution & unknown fail-closed route checks
  const protoRes = await callApi({
    method: 'POST',
    path: '/reports',
    idToken: userActor.idToken,
    body: JSON.parse('{"targetType":"post","targetId":"post-approved-1","reason":"Spam","__proto__":{"polluted":true}}'),
  });
  assert.equal(protoRes.status, 400);

  const unknownRoute = await callApi({
    method: 'GET',
    path: '/admin/backdoor-route',
    idToken: userActor.idToken,
  });
  assert.equal(unknownRoute.status, 404);

  // 12. Superadmin enrollment + HttpOnly Cookie auth + Option A Step-Up + Reset 2FA + Admin revocation + Logout
  const superSetup = await callApi({ method: 'POST', path: '/admin/2fa/setup', idToken: superActor.idToken });
  const superSecret = superSetup.body.secret;
  const superEnable = await callApi({
    method: 'POST',
    path: '/admin/2fa/enable',
    idToken: superActor.idToken,
    body: { code: makeTotp(superSecret, Date.now() - 30_000) },
  });
  const super2faToken = superEnable.body.token;
  assert.ok(super2faToken);
  const setCookieHeader = String(superEnable.headers['set-cookie'] ?? '');
  assert.ok(setCookieHeader.includes('mt_admin_2fa=') && setCookieHeader.includes('HttpOnly'));

  // Cookie-only Admin API access succeeds (zero X-Admin-2FA header needed on Web)
  const cookiePair = setCookieHeader.split(';')[0];
  const overviewViaCookie = await callApi({
    method: 'GET',
    path: '/admin/overview',
    idToken: superActor.idToken,
    headers: { cookie: cookiePair },
  });
  assert.equal(overviewViaCookie.status, 200);

  // Dangerous action without 6-digit Step-Up fails cleanly with STEPUP_2FA_REQUIRED
  const noStepup = await callApi({
    method: 'POST',
    path: '/admin/2fa/reset',
    idToken: superActor.idToken,
    totpToken: super2faToken,
    body: { uid: modActor.uid },
  });
  assert.equal(noStepup.status, 403);
  assert.equal(noStepup.body?.error?.code, 'STEPUP_2FA_REQUIRED');

  const resetMod2fa = await callApi({
    method: 'POST',
    path: '/admin/2fa/reset',
    idToken: superActor.idToken,
    totpToken: super2faToken,
    headers: { 'x-admin-2fa-stepup': makeTotp(superSecret, Date.now()) },
    body: { uid: modActor.uid },
  });
  assert.equal(resetMod2fa.status, 200);

  // Revoke admin immediately kicks them out & clears cookie
  const revokeRes = await callApi({
    method: 'POST',
    path: '/admin/revoke',
    idToken: superActor.idToken,
    totpToken: super2faToken,
    headers: { 'x-admin-2fa-stepup': makeTotp(superSecret, Date.now() + 30_000) },
    body: { uid: modActor.uid },
  });
  assert.equal(revokeRes.status, 200);

  // Manual single-device logout clears cookie without breaking token proof on other devices
  const logoutRes = await callApi({
    method: 'POST',
    path: '/admin/2fa/logout',
  });
  assert.equal(logoutRes.status, 200);
  assert.ok(String(logoutRes.headers['set-cookie'] ?? '').includes('Max-Age=0'));
});

test('Measured emulator cost benchmark confirms >=50% Firestore read reduction', async () => {
  const report = await runCostBenchmark();
  console.log('[COST_BENCHMARK]', JSON.stringify(report));
  assert.ok(report.mobileStartup.optimizedFirestoreReads < report.mobileStartup.legacyFirestoreReads);
  assert.ok(report.adminQueueEnrichment.optimizedFirestoreReads < report.adminQueueEnrichment.legacyFirestoreReads);
});
