import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import compression from 'compression';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  hashPassword,
  optionalAuth,
  requireAuth,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  assessContentSafety,
  clearLoginFailures,
  createRateLimiter,
  detectMediaSignature,
  getClientIp,
  inputSanitizerMiddleware,
  isLoginBlocked,
  recordLoginFailure,
  sanitizeIdentifierCode,
  sanitizeText,
  securityHeadersMiddleware,
  verifyFirebaseIdToken,
} from './server/security.ts';
import {
  getDarajaPublicSummary,
  initiateDarajaStkPush,
  isDarajaConfigured,
  normalizeMpesaPhone,
  parseDarajaCallbackPayload,
  queryDarajaStkStatus,
  verifyWebhookToken,
} from './server/mpesa.ts';
import {
  CUSTOMER_CARE_EMAIL,
  isEmailDeliveryConfigured,
  isSmsDeliveryConfigured,
  sendBankWithdrawalNotifications,
  sendDeliveryReleasedNotifications,
  sendMpesaReceiptNotifications,
  sendOrderDispatchedNotifications,
  sendOrderPlacedNotifications,
  sendPodUnlockedPinNotifications,
  sendSellerNewOrderNotifications,
  sendSignupWelcomeNotifications,
  sendSupportTicketNotifications,
  sendTestNotifications,
  sendWebPushNotifications,
} from './server/notifications.ts';
import { store, type PendingOrderPayload } from './server/store.ts';
import type {
  CategoryId,
  DeliveryMethod,
  EmailNotificationLogEntry,
  ItemCondition,
  ListingChoiceGroup,
  LogisticsMilestone,
  NotificationChannel,
  Order,
  OrderPaymentStatus,
  OrderStatus,
  OwnershipRecord,
  PaymentOptionType,
  ProductIdentifiers,
  PushSubscriptionPayload,
  ScamReportReason,
  ShopProfile,
  StoreCategory,
  StorefrontLayoutTheme,
  StorePromotion,
  SupportTicketCategory,
  WsServerEvent,
} from './src/types.ts';

const CURRENT_TERMS_VERSION = '2026-04-ecom-v1';

const VALID_CATEGORIES: Exclude<CategoryId, 'all'>[] = [
  'electronics',
  'phones',
  'computing',
  'cameras',
  'watches',
  'bags',
  'beauty',
  'furniture',
  'kids',
  'instruments',
  'books',
  'sports',
  'tools',
  'motors',
  'collectibles',
];

const VALID_CONDITIONS: ItemCondition[] = [
  'New',
  'Open box',
  'Certified Refurbished',
  'Pre-owned',
  'Vintage',
];

const IS_VERCEL = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const PORT = Number(process.env.PORT) || 3000;
const SERVER_BOOT_BUILD_ID =
  (process.env.VERCEL_GIT_COMMIT_SHA && process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 8)) ||
  Date.now().toString(36);

function resolveAppBuildId(): string {
  try {
    const versionFile = path.resolve(process.cwd(), 'dist', 'version.json');
    if (fs.existsSync(versionFile)) {
      const parsed = JSON.parse(fs.readFileSync(versionFile, 'utf8')) as { buildId?: string };
      if (parsed?.buildId) return String(parsed.buildId);
    }
    const distHtml = path.resolve(process.cwd(), 'dist', 'index.html');
    if (fs.existsSync(distHtml)) {
      const htmlBuf = fs.readFileSync(distHtml);
      return crypto.createHash('sha1').update(htmlBuf).digest('hex').slice(0, 10);
    }
  } catch {
    // Fallback to process boot build ID
  }
  return SERVER_BOOT_BUILD_ID;
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(compression());
app.use(securityHeadersMiddleware);

app.get(['/api/version', '/version.json'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.json({ buildId: resolveAppBuildId(), serverTime: Date.now() });
});

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 40,
  message: 'Too many sign-in attempts. Please wait a few minutes and try again.',
});
const uploadLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxRequests: 60,
  message: 'Upload limit reached. Please wait a moment before uploading more files.',
});
const writeLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 120,
});
const readLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 600,
});

const UPLOAD_DIR = IS_VERCEL
  ? path.join('/tmp', 'ecom-data', 'uploads')
  : path.resolve(process.cwd(), 'data', 'uploads');

function ensureUploadDir(): void {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
}

function getMimeForExt(ext: string): string {
  switch (ext) {
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'mp4':
      return 'video/mp4';
    case 'webm':
      return 'video/webm';
    case 'mov':
      return 'video/quicktime';
    default:
      return 'application/octet-stream';
  }
}

// Binary camera photo & product video upload (no base64 bloat, up to 25MB)
app.post(
  '/api/uploads/media',
  uploadLimiter,
  requireAuth,
  express.raw({
    type: (req) => {
      const ct = (req.headers['content-type'] || '').toLowerCase();
      return (
        ct.startsWith('image/') ||
        ct.startsWith('video/') ||
        ct === 'application/octet-stream'
      );
    },
    limit: '25mb',
  }),
  async (req: AuthenticatedRequest, res) => {
    const bodyBuf = req.body;
    if (!Buffer.isBuffer(bodyBuf) || bodyBuf.length < 12) {
      res.status(400).json({ error: 'Valid photo or video file is required.' });
      return;
    }
    const detected = detectMediaSignature(bodyBuf);
    if (!detected) {
      res.status(400).json({
        error: 'Unsupported file format. Please upload PNG, JPEG, WebP, MP4, WebM, or MOV.',
      });
      return;
    }
    ensureUploadDir();
    const filename = `${crypto.randomUUID()}.${detected.ext}`;
    const target = path.resolve(UPLOAD_DIR, filename);
    if (!target.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload destination.' });
      return;
    }
    await fs.promises.writeFile(target, bodyBuf);
    store.saveUploadedMediaBlob(filename, detected.mime, bodyBuf);
    res.status(201).json({
      url: `/uploads/${filename}`,
      kind: detected.kind,
      mime: detected.mime,
    });
  }
);

app.use(express.json({ limit: '14mb' }));
app.use(inputSanitizerMiddleware);

// Serve uploaded seller product photos & videos safely across all devices (with HTTP Range + persistent DB recovery)
app.get('/uploads/:filename', (req, res) => {
  const filename = req.params.filename;
  if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|mp4|webm|mov)$/.test(filename)) {
    res.status(400).end();
    return;
  }
  const resolved = path.resolve(UPLOAD_DIR, filename);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
    res.status(400).end();
    return;
  }

  let fileExists = fs.existsSync(resolved);
  if (!fileExists) {
    const recovered = store.getUploadedMediaBlob(filename);
    if (recovered) {
      try {
        ensureUploadDir();
        fs.writeFileSync(resolved, recovered.buffer);
        fileExists = true;
      } catch {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.setHeader('Content-Type', recovered.mime);
        res.setHeader('Content-Length', String(recovered.buffer.length));
        res.end(recovered.buffer);
        return;
      }
    }
  }

  if (!fileExists) {
    res.status(404).end();
    return;
  }

  const ext = path.extname(filename).slice(1).toLowerCase();
  const mime = getMimeForExt(ext);
  const stat = fs.statSync(resolved);

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('Accept-Ranges', 'bytes');

  const range = req.headers.range;
  if (range && (ext === 'mp4' || ext === 'webm' || ext === 'mov')) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      res.status(416).end();
      return;
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(stat.size - 1, Number(match[2])) : stat.size - 1;
    if (start < 0 || start >= stat.size || end < start) {
      res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
    res.setHeader('Content-Length', String(end - start + 1));
    res.setHeader('Content-Type', mime);
    fs.createReadStream(resolved, { start, end }).pipe(res);
    return;
  }

  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Length', String(stat.size));
  fs.createReadStream(resolved).pipe(res);
});

interface ClientSocket extends WebSocket {
  socketId?: string;
  userId?: string;
  viewingListingId?: string;
  isAlive?: boolean;
  ip?: string;
  connectedAt?: number;
  lastActivityAt?: number;
  msgCount?: number;
  msgResetAt?: number;
}

const MAX_WS_PER_IP = 30;
const wsConnectionsByIp = new Map<string, number>();

const server = IS_VERCEL ? null : http.createServer(app);
const wss = server
  ? new WebSocketServer({
      server,
      path: '/ws',
      maxPayload: 64 * 1024,
    })
  : null;

function computeViewerCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  if (!wss) return counts;
  for (const client of wss.clients) {
    const c = client as ClientSocket;
    if (c.readyState === WebSocket.OPEN && c.viewingListingId) {
      counts[c.viewingListingId] = (counts[c.viewingListingId] || 0) + 1;
    }
  }
  return counts;
}

function sendJson(ws: WebSocket, event: WsServerEvent): void {
  if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 1024 * 1024) {
    ws.send(JSON.stringify(event));
  }
}

function broadcast(event: WsServerEvent): void {
  if (!wss) return;
  const raw = JSON.stringify(event);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN && client.bufferedAmount < 1024 * 1024) {
      client.send(raw);
    }
  }
}

function sendToUsers(userIds: string[], event: WsServerEvent): void {
  if (!wss) return;
  const targets = new Set(userIds);
  const raw = JSON.stringify(event);
  for (const client of wss.clients) {
    const c = client as ClientSocket;
    if (
      c.readyState === WebSocket.OPEN &&
      c.bufferedAmount < 1024 * 1024 &&
      c.userId &&
      targets.has(c.userId)
    ) {
      c.send(raw);
    }
  }
}

function sendOrderEventToParticipants(
  type: 'order:created' | 'order:updated',
  order: Order,
  ownershipRecord?: OwnershipRecord
): void {
  const sendForUser = (targetId: string, sanitized: Order) => {
    if (type === 'order:created') {
      sendToUsers([targetId], { type: 'order:created', payload: { order: sanitized } });
    } else {
      sendToUsers([targetId], {
        type: 'order:updated',
        payload: ownershipRecord ? { order: sanitized, ownershipRecord } : { order: sanitized },
      });
    }
  };
  sendForUser(order.buyerId, store.sanitizeOrderForUser(order, order.buyerId));
  const sellerIds = Array.from(new Set(order.items.map((i) => i.sellerId)));
  for (const sid of sellerIds) {
    if (sid !== order.buyerId) {
      sendForUser(sid, store.sanitizeOrderForUser(order, sid));
    }
  }
}

function dispatchWebPushToUsers(
  userIds: string[],
  payload: { title: string; body: string; url?: string; tag?: string }
): void {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;
  const subs = uniqueIds.flatMap((uid) => store.getPushSubscriptionsForUser(uid));
  if (subs.length === 0) return;
  const vapid = store.getOrCreateVapidKeys();
  void sendWebPushNotifications({
    subscriptions: subs,
    vapid,
    payload,
    onExpiredEndpoint: (endpoint) => store.removePushSubscriptionByEndpoint(endpoint),
  }).catch(() => {});
}

function broadcastPresence(): void {
  if (!wss) return;
  broadcast({
    type: 'presence:update',
    payload: { onlineCount: wss.clients.size },
  });
}

function broadcastViewerCount(listingId: string): void {
  if (!wss) return;
  const counts = computeViewerCounts();
  broadcast({
    type: 'listing:viewers',
    payload: { listingId, viewerCount: counts[listingId] || 0 },
  });
}

wss?.on('connection', (ws: ClientSocket, req) => {
  const fwd = req.headers['x-forwarded-for'];
  const ip =
    typeof fwd === 'string' && fwd.trim()
      ? fwd.split(',')[0].trim()
      : req.socket.remoteAddress || 'unknown';
  const currentForIp = wsConnectionsByIp.get(ip) || 0;
  if (currentForIp >= MAX_WS_PER_IP) {
    ws.close(1008, 'Connection limit reached');
    return;
  }
  ws.socketId = crypto.randomUUID().slice(0, 8);
  ws.ip = ip;
  ws.connectedAt = Date.now();
  ws.lastActivityAt = ws.connectedAt;
  wsConnectionsByIp.set(ip, currentForIp + 1);
  ws.isAlive = true;
  ws.msgCount = 0;
  ws.msgResetAt = Date.now() + 10_000;

  const initPage = store.queryListings({ includeEnded: true, limit: 60, page: 1 });
  const totalActiveCount = Object.values(initPage.categoryCounts).reduce((a, b) => a + b, 0);

  sendJson(ws, {
    type: 'sync:init',
    payload: {
      listings: initPage.listings,
      totalActiveCount,
      categoryCounts: initPage.categoryCounts,
      onlineCount: wss ? wss.clients.size : 0,
      treasury: store.getTreasury(),
      viewerCounts: computeViewerCounts(),
      serverTime: Date.now(),
      resetAt: store.getResetAt(),
      buildId: resolveAppBuildId(),
    },
  });
  broadcastPresence();

  ws.on('pong', () => {
    ws.isAlive = true;
    ws.lastActivityAt = Date.now();
    if (ws.userId) store.touchUserActivity(ws.userId);
  });

  ws.on('message', (data) => {
    const now = Date.now();
    ws.lastActivityAt = now;
    if (!ws.msgResetAt || now > ws.msgResetAt) {
      ws.msgCount = 0;
      ws.msgResetAt = now + 10_000;
    }
    ws.msgCount = (ws.msgCount || 0) + 1;
    if (ws.msgCount > 40) {
      return;
    }

    try {
      const msg = JSON.parse(data.toString()) as {
        type?: string;
        token?: string;
        listingId?: string;
        threadId?: string;
        recipientId?: string;
        isTyping?: boolean;
      };

      if (msg.type === 'auth:identify' && typeof msg.token === 'string') {
        const payload = verifySessionToken(msg.token);
        ws.userId = payload ? payload.userId : undefined;
        if (ws.userId) store.touchUserActivity(ws.userId);
        return;
      }

      if (msg.type === 'auth:logout') {
        ws.userId = undefined;
        return;
      }

      if (msg.type === 'listing:view') {
        const prev = ws.viewingListingId;
        const next = typeof msg.listingId === 'string' ? msg.listingId : undefined;
        ws.viewingListingId = next;
        if (ws.userId) store.touchUserActivity(ws.userId);
        if (prev && prev !== next) broadcastViewerCount(prev);
        if (next) broadcastViewerCount(next);
        return;
      }

      if (msg.type === 'listing:leave') {
        const prev = ws.viewingListingId;
        ws.viewingListingId = undefined;
        if (prev) broadcastViewerCount(prev);
        return;
      }

      if (
        msg.type === 'typing:set' &&
        ws.userId &&
        typeof msg.threadId === 'string' &&
        typeof msg.recipientId === 'string'
      ) {
        const sender = store.findUserById(ws.userId);
        if (sender) {
          sendToUsers([msg.recipientId], {
            type: 'typing:update',
            payload: {
              threadId: msg.threadId,
              userId: sender.id,
              userName: sender.displayName,
              isTyping: Boolean(msg.isTyping),
            },
          });
        }
      }
    } catch {
      // Ignore malformed WS frames
    }
  });

  ws.on('close', () => {
    if (ws.ip) {
      const count = wsConnectionsByIp.get(ws.ip) || 1;
      if (count <= 1) wsConnectionsByIp.delete(ws.ip);
      else wsConnectionsByIp.set(ws.ip, count - 1);
    }
    const prev = ws.viewingListingId;
    ws.viewingListingId = undefined;
    if (prev) broadcastViewerCount(prev);
    broadcastPresence();
  });
});

