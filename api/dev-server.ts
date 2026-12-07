import dns from 'node:dns';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { VercelRequest, VercelResponse } from '@vercel/node';

dns.setDefaultResultOrder('ipv4first');

function findRepoRoot(startDir: string): string {
  let dir = startDir;
  for (let i = 0; i < 6; i++) {
    if (fs.existsSync(path.join(dir, 'vercel.json')) && fs.existsSync(path.join(dir, 'package.json'))) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

const ROOT = findRepoRoot(import.meta.dirname);

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined || process.env[key] === '') {
      process.env[key] = val;
    }
  }
}

// Load .env.server first, then .env.local, then .env
loadEnvFile(path.join(ROOT, '.env.server'));
loadEnvFile(path.join(ROOT, '.env.local'));
loadEnvFile(path.join(ROOT, '.env'));

// Convenience: if FIREBASE_SERVICE_ACCOUNT_BASE64 isn't set, auto-load gitignored service-account.json if present
if (!process.env.FIREBASE_SERVICE_ACCOUNT_BASE64?.trim()) {
  for (const candidate of ['service-account.json', 'firebase-service-account.json']) {
    const full = path.join(ROOT, candidate);
    if (fs.existsSync(full)) {
      process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 = fs.readFileSync(full).toString('base64');
      break;
    }
  }
}

// Convenient local fallbacks from VITE_* if server keys aren't duplicated in .env.server
process.env.FIREBASE_DATABASE_URL ||= process.env.VITE_FIREBASE_DATABASE_URL || '';
process.env.CLOUDINARY_CLOUD_NAME ||= process.env.VITE_CLOUDINARY_CLOUD_NAME || '';
process.env.YOUTUBE_API_KEY ||= process.env.VITE_YOUTUBE_API_KEY || '';
process.env.PUBLIC_BASE_URL ||= process.env.VITE_PUBLIC_BASE_URL || 'http://localhost:5173';
process.env.APP_DOWNLOAD_URL ||= process.env.PUBLIC_BASE_URL;
process.env.SUPERADMIN_EMAIL ||= 'officialhaadi81@gmail.com';
process.env.ALLOWED_ORIGINS ||=
  'https://localhost,capacitor://localhost,http://localhost:5173,http://localhost:5174,http://127.0.0.1:5173,http://127.0.0.1:5174';

const PORT = Number(process.env.API_PORT || 3000);

const requiredServerKeys = [
  'FIREBASE_SERVICE_ACCOUNT_BASE64',
  'FIREBASE_DATABASE_URL',
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
  'YOUTUBE_API_KEY',
];
const missingServer = requiredServerKeys.filter((k) => !process.env[k]?.trim());
if (missingServer.length > 0) {
  console.warn(
    `[api-dev] Warning: Missing server env vars in .env.server: ${missingServer.join(', ')}`,
  );
  console.warn('[api-dev] /api/health works; authenticated endpoints need these in .env.server.');
} else {
  console.log('[api-dev] All server environment variables loaded.');
}

async function readRawBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function adaptResponse(nodeRes: http.ServerResponse): VercelResponse {
  let statusCode = 200;
  const wrapped = {
    status(code: number) {
      statusCode = code;
      nodeRes.statusCode = code;
      return wrapped;
    },
    setHeader(name: string, value: string | string[]) {
      nodeRes.setHeader(name, value);
      return wrapped;
    },
    json(data: unknown) {
      if (!nodeRes.hasHeader('Content-Type')) {
        nodeRes.setHeader('Content-Type', 'application/json; charset=utf-8');
      }
      nodeRes.statusCode = statusCode;
      nodeRes.end(JSON.stringify(data));
      return wrapped;
    },
    send(body: unknown) {
      nodeRes.statusCode = statusCode;
      if (typeof body === 'string' || Buffer.isBuffer(body)) {
        nodeRes.end(body);
      } else {
        if (!nodeRes.hasHeader('Content-Type')) {
          nodeRes.setHeader('Content-Type', 'application/json; charset=utf-8');
        }
        nodeRes.end(JSON.stringify(body));
      }
      return wrapped;
    },
    end(chunk?: unknown) {
      nodeRes.statusCode = statusCode;
      nodeRes.end(chunk);
      return wrapped;
    },
  };
  return wrapped as unknown as VercelResponse;
}

const [{ default: apiHandler }, { default: shareHandler }] = await Promise.all([
  import('./[...route].js'),
  import('./share.js'),
]);

process.on('unhandledRejection', (err) => {
  console.error('[api-dev] Unhandled rejection:', err);
});

process.on('uncaughtException', (err) => {
  console.error('[api-dev] Uncaught exception:', err);
});

const server = http.createServer(async (nodeReq, nodeRes) => {
  try {
    const url = new URL(nodeReq.url ?? '/', `http://localhost:${PORT}`);
    const rawBody = await readRawBody(nodeReq);
    let parsedBody: unknown = rawBody || undefined;
    if (
      rawBody &&
      (nodeReq.headers['content-type'] ?? '').toLowerCase().includes('application/json')
    ) {
      try {
        parsedBody = JSON.parse(rawBody);
      } catch {
        parsedBody = rawBody;
      }
    }

    const query: Record<string, string | string[]> = {};
    for (const [k, v] of url.searchParams.entries()) {
      query[k] = v;
    }

    const vercelReq = Object.assign(nodeReq, {
      query,
      body: parsedBody,
      cookies: {},
    }) as unknown as VercelRequest;

    const vercelRes = adaptResponse(nodeRes);

    if (url.pathname.startsWith('/p/')) {
      const id = decodeURIComponent(url.pathname.slice('/p/'.length).replace(/\/+$/, ''));
      vercelReq.query.id = id;
      await shareHandler(vercelReq, vercelRes);
      return;
    }

    if (url.pathname.startsWith('/api')) {
      await apiHandler(vercelReq, vercelRes);
      return;
    }

    nodeRes.statusCode = 404;
    nodeRes.end('Not found');
  } catch (err) {
    console.error('[api-dev] Request error:', err);
    if (!nodeRes.headersSent) {
      nodeRes.statusCode = 500;
      nodeRes.setHeader('Content-Type', 'application/json; charset=utf-8');
      nodeRes.end(
        JSON.stringify({
          error: { code: 'INTERNAL_ERROR', message: 'Local API dev server error.' },
        }),
      );
    } else if (!nodeRes.writableEnded) {
      nodeRes.end();
    }
  }
});

server.listen(PORT, () => {
  console.log(`[api-dev] Local API & /p/:id share server listening at http://localhost:${PORT}`);
});
