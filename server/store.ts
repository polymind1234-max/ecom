import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as webpush from 'web-push';
import type {
  BankWithdrawal,
  BidEntry,
  CategoryId,
  ChatMessage,
  DeliveryMethod,
  DeveloperOverviewSnapshot,
  DeveloperUserRecord,
  DigitalTreasuryState,
  DispatchInfo,
  EmailNotificationLogEntry,
  FeedbackEntry,
  ItemCondition,
  Listing,
  ListingChoiceGroup,
  LiveClientSession,
  MpesaPaymentAttempt,
  NotificationChannel,
  OfferEntry,
  Order,
  OrderPaymentStatus,
  OrderRequest,
  OrderStatus,
  OrderStatusEvent,
  OwnershipRecord,
  PaginatedListingsResponse,
  PaymentOptionType,
  PickupSchedule,
  PickupStation,
  PriceGuide,
  ProductIdentifiers,
  PushSubscriptionPayload,
  ScamReport,
  ScamReportReason,
  SecurityEventEntry,
  SellerBankAccountMasked,
  ShopProfile,
  StoreCategory,
  StorePromotion,
  StorefrontCampaign,
  StorefrontLayoutTheme,
  StoredPushSubscription,
  SupportTicket,
  SupportTicketCategory,
  TreasuryTransaction,
  UserPublic,
  UserReminderMessage,
} from '../src/types.ts';
import {
  findMatchingShops,
  matchesCassiniQuery,
  scoreCassiniListing,
} from '../src/utils/cassini.ts';
import {
  calculatePromotionalCartTotals,
} from '../src/utils/promotions.ts';
import {
  CUSTOMER_CARE_EMAIL,
  PICKUP_STATIONS,
  PLATFORM_TOLL_FEE_RATE,
  calculateZoneDeliveryFee,
  findPickupStationById,
  formatPaymentLocationText,
  getPickupCounties,
  getStationCodes,
  getTollFeeRate,
} from '../src/utils/format.ts';

export interface StoredBankAccount {
  bankName: string;
  bankCountry: string;
  currency: 'KES' | 'USD';
  accountHolderName: string;
  accountNumber: string;
  accountLast4: string;
  branchOrSwiftCode?: string;
  accountType?: 'checking' | 'savings' | 'business';
  updatedAt: number;
}

export interface StoredUser extends UserPublic {
  passwordHash: string;
  bankAccount?: StoredBankAccount;
}

export interface PendingOrderPayload {
  items: { listingId: string; quantity: number; selectedChoices?: Record<string, string> }[];
  fulfillmentMethod: DeliveryMethod | 'shipping';
  pickupStationId?: string;
  paymentType?: PaymentOptionType;
  paymentStatus?: OrderPaymentStatus;
  mpesaReceipt?: string;
  checkoutRequestId?: string;
  notificationChannel?: NotificationChannel;
  shippingAddress: Order['shippingAddress'];
  paymentMethod: string;
  promoCode?: string;
  orderRequestId?: string;
  pickupSchedule?: {
    scheduledDate: string;
    timeWindow: string;
    meetupLocation: string;
    notes: string;
  };
}

export interface StoredMpesaPayment extends MpesaPaymentAttempt {
  orderPayload?: PendingOrderPayload;
}

interface StoredMediaBlob {
  mime: string;
  base64: string;
  size: number;
  createdAt: number;
}

interface DatabaseSchema {
  users: StoredUser[];
  listings: Listing[];
  maxBids: Record<string, Record<string, number>>;
  offers: OfferEntry[];
  orderRequests: OrderRequest[];
  orders: Order[];
  ownershipRecords: OwnershipRecord[];
  bankWithdrawals: BankWithdrawal[];
  mpesaPayments: StoredMpesaPayment[];
  emailLogs: EmailNotificationLogEntry[];
  messages: ChatMessage[];
  feedback: FeedbackEntry[];
  supportTickets: SupportTicket[];
  scamReports: ScamReport[];
  securityEvents: SecurityEventEntry[];
  userReminders: UserReminderMessage[];
  pushSubscriptions: StoredPushSubscription[];
  shopFollowers: Record<string, string[]>;
  vapidKeys?: {
    publicKey: string;
    privateKey: string;
    subject: string;
  };
  mediaBlobs: Record<string, StoredMediaBlob>;
  totalAppOpens: number;
  resetAt?: number;
  treasury: DigitalTreasuryState;
}

const SOURCE_DATA_DIR = path.resolve(process.cwd(), 'data');
const SOURCE_DB_PATH = path.join(SOURCE_DATA_DIR, 'emart-db.json');
const IS_VERCEL = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const DATA_DIR = IS_VERCEL ? path.join('/tmp', 'ecom-data') : SOURCE_DATA_DIR;
const DB_PATH = path.join(DATA_DIR, 'emart-db.json');

function createEmptyDatabase(): DatabaseSchema {
  return {
    users: [],
    listings: [],
    maxBids: {},
    offers: [],
    orderRequests: [],
    orders: [],
    ownershipRecords: [],
    bankWithdrawals: [],
    mpesaPayments: [],
    emailLogs: [],
    messages: [],
    feedback: [],
    supportTickets: [],
    scamReports: [],
    securityEvents: [],
    userReminders: [],
    pushSubscriptions: [],
    shopFollowers: {},
    mediaBlobs: {},
    totalAppOpens: 0,
    resetAt: Date.now(),
    treasury: {
      balance: 0,
      escrowHeldTotal: 0,
      totalReleasedToSellers: 0,
      tollFeeRate: PLATFORM_TOLL_FEE_RATE,
      transactions: [],
    },
  };
}

const CATEGORY_META_SERVER: Record<Exclude<CategoryId, 'all'>, { prefix: string }> = {
  electronics: { prefix: 'ELC' },
  phones: { prefix: 'PHN' },
  computing: { prefix: 'CMP' },
  cameras: { prefix: 'CAM' },
  watches: { prefix: 'WTC' },
  bags: { prefix: 'BAG' },
  beauty: { prefix: 'BTY' },
  furniture: { prefix: 'FRN' },
  kids: { prefix: 'KID' },
  instruments: { prefix: 'MUS' },
  books: { prefix: 'BOK' },
  sports: { prefix: 'SPT' },
  tools: { prefix: 'TOL' },
  motors: { prefix: 'MTR' },
  collectibles: { prefix: 'COL' },
};

function roundCents(n: number): number {
  return Math.round(n * 100) / 100;
}

class MarketplaceStore {
  private db: DatabaseSchema;
  private listingMap = new Map<string, Listing>();
  private searchIndex = new Map<string, string>();
  private pinAttemptTracker = new Map<string, { count: number; lockedUntil: number }>();
  private saveTimer: NodeJS.Timeout | null = null;
  private writeInFlight = false;
  private writePending = false;

  constructor() {
    this.db = this.load();
    this.rebuildIndexes();
  }

  private buildSearchBlob(lst: Listing): string {
    const codes = [
      lst.itemCode,
      lst.identifiers?.upc,
      lst.identifiers?.ean,
      lst.identifiers?.isbn,
      lst.identifiers?.mpn,
    ]
      .filter(Boolean)
      .join(' ');
    const choiceText = (lst.choices || [])
      .map((c) => `${c.name} ${c.options.join(' ')}`)
      .join(' ');
    const specText = Object.entries(lst.specifics || {})
      .map(([k, v]) => `${k} ${v}`)
      .join(' ');
    const shopText = `${lst.sellerShopName || ''} ${lst.sellerShopTagline || ''}`;
    return `${lst.title} ${lst.subtitle} ${lst.description} ${lst.sellerName} ${shopText} ${lst.location} ${lst.pickupCity || ''} ${lst.category} ${lst.condition} ${codes} ${choiceText} ${specText}`.toLowerCase();
  }

  private indexListing(lst: Listing): void {
    this.listingMap.set(lst.id, lst);
    this.searchIndex.set(lst.id, this.buildSearchBlob(lst));
  }

  private rebuildIndexes(): void {
    this.listingMap.clear();
    this.searchIndex.clear();
    for (const lst of this.db.listings) {
      if (!lst.itemCode) {
        const meta = CATEGORY_META_SERVER[lst.category] || { prefix: 'ITM' };
        lst.itemCode = lst.identifiers?.mpn || `EM-${meta.prefix}-${lst.id.slice(-6).toUpperCase()}`;
      }
      this.indexListing(lst);
    }
  }

  private load(): DatabaseSchema {
    try {
      const readTarget = fs.existsSync(DB_PATH)
        ? DB_PATH
        : IS_VERCEL && fs.existsSync(SOURCE_DB_PATH)
        ? SOURCE_DB_PATH
        : '';
      if (readTarget) {
        const raw = fs.readFileSync(readTarget, 'utf8');
        const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
        if (parsed && Array.isArray(parsed.listings) && Array.isArray(parsed.users)) {
          return {
            users: parsed.users.map((u) => {
              const rawRec = u as StoredUser & { walletBalance?: number };
              const { walletBalance: _removedWallet, ...cleanUser } = rawRec;
              return {
                ...cleanUser,
                phone: cleanUser.phone ?? '',
                whatsapp: cleanUser.whatsapp ?? '',
                availablePayoutBalance:
                  typeof cleanUser.availablePayoutBalance === 'number'
                    ? cleanUser.availablePayoutBalance
                    : 0,
                totalWithdrawnToBank:
                  typeof cleanUser.totalWithdrawnToBank === 'number'
                    ? cleanUser.totalWithdrawnToBank
                    : 0,
                emailNotificationsEnabled: cleanUser.emailNotificationsEnabled !== false,
                phoneNotificationsEnabled: cleanUser.phoneNotificationsEnabled !== false,
                notificationChannel: cleanUser.notificationChannel ?? 'both',
                appOpenCount: typeof cleanUser.appOpenCount === 'number' ? cleanUser.appOpenCount : 0,
                lastOpenedAt:
                  typeof cleanUser.lastOpenedAt === 'number' ? cleanUser.lastOpenedAt : undefined,
                lastLoginAt:
                  typeof cleanUser.lastLoginAt === 'number' ? cleanUser.lastLoginAt : undefined,
                lastSeenAt:
                  typeof cleanUser.lastSeenAt === 'number' ? cleanUser.lastSeenAt : undefined,
              };
            }),
            listings: parsed.listings.map((lst) => {
              const rawCat = lst.category as string;
              const migratedCat: Exclude<CategoryId, 'all'> =
                rawCat === 'sneakers'
                  ? 'bags'
                  : rawCat === 'home' || rawCat === 'kitchen'
                  ? 'furniture'
                  : (rawCat as Exclude<CategoryId, 'all'>);
              return { ...lst, category: migratedCat };
            }),
            maxBids: parsed.maxBids ?? {},
            offers: parsed.offers ?? [],
            orderRequests: parsed.orderRequests ?? [],
            orders: parsed.orders ?? [],
            ownershipRecords: parsed.ownershipRecords ?? [],
            bankWithdrawals: parsed.bankWithdrawals ?? [],
            mpesaPayments: parsed.mpesaPayments ?? [],
            emailLogs: parsed.emailLogs ?? [],
            messages: parsed.messages ?? [],
            feedback: parsed.feedback ?? [],
            supportTickets: parsed.supportTickets ?? [],
            scamReports: parsed.scamReports ?? [],
            securityEvents: parsed.securityEvents ?? [],
            userReminders: parsed.userReminders ?? [],
            pushSubscriptions: Array.isArray(parsed.pushSubscriptions) ? parsed.pushSubscriptions : [],
            shopFollowers:
              parsed.shopFollowers && typeof parsed.shopFollowers === 'object'
                ? parsed.shopFollowers
                : {},
            vapidKeys: parsed.vapidKeys,
            mediaBlobs: parsed.mediaBlobs ?? {},
            totalAppOpens: typeof parsed.totalAppOpens === 'number' ? parsed.totalAppOpens : 0,
            resetAt: typeof parsed.resetAt === 'number' ? parsed.resetAt : 0,
            treasury: parsed.treasury ?? {
              balance: 0,
              escrowHeldTotal: 0,
              totalReleasedToSellers: 0,
              tollFeeRate: PLATFORM_TOLL_FEE_RATE,
              transactions: [],
            },
          };
        }
      }
    } catch {
      // Fall back to clean empty database
    }
    const empty = createEmptyDatabase();
    this.persistSync(empty);
    return empty;
  }