if (wss) {
  const heartbeatInterval = setInterval(() => {
    for (const client of wss.clients) {
      const c = client as ClientSocket;
      if (c.isAlive === false) {
        c.terminate();
        continue;
      }
      c.isAlive = false;
      c.ping();
    }
  }, 25000);
  heartbeatInterval.unref();

  const auctionInterval = setInterval(() => {
    const ended = store.expireDueAuctions();
    if (ended.length > 0) {
      const categoryCounts = store.getCategoryCounts();
      for (const lst of ended) {
        broadcast({ type: 'auction:ended', payload: { listing: lst, categoryCounts } });
      }
    }
  }, 2000);
  auctionInterval.unref();

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
    clearInterval(auctionInterval);
  });
}

function isSafeMediaRef(url: string): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (
    trimmed.startsWith('/src/assets/images/') ||
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('svg:')
  ) {
    return !trimmed.includes('..');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

// --- API Routes ---

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    serverTime: Date.now(),
    clients: wss ? wss.clients.size : 0,
    serverless: IS_VERCEL,
  });
});

app.get('/api/treasury', readLimiter, (_req, res) => {
  res.json({ treasury: store.getTreasury() });
});

app.post('/api/auth/register', authLimiter, async (req, res) => {
  const { displayName, email, password, location, phone, whatsapp, termsAccepted, termsVersion } =
    req.body as {
      displayName?: string;
      email?: string;
      password?: string;
      location?: string;
      phone?: string;
      whatsapp?: string;
      termsAccepted?: boolean;
      termsVersion?: string;
    };
  if (termsAccepted !== true) {
    res.status(400).json({
      error: 'Please read and accept the ecom User Agreement & Privacy Policy to create an account.',
    });
    return;
  }
  const cleanName = sanitizeText(displayName, 80);
  const cleanEmail = sanitizeText(email, 160);
  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Display name must be at least 2 characters.' });
    return;
  }
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (!password || typeof password !== 'string' || password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be 6–128 characters.' });
    return;
  }
  if (store.findUserByEmailOrUsername(cleanEmail)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  const cleanPhone = sanitizeText(phone, 32);
  const user = store.createUser({
    displayName: cleanName,
    email: cleanEmail,
    passwordHash: hashPassword(password),
    location: sanitizeText(location, 120) || 'Nairobi, Kenya',
    phone: cleanPhone,
    whatsapp: sanitizeText(whatsapp, 32) || cleanPhone,
    termsAcceptedVersion:
      typeof termsVersion === 'string' && termsVersion.trim()
        ? sanitizeText(termsVersion, 48)
        : CURRENT_TERMS_VERSION,
  });
  const token = signSessionToken(user.id);
  const sentEntries = await sendSignupWelcomeNotifications(user);
  for (const entry of sentEntries) {
    store.recordEmailLog(entry);
  }
  res.status(201).json({
    token,
    user,
    emailNotification: sentEntries[0] || null,
    notifications: sentEntries,
  });
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const { identifier, password, termsAccepted, termsVersion } = req.body as {
    identifier?: string;
    password?: string;
    termsAccepted?: boolean;
    termsVersion?: string;
  };
  if (termsAccepted !== true) {
    res.status(400).json({
      error: 'Please accept the ecom User Agreement & Privacy Policy before signing in.',
    });
    return;
  }
  const cleanId = sanitizeText(identifier, 160);
  const ip = getClientIp(req);
  if (!cleanId || !password || typeof password !== 'string') {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }
  if (isLoginBlocked(cleanId, ip)) {
    res.status(429).json({
      error: 'Too many wrong passwords. Please wait 5 minutes and try again.',
    });
    return;
  }
  const user = store.findUserByEmailOrUsername(cleanId);
  if (!user) {
    recordLoginFailure(cleanId, ip);
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }
  if (user.passwordHash.startsWith('fb:')) {
    res.status(401).json({
      error: 'This account uses Google Sign-In. Please click "Continue with Google" above.',
    });
    return;
  }
  if (!verifyPassword(password, user.passwordHash)) {
    recordLoginFailure(cleanId, ip);
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }
  clearLoginFailures(cleanId, ip);
  store.recordTermsAcceptance(
    user.id,
    typeof termsVersion === 'string' && termsVersion.trim()
      ? sanitizeText(termsVersion, 48)
      : CURRENT_TERMS_VERSION
  );
  const loggedUser = store.recordUserLogin(user.id) || store.toPublicUser(user);
  const token = signSessionToken(user.id);
  res.json({ token, user: loggedUser });
});

app.post('/api/auth/firebase', authLimiter, async (req, res) => {
  const { idToken, termsAccepted, termsVersion } = req.body as {
    idToken?: string;
    termsAccepted?: boolean;
    termsVersion?: string;
  };
  if (!idToken || typeof idToken !== 'string') {
    res.status(400).json({ error: 'Firebase sign-in token is required.' });
    return;
  }
  const verified = await verifyFirebaseIdToken(idToken);
  if (!verified) {
    res.status(401).json({
      error: 'Could not verify your Firebase sign-in token. Please try signing in again.',
    });
    return;
  }
  const existingByUid = store.findUserByFirebaseUid(verified.uid);
  const canAuthenticate =
    verified.emailVerified ||
    (verified.signInProvider === 'password' && (Boolean(existingByUid) || termsAccepted === true));
  if (!canAuthenticate) {
    res.status(401).json({
      error: 'Your Google or Firebase account email must be verified before signing in.',
    });
    return;
  }
  const existingUser =
    existingByUid ||
    (verified.emailVerified ? store.findUserByEmailOrUsername(verified.email) : undefined);
  const alreadyAcceptedTerms = Boolean(existingUser?.termsAcceptedVersion);
  if (termsAccepted !== true && !alreadyAcceptedTerms) {
    res.status(400).json({
      error: 'Please accept the ecom User Agreement & Privacy Policy to sign in with Google.',
      requiresTermsAcceptance: true,
    });
    return;
  }
  const { user, isNew } = store.findOrCreateFirebaseUser({
    firebaseUid: verified.uid,
    email: verified.email,
    displayName: verified.displayName,
    emailVerified: verified.emailVerified,
  });
  if (termsAccepted === true) {
    store.recordTermsAcceptance(
      user.id,
      typeof termsVersion === 'string' && termsVersion.trim()
        ? sanitizeText(termsVersion, 48)
        : CURRENT_TERMS_VERSION
    );
  }
  const refreshed = store.findUserById(user.id);
  const updatedUser = isNew
    ? refreshed
      ? store.toPublicUser(refreshed)
      : user
    : store.recordUserLogin(user.id) || (refreshed ? store.toPublicUser(refreshed) : user);
  const useFirebaseBearerToken = IS_VERCEL && !process.env.SESSION_SECRET;
  const token = useFirebaseBearerToken ? idToken : signSessionToken(updatedUser.id);
  let notifications: EmailNotificationLogEntry[] = [];
  if (isNew) {
    const entries = await sendSignupWelcomeNotifications(updatedUser);
    for (const e of entries) store.recordEmailLog(e);
    notifications = entries;
  }
  res.json({
    token,
    useFirebaseBearerToken,
    user: updatedUser,
    isNew,
    emailNotification: notifications[0] || null,
    notifications,
  });
});

app.post('/api/auth/firebase-link', authLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
  const { idToken } = (req.body || {}) as { idToken?: string };
  if (!idToken || typeof idToken !== 'string') {
    res.status(400).json({ error: 'Firebase token is required.' });
    return;
  }
  const verified = await verifyFirebaseIdToken(idToken);
  if (!verified || !verified.uid) {
    res.status(401).json({ error: 'Could not verify Firebase session token.' });
    return;
  }
  const existingUser = store.findUserById(req.userId!);
  if (!existingUser) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (verified.email && existingUser.email.toLowerCase() !== verified.email.toLowerCase()) {
    res.status(403).json({ error: 'Firebase token email does not match your signed-in account.' });
    return;
  }
  const updated = store.linkFirebaseUid(req.userId!, verified.uid);
  res.json({ user: updated || store.toPublicUser(existingUser) });
});

app.get('/api/auth/me', readLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const user = store.findUserById(req.userId!);
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user: store.toPublicUser(user) });
});

app.patch('/api/auth/profile', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { displayName, location, phone, whatsapp } = req.body as {
    displayName?: string;
    location?: string;
    phone?: string;
    whatsapp?: string;
  };
  const user = store.updateUserProfile(req.userId!, {
    displayName: displayName ? sanitizeText(displayName, 80) : undefined,
    location: typeof location === 'string' ? sanitizeText(location, 120) : undefined,
    phone: typeof phone === 'string' ? sanitizeText(phone, 32) : undefined,
    whatsapp: typeof whatsapp === 'string' ? sanitizeText(whatsapp, 32) : undefined,
  });
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  for (const lst of store.getListings()) {
    if (lst.sellerId === user.id) {
      broadcast({ type: 'listing:updated', payload: { listing: lst } });
    }
  }
  res.json({ user });
});

app.put('/api/shop/profile', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const body = (req.body || {}) as Partial<ShopProfile>;
  const safeBannerUrl =
    body.bannerUrl === ''
      ? ''
      : typeof body.bannerUrl === 'string' && isSafeMediaRef(body.bannerUrl)
      ? body.bannerUrl.trim()
      : undefined;
  const safeLogoUrl =
    body.logoUrl === ''
      ? ''
      : typeof body.logoUrl === 'string' && isSafeMediaRef(body.logoUrl)
      ? body.logoUrl.trim()
      : undefined;
  const safeLayoutTheme: StorefrontLayoutTheme | undefined =
    body.layoutTheme === 'classic_grid' ||
    body.layoutTheme === 'editorial_showcase' ||
    body.layoutTheme === 'boutique_minimal'
      ? body.layoutTheme
      : undefined;
  const safeStoreCategories: StoreCategory[] | undefined = Array.isArray(body.storeCategories)
    ? body.storeCategories.slice(0, 12).map((c, idx) => ({
        id: sanitizeIdentifierCode(String(c?.id || ''), 40) || `cat-${idx + 1}`,
        name: sanitizeText(String(c?.name || ''), 48),
        description: c?.description ? sanitizeText(String(c.description), 140) : undefined,
        sortOrder: typeof c?.sortOrder === 'number' ? c.sortOrder : idx,
      }))
    : undefined;
  const safeFeaturedIds = Array.isArray(body.featuredListingIds)
    ? body.featuredListingIds
        .map((id) => sanitizeIdentifierCode(String(id || ''), 64))
        .filter(Boolean)
        .slice(0, 8)
    : undefined;
  const safeSectionOrder = Array.isArray(body.sectionOrder)
    ? body.sectionOrder.filter(
        (s): s is 'featured' | 'promotions' | 'categories' | 'catalog' =>
          s === 'featured' || s === 'promotions' || s === 'categories' || s === 'catalog'
      )
    : undefined;

  const result = store.updateShopProfile(req.userId!, {
    shopName: body.shopName ? sanitizeText(body.shopName, 80) : undefined,
    shopSlug: body.shopSlug ? sanitizeText(body.shopSlug, 48) : undefined,
    shopTagline: typeof body.shopTagline === 'string' ? sanitizeText(body.shopTagline, 160) : undefined,
    shopBio: typeof body.shopBio === 'string' ? sanitizeText(body.shopBio, 800) : undefined,
    primaryCategory:
      typeof body.primaryCategory === 'string'
        ? (sanitizeText(body.primaryCategory, 40) as ShopProfile['primaryCategory'])
        : undefined,
    shopPhone: typeof body.shopPhone === 'string' ? sanitizeText(body.shopPhone, 32) : undefined,
    shopWhatsapp:
      typeof body.shopWhatsapp === 'string' ? sanitizeText(body.shopWhatsapp, 32) : undefined,
    shopEmail: typeof body.shopEmail === 'string' ? sanitizeText(body.shopEmail, 160) : undefined,
    shopAddress:
      typeof body.shopAddress === 'string' ? sanitizeText(body.shopAddress, 200) : undefined,
    pickupStationId:
      typeof body.pickupStationId === 'string' ? sanitizeText(body.pickupStationId, 64) : undefined,
    returnPolicy:
      typeof body.returnPolicy === 'string' ? sanitizeText(body.returnPolicy, 240) : undefined,
    businessHours:
      typeof body.businessHours === 'string' ? sanitizeText(body.businessHours, 120) : undefined,
    bannerUrl: safeBannerUrl,
    bannerPreset:
      body.bannerPreset === ''
        ? ''
        : typeof body.bannerPreset === 'string'
        ? sanitizeText(body.bannerPreset, 60)
        : undefined,
    logoUrl: safeLogoUrl,
    accentColor: typeof body.accentColor === 'string' ? sanitizeText(body.accentColor, 16) : undefined,
    heroHeadline: typeof body.heroHeadline === 'string' ? sanitizeText(body.heroHeadline, 140) : undefined,
    heroSubtitle: typeof body.heroSubtitle === 'string' ? sanitizeText(body.heroSubtitle, 260) : undefined,
    announcementBar:
      typeof body.announcementBar === 'string' ? sanitizeText(body.announcementBar, 160) : undefined,
    layoutTheme: safeLayoutTheme,
    storeCategories: safeStoreCategories,
    featuredListingIds: safeFeaturedIds,
    featuredSectionTitle:
      typeof body.featuredSectionTitle === 'string'
        ? sanitizeText(body.featuredSectionTitle, 80)
        : undefined,
    sectionOrder: safeSectionOrder,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  broadcast({
    type: 'shop:updated',
    payload: { sellerId: result.user.id, shopProfile: result.shopProfile },
  });
  for (const lst of result.updatedListings) {
    broadcast({ type: 'listing:updated', payload: { listing: lst } });
  }
  res.json({ user: result.user, shopProfile: result.shopProfile });
});

app.put('/api/shop/promotions', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { promotions } = (req.body || {}) as { promotions?: Partial<StorePromotion>[] };
  if (!Array.isArray(promotions)) {
    res.status(400).json({ error: 'Promotions array is required.' });
    return;
  }
  const cleanPromos = promotions.slice(0, 12).map((p) => ({
    ...p,
    title: typeof p?.title === 'string' ? sanitizeText(p.title, 90) : '',
    code: typeof p?.code === 'string' ? sanitizeIdentifierCode(p.code, 24) : undefined,
  }));
  const result = store.updateShopPromotions(req.userId!, cleanPromos);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  if (result.user.shopProfile) {
    broadcast({
      type: 'shop:updated',
      payload: { sellerId: result.user.id, shopProfile: result.user.shopProfile },
    });
  }
  res.json({ user: result.user, promotions: result.promotions });
});

