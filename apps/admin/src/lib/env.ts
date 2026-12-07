export const ADMIN_ENV_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
  'VITE_API_BASE_URL',
] as const;

export type AdminEnvKey = (typeof ADMIN_ENV_KEYS)[number];

function readKey(key: AdminEnvKey): string {
  const raw = import.meta.env[key];
  return typeof raw === 'string' ? raw.trim() : '';
}

export function isDevPreviewEnabled(): boolean {
  return import.meta.env.DEV && import.meta.env.VITE_DEV_PREVIEW === 'true';
}

export function validateAdminEnv() {
  const missing: AdminEnvKey[] = [];
  for (const key of ADMIN_ENV_KEYS) {
    if (!readKey(key)) missing.push(key);
  }
  return {
    valid: missing.length === 0,
    missing,
    devPreview: isDevPreviewEnabled(),
    env: {
      firebaseApiKey: readKey('VITE_FIREBASE_API_KEY'),
      firebaseAuthDomain: readKey('VITE_FIREBASE_AUTH_DOMAIN'),
      firebaseProjectId: readKey('VITE_FIREBASE_PROJECT_ID'),
      firebaseMessagingSenderId: readKey('VITE_FIREBASE_MESSAGING_SENDER_ID'),
      firebaseAppId: readKey('VITE_FIREBASE_APP_ID'),
      apiBaseUrl: readKey('VITE_API_BASE_URL').replace(/\/+$/, ''),
    },
  };
}