  public getResetAt(): number {
    return typeof this.db.resetAt === 'number' ? this.db.resetAt : 0;
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      void this.flushAsync();
    }, 100);
  }

  private persistSync(data: DatabaseSchema): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmpPath = `${DB_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf8');
      fs.renameSync(tmpPath, DB_PATH);
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }

  private async flushAsync(): Promise<void> {
    if (this.writeInFlight) {
      this.writePending = true;
      return;
    }
    this.writeInFlight = true;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        await fs.promises.mkdir(DATA_DIR, { recursive: true });
      }
      const snapshot = JSON.stringify(this.db);
      const tmpPath = `${DB_PATH}.${process.pid}.tmp`;
      await fs.promises.writeFile(tmpPath, snapshot, 'utf8');
      await fs.promises.rename(tmpPath, DB_PATH);
    } catch (err) {
      console.error('Failed to persist store:', err);
    } finally {
      this.writeInFlight = false;
      if (this.writePending) {
        this.writePending = false;
        void this.flushAsync();
      }
    }
  }

  public isDeveloperAdmin(u?: Pick<UserPublic, 'role' | 'email'> | null): boolean {
    if (!u) return false;
    const normEmail = (u.email || '').trim().toLowerCase();
    if (!normEmail) return false;
    if (normEmail === CUSTOMER_CARE_EMAIL.toLowerCase()) return true;
    const extraAdmins = (process.env.DEVELOPER_ADMIN_EMAILS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    return extraAdmins.includes(normEmail);
  }

  public toPublicUser(u: StoredUser): UserPublic {
    const { passwordHash: _ignored, bankAccount, ...pub } = u;
    const bankAccountMasked: SellerBankAccountMasked | undefined = bankAccount
      ? {
          bankName: bankAccount.bankName,
          bankCountry: bankAccount.bankCountry,
          currency: bankAccount.currency,
          accountHolderName: bankAccount.accountHolderName,
          accountLast4: bankAccount.accountLast4,
          branchOrSwiftCode: bankAccount.branchOrSwiftCode,
          accountType: bankAccount.accountType,
          updatedAt: bankAccount.updatedAt,
        }
      : undefined;
    const followerCount = (this.db.shopFollowers?.[u.id] || []).length;
    const shopProfile = pub.shopProfile
      ? { ...pub.shopProfile, followerCount }
      : undefined;
    return {
      ...pub,
      shopProfile,
      availablePayoutBalance:
        typeof pub.availablePayoutBalance === 'number' ? pub.availablePayoutBalance : 0,
      totalWithdrawnToBank:
        typeof pub.totalWithdrawnToBank === 'number' ? pub.totalWithdrawnToBank : 0,
      bankAccountMasked,
      role: this.isDeveloperAdmin(pub) ? 'admin' : 'user',
      appOpenCount: typeof pub.appOpenCount === 'number' ? pub.appOpenCount : 0,
    };
  }

  public toStorefrontSellerProfile(u: StoredUser): UserPublic {
    const pub = this.toPublicUser(u);
    return {
      ...pub,
      email: u.shopProfile?.shopEmail || '',
      availablePayoutBalance: 0,
      totalWithdrawnToBank: 0,
      bankAccountMasked: undefined,
    };
  }

  public findShopUser(idOrSlug: string): StoredUser | undefined {
    const clean = idOrSlug.trim().toLowerCase();
    if (!clean) return undefined;
    return this.db.users.find(
      (u) =>
        u.id.toLowerCase() === clean ||
        (u.firebaseUid && u.firebaseUid.toLowerCase() === clean) ||
        u.username.toLowerCase() === clean ||
        (u.shopProfile?.shopSlug && u.shopProfile.shopSlug.toLowerCase() === clean)
    );
  }

  public buildPublicShopMap(): Record<string, UserPublic> {
    const map: Record<string, UserPublic> = {};
    for (const u of this.db.users) {
      const pub = this.toStorefrontSellerProfile(u);
      map[u.id] = pub;
      if (u.firebaseUid) map[u.firebaseUid] = pub;
      if (u.shopProfile?.shopSlug) map[u.shopProfile.shopSlug] = pub;
    }
    return map;
  }

  public getPublicStorefrontsList(): UserPublic[] {
    return this.db.users
      .filter(
        (u) =>
          Boolean(u.shopProfile?.shopName) ||
          this.db.listings.some((l) => l.sellerId === u.id && l.status === 'active')
      )
      .map((u) => this.toStorefrontSellerProfile(u));
  }

  public recordAppOpen(userId?: string): { totalAppOpens: number; user?: UserPublic } {
    const now = Date.now();
    this.db.totalAppOpens = (this.db.totalAppOpens || 0) + 1;
    let updatedUser: UserPublic | undefined;
    if (userId) {
      const user = this.findUserById(userId);
      if (user) {
        user.appOpenCount = (user.appOpenCount || 0) + 1;
        user.lastOpenedAt = now;
        user.lastSeenAt = now;
        updatedUser = this.toPublicUser(user);
      }
    }
    this.scheduleSave();
    return { totalAppOpens: this.db.totalAppOpens, user: updatedUser };
  }

  public recordUserLogin(userId: string): UserPublic | null {
    const user = this.findUserById(userId);
    if (!user) return null;
    const now = Date.now();
    user.lastLoginAt = now;
    user.lastSeenAt = now;
    this.scheduleSave();
    return this.toPublicUser(user);
  }

  public touchUserActivity(userId: string): void {
    const user = this.findUserById(userId);
    if (!user) return;
    user.lastSeenAt = Date.now();
    this.scheduleSave();
  }

  public getTreasury(): DigitalTreasuryState {
    return this.db.treasury;
  }

  public findUserById(id: string): StoredUser | undefined {
    return this.db.users.find((u) => u.id === id);
  }

  public findUserByFirebaseUid(uid: string): StoredUser | undefined {
    return this.db.users.find((u) => u.firebaseUid === uid);
  }

  public findUserByEmailOrUsername(identifier: string): StoredUser | undefined {
    const norm = identifier.trim().toLowerCase();
    return this.db.users.find(
      (u) => u.email.toLowerCase() === norm || u.username.toLowerCase() === norm
    );
  }

  public findOrCreateFirebaseUser(params: {
    firebaseUid: string;
    email: string;
    displayName: string;
    emailVerified?: boolean;
  }): { user: UserPublic; isNew: boolean } {
    const existingByUid = this.db.users.find((u) => u.firebaseUid === params.firebaseUid);
    if (existingByUid) return { user: this.toPublicUser(existingByUid), isNew: false };

    const existingByEmail = this.findUserByEmailOrUsername(params.email);
    if (existingByEmail) {
      if (params.emailVerified) {
        existingByEmail.firebaseUid = params.firebaseUid;
        this.scheduleSave();
        return { user: this.toPublicUser(existingByEmail), isNew: false };
      }
      // Do not link unverified tokens onto an existing account with a different UID
      if (!existingByEmail.firebaseUid || existingByEmail.firebaseUid === params.firebaseUid) {
        return { user: this.toPublicUser(existingByEmail), isNew: false };
      }
    }

    const deterministicUid = params.firebaseUid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
    const created = this.createUser({
      fixedId: deterministicUid ? `fb-${deterministicUid}` : undefined,
      displayName: params.displayName,
      email: params.email,
      passwordHash: `fb:${crypto.randomBytes(24).toString('hex')}`,
      location: 'Worldwide',
      firebaseUid: params.firebaseUid,
    });
    return { user: created, isNew: true };
  }

  public recordTermsAcceptance(userId: string, version: string): UserPublic | null {
    const user = this.findUserById(userId);
    if (!user) return null;
    user.termsAcceptedVersion = version.trim().slice(0, 48);
    user.termsAcceptedAt = Date.now();
    this.scheduleSave();
    return this.toPublicUser(user);
  }

  public getOrCreateVapidKeys(): { publicKey: string; privateKey: string; subject: string } {
    const envPublic = (process.env.VAPID_PUBLIC_KEY || '').trim();
    const envPrivate = (process.env.VAPID_PRIVATE_KEY || '').trim();
    const envSubject = (process.env.VAPID_SUBJECT || `mailto:${CUSTOMER_CARE_EMAIL}`).trim();
    if (envPublic && envPrivate) {
      return { publicKey: envPublic, privateKey: envPrivate, subject: envSubject };
    }
    if (this.db.vapidKeys?.publicKey && this.db.vapidKeys?.privateKey) {
      return {
        publicKey: this.db.vapidKeys.publicKey,
        privateKey: this.db.vapidKeys.privateKey,
        subject: this.db.vapidKeys.subject || envSubject,
      };
    }
    const generated = webpush.generateVAPIDKeys();
    this.db.vapidKeys = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject: envSubject,
    };
    this.scheduleSave();
    return this.db.vapidKeys;
  }

  public savePushSubscription(params: {
    userId: string;
    subscription: PushSubscriptionPayload;
    userAgent?: string;
  }): { ok: true; record: StoredPushSubscription; user: UserPublic } | { ok: false; error: string } {
    const user = this.findUserById(params.userId);
    if (!user) return { ok: false, error: 'Account not found.' };

    const endpoint = String(params.subscription?.endpoint || '').trim();
    const p256dh = String(params.subscription?.keys?.p256dh || '').trim();
    const auth = String(params.subscription?.keys?.auth || '').trim();
    if (!endpoint.startsWith('https://') || !p256dh || !auth) {
      return { ok: false, error: 'Invalid browser push subscription.' };
    }

    if (!Array.isArray(this.db.pushSubscriptions)) {
      this.db.pushSubscriptions = [];
    }

    const now = Date.now();
    const existing = this.db.pushSubscriptions.find((s) => s.endpoint === endpoint);
    if (existing) {
      existing.userId = user.id;
      existing.firebaseUid = user.firebaseUid;
      existing.expirationTime = params.subscription.expirationTime ?? null;
      existing.keys = { p256dh, auth };
      existing.userAgent = params.userAgent ? params.userAgent.slice(0, 160) : existing.userAgent;
      existing.updatedAt = now;
      user.pushNotificationsEnabled = true;
      this.scheduleSave();
      return { ok: true, record: existing, user: this.toPublicUser(user) };
    }

    const record: StoredPushSubscription = {
      id: `push-${crypto.randomUUID().slice(0, 10)}`,
      userId: user.id,
      firebaseUid: user.firebaseUid,
      endpoint,
      expirationTime: params.subscription.expirationTime ?? null,
      keys: { p256dh, auth },
      userAgent: params.userAgent ? params.userAgent.slice(0, 160) : undefined,
      createdAt: now,
      updatedAt: now,
    };
    this.db.pushSubscriptions.unshift(record);
    if (this.db.pushSubscriptions.length > 500) {
      this.db.pushSubscriptions.length = 500;
    }
    user.pushNotificationsEnabled = true;
    this.scheduleSave();
    return { ok: true, record, user: this.toPublicUser(user) };
  }

  public removePushSubscription(params: { userId: string; endpoint?: string }): UserPublic | null {
    const user = this.findUserById(params.userId);
    if (!Array.isArray(this.db.pushSubscriptions)) this.db.pushSubscriptions = [];
    if (params.endpoint) {
      this.db.pushSubscriptions = this.db.pushSubscriptions.filter(
        (s) => !(s.userId === params.userId && s.endpoint === params.endpoint)
      );
    } else {
      this.db.pushSubscriptions = this.db.pushSubscriptions.filter(
        (s) => s.userId !== params.userId
      );
    }
    if (user) {
      const remaining = this.db.pushSubscriptions.some((s) => s.userId === user.id);
      user.pushNotificationsEnabled = remaining;
      this.scheduleSave();
      return this.toPublicUser(user);
    }
    this.scheduleSave();
    return null;
  }

  public removePushSubscriptionByEndpoint(endpoint: string): void {
    if (!Array.isArray(this.db.pushSubscriptions)) return;
    const before = this.db.pushSubscriptions.length;
    this.db.pushSubscriptions = this.db.pushSubscriptions.filter((s) => s.endpoint !== endpoint);
    if (this.db.pushSubscriptions.length !== before) {
      this.scheduleSave();
    }
  }

  public getPushSubscriptionsForUser(userId: string): StoredPushSubscription[] {
    return (this.db.pushSubscriptions || []).filter((s) => s.userId === userId);
  }

  public createUser(params: {
    fixedId?: string;
    displayName: string;
    email: string;
    passwordHash: string;
    location: string;
    phone?: string;
    whatsapp?: string;
    firebaseUid?: string;
    termsAcceptedVersion?: string;
  }): UserPublic {
    const cleanName = params.displayName.trim();
    const baseUsername =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '.')
        .replace(/^\.+|\.+$/g, '')
        .slice(0, 18) || 'member';
    const suffix = crypto.randomBytes(2).toString('hex');
    const initials =
      cleanName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() ?? '')
        .join('') || 'EC';

    const nowTs = Date.now();
    const newUser: StoredUser = {
      id: params.fixedId || `user-${crypto.randomUUID().slice(0, 8)}`,
      username: `${baseUsername}.${suffix}`,
      displayName: cleanName,
      email: params.email.trim().toLowerCase(),
      phone: (params.phone || '').trim(),
      whatsapp: (params.whatsapp || params.phone || '').trim(),
      avatarInitials: initials,
      location: params.location.trim() || 'Worldwide',
      availablePayoutBalance: 0,
      totalWithdrawnToBank: 0,
      shopProfile: {
        shopName: `${cleanName}'s Shop`,
        shopTagline: 'Pre-owned items verified with PIN handover',
        shopBio: '',
        primaryCategory: 'multi',
        shopPhone: (params.phone || '').trim(),
        shopWhatsapp: (params.whatsapp || params.phone || '').trim(),
        shopEmail: params.email.trim().toLowerCase(),
        shopAddress: params.location.trim() || '',
        returnPolicy: 'Inspected at station · Held safely until buyer 4-digit PIN verification',
        businessHours: 'Mon–Sat · 8:00 AM – 6:00 PM',
        updatedAt: nowTs,
      },
      feedbackScore: 0,
      positivePercent: 100,
      itemsSold: 0,
      memberSince: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
      firebaseUid: params.firebaseUid,
      emailNotificationsEnabled: true,
      phoneNotificationsEnabled: true,
      pushNotificationsEnabled: false,
      notificationChannel: params.phone ? 'both' : 'email',
      termsAcceptedVersion: params.termsAcceptedVersion || '2026-04-ecom-v1',
      termsAcceptedAt: nowTs,
      appOpenCount: 1,
      lastOpenedAt: nowTs,
      lastLoginAt: nowTs,
      lastSeenAt: nowTs,
      passwordHash: params.passwordHash,
    };
    this.db.users.push(newUser);
    this.db.totalAppOpens = (this.db.totalAppOpens || 0) + 1;
    this.scheduleSave();
    return this.toPublicUser(newUser);
  }

  public updateUserProfile(
    userId: string,
    updates: { displayName?: string; location?: string; phone?: string; whatsapp?: string }
  ): UserPublic | null {
    const user = this.findUserById(userId);
    if (!user) return null;

    if (updates.displayName && updates.displayName.trim().length >= 2) {
      user.displayName = updates.displayName.trim().slice(0, 80);
    }
    if (typeof updates.location === 'string') {
      user.location = updates.location.trim().slice(0, 120) || user.location;
    }
    if (typeof updates.phone === 'string') {
      user.phone = updates.phone.trim().slice(0, 32);
    }
    if (typeof updates.whatsapp === 'string') {
      user.whatsapp = updates.whatsapp.trim().slice(0, 32);
    }

    for (const lst of this.db.listings) {
      if (lst.sellerId === user.id) {
        lst.sellerName = user.displayName;
        lst.sellerPhone = user.phone;
        lst.sellerWhatsapp = user.whatsapp;
        lst.location = user.location;
      }
    }

    this.scheduleSave();
    return this.toPublicUser(user);
  }

  public linkFirebaseUid(userId: string, firebaseUid: string): UserPublic | null {
    const user = this.findUserById(userId);
    if (!user || !firebaseUid.trim()) return null;
    user.firebaseUid = firebaseUid.trim();
    for (const lst of this.db.listings) {
      if (lst.sellerId === user.id) {
        lst.sellerFirebaseUid = user.firebaseUid;
      }
    }
    this.scheduleSave();
    return this.toPublicUser(user);
  }

  public updateShopProfile(
    userId: string,
    updates: Partial<ShopProfile>
  ):
    | { ok: true; user: UserPublic; shopProfile: ShopProfile; updatedListings: Listing[] }
    | { ok: false; error: string } {
    const user = this.findUserById(userId);
    if (!user) return { ok: false, error: 'Shop owner account not found.' };

    const cleanShopName = (updates.shopName ?? user.shopProfile?.shopName ?? `${user.displayName}'s Shop`)
      .trim()
      .slice(0, 80);
    if (cleanShopName.length < 2) {
      return { ok: false, error: 'Shop name must be at least 2 characters.' };
    }

    const now = Date.now();
    const slugSource = updates.shopSlug?.trim() || cleanShopName;
    const prev = user.shopProfile;
    const cleanSlug = slugSource
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);

    const ALLOWED_THEMES: StorefrontLayoutTheme[] = [
      'classic_grid',
      'editorial_showcase',
      'boutique_minimal',
    ];
    const nextTheme: StorefrontLayoutTheme =
      updates.layoutTheme && ALLOWED_THEMES.includes(updates.layoutTheme)
        ? updates.layoutTheme
        : prev?.layoutTheme || 'classic_grid';

    const ALLOWED_SECTIONS = new Set(['featured', 'promotions', 'categories', 'catalog']);
    const nextSectionOrder: ('featured' | 'promotions' | 'categories' | 'catalog')[] =
      Array.isArray(updates.sectionOrder) && updates.sectionOrder.length > 0
        ? Array.from(
            new Set(
              updates.sectionOrder.filter((s): s is 'featured' | 'promotions' | 'categories' | 'catalog' =>
                ALLOWED_SECTIONS.has(s)
              )
            )
          )
        : prev?.sectionOrder || ['featured', 'promotions', 'categories', 'catalog'];

    let nextStoreCategories: StoreCategory[] | undefined = prev?.storeCategories;
    if (Array.isArray(updates.storeCategories)) {
      const seenCatIds = new Set<string>();
      nextStoreCategories = updates.storeCategories
        .slice(0, 12)
        .map((cat, idx) => {
          const cleanName = String(cat?.name || '').trim().slice(0, 48);
          if (!cleanName) return null;
          let cid = String(cat?.id || '')
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_-]/g, '-')
            .slice(0, 40);
          if (!cid || seenCatIds.has(cid)) {
            cid = `cat-${idx + 1}-${crypto.randomBytes(2).toString('hex')}`;
          }
          seenCatIds.add(cid);
          return {
            id: cid,
            name: cleanName,
            description: String(cat?.description || '').trim().slice(0, 140) || undefined,
            sortOrder: typeof cat?.sortOrder === 'number' ? cat.sortOrder : idx,
          } as StoreCategory;
        })
        .filter((c): c is StoreCategory => Boolean(c));
    }

    const sellerListingIds = new Set(
      this.db.listings.filter((l) => l.sellerId === user.id).map((l) => l.id)
    );
    const nextFeaturedIds: string[] | undefined = Array.isArray(updates.featuredListingIds)
      ? Array.from(
          new Set(
            updates.featuredListingIds
              .map((id) => String(id || '').trim())
              .filter((id) => sellerListingIds.has(id))
          )
        ).slice(0, 8)
      : prev?.featuredListingIds;

    const cleanHex = (raw?: string): string | undefined => {
      const val = (raw || '').trim();
      return /^#[0-9a-fA-F]{6}$/.test(val) ? val.toLowerCase() : undefined;
    };

    const nextProfile: ShopProfile = {
      shopName: cleanShopName,
      shopSlug: cleanSlug || undefined,
      shopTagline: (updates.shopTagline ?? prev?.shopTagline ?? '').trim().slice(0, 160),
      shopBio: (updates.shopBio ?? prev?.shopBio ?? '').trim().slice(0, 800),
      primaryCategory: updates.primaryCategory ?? prev?.primaryCategory ?? 'multi',
      shopPhone: (updates.shopPhone ?? prev?.shopPhone ?? user.phone ?? '').trim().slice(0, 32),
      shopWhatsapp: (updates.shopWhatsapp ?? prev?.shopWhatsapp ?? user.whatsapp ?? '').trim().slice(0, 32),
      shopEmail: (updates.shopEmail ?? prev?.shopEmail ?? user.email ?? '').trim().slice(0, 160),
      shopAddress: (updates.shopAddress ?? prev?.shopAddress ?? user.location ?? '').trim().slice(0, 200),
      pickupStationId: (updates.pickupStationId ?? prev?.pickupStationId ?? '').trim().slice(0, 64) || undefined,
      returnPolicy: (updates.returnPolicy ?? prev?.returnPolicy ?? '').trim().slice(0, 240),
      businessHours: (updates.businessHours ?? prev?.businessHours ?? '').trim().slice(0, 120),
      bannerUrl:
        updates.bannerUrl === ''
          ? undefined
          : (updates.bannerUrl ?? prev?.bannerUrl ?? '').trim().slice(0, 600) || undefined,
      bannerPreset:
        updates.bannerPreset === ''
          ? undefined
          : (updates.bannerPreset ?? prev?.bannerPreset ?? '').trim().slice(0, 60) || undefined,
      logoUrl:
        updates.logoUrl === ''
          ? undefined
          : (updates.logoUrl ?? prev?.logoUrl ?? '').trim().slice(0, 600) || undefined,
      accentColor: cleanHex(updates.accentColor) ?? prev?.accentColor ?? '#3665f3',
      heroHeadline: (updates.heroHeadline ?? prev?.heroHeadline ?? '').trim().slice(0, 140) || undefined,
      heroSubtitle: (updates.heroSubtitle ?? prev?.heroSubtitle ?? '').trim().slice(0, 260) || undefined,
      announcementBar:
        updates.announcementBar === ''
          ? undefined
          : (updates.announcementBar ?? prev?.announcementBar ?? '').trim().slice(0, 160) || undefined,
      layoutTheme: nextTheme,
      storeCategories: nextStoreCategories,
      featuredListingIds: nextFeaturedIds,
      featuredSectionTitle:
        (updates.featuredSectionTitle ?? prev?.featuredSectionTitle ?? '').trim().slice(0, 80) ||
        undefined,
      sectionOrder: nextSectionOrder,
      promotions: prev?.promotions,
      campaigns: prev?.campaigns,
      followerCount: (this.db.shopFollowers?.[user.id] || []).length,
      updatedAt: now,
    };

    user.shopProfile = nextProfile;
    if (nextProfile.shopPhone) user.phone = nextProfile.shopPhone;
    if (nextProfile.shopWhatsapp) user.whatsapp = nextProfile.shopWhatsapp;
    if (nextProfile.shopAddress) user.location = nextProfile.shopAddress;

    const validCatIds = new Set((nextStoreCategories || []).map((c) => c.id));
    const updatedListings: Listing[] = [];
    for (const lst of this.db.listings) {
      if (lst.sellerId === user.id) {
        lst.sellerShopName = nextProfile.shopName;
        lst.sellerShopTagline = nextProfile.shopTagline;
        lst.sellerEmail = nextProfile.shopEmail;
        if (nextProfile.shopPhone) lst.sellerPhone = nextProfile.shopPhone;
        if (nextProfile.shopWhatsapp) lst.sellerWhatsapp = nextProfile.shopWhatsapp;
        if (nextProfile.shopAddress) lst.location = nextProfile.shopAddress;
        if (lst.storeCategoryId && nextStoreCategories && !validCatIds.has(lst.storeCategoryId)) {
          lst.storeCategoryId = undefined;
        }
        this.indexListing(lst);
        updatedListings.push(lst);
      }
    }

    this.scheduleSave();
    return { ok: true, user: this.toPublicUser(user), shopProfile: nextProfile, updatedListings };
  }

  public updateShopPromotions(
    userId: string,
    rawPromos: Partial<StorePromotion>[]
  ): { ok: true; user: UserPublic; promotions: StorePromotion[] } | { ok: false; error: string } {
    const user = this.findUserById(userId);
    if (!user) return { ok: false, error: 'Shop owner account not found.' };

    const now = Date.now();
    const seenCodes = new Set<string>();
    const sellerListingIds = new Set(
      this.db.listings.filter((l) => l.sellerId === user.id).map((l) => l.id)
    );
    const storeCatIds = new Set((user.shopProfile?.storeCategories || []).map((c) => c.id));
    const cleaned: StorePromotion[] = [];

    for (const raw of rawPromos.slice(0, 12)) {
      const type: StorePromotion['type'] =
        raw.type === 'coupon' || raw.type === 'multibuy' || raw.type === 'order_threshold'
          ? raw.type
          : 'markdown';
      const title = String(raw.title || '').trim().slice(0, 90);
      if (title.length < 2) {
        return { ok: false, error: 'Every promotion needs a short title (at least 2 characters).' };
      }

      const discountType: 'percent' | 'fixed' = raw.discountType === 'fixed' ? 'fixed' : 'percent';
      const rawVal = Number(raw.discountValue || 0);
      if (!Number.isFinite(rawVal) || rawVal <= 0) {
        return { ok: false, error: `Enter a positive discount value for "${title}".` };
      }
      const discountValue =
        discountType === 'percent'
          ? Math.max(1, Math.min(85, Math.round(rawVal)))
          : Math.max(10, Math.min(500_000, Math.round(rawVal)));

      let code: string | undefined;
      if (type === 'coupon') {
        code = String(raw.code || '')
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_-]/g, '')
          .slice(0, 24);
        if (code.length < 3) {
          return { ok: false, error: `Coupon "${title}" needs a code (3+ letters/numbers).` };
        }
        if (seenCodes.has(code)) {
          return { ok: false, error: `Duplicate coupon code "${code}". Codes must be unique.` };
        }
        seenCodes.add(code);
      }

      const targetScope: StorePromotion['targetScope'] =
        raw.targetScope === 'category' ||
        raw.targetScope === 'store_category' ||
        raw.targetScope === 'selected'
          ? raw.targetScope
          : 'all';

      const targetStoreCategoryId =
        targetScope === 'store_category' && raw.targetStoreCategoryId && storeCatIds.has(raw.targetStoreCategoryId)
          ? raw.targetStoreCategoryId
          : undefined;
      const targetListingIds =
        targetScope === 'selected' && Array.isArray(raw.targetListingIds)
          ? raw.targetListingIds.filter((id) => sellerListingIds.has(id)).slice(0, 30)
          : undefined;

      const existingMatch = user.shopProfile?.promotions?.find((p) => p.id === raw.id);
      cleaned.push({
        id:
          typeof raw.id === 'string' && raw.id.trim().length > 0
            ? raw.id.trim().slice(0, 40)
            : `prm-${crypto.randomUUID().slice(0, 8)}`,
        type,
        title,
        code,
        discountType,
        discountValue,
        minSpend:
          typeof raw.minSpend === 'number' && Number.isFinite(raw.minSpend) && raw.minSpend > 0
            ? Math.round(raw.minSpend)
            : undefined,
        minQty:
          type === 'multibuy'
            ? Math.max(2, Math.min(50, Math.floor(Number(raw.minQty) || 2)))
            : undefined,
        maxDiscount:
          typeof raw.maxDiscount === 'number' && Number.isFinite(raw.maxDiscount) && raw.maxDiscount > 0
            ? Math.round(raw.maxDiscount)
            : undefined,
        targetScope,
        targetCategory:
          targetScope === 'category' && raw.targetCategory ? raw.targetCategory : undefined,
        targetStoreCategoryId,
        targetListingIds,
        startsAt: typeof raw.startsAt === 'number' && raw.startsAt > 0 ? raw.startsAt : undefined,
        endsAt: typeof raw.endsAt === 'number' && raw.endsAt > 0 ? raw.endsAt : undefined,
        active: raw.active !== false,
        usageCount: existingMatch?.usageCount ?? Number(raw.usageCount || 0),
        createdAt: existingMatch?.createdAt ?? (typeof raw.createdAt === 'number' ? raw.createdAt : now),
      });
    }

    if (!user.shopProfile) {
      user.shopProfile = {
        shopName: `${user.displayName}'s Shop`,
        updatedAt: now,
      };
    }
    user.shopProfile.promotions = cleaned;
    user.shopProfile.updatedAt = now;
    this.scheduleSave();
    return { ok: true, user: this.toPublicUser(user), promotions: cleaned };
  }

  public isFollowingShop(sellerId: string, followerId?: string): boolean {
    if (!followerId) return false;
    const seller = this.findShopUser(sellerId);
    const canonicalId = seller?.id || sellerId;
    const list = this.db.shopFollowers?.[canonicalId] || [];
    return list.includes(followerId);
  }

  public getShopFollowers(sellerId: string): string[] {
    const seller = this.findShopUser(sellerId);
    const canonicalId = seller?.id || sellerId;
    return [...(this.db.shopFollowers?.[canonicalId] || [])];
  }

  public toggleFollowShop(
    sellerId: string,
    followerId: string
  ):
    | { ok: true; sellerId: string; isFollowing: boolean; followerCount: number; seller: UserPublic }
    | { ok: false; error: string } {
    const seller = this.findShopUser(sellerId);
    if (!seller) return { ok: false, error: 'Shop not found.' };
    if (seller.id === followerId) {
      return { ok: false, error: 'You cannot follow your own shop.' };
    }
    if (!this.db.shopFollowers) this.db.shopFollowers = {};
    const list = this.db.shopFollowers[seller.id] || [];
    const idx = list.indexOf(followerId);
    let isFollowing = false;
    if (idx === -1) {
      list.push(followerId);
      isFollowing = true;
    } else {
      list.splice(idx, 1);
      isFollowing = false;
    }
    this.db.shopFollowers[seller.id] = list;
    if (seller.shopProfile) {
      seller.shopProfile.followerCount = list.length;
    }
    this.scheduleSave();
    return {
      ok: true,
      sellerId: seller.id,
      isFollowing,
      followerCount: list.length,
      seller: this.toStorefrontSellerProfile(seller),
    };
  }

  public createStorefrontCampaign(
    userId: string,
    input: { title: string; message: string; promoCode?: string; featuredListingId?: string }
  ):
    | { ok: true; user: UserPublic; campaign: StorefrontCampaign; followerIds: string[] }
    | { ok: false; error: string } {
    const user = this.findUserById(userId);
    if (!user) return { ok: false, error: 'Shop owner account not found.' };
    const title = (input.title || '').trim().slice(0, 100);
    const message = (input.message || '').trim().slice(0, 500);
    if (title.length < 3 || message.length < 8) {
      return { ok: false, error: 'Campaign headline (3+ chars) and message (8+ chars) are required.' };
    }

    const followerIds = this.getShopFollowers(user.id);
    const campaign: StorefrontCampaign = {
      id: `cmp-${crypto.randomUUID().slice(0, 8)}`,
      title,
      message,
      promoCode: input.promoCode?.trim().toUpperCase().slice(0, 24) || undefined,
      featuredListingId: input.featuredListingId?.trim().slice(0, 64) || undefined,
      sentToFollowersCount: followerIds.length,
      createdAt: Date.now(),
    };

    if (!user.shopProfile) {
      user.shopProfile = {
        shopName: `${user.displayName}'s Shop`,
        updatedAt: campaign.createdAt,
      };
    }
    const existing = user.shopProfile.campaigns || [];
    user.shopProfile.campaigns = [campaign, ...existing].slice(0, 15);
    user.shopProfile.updatedAt = campaign.createdAt;
    this.scheduleSave();
    return {
      ok: true,
      user: this.toPublicUser(user),
      campaign,
      followerIds,
    };
  }

  public updateSellerBankAccount(
    userId: string,
    input: {
      bankName: string;
      bankCountry?: string;
      currency?: 'KES' | 'USD';
      accountHolderName: string;
      accountNumber: string;
      branchOrSwiftCode?: string;
      accountType?: 'checking' | 'savings' | 'business';
    }
  ): { ok: true; user: UserPublic } | { ok: false; error: string } {
    const user = this.findUserById(userId);
    if (!user) return { ok: false, error: 'Account not found.' };

    const bankName = (input.bankName || '').trim().slice(0, 100);
    const holder = (input.accountHolderName || '').trim().slice(0, 100);
    const cleanNum = (input.accountNumber || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 34);
    const branchOrSwift = (input.branchOrSwiftCode || '').trim().toUpperCase().slice(0, 32);
    const bankCountry = (input.bankCountry || 'Kenya').trim().slice(0, 60);
    const currency: 'KES' | 'USD' = input.currency === 'USD' ? 'USD' : 'KES';
    const accountType: 'checking' | 'savings' | 'business' =
      input.accountType === 'savings' || input.accountType === 'business'
        ? input.accountType
        : 'checking';

    if (bankName.length < 2) return { ok: false, error: 'Select or enter your bank name.' };
    if (holder.length < 2) return { ok: false, error: 'Enter the full legal name on the bank account.' };
    if (cleanNum.length < 6) {
      return { ok: false, error: 'Enter a valid bank account or IBAN number (at least 6 characters).' };
    }

    user.bankAccount = {
      bankName,
      bankCountry,
      currency,
      accountHolderName: holder,
      accountNumber: cleanNum,
      accountLast4: cleanNum.slice(-4),
      branchOrSwiftCode: branchOrSwift || undefined,
      accountType,
      updatedAt: Date.now(),
    };
    this.scheduleSave();
    return { ok: true, user: this.toPublicUser(user) };
  }

  public getBankWithdrawalsForSeller(sellerId: string): BankWithdrawal[] {
    return (this.db.bankWithdrawals || []).filter((w) => w.sellerId === sellerId);
  }

  public withdrawToBankAccount(
    userId: string,
    requestedAmount?: number
  ):
    | { ok: true; user: UserPublic; withdrawal: BankWithdrawal }
    | { ok: false; error: string } {
    const user = this.findUserById(userId);
    if (!user) return { ok: false, error: 'Account not found.' };
    if (!user.bankAccount || !user.bankAccount.accountNumber) {
      return { ok: false, error: 'Attach your real bank account in Manage Shop before withdrawing.' };
    }

    const available = roundCents(user.availablePayoutBalance || 0);
    if (available <= 0) {
      return { ok: false, error: 'No cleared funds available to withdraw yet.' };
    }

    const rawAmount =
      requestedAmount !== undefined && requestedAmount !== null ? Number(requestedAmount) : available;
    if (!Number.isFinite(rawAmount) || rawAmount < 10) {
      return { ok: false, error: 'Minimum bank withdrawal amount is KSh 10.' };
    }
    const withdrawAmount = roundCents(rawAmount);
    if (withdrawAmount > available) {
      return {
        ok: false,
        error: `Requested KSh ${withdrawAmount.toLocaleString()} exceeds available bank balance of KSh ${available.toLocaleString()}.`,
      };
    }

    const totalReleasedOrders = this.db.orders.filter(
      (o) =>
        o.escrowStatus === 'RELEASED_TO_SELLER' &&
        o.items.some((item) => item.sellerId === userId)
    );
    const feesSettled = roundCents(
      totalReleasedOrders.reduce((sum, o) => sum + (o.tollFeeAmount || 0), 0)
    );

    const now = Date.now();
    user.availablePayoutBalance = roundCents(available - withdrawAmount);
    user.totalWithdrawnToBank = roundCents((user.totalWithdrawnToBank || 0) + withdrawAmount);

    const withdrawal: BankWithdrawal = {
      id: `WD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      sellerId: user.id,
      bankName: user.bankAccount.bankName,
      accountLast4: user.bankAccount.accountLast4,
      accountHolderName: user.bankAccount.accountHolderName,
      branchOrSwiftCode: user.bankAccount.branchOrSwiftCode,
      amount: withdrawAmount,
      currency: user.bankAccount.currency || 'KES',
      marketplaceFeesSettled: feesSettled,
      referenceCode: `BNK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      status: 'settled',
      createdAt: now,
      settledAt: now,
    };

    if (!Array.isArray(this.db.bankWithdrawals)) {
      this.db.bankWithdrawals = [];
    }
    this.db.bankWithdrawals.unshift(withdrawal);
    this.scheduleSave();
    return { ok: true, user: this.toPublicUser(user), withdrawal };
  }

  public saveUploadedMediaBlob(filename: string, mime: string, buffer: Buffer): void {
    if (!buffer || buffer.length === 0 || buffer.length > 1_800_000) return;
    if (!this.db.mediaBlobs) this.db.mediaBlobs = {};
    this.db.mediaBlobs[filename] = {
      mime,
      base64: buffer.toString('base64'),
      size: buffer.length,
      createdAt: Date.now(),
    };
    const keys = Object.keys(this.db.mediaBlobs);
    if (keys.length > 48) {
      keys.sort((a, b) => (this.db.mediaBlobs[a]?.createdAt || 0) - (this.db.mediaBlobs[b]?.createdAt || 0));
      for (const oldKey of keys.slice(0, keys.length - 48)) {
        delete this.db.mediaBlobs[oldKey];
      }
    }
    this.scheduleSave();
  }

  public getUploadedMediaBlob(filename: string): { mime: string; buffer: Buffer } | null {
    const rec = this.db.mediaBlobs?.[filename];
    if (!rec?.base64) return null;
    try {
      return {
        mime: rec.mime || 'image/jpeg',
        buffer: Buffer.from(rec.base64, 'base64'),
      };
    } catch {
      return null;
    }
  }

  public setUserEmailNotifications(userId: string, enabled: boolean): UserPublic | null {
    const user = this.findUserById(userId);
    if (!user) return null;
    user.emailNotificationsEnabled = enabled;
    if (!enabled && user.notificationChannel === 'both') {
      user.notificationChannel = user.phoneNotificationsEnabled === false ? 'email' : 'phone';
    } else if (enabled && user.notificationChannel === 'phone') {
      user.notificationChannel = 'both';
    }
    this.scheduleSave();
    return this.toPublicUser(user);
  }

  public setUserNotificationPreferences(
    userId: string,
    prefs: {
      notificationChannel?: NotificationChannel;
      emailNotificationsEnabled?: boolean;
      phoneNotificationsEnabled?: boolean;
    }
  ): UserPublic | null {
    const user = this.findUserById(userId);
    if (!user) return null;
    if (
      prefs.notificationChannel &&
      ['both', 'email', 'phone'].includes(prefs.notificationChannel)
    ) {
      user.notificationChannel = prefs.notificationChannel;
      user.emailNotificationsEnabled = prefs.notificationChannel !== 'phone';
      user.phoneNotificationsEnabled = prefs.notificationChannel !== 'email';
    } else {
      if (typeof prefs.emailNotificationsEnabled === 'boolean') {
        user.emailNotificationsEnabled = prefs.emailNotificationsEnabled;
      }
      if (typeof prefs.phoneNotificationsEnabled === 'boolean') {
        user.phoneNotificationsEnabled = prefs.phoneNotificationsEnabled;
      }
      const em = user.emailNotificationsEnabled !== false;
      const ph = user.phoneNotificationsEnabled !== false;
      user.notificationChannel = em && ph ? 'both' : ph ? 'phone' : 'email';
    }
    this.scheduleSave();
    return this.toPublicUser(user);
  }

  public recordEmailLog(entry: EmailNotificationLogEntry): EmailNotificationLogEntry {
    this.db.emailLogs.unshift(entry);
    if (this.db.emailLogs.length > 500) {
      this.db.emailLogs.length = 500;
    }
    this.scheduleSave();
    return entry;
  }

  public getEmailLogsForUser(userId: string): EmailNotificationLogEntry[] {
    return this.db.emailLogs.filter((l) => l.userId === userId).slice(0, 25);
  }

  public getListings(): Listing[] {
    return this.db.listings;
  }

  public getListing(id: string): Listing | undefined {
    return this.listingMap.get(id) ?? this.db.listings.find((l) => l.id === id);
  }

  public getCategoryCounts(includeEnded = false): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const lst of this.db.listings) {
      if (!includeEnded && lst.status !== 'active') continue;
      counts[lst.category] = (counts[lst.category] || 0) + 1;
    }
    return counts;
  }

  public queryListings(options: {
    q?: string;
    category?: string;
    storeCategoryId?: string;
    conditions?: ItemCondition[];
    format?: 'all' | 'auction' | 'buy_it_now';
    minPrice?: number | null;
    maxPrice?: number | null;
    pickupOnly?: boolean;
    freeShippingOnly?: boolean;
    acceptsOffersOnly?: boolean;
    hasVideo?: boolean;
    promotedOnly?: boolean;
    includeEnded?: boolean;
    sellerId?: string;
    sort?:
      | 'best_match'
      | 'newly_listed'
      | 'ending_soonest'
      | 'price_asc'
      | 'price_desc'
      | 'most_bids';
    page?: number;
    limit?: number;
  }): PaginatedListingsResponse {
    const tokens = (options.q || '')
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const category = options.category && options.category !== 'all' ? options.category : null;
    const conditionSet =
      options.conditions && options.conditions.length > 0 ? new Set(options.conditions) : null;
    const format = options.format || 'all';
    const min =
      typeof options.minPrice === 'number' && Number.isFinite(options.minPrice)
        ? options.minPrice
        : null;
    const max =
      typeof options.maxPrice === 'number' && Number.isFinite(options.maxPrice)
        ? options.maxPrice
        : null;

    const categoryCounts: Record<string, number> = {};
    const nonQueryCandidates: Listing[] = [];
    const shopMap = this.buildPublicShopMap();
    const now = Date.now();
    const effectiveSort = options.sort || 'best_match';

    for (const item of this.db.listings) {
      if (item.status === 'suspended') continue;
      if (item.status === 'active') {
        categoryCounts[item.category] = (categoryCounts[item.category] || 0) + 1;
      }

      if (!options.includeEnded && item.status !== 'active') continue;
      if (options.sellerId && item.sellerId !== options.sellerId) continue;
      if (options.storeCategoryId && item.storeCategoryId !== options.storeCategoryId) continue;
      if (options.promotedOnly && !item.isPromoted) continue;
      if (category && item.category !== category) continue;

      if (format === 'auction' && item.format === 'buy_it_now') continue;
      if (format === 'buy_it_now' && item.format === 'auction') continue;

      if (conditionSet && !conditionSet.has(item.condition)) continue;
      if (options.freeShippingOnly && item.shippingCost > 0) continue;
      if (options.acceptsOffersOnly && !item.acceptsOffers) continue;
      if (options.hasVideo && !item.videoUrl) continue;

      if (options.pickupOnly) {
        const methods =
          item.deliveryMethods && item.deliveryMethods.length > 0
            ? item.deliveryMethods
            : item.allowsLocalPickup
            ? ['pickup', 'courier']
            : ['courier'];
        if (!methods.includes('pickup')) continue;
      }

      const displayPrice =
        item.format === 'buy_it_now' ? item.buyItNowPrice ?? item.currentBid : item.currentBid;
      if (min !== null && displayPrice < min) continue;
      if (max !== null && displayPrice > max) continue;

      nonQueryCandidates.push(item);
    }

    let matched: Listing[] = [];
    let relaxedMatch = false;
    if (tokens.length > 0) {
      const cleanRawQuery = options.q || '';
      const strictHits: Listing[] = [];
      for (const item of nonQueryCandidates) {
        const shop =
          shopMap[item.sellerId] ||
          (item.sellerFirebaseUid ? shopMap[item.sellerFirebaseUid] : undefined);
        const matchRes = matchesCassiniQuery(item, shop, cleanRawQuery, false);
        if (matchRes.matched) {
          strictHits.push(item);
        }
      }
      if (strictHits.length > 0) {
        matched = strictHits;
      } else {
        // eBay Cassini partial-keyword / fuzzy fallback when strict match returns 0 results
        for (const item of nonQueryCandidates) {
          const shop =
            shopMap[item.sellerId] ||
            (item.sellerFirebaseUid ? shopMap[item.sellerFirebaseUid] : undefined);
          const partialRes = matchesCassiniQuery(item, shop, cleanRawQuery, true);
          if (partialRes.matched) {
            matched.push(item);
          }
        }
        relaxedMatch = matched.length > 0;
      }
    } else {
      matched = nonQueryCandidates;
    }

    const getEffectivePrice = (item: Listing) =>
      (item.format === 'buy_it_now' ? item.buyItNowPrice ?? item.currentBid : item.currentBid) +
      item.shippingCost;

    const scoreMap = new Map<string, number>();
    if (effectiveSort === 'best_match') {
      for (const item of matched) {
        const shop = shopMap[item.sellerId] || (item.sellerFirebaseUid ? shopMap[item.sellerFirebaseUid] : undefined);
        const breakdown = scoreCassiniListing(item, shop, options.q || '', now);
        scoreMap.set(item.id, breakdown.totalScore);
      }
    }

    matched.sort((a, b) => {
      switch (effectiveSort) {
        case 'best_match':
          return (
            (scoreMap.get(b.id) || 0) - (scoreMap.get(a.id) || 0) ||
            b.createdAt - a.createdAt
          );
        case 'ending_soonest':
          return a.endsAt - b.endsAt;
        case 'price_asc':
          return getEffectivePrice(a) - getEffectivePrice(b);
        case 'price_desc':
          return getEffectivePrice(b) - getEffectivePrice(a);
        case 'most_bids':
          return b.bidCount - a.bidCount;
        default:
          return b.createdAt - a.createdAt;
      }
    });

    const limit = Math.max(1, Math.min(60, Math.floor(options.limit || 24)));
    const total = matched.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.max(1, Math.min(totalPages, Math.floor(options.page || 1)));
    const start = (page - 1) * limit;
    const listings = matched.slice(start, start + limit).map((item) => ({
      ...item,
      cassiniScore: scoreMap.get(item.id),
    }));

    const matchedShops =
      tokens.length > 0
        ? findMatchingShops(this.getPublicStorefrontsList(), options.q || '')
        : undefined;

    return {
      listings,
      matchedShops,
      total,
      page,
      limit,
      totalPages,
      hasMore: page < totalPages,
      categoryCounts,
      sort: effectiveSort,
      relaxedMatch,
      serverTime: now,
    };
  }

  public getPriceGuide(
    category: Exclude<CategoryId, 'all'>,
    condition?: ItemCondition
  ): PriceGuide {
    const categoryItems = this.db.listings.filter((l) => l.category === category);
    const condItems = condition
      ? categoryItems.filter((l) => l.condition === condition)
      : categoryItems;
    const source = condItems.length > 0 ? condItems : categoryItems;
    const prices = source
      .map((l) => (l.format === 'buy_it_now' ? l.buyItNowPrice ?? l.currentBid : l.currentBid))
      .filter((p) => Number.isFinite(p) && p > 0)
      .sort((a, b) => a - b);

    if (prices.length === 0) {
      return {
        category,
        fastSale: 0,
        marketAvg: 0,
        topValue: 0,
        sampleCount: 0,
        isLiveMarket: false,
      };
    }

    const fastSale = Math.round(prices[Math.floor((prices.length - 1) * 0.25)]);
    const marketAvg = Math.round(prices[Math.floor((prices.length - 1) * 0.5)]);
    const topValue = Math.round(prices[Math.floor((prices.length - 1) * 0.75)]);
    return {
      category,
      fastSale: Math.max(1, fastSale),
      marketAvg: Math.max(1, marketAvg),
      topValue: Math.max(1, topValue),
      sampleCount: prices.length,
      isLiveMarket: true,
    };
  }

  private maskUsername(name: string): string {
    const clean = name.trim();
    if (clean.length <= 2) return `${clean[0] ?? 'u'}***`;
    return `${clean[0]}***${clean[clean.length - 1]}`;
  }

  private getBidIncrement(price: number): number {
    if (price < 500) return 50;
    if (price < 5000) return 100;
    if (price < 25000) return 500;
    return 1000;
  }

  public placeBid(params: {
    listingId: string;
    bidderId: string;
    maxBidAmount: number;
  }):
    | {
        ok: true;
        listing: Listing;
        newBid: BidEntry;
        outbidUserId?: string;
        previousHighBidAmount?: number;
      }
    | { ok: false; error: string } {
    const listing = this.getListing(params.listingId);
    if (!listing) return { ok: false, error: 'Listing not found.' };
    if (listing.status !== 'active' || listing.endsAt <= Date.now()) {
      return { ok: false, error: 'This auction has already ended.' };
    }
    if (listing.format === 'buy_it_now') {
      return { ok: false, error: 'This listing is Fixed Price only.' };
    }
    if (listing.sellerId === params.bidderId) {
      return { ok: false, error: 'Sellers cannot bid on their own listings.' };
    }

    const bidder = this.findUserById(params.bidderId);
    if (!bidder) return { ok: false, error: 'Bidder account not found.' };

    const increment = listing.bidCount === 0 ? 0 : this.getBidIncrement(listing.currentBid);
    const minRequired =
      listing.bidCount === 0 ? listing.startingBid : listing.currentBid + increment;

    if (!Number.isFinite(params.maxBidAmount) || params.maxBidAmount < minRequired) {
      return {
        ok: false,
        error: `Minimum bid is KSh ${minRequired.toLocaleString()}.`,
      };
    }

    const listingMaxMap = (this.db.maxBids[listing.id] ||= {});
    const maskedName = this.maskUsername(bidder.username);
    const previousHighBidderId = listing.highBidderId;
    const previousHighBidAmount = listing.currentBid;

    if (listing.bidCount === 0 || !listing.highBidderId) {
      listingMaxMap[bidder.id] = params.maxBidAmount;
      listing.currentBid = listing.startingBid;
      listing.bidCount = 1;
      listing.highBidderId = bidder.id;
      listing.highBidderName = maskedName;

      const entry: BidEntry = {
        id: `bid-${crypto.randomUUID().slice(0, 8)}`,
        listingId: listing.id,
        bidderId: bidder.id,
        bidderName: maskedName,
        amount: listing.currentBid,
        isAutoBid: false,
        createdAt: Date.now(),
      };
      listing.bids.unshift(entry);
      this.scheduleSave();
      return { ok: true, listing, newBid: entry };
    }

    if (listing.highBidderId === bidder.id) {
      const prevMax = listingMaxMap[bidder.id] ?? listing.currentBid;
      if (params.maxBidAmount <= prevMax) {
        return {
          ok: false,
          error: `Your current max bid is already KSh ${prevMax.toLocaleString()}.`,
        };
      }
      listingMaxMap[bidder.id] = params.maxBidAmount;
      const entry: BidEntry = {
        id: `bid-${crypto.randomUUID().slice(0, 8)}`,
        listingId: listing.id,
        bidderId: bidder.id,
        bidderName: maskedName,
        amount: listing.currentBid,
        isAutoBid: false,
        createdAt: Date.now(),
      };
      this.scheduleSave();
      return { ok: true, listing, newBid: entry };
    }

    const existingHighMax = listingMaxMap[previousHighBidderId!] ?? listing.currentBid;
    listingMaxMap[bidder.id] = params.maxBidAmount;

    if (params.maxBidAmount > existingHighMax) {
      const nextIncrement = this.getBidIncrement(existingHighMax);
      const newPrice = Math.min(params.maxBidAmount, existingHighMax + nextIncrement);

      listing.currentBid = newPrice;
      listing.bidCount += 1;
      listing.highBidderId = bidder.id;
      listing.highBidderName = maskedName;

      const entry: BidEntry = {
        id: `bid-${crypto.randomUUID().slice(0, 8)}`,
        listingId: listing.id,
        bidderId: bidder.id,
        bidderName: maskedName,
        amount: newPrice,
        isAutoBid: false,
        createdAt: Date.now(),
      };
      listing.bids.unshift(entry);

      if (listing.endsAt - Date.now() < 30_000) {
        listing.endsAt = Date.now() + 30_000;
      }

      this.scheduleSave();
      return {
        ok: true,
        listing,
        newBid: entry,
        outbidUserId: previousHighBidderId,
        previousHighBidAmount,
      };
    } else {
      const nextInc = this.getBidIncrement(params.maxBidAmount);
      const autoPrice = Math.min(
        existingHighMax,
        params.maxBidAmount + (params.maxBidAmount === existingHighMax ? 0 : nextInc)
      );

      const challengerBid: BidEntry = {
        id: `bid-${crypto.randomUUID().slice(0, 8)}`,
        listingId: listing.id,
        bidderId: bidder.id,
        bidderName: maskedName,
        amount: params.maxBidAmount,
        isAutoBid: false,
        createdAt: Date.now(),
      };
      listing.bids.unshift(challengerBid);

      const prevHighUser = this.findUserById(previousHighBidderId!);
      const highName = prevHighUser
        ? this.maskUsername(prevHighUser.username)
        : listing.highBidderName || 'b***r';

      const autoBid: BidEntry = {
        id: `bid-${crypto.randomUUID().slice(0, 8)}`,
        listingId: listing.id,
        bidderId: previousHighBidderId!,
        bidderName: highName,
        amount: autoPrice,
        isAutoBid: true,
        createdAt: Date.now() + 1,
      };
      listing.bids.unshift(autoBid);
      listing.currentBid = autoPrice;
      listing.bidCount += 2;

      this.scheduleSave();
      return {
        ok: true,
        listing,
        newBid: autoBid,
        outbidUserId: bidder.id,
        previousHighBidAmount: params.maxBidAmount,
      };
    }
  }

  public toggleWatch(listingId: string, userId: string): Listing | null {
    const listing = this.getListing(listingId);
    if (!listing) return null;
    const idx = listing.watcherIds.indexOf(userId);
    if (idx === -1) {
      listing.watcherIds.push(userId);
    } else {
      listing.watcherIds.splice(idx, 1);
    }
    this.scheduleSave();
    return listing;
  }

  public createListing(params: {
    sellerId: string;
    title: string;
    subtitle: string;
    description: string;
    category: Listing['category'];
    condition: Listing['condition'];
    format: Listing['format'];
    acceptsOffers: boolean;
    allowsLocalPickup: boolean;
    deliveryMethods?: DeliveryMethod[];
    pickupCity?: string;
    startingBid: number;
    buyItNowPrice?: number;
    stock: number;
    shippingCost: number;
    shippingService: string;
    returnsPolicy: string;
    durationHours: number;
    images: string[];
    videoUrl?: string;
    identifiers?: ProductIdentifiers;
    choices?: ListingChoiceGroup[];
    specifics: Record<string, string>;
    storeCategoryId?: string;
    isPromoted?: boolean;
    promotedAdRate?: number;
  }): Listing | null {
    const seller = this.findUserById(params.sellerId);
    if (!seller) return null;

    const now = Date.now();
    const initialPrice =
      params.format === 'buy_it_now'
        ? params.buyItNowPrice ?? params.startingBid
        : params.startingBid;

    const deliveryMethods: DeliveryMethod[] =
      params.deliveryMethods && params.deliveryMethods.length > 0
        ? params.deliveryMethods
        : params.allowsLocalPickup
        ? ['pickup', 'courier']
        : ['courier'];

    const catMeta = CATEGORY_META_SERVER[params.category] || { prefix: 'ITM' };
    const autoItemCode = `EM-${catMeta.prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const sellerCatIds = new Set((seller.shopProfile?.storeCategories || []).map((c) => c.id));
    const safeStoreCatId =
      params.storeCategoryId && sellerCatIds.has(params.storeCategoryId)
        ? params.storeCategoryId
        : undefined;

    const listing: Listing = {
      id: `lst-${crypto.randomUUID().slice(0, 8)}`,
      itemCode: autoItemCode,
      title: params.title.trim().slice(0, 160),
      subtitle: params.subtitle.trim().slice(0, 200),
      description: params.description.trim().slice(0, 4000),
      category: params.category,
      condition: params.condition,
      format: params.format,
      acceptsOffers: params.acceptsOffers,
      allowsLocalPickup: deliveryMethods.includes('pickup'),
      deliveryMethods,
      pickupCity: (params.pickupCity || seller.location).trim().slice(0, 120),
      startingBid: initialPrice,
      currentBid: initialPrice,
      buyItNowPrice:
        params.format === 'auction'
          ? undefined
          : params.buyItNowPrice ?? (params.format === 'both' ? undefined : initialPrice),
      bidCount: 0,
      stock: Math.max(1, Math.min(10000, Math.floor(params.stock))),
      soldCount: 0,
      shippingCost: Math.max(0, params.shippingCost),
      shippingService: params.shippingService.trim() || 'Courier or Meetup',
      returnsPolicy:
        params.returnsPolicy.trim() ||
        seller.shopProfile?.returnPolicy ||
        'Held safely until delivery',
      location: seller.shopProfile?.shopAddress || seller.location,
      sellerId: seller.id,
      sellerFirebaseUid: seller.firebaseUid,
      sellerName: seller.displayName,
      sellerShopName: seller.shopProfile?.shopName,
      sellerShopTagline: seller.shopProfile?.shopTagline,
      sellerPhone: seller.shopProfile?.shopPhone || seller.phone,
      sellerWhatsapp: seller.shopProfile?.shopWhatsapp || seller.whatsapp,
      sellerEmail: seller.shopProfile?.shopEmail || seller.email,
      sellerFeedbackPercent: seller.positivePercent,
      sellerFeedbackCount: seller.feedbackScore,
      images: params.images.slice(0, 6),
      videoUrl: params.videoUrl || undefined,
      identifiers: params.identifiers ?? { mpn: autoItemCode },
      choices: params.choices?.slice(0, 8),
      specifics: params.specifics,
      storeCategoryId: safeStoreCatId,
      isPromoted: Boolean(params.isPromoted),
      promotedAdRate:
        typeof params.promotedAdRate === 'number' && Number.isFinite(params.promotedAdRate)
          ? Math.max(0, Math.min(15, Math.round(params.promotedAdRate)))
          : params.isPromoted
          ? 5
          : 0,
      watcherIds: [],
      endsAt: now + Math.max(1, params.durationHours) * 3600 * 1000,
      createdAt: now,
      status: 'active',
      bids: [],
    };

    this.db.listings.unshift(listing);
    this.indexListing(listing);
    this.scheduleSave();
    return listing;
  }

  public deleteListing(params: {
    listingId: string;
    sellerId: string;
  }): { ok: true; listingId: string } | { ok: false; error: string } {
    const idx = this.db.listings.findIndex((l) => l.id === params.listingId);
    if (idx === -1) return { ok: false, error: 'Listing not found.' };
    const listing = this.db.listings[idx];
    if (listing.sellerId !== params.sellerId) {
      return { ok: false, error: 'Unauthorized.' };
    }
    const hasActiveBids = listing.format !== 'buy_it_now' && listing.bidCount > 0 && listing.status === 'active';
    if (hasActiveBids) {
      return { ok: false, error: 'Cannot delete an active auction with bids. End the listing instead.' };
    }
    const hasOrder = this.db.orders.some(
      (o) => o.escrowStatus === 'HELD_IN_ESCROW' && o.items.some((i) => i.listingId === listing.id)
    );
    if (hasOrder) {
      return { ok: false, error: 'Cannot delete a listing with an order held in escrow.' };
    }

    this.db.listings.splice(idx, 1);
    this.listingMap.delete(listing.id);
    this.searchIndex.delete(listing.id);
    this.scheduleSave();
    return { ok: true, listingId: listing.id };
  }

  public updateListingInventory(params: {
    listingId: string;
    sellerId: string;
    stock?: number;
    buyItNowPrice?: number;
    status?: Listing['status'];
    relist?: boolean;
    durationHours?: number;
  }): { ok: true; listing: Listing } | { ok: false; error: string } {
    const listing = this.getListing(params.listingId);
    if (!listing) return { ok: false, error: 'Listing not found.' };
    if (listing.sellerId !== params.sellerId) return { ok: false, error: 'Unauthorized.' };

    if (params.relist) {
      listing.status = 'active';
      listing.stock = Math.max(
        1,
        typeof params.stock === 'number' && Number.isFinite(params.stock)
          ? Math.floor(params.stock)
          : listing.stock || 1
      );
      const hrs = Math.max(1, Math.min(720, params.durationHours || 72));
      listing.endsAt = Date.now() + hrs * 3600 * 1000;
    } else if (typeof params.stock === 'number' && Number.isFinite(params.stock)) {
      listing.stock = Math.max(0, Math.floor(params.stock));
      if (listing.stock === 0 && listing.format === 'buy_it_now') {
        listing.status = 'sold';
      } else if (listing.stock > 0 && listing.status === 'sold') {
        listing.status = 'active';
      }
    }
    if (typeof params.buyItNowPrice === 'number' && params.buyItNowPrice > 0) {
      listing.buyItNowPrice = roundCents(params.buyItNowPrice);
      if (listing.format === 'buy_it_now') {
        listing.currentBid = listing.buyItNowPrice;
      }
    }
    if (!params.relist && params.status) {
      listing.status = params.status;
    }

    this.indexListing(listing);
    this.scheduleSave();
    return { ok: true, listing };
  }

  public updateListingFull(params: {
    listingId: string;
    sellerId: string;
    title?: string;
    subtitle?: string;
    description?: string;
    category?: Listing['category'];
    condition?: Listing['condition'];
    acceptsOffers?: boolean;
    deliveryMethods?: DeliveryMethod[];
    pickupCity?: string;
    buyItNowPrice?: number;
    startingBid?: number;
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
    status?: Listing['status'];
    relist?: boolean;
    durationHours?: number;
  }): { ok: true; listing: Listing } | { ok: false; error: string } {
    const listing = this.getListing(params.listingId);
    if (!listing) return { ok: false, error: 'Listing not found.' };
    if (listing.sellerId !== params.sellerId) return { ok: false, error: 'Unauthorized.' };
    const seller = this.findUserById(params.sellerId);

    if (typeof params.title === 'string' && params.title.trim().length >= 4) {
      listing.title = params.title.trim().slice(0, 160);
    }
    if (typeof params.subtitle === 'string') {
      listing.subtitle = params.subtitle.trim().slice(0, 200);
    }
    if (typeof params.description === 'string' && params.description.trim().length >= 10) {
      listing.description = params.description.trim().slice(0, 4000);
    }
    if (params.category) listing.category = params.category;
    if (params.condition) listing.condition = params.condition;
    if (typeof params.acceptsOffers === 'boolean') listing.acceptsOffers = params.acceptsOffers;

    if (Array.isArray(params.deliveryMethods) && params.deliveryMethods.length > 0) {
      listing.deliveryMethods = params.deliveryMethods;
      listing.allowsLocalPickup = params.deliveryMethods.includes('pickup');
      listing.shippingService = params.deliveryMethods
        .map((m) =>
          m === 'pickup_station'
            ? 'Pick-up Station'
            : m === 'door_delivery'
            ? 'Door Delivery'
            : m === 'pickup'
            ? 'Seller Meetup'
            : 'Courier'
        )
        .join(', ');
    }
    if (typeof params.pickupCity === 'string' && params.pickupCity.trim()) {
      listing.pickupCity = params.pickupCity.trim().slice(0, 120);
    }
    if (typeof params.shippingCost === 'number' && Number.isFinite(params.shippingCost) && params.shippingCost >= 0) {
      listing.shippingCost = roundCents(params.shippingCost);
    }
    if (typeof params.returnsPolicy === 'string' && params.returnsPolicy.trim()) {
      listing.returnsPolicy = params.returnsPolicy.trim().slice(0, 180);
    }
    if (Array.isArray(params.images) && params.images.length > 0) {
      listing.images = params.images.slice(0, 6);
    }
    if (params.videoUrl === null) {
      listing.videoUrl = undefined;
    } else if (typeof params.videoUrl === 'string' && params.videoUrl.trim()) {
      listing.videoUrl = params.videoUrl.trim();
    }
    if (Array.isArray(params.choices)) {
      listing.choices = params.choices.length > 0 ? params.choices.slice(0, 8) : undefined;
    }
    if (params.specifics && typeof params.specifics === 'object') {
      listing.specifics = params.specifics;
    }
    if (params.storeCategoryId === null || params.storeCategoryId === '') {
      listing.storeCategoryId = undefined;
    } else if (typeof params.storeCategoryId === 'string') {
      const validIds = new Set((seller?.shopProfile?.storeCategories || []).map((c) => c.id));
      if (validIds.has(params.storeCategoryId)) {
        listing.storeCategoryId = params.storeCategoryId;
      }
    }
    if (typeof params.isPromoted === 'boolean') {
      listing.isPromoted = params.isPromoted;
      if (params.isPromoted && !listing.promotedAdRate) {
        listing.promotedAdRate = 5;
      }
    }
    if (typeof params.promotedAdRate === 'number' && Number.isFinite(params.promotedAdRate)) {
      listing.promotedAdRate = Math.max(0, Math.min(15, Math.round(params.promotedAdRate)));
    }
    if (
      typeof params.startingBid === 'number' &&
      Number.isFinite(params.startingBid) &&
      params.startingBid > 0 &&
      listing.bidCount === 0
    ) {
      listing.startingBid = roundCents(params.startingBid);
      if (listing.format !== 'buy_it_now') listing.currentBid = listing.startingBid;
    }

    return this.updateListingInventory({
      listingId: listing.id,
      sellerId: params.sellerId,
      stock: params.stock,
      buyItNowPrice: params.buyItNowPrice,
      status: params.status,
      relist: params.relist,
      durationHours: params.durationHours,
    });
  }

  public bulkUpdateListings(params: {
    sellerId: string;
    listingIds: string[];
    action: 'activate' | 'pause' | 'restock_plus' | 'discount_percent';
    value?: number;
  }): { ok: true; updated: Listing[] } | { ok: false; error: string } {
    if (!Array.isArray(params.listingIds) || params.listingIds.length === 0) {
      return { ok: false, error: 'Select at least one listing first.' };
    }
    const updated: Listing[] = [];
    for (const id of params.listingIds.slice(0, 50)) {
      const listing = this.getListing(id);
      if (!listing || listing.sellerId !== params.sellerId) continue;
      if (params.action === 'activate') {
        listing.status = 'active';
        if (listing.stock <= 0) listing.stock = 1;
        if (listing.endsAt <= Date.now()) {
          listing.endsAt = Date.now() + 72 * 3600 * 1000;
        }
      } else if (params.action === 'pause') {
        if (listing.bidCount > 0 && listing.format !== 'buy_it_now' && listing.status === 'active') {
          continue;
        }
        listing.status = 'ended';
      } else if (params.action === 'restock_plus') {
        const delta = Math.max(1, Math.min(500, Math.floor(Number(params.value) || 5)));
        listing.stock = Math.min(9999, Math.max(0, listing.stock) + delta);
        if (listing.status === 'sold' && listing.stock > 0) listing.status = 'active';
      } else if (params.action === 'discount_percent') {
        const pct = Math.max(1, Math.min(80, Number(params.value) || 10));
        if (listing.buyItNowPrice && listing.buyItNowPrice > 20) {
          listing.buyItNowPrice = Math.max(10, Math.round(listing.buyItNowPrice * (1 - pct / 100)));
          if (listing.format === 'buy_it_now') listing.currentBid = listing.buyItNowPrice;
        }
      }
      this.indexListing(listing);
      updated.push(listing);
    }
    this.scheduleSave();
    return { ok: true, updated };
  }

  public createOffer(params: {
    listingId: string;
    buyerId: string;
    amount: number;
    note: string;
  }): { ok: true; offer: OfferEntry } | { ok: false; error: string } {
    const listing = this.getListing(params.listingId);
    if (!listing) return { ok: false, error: 'Listing not found.' };
    if (!listing.acceptsOffers) {
      return { ok: false, error: 'This seller is not accepting offers.' };
    }
    if (listing.status !== 'active' || listing.stock < 1) {
      return { ok: false, error: 'Listing is no longer active.' };
    }
    if (listing.sellerId === params.buyerId) {
      return { ok: false, error: 'You cannot make an offer on your own listing.' };
    }

    const buyer = this.findUserById(params.buyerId);
    if (!buyer) return { ok: false, error: 'Buyer account not found.' };

    const offer: OfferEntry = {
      id: `off-${crypto.randomUUID().slice(0, 8)}`,
      listingId: listing.id,
      listingTitle: listing.title,
      buyerId: buyer.id,
      buyerName: buyer.displayName,
      sellerId: listing.sellerId,
      amount: params.amount,
      note: params.note.trim().slice(0, 500),
      status: 'pending',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.db.offers.unshift(offer);
    this.scheduleSave();
    return { ok: true, offer };
  }

  public respondToOffer(params: {
    offerId: string;
    actorId: string;
    action: 'accept' | 'decline' | 'counter';
    counterAmount?: number;
  }):
    | {
        ok: true;
        offer: OfferEntry;
        request?: OrderRequest;
        order?: Order;
        updatedListing?: Listing;
      }
    | { ok: false; error: string } {
    const offer = this.db.offers.find((o) => o.id === params.offerId);
    if (!offer) return { ok: false, error: 'Offer not found.' };

    if (offer.status === 'accepted' || offer.status === 'declined') {
      return { ok: false, error: `This offer was already ${offer.status}.` };
    }

    const isSeller = offer.sellerId === params.actorId;
    const isBuyerAcceptingCounter =
      offer.buyerId === params.actorId &&
      offer.status === 'countered' &&
      params.action !== 'counter';

    if (!isSeller && !isBuyerAcceptingCounter) {
      return { ok: false, error: 'Not authorized to respond to this offer.' };
    }

    offer.updatedAt = Date.now();
    if (params.action === 'decline') {
      offer.status = 'declined';
      this.scheduleSave();
      return { ok: true, offer };
    }

    if (params.action === 'counter') {
      if (!params.counterAmount || params.counterAmount <= 0) {
        return { ok: false, error: 'Valid counter-offer amount required.' };
      }
      offer.status = 'countered';
      offer.counterAmount = params.counterAmount;
      this.scheduleSave();
      return { ok: true, offer };
    }

    const listing = this.getListing(offer.listingId);
    if (!listing || listing.status !== 'active' || listing.stock < 1) {
      return { ok: false, error: 'This item is no longer in stock.' };
    }

    const finalPrice =
      offer.status === 'countered' && offer.counterAmount ? offer.counterAmount : offer.amount;
    offer.status = 'accepted';

    const buyer = this.findUserById(offer.buyerId);
    const now = Date.now();
    let request = this.db.orderRequests.find(
      (r) =>
        r.listingId === listing.id &&
        r.buyerId === offer.buyerId &&
        (r.status === 'pending' || r.status === 'available')
    );

    if (request) {
      request.unitPrice = finalPrice;
      request.status = 'available';
      request.sellerNote = `Agreed price KSh ${finalPrice.toLocaleString()}. Proceed to checkout to pick Pick-up Station or Door Delivery.`;
      request.updatedAt = now;
    } else {
      request = {
        id: `req-${crypto.randomUUID().slice(0, 8)}`,
        listingId: listing.id,
        listingTitle: listing.title,
        listingImage: listing.images[0] || '',
        unitPrice: finalPrice,
        quantity: 1,
        buyerId: offer.buyerId,
        buyerName: offer.buyerName,
        buyerPhone: buyer?.phone || '',
        sellerId: listing.sellerId,
        sellerName: listing.sellerName,
        status: 'available',
        sellerNote: `Agreed price KSh ${finalPrice.toLocaleString()}. Proceed to checkout to pick Pick-up Station or Door Delivery.`,
        createdAt: now,
        updatedAt: now,
      };
      this.db.orderRequests.unshift(request);
    }

    offer.acceptedOrderRequestId = request.id;

    this.scheduleSave();
    return { ok: true, offer, request };
  }

  public getOffersForUser(userId: string): OfferEntry[] {
    return this.db.offers.filter((o) => o.buyerId === userId || o.sellerId === userId);
  }

  public getOrderRequestsForUser(userId: string): OrderRequest[] {
    return this.db.orderRequests.filter((r) => r.buyerId === userId || r.sellerId === userId);
  }

  public createOrderRequest(params: {
    listingId: string;
    buyerId: string;
    quantity: number;
    selectedChoices?: Record<string, string>;
  }): { ok: true; request: OrderRequest } | { ok: false; error: string } {
    const listing = this.getListing(params.listingId);
    if (!listing) return { ok: false, error: 'Listing not found.' };
    if (listing.sellerId === params.buyerId) {
      return { ok: false, error: 'You cannot order your own listing.' };
    }
    const qty = Math.max(1, Math.floor(params.quantity || 1));
    if (listing.status !== 'active' || listing.stock < qty) {
      return { ok: false, error: `Only ${listing.stock} left for "${listing.title}".` };
    }

    const buyer = this.findUserById(params.buyerId);
    if (!buyer) return { ok: false, error: 'Buyer account not found.' };

    const unitPrice = listing.buyItNowPrice ?? listing.currentBid;
    const existingPending = this.db.orderRequests.find(
      (r) =>
        r.listingId === listing.id &&
        r.buyerId === buyer.id &&
        (r.status === 'pending' || r.status === 'available')
    );

    if (existingPending) {
      existingPending.quantity = qty;
      existingPending.selectedChoices = params.selectedChoices;
      existingPending.unitPrice = unitPrice;
      existingPending.updatedAt = Date.now();
      this.scheduleSave();
      return { ok: true, request: existingPending };
    }

    const request: OrderRequest = {
      id: `req-${crypto.randomUUID().slice(0, 8)}`,
      listingId: listing.id,
      listingTitle: listing.title,
      listingImage: listing.images[0] || '',
      unitPrice,
      quantity: qty,
      selectedChoices: params.selectedChoices,
      buyerId: buyer.id,
      buyerName: buyer.displayName,
      buyerPhone: buyer.phone || '',
      sellerId: listing.sellerId,
      sellerName: listing.sellerName,
      status: 'pending',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    this.db.orderRequests.unshift(request);
    this.scheduleSave();
    return { ok: true, request };
  }

  public respondToOrderRequest(params: {
    requestId: string;
    sellerId: string;
    action: 'available' | 'unavailable';
    sellerNote?: string;
  }): { ok: true; request: OrderRequest } | { ok: false; error: string; request?: OrderRequest } {
    const request = this.db.orderRequests.find((r) => r.id === params.requestId);
    if (!request) return { ok: false, error: 'Order request not found.' };
    if (request.sellerId !== params.sellerId) {
      return { ok: false, error: 'Only the seller can respond to this request.' };
    }
    if (request.status === 'paid' || request.status === 'cancelled') {
      return { ok: false, error: `Request is already ${request.status}.` };
    }

    const listing = this.getListing(request.listingId);
    if (params.action === 'available') {
      if (!listing || listing.status !== 'active' || listing.stock < request.quantity) {
        request.status = 'unavailable';
        request.sellerNote = 'Item is no longer available in requested quantity.';
        request.updatedAt = Date.now();
        this.scheduleSave();
        return {
          ok: false,
          error: 'Item is out of stock or no longer active.',
          request,
        };
      }
      request.status = 'available';
    } else {
      request.status = 'unavailable';
    }

    if (params.sellerNote?.trim()) {
      request.sellerNote = params.sellerNote.trim().slice(0, 300);
    }
    request.updatedAt = Date.now();
    this.scheduleSave();
    return { ok: true, request };
  }

  public cancelOrderRequest(params: {
    requestId: string;
    buyerId: string;
  }): { ok: true; request: OrderRequest } | { ok: false; error: string } {
    const request = this.db.orderRequests.find((r) => r.id === params.requestId);
    if (!request) return { ok: false, error: 'Order request not found.' };
    if (request.buyerId !== params.buyerId) {
      return { ok: false, error: 'Unauthorized.' };
    }
    if (request.status === 'paid') {
      return { ok: false, error: 'This request has already been paid.' };
    }
    request.status = 'cancelled';
    request.updatedAt = Date.now();
    this.scheduleSave();
    return { ok: true, request };
  }

  private normalizeOrderFulfillment(method?: string): DeliveryMethod {
    if (method === 'pickup') return 'pickup';
    if (method === 'pickup_station') return 'pickup_station';
    if (method === 'courier') return 'courier';
    return 'door_delivery';
  }

  private listingSupportsFulfillment(listing: Listing, method: DeliveryMethod): boolean {
    const supported: DeliveryMethod[] =
      listing.deliveryMethods && listing.deliveryMethods.length > 0
        ? listing.deliveryMethods
        : listing.allowsLocalPickup
        ? ['pickup_station', 'door_delivery', 'pickup']
        : ['pickup_station', 'door_delivery'];

    if (method === 'pickup') {
      return supported.includes('pickup') || listing.allowsLocalPickup;
    }
    // Pickup station, Door Delivery, and Courier are unified delivery channels unless seller exclusively enabled meetup-only
    return (
      supported.includes(method) ||
      supported.includes('courier') ||
      supported.includes('delivery') ||
      supported.includes('door_delivery') ||
      supported.includes('pickup_station')
    );
  }

  private resolveVerifiedUnitPrice(params: {
    buyerId: string;
    listing: Listing;
    quantity: number;
    isWonAuctionByBuyer: boolean;
    orderRequestId?: string;
  }): number {
    if (params.isWonAuctionByBuyer) return params.listing.currentBid;
    if (params.orderRequestId) {
      const req = this.db.orderRequests.find(
        (r) =>
          r.id === params.orderRequestId &&
          r.buyerId === params.buyerId &&
          r.listingId === params.listing.id &&
          r.status === 'available' &&
          r.unitPrice > 0 &&
          params.quantity <= r.quantity
      );
      if (req) return req.unitPrice;
    }
    return params.listing.buyItNowPrice ?? params.listing.currentBid;
  }

  public createOrder(params: {
    buyerId: string;
    items: { listingId: string; quantity: number; selectedChoices?: Record<string, string> }[];
    fulfillmentMethod: DeliveryMethod | 'shipping';
    pickupStationId?: string;
    paymentType?: PaymentOptionType;
    paymentStatus?: OrderPaymentStatus;
    mpesaReceipt?: string;
    checkoutRequestId?: string;
    notificationChannel?: NotificationChannel;
    shippingAddress: Order['shippingAddress'];
    paymentMethod: string;
    promoCode?: string;
    orderRequestId?: string;
    pickupSchedule?: {
      scheduledDate: string;
      timeWindow: string;
      meetupLocation: string;
      notes: string;
    };
  }):
    | {
        ok: true;
        order: Order;
        updatedListings: Listing[];
        updatedRequests: OrderRequest[];
        updatedBuyer?: UserPublic;
      }
    | { ok: false; error: string } {
    const buyer = this.findUserById(params.buyerId);
    if (!buyer) return { ok: false, error: 'Buyer account not found.' };
    if (!params.items.length) return { ok: false, error: 'Your cart is empty.' };

    const resolvedItems: (Order['items'][number] & {
      isWonAuction?: boolean;
      hasNegotiatedUnit?: boolean;
      listingRef: Listing;
    })[] = [];
    const updatedListings: Listing[] = [];
    const requestedQtyByListing = new Map<string, number>();

    const normalizedMethod = this.normalizeOrderFulfillment(params.fulfillmentMethod);
    let station: PickupStation | null = null;
    if (normalizedMethod === 'pickup_station') {
      const found = findPickupStationById(params.pickupStationId);
      if (!found) {
        return {
          ok: false,
          error: 'Please select a valid Pick-up Station in one of the 47 Kenyan counties.',
        };
      }
      station = found;
    }

    for (const reqItem of params.items) {
      const listing = this.getListing(reqItem.listingId);
      if (!listing) return { ok: false, error: 'One of the items is no longer available.' };
      if (listing.sellerId === buyer.id) {
        return { ok: false, error: `You cannot buy your own listing (${listing.title}).` };
      }

      if (!this.listingSupportsFulfillment(listing, normalizedMethod)) {
        return {
          ok: false,
          error: `"${listing.title}" does not support this delivery method. Please choose an option offered by the seller.`,
        };
      }

      const isWonAuctionByBuyer =
        listing.status === 'sold' &&
        listing.format !== 'buy_it_now' &&
        listing.bidCount > 0 &&
        listing.highBidderId === buyer.id &&
        !this.db.orders.some(
          (o) =>
            o.escrowStatus !== 'REFUNDED' &&
            o.items.some((i) => i.listingId === listing.id)
        );

      const rawQty = Number(reqItem.quantity);
      if (!Number.isFinite(rawQty) || rawQty < 1 || rawQty > 99) {
        return { ok: false, error: 'Item quantity must be between 1 and 99.' };
      }
      const qty = Math.floor(rawQty);
      if (isWonAuctionByBuyer) {
        if (qty !== 1) {
          return { ok: false, error: `Auction win quantity for "${listing.title}" must be 1.` };
        }
      } else {
        const cumulativeQty = (requestedQtyByListing.get(listing.id) || 0) + qty;
        requestedQtyByListing.set(listing.id, cumulativeQty);
        if (listing.status !== 'active' || listing.stock < cumulativeQty) {
          return {
            ok: false,
            error: `Only ${listing.stock} left for "${listing.title}".`,
          };
        }
      }

      const seller = this.findUserById(listing.sellerId);
      const unitPrice = this.resolveVerifiedUnitPrice({
        buyerId: buyer.id,
        listing,
        quantity: qty,
        isWonAuctionByBuyer,
        orderRequestId: params.orderRequestId,
      });
      const standardPrice = listing.buyItNowPrice ?? listing.currentBid;
      const hasNegotiatedUnit = isWonAuctionByBuyer || unitPrice !== standardPrice;

      resolvedItems.push({
        listingId: listing.id,
        title: listing.title,
        image: listing.images[0] || '',
        quantity: qty,
        unitPrice,
        shippingCost: normalizedMethod === 'pickup' ? 0 : listing.shippingCost,
        selectedChoices: reqItem.selectedChoices,
        sellerId: listing.sellerId,
        sellerFirebaseUid: seller?.firebaseUid || listing.sellerFirebaseUid,
        sellerName: listing.sellerName,
        sellerPhone: seller?.phone || listing.sellerPhone || '',
        sellerWhatsapp: seller?.whatsapp || listing.sellerWhatsapp || '',
        isWonAuction: isWonAuctionByBuyer,
        hasNegotiatedUnit,
        listingRef: listing,
      });
    }

    const paymentType: PaymentOptionType =
      params.paymentType ||
      (params.paymentMethod?.toLowerCase().includes('pay on delivery')
        ? 'pay_on_delivery'
        : params.paymentMethod?.toLowerCase().includes('card')
        ? 'card'
        : 'mpesa');

    if (paymentType === 'pay_on_delivery' && normalizedMethod === 'pickup') {
      return {
        ok: false,
        error:
          'Pay on Delivery needs a Pick-up Station or Door Delivery. Use M-Pesa or Card for Seller Meetup.',
      };
    }

    const promoSummary = calculatePromotionalCartTotals({
      items: resolvedItems.map((ri) => ({
        listing: ri.listingRef,
        quantity: ri.quantity,
        overrideUnitPrice: ri.hasNegotiatedUnit ? ri.unitPrice : undefined,
      })),
      shopsById: this.buildPublicShopMap(),
      couponCode: params.promoCode,
      now: Date.now(),
    });

    const subtotal = promoSummary.netSubtotal;
    let shippingTotal = 0;
    if (station) {
      const firstListing = this.getListing(params.items[0].listingId);
      const zonePricing = calculateZoneDeliveryFee({
        sellerLocation: firstListing?.pickupCity || firstListing?.location || '',
        pickupStationId: station.id,
      });
      shippingTotal = zonePricing.fee;
    } else if (normalizedMethod !== 'pickup') {
      const chargedShippingListingIds = new Set<string>();
      for (const item of resolvedItems) {
        if (!chargedShippingListingIds.has(item.listingId)) {
          chargedShippingListingIds.add(item.listingId);
          shippingTotal += item.shippingCost;
        }
      }
      if (paymentType === 'pay_on_delivery' && shippingTotal <= 0) {
        shippingTotal = 150;
      }
    }

    const taxTotal = 0;
    const total = roundCents(subtotal + shippingTotal + taxTotal);

    const cleanOrderItems: Order['items'] = [];
    for (const { isWonAuction, hasNegotiatedUnit: _ignoredNeg, listingRef: _ignoredRef, ...orderItem } of resolvedItems) {
      const promoUnit = promoSummary.itemEffectivePrices[orderItem.listingId]?.finalPrice;
      cleanOrderItems.push({
        ...orderItem,
        unitPrice: typeof promoUnit === 'number' && promoUnit > 0 ? promoUnit : orderItem.unitPrice,
      });
      const listing = this.getListing(orderItem.listingId)!;
      if (!isWonAuction) {
        listing.stock -= orderItem.quantity;
        listing.soldCount += orderItem.quantity;
        if (listing.stock <= 0) {
          listing.stock = 0;
          listing.status = 'sold';
        }
        const seller = this.findUserById(listing.sellerId);
        if (seller) seller.itemsSold += orderItem.quantity;
      }
      this.indexListing(listing);
      if (!updatedListings.some((u) => u.id === listing.id)) {
        updatedListings.push(listing);
      }
    }

    // Record promotion usage counts
    for (const applied of promoSummary.appliedPromotions) {
      const seller = this.findUserById(applied.sellerId);
      const promo = seller?.shopProfile?.promotions?.find((p) => p.id === applied.promotionId);
      if (promo) promo.usageCount = (promo.usageCount || 0) + 1;
    }

    const tollFeeRate = getTollFeeRate(total);
    const tollFeeAmount = roundCents(total * tollFeeRate);
    const sellerNetPayout = roundCents(total - tollFeeAmount);

    if (paymentType !== 'pay_on_delivery') {
      this.db.treasury.escrowHeldTotal = roundCents(this.db.treasury.escrowHeldTotal + total);
    } else if (shippingTotal > 0) {
      this.db.treasury.escrowHeldTotal = roundCents(this.db.treasury.escrowHeldTotal + shippingTotal);
    }

    const now = Date.now();
    const deliverySecurityCode = String(crypto.randomInt(1000, 10000));
    const pickupCode = `PK-${crypto.randomInt(100000, 1000000)}`;
    const eta = station
      ? station.eta
      : normalizedMethod === 'pickup'
      ? 'By scheduled meetup'
      : 'Delivered in 1–3 business days';

    let generatedOrderId = '';
    do {
      generatedOrderId = `ECOM-${crypto.randomInt(1000, 10000)}`;
    } while (this.db.orders.some((o) => o.id === generatedOrderId));

    const roundedSubtotal = roundCents(subtotal);
    const roundedShipping = roundCents(shippingTotal);
    const isPod = paymentType === 'pay_on_delivery';

    const paymentLocation = isPod
      ? `Pay KSh ${roundedSubtotal.toLocaleString()} via ${station?.paybillOrTill || 'M-Pesa Paybill/Till'} at the station before opening`
      : 'Paid & held safely until pickup';

    const initialHistory: OrderStatusEvent[] = [
      {
        status: 'Order Placed',
        timestamp: now,
        actorRole: 'buyer',
        note: isPod
          ? `Order placed. Delivery fee (KSh ${roundedShipping.toLocaleString()}) paid upfront via M-Pesa.`
          : 'Payment held safely until pickup is confirmed',
      },
    ];

    const primarySellerFbUid = resolvedItems[0]?.sellerFirebaseUid;

    const order: Order = {
      id: generatedOrderId,
      buyerId: buyer.id,
      buyerName: buyer.displayName,
      buyerPhone: params.shippingAddress.phone || buyer.phone,
      buyerWhatsapp: buyer.whatsapp,
      items: cleanOrderItems,
      subtotal: roundedSubtotal,
      discountTotal: promoSummary.discountTotal > 0 ? promoSummary.discountTotal : undefined,
      appliedPromoCodes:
        promoSummary.appliedPromoCodes.length > 0 ? promoSummary.appliedPromoCodes : undefined,
      shippingTotal: roundedShipping,
      taxTotal,
      total,
      escrowStatus: 'HELD_IN_ESCROW',
      escrowHeldAmount: total,
      tollFeeRate,
      tollFeeAmount,
      sellerNetPayout,
      fulfillmentMethod: normalizedMethod,
      pickupStationId: station?.id,
      pickupStationName: station?.name,
      pickupStationAddress: station?.address,
      pickupCode,
      paymentLocation,
      deliveryEta: eta,
      deliverySecurityCode,
      paymentType,
      upfrontDeliveryFeePaid: isPod ? roundedShipping : undefined,
      remainingDueOnDelivery: isPod ? roundedSubtotal : undefined,
      podBalanceConfirmed: isPod ? false : undefined,
      deliveryPinLocked: isPod ? true : false,
      paymentStatus: params.paymentStatus || (isPod ? 'PENDING_PIN' : 'PAID_ESCROW'),
      mpesaReceipt: params.mpesaReceipt,
      checkoutRequestId: params.checkoutRequestId,
      sellerFirebaseUid: primarySellerFbUid,
      notificationChannel: params.notificationChannel || buyer.notificationChannel || 'both',
      pickupSchedule:
        params.pickupSchedule &&
        params.pickupSchedule.scheduledDate &&
        params.pickupSchedule.meetupLocation
          ? {
              ...params.pickupSchedule,
              proposedById: buyer.id,
              proposedByName: buyer.displayName,
              updatedAt: now,
            }
          : undefined,
      shippingAddress: station
        ? {
            ...params.shippingAddress,
            street: station.name,
            city: station.city,
            state: station.county || station.address,
          }
        : params.shippingAddress,
      paymentMethod:
        params.paymentMethod ||
        (isPod
          ? `Pay on Delivery (Delivery fee KSh ${roundedShipping.toLocaleString()} paid upfront)`
          : 'Held safely until pickup'),
      status: 'Order Placed',
      statusHistory: initialHistory,
      trackingNumber: `EC-JUM-${crypto.randomInt(100000, 1000000)}`,
      feedbackLeftByListing: {},
      createdAt: now,
    };

    this.db.orders.unshift(order);

    const updatedRequests: OrderRequest[] = [];
    const orderedListingIds = new Set(order.items.map((i) => i.listingId));
    for (const req of this.db.orderRequests) {
      const matchesExplicit = params.orderRequestId && req.id === params.orderRequestId;
      const matchesImplicit =
        req.buyerId === buyer.id &&
        (req.status === 'available' || req.status === 'pending') &&
        orderedListingIds.has(req.listingId);
      if (matchesExplicit || matchesImplicit) {
        req.status = 'paid';
        req.orderId = order.id;
        req.updatedAt = now;
        updatedRequests.push(req);
      }
    }

    this.scheduleSave();
    return {
      ok: true,
      order,
      updatedListings,
      updatedRequests,
      updatedBuyer: undefined,
    };
  }

  public scheduleOrderPickup(params: {
    orderId: string;
    actorId: string;
    scheduledDate: string;
    timeWindow: string;
    meetupLocation: string;
    notes: string;
  }): { ok: true; order: Order } | { ok: false; error: string } {
    const order = this.db.orders.find((o) => o.id === params.orderId);
    if (!order) return { ok: false, error: 'Order not found.' };
    const isBuyer = order.buyerId === params.actorId;
    const isSeller = order.items.some((i) => i.sellerId === params.actorId);
    if (!isBuyer && !isSeller) return { ok: false, error: 'Unauthorized.' };

    const actor = this.findUserById(params.actorId);
    const schedule: PickupSchedule = {
      scheduledDate: params.scheduledDate.trim().slice(0, 40),
      timeWindow: params.timeWindow.trim().slice(0, 60),
      meetupLocation: params.meetupLocation.trim().slice(0, 200),
      notes: params.notes.trim().slice(0, 400),
      proposedById: params.actorId,
      proposedByName: actor?.displayName || 'User',
      updatedAt: Date.now(),
    };
    order.pickupSchedule = schedule;
    this.scheduleSave();
    return { ok: true, order };
  }

  private getDispatchStageRank(status: OrderStatus): number {
    switch (status) {
      case 'Order Placed':
      case 'Held safely':
        return 0;
      case 'Confirmed & Packed':
        return 1;
      case 'Dropped at Station':
      case 'At Drop-off Station':
        return 2;
      case 'Shipped to Hub':
      case 'In Transit':
        return 3;
      case 'Ready at Pick-up Station':
      case 'Ready at Pickup Station':
      case 'Out for Delivery':
      case 'Ready for Pickup':
      case 'Sent by Courier':
        return 4;
      default:
        return 99;
    }
  }

  public updateOrderStatusBySeller(params: {
    orderId: string;
    sellerId: string;
    status: Exclude<OrderStatus, 'Order Placed' | 'Held safely' | 'Delivered · Paid' | 'Cancelled · Refunded'>;
    dispatchInfo?: Omit<DispatchInfo, 'dispatchedAt'>;
  }): { ok: true; order: Order } | { ok: false; error: string; statusCode?: number } {
    const order = this.db.orders.find((o) => o.id === params.orderId);
    if (!order) return { ok: false, statusCode: 404, error: 'Order not found.' };
    if (!order.items.some((i) => i.sellerId === params.sellerId)) {
      return { ok: false, statusCode: 403, error: 'Only the seller can update this order.' };
    }
    if (order.escrowStatus !== 'HELD_IN_ESCROW') {
      return { ok: false, statusCode: 400, error: 'This order is already finished or cancelled.' };
    }

    const currentRank = this.getDispatchStageRank(order.status);
    const nextRank = this.getDispatchStageRank(params.status);
    if (nextRank === 99) {
      return { ok: false, statusCode: 400, error: 'Invalid status choice.' };
    }
    if (nextRank < currentRank) {
      return {
        ok: false,
        statusCode: 400,
        error: `Cannot go back from "${order.status}" to "${params.status}".`,
      };
    }

    let resolvedDropStation: PickupStation | undefined;
    const isDropOffStage =
      params.status === 'Dropped at Station' || params.status === 'At Drop-off Station';
    if (isDropOffStage) {
      resolvedDropStation = findPickupStationById(
        params.dispatchInfo?.dropOffStationId || order.dispatchInfo?.dropOffStationId
      );
      if (!resolvedDropStation) {
        return {
          ok: false,
          statusCode: 400,
          error: 'Please pick the Jumia station where you dropped off the parcel.',
        };
      }
      const packedUrl =
        params.dispatchInfo?.packedPhotoUrl?.trim() || order.dispatchInfo?.packedPhotoUrl;
      const receiptUrl =
        params.dispatchInfo?.receiptPhotoUrl?.trim() || order.dispatchInfo?.receiptPhotoUrl;
      if (!packedUrl || !receiptUrl) {
        return {
          ok: false,
          statusCode: 400,
          error: 'Please upload both a photo of the packed item and the drop-off receipt.',
        };
      }
    }

    const requiresCarrierDetails =
      params.status === 'Shipped to Hub' ||
      params.status === 'In Transit' ||
      params.status === 'Ready at Pickup Station' ||
      params.status === 'Ready at Pick-up Station' ||
      params.status === 'Out for Delivery' ||
      params.status === 'Sent by Courier';

    const providedCarrier = params.dispatchInfo?.carrierOrRider?.trim().slice(0, 80) || '';
    const existingCarrier = order.dispatchInfo?.carrierOrRider?.trim() || '';
    const defaultHubCarrier = resolvedDropStation
      ? resolvedDropStation.name
      : order.pickupStationName
      ? `${order.pickupStationName} Hub`
      : '';
    const resolvedCarrier = providedCarrier || existingCarrier || defaultHubCarrier;

    if (requiresCarrierDetails && !resolvedCarrier) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Enter the station, courier, or rider details first.',
      };
    }

    const derivedMilestone =
      params.dispatchInfo?.logisticsMilestone ||
      (params.status === 'At Drop-off Station' || params.status === 'Dropped at Station'
        ? 'At Drop-off Station'
        : params.status === 'In Transit' || params.status === 'Shipped to Hub'
        ? 'In Transit'
        : params.status === 'Ready at Pick-up Station' || params.status === 'Ready at Pickup Station'
        ? 'Ready at Pick-up Station'
        : order.dispatchInfo?.logisticsMilestone);

    const dropCodes = resolvedDropStation ? getStationCodes(resolvedDropStation) : undefined;
    const now = Date.now();
    order.status = params.status;
    if (params.dispatchInfo || !order.dispatchInfo || resolvedCarrier) {
      order.dispatchInfo = {
        carrierOrRider: resolvedCarrier || params.status,
        riderPhone:
          params.dispatchInfo?.riderPhone?.trim().slice(0, 32) ??
          order.dispatchInfo?.riderPhone ??
          '',
        dispatchNote:
          params.dispatchInfo?.dispatchNote?.trim().slice(0, 240) ??
          order.dispatchInfo?.dispatchNote ??
          '',
        dispatchedAt: now,
        dropOffStationId:
          resolvedDropStation?.id ||
          params.dispatchInfo?.dropOffStationId ||
          order.dispatchInfo?.dropOffStationId,
        dropOffStationCode:
          dropCodes?.stationCode ||
          params.dispatchInfo?.dropOffStationCode ||
          order.dispatchInfo?.dropOffStationCode,
        dropOffStationName:
          resolvedDropStation?.name ||
          params.dispatchInfo?.dropOffStationName ||
          order.dispatchInfo?.dropOffStationName,
        dropOffStationAddress:
          resolvedDropStation?.address ||
          params.dispatchInfo?.dropOffStationAddress ||
          order.dispatchInfo?.dropOffStationAddress,
        packedPhotoUrl:
          params.dispatchInfo?.packedPhotoUrl?.trim() ||
          order.dispatchInfo?.packedPhotoUrl,
        receiptPhotoUrl:
          params.dispatchInfo?.receiptPhotoUrl?.trim() ||
          order.dispatchInfo?.receiptPhotoUrl,
        courierReceiptRef:
          params.dispatchInfo?.courierReceiptRef?.trim().toUpperCase().slice(0, 64) ||
          order.dispatchInfo?.courierReceiptRef,
        waybillBarcode:
          params.dispatchInfo?.waybillBarcode?.trim().toUpperCase().slice(0, 64) ||
          order.dispatchInfo?.waybillBarcode,
        logisticsMode:
          params.dispatchInfo?.logisticsMode || order.dispatchInfo?.logisticsMode,
        logisticsMilestone: derivedMilestone,
      };
    }

    if (!Array.isArray(order.statusHistory)) {
      order.statusHistory = [
        { status: 'Order Placed', timestamp: order.createdAt, actorRole: 'buyer' },
      ];
    }
    order.statusHistory.push({
      status: params.status,
      timestamp: now,
      actorRole: 'seller',
      note:
        isDropOffStage && resolvedDropStation
          ? `Dropped at ${resolvedDropStation.name}${order.dispatchInfo?.courierReceiptRef ? ` · Receipt ${order.dispatchInfo.courierReceiptRef}` : ''}${order.dispatchInfo?.waybillBarcode ? ` · Waybill ${order.dispatchInfo.waybillBarcode}` : ''}`
          : order.dispatchInfo?.dispatchNote || order.dispatchInfo?.carrierOrRider || undefined,
    });

    this.scheduleSave();
    return { ok: true, order };
  }

  public confirmPodPayment(params: {
    orderId: string;
    buyerId: string;
    mpesaReceipt?: string;
  }): { ok: true; order: Order } | { ok: false; error: string; statusCode?: number } {
    const order = this.db.orders.find((o) => o.id === params.orderId);
    if (!order) return { ok: false, statusCode: 404, error: 'Order not found.' };
    if (order.buyerId !== params.buyerId) {
      return { ok: false, statusCode: 403, error: 'Only the buyer can confirm this payment.' };
    }
    if (order.paymentType !== 'pay_on_delivery') {
      return { ok: false, statusCode: 400, error: 'This order is already prepaid.' };
    }
    if (order.escrowStatus !== 'HELD_IN_ESCROW') {
      return { ok: false, statusCode: 400, error: 'This order is already finished or cancelled.' };
    }
    if (order.podBalanceConfirmed && !order.deliveryPinLocked) {
      return { ok: true, order };
    }

    const now = Date.now();
    const cleanReceipt =
      params.mpesaReceipt?.trim().toUpperCase().slice(0, 32) ||
      `POD${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const balanceDue =
      typeof order.remainingDueOnDelivery === 'number'
        ? order.remainingDueOnDelivery
        : order.subtotal;

    this.db.treasury.escrowHeldTotal = roundCents(
      this.db.treasury.escrowHeldTotal + balanceDue
    );

    order.podBalanceConfirmed = true;
    order.deliveryPinLocked = false;
    order.paymentStatus = 'PAID_ESCROW';
    order.mpesaReceipt = cleanReceipt;
    order.podBalanceReceipt = cleanReceipt;
    order.paymentSettledAt = now;
    order.paymentLocation = `Item balance (KSh ${balanceDue.toLocaleString()}) confirmed via ${cleanReceipt}. 4-digit PIN unlocked.`;
    if (!Array.isArray(order.statusHistory)) {
      order.statusHistory = [
        { status: 'Order Placed', timestamp: order.createdAt, actorRole: 'buyer' },
      ];
    }
    order.statusHistory.push({
      status: order.status,
      timestamp: now,
      actorRole: 'buyer',
      note: `Pay on Delivery balance (KSh ${balanceDue.toLocaleString()}) confirmed (${cleanReceipt}). 4-digit PIN unlocked.`,
    });

    this.scheduleSave();
    return { ok: true, order };
  }

  private completeHandoverTransfer(params: {
    order: Order;
    actorRole: 'buyer' | 'seller';
    securityCode?: string;
  }):
    | {
        ok: true;
        order: Order;
        treasury: DigitalTreasuryState;
        creditedSellers: UserPublic[];
        ownershipRecord: OwnershipRecord;
      }
    | { ok: false; error: string; statusCode?: number } {
    const { order } = params;
    if (order.escrowStatus !== 'HELD_IN_ESCROW') {
      return {
        ok: false,
        statusCode: 400,
        error: 'This order is already completed or cancelled.',
      };
    }

    if (order.status === 'Order Placed' || order.status === 'Held safely') {
      return {
        ok: false,
        statusCode: 400,
        error:
          'Seller has not dropped off or sent this item yet. Your money stays held safely.',
      };
    }

    if (
      order.paymentType === 'pay_on_delivery' &&
      (order.deliveryPinLocked || order.podBalanceConfirmed === false)
    ) {
      const due = order.remainingDueOnDelivery ?? order.subtotal;
      return {
        ok: false,
        statusCode: 400,
        error: `4-digit PIN is locked. Pay KSh ${due.toLocaleString()} via M-Pesa Paybill/Till at the station before opening to unlock your PIN.`,
      };
    }

    const isRemoteFulfillment = order.fulfillmentMethod !== 'pickup';
    if (isRemoteFulfillment && !order.dispatchInfo?.dispatchedAt) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Seller drop-off proof is missing. Seller must drop off the item first.',
      };
    }

    if (order.deliverySecurityCode) {
      const tracker = this.pinAttemptTracker.get(order.id);
      if (tracker && tracker.lockedUntil > Date.now()) {
        const minsLeft = Math.max(1, Math.ceil((tracker.lockedUntil - Date.now()) / 60000));
        return {
          ok: false,
          statusCode: 429,
          error: `Too many wrong PIN tries. Wait ${minsLeft} minute(s) and check the 4-digit PIN on the buyer's Ownership Pass.`,
        };
      }

      const entered = typeof params.securityCode === 'string' ? params.securityCode.trim() : '';
      if (!/^\d{4}$/.test(entered)) {
        return {
          ok: false,
          statusCode: 400,
          error: 'Enter the buyer\'s 4-digit Handover PIN to verify delivery.',
        };
      }

      const expectedBuf = Buffer.from(order.deliverySecurityCode, 'utf8');
      const enteredBuf = Buffer.from(entered, 'utf8');
      const matches =
        expectedBuf.length === enteredBuf.length &&
        crypto.timingSafeEqual(expectedBuf, enteredBuf);

      if (!matches) {
        const nextCount = (tracker?.count || 0) + 1;
        const lockedUntil = nextCount >= 5 ? Date.now() + 15 * 60 * 1000 : 0;
        this.pinAttemptTracker.set(order.id, { count: nextCount, lockedUntil });
        return {
          ok: false,
          statusCode: lockedUntil ? 429 : 400,
          error: lockedUntil
            ? 'Too many wrong PIN tries. Locked for 15 minutes.'
            : `Wrong 4-digit Handover PIN (${Math.max(0, 5 - nextCount)} tries left).`,
        };
      }
      this.pinAttemptTracker.delete(order.id);
    }

    const now = Date.now();
    const gross = order.escrowHeldAmount;
    const effectiveRate = order.tollFeeRate || getTollFeeRate(gross);
    const tollFee = roundCents(gross * effectiveRate);
    const sellerNet = roundCents(gross - tollFee);
    const isDirectCashMeetup =
      order.paymentType === 'pay_on_delivery' && order.fulfillmentMethod === 'pickup';

    if (order.paymentType !== 'pay_on_delivery') {
      this.db.treasury.escrowHeldTotal = Math.max(
        0,
        roundCents(this.db.treasury.escrowHeldTotal - gross)
      );
    } else {
      const heldForOrder =
        (order.upfrontDeliveryFeePaid || 0) +
        (order.podBalanceConfirmed ? order.remainingDueOnDelivery || 0 : 0);
      this.db.treasury.escrowHeldTotal = Math.max(
        0,
        roundCents(this.db.treasury.escrowHeldTotal - heldForOrder)
      );
      order.paymentSettledAt = now;
    }

    if (!isDirectCashMeetup) {
      this.db.treasury.balance = roundCents(this.db.treasury.balance + tollFee);
      this.db.treasury.totalReleasedToSellers = roundCents(
        this.db.treasury.totalReleasedToSellers + sellerNet
      );
    }

    const itemTotalSum =
      order.items.reduce((s, i) => s + i.unitPrice * i.quantity + i.shippingCost, 0) || 1;
    const creditedSellersMap = new Map<string, UserPublic>();

    for (const item of order.items) {
      const share = (item.unitPrice * item.quantity + item.shippingCost) / itemTotalSum;
      const sellerShare = roundCents(sellerNet * share);
      const seller = this.findUserById(item.sellerId);
      if (seller) {
        if (!isDirectCashMeetup) {
          seller.availablePayoutBalance = roundCents(
            (seller.availablePayoutBalance || 0) + sellerShare
          );
        }
        creditedSellersMap.set(seller.id, this.toPublicUser(seller));
      }
    }

    const primarySeller = order.items[0];
    const tx: TreasuryTransaction = {
      id: `TR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      orderId: order.id,
      listingSummary:
        order.items.length === 1
          ? primarySeller.title
          : `${primarySeller.title} (+${order.items.length - 1} more)`,
      buyerName: order.buyerName,
      sellerId: primarySeller.sellerId,
      sellerName: primarySeller.sellerName,
      grossAmount: gross,
      tollFeeRate: effectiveRate,
      tollFeeAmount: isDirectCashMeetup ? 0 : tollFee,
      sellerNetPayout: isDirectCashMeetup ? gross : sellerNet,
      createdAt: now,
    };

    const ownershipRecord: OwnershipRecord = {
      id: `OWN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      orderId: order.id,
      listingId: primarySeller.listingId,
      itemTitle:
        order.items.length === 1
          ? primarySeller.title
          : `${primarySeller.title} (+${order.items.length - 1} more)`,
      itemImage: primarySeller.image,
      buyerId: order.buyerId,
      buyerName: order.buyerName,
      buyerPhone: order.buyerPhone || order.shippingAddress.phone || '',
      sellerId: primarySeller.sellerId,
      sellerName: primarySeller.sellerName,
      pricePaid: gross,
      pickupStationName: order.pickupStationName,
      verifiedAt: now,
    };

    this.db.ownershipRecords.unshift(ownershipRecord);
    this.db.treasury.transactions.unshift(tx);
    order.tollFeeRate = effectiveRate;
    order.tollFeeAmount = isDirectCashMeetup ? 0 : tollFee;
    order.sellerNetPayout = isDirectCashMeetup ? gross : sellerNet;
    order.escrowStatus = 'RELEASED_TO_SELLER';
    order.escrowReleasedAt = now;
    order.ownershipTransferredAt = now;
    order.ownershipRecordId = ownershipRecord.id;
    order.status = 'Delivered · Paid';
    if (!Array.isArray(order.statusHistory)) {
      order.statusHistory = [
        { status: 'Order Placed', timestamp: order.createdAt, actorRole: 'buyer' },
      ];
    }
    order.statusHistory.push({
      status: 'Delivered · Paid',
      timestamp: now,
      actorRole: params.actorRole,
      note: 'Handover verified with 4-digit PIN. Ownership moved to buyer and seller paid.',
    });

    this.scheduleSave();
    return {
      ok: true,
      order,
      treasury: this.db.treasury,
      creditedSellers: Array.from(creditedSellersMap.values()),
      ownershipRecord,
    };
  }

  public confirmDeliveryAndReleaseEscrow(params: {
    orderId: string;
    buyerId: string;
    securityCode?: string;
  }):
    | {
        ok: true;
        order: Order;
        treasury: DigitalTreasuryState;
        creditedSellers: UserPublic[];
        ownershipRecord: OwnershipRecord;
      }
    | { ok: false; error: string; statusCode?: number } {
    const order = this.db.orders.find((o) => o.id === params.orderId);
    if (!order) return { ok: false, statusCode: 404, error: 'Order not found.' };
    if (order.buyerId !== params.buyerId) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Only the buyer can confirm delivery here.',
      };
    }
    return this.completeHandoverTransfer({
      order,
      actorRole: 'buyer',
      securityCode: params.securityCode,
    });
  }

  public verifyHandoverByCodeAndPin(params: {
    orderCode: string;
    pin: string;
    actorId: string;
  }):
    | {
        ok: true;
        order: Order;
        treasury: DigitalTreasuryState;
        creditedSellers: UserPublic[];
        ownershipRecord: OwnershipRecord;
      }
    | { ok: false; error: string; statusCode?: number } {
    const cleanCode = params.orderCode.trim().replace(/^#/, '').toUpperCase();
    if (!cleanCode) {
      return { ok: false, statusCode: 400, error: 'Enter the Order Code (e.g. ECOM-1234).' };
    }
    const order = this.db.orders.find(
      (o) =>
        o.id.toUpperCase() === cleanCode ||
        o.trackingNumber.toUpperCase() === cleanCode ||
        (o.pickupCode && o.pickupCode.toUpperCase() === cleanCode)
    );
    if (!order) {
      return { ok: false, statusCode: 404, error: `No order found for code "${cleanCode}".` };
    }
    const isBuyer = order.buyerId === params.actorId;
    const isSeller = order.items.some((i) => i.sellerId === params.actorId);
    if (!isBuyer && !isSeller) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Only the buyer or seller for this order can verify handover.',
      };
    }
    return this.completeHandoverTransfer({
      order,
      actorRole: isBuyer ? 'buyer' : 'seller',
      securityCode: params.pin,
    });
  }

  public getOwnershipRecordsForUser(userId: string): OwnershipRecord[] {
    return this.db.ownershipRecords.filter(
      (r) => r.buyerId === userId || r.sellerId === userId
    );
  }

  public refundOrderEscrow(params: {
    orderId: string;
    actorId: string;
  }):
    | {
        ok: true;
        order: Order;
        treasury: DigitalTreasuryState;
        refundedBuyer?: UserPublic;
        updatedListings: Listing[];
      }
    | { ok: false; error: string } {
    const order = this.db.orders.find((o) => o.id === params.orderId);
    if (!order) return { ok: false, error: 'Order not found.' };
    const isBuyer = order.buyerId === params.actorId;
    const isSeller = order.items.some((i) => i.sellerId === params.actorId);
    if (!isBuyer && !isSeller) return { ok: false, error: 'Unauthorized.' };
    if (order.escrowStatus !== 'HELD_IN_ESCROW') {
      return { ok: false, error: 'Order has already been settled or cancelled.' };
    }
    if (
      isBuyer &&
      !isSeller &&
      order.status !== 'Order Placed' &&
      order.status !== 'Held safely'
    ) {
      return {
        ok: false,
        error: 'Seller has already packed or dropped off this item. Contact the seller to arrange a return.',
      };
    }

    const gross = order.escrowHeldAmount;
    const isPayOnDelivery = order.paymentType === 'pay_on_delivery';
    const refundableAmount = isPayOnDelivery
      ? roundCents(
          (order.upfrontDeliveryFeePaid || 0) +
            (order.podBalanceConfirmed ? order.remainingDueOnDelivery || 0 : 0)
        )
      : gross;

    if (refundableAmount > 0) {
      this.db.treasury.escrowHeldTotal = Math.max(
        0,
        roundCents(this.db.treasury.escrowHeldTotal - refundableAmount)
      );
    }

    const updatedListings: Listing[] = [];
    for (const item of order.items) {
      const lst = this.getListing(item.listingId);
      if (lst) {
        lst.stock += item.quantity;
        lst.soldCount = Math.max(0, lst.soldCount - item.quantity);
        if (lst.status === 'sold' && lst.endsAt > Date.now()) {
          lst.status = 'active';
        }
        this.indexListing(lst);
        if (!updatedListings.some((u) => u.id === lst.id)) {
          updatedListings.push(lst);
        }
      }
    }

    const now = Date.now();
    order.escrowStatus = 'REFUNDED';
    order.status = 'Cancelled · Refunded';
    if (!Array.isArray(order.statusHistory)) {
      order.statusHistory = [
        { status: 'Order Placed', timestamp: order.createdAt, actorRole: 'buyer' },
      ];
    }
    order.statusHistory.push({
      status: 'Cancelled · Refunded',
      timestamp: now,
      actorRole: isSeller ? 'seller' : 'buyer',
      note:
        refundableAmount > 0
          ? `Order cancelled and KSh ${refundableAmount.toLocaleString()} refunded to buyer's original payment method`
          : 'Order cancelled before handover',
    });

    this.scheduleSave();
    return {
      ok: true,
      order,
      treasury: this.db.treasury,
      refundedBuyer: undefined,
      updatedListings,
    };
  }

  public sanitizeOrderForUser(order: Order, viewerUserId?: string): Order {
    if (viewerUserId && order.buyerId === viewerUserId && !order.deliveryPinLocked) {
      return order;
    }
    const { deliverySecurityCode: _redacted, ...rest } = order;
    return rest;
  }

  public getPickupStations(): PickupStation[] {
    return PICKUP_STATIONS;
  }

  public getPickupCountiesList(): string[] {
    return getPickupCounties();
  }

  public createSupportTicket(params: {
    userId?: string;
    name: string;
    email: string;
    phone?: string;
    orderId?: string;
    category: SupportTicketCategory;
    subject: string;
    message: string;
  }): SupportTicket {
    const now = Date.now();
    const ticket: SupportTicket = {
      id: `TKT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      userId: params.userId,
      name: params.name.trim().slice(0, 80),
      email: params.email.trim().slice(0, 160),
      phone: params.phone?.trim().slice(0, 32) || undefined,
      orderId: params.orderId?.trim().slice(0, 40) || undefined,
      category: params.category,
      subject: params.subject.trim().slice(0, 140),
      message: params.message.trim().slice(0, 2000),
      status: 'open',
      careEmail: CUSTOMER_CARE_EMAIL,
      createdAt: now,
      updatedAt: now,
    };
    this.db.supportTickets.unshift(ticket);
    if (this.db.supportTickets.length > 500) {
      this.db.supportTickets.length = 500;
    }
    this.scheduleSave();
    return ticket;
  }

  public getSupportTicketsForUser(userId: string): SupportTicket[] {
    return this.db.supportTickets.filter((t) => t.userId === userId).slice(0, 50);
  }

  public trackOrderByQuery(ref: string): {
    found: boolean;
    summary?: {
      id: string;
      trackingNumber: string;
      pickupCode?: string;
      waybillBarcode?: string;
      courierReceiptRef?: string;
      logisticsMilestone?: string;
      status: OrderStatus;
      escrowStatus: Order['escrowStatus'];
      fulfillmentMethod: Order['fulfillmentMethod'];
      paymentType?: Order['paymentType'];
      paymentStatus?: Order['paymentStatus'];
      mpesaReceipt?: string;
      paymentLocation?: string;
      pickupStationName?: string;
      pickupStationAddress?: string;
      dropOffStationName?: string;
      packedPhotoUrl?: string;
      receiptPhotoUrl?: string;
      upfrontDeliveryFeePaid?: number;
      remainingDueOnDelivery?: number;
      podBalanceConfirmed?: boolean;
      deliveryEta?: string;
      itemCount: number;
      createdAt: number;
      dispatchedAt?: number;
      escrowReleasedAt?: number;
      statusHistory?: OrderStatusEvent[];
    };
  } {
    const clean = ref.trim().replace(/^#/, '').toUpperCase();
    if (!clean || clean.length < 4 || clean.length > 48) {
      return { found: false };
    }
    const order = this.db.orders.find(
      (o) =>
        o.id.toUpperCase() === clean ||
        o.trackingNumber.toUpperCase() === clean ||
        (o.pickupCode && o.pickupCode.toUpperCase() === clean) ||
        (o.dispatchInfo?.waybillBarcode && o.dispatchInfo.waybillBarcode.toUpperCase() === clean) ||
        (o.dispatchInfo?.courierReceiptRef && o.dispatchInfo.courierReceiptRef.toUpperCase() === clean)
    );
    if (!order) return { found: false };
    const station = findPickupStationById(order.pickupStationId);
    const paymentLocation =
      order.paymentLocation ||
      (order.paymentType === 'pay_on_delivery'
        ? formatPaymentLocationText(
            order.fulfillmentMethod,
            station,
            order.shippingAddress,
            order.remainingDueOnDelivery
          )
        : undefined);
    return {
      found: true,
      summary: {
        id: order.id,
        trackingNumber: order.trackingNumber,
        pickupCode: order.pickupCode,
        waybillBarcode: order.dispatchInfo?.waybillBarcode,
        courierReceiptRef: order.dispatchInfo?.courierReceiptRef,
        logisticsMilestone: order.dispatchInfo?.logisticsMilestone,
        status: order.status,
        escrowStatus: order.escrowStatus,
        fulfillmentMethod: order.fulfillmentMethod,
        paymentType: order.paymentType,
        paymentStatus: order.paymentStatus,
        mpesaReceipt: order.mpesaReceipt,
        paymentLocation,
        pickupStationName: order.pickupStationName,
        pickupStationAddress: order.pickupStationAddress,
        dropOffStationName: order.dispatchInfo?.dropOffStationName,
        packedPhotoUrl: order.dispatchInfo?.packedPhotoUrl,
        receiptPhotoUrl: order.dispatchInfo?.receiptPhotoUrl,
        upfrontDeliveryFeePaid: order.upfrontDeliveryFeePaid,
        remainingDueOnDelivery: order.remainingDueOnDelivery,
        podBalanceConfirmed: order.podBalanceConfirmed,
        deliveryEta: order.deliveryEta,
        itemCount: order.items.reduce((s, i) => s + i.quantity, 0),
        createdAt: order.createdAt,
        dispatchedAt: order.dispatchInfo?.dispatchedAt,
        escrowReleasedAt: order.escrowReleasedAt,
        statusHistory: order.statusHistory,
      },
    };
  }

  public getOrdersForUser(userId: string): Order[] {
    return this.db.orders
      .filter(
        (o) => o.buyerId === userId || o.items.some((i) => i.sellerId === userId)
      )
      .map((o) => this.sanitizeOrderForUser(o, userId));
  }

  public addFeedback(params: {
    orderId: string;
    listingId: string;
    buyerId: string;
    rating: FeedbackEntry['rating'];
    comment: string;
  }):
    | {
        ok: true;
        feedback: FeedbackEntry;
        seller: UserPublic;
        order: Order;
      }
    | { ok: false; error: string } {
    const order = this.db.orders.find((o) => o.id === params.orderId);
    if (!order) return { ok: false, error: 'Order not found.' };
    if (order.buyerId !== params.buyerId) {
      return { ok: false, error: 'Only the buyer can leave feedback.' };
    }
    if (order.feedbackLeftByListing[params.listingId]) {
      return { ok: false, error: 'Feedback already submitted for this item.' };
    }
    const orderItem = order.items.find((i) => i.listingId === params.listingId);
    if (!orderItem) return { ok: false, error: 'Item not found in order.' };

    const seller = this.findUserById(orderItem.sellerId);
    if (!seller) return { ok: false, error: 'Seller not found.' };

    const buyer = this.findUserById(params.buyerId);
    const entry: FeedbackEntry = {
      id: `fb-${crypto.randomUUID().slice(0, 8)}`,
      sellerId: seller.id,
      buyerId: params.buyerId,
      buyerName: buyer?.displayName || order.buyerName,
      listingId: orderItem.listingId,
      listingTitle: orderItem.title,
      rating: params.rating,
      comment: params.comment.trim().slice(0, 500),
      createdAt: Date.now(),
    };

    this.db.feedback.unshift(entry);
    order.feedbackLeftByListing[params.listingId] = true;

    if (params.rating === 'positive') {
      seller.feedbackScore += 1;
    } else if (params.rating === 'negative') {
      seller.feedbackScore = Math.max(0, seller.feedbackScore - 1);
      seller.positivePercent = Number(Math.max(80, seller.positivePercent - 0.4).toFixed(1));
    }

    for (const lst of this.db.listings) {
      if (lst.sellerId === seller.id) {
        lst.sellerFeedbackCount = seller.feedbackScore;
        lst.sellerFeedbackPercent = seller.positivePercent;
      }
    }

    this.scheduleSave();
    return { ok: true, feedback: entry, seller: this.toPublicUser(seller), order };
  }

  public getFeedbackForSeller(sellerId: string): FeedbackEntry[] {
    return this.db.feedback.filter((f) => f.sellerId === sellerId);
  }

  public getMessagesForUser(userId: string): ChatMessage[] {
    return this.db.messages.filter((m) => m.senderId === userId || m.recipientId === userId);
  }

  public getPeerContactsForUser(
    userId: string
  ): Record<string, { phone: string; whatsapp: string; location: string }> {
    const peerIds = new Set<string>();
    for (const m of this.db.messages) {
      if (m.senderId === userId) peerIds.add(m.recipientId);
      else if (m.recipientId === userId) peerIds.add(m.senderId);
    }
    for (const o of this.db.orders) {
      if (o.buyerId === userId) {
        for (const item of o.items) peerIds.add(item.sellerId);
      } else if (o.items.some((i) => i.sellerId === userId)) {
        peerIds.add(o.buyerId);
      }
    }
    const result: Record<string, { phone: string; whatsapp: string; location: string }> = {};
    for (const pid of peerIds) {
      const u = this.findUserById(pid);
      if (u) {
        result[pid] = {
          phone: u.phone || '',
          whatsapp: u.whatsapp || u.phone || '',
          location: u.location || '',
        };
      }
    }
    return result;
  }

  public addMessage(params: {
    listingId: string;
    senderId: string;
    recipientId: string;
    body: string;
    offerAmount?: number;
  }): { ok: true; message: ChatMessage } | { ok: false; error: string } {
    const listing = this.getListing(params.listingId);
    const sender = this.findUserById(params.senderId);
    const recipient = this.findUserById(params.recipientId);
    if (!listing || !sender || !recipient) {
      return { ok: false, error: 'Invalid conversation participants or listing.' };
    }
    if (sender.id === recipient.id) {
      return { ok: false, error: 'Cannot message yourself.' };
    }

    const sortedUsers = [sender.id, recipient.id].sort().join('::');
    const threadId = `${listing.id}::${sortedUsers}`;

    const message: ChatMessage = {
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      threadId,
      listingId: listing.id,
      listingTitle: listing.title,
      listingImage: listing.images[0] || '',
      senderId: sender.id,
      senderName: sender.displayName,
      recipientId: recipient.id,
      recipientName: recipient.displayName,
      body: params.body.trim().slice(0, 2000),
      offerAmount: params.offerAmount,
      read: false,
      createdAt: Date.now(),
    };

    this.db.messages.push(message);
    this.scheduleSave();
    return { ok: true, message };
  }

  public markThreadRead(threadId: string, userId: string): void {
    let changed = false;
    for (const msg of this.db.messages) {
      if (msg.threadId === threadId && msg.recipientId === userId && !msg.read) {
        msg.read = true;
        changed = true;
      }
    }
    if (changed) this.scheduleSave();
  }

  public expireDueAuctions(): Listing[] {
    const now = Date.now();
    const ended: Listing[] = [];
    for (const lst of this.db.listings) {
      if (lst.status === 'active' && lst.endsAt <= now) {
        if (lst.format === 'buy_it_now') {
          lst.endsAt = now + 7 * 24 * 3600 * 1000;
        } else {
          lst.status = lst.bidCount > 0 ? 'sold' : 'ended';
          if (lst.bidCount > 0) {
            lst.stock = 0;
            lst.soldCount += 1;
            const seller = this.findUserById(lst.sellerId);
            if (seller) seller.itemsSold += 1;
          }
          ended.push(lst);
        }
      }
    }
    if (ended.length > 0) this.scheduleSave();
    return ended;
  }

  public toPublicMpesaPayment(p: StoredMpesaPayment): MpesaPaymentAttempt {
    const { orderPayload: _ignored, ...pub } = p;
    return pub;
  }

  public validateCartPromotions(params: {
    items: { listingId: string; quantity: number }[];
    promoCode?: string;
    orderRequestId?: string;
    buyerId?: string;
  }) {
    const resolved: { listing: Listing; quantity: number; overrideUnitPrice?: number }[] = [];
    for (const item of params.items) {
      const listing = this.getListing(item.listingId);
      if (!listing) continue;
      const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
      let overrideUnitPrice: number | undefined;
      if (params.orderRequestId && params.buyerId) {
        const req = this.db.orderRequests.find(
          (r) =>
            r.id === params.orderRequestId &&
            r.buyerId === params.buyerId &&
            r.listingId === listing.id &&
            r.status === 'available'
        );
        if (req && req.unitPrice > 0) overrideUnitPrice = req.unitPrice;
      }
      resolved.push({ listing, quantity: qty, overrideUnitPrice });
    }
    return calculatePromotionalCartTotals({
      items: resolved,
      shopsById: this.buildPublicShopMap(),
      couponCode: params.promoCode,
      now: Date.now(),
    });
  }

  public previewOrderTotal(params: {
    buyerId: string;
    items: { listingId: string; quantity: number; selectedChoices?: Record<string, string> }[];
    fulfillmentMethod: DeliveryMethod | 'shipping';
    pickupStationId?: string;
    paymentType?: PaymentOptionType;
    promoCode?: string;
    orderRequestId?: string;
  }):
    | { ok: true; subtotal: number; discountTotal: number; shippingTotal: number; total: number }
    | { ok: false; error: string } {
    const buyer = this.findUserById(params.buyerId);
    if (!buyer) return { ok: false, error: 'Buyer account not found.' };
    if (!params.items.length) return { ok: false, error: 'Your cart is empty.' };

    const normalizedMethod = this.normalizeOrderFulfillment(params.fulfillmentMethod);
    if (params.paymentType === 'pay_on_delivery' && normalizedMethod === 'pickup') {
      return {
        ok: false,
        error:
          'Pay on Delivery needs a Jumia Pick-up Station or Door Delivery. Use M-Pesa, Card, or Wallet for Seller Meetup.',
      };
    }
    let station: PickupStation | null = null;
    if (normalizedMethod === 'pickup_station') {
      const found = findPickupStationById(params.pickupStationId);
      if (!found) {
        return {
          ok: false,
          error: 'Please select a valid Pick-up Station in one of the 47 Kenyan counties.',
        };
      }
      station = found;
    }

    const requestedQtyByListing = new Map<string, number>();
    const promoItems: { listing: Listing; quantity: number; overrideUnitPrice?: number }[] = [];
    const firstPreviewListing = this.getListing(params.items[0].listingId);
    let shippingTotal = station
      ? calculateZoneDeliveryFee({
          sellerLocation: firstPreviewListing?.pickupCity || firstPreviewListing?.location || '',
          pickupStationId: station.id,
        }).fee
      : 0;
    const chargedShippingListingIds = new Set<string>();

    for (const reqItem of params.items) {
      const listing = this.getListing(reqItem.listingId);
      if (!listing) return { ok: false, error: 'One of the items is no longer available.' };
      if (listing.sellerId === buyer.id) {
        return { ok: false, error: `You cannot buy your own listing (${listing.title}).` };
      }

      if (!this.listingSupportsFulfillment(listing, normalizedMethod)) {
        return {
          ok: false,
          error: `"${listing.title}" does not support this delivery method. Please choose an option offered by the seller.`,
        };
      }

      const isWonAuctionByBuyer =
        listing.status === 'sold' &&
        listing.format !== 'buy_it_now' &&
        listing.bidCount > 0 &&
        listing.highBidderId === buyer.id &&
        !this.db.orders.some(
          (o) =>
            o.escrowStatus !== 'REFUNDED' &&
            o.items.some((i) => i.listingId === listing.id)
        );

      const rawQty = Number(reqItem.quantity);
      if (!Number.isFinite(rawQty) || rawQty < 1 || rawQty > 99) {
        return { ok: false, error: 'Item quantity must be between 1 and 99.' };
      }
      const qty = Math.floor(rawQty);
      if (isWonAuctionByBuyer) {
        if (qty !== 1) {
          return { ok: false, error: `Auction win quantity for "${listing.title}" must be 1.` };
        }
      } else {
        const cumulativeQty = (requestedQtyByListing.get(listing.id) || 0) + qty;
        requestedQtyByListing.set(listing.id, cumulativeQty);
        if (listing.status !== 'active' || listing.stock < cumulativeQty) {
          return { ok: false, error: `Only ${listing.stock} left for "${listing.title}".` };
        }
      }

      const unitPrice = this.resolveVerifiedUnitPrice({
        buyerId: buyer.id,
        listing,
        quantity: qty,
        isWonAuctionByBuyer,
        orderRequestId: params.orderRequestId,
      });
      const standardPrice = listing.buyItNowPrice ?? listing.currentBid;
      const hasNeg = isWonAuctionByBuyer || unitPrice !== standardPrice;
      promoItems.push({
        listing,
        quantity: qty,
        overrideUnitPrice: hasNeg ? unitPrice : undefined,
      });

      if (
        !station &&
        normalizedMethod !== 'pickup' &&
        !chargedShippingListingIds.has(listing.id)
      ) {
        chargedShippingListingIds.add(listing.id);
        shippingTotal += listing.shippingCost;
      }
    }

    const promoSummary = calculatePromotionalCartTotals({
      items: promoItems,
      shopsById: this.buildPublicShopMap(),
      couponCode: params.promoCode,
      now: Date.now(),
    });

    if (params.paymentType === 'pay_on_delivery' && !station && shippingTotal <= 0) {
      shippingTotal = 150;
    }

    const rSub = roundCents(promoSummary.netSubtotal);
    const rShip = roundCents(shippingTotal);
    return {
      ok: true,
      subtotal: rSub,
      discountTotal: promoSummary.discountTotal,
      shippingTotal: rShip,
      total: roundCents(rSub + rShip),
    };
  }

  public createPendingMpesaPayment(params: {
    userId: string;
    purpose: 'order' | 'pod_balance';
    phone: string;
    amount: number;
    mode: 'daraja_live' | 'sandbox_pin_prompt';
    orderPayload?: PendingOrderPayload;
    orderId?: string;
  }): StoredMpesaPayment {
    const now = Date.now();
    const id = `mp-${crypto.randomUUID().slice(0, 10)}`;
    const record: StoredMpesaPayment = {
      id,
      userId: params.userId,
      purpose: params.purpose,
      phone: params.phone,
      amount: roundCents(params.amount),
      status: 'awaiting_pin',
      mode: params.mode,
      merchantRequestId: `mr-${crypto.randomUUID().slice(0, 8)}`,
      checkoutRequestId: `ws_CO_${now}_${crypto.randomBytes(3).toString('hex')}`,
      resultDesc: 'STK Push sent. Enter M-Pesa PIN on your phone.',
      orderPayload: params.orderPayload,
      orderId: params.orderId,
      createdAt: now,
      updatedAt: now,
    };
    this.db.mpesaPayments.unshift(record);
    if (this.db.mpesaPayments.length > 500) {
      this.db.mpesaPayments.length = 500;
    }
    this.scheduleSave();
    return record;
  }

  public updateMpesaDarajaHandshake(params: {
    paymentId: string;
    ok: boolean;
    merchantRequestId?: string;
    checkoutRequestId?: string;
    resultDesc?: string;
  }): StoredMpesaPayment | null {
    const rec = this.db.mpesaPayments.find((p) => p.id === params.paymentId);
    if (!rec) return null;
    if (params.ok) {
      if (params.merchantRequestId) rec.merchantRequestId = params.merchantRequestId;
      if (params.checkoutRequestId) rec.checkoutRequestId = params.checkoutRequestId;
      if (params.resultDesc) rec.resultDesc = params.resultDesc;
    } else {
      rec.status = 'failed';
      rec.resultDesc = params.resultDesc || 'Failed to push M-Pesa prompt to phone.';
    }
    rec.updatedAt = Date.now();
    this.scheduleSave();
    return rec;
  }

  public getMpesaPaymentById(paymentId: string): StoredMpesaPayment | undefined {
    return this.db.mpesaPayments.find((p) => p.id === paymentId);
  }

  public getMpesaPaymentByCheckoutRequestId(
    checkoutRequestId: string
  ): StoredMpesaPayment | undefined {
    return this.db.mpesaPayments.find((p) => p.checkoutRequestId === checkoutRequestId);
  }

  public getMpesaPaymentsForUser(userId: string): MpesaPaymentAttempt[] {
    return this.db.mpesaPayments
      .filter((p) => p.userId === userId)
      .slice(0, 20)
      .map((p) => this.toPublicMpesaPayment(p));
  }

  public finalizeMpesaPayment(params: {
    paymentId?: string;
    checkoutRequestId?: string;
    resultCode: number;
    resultDesc: string;
    mpesaReceiptNumber?: string;
  }):
    | {
        ok: true;
        alreadyFinalized: boolean;
        payment: MpesaPaymentAttempt;
        order?: Order;
        unlockedPinOrder?: Order;
        updatedListings: Listing[];
        updatedRequests: OrderRequest[];
        updatedUser?: UserPublic;
      }
    | { ok: false; error: string } {
    const rec = params.paymentId
      ? this.getMpesaPaymentById(params.paymentId)
      : params.checkoutRequestId
      ? this.getMpesaPaymentByCheckoutRequestId(params.checkoutRequestId)
      : undefined;

    if (!rec) return { ok: false, error: 'M-Pesa payment session not found.' };

    if (rec.status !== 'awaiting_pin') {
      const existingOrder = rec.orderId
        ? this.db.orders.find((o) => o.id === rec.orderId)
        : undefined;
      return {
        ok: true,
        alreadyFinalized: true,
        payment: this.toPublicMpesaPayment(rec),
        order: existingOrder ? this.sanitizeOrderForUser(existingOrder, rec.userId) : undefined,
        updatedListings: [],
        updatedRequests: [],
      };
    }

    if (params.resultCode !== 0) {
      rec.status = params.resultCode === 1032 ? 'cancelled' : 'failed';
      rec.resultDesc = params.resultDesc || 'M-Pesa payment was not completed.';
      rec.updatedAt = Date.now();
      this.scheduleSave();
      return {
        ok: true,
        alreadyFinalized: false,
        payment: this.toPublicMpesaPayment(rec),
        updatedListings: [],
        updatedRequests: [],
      };
    }

    const receipt =
      params.mpesaReceiptNumber ||
      `EC${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    if (rec.purpose === 'pod_balance' && rec.orderId) {
      const podRes = this.confirmPodPayment({
        orderId: rec.orderId,
        buyerId: rec.userId,
        mpesaReceipt: receipt,
      });
      if (!podRes.ok) {
        rec.status = 'failed';
        rec.resultDesc = podRes.error;
        rec.updatedAt = Date.now();
        this.scheduleSave();
        return {
          ok: true,
          alreadyFinalized: false,
          payment: this.toPublicMpesaPayment(rec),
          updatedListings: [],
          updatedRequests: [],
        };
      }
      rec.status = 'completed';
      rec.mpesaReceiptNumber = receipt;
      rec.resultDesc = `Item balance confirmed via M-Pesa (${receipt}). 4-digit PIN unlocked.`;
      rec.updatedAt = Date.now();
      this.scheduleSave();
      return {
        ok: true,
        alreadyFinalized: false,
        payment: this.toPublicMpesaPayment(rec),
        order: podRes.order,
        unlockedPinOrder: podRes.order,
        updatedListings: [],
        updatedRequests: [],
      };
    }

    if (!rec.orderPayload) {
      rec.status = 'failed';
      rec.resultDesc = 'Order info missing for M-Pesa payment.';
      rec.updatedAt = Date.now();
      this.scheduleSave();
      return { ok: false, error: 'Order info missing.' };
    }

    const effectivePayType: PaymentOptionType =
      rec.orderPayload.paymentType === 'pay_on_delivery' ? 'pay_on_delivery' : 'mpesa';

    const orderRes = this.createOrder({
      buyerId: rec.userId,
      items: rec.orderPayload.items,
      fulfillmentMethod: rec.orderPayload.fulfillmentMethod,
      pickupStationId: rec.orderPayload.pickupStationId,
      paymentType: effectivePayType,
      paymentStatus: effectivePayType === 'pay_on_delivery' ? 'PENDING_PIN' : 'PAID_ESCROW',
      mpesaReceipt: receipt,
      checkoutRequestId: rec.checkoutRequestId,
      notificationChannel: rec.orderPayload.notificationChannel,
      shippingAddress: rec.orderPayload.shippingAddress,
      paymentMethod:
        effectivePayType === 'pay_on_delivery'
          ? `Pay on Delivery (Delivery fee paid via M-Pesa ${receipt})`
          : `M-Pesa (${rec.phone} · ${receipt})`,
      promoCode: rec.orderPayload.promoCode,
      orderRequestId: rec.orderPayload.orderRequestId,
      pickupSchedule: rec.orderPayload.pickupSchedule,
    });

    if (!orderRes.ok) {
      rec.status = 'failed';
      rec.resultDesc = orderRes.error;
      rec.updatedAt = Date.now();
      this.scheduleSave();
      return {
        ok: true,
        alreadyFinalized: false,
        payment: this.toPublicMpesaPayment(rec),
        updatedListings: [],
        updatedRequests: [],
      };
    }

    rec.status = 'completed';
    rec.mpesaReceiptNumber = receipt;
    rec.orderId = orderRes.order.id;
    rec.resultDesc = params.resultDesc || `Confirmed via M-Pesa (${receipt}).`;
    rec.updatedAt = Date.now();
    this.scheduleSave();

    return {
      ok: true,
      alreadyFinalized: false,
      payment: this.toPublicMpesaPayment(rec),
      order: this.sanitizeOrderForUser(orderRes.order, rec.userId),
      updatedListings: orderRes.updatedListings,
      updatedRequests: orderRes.updatedRequests,
      updatedUser: orderRes.updatedBuyer,
    };
  }

  public recordSecurityEvent(params: Omit<SecurityEventEntry, 'id' | 'createdAt'>): SecurityEventEntry {
    const entry: SecurityEventEntry = {
      id: `sec-${crypto.randomUUID().slice(0, 8)}`,
      userId: params.userId,
      userEmail: params.userEmail,
      kind: params.kind,
      severity: params.severity,
      blocked: params.blocked,
      reasons: params.reasons.slice(0, 8),
      excerpt: String(params.excerpt || '').slice(0, 220),
      createdAt: Date.now(),
    };
    this.db.securityEvents.unshift(entry);
    if (this.db.securityEvents.length > 400) {
      this.db.securityEvents.length = 400;
    }
    this.scheduleSave();
    return entry;
  }

  public createScamReport(params: {
    reporterId: string;
    targetType: 'listing' | 'message' | 'user';
    targetId: string;
    reason: ScamReportReason;
    details: string;
  }): { ok: true; report: ScamReport } | { ok: false; error: string } {
    const reporter = this.findUserById(params.reporterId);
    if (!reporter) return { ok: false, error: 'Reporter account not found.' };

    const duplicate = this.db.scamReports.find(
      (r) =>
        r.reporterId === reporter.id &&
        r.targetType === params.targetType &&
        r.targetId === params.targetId &&
        r.status === 'open'
    );
    if (duplicate) {
      return { ok: false, error: 'You already submitted an active report for this item.' };
    }

    let targetTitle = '';
    let targetSellerId: string | undefined;
    let targetSellerName: string | undefined;

    if (params.targetType === 'listing') {
      const lst = this.getListing(params.targetId);
      if (!lst) return { ok: false, error: 'Listing not found.' };
      if (lst.sellerId === reporter.id) {
        return { ok: false, error: 'You cannot report your own listing.' };
      }
      targetTitle = lst.title;
      targetSellerId = lst.sellerId;
      targetSellerName = lst.sellerName;
    } else if (params.targetType === 'user') {
      const targetUser = this.findUserById(params.targetId);
      targetTitle = targetUser ? `@${targetUser.username}` : params.targetId;
      targetSellerId = params.targetId;
      targetSellerName = targetUser?.displayName;
    } else {
      targetTitle = `Thread ${params.targetId}`;
      const matchedMsg = this.db.messages.find((m) => m.threadId === params.targetId || m.id === params.targetId);
      if (matchedMsg) {
        targetTitle = matchedMsg.listingTitle;
        targetSellerId = matchedMsg.senderId === reporter.id ? matchedMsg.recipientId : matchedMsg.senderId;
        targetSellerName = matchedMsg.senderId === reporter.id ? matchedMsg.recipientName : matchedMsg.senderName;
      }
    }

    const now = Date.now();
    const report: ScamReport = {
      id: `rep-${crypto.randomUUID().slice(0, 8)}`,
      reporterId: reporter.id,
      reporterUid: reporter.firebaseUid,
      reporterName: reporter.displayName,
      reporterEmail: reporter.email,
      targetType: params.targetType,
      targetId: params.targetId,
      targetTitle: targetTitle.slice(0, 140),
      targetSellerId,
      targetSellerName,
      reason: params.reason,
      details: params.details.trim().slice(0, 1000),
      status: 'open',
      createdAt: now,
      updatedAt: now,
    };

    this.db.scamReports.unshift(report);
    if (this.db.scamReports.length > 500) {
      this.db.scamReports.length = 500;
    }

    this.recordSecurityEvent({
      userId: reporter.id,
      userEmail: reporter.email,
      kind: params.targetType === 'listing' ? 'listing' : 'message',
      severity: 'medium',
      blocked: false,
      reasons: [`User scam report (${params.reason}): ${targetTitle}`],
      excerpt: report.details || report.reason,
    });

    this.scheduleSave();
    return { ok: true, report };
  }

  public moderateListing(params: {
    listingId: string;
    action: 'suspend' | 'restore';
  }): { ok: true; listing: Listing } | { ok: false; error: string } {
    const listing = this.getListing(params.listingId);
    if (!listing) return { ok: false, error: 'Listing not found.' };
    listing.status = params.action === 'suspend' ? 'suspended' : 'active';
    this.indexListing(listing);
    this.scheduleSave();
    return { ok: true, listing };
  }

  public resolveScamReport(params: {
    reportId: string;
    action: 'resolve' | 'dismiss' | 'suspend_listing';
    adminEmail: string;
  }): { ok: true; report: ScamReport; updatedListing?: Listing } | { ok: false; error: string } {
    const report = this.db.scamReports.find((r) => r.id === params.reportId);
    if (!report) return { ok: false, error: 'Report not found.' };

    let updatedListing: Listing | undefined;
    if (params.action === 'suspend_listing' && report.targetType === 'listing') {
      const mod = this.moderateListing({ listingId: report.targetId, action: 'suspend' });
      if (mod.ok) updatedListing = mod.listing;
      report.status = 'resolved';
      report.actionTaken = 'Listing suspended from catalog';
    } else if (params.action === 'resolve') {
      report.status = 'resolved';
      report.actionTaken = 'Reviewed & resolved';
    } else {
      report.status = 'dismissed';
      report.actionTaken = 'Dismissed (no policy violation)';
    }

    report.reviewedBy = params.adminEmail;
    report.updatedAt = Date.now();
    this.scheduleSave();
    return { ok: true, report, updatedListing };
  }

  public createUserReminder(params: {
    userId: string;
    title: string;
    message: string;
    channel: NotificationChannel;
    sentBy: string;
    emailStatus?: EmailNotificationLogEntry['status'];
    smsStatus?: EmailNotificationLogEntry['status'];
  }): UserReminderMessage | null {
    const target = this.findUserById(params.userId);
    if (!target) return null;
    const reminder: UserReminderMessage = {
      id: `rem-${crypto.randomUUID().slice(0, 8)}`,
      userId: target.id,
      userUid: target.firebaseUid,
      userEmail: target.email,
      userName: target.displayName,
      title: params.title.trim().slice(0, 140),
      message: params.message.trim().slice(0, 1000),
      channel: params.channel,
      sentBy: params.sentBy,
      emailStatus: params.emailStatus,
      smsStatus: params.smsStatus,
      createdAt: Date.now(),
    };
    this.db.userReminders.unshift(reminder);
    if (this.db.userReminders.length > 500) {
      this.db.userReminders.length = 500;
    }
    this.scheduleSave();
    return reminder;
  }

  public getRemindersForUser(userId: string): UserReminderMessage[] {
    return this.db.userReminders.filter((r) => r.userId === userId).slice(0, 25);
  }

  public markReminderRead(reminderId: string, userId: string): UserReminderMessage | null {
    const reminder = this.db.userReminders.find(
      (r) => r.id === reminderId && r.userId === userId
    );
    if (!reminder) return null;
    if (!reminder.readAt) {
      reminder.readAt = Date.now();
      this.scheduleSave();
    }
    return reminder;
  }

  public resetAppData(keepAdminUserId?: string): {
    resetAt: number;
    preservedAdminId?: string;
    clearedCounts: {
      users: number;
      listings: number;
      orders: number;
    };
  } {
    const now = Date.now();
    const clearedCounts = {
      users: this.db.users.length,
      listings: this.db.listings.length,
      orders: this.db.orders.length,
    };
    const adminToKeep = keepAdminUserId ? this.findUserById(keepAdminUserId) : undefined;
    const preservedAdmin =
      adminToKeep && this.isDeveloperAdmin(adminToKeep)
        ? {
            ...adminToKeep,
            availablePayoutBalance: 0,
            totalWithdrawnToBank: 0,
            bankAccount: undefined,
            feedbackScore: 0,
            positivePercent: 100,
            itemsSold: 0,
            appOpenCount: 1,
            lastOpenedAt: now,
            lastLoginAt: now,
            lastSeenAt: now,
          }
        : undefined;

    const fresh = createEmptyDatabase();
    fresh.resetAt = now;
    if (preservedAdmin) {
      fresh.users.push(preservedAdmin);
      fresh.totalAppOpens = 1;
    }

    this.db = fresh;
    this.listingMap.clear();
    this.searchIndex.clear();
    this.pinAttemptTracker.clear();
    this.persistSync(this.db);

    try {
      const uploadDir = path.join(DATA_DIR, 'uploads');
      if (fs.existsSync(uploadDir)) {
        for (const f of fs.readdirSync(uploadDir)) {
          const full = path.join(uploadDir, f);
          if (fs.statSync(full).isFile()) {
            fs.unlinkSync(full);
          }
        }
      }
    } catch {
      // Ignore upload cleanup failure
    }

    return {
      resetAt: now,
      preservedAdminId: preservedAdmin?.id,
      clearedCounts,
    };
  }

  public getDeveloperOverview(
    firebaseDatabaseId: string,
    liveClients: LiveClientSession[] = []
  ): DeveloperOverviewSnapshot {
    const stationStats = new Map<string, { stationName: string; county: string; ordersCount: number; volume: number }>();
    for (const o of this.db.orders) {
      if (!o.pickupStationId) continue;
      const st = findPickupStationById(o.pickupStationId);
      const curr = stationStats.get(o.pickupStationId) || {
        stationName: o.pickupStationName || st?.name || o.pickupStationId,
        county: st?.county || o.shippingAddress?.state || 'Kenya',
        ordersCount: 0,
        volume: 0,
      };
      curr.ordersCount += 1;
      curr.volume = roundCents(curr.volume + o.total);
      stationStats.set(o.pickupStationId, curr);
    }

    const topStations = Array.from(stationStats.entries())
      .map(([stationId, data]) => ({ stationId, ...data }))
      .sort((a, b) => b.ordersCount - a.ordersCount || b.volume - a.volume)
      .slice(0, 12);

    const socketsByUserId = new Map<string, number>();
    const liveLoggedInIds = new Set<string>();
    let liveGuestVisitors = 0;
    for (const client of liveClients) {
      if (client.isLoggedIn && client.userId) {
        liveLoggedInIds.add(client.userId);
        socketsByUserId.set(client.userId, (socketsByUserId.get(client.userId) || 0) + 1);
      } else {
        liveGuestVisitors += 1;
      }
    }

    const ordersCountByUser = new Map<string, number>();
    const totalSpentByUser = new Map<string, number>();
    for (const o of this.db.orders) {
      ordersCountByUser.set(o.buyerId, (ordersCountByUser.get(o.buyerId) || 0) + 1);
      totalSpentByUser.set(o.buyerId, roundCents((totalSpentByUser.get(o.buyerId) || 0) + o.total));
    }

    const listingsCountByUser = new Map<string, number>();
    for (const l of this.db.listings) {
      listingsCountByUser.set(l.sellerId, (listingsCountByUser.get(l.sellerId) || 0) + 1);
    }

    const users: DeveloperUserRecord[] = this.db.users
      .map((u) => {
        const pub = this.toPublicUser(u);
        const activeSocketsCount = socketsByUserId.get(u.id) || 0;
        return {
          ...pub,
          appOpenCount: typeof u.appOpenCount === 'number' ? u.appOpenCount : 0,
          lastOpenedAt: u.lastOpenedAt,
          lastLoginAt: u.lastLoginAt,
          lastSeenAt: u.lastSeenAt,
          ordersCount: ordersCountByUser.get(u.id) || 0,
          listingsCount: listingsCountByUser.get(u.id) || 0,
          totalSpent: totalSpentByUser.get(u.id) || 0,
          isOnline: activeSocketsCount > 0,
          activeSocketsCount,
        };
      })
      .sort((a, b) => {
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
        return (b.lastSeenAt || b.lastOpenedAt || 0) - (a.lastSeenAt || a.lastOpenedAt || 0);
      });

    const listings = this.db.listings.slice(0, 120).map((l) => ({
      id: l.id,
      itemCode: l.itemCode,
      title: l.title,
      category: l.category,
      price: l.buyItNowPrice ?? l.currentBid,
      stock: l.stock,
      soldCount: l.soldCount,
      status: l.status,
      sellerId: l.sellerId,
      sellerName: l.sellerName,
      location: l.location,
      createdAt: l.createdAt,
    }));

    const recentOrders = this.db.orders.slice(0, 80).map((o) => ({
      id: o.id,
      buyerId: o.buyerId,
      buyerName: o.buyerName,
      sellerName: o.items[0]?.sellerName || 'Seller',
      total: o.total,
      tollFeeAmount: o.tollFeeAmount,
      tollFeeRate: o.tollFeeRate,
      paymentType: o.paymentType,
      paymentStatus: o.paymentStatus,
      escrowStatus: o.escrowStatus,
      status: o.status,
      pickupStationName: o.pickupStationName,
      dropOffStationName: o.dispatchInfo?.dropOffStationName,
      createdAt: o.createdAt,
    }));

    return {
      generatedAt: Date.now(),
      careEmail: CUSTOMER_CARE_EMAIL,
      database: {
        engine: 'Server JSON Store + Real-Time Cloud Firestore',
        storePath: 'data/emart-db.json',
        firebaseDatabaseId,
        totalUsers: this.db.users.length,
        totalAppOpens: this.db.totalAppOpens || 0,
        liveConnections: liveClients.length,
        liveLoggedInUsers: liveLoggedInIds.size,
        liveGuestVisitors,
        totalRemindersSent: this.db.userReminders.length,
        totalListings: this.db.listings.length,
        activeListings: this.db.listings.filter((l) => l.status === 'active').length,
        soldListings: this.db.listings.filter((l) => l.status === 'sold').length,
        suspendedListings: this.db.listings.filter((l) => l.status === 'suspended').length,
        totalOrders: this.db.orders.length,
        ordersInEscrow: this.db.orders.filter((o) => o.escrowStatus === 'HELD_IN_ESCROW').length,
        ordersReleased: this.db.orders.filter((o) => o.escrowStatus === 'RELEASED_TO_SELLER').length,
        ordersRefunded: this.db.orders.filter((o) => o.escrowStatus === 'REFUNDED').length,
        totalMessages: this.db.messages.length,
        totalOffers: this.db.offers.length,
        totalSupportTickets: this.db.supportTickets.length,
        openScamReports: this.db.scamReports.filter((r) => r.status === 'open').length,
        blockedSecurityEvents: this.db.securityEvents.filter((e) => e.blocked).length,
        stationsCount: PICKUP_STATIONS.length,
        countiesCount: getPickupCounties().length,
      },
      treasury: this.db.treasury,
      topStations,
      liveClients,
      users,
      listings,
      recentOrders,
      scamReports: this.db.scamReports.slice(0, 100),
      securityEvents: this.db.securityEvents.slice(0, 100),
      recentReminders: this.db.userReminders.slice(0, 60),
      recentNotifications: this.db.emailLogs.slice(0, 50),
      recentTickets: this.db.supportTickets.slice(0, 50),
    };
  }
}

export const store = new MarketplaceStore();