app.post('/api/shop/campaigns', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { title, message, promoCode, featuredListingId } = (req.body || {}) as {
    title?: string;
    message?: string;
    promoCode?: string;
    featuredListingId?: string;
  };
  const result = store.createStorefrontCampaign(req.userId!, {
    title: sanitizeText(title, 100),
    message: sanitizeText(message, 500),
    promoCode: promoCode ? sanitizeIdentifierCode(promoCode, 24) : undefined,
    featuredListingId: featuredListingId ? sanitizeIdentifierCode(featuredListingId, 64) : undefined,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  if (result.user.shopProfile) {
    broadcast({
      type: 'shop:updated',
      payload: { sellerId: result.user.id, shopProfile: result.user.shopProfile },
    });
  }
  if (result.followerIds.length > 0) {
    sendToUsers(result.followerIds, {
      type: 'storefront:campaign_sent',
      payload: {
        sellerId: result.user.id,
        shopName: result.user.shopProfile?.shopName || result.user.displayName,
        campaign: result.campaign,
      },
    });
    dispatchWebPushToUsers(result.followerIds, {
      title: `${result.user.shopProfile?.shopName || result.user.displayName}: ${result.campaign.title}`,
      body: result.campaign.promoCode
        ? `${result.campaign.message} · Code: ${result.campaign.promoCode}`
        : result.campaign.message,
      url: `/?shop=${encodeURIComponent(result.user.id)}`,
      tag: `campaign-${result.campaign.id}`,
    });
  }
  res.status(201).json({ user: result.user, campaign: result.campaign });
});

app.get('/api/shops', readLimiter, (_req, res) => {
  res.json({ shops: store.getPublicStorefrontsList() });
});

app.get('/api/shops/:sellerId', readLimiter, optionalAuth, (req: AuthenticatedRequest, res) => {
  const user = store.findShopUser(sanitizeText(req.params.sellerId, 80));
  if (!user) {
    res.status(404).json({ error: 'Shop not found.' });
    return;
  }
  const feedback = store.getFeedbackForSeller(user.id);
  const listings = store.getListings().filter((l) => l.sellerId === user.id && l.status !== 'suspended');
  res.json({
    seller: store.toStorefrontSellerProfile(user),
    feedback,
    listings,
    isFollowing: store.isFollowingShop(user.id, req.userId),
  });
});

app.post('/api/shops/:sellerId/follow', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const result = store.toggleFollowShop(sanitizeText(req.params.sellerId, 80), req.userId!);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  broadcast({
    type: 'storefront:follow_updated',
    payload: {
      sellerId: result.sellerId,
      actorId: req.userId!,
      isFollowing: result.isFollowing,
      followerCount: result.followerCount,
    },
  });
  if (result.seller.shopProfile) {
    broadcast({
      type: 'shop:updated',
      payload: { sellerId: result.sellerId, shopProfile: result.seller.shopProfile },
    });
  }
  if (result.isFollowing) {
    const follower = store.findUserById(req.userId!);
    dispatchWebPushToUsers([result.sellerId], {
      title: 'New Storefront Follower',
      body: `${follower?.displayName || 'A buyer'} saved your shop (${result.followerCount} total followers).`,
      url: `/?shop=${encodeURIComponent(result.sellerId)}`,
      tag: `follow-${result.sellerId}`,
    });
  }
  res.json({
    sellerId: result.sellerId,
    isFollowing: result.isFollowing,
    followerCount: result.followerCount,
    seller: result.seller,
  });
});

app.post('/api/cart/validate-promo', readLimiter, optionalAuth, (req: AuthenticatedRequest, res) => {
  const { items, promoCode, orderRequestId } = (req.body || {}) as {
    items?: { listingId: string; quantity: number }[];
    promoCode?: string;
    orderRequestId?: string;
  };
  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Cart items are required.' });
    return;
  }
  const summary = store.validateCartPromotions({
    items,
    promoCode: typeof promoCode === 'string' ? sanitizeIdentifierCode(promoCode, 24) : undefined,
    orderRequestId: typeof orderRequestId === 'string' ? sanitizeText(orderRequestId, 64) : undefined,
    buyerId: req.userId,
  });
  res.json(summary);
});

app.put('/api/shop/bank-account', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const body = (req.body || {}) as {
    bankName?: string;
    bankCountry?: string;
    currency?: 'KES' | 'USD';
    accountHolderName?: string;
    accountNumber?: string;
    branchOrSwiftCode?: string;
    accountType?: 'checking' | 'savings' | 'business';
  };
  const result = store.updateSellerBankAccount(req.userId!, {
    bankName: sanitizeText(body.bankName, 100),
    bankCountry: sanitizeText(body.bankCountry, 60) || 'Kenya',
    currency: body.currency === 'USD' ? 'USD' : 'KES',
    accountHolderName: sanitizeText(body.accountHolderName, 100),
    accountNumber: typeof body.accountNumber === 'string' ? body.accountNumber.trim() : '',
    branchOrSwiftCode: sanitizeText(body.branchOrSwiftCode, 32),
    accountType:
      body.accountType === 'savings' || body.accountType === 'business'
        ? body.accountType
        : 'checking',
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  sendToUsers([result.user.id], {
    type: 'payout:updated',
    payload: {
      userId: result.user.id,
      availablePayoutBalance: result.user.availablePayoutBalance,
      totalWithdrawnToBank: result.user.totalWithdrawnToBank,
      bankAccountMasked: result.user.bankAccountMasked,
    },
  });
  res.json({ user: result.user });
});

app.get('/api/shop/withdrawals', readLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ withdrawals: store.getBankWithdrawalsForSeller(req.userId!) });
});

app.post('/api/shop/withdraw', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { amount } = (req.body || {}) as { amount?: number };
  const result = store.withdrawToBankAccount(
    req.userId!,
    amount !== undefined && amount !== null ? Number(amount) : undefined
  );
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  sendToUsers([result.user.id], {
    type: 'payout:updated',
    payload: {
      userId: result.user.id,
      availablePayoutBalance: result.user.availablePayoutBalance,
      totalWithdrawnToBank: result.user.totalWithdrawnToBank,
      bankAccountMasked: result.user.bankAccountMasked,
      withdrawal: result.withdrawal,
    },
  });

  void sendBankWithdrawalNotifications(result.user, result.withdrawal).then((entries) => {
    for (const entry of entries) {
      store.recordEmailLog(entry);
      sendToUsers([result.user.id], { type: 'email:notification_sent', payload: { entry } });
    }
  });

  dispatchWebPushToUsers([result.user.id], {
    title: 'Bank Withdrawal Settled',
    body: `KSh ${result.withdrawal.amount.toLocaleString()} transferred to ${result.withdrawal.bankName} (••••${result.withdrawal.accountLast4}).`,
    url: '/?mode=seller&tab=payouts',
    tag: `payout-${result.withdrawal.id}`,
  });

  res.status(201).json({ user: result.user, withdrawal: result.withdrawal });
});

app.get('/api/payments/config', readLimiter, (_req, res) => {
  const daraja = getDarajaPublicSummary();
  const email = isEmailDeliveryConfigured();
  const sms = isSmsDeliveryConfigured();
  res.json({
    darajaConfigured: daraja.darajaConfigured,
    mpesaEnv: daraja.mpesaEnv,
    emailConfigured: email.configured,
    emailProvider: email.provider,
    smsConfigured: sms.configured,
    smsProvider: sms.provider,
  });
});

app.get('/api/notifications/email', readLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const email = isEmailDeliveryConfigured();
  const sms = isSmsDeliveryConfigured();
  res.json({
    logs: store.getEmailLogsForUser(req.userId!),
    emailConfigured: email.configured,
    emailProvider: email.provider,
    smsConfigured: sms.configured,
    smsProvider: sms.provider,
  });
});

app.patch('/api/notifications/email-preference', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { enabled } = req.body as { enabled?: boolean };
  const user = store.setUserEmailNotifications(req.userId!, Boolean(enabled));
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user });
});

app.patch('/api/notifications/preferences', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { notificationChannel, emailNotificationsEnabled, phoneNotificationsEnabled } = req.body as {
    notificationChannel?: NotificationChannel;
    emailNotificationsEnabled?: boolean;
    phoneNotificationsEnabled?: boolean;
  };
  const user = store.setUserNotificationPreferences(req.userId!, {
    notificationChannel,
    emailNotificationsEnabled,
    phoneNotificationsEnabled,
  });
  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user });
});

app.post('/api/notifications/test-email', writeLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
  const stored = store.findUserById(req.userId!);
  if (!stored) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const { channel } = (req.body || {}) as { channel?: NotificationChannel };
  const pubUser = store.toPublicUser(stored);
  const entries = await sendTestNotifications(pubUser, channel);
  for (const entry of entries) {
    store.recordEmailLog(entry);
    sendToUsers([pubUser.id], {
      type: 'email:notification_sent',
      payload: { entry },
    });
  }
  res.json({ entry: entries[0], entries });
});

app.get('/api/push/vapid-key', readLimiter, (_req, res) => {
  const vapid = store.getOrCreateVapidKeys();
  res.json({ publicKey: vapid.publicKey });
});

app.get('/api/push/status', readLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const subs = store.getPushSubscriptionsForUser(req.userId!);
  res.json({
    enabled: subs.length > 0,
    deviceCount: subs.length,
    endpoints: subs.map((s) => s.endpoint),
  });
});

app.post('/api/push/subscribe', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { subscription } = (req.body || {}) as { subscription?: PushSubscriptionPayload };
  if (!subscription) {
    res.status(400).json({ error: 'Browser push subscription payload is required.' });
    return;
  }
  const result = store.savePushSubscription({
    userId: req.userId!,
    subscription,
    userAgent: req.header('user-agent') || '',
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.status(201).json({
    ok: true,
    user: result.user,
    subscriptionId: result.record.id,
  });
});

app.post('/api/push/unsubscribe', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { endpoint } = (req.body || {}) as { endpoint?: string };
  const user = store.removePushSubscription({
    userId: req.userId!,
    endpoint: typeof endpoint === 'string' ? endpoint.trim() : undefined,
  });
  res.json({ ok: true, user });
});

app.post('/api/push/test', writeLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
  const subs = store.getPushSubscriptionsForUser(req.userId!);
  if (subs.length === 0) {
    res.status(400).json({
      error: 'No active push subscription found for this account. Enable browser notifications first.',
    });
    return;
  }
  const vapid = store.getOrCreateVapidKeys();
  const outcome = await sendWebPushNotifications({
    subscriptions: subs,
    vapid,
    payload: {
      title: 'ecom Live Push Ready',
      body: 'You will now receive instant alerts for orders, bids, offers, messages, and bank payouts.',
      url: '/',
      tag: 'ecom-test-push',
    },
    onExpiredEndpoint: (endpoint) => store.removePushSubscriptionByEndpoint(endpoint),
  });
  res.json({ ok: outcome.delivered > 0, ...outcome });
});

// JSON base64 upload fallback (verifies magic bytes too)
app.post('/api/uploads', uploadLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
  const { dataUrl } = req.body as { dataUrl?: string };
  if (!dataUrl || typeof dataUrl !== 'string') {
    res.status(400).json({ error: 'Media data is required.' });
    return;
  }
  const match = dataUrl.match(
    /^data:(image\/(png|jpeg|jpg|webp)|video\/(mp4|webm|quicktime));base64,([A-Za-z0-9+/=]+)$/
  );
  if (!match) {
    res.status(400).json({ error: 'Only PNG, JPEG, WebP photos or MP4, WebM, MOV videos are supported.' });
    return;
  }
  const buffer = Buffer.from(match[4], 'base64');
  if (buffer.length > 10 * 1024 * 1024) {
    res.status(400).json({ error: 'File exceeds 10MB JSON limit. Use binary upload.' });
    return;
  }
  const detected = detectMediaSignature(buffer);
  if (!detected) {
    res.status(400).json({ error: 'File content did not match an allowed photo or video.' });
    return;
  }
  ensureUploadDir();
  const filename = `${crypto.randomUUID()}.${detected.ext}`;
  const target = path.resolve(UPLOAD_DIR, filename);
  if (!target.startsWith(UPLOAD_DIR + path.sep)) {
    res.status(400).json({ error: 'Invalid upload target.' });
    return;
  }
  await fs.promises.writeFile(target, buffer);
  store.saveUploadedMediaBlob(filename, detected.mime, buffer);
  res.status(201).json({ url: `/uploads/${filename}`, kind: detected.kind, mime: detected.mime });
});

