import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  buildShareOgImageUrl,
  formatRelativeTime,
  isSafeHttpUrl,
  resolveParagraphDir,
  sanitizeUntrustedText,
  type RichParagraph,
  type TextDirection,
} from '@muslimtube/shared';
import { getServerEnv } from './lib/env.js';
import { getAdminDb } from './lib/firebase.js';

const OPEN_APP_SCRIPT =
  "document.getElementById('openAppBtn')?.addEventListener('click',function(e){var f=e.currentTarget.getAttribute('data-fallback');if(f&&f.indexOf('muslimtube://')===0){setTimeout(function(){window.location.href=f;},250);}});";
const OPEN_APP_SCRIPT_HASH = crypto.createHash('sha256').update(OPEN_APP_SCRIPT, 'utf8').digest('base64');

function applyShareSecurityHeaders(res: VercelResponse): void {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    `default-src 'none'; img-src https://res.cloudinary.com data:; style-src 'unsafe-inline'; script-src 'sha256-${OPEN_APP_SCRIPT_HASH}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  );
}

function isAllowedImageUrl(url: string): boolean {
  if (!isSafeHttpUrl(url)) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'res.cloudinary.com';
  } catch {
    return false;
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderNotFoundHtml(publicBaseUrl: string, appDownloadUrl: string): string {
  const safeHome = escapeHtml(publicBaseUrl);
  const safeDownload = escapeHtml(appDownloadUrl);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex" />
  <title>Post unavailable · MuslimTube</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F5F9F6;color:#0B1410;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:24px;}
    .card{max-width:400px;width:100%;background:#fff;border:1px solid rgba(11,20,16,.08);border-radius:28px;padding:28px;text-align:center;box-shadow:0 8px 24px rgba(15,60,40,.08);}
    h1{margin:0 0 8px;font-size:20px;letter-spacing:-.02em;}
    p{margin:0 0 20px;font-size:14px;color:#5D6C64;line-height:1.5;}
    .btn{display:inline-block;padding:12px 22px;border-radius:999px;background:#0B1410;color:#fff;text-decoration:none;font-weight:600;font-size:14px;}
    .sub{display:inline-block;margin-top:12px;color:#0A7655;font-size:13px;font-weight:600;text-decoration:none;}
  </style>
</head>
<body>
  <main class="card">
    <h1>Post unavailable</h1>
    <p>This shared post may have been removed or is not publicly available.</p>
    <a class="btn" href="${safeDownload}">Get MuslimTube</a><br />
    <a class="sub" href="${safeHome}">Back to MuslimTube</a>
  </main>
</body>
</html>`;
}

