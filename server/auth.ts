import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { verifyFirebaseIdToken } from './security.ts';
import { store } from './store.ts';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export interface TokenPayload {
  userId: string;
  exp: number;
}

export function signSessionToken(userId: string): string {
  const payload: TokenPayload = {
    userId,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!encoded || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.userId || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  userId?: string;
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const [scheme, token] = authHeader.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) return null;
  return token;
}

async function resolveAuthenticatedUserId(req: Request): Promise<string | null> {
  const bearerToken = extractBearerToken(req.headers.authorization);
  if (bearerToken) {
    const payload = verifySessionToken(bearerToken);
    if (payload && store.findUserById(payload.userId)) {
      return payload.userId;
    }
    if (bearerToken.split('.').length === 3) {
      const verified = await verifyFirebaseIdToken(bearerToken);
      if (verified) {
        const existingByUid = store.findUserByFirebaseUid(verified.uid);
        if (existingByUid) return existingByUid.id;
        if (
          verified.emailVerified ||
          verified.signInProvider === 'password' ||
          verified.signInProvider === 'google.com'
        ) {
          const { user } = store.findOrCreateFirebaseUser({
            firebaseUid: verified.uid,
            email: verified.email,
            displayName: verified.displayName,
            emailVerified: verified.emailVerified,
          });
          return user.id;
        }
      }
    }
  }

  const fbHeader = req.headers['x-firebase-token'];
  if (typeof fbHeader === 'string' && fbHeader.split('.').length === 3) {
    const verified = await verifyFirebaseIdToken(fbHeader);
    if (verified) {
      const existingByUid = store.findUserByFirebaseUid(verified.uid);
      if (existingByUid) return existingByUid.id;
      if (
        verified.emailVerified ||
        verified.signInProvider === 'password' ||
        verified.signInProvider === 'google.com'
      ) {
        const { user } = store.findOrCreateFirebaseUser({
          firebaseUid: verified.uid,
          email: verified.email,
          displayName: verified.displayName,
          emailVerified: verified.emailVerified,
        });
        return user.id;
      }
    }
  }

  return null;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = await resolveAuthenticatedUserId(req);
    if (!userId) {
      res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
      return;
    }
    req.userId = userId;
    next();
  } catch {
    res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
  }
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = await resolveAuthenticatedUserId(req);
    if (userId) {
      req.userId = userId;
    }
  } catch {
    // Non-blocking optional auth
  }
  next();
}