app.get('/api/listings', readLimiter, (req, res) => {
  const q = typeof req.query.q === 'string' ? sanitizeText(req.query.q, 120) : '';
  const category =
    typeof req.query.category === 'string' && VALID_CATEGORIES.includes(req.query.category as Exclude<CategoryId, 'all'>)
      ? req.query.category
      : 'all';
  const conditionParam = typeof req.query.condition === 'string' ? req.query.condition : '';
  const conditions = conditionParam
    ? conditionParam
        .split(',')
        .map((c) => c.trim())
        .filter((c): c is ItemCondition => VALID_CONDITIONS.includes(c as ItemCondition))
    : undefined;

  const format =
    req.query.format === 'auction' || req.query.format === 'buy_it_now'
      ? req.query.format
      : 'all';
  const minPriceRaw = typeof req.query.minPrice === 'string' && req.query.minPrice !== '' ? Number(req.query.minPrice) : null;
  const maxPriceRaw = typeof req.query.maxPrice === 'string' && req.query.maxPrice !== '' ? Number(req.query.maxPrice) : null;
  const minPrice = minPriceRaw !== null && Number.isFinite(minPriceRaw) && minPriceRaw >= 0 ? minPriceRaw : null;
  const maxPrice = maxPriceRaw !== null && Number.isFinite(maxPriceRaw) && maxPriceRaw >= 0 ? maxPriceRaw : null;

  const sort =
    req.query.sort === 'best_match' ||
    req.query.sort === 'newly_listed' ||
    req.query.sort === 'ending_soonest' ||
    req.query.sort === 'price_asc' ||
    req.query.sort === 'price_desc' ||
    req.query.sort === 'most_bids'
      ? req.query.sort
      : 'best_match';

  const page = typeof req.query.page === 'string' ? Math.max(1, Number(req.query.page) || 1) : 1;
  const limit =
    typeof req.query.limit === 'string'
      ? Math.max(1, Math.min(60, Number(req.query.limit) || 24))
      : 24;

  const result = store.queryListings({
    q,
    category,
    storeCategoryId:
      typeof req.query.storeCategoryId === 'string'
        ? sanitizeIdentifierCode(req.query.storeCategoryId, 48)
        : undefined,
    conditions,
    format,
    minPrice,
    maxPrice,
    pickupOnly: req.query.pickupOnly === 'true' || req.query.pickupOnly === '1',
    freeShippingOnly: req.query.freeShippingOnly === 'true' || req.query.freeShippingOnly === '1',
    acceptsOffersOnly: req.query.acceptsOffersOnly === 'true' || req.query.acceptsOffersOnly === '1',
    hasVideo: req.query.hasVideo === 'true' || req.query.hasVideo === '1',
    promotedOnly: req.query.promotedOnly === 'true' || req.query.promotedOnly === '1',
    includeEnded: req.query.includeEnded === 'true' || req.query.includeEnded === '1',
    sellerId: typeof req.query.sellerId === 'string' ? sanitizeText(req.query.sellerId, 80) : undefined,
    sort,
    page,
    limit,
  });

  res.json({
    ...result,
    viewerCounts: computeViewerCounts(),
    resetAt: store.getResetAt(),
  });
});

app.get('/api/listings/price-guide', readLimiter, (req, res) => {
  const cat =
    typeof req.query.category === 'string' &&
    VALID_CATEGORIES.includes(req.query.category as Exclude<CategoryId, 'all'>)
      ? (req.query.category as Exclude<CategoryId, 'all'>)
      : 'electronics';
  const cond =
    typeof req.query.condition === 'string' &&
    VALID_CONDITIONS.includes(req.query.condition as ItemCondition)
      ? (req.query.condition as ItemCondition)
      : undefined;
  res.json({ guide: store.getPriceGuide(cat, cond) });
});

app.get('/api/listings/:id', readLimiter, optionalAuth, (req: AuthenticatedRequest, res) => {
  const listing = store.getListing(req.params.id);
  if (!listing) {
    res.status(404).json({ error: 'Listing not found.' });
    return;
  }
  if (listing.status === 'suspended') {
    const requester = req.userId ? store.findUserById(req.userId) : undefined;
    const allowed =
      listing.sellerId === req.userId || (requester && store.isDeveloperAdmin(requester));
    if (!allowed) {
      res.status(404).json({ error: 'This listing has been temporarily removed by Safety Review.' });
      return;
    }
  }
  res.json({ listing });
});

app.post('/api/listings', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const body = req.body as {
    title?: string;
    subtitle?: string;
    description?: string;
    category?: string;
    condition?: string;
    format?: 'auction' | 'buy_it_now' | 'both';
    acceptsOffers?: boolean;
    allowsLocalPickup?: boolean;
    deliveryMethods?: DeliveryMethod[];
    pickupCity?: string;
    startingBid?: number;
    buyItNowPrice?: number;
    stock?: number;
    shippingCost?: number;
    shippingService?: string;
    returnsPolicy?: string;
    durationHours?: number;
    images?: string[];
    videoUrl?: string;
    identifiers?: ProductIdentifiers;
    choices?: ListingChoiceGroup[];
    specifics?: Record<string, string>;
    storeCategoryId?: string;
    isPromoted?: boolean;
    promotedAdRate?: number;
  };

  const cleanTitle = sanitizeText(body.title, 160);
  const cleanDescription = sanitizeText(body.description, 4000);
  if (cleanTitle.length < 4) {
    res.status(400).json({ error: 'Title must be at least 4 characters.' });
    return;
  }
  if (cleanDescription.length < 10) {
    res.status(400).json({ error: 'Please write at least 10 characters in the description.' });
    return;
  }

  const validImages = Array.isArray(body.images)
    ? body.images.filter(isSafeMediaRef).slice(0, 6)
    : [];
  const validVideoUrl =
    typeof body.videoUrl === 'string' && isSafeMediaRef(body.videoUrl) ? body.videoUrl.trim() : undefined;

  const startPrice = Number(body.startingBid ?? body.buyItNowPrice ?? 0);
  if (!Number.isFinite(startPrice) || startPrice <= 0) {
    res.status(400).json({ error: 'Price must be more than KSh 0.' });
    return;
  }

  const binPrice = body.buyItNowPrice ? Number(body.buyItNowPrice) : undefined;
  if (binPrice !== undefined && (!Number.isFinite(binPrice) || binPrice <= 0)) {
    res.status(400).json({ error: 'Fixed price must be more than KSh 0.' });
    return;
  }

  if (body.category && !VALID_CATEGORIES.includes(body.category as Exclude<CategoryId, 'all'>)) {
    res.status(400).json({ error: 'Invalid or removed product category. Choose a supported category.' });
    return;
  }

  const category = VALID_CATEGORIES.includes(body.category as Exclude<CategoryId, 'all'>)
    ? (body.category as Exclude<CategoryId, 'all'>)
    : 'electronics';

  const sellerUser = store.findUserById(req.userId!);
  const guide = store.getPriceGuide(category);
  const safety = assessContentSafety({
    userId: req.userId,
    kind: 'listing',
    text: `${cleanTitle} ${sanitizeText(body.subtitle, 200)} ${cleanDescription}`,
    price: binPrice ?? startPrice,
    categoryAvgPrice: guide.isLiveMarket && guide.marketAvg > 0 ? guide.marketAvg : undefined,
  });
  if (safety.flagged) {
    store.recordSecurityEvent({
      userId: req.userId,
      userEmail: sellerUser?.email,
      kind: 'listing',
      severity: safety.severity,
      blocked: safety.blocked,
      reasons: safety.reasons,
      excerpt: cleanTitle,
    });
  }
  if (safety.blocked) {
    res.status(400).json({
      error: `Blocked by Spam & Scam Protection: ${safety.reasons[0] || 'Unsafe content detected.'}`,
    });
    return;
  }

  const condition = VALID_CONDITIONS.includes(body.condition as ItemCondition)
    ? (body.condition as ItemCondition)
    : 'Pre-owned';

  const validDeliveryMethods = Array.isArray(body.deliveryMethods)
    ? body.deliveryMethods.filter((m): m is DeliveryMethod =>
        ['pickup_station', 'door_delivery', 'pickup', 'courier', 'delivery'].includes(m)
      )
    : undefined;

  const cleanIdentifiers: ProductIdentifiers | undefined =
    body.identifiers && typeof body.identifiers === 'object'
      ? {
          upc: sanitizeIdentifierCode(body.identifiers.upc, 20) || undefined,
          ean: sanitizeIdentifierCode(body.identifiers.ean, 20) || undefined,
          isbn: sanitizeIdentifierCode(body.identifiers.isbn, 24) || undefined,
          mpn: sanitizeIdentifierCode(body.identifiers.mpn, 32) || undefined,
        }
      : undefined;

  const cleanChoices: ListingChoiceGroup[] | undefined = Array.isArray(body.choices)
    ? body.choices
        .slice(0, 6)
        .map((c) => ({
          name: sanitizeText(c?.name, 40),
          options: Array.isArray(c?.options)
            ? c.options.map((o) => sanitizeText(o, 40)).filter(Boolean).slice(0, 16)
            : [],
        }))
        .filter((c) => c.name && c.options.length > 0)
    : undefined;

  const cleanSpecifics: Record<string, string> = {};
  if (body.specifics && typeof body.specifics === 'object') {
    for (const [k, v] of Object.entries(body.specifics).slice(0, 20)) {
      const ck = sanitizeText(k, 40);
      const cv = sanitizeText(v, 120);
      if (ck && cv) cleanSpecifics[ck] = cv;
    }
  }

  const cleanFormat =
    body.format === 'auction' || body.format === 'both' || body.format === 'buy_it_now'
      ? body.format
      : 'buy_it_now';

  const rawStock = Number(body.stock ?? 1);
  const safeStock = Number.isFinite(rawStock) ? Math.max(1, Math.min(9999, Math.floor(rawStock))) : 1;
  const rawShipping = Number(body.shippingCost ?? 0);
  const safeShipping = Number.isFinite(rawShipping)
    ? Math.max(0, Math.min(500_000, Math.round(rawShipping * 100) / 100))
    : 0;

  const listing = store.createListing({
    sellerId: req.userId!,
    title: cleanTitle,
    subtitle: sanitizeText(body.subtitle, 200),
    description: cleanDescription,
    category,
    condition,
    format: cleanFormat,
    acceptsOffers: Boolean(body.acceptsOffers),
    allowsLocalPickup: validDeliveryMethods
      ? validDeliveryMethods.includes('pickup')
      : body.allowsLocalPickup !== false,
    deliveryMethods: validDeliveryMethods,
    pickupCity: sanitizeText(body.pickupCity, 120),
    startingBid: startPrice,
    buyItNowPrice: binPrice,
    stock: safeStock,
    shippingCost: safeShipping,
    shippingService: sanitizeText(body.shippingService, 80) || 'Courier or Meetup',
    returnsPolicy: sanitizeText(body.returnsPolicy, 80) || 'Held safely until delivery',
    durationHours: Number(body.durationHours ?? 48),
    images: validImages,
    videoUrl: validVideoUrl,
    identifiers: cleanIdentifiers,
    choices: cleanChoices,
    specifics: cleanSpecifics,
    storeCategoryId:
      typeof body.storeCategoryId === 'string' && body.storeCategoryId.trim()
        ? sanitizeIdentifierCode(body.storeCategoryId, 48)
        : undefined,
    isPromoted: Boolean(body.isPromoted),
    promotedAdRate:
      typeof body.promotedAdRate === 'number' && Number.isFinite(body.promotedAdRate)
        ? Math.max(0, Math.min(15, Math.round(body.promotedAdRate)))
        : undefined,
  });

  if (!listing) {
    res.status(400).json({ error: 'Could not create listing.' });
    return;
  }

  broadcast({
    type: 'listing:created',
    payload: { listing, categoryCounts: store.getCategoryCounts() },
  });
  res.status(201).json({ listing });
});

