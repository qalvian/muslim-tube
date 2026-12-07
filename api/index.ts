import type { IncomingMessage, ServerResponse } from 'node:http';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import apiHandler from './[...route].js';
import shareHandler from './share.js';

export const config = {
  maxDuration: 10,
};

const MAX_READ_BYTES = 260 * 1024;

function readStreamBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_READ_BYTES) {
        req.destroy();
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function adaptResponse(rawRes: ServerResponse): VercelResponse {
  const existing = rawRes as unknown as Partial<VercelResponse>;
  if (typeof existing.status === 'function' && typeof existing.json === 'function') {
    return rawRes as unknown as VercelResponse;
  }

  let statusCode = rawRes.statusCode || 200;
  const wrapped = Object.assign(rawRes, {
    status(code: number) {
      statusCode = code;
      rawRes.statusCode = code;
      return wrapped;
    },
    json(data: unknown) {
      if (!rawRes.hasHeader('Content-Type')) {
        rawRes.setHeader('Content-Type', 'application/json; charset=utf-8');
      }
      rawRes.statusCode = statusCode;
      rawRes.end(JSON.stringify(data));
      return wrapped;
    },
    send(body: unknown) {
      rawRes.statusCode = statusCode;
      if (typeof body === 'string' || Buffer.isBuffer(body)) {
        rawRes.end(body);
      } else {
        if (!rawRes.hasHeader('Content-Type')) {
          rawRes.setHeader('Content-Type', 'application/json; charset=utf-8');
        }
        rawRes.end(JSON.stringify(body));
      }
      return wrapped;
    },
    redirect(statusOrUrl: string | number, url?: string) {
      if (typeof statusOrUrl === 'number' && url) {
        rawRes.statusCode = statusOrUrl;
        rawRes.setHeader('Location', url);
      } else {
        rawRes.statusCode = 307;
        rawRes.setHeader('Location', String(statusOrUrl));
      }
      rawRes.end();
      return wrapped;
    },
  }) as unknown as VercelResponse;

  return wrapped;
}

export default async function handler(
  rawReq: IncomingMessage | VercelRequest,
  rawRes: ServerResponse | VercelResponse,
): Promise<void> {
  const url = new URL(rawReq.url ?? '/', 'https://localhost');
  const req = rawReq as VercelRequest;
  const res = adaptResponse(rawRes as ServerResponse);

  if (!req.query) {
    const query: Record<string, string | string[]> = {};
    for (const [k, v] of url.searchParams.entries()) {
      query[k] = v;
    }
    req.query = query;
  }

  if (
    req.body === undefined &&
    req.method &&
    req.method !== 'GET' &&
    req.method !== 'HEAD' &&
    req.method !== 'OPTIONS'
  ) {
    try {
      const raw = await readStreamBody(rawReq as IncomingMessage);
      if (raw) {
        const ct = String(req.headers['content-type'] ?? '').toLowerCase();
        if (ct.includes('application/json')) {
          try {
            req.body = JSON.parse(raw);
          } catch {
            req.body = raw;
          }
        } else {
          req.body = raw;
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
        res.status(413).json({
          error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request payload is too large.' },
        });
        return;
      }
    }
  }

  if (url.pathname.startsWith('/p/')) {
    const id = decodeURIComponent(url.pathname.slice('/p/'.length).replace(/\/+$/, ''));
    req.query.id = id;
    await shareHandler(req, res);
    return;
  }

  await apiHandler(req, res);
}
