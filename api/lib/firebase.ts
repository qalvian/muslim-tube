import { cert, getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getDatabase, type Database } from 'firebase-admin/database';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';
import { getServerEnv } from './env.js';

let cachedApp: App | null = null;
let cachedProjectId: string | null = null;

function isEmulatorMode(): boolean {
  return Boolean(
    process.env.FIRESTORE_EMULATOR_HOST ||
      process.env.FIREBASE_AUTH_EMULATOR_HOST ||
      process.env.FIREBASE_DATABASE_EMULATOR_HOST,
  );
}

function getAdminApp(): App {
  if (cachedApp) return cachedApp;
  if (getApps().length > 0) {
    cachedApp = getApp();
    return cachedApp;
  }

  const env = getServerEnv();
  if (isEmulatorMode()) {
    const projectId = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID || 'muslimtube-test';
    cachedProjectId = projectId;
    cachedApp = initializeApp({
      projectId,
      databaseURL: env.firebaseDatabaseUrl,
    });
    return cachedApp;
  }

  const decodedJson = Buffer.from(env.firebaseServiceAccountBase64, 'base64').toString('utf8');
  const serviceAccount = JSON.parse(decodedJson) as {
    project_id?: string;
    client_email?: string;
    private_key?: string;
  };
  cachedProjectId = serviceAccount.project_id ?? process.env.FIREBASE_PROJECT_ID ?? null;

  cachedApp = initializeApp({
    credential: cert({
      projectId: serviceAccount.project_id,
      clientEmail: serviceAccount.client_email,
      privateKey: serviceAccount.private_key,
    }),
    databaseURL: env.firebaseDatabaseUrl,
  });

  return cachedApp;
}

export function getExpectedProjectId(): string | null {
  getAdminApp();
  return cachedProjectId;
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}

export function getAdminDb(): Firestore {
  return getFirestore(getAdminApp());
}

export function getAdminRtdb(): Database {
  return getDatabase(getAdminApp());
}

export function getAdminMessaging(): Messaging {
  return getMessaging(getAdminApp());
}