app.post('/api/listings/bulk', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { listingIds, action, value } = (req.body || {}) as {
    listingIds?: string[];
    action?: 'activate' | 'pause' | 'restock_plus' | 'discount_percent';
    value?: number;
  };
  if (
    !action ||
    !['activate', 'pause', 'restock_plus', 'discount_percent'].includes(action)
  ) {
    res.status(400).json({ error: 'Invalid bulk inventory action.' });
    return;
  }
  const result = store.bulkUpdateListings({
    sellerId: req.userId!,
    listingIds: Array.isArray(listingIds) ? listingIds : [],
    action,
    value,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  const categoryCounts = store.getCategoryCounts();
  for (const lst of result.updated) {
    broadcast({
      type: 'listing:updated',
      payload: { listing: lst, categoryCounts },
    });
  }
  res.json({ updated: result.updated });
});

app.patch('/api/listings/:id', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const listingId = req.params.id;
  const body = (req.body || {}) as {
    title?: string;
    subtitle?: string;
    description?: string;
    category?: string;
    condition?: string;
    acceptsOffers?: boolean;
    deliveryMethods?: DeliveryMethod[];
    pickupCity?: string;
    startingBid?: number;
    buyItNowPrice?: number;
    stock?: number;
    shippingCost?: number;
    returnsPolicy?: string;
    images?: string[];
    videoUrl?: string | null;
    choices?: ListingChoiceGroup[];
    specifics?: Record<string, string>;
    storeCategoryId?: string | null;
    isPromoted?: boolean;
    promotedAdRate?: number;
    status?: 'active' | 'ended' | 'sold';
    relist?: boolean;
    durationHours?: number;
  };

  if (typeof body.title === 'string' && sanitizeText(body.title, 160).length < 4) {
    res.status(400).json({ error: 'Title must be at least 4 characters.' });
    return;
  }
  if (typeof body.description === 'string' && sanitizeText(body.description, 4000).length < 10) {
    res.status(400).json({ error: 'Description must be at least 10 characters.' });
    return;
  }

  if (body.title || body.description) {
    const existing = store.getListing(listingId);
    const guide = existing ? store.getPriceGuide(existing.category) : undefined;
    const safety = assessContentSafety({
      userId: req.userId,
      kind: 'listing',
      text: `${sanitizeText(body.title, 160)} ${sanitizeText(body.subtitle, 200)} ${sanitizeText(body.description, 4000)}`,
      price: body.buyItNowPrice ?? existing?.buyItNowPrice ?? existing?.currentBid,
      categoryAvgPrice: guide?.isLiveMarket && guide.marketAvg > 0 ? guide.marketAvg : undefined,
    });
    if (safety.blocked) {
      res.status(400).json({
        error: `Blocked by Spam & Scam Protection: ${safety.reasons[0] || 'Unsafe content detected.'}`,
      });
      return;
    }
  }

  const validCategory =
    typeof body.category === 'string' && VALID_CATEGORIES.includes(body.category as Exclude<CategoryId, 'all'>)
      ? (body.category as Exclude<CategoryId, 'all'>)
      : undefined;
  const validCondition =
    typeof body.condition === 'string' && VALID_CONDITIONS.includes(body.condition as ItemCondition)
      ? (body.condition as ItemCondition)
      : undefined;
  const validDeliveryMethods = Array.isArray(body.deliveryMethods)
    ? body.deliveryMethods.filter((m): m is DeliveryMethod =>
        ['pickup_station', 'door_delivery', 'pickup', 'courier', 'delivery'].includes(m)
      )
    : undefined;
  const validImages = Array.isArray(body.images)
    ? body.images.filter(isSafeMediaRef).slice(0, 6)
    : undefined;
  const validVideoUrl =
    body.videoUrl === null
      ? null
      : typeof body.videoUrl === 'string' && isSafeMediaRef(body.videoUrl)
      ? body.videoUrl.trim()
      : undefined;

  const cleanChoices = Array.isArray(body.choices)
    ? body.choices
        .slice(0, 6)
        .map((c) => ({
          name: sanitizeText(c?.name, 40),
          options: Array.isArray(c?.options)
            ? c.options.map((o) => sanitizeText(o, 40)).filter(Boolean).slice(0, 16)
            : [],
        }))
        .filter((c) => c.name && c.options.length > 0)
    : undefined;

  let cleanSpecifics: Record<string, string> | undefined;
  if (body.specifics && typeof body.specifics === 'object') {
    cleanSpecifics = {};
    for (const [k, v] of Object.entries(body.specifics).slice(0, 20)) {
      const ck = sanitizeText(k, 40);
      const cv = sanitizeText(v, 120);
      if (ck && cv) cleanSpecifics[ck] = cv;
    }
  }

  const result = store.updateListingFull({
    listingId,
    sellerId: req.userId!,
    title: typeof body.title === 'string' ? sanitizeText(body.title, 160) : undefined,
    subtitle: typeof body.subtitle === 'string' ? sanitizeText(body.subtitle, 200) : undefined,
    description: typeof body.description === 'string' ? sanitizeText(body.description, 4000) : undefined,
    category: validCategory,
    condition: validCondition,
    acceptsOffers: typeof body.acceptsOffers === 'boolean' ? body.acceptsOffers : undefined,
    deliveryMethods: validDeliveryMethods,
    pickupCity: typeof body.pickupCity === 'string' ? sanitizeText(body.pickupCity, 120) : undefined,
    startingBid: typeof body.startingBid === 'number' ? body.startingBid : undefined,
    buyItNowPrice: typeof body.buyItNowPrice === 'number' ? body.buyItNowPrice : undefined,
    stock: typeof body.stock === 'number' ? body.stock : undefined,
    shippingCost: typeof body.shippingCost === 'number' ? body.shippingCost : undefined,
    returnsPolicy: typeof body.returnsPolicy === 'string' ? sanitizeText(body.returnsPolicy, 180) : undefined,
    images: validImages && validImages.length > 0 ? validImages : undefined,
    videoUrl: validVideoUrl,
    choices: cleanChoices,
    specifics: cleanSpecifics,
    storeCategoryId:
      body.storeCategoryId === null || body.storeCategoryId === ''
        ? null
        : typeof body.storeCategoryId === 'string'
        ? sanitizeIdentifierCode(body.storeCategoryId, 48)
        : undefined,
    isPromoted: typeof body.isPromoted === 'boolean' ? body.isPromoted : undefined,
    promotedAdRate:
      typeof body.promotedAdRate === 'number' && Number.isFinite(body.promotedAdRate)
        ? Math.max(0, Math.min(15, Math.round(body.promotedAdRate)))
        : undefined,
    status: body.status,
    relist: body.relist,
    durationHours: body.durationHours,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  broadcast({
    type: 'listing:updated',
    payload: { listing: result.listing, categoryCounts: store.getCategoryCounts() },
  });
  res.json({ listing: result.listing });
});

app.delete('/api/listings/:id', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const result = store.deleteListing({
    listingId: req.params.id,
    sellerId: req.userId!,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  broadcast({
    type: 'listing:deleted',
    payload: { listingId: result.listingId, categoryCounts: store.getCategoryCounts() },
  });
  res.json({ ok: true, listingId: result.listingId });
});

app.post('/api/listings/:id/bid', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { amount } = req.body as { amount?: number };
  const parsedAmount = Number(amount);
  const result = store.placeBid({
    listingId: req.params.id,
    bidderId: req.userId!,
    maxBidAmount: parsedAmount,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  broadcast({
    type: 'bid:placed',
    payload: {
      listing: result.listing,
      newBid: result.newBid,
      outbidUserId: result.outbidUserId,
      previousHighBidAmount: result.previousHighBidAmount,
    },
  });
  dispatchWebPushToUsers([result.listing.sellerId], {
    title: 'New Bid on Your Listing',
    body: `${result.listing.title} is now at KSh ${result.listing.currentBid.toLocaleString()} (${result.listing.bidCount} bids).`,
    url: `/?item=${encodeURIComponent(result.listing.id)}`,
    tag: `bid-${result.listing.id}`,
  });
  if (result.outbidUserId) {
    dispatchWebPushToUsers([result.outbidUserId], {
      title: "You've Been Outbid",
      body: `Someone bid higher on "${result.listing.title}". Current bid: KSh ${result.listing.currentBid.toLocaleString()}.`,
      url: `/?item=${encodeURIComponent(result.listing.id)}`,
      tag: `outbid-${result.listing.id}`,
    });
  }
  res.json({ listing: result.listing, bid: result.newBid });
});

app.post('/api/listings/:id/watch', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const listing = store.toggleWatch(req.params.id, req.userId!);
  if (!listing) {
    res.status(404).json({ error: 'Listing not found.' });
    return;
  }
  broadcast({ type: 'listing:updated', payload: { listing } });
  res.json({ listing });
});

app.get('/api/offers', readLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ offers: store.getOffersForUser(req.userId!) });
});

app.post('/api/listings/:id/offers', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { amount, note } = req.body as { amount?: number; note?: string };
  const parsedAmount = Number(amount);
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    res.status(400).json({ error: 'Offer amount must be greater than KSh 0.' });
    return;
  }
  const cleanNote = sanitizeText(note, 500);
  if (cleanNote) {
    const buyerUser = store.findUserById(req.userId!);
    const safety = assessContentSafety({
      userId: req.userId,
      kind: 'offer',
      text: cleanNote,
    });
    if (safety.flagged) {
      store.recordSecurityEvent({
        userId: req.userId,
        userEmail: buyerUser?.email,
        kind: 'offer',
        severity: safety.severity,
        blocked: safety.blocked,
        reasons: safety.reasons,
        excerpt: cleanNote,
      });
    }
    if (safety.blocked) {
      res.status(400).json({
        error: `Offer blocked for safety: ${safety.reasons[0] || 'Unsafe content detected.'}`,
      });
      return;
    }
  }
  const result = store.createOffer({
    listingId: req.params.id,
    buyerId: req.userId!,
    amount: parsedAmount,
    note: cleanNote,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  sendToUsers([result.offer.buyerId, result.offer.sellerId], {
    type: 'offer:created',
    payload: { offer: result.offer },
  });
  dispatchWebPushToUsers([result.offer.sellerId], {
    title: 'New Buyer Offer Received',
    body: `${result.offer.buyerName} offered KSh ${result.offer.amount.toLocaleString()} for ${result.offer.listingTitle}.`,
    url: `/?item=${encodeURIComponent(result.offer.listingId)}`,
    tag: `offer-${result.offer.id}`,
  });
  res.status(201).json({ offer: result.offer });
});

app.post('/api/offers/:offerId/respond', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { action, counterAmount } = req.body as {
    action?: 'accept' | 'decline' | 'counter';
    counterAmount?: number;
  };
  if (!action || !['accept', 'decline', 'counter'].includes(action)) {
    res.status(400).json({ error: 'Invalid offer action.' });
    return;
  }
  const result = store.respondToOffer({
    offerId: req.params.offerId,
    actorId: req.userId!,
    action,
    counterAmount: counterAmount ? Number(counterAmount) : undefined,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  sendToUsers([result.offer.buyerId, result.offer.sellerId], {
    type: 'offer:updated',
    payload: { offer: result.offer },
  });
  const offerTargetUser =
    req.userId === result.offer.sellerId ? result.offer.buyerId : result.offer.sellerId;
  dispatchWebPushToUsers([offerTargetUser], {
    title:
      action === 'accept'
        ? 'Offer Accepted — Ready for Checkout'
        : action === 'counter'
        ? 'Seller Sent a Counter-Offer'
        : 'Offer Updated',
    body: `${result.offer.listingTitle}: ${
      action === 'counter' && result.offer.counterAmount
        ? `KSh ${result.offer.counterAmount.toLocaleString()}`
        : action === 'accept'
        ? `Agreed at KSh ${(result.offer.counterAmount ?? result.offer.amount).toLocaleString()}`
        : 'Offer declined'
    }`,
    url: `/?item=${encodeURIComponent(result.offer.listingId)}`,
    tag: `offer-${result.offer.id}`,
  });
  if (result.request) {
    sendToUsers([result.request.buyerId, result.request.sellerId], {
      type: 'order_request:updated',
      payload: { request: result.request },
    });
  }
  if (result.updatedListing) {
    broadcast({
      type: 'listing:updated',
      payload: { listing: result.updatedListing, categoryCounts: store.getCategoryCounts() },
    });
  }
  if (result.order) {
    sendOrderEventToParticipants('order:created', result.order);
    broadcast({ type: 'treasury:updated', payload: { treasury: store.getTreasury() } });
  }
  res.json({
    offer: result.offer,
    request: result.request,
    order: result.order ? store.sanitizeOrderForUser(result.order, req.userId!) : undefined,
  });
});

app.get('/api/order-requests', readLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ requests: store.getOrderRequestsForUser(req.userId!) });
});

app.post('/api/order-requests', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { listingId, quantity, selectedChoices } = req.body as {
    listingId?: string;
    quantity?: number;
    selectedChoices?: Record<string, string>;
  };
  if (!listingId) {
    res.status(400).json({ error: 'Listing ID is required.' });
    return;
  }
  const cleanChoices =
    selectedChoices && typeof selectedChoices === 'object'
      ? Object.fromEntries(
          Object.entries(selectedChoices)
            .slice(0, 8)
            .map(([k, v]) => [sanitizeText(k, 40), sanitizeText(String(v), 60)])
            .filter(([k, v]) => k && v)
        )
      : undefined;

  const result = store.createOrderRequest({
    listingId,
    buyerId: req.userId!,
    quantity: Number(quantity) || 1,
    selectedChoices: cleanChoices,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  sendToUsers([result.request.buyerId, result.request.sellerId], {
    type: 'order_request:created',
    payload: { request: result.request },
  });
  dispatchWebPushToUsers([result.request.sellerId], {
    title: 'New Order Request — Confirm Availability',
    body: `${result.request.buyerName} wants ${result.request.quantity}x ${result.request.listingTitle}. Confirm in My ecom Shop.`,
    url: '/?mode=seller&tab=orders',
    tag: `req-${result.request.id}`,
  });
  res.status(201).json({ request: result.request });
});

app.post('/api/order-requests/:requestId/respond', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { action, sellerNote } = req.body as {
    action?: 'available' | 'unavailable';
    sellerNote?: string;
  };
  if (action !== 'available' && action !== 'unavailable') {
    res.status(400).json({ error: 'Invalid response action.' });
    return;
  }
  const result = store.respondToOrderRequest({
    requestId: req.params.requestId,
    sellerId: req.userId!,
    action,
    sellerNote: sanitizeText(sellerNote, 300),
  });

  if (!result.ok) {
    if (result.request) {
      sendToUsers([result.request.buyerId, result.request.sellerId], {
        type: 'order_request:updated',
        payload: { request: result.request },
      });
    }
    res.status(400).json({ error: result.error, request: result.request });
    return;
  }

  sendToUsers([result.request.buyerId, result.request.sellerId], {
    type: 'order_request:updated',
    payload: { request: result.request },
  });
  dispatchWebPushToUsers([result.request.buyerId], {
    title:
      action === 'available'
        ? 'Seller Confirmed Availability!'
        : 'Order Request Update',
    body:
      action === 'available'
        ? `${result.request.listingTitle} is ready for checkout and pick-up selection.`
        : `${result.request.listingTitle} was marked unavailable.`,
    url: `/?item=${encodeURIComponent(result.request.listingId)}`,
    tag: `req-${result.request.id}`,
  });
  res.json({ request: result.request });
});

app.post('/api/order-requests/:requestId/cancel', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const result = store.cancelOrderRequest({
    requestId: req.params.requestId,
    buyerId: req.userId!,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  sendToUsers([result.request.buyerId, result.request.sellerId], {
    type: 'order_request:updated',
    payload: { request: result.request },
  });
  res.json({ request: result.request });
});

app.get('/api/orders', readLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ orders: store.getOrdersForUser(req.userId!) });
});

