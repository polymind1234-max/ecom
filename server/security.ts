import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { Request, Response, NextFunction } from 'express';

// Load Firebase public config once for server-side ID token verification
let firebaseApiKey = (process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY || '').trim();
let firebaseProjectId = (
  process.env.VITE_FIREBASE_PROJECT_ID ||
  process.env.FIREBASE_PROJECT_ID ||
  ''
).trim();

try {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidatePaths = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(currentDir, '..', 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidatePaths) {
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        apiKey?: string;
        projectId?: string;
      };
      if (!firebaseApiKey && parsed.apiKey) firebaseApiKey = parsed.apiKey.trim();
      if (!firebaseProjectId && parsed.projectId) firebaseProjectId = parsed.projectId.trim();
      break;
    }
  }
} catch {
  // Use env overrides if config file cannot be read
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

export function securityHeadersMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader(
    'Permissions-Policy',
    'camera=(self), microphone=(self), geolocation=(), payment=()'
  );
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://accounts.google.com https://www.gstatic.com https://ssl.gstatic.com https://www.google.com https://www.googleapis.com https://*.firebaseapp.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https:",
      "media-src 'self' blob: https:",
      "connect-src 'self' wss: ws: https:",
      "frame-src 'self' https://accounts.google.com https://apis.google.com https://*.firebaseapp.com https://*.google.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ')
  );
  next();
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function sanitizeJsonObject(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  }
  if (Array.isArray(value)) {
    return value.slice(0, 100).map((item) => sanitizeJsonObject(item, depth + 1));
  }
  if (typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(k)) continue;
      clean[k] = sanitizeJsonObject(v, depth + 1);
    }
    return clean;
  }
  return value;
}

export function inputSanitizerMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    req.body = sanitizeJsonObject(req.body);
  }
  next();
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  message?: string;
}) {
  const buckets = new Map<string, RateBucket>();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, Math.max(30_000, options.windowMs));
  cleanup.unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getClientIp(req);
    const now = Date.now();
    let bucket = buckets.get(ip);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(ip, bucket);
    }
    bucket.count += 1;
    if (bucket.count > options.maxRequests) {
      const retryAfterSec = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(Math.max(1, retryAfterSec)));
      res.status(429).json({
        error: options.message || 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }
    next();
  };
}

// Brute-force login protection
const loginFailures = new Map<string, { count: number; lockedUntil: number }>();
const loginCleanup = setInterval(() => {
  const now = Date.now();
  for (const [k, v] of loginFailures.entries()) {
    if (v.lockedUntil > 0 && v.lockedUntil < now - 600_000) {
      loginFailures.delete(k);
    }
  }
}, 300_000);
loginCleanup.unref();

export function isLoginBlocked(identifier: string, ip: string): boolean {
  const key = `${ip}::${identifier.trim().toLowerCase()}`;
  const rec = loginFailures.get(key);
  if (!rec) return false;
  if (rec.lockedUntil > Date.now()) return true;
  if (rec.lockedUntil > 0 && rec.lockedUntil <= Date.now()) {
    loginFailures.delete(key);
  }
  return false;
}

export function recordLoginFailure(identifier: string, ip: string): void {
  const key = `${ip}::${identifier.trim().toLowerCase()}`;
  const rec = loginFailures.get(key) || { count: 0, lockedUntil: 0 };
  rec.count += 1;
  if (rec.count >= 8) {
    rec.lockedUntil = Date.now() + 5 * 60 * 1000;
  }
  loginFailures.set(key, rec);
}

export function clearLoginFailures(identifier: string, ip: string): void {
  const key = `${ip}::${identifier.trim().toLowerCase()}`;
  loginFailures.delete(key);
}

export interface DetectedMedia {
  ext: 'png' | 'jpg' | 'webp' | 'mp4' | 'webm' | 'mov';
  mime: string;
  kind: 'image' | 'video';
}

export function detectMediaSignature(buf: Buffer): DetectedMedia | null {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png', kind: 'image' };
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg', kind: 'image' };
  }

  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp', kind: 'image' };
  }

  // WEBM / Matroska EBML header: 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { ext: 'webm', mime: 'video/webm', kind: 'video' };
  }

  // MP4 / QuickTime MOV: ....ftyp
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii');
    if (brand === 'qt  ') {
      return { ext: 'mov', mime: 'video/quicktime', kind: 'video' };
    }
    return { ext: 'mp4', mime: 'video/mp4', kind: 'video' };
  }

  return null;
}

