export const REQUIRED_ENV_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
  'VITE_FIREBASE_DATABASE_URL',
  'VITE_CLOUDINARY_CLOUD_NAME',
  'VITE_API_BASE_URL',
  'VITE_PUBLIC_BASE_URL',
] as const;

export type RequiredEnvKey = (typeof REQUIRED_ENV_KEYS)[number];

export interface AppEnv {
  firebaseApiKey: string;
  firebaseAuthDomain: string;
  firebaseProjectId: string;
  firebaseMessagingSenderId: string;
  firebaseAppId: string;
  firebaseDatabaseUrl: string;
  cloudinaryCloudName: string;
  apiBaseUrl: string;
  publicBaseUrl: string;
}

export interface EnvValidationResult {
  valid: boolean;
  missing: RequiredEnvKey[];
  env: AppEnv;
  devPreview: boolean;
}

function readEnvValue(key: RequiredEnvKey): string {
  const raw = import.meta.env[key];
  return typeof raw === 'string' ? raw.trim() : '';
}

export function isDevPreviewEnabled(): boolean {
  return import.meta.env.DEV && import.meta.env.VITE_DEV_PREVIEW === 'true';
}

export function validateEnv(): EnvValidationResult {
  const missing: RequiredEnvKey[] = [];

  for (const key of REQUIRED_ENV_KEYS) {
    if (!readEnvValue(key)) {
      missing.push(key);
    }
  }

  return {
    valid: missing.length === 0,
    missing,
    devPreview: isDevPreviewEnabled(),
    env: {
      firebaseApiKey: readEnvValue('VITE_FIREBASE_API_KEY'),
      firebaseAuthDomain: readEnvValue('VITE_FIREBASE_AUTH_DOMAIN'),
      firebaseProjectId: readEnvValue('VITE_FIREBASE_PROJECT_ID'),
      firebaseMessagingSenderId: readEnvValue('VITE_FIREBASE_MESSAGING_SENDER_ID'),
      firebaseAppId: readEnvValue('VITE_FIREBASE_APP_ID'),
      firebaseDatabaseUrl: readEnvValue('VITE_FIREBASE_DATABASE_URL'),
      cloudinaryCloudName: readEnvValue('VITE_CLOUDINARY_CLOUD_NAME'),
      apiBaseUrl: readEnvValue('VITE_API_BASE_URL').replace(/\/+$/, ''),
      publicBaseUrl: readEnvValue('VITE_PUBLIC_BASE_URL').replace(/\/+$/, ''),
    },
  };
}