app.post('/api/orders', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const {
    items,
    fulfillmentMethod,
    pickupStationId,
    paymentType,
    paymentStatus,
    mpesaReceipt,
    checkoutRequestId,
    notificationChannel,
    shippingAddress,
    paymentMethod,
    promoCode,
    orderRequestId,
    pickupSchedule,
  } = req.body as {
    items?: { listingId: string; quantity: number; selectedChoices?: Record<string, string> }[];
    fulfillmentMethod?: DeliveryMethod | 'shipping';
    pickupStationId?: string;
    paymentType?: PaymentOptionType;
    paymentStatus?: OrderPaymentStatus;
    mpesaReceipt?: string;
    checkoutRequestId?: string;
    notificationChannel?: NotificationChannel;
    shippingAddress?: {
      fullName: string;
      street: string;
      city: string;
      state: string;
      postalCode: string;
      phone?: string;
      notes?: string;
    };
    paymentMethod?: string;
    promoCode?: string;
    orderRequestId?: string;
    pickupSchedule?: {
      scheduledDate: string;
      timeWindow: string;
      meetupLocation: string;
      notes: string;
    };
  };

  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Cart items are required.' });
    return;
  }
  const method: DeliveryMethod =
    fulfillmentMethod === 'pickup'
      ? 'pickup'
      : fulfillmentMethod === 'pickup_station'
      ? 'pickup_station'
      : fulfillmentMethod === 'courier'
      ? 'courier'
      : 'door_delivery';

  if (
    method !== 'pickup' &&
    method !== 'pickup_station' &&
    (!shippingAddress ||
      !shippingAddress.fullName?.trim() ||
      !shippingAddress.street?.trim() ||
      !shippingAddress.city?.trim())
  ) {
    res.status(400).json({ error: 'Please enter recipient name, street/estate, and city.' });
    return;
  }

  const buyerUser = store.findUserById(req.userId!);
  const safeAddress = shippingAddress || {
    fullName: buyerUser?.displayName || 'Buyer',
    street: method === 'pickup_station' ? 'Pick-up Station' : 'Local Pickup Coordination',
    city: buyerUser?.location || 'Nairobi',
    state: 'Kenya',
    postalCode: '00100',
  };

  const cleanSchedule =
    pickupSchedule && typeof pickupSchedule === 'object' && pickupSchedule.scheduledDate?.trim()
      ? {
          scheduledDate: sanitizeText(pickupSchedule.scheduledDate, 40),
          timeWindow: sanitizeText(pickupSchedule.timeWindow, 60) || 'Flexible',
          meetupLocation:
            sanitizeText(pickupSchedule.meetupLocation, 200) || sanitizeText(safeAddress.street, 200),
          notes: sanitizeText(pickupSchedule.notes, 400),
        }
      : undefined;

  const validChannel: NotificationChannel | undefined =
    notificationChannel === 'email' || notificationChannel === 'phone' || notificationChannel === 'both'
      ? notificationChannel
      : undefined;

  const cleanMpesaReceipt =
    typeof mpesaReceipt === 'string' ? sanitizeIdentifierCode(mpesaReceipt, 40) : '';
  const cleanCheckoutRequestId =
    typeof checkoutRequestId === 'string' ? sanitizeIdentifierCode(checkoutRequestId, 80) : '';

  if (paymentType === 'pay_on_delivery' && !cleanMpesaReceipt && !cleanCheckoutRequestId) {
    res.status(400).json({
      error: 'Pay on Delivery requires paying the Delivery Fee upfront via M-Pesa first.',
    });
    return;
  }

  const validPaymentStatus: OrderPaymentStatus | undefined =
    paymentStatus === 'PENDING_PIN' || paymentStatus === 'PAID_ESCROW' || paymentStatus === 'FAILED'
      ? paymentStatus
      : undefined;

  const result = store.createOrder({
    buyerId: req.userId!,
    items,
    fulfillmentMethod: method,
    pickupStationId: typeof pickupStationId === 'string' ? sanitizeText(pickupStationId, 40) : undefined,
    paymentType,
    paymentStatus: validPaymentStatus,
    mpesaReceipt: cleanMpesaReceipt || undefined,
    checkoutRequestId: cleanCheckoutRequestId || undefined,
    notificationChannel: validChannel,
    shippingAddress: {
      fullName: sanitizeText(safeAddress.fullName, 100) || buyerUser?.displayName || 'Buyer',
      street: sanitizeText(safeAddress.street, 200) || 'Pickup Station',
      city: sanitizeText(safeAddress.city, 100) || 'Nairobi',
      state: sanitizeText(safeAddress.state || '', 80),
      postalCode: sanitizeText(safeAddress.postalCode || '00100', 30) || '00100',
      phone: safeAddress.phone ? sanitizeText(safeAddress.phone, 32) : buyerUser?.phone || '',
      notes: safeAddress.notes ? sanitizeText(safeAddress.notes, 300) : '',
    },
    paymentMethod: sanitizeText(paymentMethod, 80) || 'Held safely until pickup',
    promoCode: typeof promoCode === 'string' ? sanitizeIdentifierCode(promoCode, 24) : undefined,
    orderRequestId: typeof orderRequestId === 'string' ? sanitizeText(orderRequestId, 64) : undefined,
    pickupSchedule: cleanSchedule,
  });

  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  const categoryCounts = store.getCategoryCounts();
  for (const lst of result.updatedListings) {
    broadcast({ type: 'listing:updated', payload: { listing: lst, categoryCounts } });
  }

  sendOrderEventToParticipants('order:created', result.order);

  for (const updatedReq of result.updatedRequests) {
    sendToUsers([updatedReq.buyerId, updatedReq.sellerId], {
      type: 'order_request:updated',
      payload: { request: updatedReq },
    });
  }

  broadcast({ type: 'treasury:updated', payload: { treasury: store.getTreasury() } });
  void dispatchOrderPlacedNotifications(result.order);
  res.status(201).json({
    order: store.sanitizeOrderForUser(result.order, req.userId!),
    updatedRequests: result.updatedRequests,
  });
});

async function dispatchOrderPlacedNotifications(order: import('./src/types.ts').Order): Promise<void> {
  try {
    const buyer = store.findUserById(order.buyerId);
    if (buyer) {
      const buyerEntries = await sendOrderPlacedNotifications(store.toPublicUser(buyer), order);
      for (const entry of buyerEntries) {
        store.recordEmailLog(entry);
        sendToUsers([buyer.id], { type: 'email:notification_sent', payload: { entry } });
      }
      dispatchWebPushToUsers([buyer.id], {
        title: `Order #${order.id} Placed`,
        body: `Your order for ${order.items[0]?.title || 'your item'} (${order.status}) is held safely in escrow.`,
        url: '/?view=my-emart&tab=orders',
        tag: `order-${order.id}`,
      });
    }
    const sellerIds = Array.from(new Set(order.items.map((i) => i.sellerId)));
    for (const sid of sellerIds) {
      const seller = store.findUserById(sid);
      if (seller) {
        const sellerEntries = await sendSellerNewOrderNotifications(store.toPublicUser(seller), order);
        for (const entry of sellerEntries) {
          store.recordEmailLog(entry);
          sendToUsers([seller.id], { type: 'email:notification_sent', payload: { entry } });
        }
      }
    }
    dispatchWebPushToUsers(sellerIds, {
      title: `New Sale · Order #${order.id}`,
      body: `${order.buyerName} ordered ${order.items[0]?.title || 'an item'}. Pack and drop off to release payout.`,
      url: '/?mode=seller&tab=orders',
      tag: `seller-order-${order.id}`,
    });
  } catch {
    // Non-blocking background notification
  }
}

async function finalizeAndEmitMpesaOutcome(params: {
  paymentId?: string;
  checkoutRequestId?: string;
  resultCode: number;
  resultDesc: string;
  mpesaReceiptNumber?: string;
}) {
  const outcome = store.finalizeMpesaPayment(params);
  if (!outcome.ok) return outcome;

  if (!outcome.alreadyFinalized) {
    sendToUsers([outcome.payment.userId], {
      type: 'mpesa:payment_updated',
      payload: { payment: outcome.payment, order: outcome.order },
    });

    if (outcome.payment.status === 'completed') {
      const categoryCounts = store.getCategoryCounts();
      for (const lst of outcome.updatedListings) {
        broadcast({ type: 'listing:updated', payload: { listing: lst, categoryCounts } });
      }
      if (outcome.unlockedPinOrder) {
        sendOrderEventToParticipants('order:updated', outcome.unlockedPinOrder);
        broadcast({ type: 'treasury:updated', payload: { treasury: store.getTreasury() } });
        const unlockedBuyer = store.findUserById(outcome.unlockedPinOrder.buyerId);
        if (unlockedBuyer) {
          void sendPodUnlockedPinNotifications(
            store.toPublicUser(unlockedBuyer),
            outcome.unlockedPinOrder
          ).then((entries) => {
            for (const entry of entries) {
              store.recordEmailLog(entry);
              sendToUsers([unlockedBuyer.id], { type: 'email:notification_sent', payload: { entry } });
            }
          });
        }
      } else if (outcome.order) {
        sendOrderEventToParticipants('order:created', outcome.order);
        for (const updatedReq of outcome.updatedRequests) {
          sendToUsers([updatedReq.buyerId, updatedReq.sellerId], {
            type: 'order_request:updated',
            payload: { request: updatedReq },
          });
        }
        broadcast({ type: 'treasury:updated', payload: { treasury: store.getTreasury() } });
        void dispatchOrderPlacedNotifications(outcome.order);
      }

      const payer = store.findUserById(outcome.payment.userId);
      if (payer) {
        void sendMpesaReceiptNotifications(store.toPublicUser(payer), outcome.payment).then((entries) => {
          for (const entry of entries) {
            store.recordEmailLog(entry);
            sendToUsers([payer.id], { type: 'email:notification_sent', payload: { entry } });
          }
        });
      }
    }
  }

  return outcome;
}

app.post('/api/mpesa/stk-push', writeLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
  const {
    purpose,
    phone,
    orderId,
    paymentType,
    items,
    fulfillmentMethod,
    pickupStationId,
    notificationChannel,
    shippingAddress,
    promoCode,
    orderRequestId,
    pickupSchedule,
  } = req.body as {
    purpose?: 'order' | 'pod_balance';
    phone?: string;
    amount?: number;
    orderId?: string;
    paymentType?: PaymentOptionType;
    items?: { listingId: string; quantity: number; selectedChoices?: Record<string, string> }[];
    fulfillmentMethod?: DeliveryMethod | 'shipping';
    pickupStationId?: string;
    notificationChannel?: NotificationChannel;
    shippingAddress?: {
      fullName: string;
      street: string;
      city: string;
      state: string;
      postalCode: string;
      phone?: string;
      notes?: string;
    };
    promoCode?: string;
    orderRequestId?: string;
    pickupSchedule?: {
      scheduledDate: string;
      timeWindow: string;
      meetupLocation: string;
      notes: string;
    };
  };

  const phoneNorm = normalizeMpesaPhone(phone || '');
  if (!phoneNorm.ok) {
    res.status(400).json({ error: phoneNorm.error });
    return;
  }

  const normalizedPurpose: 'order' | 'pod_balance' =
    purpose === 'pod_balance' ? 'pod_balance' : 'order';
  let authoritativeAmount = 0;
  let orderPayload: PendingOrderPayload | undefined;
  let targetOrderId: string | undefined;

  if (normalizedPurpose === 'pod_balance') {
    const cleanOrderId = sanitizeIdentifierCode(orderId, 40);
    if (!cleanOrderId) {
      res.status(400).json({ error: 'Order code is required to pay Pay on Delivery balance.' });
      return;
    }
    const buyerOrder = store
      .getOrdersForUser(req.userId!)
      .find((o) => o.id === cleanOrderId && o.buyerId === req.userId!);
    if (!buyerOrder) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (buyerOrder.paymentType !== 'pay_on_delivery') {
      res.status(400).json({ error: 'This order is already prepaid.' });
      return;
    }
    if (buyerOrder.escrowStatus !== 'HELD_IN_ESCROW') {
      res.status(400).json({ error: 'This order is already completed or cancelled.' });
      return;
    }
    if (!buyerOrder.deliveryPinLocked && buyerOrder.podBalanceConfirmed) {
      res.status(400).json({ error: 'The 4-digit PIN is already unlocked for this order.' });
      return;
    }
    targetOrderId = buyerOrder.id;
    authoritativeAmount =
      typeof buyerOrder.remainingDueOnDelivery === 'number'
        ? buyerOrder.remainingDueOnDelivery
        : buyerOrder.subtotal;
  } else {
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Cart items are required.' });
      return;
    }
    const method: DeliveryMethod =
      fulfillmentMethod === 'pickup'
        ? 'pickup'
        : fulfillmentMethod === 'pickup_station'
        ? 'pickup_station'
        : fulfillmentMethod === 'courier'
        ? 'courier'
        : 'door_delivery';
    if (
      method !== 'pickup' &&
      method !== 'pickup_station' &&
      (!shippingAddress ||
        !shippingAddress.fullName?.trim() ||
        !shippingAddress.street?.trim() ||
        !shippingAddress.city?.trim())
    ) {
      res.status(400).json({ error: 'Please enter recipient name, street/estate, and city.' });
      return;
    }
    const effectivePayType: PaymentOptionType =
      paymentType === 'pay_on_delivery' ? 'pay_on_delivery' : 'mpesa';

    const preview = store.previewOrderTotal({
      buyerId: req.userId!,
      items,
      fulfillmentMethod: method,
      pickupStationId: typeof pickupStationId === 'string' ? sanitizeText(pickupStationId, 40) : undefined,
      paymentType: effectivePayType,
      promoCode: typeof promoCode === 'string' ? sanitizeIdentifierCode(promoCode, 24) : undefined,
      orderRequestId: typeof orderRequestId === 'string' ? sanitizeText(orderRequestId, 64) : undefined,
    });
    if (!preview.ok) {
      res.status(400).json({ error: preview.error });
      return;
    }
    authoritativeAmount =
      effectivePayType === 'pay_on_delivery' ? preview.shippingTotal : preview.total;

    const buyerUser = store.findUserById(req.userId!);
    const safeAddress = shippingAddress || {
      fullName: buyerUser?.displayName || 'Buyer',
      street: method === 'pickup_station' ? 'Pick-up Station' : 'Local Pickup Coordination',
      city: buyerUser?.location || 'Nairobi',
      state: 'Kenya',
      postalCode: '00100',
    };
    const cleanSchedule =
      pickupSchedule && typeof pickupSchedule === 'object' && pickupSchedule.scheduledDate?.trim()
        ? {
            scheduledDate: sanitizeText(pickupSchedule.scheduledDate, 40),
            timeWindow: sanitizeText(pickupSchedule.timeWindow, 60) || 'Flexible',
            meetupLocation:
              sanitizeText(pickupSchedule.meetupLocation, 200) || sanitizeText(safeAddress.street, 200),
            notes: sanitizeText(pickupSchedule.notes, 400),
          }
        : undefined;

    const validChannel: NotificationChannel | undefined =
      notificationChannel === 'email' || notificationChannel === 'phone' || notificationChannel === 'both'
        ? notificationChannel
        : undefined;

    orderPayload = {
      items,
      fulfillmentMethod: method,
      pickupStationId: typeof pickupStationId === 'string' ? sanitizeText(pickupStationId, 40) : undefined,
      paymentType: effectivePayType,
      notificationChannel: validChannel,
      shippingAddress: {
        fullName: sanitizeText(safeAddress.fullName, 100) || buyerUser?.displayName || 'Buyer',
        street: sanitizeText(safeAddress.street, 200) || 'Pickup Station',
        city: sanitizeText(safeAddress.city, 100) || 'Nairobi',
        state: sanitizeText(safeAddress.state || '', 80),
        postalCode: sanitizeText(safeAddress.postalCode || '00100', 30) || '00100',
        phone: safeAddress.phone ? sanitizeText(safeAddress.phone, 32) : buyerUser?.phone || phoneNorm.phone,
        notes: safeAddress.notes ? sanitizeText(safeAddress.notes, 300) : '',
      },
      paymentMethod:
        effectivePayType === 'pay_on_delivery'
          ? `Pay on Delivery (Delivery fee via M-Pesa ${phoneNorm.phone})`
          : `M-Pesa (${phoneNorm.phone})`,
      promoCode: typeof promoCode === 'string' ? sanitizeIdentifierCode(promoCode, 24) : undefined,
      orderRequestId: typeof orderRequestId === 'string' ? sanitizeText(orderRequestId, 64) : undefined,
      pickupSchedule: cleanSchedule,
    };
  }

  const darajaReady = isDarajaConfigured();
  const pending = store.createPendingMpesaPayment({
    userId: req.userId!,
    purpose: normalizedPurpose,
    phone: phoneNorm.phone,
    amount: authoritativeAmount,
    mode: darajaReady ? 'daraja_live' : 'sandbox_pin_prompt',
    orderPayload,
    orderId: targetOrderId,
  });

  if (darajaReady) {
    const stkRes = await initiateDarajaStkPush({
      phone: phoneNorm.phone,
      amount: authoritativeAmount,
      accountReference:
        normalizedPurpose === 'pod_balance' ? targetOrderId || 'ecomPOD' : 'ecomOrder',
      transactionDesc: normalizedPurpose === 'pod_balance' ? 'ecom PoD Pay' : 'ecom Order',
    });

    if (!stkRes.ok) {
      const failed = store.updateMpesaDarajaHandshake({
        paymentId: pending.id,
        ok: false,
        resultDesc: stkRes.error,
      });
      res.status(502).json({
        error: stkRes.error,
        payment: failed ? store.toPublicMpesaPayment(failed) : store.toPublicMpesaPayment(pending),
      });
      return;
    }

    const updated = store.updateMpesaDarajaHandshake({
      paymentId: pending.id,
      ok: true,
      merchantRequestId: stkRes.merchantRequestId,
      checkoutRequestId: stkRes.checkoutRequestId,
      resultDesc: stkRes.customerMessage,
    });
    const publicPay = store.toPublicMpesaPayment(updated || pending);
    sendToUsers([req.userId!], {
      type: 'mpesa:payment_updated',
      payload: { payment: publicPay },
    });
    res.status(201).json({ payment: publicPay });
    return;
  }

  const publicPay = store.toPublicMpesaPayment(pending);
  sendToUsers([req.userId!], {
    type: 'mpesa:payment_updated',
    payload: { payment: publicPay },
  });
  res.status(201).json({ payment: publicPay });
});

