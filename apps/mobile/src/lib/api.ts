import type { ApiErrorBody } from '@muslimtube/shared';
import { getFirebaseAuth } from './firebase';
import { buildApiFetchUrl, isDevPreviewEnabled, validateEnv } from './env';
import { mockApiRequest } from './devPreview';
import { trackCost } from './perfCostTracker';

export class ApiClientError extends Error {
  status: number;
  code: string;
  nextAvailableAt?: number;

  constructor(status: number, code: string, message: string, nextAvailableAt?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.nextAvailableAt = nextAvailableAt;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    requireAuth?: boolean;
  } = {},
): Promise<T> {
  if (isDevPreviewEnabled()) {
    return mockApiRequest<T>(path, options.method ?? 'GET', options.body);
  }

  const { env } = validateEnv();
  const sendOnce = async (forceRefreshToken: boolean): Promise<Response> => {
    const headers: Record<string, string> = {};
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (options.requireAuth !== false) {
      const user = getFirebaseAuth().currentUser;
      if (!user) {
        throw new ApiClientError(401, 'UNAUTHORIZED', 'Please sign in to continue.');
      }
      const token = await user.getIdToken(forceRefreshToken);
      headers.Authorization = `Bearer ${token}`;
    }

    try {
      trackCost('api_request', `${options.method ?? 'GET'} ${path}`);
      return await fetch(buildApiFetchUrl(path, env.apiBaseUrl), {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
    } catch {
      throw new ApiClientError(
        0,
        'NETWORK_ERROR',
        navigator.onLine === false
          ? 'No internet connection. Please try again.'
          : 'Unable to reach MuslimTube server right now. Please try again.',
      );
    }
  };

  let response = await sendOnce(false);
  if (response.status === 401 && options.requireAuth !== false) {
    response = await sendOnce(true);
  }

  if (!response.ok) {
    let parsed: ApiErrorBody | null;
    try {
      parsed = (await response.json()) as ApiErrorBody;
    } catch {
      parsed = null;
    }
    throw new ApiClientError(
      response.status,
      parsed?.error?.code ?? 'REQUEST_FAILED',
      parsed?.error?.message ?? 'Something went wrong. Please try again.',
      parsed?.error?.nextAvailableAt,
    );
  }

  return (await response.json()) as T;
}