export function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function sanitizeIdentifierCode(value: unknown, maxLen = 32): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[^a-zA-Z0-9\-]/g, '')
    .trim()
    .slice(0, maxLen);
}

const GOOGLE_SECURETOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let cachedCertsExpiresAt = 0;
let lastForcedCertRefreshAt = 0;

async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && Object.keys(cachedCerts).length > 0 && now < cachedCertsExpiresAt) {
    return cachedCerts;
  }
  if (forceRefresh && now - lastForcedCertRefreshAt < 60_000 && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  if (forceRefresh) {
    lastForcedCertRefreshAt = now;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(GOOGLE_SECURETOKEN_CERTS_URL, { signal: controller.signal });
    if (!res.ok) return cachedCerts;
    const certs = (await res.json()) as Record<string, string>;
    if (!certs || typeof certs !== 'object') return cachedCerts;

    const cc = res.headers.get('cache-control') || '';
    const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
    const maxAgeMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600_000;
    cachedCerts = certs;
    cachedCertsExpiresAt = Date.now() + maxAgeMs;
    return cachedCerts;
  } catch {
    return cachedCerts;
  } finally {
    clearTimeout(timeout);
  }
}

function decodeJwtPart<T>(segment: string): T | null {
  try {
    const json = Buffer.from(segment, 'base64url').toString('utf8');
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

export interface VerifiedFirebaseTokenUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  signInProvider?: string;
}

async function verifyFirebaseJwtWithGoogleCerts(
  idToken: string
): Promise<VerifiedFirebaseTokenUser | null> {
  if (!firebaseProjectId) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, signatureB64] = parts;
  if (!headerB64 || !payloadB64 || !signatureB64) return null;

  const header = decodeJwtPart<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeJwtPart<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
    firebase?: { sign_in_provider?: string };
  }>(payloadB64);

  if (!header || !payload) return null;
  if (header.alg !== 'RS256' || !header.kid || typeof header.kid !== 'string') return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== firebaseProjectId) return null;
  if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) return null;
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 300) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 600) return null;
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 600) return null;

  let certs = await getGooglePublicCerts(false);
  let pem = certs[header.kid];
  if (!pem) {
    certs = await getGooglePublicCerts(true);
    pem = certs[header.kid];
  }
  if (!pem) return null;

  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signatureValid = verifier.verify(pem, Buffer.from(signatureB64, 'base64url'));
    if (!signatureValid) return null;
  } catch {
    return null;
  }

  const email = typeof payload.email === 'string' ? payload.email.trim() : '';
  if (!email) return null;

  return {
    uid: payload.sub,
    email,
    emailVerified: Boolean(payload.email_verified),
    displayName:
      typeof payload.name === 'string' && payload.name.trim()
        ? payload.name.trim()
        : email.split('@')[0] || 'ecom User',
    signInProvider: payload.firebase?.sign_in_provider,
  };
}