app.get('/api/mpesa/payments/:paymentId', readLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const rec = store.getMpesaPaymentById(req.params.paymentId);
  if (!rec || rec.userId !== req.userId) {
    res.status(404).json({ error: 'M-Pesa payment session not found.' });
    return;
  }
  const order = rec.orderId ? store.getOrdersForUser(req.userId!).find((o) => o.id === rec.orderId) : undefined;
  res.json({ payment: store.toPublicMpesaPayment(rec), order });
});

app.post('/api/mpesa/stk-status/:paymentId', writeLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
  const rec = store.getMpesaPaymentById(req.params.paymentId);
  if (!rec || rec.userId !== req.userId) {
    res.status(404).json({ error: 'M-Pesa payment session not found.' });
    return;
  }
  if (rec.status !== 'awaiting_pin') {
    const order = rec.orderId ? store.getOrdersForUser(req.userId!).find((o) => o.id === rec.orderId) : undefined;
    res.json({ payment: store.toPublicMpesaPayment(rec), order });
    return;
  }
  if (rec.mode === 'daraja_live' && isDarajaConfigured()) {
    const queryRes = await queryDarajaStkStatus(rec.checkoutRequestId);
    if (!queryRes.ok) {
      res.status(502).json({ error: queryRes.error, payment: store.toPublicMpesaPayment(rec) });
      return;
    }
    if (!queryRes.pending && typeof queryRes.resultCode === 'number') {
      const outcome = await finalizeAndEmitMpesaOutcome({
        paymentId: rec.id,
        resultCode: queryRes.resultCode,
        resultDesc: queryRes.resultDesc || 'M-Pesa status confirmed',
      });
      if (!outcome.ok) {
        res.status(400).json({ error: outcome.error });
        return;
      }
      res.json({ payment: outcome.payment, order: outcome.order, user: outcome.updatedUser });
      return;
    }
  }
  res.json({ payment: store.toPublicMpesaPayment(rec) });
});

app.post('/api/mpesa/pin-confirm/:paymentId', writeLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
  if (isDarajaConfigured()) {
    res.status(403).json({
      error: 'Direct preview confirmation is disabled when live Safaricom Daraja credentials are active.',
    });
    return;
  }
  const rec = store.getMpesaPaymentById(req.params.paymentId);
  if (!rec || rec.userId !== req.userId) {
    res.status(404).json({ error: 'M-Pesa payment session not found.' });
    return;
  }
  const { action, pin } = req.body as { action?: 'confirm' | 'cancel'; pin?: string };
  if (action === 'cancel') {
    const outcome = await finalizeAndEmitMpesaOutcome({
      paymentId: rec.id,
      resultCode: 1032,
      resultDesc: 'Request cancelled by user on handset.',
    });
    if (!outcome.ok) {
      res.status(400).json({ error: outcome.error });
      return;
    }
    res.json({ payment: outcome.payment });
    return;
  }

  if (!pin || !/^\d{4}$/.test(String(pin).trim())) {
    res.status(400).json({ error: 'Enter your 4-digit M-Pesa PIN to authorize.' });
    return;
  }

  const outcome = await finalizeAndEmitMpesaOutcome({
    paymentId: rec.id,
    resultCode: 0,
    resultDesc: 'The service request is processed successfully.',
  });
  if (!outcome.ok) {
    res.status(400).json({ error: outcome.error });
    return;
  }
  res.json({ payment: outcome.payment, order: outcome.order, user: outcome.updatedUser });
});

app.post('/api/mpesa/callback', writeLimiter, async (req, res) => {
  const providedToken =
    typeof req.query.token === 'string'
      ? req.query.token
      : req.header('x-mpesa-webhook-token') || '';
  if (!verifyWebhookToken(providedToken)) {
    res.status(401).json({ ResultCode: 1, ResultDesc: 'Unauthorized webhook token' });
    return;
  }

  const parsed = parseDarajaCallbackPayload(req.body);
  if (!parsed.valid || !parsed.checkoutRequestId || typeof parsed.resultCode !== 'number') {
    res.status(400).json({ ResultCode: 1, ResultDesc: 'Invalid STK callback payload' });
    return;
  }

  await finalizeAndEmitMpesaOutcome({
    checkoutRequestId: parsed.checkoutRequestId,
    resultCode: parsed.resultCode,
    resultDesc: parsed.resultDesc || 'M-Pesa callback received',
    mpesaReceiptNumber: parsed.mpesaReceiptNumber,
  });

  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
});

app.post('/api/orders/:orderId/pickup', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { scheduledDate, timeWindow, meetupLocation, notes } = req.body as {
    scheduledDate?: string;
    timeWindow?: string;
    meetupLocation?: string;
    notes?: string;
  };
  if (!scheduledDate?.trim() || !timeWindow?.trim() || !meetupLocation?.trim()) {
    res.status(400).json({ error: 'Pickup date, time window, and meetup location are required.' });
    return;
  }
  const result = store.scheduleOrderPickup({
    orderId: req.params.orderId,
    actorId: req.userId!,
    scheduledDate: sanitizeText(scheduledDate, 40),
    timeWindow: sanitizeText(timeWindow, 60),
    meetupLocation: sanitizeText(meetupLocation, 200),
    notes: sanitizeText(notes, 400),
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  sendOrderEventToParticipants('order:updated', result.order);
  res.json({ order: store.sanitizeOrderForUser(result.order, req.userId!) });
});

const ALLOWED_SELLER_DISPATCH_STATUSES: Exclude<
  OrderStatus,
  'Order Placed' | 'Held safely' | 'Delivered · Paid' | 'Cancelled · Refunded'
>[] = [
  'Confirmed & Packed',
  'Dropped at Station',
  'At Drop-off Station',
  'In Transit',
  'Shipped to Hub',
  'Ready at Pick-up Station',
  'Ready at Pickup Station',
  'Out for Delivery',
  'Ready for Pickup',
  'Sent by Courier',
];

app.post('/api/orders/:orderId/status', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { status, dispatchInfo } = req.body as {
    status?: Exclude<
      OrderStatus,
      'Order Placed' | 'Held safely' | 'Delivered · Paid' | 'Cancelled · Refunded'
    >;
    dispatchInfo?: {
      carrierOrRider?: string;
      riderPhone?: string;
      dispatchNote?: string;
      dropOffStationId?: string;
      dropOffStationCode?: string;
      packedPhotoUrl?: string;
      receiptPhotoUrl?: string;
      courierReceiptRef?: string;
      waybillBarcode?: string;
      logisticsMode?: 'partner_api' | 'agent_dropoff';
      logisticsMilestone?: LogisticsMilestone;
    };
  };
  if (!status || !ALLOWED_SELLER_DISPATCH_STATUSES.includes(status)) {
    res.status(400).json({ error: 'Invalid status update.' });
    return;
  }

  const cleanPackedPhoto =
    dispatchInfo?.packedPhotoUrl && isSafeMediaRef(dispatchInfo.packedPhotoUrl)
      ? dispatchInfo.packedPhotoUrl.trim()
      : undefined;
  const cleanReceiptPhoto =
    dispatchInfo?.receiptPhotoUrl && isSafeMediaRef(dispatchInfo.receiptPhotoUrl)
      ? dispatchInfo.receiptPhotoUrl.trim()
      : undefined;
  const validMilestone: LogisticsMilestone | undefined =
    dispatchInfo?.logisticsMilestone === 'At Drop-off Station' ||
    dispatchInfo?.logisticsMilestone === 'In Transit' ||
    dispatchInfo?.logisticsMilestone === 'Ready at Pick-up Station'
      ? dispatchInfo.logisticsMilestone
      : undefined;
  const validLogisticsMode: 'partner_api' | 'agent_dropoff' | undefined =
    dispatchInfo?.logisticsMode === 'partner_api' || dispatchInfo?.logisticsMode === 'agent_dropoff'
      ? dispatchInfo.logisticsMode
      : undefined;

  const result = store.updateOrderStatusBySeller({
    orderId: req.params.orderId,
    sellerId: req.userId!,
    status,
    dispatchInfo:
      dispatchInfo && typeof dispatchInfo === 'object'
        ? {
            carrierOrRider: sanitizeText(dispatchInfo.carrierOrRider, 80) || status,
            riderPhone: sanitizeText(dispatchInfo.riderPhone, 32),
            dispatchNote: sanitizeText(dispatchInfo.dispatchNote, 240),
            dropOffStationId: dispatchInfo.dropOffStationId
              ? sanitizeText(dispatchInfo.dropOffStationId, 48)
              : undefined,
            dropOffStationCode: dispatchInfo.dropOffStationCode
              ? sanitizeIdentifierCode(dispatchInfo.dropOffStationCode, 32)
              : undefined,
            packedPhotoUrl: cleanPackedPhoto,
            receiptPhotoUrl: cleanReceiptPhoto,
            courierReceiptRef: dispatchInfo.courierReceiptRef
              ? sanitizeIdentifierCode(dispatchInfo.courierReceiptRef, 64)
              : undefined,
            waybillBarcode: dispatchInfo.waybillBarcode
              ? sanitizeIdentifierCode(dispatchInfo.waybillBarcode, 64)
              : undefined,
            logisticsMode: validLogisticsMode,
            logisticsMilestone: validMilestone,
          }
        : undefined,
  });
  if (!result.ok) {
    res.status(result.statusCode || 400).json({ error: result.error });
    return;
  }
  sendOrderEventToParticipants('order:updated', result.order);
  dispatchWebPushToUsers([result.order.buyerId], {
    title: `Order #${result.order.id} · ${result.order.status}`,
    body: `Seller updated delivery milestone for ${result.order.items[0]?.title || 'your order'}.`,
    url: '/?view=my-emart&tab=orders',
    tag: `dispatch-${result.order.id}`,
  });
  const buyer = store.findUserById(result.order.buyerId);
  if (buyer) {
    void sendOrderDispatchedNotifications(store.toPublicUser(buyer), result.order).then((entries) => {
      for (const entry of entries) {
        store.recordEmailLog(entry);
        sendToUsers([buyer.id], { type: 'email:notification_sent', payload: { entry } });
      }
    });
  }
  res.json({ order: store.sanitizeOrderForUser(result.order, req.userId!) });
});

app.post(
  '/api/orders/:orderId/confirm-pod-payment',
  writeLimiter,
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const { mpesaReceipt } = (req.body || {}) as { mpesaReceipt?: string };
    const result = store.confirmPodPayment({
      orderId: req.params.orderId,
      buyerId: req.userId!,
      mpesaReceipt: typeof mpesaReceipt === 'string' ? sanitizeText(mpesaReceipt, 32) : undefined,
    });
    if (!result.ok) {
      res.status(result.statusCode || 400).json({ error: result.error });
      return;
    }

    sendOrderEventToParticipants('order:updated', result.order);
    dispatchWebPushToUsers([result.order.buyerId], {
      title: `4-Digit Delivery PIN Unlocked · #${result.order.id}`,
      body: `Station payment confirmed. Open My Orders to view your handover PIN.`,
      url: '/?view=my-emart&tab=orders',
      tag: `pod-${result.order.id}`,
    });
    broadcast({ type: 'treasury:updated', payload: { treasury: store.getTreasury() } });
    const buyer = store.findUserById(result.order.buyerId);
    if (buyer) {
      void sendPodUnlockedPinNotifications(store.toPublicUser(buyer), result.order).then((entries) => {
        for (const entry of entries) {
          store.recordEmailLog(entry);
          sendToUsers([buyer.id], { type: 'email:notification_sent', payload: { entry } });
        }
      });
    }
    res.json({ order: store.sanitizeOrderForUser(result.order, req.userId!) });
  }
);

