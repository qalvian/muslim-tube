// api/lib/http.ts
import { ZodError } from "zod";
var MAX_BODY_BYTES = 256 * 1024;
var FORBIDDEN_KEYS = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
var ADMIN_2FA_COOKIE_NAME = "mt_admin_2fa";
var COOKIE_MAX_AGE_SEC = 365 * 24 * 60 * 60;
function getCookie(req, name) {
  const header = req.headers.cookie;
  if (typeof header !== "string" || !header) return "";
  for (const part of header.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(eqIdx + 1).trim());
      } catch {
        return part.slice(eqIdx + 1).trim();
      }
    }
  }
  return "";
}
function buildCookieAttributes(req, maxAgeSec) {
  const host = typeof req.headers.host === "string" ? req.headers.host.toLowerCase() : "";
  const origin = typeof req.headers.origin === "string" ? req.headers.origin.toLowerCase() : "";
  const forwardedProto = typeof req.headers["x-forwarded-proto"] === "string" ? req.headers["x-forwarded-proto"].toLowerCase() : "";
  const isHttps = forwardedProto === "https" || origin.startsWith("https://") || process.env.NODE_ENV === "production";
  let sameSite = "Strict";
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost !== host) {
        sameSite = isHttps ? "None" : "Lax";
      }
    } catch {
      sameSite = "Strict";
    }
  }
  return `Path=/api; HttpOnly; SameSite=${sameSite}${isHttps ? "; Secure" : ""}; Max-Age=${maxAgeSec}`;
}
function setAdmin2faCookie(req, res, token) {
  const attrs = buildCookieAttributes(req, COOKIE_MAX_AGE_SEC);
  res.setHeader("Set-Cookie", `${ADMIN_2FA_COOKIE_NAME}=${encodeURIComponent(token)}; ${attrs}`);
}
function clearAdmin2faCookie(req, res) {
  const attrs = buildCookieAttributes(req, 0);
  res.setHeader("Set-Cookie", `${ADMIN_2FA_COOKIE_NAME}=; ${attrs}`);
}
var ApiError = class extends Error {
  status;
  code;
  extra;
  constructor(status, code, message, extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
};
function getClientIp(req) {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0].trim().slice(0, 64);
  }
  const realIp = req.headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim().slice(0, 64);
  }
  return req.socket?.remoteAddress?.slice(0, 64) ?? "unknown";
}
function applyCors(req, res) {
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
  const allowedRaw = process.env.ALLOWED_ORIGINS?.trim() ?? "";
  const publicBaseUrl = (process.env.PUBLIC_BASE_URL?.trim() || "").replace(/\/+$/, "");
  const isRealProduction = process.env.VERCEL_ENV === "production" || process.env.NODE_ENV === "production" && !process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const allowedOrigins = allowedRaw.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter((s) => {
    if (!s) return false;
    if (isRealProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(s)) {
      return false;
    }
    return true;
  });
  const effectiveAllowed = /* @__PURE__ */ new Set([...allowedOrigins, ...publicBaseUrl ? [publicBaseUrl] : []]);
  res.setHeader("Vary", "Origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Cache-Control", "no-store");
  if (origin) {
    if (!effectiveAllowed.has(origin)) {
      res.status(403).json({
        error: {
          code: "CORS_FORBIDDEN",
          message: "Origin is not allowed."
        }
      });
      return false;
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Authorization, Content-Type, X-Admin-2FA, X-Admin-2FA-Stepup, X-Admin-Client, If-None-Match"
    );
    res.setHeader("Access-Control-Expose-Headers", "X-Admin-2FA-Refresh, ETag");
    res.setHeader("Access-Control-Max-Age", "86400");
  }
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return false;
  }
  return true;
}
function assertNoForbiddenKeys(value, depth = 0) {
  if (depth > 25 || value === null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) {
      assertNoForbiddenKeys(item, depth + 1);
    }
    return;
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new ApiError(400, "INVALID_PAYLOAD", "Forbidden key in request payload.");
    }
    assertNoForbiddenKeys(value[key], depth + 1);
  }
}
function parseBody(req, schema) {
  const declaredLen = Number(req.headers["content-length"] ?? "0");
  if (Number.isFinite(declaredLen) && declaredLen > MAX_BODY_BYTES) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request payload is too large.");
  }
  let parsedRaw;
  try {
    if (typeof req.body === "string") {
      if (Buffer.byteLength(req.body, "utf8") > MAX_BODY_BYTES) {
        throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request payload is too large.");
      }
      parsedRaw = JSON.parse(req.body);
    } else if (Buffer.isBuffer(req.body)) {
      if (req.body.byteLength > MAX_BODY_BYTES) {
        throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request payload is too large.");
      }
      parsedRaw = JSON.parse(req.body.toString("utf8"));
    } else {
      parsedRaw = req.body ?? {};
      const approxLen = Buffer.byteLength(JSON.stringify(parsedRaw), "utf8");
      if (approxLen > MAX_BODY_BYTES) {
        throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request payload is too large.");
      }
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
  assertNoForbiddenKeys(parsedRaw);
  try {
    return schema.parse(parsedRaw);
  } catch (err) {
    if (err instanceof ZodError) {
      const firstIssue = err.issues[0];
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        firstIssue?.message ?? "Invalid request payload."
      );
    }
    throw new ApiError(400, "VALIDATION_ERROR", "Invalid request payload.");
  }
}
function sendError(res, error) {
  if (error instanceof ApiError) {
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        ...error.extra
      }
    });
    return;
  }
  console.error("[API Internal Error]", error instanceof Error ? error.message : error);
  const message = error instanceof Error && process.env.NODE_ENV === "test" ? error.message : "An unexpected server error occurred.";
  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message
    }
  });
}
export {
  ADMIN_2FA_COOKIE_NAME,
  ApiError,
  applyCors,
  clearAdmin2faCookie,
  getClientIp,
  getCookie,
  parseBody,
  sendError,
  setAdmin2faCookie
};