export async function verifyFirebaseIdToken(
  idToken: string
): Promise<VerifiedFirebaseTokenUser | null> {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 8192) {
    return null;
  }

  // Primary: offline-capable cryptographic RS256 verification against Google Secure Token certs
  const jwtVerified = await verifyFirebaseJwtWithGoogleCerts(idToken);
  if (jwtVerified) {
    return jwtVerified;
  }

  // Fallback: Google Identity Toolkit accounts:lookup (requires unrestricted server API key)
  if (!firebaseApiKey) {
    return null;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        firebaseApiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: {
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
        providerUserInfo?: { providerId?: string }[];
      }[];
    };
    const u = data.users?.[0];
    if (!u?.localId || !u.email) return null;
    return {
      uid: u.localId,
      email: u.email,
      emailVerified: Boolean(u.emailVerified),
      displayName: u.displayName || u.email.split('@')[0] || 'ecom User',
      signInProvider: u.providerUserInfo?.[0]?.providerId,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export interface ContentSafetyResult {
  flagged: boolean;
  blocked: boolean;
  severity: 'low' | 'medium' | 'high';
  reasons: string[];
}

const SCAM_RULES: {
  pattern: RegExp;
  reason: string;
  severity: 'medium' | 'high';
  block: boolean;
}[] = [
  {
    pattern: /\b(bit\.ly|tinyurl\.com|cutt\.ly|rb\.gy|goo\.gl|t\.me)\/\S+/i,
    reason: 'External shortened or Telegram link detected (anti-phishing protection).',
    severity: 'high',
    block: true,
  },
  {
    pattern: /https?:\/\/\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?/i,
    reason: 'Raw IP URL detected (anti-phishing protection).',
    severity: 'high',
    block: true,
  },
  {
    pattern: /\b(send|share|give|tell)\b.{0,30}\b(4[- ]?digit|handover|secret|mpesa|m-pesa)\s*pin\b/i,
    reason: 'Attempt to solicit a 4-digit Handover PIN or M-Pesa PIN.',
    severity: 'high',
    block: true,
  },
  {
    pattern: /\b[A-Z0-9]{8,12}\s+confirmed\.?\s*you\s+have\s+received\s+(ksh|kes)/i,
    reason: 'Possible fake M-Pesa SMS confirmation text pasted.',
    severity: 'high',
    block: true,
  },
  {
    pattern:
      /\b(pay outside (?:the )?(?:app|escrow|ecom)|avoid escrow|skip escrow|pay directly to my (?:personal )?(?:number|till|paybill)|send (?:a )?deposit first)\b/i,
    reason: 'Off-platform payment or advance-fee scam lure detected.',
    severity: 'high',
    block: true,
  },
  {
    pattern: /\b(double your money|crypto airdrop|guaranteed returns|wire via western union)\b/i,
    reason: 'Known advance-fee / financial scam keywords detected.',
    severity: 'high',
    block: true,
  },
  {
    pattern: /\b(wa\.me\/|chat\.whatsapp\.com\/|whatsapp me|dm me on whatsapp|text me on telegram)\b/i,
    reason: 'Off-platform contact redirect mentioned (flag for review).',
    severity: 'medium',
    block: false,
  },
];

// Short-window duplicate content tracker per user to stop automated spam floods
const recentUserSubmissions = new Map<string, { sig: string; count: number; windowStart: number }>();
const spamCleanup = setInterval(() => {
  const cutoff = Date.now() - 180_000;
  for (const [k, v] of recentUserSubmissions.entries()) {
    if (v.windowStart < cutoff) recentUserSubmissions.delete(k);
  }
}, 120_000);
spamCleanup.unref();

export function assessContentSafety(params: {
  userId?: string;
  kind: 'listing' | 'message' | 'offer' | 'ticket';
  text: string;
  price?: number;
  categoryAvgPrice?: number;
}): ContentSafetyResult {
  const normalized = String(params.text || '')
    .trim()
    .replace(/\s+/g, ' ');
  const reasons: string[] = [];
  let blocked = false;
  let severity: 'low' | 'medium' | 'high' = 'low';

  for (const rule of SCAM_RULES) {
    if (rule.pattern.test(normalized)) {
      reasons.push(rule.reason);
      if (rule.block) blocked = true;
      if (rule.severity === 'high') severity = 'high';
      else if (severity === 'low') severity = 'medium';
    }
  }

  // Excessive repeated characters or link spam
  if (/(.)\1{14,}/.test(normalized)) {
    reasons.push('Excessive repeated character spam detected.');
    blocked = true;
    severity = 'high';
  }
  const urlMatches = normalized.match(/https?:\/\/\S+/gi);
  if (urlMatches && urlMatches.length > 2) {
    reasons.push('Multiple external URLs detected in a single submission.');
    blocked = true;
    severity = 'high';
  }

  // Duplicate spam flood check per user inside a 2-minute window
  if (params.userId && normalized.length >= 6) {
    const sig = `${params.kind}:${normalized.toLowerCase().slice(0, 120)}`;
    const now = Date.now();
    const prev = recentUserSubmissions.get(params.userId);
    if (!prev || now - prev.windowStart > 120_000 || prev.sig !== sig) {
      recentUserSubmissions.set(params.userId, { sig, count: 1, windowStart: now });
    } else {
      prev.count += 1;
      if (prev.count >= 3) {
        reasons.push('Duplicate spam flood detected. Please wait before posting identical content.');
        blocked = true;
        severity = 'high';
      }
    }
  }

  // Soft price anomaly flag for listings (< 8% of category guide avg on items over KSh 5000 avg)
  if (
    params.kind === 'listing' &&
    typeof params.price === 'number' &&
    typeof params.categoryAvgPrice === 'number' &&
    params.categoryAvgPrice >= 5000 &&
    params.price > 0 &&
    params.price < params.categoryAvgPrice * 0.08
  ) {
    reasons.push(
      `Listed price (KSh ${params.price.toLocaleString()}) is unusually low compared to category typical value.`
    );
    if (severity === 'low') severity = 'medium';
  }

  return {
    flagged: reasons.length > 0,
    blocked,
    severity,
    reasons,
  };
}