app.post('/api/orders/verify-handover', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { orderCode, pin } = (req.body || {}) as { orderCode?: string; pin?: string };
  if (!orderCode || typeof orderCode !== 'string' || !pin || typeof pin !== 'string') {
    res.status(400).json({ error: 'Enter the Order Code (e.g. ECOM-1234) and 4-digit PIN.' });
    return;
  }

  const result = store.verifyHandoverByCodeAndPin({
    orderCode: sanitizeText(orderCode, 40),
    pin: sanitizeText(pin, 10),
    actorId: req.userId!,
  });
  if (!result.ok) {
    res.status(result.statusCode || 400).json({ error: result.error });
    return;
  }

  sendOrderEventToParticipants('order:updated', result.order, result.ownershipRecord);

  for (const seller of result.creditedSellers) {
    sendToUsers([seller.id], {
      type: 'payout:updated',
      payload: {
        userId: seller.id,
        availablePayoutBalance: seller.availablePayoutBalance,
        totalWithdrawnToBank: seller.totalWithdrawnToBank,
        bankAccountMasked: seller.bankAccountMasked,
      },
    });
    dispatchWebPushToUsers([seller.id], {
      title: `Escrow Released · Order #${result.order.id}`,
      body: `PIN verified! KSh ${result.order.sellerNetPayout.toLocaleString()} is ready to withdraw to your bank.`,
      url: '/?mode=seller&tab=payouts',
      tag: `release-${result.order.id}`,
    });
    void sendDeliveryReleasedNotifications(seller, result.order).then((entries) => {
      for (const entry of entries) {
        store.recordEmailLog(entry);
        sendToUsers([seller.id], { type: 'email:notification_sent', payload: { entry } });
      }
    });
  }
  dispatchWebPushToUsers([result.order.buyerId], {
    title: `Handover Complete · #${result.order.id}`,
    body: `Your ownership record for ${result.order.items[0]?.title || 'your item'} is confirmed.`,
    url: '/?view=my-emart&tab=owned',
    tag: `owned-${result.order.id}`,
  });

  broadcast({
    type: 'treasury:updated',
    payload: { treasury: result.treasury },
  });

  res.json({
    order: store.sanitizeOrderForUser(result.order, req.userId!),
    ownershipRecord: result.ownershipRecord,
    treasury: result.treasury,
  });
});

app.get('/api/ownership', readLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ records: store.getOwnershipRecordsForUser(req.userId!) });
});

app.post(
  '/api/orders/:orderId/confirm-delivery',
  writeLimiter,
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const { securityCode } = (req.body || {}) as { securityCode?: string };
    const result = store.confirmDeliveryAndReleaseEscrow({
      orderId: req.params.orderId,
      buyerId: req.userId!,
      securityCode: typeof securityCode === 'string' ? sanitizeText(securityCode, 10) : undefined,
    });
    if (!result.ok) {
      res.status(result.statusCode || 400).json({ error: result.error });
      return;
    }

    sendOrderEventToParticipants('order:updated', result.order, result.ownershipRecord);

    for (const seller of result.creditedSellers) {
      sendToUsers([seller.id], {
        type: 'payout:updated',
        payload: {
          userId: seller.id,
          availablePayoutBalance: seller.availablePayoutBalance,
          totalWithdrawnToBank: seller.totalWithdrawnToBank,
          bankAccountMasked: seller.bankAccountMasked,
        },
      });
      dispatchWebPushToUsers([seller.id], {
        title: `Payout Released · Order #${result.order.id}`,
        body: `Buyer confirmed delivery. KSh ${result.order.sellerNetPayout.toLocaleString()} added to your payout balance.`,
        url: '/?mode=seller&tab=payouts',
        tag: `release-${result.order.id}`,
      });
      void sendDeliveryReleasedNotifications(seller, result.order).then((entries) => {
        for (const entry of entries) {
          store.recordEmailLog(entry);
          sendToUsers([seller.id], { type: 'email:notification_sent', payload: { entry } });
        }
      });
    }

    broadcast({
      type: 'treasury:updated',
      payload: { treasury: result.treasury },
    });

    res.json({
      order: store.sanitizeOrderForUser(result.order, req.userId!),
      ownershipRecord: result.ownershipRecord,
      treasury: result.treasury,
    });
  }
);

app.post('/api/orders/:orderId/refund', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const result = store.refundOrderEscrow({
    orderId: req.params.orderId,
    actorId: req.userId!,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  sendOrderEventToParticipants('order:updated', result.order);

  const categoryCounts = store.getCategoryCounts();
  for (const lst of result.updatedListings) {
    broadcast({ type: 'listing:updated', payload: { listing: lst, categoryCounts } });
  }

  broadcast({
    type: 'treasury:updated',
    payload: { treasury: result.treasury },
  });

  res.json({
    order: store.sanitizeOrderForUser(result.order, req.userId!),
    treasury: result.treasury,
    user: result.refundedBuyer,
  });
});

app.post('/api/orders/:orderId/feedback', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { listingId, rating, comment } = req.body as {
    listingId?: string;
    rating?: 'positive' | 'neutral' | 'negative';
    comment?: string;
  };
  if (!listingId || !rating || !['positive', 'neutral', 'negative'].includes(rating)) {
    res.status(400).json({ error: 'Listing ID and valid rating are required.' });
    return;
  }
  const cleanComment = sanitizeText(comment, 500);
  if (cleanComment.length < 3) {
    res.status(400).json({ error: 'Please write a brief feedback comment.' });
    return;
  }
  const result = store.addFeedback({
    orderId: req.params.orderId,
    listingId,
    buyerId: req.userId!,
    rating,
    comment: cleanComment,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  broadcast({
    type: 'feedback:added',
    payload: {
      feedback: result.feedback,
      sellerId: result.seller.id,
      feedbackScore: result.seller.feedbackScore,
      positivePercent: result.seller.positivePercent,
    },
  });
  res.status(201).json({ feedback: result.feedback, order: result.order });
});

app.get('/api/sellers/:sellerId/profile', readLimiter, optionalAuth, (req: AuthenticatedRequest, res) => {
  const user = store.findShopUser(sanitizeText(req.params.sellerId, 80));
  if (!user) {
    res.status(404).json({ error: 'Seller not found.' });
    return;
  }
  const feedback = store.getFeedbackForSeller(user.id);
  const listings = store.getListings().filter((l) => l.sellerId === user.id && l.status !== 'suspended');
  res.json({
    seller: store.toStorefrontSellerProfile(user),
    feedback,
    listings,
    isFollowing: store.isFollowingShop(user.id, req.userId),
  });
});

app.get('/api/messages', readLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({
    messages: store.getMessagesForUser(req.userId!),
    peers: store.getPeerContactsForUser(req.userId!),
  });
});

app.post('/api/messages', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { listingId, recipientId, body, offerAmount } = req.body as {
    listingId?: string;
    recipientId?: string;
    body?: string;
    offerAmount?: number;
  };
  const cleanBody = sanitizeText(body, 2000);
  if (!listingId || !recipientId || cleanBody.length === 0) {
    res.status(400).json({ error: 'Listing, recipient, and message text are required.' });
    return;
  }

  const senderUser = store.findUserById(req.userId!);
  const safety = assessContentSafety({
    userId: req.userId,
    kind: 'message',
    text: cleanBody,
  });
  if (safety.flagged) {
    store.recordSecurityEvent({
      userId: req.userId,
      userEmail: senderUser?.email,
      kind: 'message',
      severity: safety.severity,
      blocked: safety.blocked,
      reasons: safety.reasons,
      excerpt: cleanBody,
    });
  }
  if (safety.blocked) {
    res.status(400).json({
      error: `Message blocked by Spam & Scam Protection: ${safety.reasons[0] || 'Unsafe link or request detected.'}`,
    });
    return;
  }

  const result = store.addMessage({
    listingId,
    senderId: req.userId!,
    recipientId,
    body: cleanBody,
    offerAmount: offerAmount ? Number(offerAmount) : undefined,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  sendToUsers([result.message.senderId, result.message.recipientId], {
    type: 'message:new',
    payload: { message: result.message },
  });
  dispatchWebPushToUsers([result.message.recipientId], {
    title: `Message from ${result.message.senderName}`,
    body: `${result.message.listingTitle}: ${result.message.body.slice(0, 120)}`,
    url: '/?view=messages',
    tag: `msg-${result.message.threadId}`,
  });
  res.status(201).json({ message: result.message });
});

app.post('/api/messages/read', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { threadId } = req.body as { threadId?: string };
  if (threadId) {
    store.markThreadRead(threadId, req.userId!);
  }
  res.json({ ok: true });
});

app.get('/api/stations', readLimiter, (req, res) => {
  const allStations = store.getPickupStations();
  const counties = store.getPickupCountiesList();
  const countyFilter = typeof req.query.county === 'string' ? req.query.county.trim() : '';
  const stations =
    countyFilter && countyFilter.toLowerCase() !== 'all'
      ? allStations.filter((s) => s.county.toLowerCase() === countyFilter.toLowerCase())
      : allStations;
  res.json({ stations, counties, total: stations.length, totalAll: allStations.length });
});

app.get('/api/orders/track/:ref', readLimiter, optionalAuth, (req, res) => {
  const ref = sanitizeIdentifierCode(req.params.ref, 48);
  if (!ref) {
    res.status(400).json({
      error: 'Enter a valid Order Code (ECOM-...), Tracking # (EC-JUM-...), or Pickup Code (PK-...).',
    });
    return;
  }
  const tracked = store.trackOrderByQuery(ref);
  if (!tracked.found || !tracked.summary) {
    res.status(404).json({ error: `No parcel found for reference "${ref}".` });
    return;
  }
  res.json({ summary: tracked.summary });
});

const VALID_SUPPORT_CATEGORIES: SupportTicketCategory[] = [
  'order_delivery',
  'payment_mpesa',
  'pickup_station',
  'item_dispute',
  'account_security',
  'general',
];

app.get('/api/support-tickets', readLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({
    tickets: store.getSupportTicketsForUser(req.userId!),
    careEmail: CUSTOMER_CARE_EMAIL,
  });
});

app.post('/api/support-tickets', writeLimiter, optionalAuth, async (req: AuthenticatedRequest, res) => {
  const { name, email, phone, orderId, category, subject, message } = (req.body || {}) as {
    name?: string;
    email?: string;
    phone?: string;
    orderId?: string;
    category?: string;
    subject?: string;
    message?: string;
  };

  const user = req.userId ? store.findUserById(req.userId) : undefined;
  const cleanName = sanitizeText(name, 80) || user?.displayName || '';
  const cleanEmail = sanitizeText(email, 160) || user?.email || '';
  const cleanPhone = sanitizeText(phone, 32) || user?.phone || '';
  const cleanOrderId = sanitizeIdentifierCode(orderId, 40);
  const cleanSubject = sanitizeText(subject, 140);
  const cleanMessage = sanitizeText(message, 2000);
  const validCategory: SupportTicketCategory = VALID_SUPPORT_CATEGORIES.includes(
    category as SupportTicketCategory
  )
    ? (category as SupportTicketCategory)
    : 'general';

  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Please enter your name.' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Please enter a valid reply email address.' });
    return;
  }
  if (cleanSubject.length < 3) {
    res.status(400).json({ error: 'Please provide a brief subject for your request.' });
    return;
  }
  if (cleanMessage.length < 8) {
    res.status(400).json({ error: 'Please describe how ecom Customer Care can help (at least 8 characters).' });
    return;
  }

  const ticketSafety = assessContentSafety({
    userId: req.userId || getClientIp(req),
    kind: 'ticket',
    text: `${cleanSubject} ${cleanMessage}`,
  });
  if (ticketSafety.flagged) {
    store.recordSecurityEvent({
      userId: req.userId,
      userEmail: cleanEmail,
      kind: 'ticket',
      severity: ticketSafety.severity,
      blocked: ticketSafety.blocked,
      reasons: ticketSafety.reasons,
      excerpt: cleanSubject,
    });
  }
  if (ticketSafety.blocked) {
    res.status(400).json({
      error: `Support message blocked by Spam & Scam Protection: ${ticketSafety.reasons[0] || 'Unsafe content detected.'}`,
    });
    return;
  }

  const ticket = store.createSupportTicket({
    userId: req.userId,
    name: cleanName,
    email: cleanEmail,
    phone: cleanPhone || undefined,
    orderId: cleanOrderId || undefined,
    category: validCategory,
    subject: cleanSubject,
    message: cleanMessage,
  });

  void sendSupportTicketNotifications(ticket, user ? store.toPublicUser(user) : undefined).then(
    (entries) => {
      for (const entry of entries) {
        store.recordEmailLog(entry);
        if (user) {
          sendToUsers([user.id], { type: 'email:notification_sent', payload: { entry } });
        }
      }
    }
  );

  res.status(201).json({ ticket, careEmail: CUSTOMER_CARE_EMAIL });
});

const VALID_SCAM_REASONS: ScamReportReason[] = [
  'off_platform_payment',
  'phishing_link',
  'pin_harvesting',
  'counterfeit_or_fake',
  'spam_or_flood',
  'suspicious_pricing',
  'other',
];

app.post('/api/safety/report', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const { targetType, targetId, reason, details } = (req.body || {}) as {
    targetType?: string;
    targetId?: string;
    reason?: string;
    details?: string;
  };
  if (targetType !== 'listing' && targetType !== 'message' && targetType !== 'user') {
    res.status(400).json({ error: 'Invalid report target type.' });
    return;
  }
  const cleanTargetId = sanitizeText(targetId, 120);
  if (!cleanTargetId) {
    res.status(400).json({ error: 'Target ID is required.' });
    return;
  }
  const validReason: ScamReportReason = VALID_SCAM_REASONS.includes(reason as ScamReportReason)
    ? (reason as ScamReportReason)
    : 'other';

  const result = store.createScamReport({
    reporterId: req.userId!,
    targetType,
    targetId: cleanTargetId,
    reason: validReason,
    details: sanitizeText(details, 1000) || `Reported ${validReason.replace(/_/g, ' ')}`,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.status(201).json({ report: result.report });
});

app.post('/api/telemetry/app-open', writeLimiter, optionalAuth, (req: AuthenticatedRequest, res) => {
  const result = store.recordAppOpen(req.userId);
  res.json({
    ok: true,
    totalAppOpens: result.totalAppOpens,
    user: result.user || null,
  });
});

app.get('/api/reminders', readLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ reminders: store.getRemindersForUser(req.userId!) });
});

app.post('/api/reminders/:reminderId/read', writeLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const reminder = store.markReminderRead(req.params.reminderId, req.userId!);
  if (!reminder) {
    res.status(404).json({ error: 'Reminder not found.' });
    return;
  }
  res.json({ ok: true, reminder });
});

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.webmanifest' ||
            base === 'version.json'
          ) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (!transformed) {
          next();
          return;
        }
        const noWsCode = transformed.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return undefined;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(noWsCode);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  }

  server?.listen(PORT, '0.0.0.0', () => {
    console.log(`ecom real-time server running on http://0.0.0.0:${PORT}`);
  });
}

if (!IS_VERCEL) {
  void startServer();
}

export { app };
export default app;