function renderRichBlocksHtml(
  blocks?: RichParagraph[],
  fallbackText?: string,
  textDirection: TextDirection = 'auto',
): string {
  if (!blocks || blocks.length === 0) {
    return `<p dir="auto" style="margin:0 0 10px;line-height:1.8;">${escapeHtml(sanitizeUntrustedText(fallbackText || ''))}</p>`;
  }
  return blocks
    .map((b) => {
      const pText = b.runs.map((r) => sanitizeUntrustedText(r.text)).join('');
      const dir = resolveParagraphDir(pText, b.dir ?? textDirection);
      const inner = b.runs
        .map((r) => {
          let chunk = escapeHtml(sanitizeUntrustedText(r.text));
          if (r.bold) chunk = `<strong>${chunk}</strong>`;
          if (r.italic) chunk = `<em>${chunk}</em>`;
          if (r.underline) chunk = `<u>${chunk}</u>`;
          if (r.highlight) chunk = `<mark style="background:#fef08a;padding:1px 4px;border-radius:4px;">${chunk}</mark>`;
          return chunk;
        })
        .join('');
      return `<p dir="${escapeHtml(dir)}" style="margin:0 0 10px;line-height:1.85;text-align:start;">${inner}</p>`;
    })
    .join('');
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const env = getServerEnv();
  const postId = typeof req.query.id === 'string' ? req.query.id.trim() : '';

  applyShareSecurityHeaders(res);

  if (!postId || !/^[A-Za-z0-9_-]{4,128}$/.test(postId)) {
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    res.status(404).send(renderNotFoundHtml(env.publicBaseUrl, env.appDownloadUrl));
    return;
  }

  try {
    const snap = await getAdminDb().collection('posts').doc(postId).get();
    if (!snap.exists || snap.data()?.status !== 'approved') {
      res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
      res.status(404).send(renderNotFoundHtml(env.publicBaseUrl, env.appDownloadUrl));
      return;
    }

    const post = snap.data() as {
      postType?: 'image' | 'text';
      authorName?: string;
      authorRole?: string;
      caption?: string;
      textContent?: string;
      textBlocks?: RichParagraph[];
      textDirection?: TextDirection;
      publicId?: string;
      imageUrl?: string;
      createdAt?: number;
    };

    const isTextPost = post.postType === 'text';
    const isStaffAuthor = post.authorRole === 'admin' || post.authorRole === 'superadmin';
    const verifiedTickSvg = isStaffAuthor
      ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" style="vertical-align:middle;margin-inline-start:5px;"><path d="M12 1.75 14.55 3.3 17.5 3.05 18.65 5.8 21.3 7.15 20.85 10.1 22.4 12.6 20.5 14.95 20.65 17.95 17.85 18.95 16.45 21.55 13.5 21.05 11.05 22.6 8.65 20.9 5.7 21.25 4.45 18.55 1.75 17.25 2.15 14.3 0.65 11.8 2.5 9.45 2.3 6.45 5.1 5.4 6.45 2.8 9.4 3.25 12 1.75Z" fill="#1d9bf0"/><path d="M8.6 12.35 10.95 14.7 15.65 9.65" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`
      : '';
    const authorName = sanitizeUntrustedText(post.authorName || 'MuslimTube Member') || 'MuslimTube Member';
    const title = `${authorName} on MuslimTube`;
    const caption = sanitizeUntrustedText(post.caption || 'Shared on MuslimTube') || 'Shared on MuslimTube';
    const candidateOgImage = !isTextPost
      ? post.publicId
        ? buildShareOgImageUrl(env.cloudinaryCloudName, post.publicId)
        : post.imageUrl || ''
      : '';
    const ogImage = candidateOgImage && isAllowedImageUrl(candidateOgImage) ? candidateOgImage : '';
    const safeAppDownloadUrl = isSafeHttpUrl(env.appDownloadUrl) ? env.appDownloadUrl : env.publicBaseUrl;
    const richBodyHtml = isTextPost
      ? `<div style="margin:0 0 18px;padding:14px 16px;border-radius:12px;background:#fafbfa;border:1px solid rgba(11,20,16,.08);font-size:15px;">${renderRichBlocksHtml(post.textBlocks, post.textContent ?? caption, post.textDirection)}</div>`
      : caption
        ? `<p class="caption">${escapeHtml(caption)}</p>`
        : '';
    const pageUrl = `${env.publicBaseUrl}/p/${encodeURIComponent(postId)}`;
    const relativeTime = post.createdAt ? formatRelativeTime(post.createdAt) : '';
    const fallbackScheme = `muslimtube://p/${encodeURIComponent(postId)}`;
    const hostWithoutProto = env.publicBaseUrl.replace(/^https?:\/\//i, '');
    const androidIntentUrl = `intent://${hostWithoutProto}/p/${encodeURIComponent(postId)}#Intent;scheme=https;package=com.muslimtube.app;S.browser_fallback_url=${encodeURIComponent(env.appDownloadUrl)};end`;

    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=86400');
    res.status(200).send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(caption)}" />
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="MuslimTube" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(caption)}" />
  <meta property="og:url" content="${escapeHtml(pageUrl)}" />
  ${ogImage ? `<meta property="og:image" content="${escapeHtml(ogImage)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />` : `<meta name="twitter:card" content="summary" />`}
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(caption)}" />
  ${ogImage ? `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />` : ''}
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F5F9F6;color:#0B1410;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:20px;}
    .card{max-width:440px;width:100%;background:#fff;border:1px solid rgba(11,20,16,.08);border-radius:28px;overflow:hidden;box-shadow:0 20px 48px rgba(15,60,40,.14);}
    .head{display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-bottom:1px solid rgba(11,20,16,.06);}
    .author{font-weight:700;font-size:15px;}
    .time{font-size:12px;color:#5D6C64;}
    .brand{font-size:12px;font-weight:700;color:#0A7655;background:#DDF1E6;padding:4px 10px;border-radius:999px;}
    .media{display:block;width:100%;max-height:520px;object-fit:cover;background:#EEF6F1;}
    .body{padding:18px 20px 22px;}
    .caption{margin:0 0 18px;font-size:15px;line-height:1.45;color:#0B1410;}
    .actions{display:flex;flex-direction:column;gap:10px;}
    .btn-primary{display:flex;align-items:center;justify-content:center;height:48px;border-radius:999px;background:#0B1410;color:#fff;font-weight:700;font-size:15px;text-decoration:none;}
    .btn-secondary{display:flex;align-items:center;justify-content:center;height:44px;border-radius:999px;background:#E3F5EC;color:#0A7655;font-weight:600;font-size:14px;text-decoration:none;}
  </style>
</head>
<body>
  <article class="card">
    <header class="head">
      <div>
        <div class="author">${escapeHtml(authorName)}${verifiedTickSvg}</div>
        ${relativeTime ? `<div class="time">${escapeHtml(relativeTime)}</div>` : ''}
      </div>
      <span class="brand">MuslimTube</span>
    </header>
    ${ogImage ? `<img class="media" src="${escapeHtml(ogImage)}" alt="${escapeHtml(caption)}" />` : ''}
    <div class="body">
      ${richBodyHtml}
      <div class="actions">
        <a class="btn-primary" id="openAppBtn" href="${escapeHtml(androidIntentUrl)}" data-fallback="${escapeHtml(fallbackScheme)}">Open in MuslimTube</a>
        <a class="btn-secondary" href="${escapeHtml(safeAppDownloadUrl)}">Get the app</a>
      </div>
    </div>
  </article>
  <script>${OPEN_APP_SCRIPT}</script>
</body>
</html>`);
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    res.status(500).send(renderNotFoundHtml(env.publicBaseUrl, env.appDownloadUrl));
  }
}
