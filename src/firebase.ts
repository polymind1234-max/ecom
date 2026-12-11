import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  inMemoryPersistence,
  indexedDBLocalPersistence,
  onAuthStateChanged,
  onIdTokenChanged,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import {
  getDownloadURL,
  getStorage,
  ref as storageRef,
  uploadBytesResumable,
} from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';
import type {
  BankWithdrawal,
  BidEntry,
  CartItem,
  CategoryId,
  ChatMessage,
  DeliveryMethod,
  EscrowStatus,
  FeedbackEntry,
  ItemCondition,
  Listing,
  ListingChoiceGroup,
  ListingFormat,
  ListingStatus,
  LogisticsMilestone,
  NotificationChannel,
  OfferEntry,
  Order,
  OrderPaymentStatus,
  OrderRequest,
  OrderRequestStatus,
  OrderStatus,
  OwnershipRecord,
  PaymentOptionType,
  ScamReport,
  SellerBankAccountMasked,
  ShopProfile,
  StoreCategory,
  StorefrontCampaign,
  StorefrontLayoutTheme,
  StorePromotion,
  SupportTicket,
  UserPublic,
  UserReminderMessage,
} from './types';

const resolvedFirebaseConfig = {
  ...firebaseConfig,
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || firebaseConfig.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || firebaseConfig.projectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfig.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseConfig.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || firebaseConfig.appId,
  firestoreDatabaseId:
    import.meta.env.VITE_FIREBASE_DATABASE_ID || firebaseConfig.firestoreDatabaseId,
};

const app = initializeApp(resolvedFirebaseConfig);
export const db = getFirestore(app, resolvedFirebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);
storage.maxUploadRetryTime = 3500;
storage.maxOperationRetryTime = 3500;
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const authPersistenceReady: Promise<void> = setPersistence(auth, indexedDBLocalPersistence)
  .catch(() => setPersistence(auth, browserLocalPersistence))
  .catch(() => setPersistence(auth, browserSessionPersistence))
  .catch(() => setPersistence(auth, inMemoryPersistence))
  .catch(() => undefined);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function buildErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = buildErrorInfo(error, operationType, path);
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function logFirestoreWarning(
  error: unknown,
  operationType: OperationType,
  path: string | null
): void {
  const errInfo = buildErrorInfo(error, operationType, path);
  console.warn('Firestore Sync Warning:', JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

const PENDING_GOOGLE_TERMS_KEY = 'ecom_pending_google_terms';

export function isEmbeddedIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export class FirebaseAuthUiError extends Error {
  public code: string;
  constructor(message: string, code = '') {
    super(message);
    this.name = 'FirebaseAuthUiError';
    this.code = code;
  }
}

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';

  switch (code) {
    case 'auth/unauthorized-domain':
      return `Domain "${host}" is not authorized in Firebase Authentication. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/popup-blocked':
      return isEmbeddedIframe()
        ? `Your browser blocked the Google sign-in popup inside the AI Studio preview frame. Allow popups for ${host} or open ecom in a new tab below.`
        : `Google sign-in popup was blocked by your browser for ${host}. Please allow popups for this site and try again.`;
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was cancelled before finishing. Please try again.';
    case 'auth/operation-not-allowed':
      return 'Google sign-in is not enabled in Firebase Console → Authentication → Sign-in method.';
    case 'auth/network-request-failed':
      return 'Network error contacting Google Sign-In. Check your connection or disable tracker blockers.';
    case 'auth/web-storage-unsupported':
      return 'Browser storage/cookies are blocked. Enable cookies or open ecom in a new tab to sign in.';
    case 'auth/invalid-api-key':
      return 'Firebase API key configuration is invalid or restricted for this domain.';
    default: {
      if (err instanceof Error && err.message) {
        return code ? `${err.message} (${code})` : err.message;
      }
      return 'Google sign-in could not be completed. Please try again.';
    }
  }
}

export async function signInWithGooglePopup(options?: {
  termsAccepted?: boolean;
}): Promise<{
  firebaseUser: FirebaseUser | null;
  idToken: string | null;
  redirected: boolean;
}> {
  await authPersistenceReady;
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const idToken = await result.user.getIdToken();
    return { firebaseUser: result.user, idToken, redirected: false };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment') &&
      !isEmbeddedIframe()
    ) {
      try {
        if (options?.termsAccepted) {
          window.sessionStorage.setItem(PENDING_GOOGLE_TERMS_KEY, '1');
        }
        await signInWithRedirect(auth, googleProvider);
        return { firebaseUser: null, idToken: null, redirected: true };
      } catch (redirectErr) {
        const redirectCode =
          typeof redirectErr === 'object' && redirectErr !== null && 'code' in redirectErr
            ? String((redirectErr as { code?: unknown }).code || '')
            : '';
        throw new FirebaseAuthUiError(formatFirebaseAuthError(redirectErr), redirectCode);
      }
    }
    throw new FirebaseAuthUiError(formatFirebaseAuthError(err), code);
  }
}

export async function readFirestoreTermsAcceptance(
  uid: string
): Promise<string | null> {
  const safeUid = normalizeId(uid);
  if (!safeUid || !auth.currentUser) return null;
  try {
    const snap = await getDoc(doc(db, 'users_private', safeUid));
    if (!snap.exists()) return null;
    const data = snap.data() as { termsAcceptedVersion?: unknown };
    return typeof data.termsAcceptedVersion === 'string' && data.termsAcceptedVersion.trim()
      ? data.termsAcceptedVersion.trim()
      : null;
  } catch {
    return null;
  }
}

export async function hydrateUserProfileFromFirestore(
  uid: string,
  baseUser: UserPublic
): Promise<UserPublic> {
  const safeUid = normalizeId(uid);
  if (!safeUid || !auth.currentUser) return baseUser;
  try {
    const [pubSnap, privSnap, sfSnap] = await Promise.all([
      getDoc(doc(db, 'users_public', safeUid)).catch(() => null),
      getDoc(doc(db, 'users_private', safeUid)).catch(() => null),
      getDoc(doc(db, 'storefronts', safeUid)).catch(() => null),
    ]);

    let merged: UserPublic = { ...baseUser, firebaseUid: safeUid };

    if (pubSnap && pubSnap.exists()) {
      const p = pubSnap.data() as Record<string, unknown>;
      const hasShopFields = typeof p.shopName === 'string' && p.shopName.trim().length > 0;
      const existingShop = merged.shopProfile;
      const nextShopProfile: ShopProfile | undefined =
        hasShopFields || existingShop
          ? {
              shopName:
                (typeof p.shopName === 'string' && p.shopName) ||
                existingShop?.shopName ||
                `${merged.displayName}'s Shop`,
              shopSlug:
                (typeof p.shopSlug === 'string' && p.shopSlug) || existingShop?.shopSlug || '',
              shopTagline:
                (typeof p.shopTagline === 'string' && p.shopTagline) ||
                existingShop?.shopTagline ||
                '',
              shopBio:
                (typeof p.shopBio === 'string' && p.shopBio) || existingShop?.shopBio || '',
              primaryCategory:
                ((p.primaryCategory === 'all' ? 'multi' : p.primaryCategory) as ShopProfile['primaryCategory']) ||
                existingShop?.primaryCategory ||
                'multi',
              shopPhone:
                (typeof p.shopPhone === 'string' && p.shopPhone) || existingShop?.shopPhone || '',
              shopWhatsapp:
                (typeof p.shopWhatsapp === 'string' && p.shopWhatsapp) ||
                existingShop?.shopWhatsapp ||
                '',
              shopEmail:
                (typeof p.shopEmail === 'string' && p.shopEmail) || existingShop?.shopEmail || '',
              shopAddress:
                (typeof p.shopAddress === 'string' && p.shopAddress) ||
                existingShop?.shopAddress ||
                '',
              pickupStationId:
                (typeof p.pickupStationId === 'string' && p.pickupStationId) ||
                existingShop?.pickupStationId,
              returnPolicy:
                (typeof p.returnPolicy === 'string' && p.returnPolicy) ||
                existingShop?.returnPolicy ||
                '',
              businessHours:
                (typeof p.businessHours === 'string' && p.businessHours) ||
                existingShop?.businessHours ||
                '',
              bannerUrl:
                (typeof p.bannerUrl === 'string' && p.bannerUrl) || existingShop?.bannerUrl,
              logoUrl:
                (typeof p.logoUrl === 'string' && p.logoUrl) || existingShop?.logoUrl,
              accentColor:
                (typeof p.accentColor === 'string' && p.accentColor) ||
                existingShop?.accentColor,
              followerCount:
                typeof p.followerCount === 'number'
                  ? p.followerCount
                  : existingShop?.followerCount,
              updatedAt: Date.now(),
            }
          : undefined;

      merged = {
        ...merged,
        displayName:
          (typeof p.displayName === 'string' && p.displayName.trim()) || merged.displayName,
        location: (typeof p.location === 'string' && p.location.trim()) || merged.location,
        memberSince:
          (typeof p.memberSince === 'string' && p.memberSince.trim()) || merged.memberSince,
        feedbackScore:
          typeof p.feedbackScore === 'number'
            ? Math.max(merged.feedbackScore, p.feedbackScore)
            : merged.feedbackScore,
        positivePercent:
          typeof p.positivePercent === 'number' ? p.positivePercent : merged.positivePercent,
        itemsSold:
          typeof p.itemsSold === 'number'
            ? Math.max(merged.itemsSold, p.itemsSold)
            : merged.itemsSold,
        ...(nextShopProfile ? { shopProfile: nextShopProfile } : {}),
      };
    }

    if (sfSnap && sfSnap.exists()) {
      const sf = sfSnap.data() as Record<string, unknown>;
      const prevSp: ShopProfile = merged.shopProfile || {
        shopName: typeof sf.shopName === 'string' ? sf.shopName : `${merged.displayName}'s Shop`,
        shopTagline: '',
        shopBio: '',
        primaryCategory: 'multi',
        shopPhone: '',
        shopWhatsapp: '',
        shopEmail: '',
        shopAddress: '',
        returnPolicy: '',
        businessHours: '',
        updatedAt: Date.now(),
      };
      merged.shopProfile = {
        ...prevSp,
        shopName: (typeof sf.shopName === 'string' && sf.shopName) || prevSp.shopName,
        shopSlug: (typeof sf.shopSlug === 'string' && sf.shopSlug) || prevSp.shopSlug,
        shopTagline: (typeof sf.shopTagline === 'string' && sf.shopTagline) || prevSp.shopTagline,
        shopBio: (typeof sf.shopBio === 'string' && sf.shopBio) || prevSp.shopBio,
        primaryCategory:
          ((sf.primaryCategory === 'all' ? 'multi' : sf.primaryCategory) as ShopProfile['primaryCategory']) ||
          prevSp.primaryCategory,
        shopPhone: (typeof sf.shopPhone === 'string' && sf.shopPhone) || prevSp.shopPhone,
        shopWhatsapp:
          (typeof sf.shopWhatsapp === 'string' && sf.shopWhatsapp) || prevSp.shopWhatsapp,
        shopEmail: (typeof sf.shopEmail === 'string' && sf.shopEmail) || prevSp.shopEmail,
        shopAddress: (typeof sf.shopAddress === 'string' && sf.shopAddress) || prevSp.shopAddress,
        pickupStationId:
          (typeof sf.pickupStationId === 'string' && sf.pickupStationId) ||
          prevSp.pickupStationId,
        returnPolicy:
          (typeof sf.returnPolicy === 'string' && sf.returnPolicy) || prevSp.returnPolicy,
        businessHours:
          (typeof sf.businessHours === 'string' && sf.businessHours) || prevSp.businessHours,
        bannerUrl: (typeof sf.bannerUrl === 'string' && sf.bannerUrl) || prevSp.bannerUrl,
        bannerPreset:
          (typeof sf.bannerPreset === 'string' && sf.bannerPreset) || prevSp.bannerPreset,
        logoUrl: (typeof sf.logoUrl === 'string' && sf.logoUrl) || prevSp.logoUrl,
        accentColor: (typeof sf.accentColor === 'string' && sf.accentColor) || prevSp.accentColor,
        heroHeadline:
          (typeof sf.heroHeadline === 'string' && sf.heroHeadline) || prevSp.heroHeadline,
        heroSubtitle:
          (typeof sf.heroSubtitle === 'string' && sf.heroSubtitle) || prevSp.heroSubtitle,
        announcementBar:
          (typeof sf.announcementBar === 'string' && sf.announcementBar) ||
          prevSp.announcementBar,
        layoutTheme: (sf.layoutTheme as StorefrontLayoutTheme) || prevSp.layoutTheme,
        storeCategories: Array.isArray(sf.storeCategories)
          ? (sf.storeCategories as StoreCategory[])
          : prevSp.storeCategories,
        featuredListingIds: Array.isArray(sf.featuredListingIds)
          ? (sf.featuredListingIds as string[])
          : prevSp.featuredListingIds,
        featuredSectionTitle:
          (typeof sf.featuredSectionTitle === 'string' && sf.featuredSectionTitle) ||
          prevSp.featuredSectionTitle,
        sectionOrder: Array.isArray(sf.sectionOrder)
          ? (sf.sectionOrder as ShopProfile['sectionOrder'])
          : prevSp.sectionOrder,
        promotions: Array.isArray(sf.promotions)
          ? (sf.promotions as StorePromotion[])
          : prevSp.promotions,
        campaigns: Array.isArray(sf.campaigns)
          ? (sf.campaigns as StorefrontCampaign[])
          : prevSp.campaigns,
        followerCount:
          typeof sf.followerCount === 'number' ? sf.followerCount : prevSp.followerCount,
      };
    }

    if (privSnap && privSnap.exists()) {
      const pr = privSnap.data() as Record<string, unknown>;
      merged = {
        ...merged,
        phone: (typeof pr.phone === 'string' && pr.phone) || merged.phone,
        whatsapp: (typeof pr.whatsapp === 'string' && pr.whatsapp) || merged.whatsapp,
        notificationChannel:
          (pr.notificationChannel as NotificationChannel) || merged.notificationChannel,
        pushNotificationsEnabled:
          typeof pr.pushNotificationsEnabled === 'boolean'
            ? pr.pushNotificationsEnabled
            : merged.pushNotificationsEnabled,
        termsAcceptedVersion:
          (typeof pr.termsAcceptedVersion === 'string' && pr.termsAcceptedVersion) ||
          merged.termsAcceptedVersion,
        termsAcceptedAt:
          typeof pr.termsAcceptedAt === 'number' ? pr.termsAcceptedAt : merged.termsAcceptedAt,
        availablePayoutBalance:
          typeof pr.availablePayoutBalance === 'number'
            ? Math.max(merged.availablePayoutBalance, pr.availablePayoutBalance)
            : merged.availablePayoutBalance,
        totalWithdrawnToBank:
          typeof pr.totalWithdrawnToBank === 'number'
            ? Math.max(merged.totalWithdrawnToBank, pr.totalWithdrawnToBank)
            : merged.totalWithdrawnToBank,
        bankAccountMasked:
          (pr.bankAccountMasked as SellerBankAccountMasked | undefined) ||
          merged.bankAccountMasked,
      };
    }

    return merged;
  } catch {
    return baseUser;
  }
}

export async function persistGoogleTermsInFirestore(
  termsVersion: string,
  user?: UserPublic
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const uid = normalizeId(fbUser.uid);
  if (!uid) return;
  const nowTs = Date.now();
  try {
    if (user) {
      await syncUserProfileToFirestore({
        ...user,
        firebaseUid: uid,
        termsAcceptedVersion: termsVersion,
        termsAcceptedAt: user.termsAcceptedAt || nowTs,
      });
    } else {
      await setDoc(
        doc(db, 'users_private', uid),
        {
          uid,
          email: (fbUser.email || 'member@ecom.local').trim().slice(0, 160),
          termsAcceptedVersion: termsVersion.trim().slice(0, 48),
          termsAcceptedAt: nowTs,
          lastLoginAt: nowTs,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch {
    // Best-effort direct Firestore write
  }
}

export async function consumeGoogleRedirectResult(): Promise<{
  firebaseUser: FirebaseUser;
  idToken: string;
  termsAccepted: boolean;
} | null> {
  await authPersistenceReady;
  let termsAccepted = false;
  try {
    termsAccepted = window.sessionStorage.getItem(PENDING_GOOGLE_TERMS_KEY) === '1';
  } catch {
    termsAccepted = false;
  }
  try {
    const result = await getRedirectResult(auth);
    if (!result?.user) return null;
    try {
      window.sessionStorage.removeItem(PENDING_GOOGLE_TERMS_KEY);
    } catch {
      // Ignore storage cleanup error
    }
    const idToken = await result.user.getIdToken();
    return { firebaseUser: result.user, idToken, termsAccepted };
  } catch (err) {
    try {
      window.sessionStorage.removeItem(PENDING_GOOGLE_TERMS_KEY);
    } catch {
      // Ignore
    }
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function getCurrentFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  await authPersistenceReady;
  if (!auth.currentUser) return null;
  try {
    return await auth.currentUser.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export async function ensureFirebaseEmailSession(
  email: string,
  password: string,
  mode: 'login' | 'register'
): Promise<string | null> {
  try {
    await authPersistenceReady;
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) return null;
    if (mode === 'register') {
      try {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        return await cred.user.getIdToken();
      } catch {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        return await cred.user.getIdToken();
      }
    }
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
    return await cred.user.getIdToken();
  } catch {
    return null;
  }
}

export async function signOutFirebase(): Promise<void> {
  try {
    window.sessionStorage.removeItem(PENDING_GOOGLE_TERMS_KEY);
  } catch {
    // Ignore
  }
  await signOut(auth);
}

export function subscribeFirebaseAuth(
  cb: (fbUser: FirebaseUser | null) => void
): () => void {
  return onAuthStateChanged(auth, cb);
}

export function subscribeFirebaseIdToken(
  cb: (fbUser: FirebaseUser | null) => void
): () => void {
  return onIdTokenChanged(auth, cb);
}

function normalizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function toMillis(val: unknown, fallback = Date.now()): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return fallback;
}

let storageBypassUntil = 0;

export async function uploadMediaToFirebaseStorage(
  blob: Blob,
  folder: 'listings' | 'orders',
  filename?: string
): Promise<{ ok: true; url: string; kind: 'image' | 'video' } | { ok: false }> {
  const fbUser = auth.currentUser;
  if (!fbUser || !resolvedFirebaseConfig.storageBucket) return { ok: false };
  if (Date.now() < storageBypassUntil) return { ok: false };

  const mime = (blob.type || 'image/jpeg').split(';')[0].trim().toLowerCase();
  const isVideo = mime.startsWith('video/');
  const timeoutMs = isVideo ? 8000 : 3500;

  try {
    const uid = normalizeId(fbUser.uid);
    const ext =
      mime === 'image/png'
        ? 'png'
        : mime === 'image/webp'
        ? 'webp'
        : mime === 'video/mp4'
        ? 'mp4'
        : mime === 'video/webm'
        ? 'webm'
        : mime === 'video/quicktime'
        ? 'mov'
        : 'jpg';
    const baseName =
      (filename || 'media').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'media';
    const objectPath = `${folder}/${uid}/${Date.now()}-${baseName}.${ext}`;
    const fileRef = storageRef(storage, objectPath);
    const uploadTask = uploadBytesResumable(fileRef, blob, {
      contentType: mime || 'image/jpeg',
    });

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        storageBypassUntil = Date.now() + 10 * 60 * 1000;
        try {
          uploadTask.cancel();
        } catch {
          // Ignore cancel error
        }
        reject(new Error('Storage upload timed out'));
      }, timeoutMs);

      uploadTask.on(
        'state_changed',
        undefined,
        (err) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          storageBypassUntil = Date.now() + 10 * 60 * 1000;
          reject(err);
        },
        () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve();
        }
      );
    });

    const url = await Promise.race([
      getDownloadURL(fileRef),
      new Promise<never>((_, reject) =>
        window.setTimeout(() => reject(new Error('Storage URL timed out')), 3000)
      ),
    ]);
    return { ok: true, url, kind: isVideo ? 'video' : 'image' };
  } catch {
    storageBypassUntil = Date.now() + 10 * 60 * 1000;
    return { ok: false };
  }
}

function sanitizeBankAccountMasked(
  bank?: SellerBankAccountMasked
): Record<string, unknown> | undefined {
  if (!bank || !bank.bankName || !bank.accountLast4) return undefined;
  const out: Record<string, unknown> = {
    bankName: bank.bankName.trim().slice(0, 120),
    bankCountry: (bank.bankCountry || 'Kenya').trim().slice(0, 80),
    currency: bank.currency === 'USD' ? 'USD' : 'KES',
    accountHolderName: (bank.accountHolderName || 'Seller').trim().slice(0, 100),
    accountLast4: bank.accountLast4.trim().slice(-4),
    updatedAt: typeof bank.updatedAt === 'number' ? bank.updatedAt : Date.now(),
  };
  if (bank.branchOrSwiftCode) {
    out.branchOrSwiftCode = bank.branchOrSwiftCode.trim().slice(0, 32);
  }
  if (bank.accountType) {
    out.accountType = bank.accountType;
  }
  return out;
}

export async function syncUserProfileToFirestore(user: UserPublic): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;

  const uid = normalizeId(fbUser.uid);
  const publicPath = `users_public/${uid}`;
  const privatePath = `users_private/${uid}`;
  const channel: NotificationChannel = user.notificationChannel || 'both';

  try {
    const publicPayload: Record<string, unknown> = {
      uid,
      userId: normalizeId(user.id),
      username: (user.username || '').trim().slice(0, 80),
      displayName: (user.displayName || 'Member').trim().slice(0, 80),
      location: (user.location || '').trim().slice(0, 120),
      memberSince: (user.memberSince || '').trim().slice(0, 40),
      feedbackScore: Math.max(0, Number(user.feedbackScore || 0)),
      positivePercent: Math.min(100, Math.max(0, Number(user.positivePercent ?? 100))),
      itemsSold: Math.max(0, Number(user.itemsSold || 0)),
      updatedAt: serverTimestamp(),
    };
    if (user.shopProfile) {
      const sp = user.shopProfile;
      if (sp.shopName) publicPayload.shopName = sp.shopName.trim().slice(0, 80);
      if (sp.shopSlug) publicPayload.shopSlug = sp.shopSlug.trim().slice(0, 48);
      if (sp.shopTagline) publicPayload.shopTagline = sp.shopTagline.trim().slice(0, 160);
      if (sp.shopBio) publicPayload.shopBio = sp.shopBio.trim().slice(0, 800);
      if (sp.primaryCategory) publicPayload.primaryCategory = sp.primaryCategory.slice(0, 40);
      if (sp.shopPhone) publicPayload.shopPhone = sp.shopPhone.trim().slice(0, 32);
      if (sp.shopWhatsapp) publicPayload.shopWhatsapp = sp.shopWhatsapp.trim().slice(0, 32);
      if (sp.shopEmail) publicPayload.shopEmail = sp.shopEmail.trim().slice(0, 160);
      if (sp.shopAddress) publicPayload.shopAddress = sp.shopAddress.trim().slice(0, 200);
      if (sp.pickupStationId) publicPayload.pickupStationId = sp.pickupStationId.trim().slice(0, 64);
      if (sp.returnPolicy) publicPayload.returnPolicy = sp.returnPolicy.trim().slice(0, 240);
      if (sp.businessHours) publicPayload.businessHours = sp.businessHours.trim().slice(0, 120);
      if (sp.bannerUrl && !sp.bannerUrl.startsWith('data:')) {
        publicPayload.bannerUrl = sp.bannerUrl.trim().slice(0, 600);
      }
      if (sp.logoUrl && !sp.logoUrl.startsWith('data:')) {
        publicPayload.logoUrl = sp.logoUrl.trim().slice(0, 600);
      }
      if (sp.accentColor) publicPayload.accentColor = sp.accentColor.trim().slice(0, 16);
      if (typeof sp.followerCount === 'number' && Number.isFinite(sp.followerCount)) {
        publicPayload.followerCount = Math.max(0, Math.floor(sp.followerCount));
      }
    }
    await setDoc(doc(db, 'users_public', uid), publicPayload, { merge: true });
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, publicPath);
  }

  if (user.shopProfile) {
    void syncStorefrontToFirestore(user);
  }

  try {
    const cleanEmail = (user.email || fbUser.email || 'member@ecom.local').trim().slice(0, 160);
    const privatePayload: Record<string, unknown> = {
      uid,
      userId: normalizeId(user.id),
      email: cleanEmail.length >= 3 ? cleanEmail : 'member@ecom.local',
      phone: (user.phone || '').trim().slice(0, 32),
      whatsapp: (user.whatsapp || '').trim().slice(0, 32),
      notificationChannel: channel,
      updatedAt: serverTimestamp(),
    };
    if (typeof user.pushNotificationsEnabled === 'boolean') {
      privatePayload.pushNotificationsEnabled = user.pushNotificationsEnabled;
    }
    if (user.termsAcceptedVersion) {
      privatePayload.termsAcceptedVersion = user.termsAcceptedVersion.trim().slice(0, 48);
    }
    if (typeof user.termsAcceptedAt === 'number' && Number.isFinite(user.termsAcceptedAt)) {
      privatePayload.termsAcceptedAt = Math.max(0, Math.floor(user.termsAcceptedAt));
    }
    if (
      typeof user.availablePayoutBalance === 'number' &&
      Number.isFinite(user.availablePayoutBalance)
    ) {
      privatePayload.availablePayoutBalance = Math.max(0, user.availablePayoutBalance);
    }
    if (
      typeof user.totalWithdrawnToBank === 'number' &&
      Number.isFinite(user.totalWithdrawnToBank)
    ) {
      privatePayload.totalWithdrawnToBank = Math.max(0, user.totalWithdrawnToBank);
    }
    const cleanBank = sanitizeBankAccountMasked(user.bankAccountMasked);
    if (cleanBank) {
      privatePayload.bankAccountMasked = cleanBank;
    }
    if (typeof user.appOpenCount === 'number' && Number.isFinite(user.appOpenCount)) {
      privatePayload.appOpenCount = Math.max(0, Math.floor(user.appOpenCount));
    }
    if (typeof user.lastOpenedAt === 'number' && Number.isFinite(user.lastOpenedAt)) {
      privatePayload.lastOpenedAt = Math.max(0, Math.floor(user.lastOpenedAt));
    }
    if (typeof user.lastLoginAt === 'number' && Number.isFinite(user.lastLoginAt)) {
      privatePayload.lastLoginAt = Math.max(0, Math.floor(user.lastLoginAt));
    }
    if (typeof user.lastSeenAt === 'number' && Number.isFinite(user.lastSeenAt)) {
      privatePayload.lastSeenAt = Math.max(0, Math.floor(user.lastSeenAt));
    }
    await setDoc(doc(db, 'users_private', uid), privatePayload, { merge: true });
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, privatePath);
  }
}

export async function syncStorefrontToFirestore(user: UserPublic): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !user.shopProfile) return;
  const uid = normalizeId(fbUser.uid);
  const sp = user.shopProfile;
  const docPath = `storefronts/${uid}`;

  try {
    const cleanShopName = (sp.shopName || `${user.displayName}'s Shop`).trim().slice(0, 80);
    const payload: Record<string, unknown> = {
      sellerUid: uid,
      sellerId: normalizeId(user.id),
      shopName: cleanShopName.length >= 2 ? cleanShopName : 'ecom Shop',
      updatedAt: serverTimestamp(),
    };
    if (sp.shopSlug) payload.shopSlug = sp.shopSlug.trim().slice(0, 48);
    if (sp.shopTagline) payload.shopTagline = sp.shopTagline.trim().slice(0, 160);
    if (sp.shopBio) payload.shopBio = sp.shopBio.trim().slice(0, 800);
    if (sp.primaryCategory) payload.primaryCategory = sp.primaryCategory.slice(0, 40);
    if (sp.shopPhone) payload.shopPhone = sp.shopPhone.trim().slice(0, 32);
    if (sp.shopWhatsapp) payload.shopWhatsapp = sp.shopWhatsapp.trim().slice(0, 32);
    if (sp.shopEmail) payload.shopEmail = sp.shopEmail.trim().slice(0, 160);
    if (sp.shopAddress) payload.shopAddress = sp.shopAddress.trim().slice(0, 200);
    if (sp.pickupStationId) payload.pickupStationId = sp.pickupStationId.trim().slice(0, 64);
    if (sp.returnPolicy) payload.returnPolicy = sp.returnPolicy.trim().slice(0, 240);
    if (sp.businessHours) payload.businessHours = sp.businessHours.trim().slice(0, 120);
    if (sp.bannerUrl && !sp.bannerUrl.startsWith('data:')) {
      payload.bannerUrl = sp.bannerUrl.trim().slice(0, 600);
    }
    if (sp.bannerPreset) payload.bannerPreset = sp.bannerPreset.trim().slice(0, 60);
    if (sp.logoUrl && !sp.logoUrl.startsWith('data:')) {
      payload.logoUrl = sp.logoUrl.trim().slice(0, 600);
    }
    if (sp.accentColor) payload.accentColor = sp.accentColor.trim().slice(0, 16);
    if (sp.heroHeadline) payload.heroHeadline = sp.heroHeadline.trim().slice(0, 140);
    if (sp.heroSubtitle) payload.heroSubtitle = sp.heroSubtitle.trim().slice(0, 260);
    if (sp.announcementBar) payload.announcementBar = sp.announcementBar.trim().slice(0, 160);
    if (sp.layoutTheme) payload.layoutTheme = sp.layoutTheme;
    if (Array.isArray(sp.storeCategories)) {
      payload.storeCategories = sp.storeCategories.slice(0, 12).map((c, idx) => ({
        id: String(c.id || `cat-${idx + 1}`).slice(0, 40),
        name: String(c.name || '').slice(0, 48),
        description: c.description ? String(c.description).slice(0, 140) : '',
        sortOrder: typeof c.sortOrder === 'number' ? c.sortOrder : idx,
      }));
    }
    if (Array.isArray(sp.featuredListingIds)) {
      payload.featuredListingIds = sp.featuredListingIds
        .filter((id) => typeof id === 'string')
        .slice(0, 8)
        .map((id) => id.slice(0, 64));
    }
    if (sp.featuredSectionTitle) {
      payload.featuredSectionTitle = sp.featuredSectionTitle.trim().slice(0, 80);
    }
    if (Array.isArray(sp.sectionOrder)) {
      payload.sectionOrder = sp.sectionOrder.slice(0, 6);
    }
    if (Array.isArray(sp.promotions)) {
      payload.promotions = sp.promotions.slice(0, 12);
    }
    if (Array.isArray(sp.campaigns)) {
      payload.campaigns = sp.campaigns.slice(0, 15);
    }
    if (typeof sp.followerCount === 'number' && Number.isFinite(sp.followerCount)) {
      payload.followerCount = Math.max(0, Math.floor(sp.followerCount));
    }

    await setDoc(doc(db, 'storefronts', uid), payload, { merge: true });
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, docPath);
  }
}

export async function toggleShopFollowInFirestore(params: {
  sellerFirebaseUid?: string;
  followerId: string;
  followerName: string;
  isFollowing: boolean;
}): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !params.sellerFirebaseUid) return;
  const sellerUid = normalizeId(params.sellerFirebaseUid);
  const followerUid = normalizeId(fbUser.uid);
  if (!sellerUid || !followerUid || sellerUid === followerUid) return;

  const docPath = `storefronts/${sellerUid}/followers/${followerUid}`;
  const docRef = doc(db, 'storefronts', sellerUid, 'followers', followerUid);
  try {
    if (params.isFollowing) {
      await setDoc(docRef, {
        sellerUid,
        followerUid,
        followerId: normalizeId(params.followerId),
        followerName: (params.followerName || 'Member').trim().slice(0, 80),
        createdAt: serverTimestamp(),
      });
    } else {
      await deleteDoc(docRef);
    }
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, docPath);
  }
}

export async function syncUserPrivateStateToFirestore(params: {
  email?: string;
  userId?: string;
  cartItems?: CartItem[];
  recentlyViewedIds?: string[];
  termsAcceptedVersion?: string;
  termsAcceptedAt?: number;
  pushNotificationsEnabled?: boolean;
  availablePayoutBalance?: number;
  totalWithdrawnToBank?: number;
  bankAccountMasked?: SellerBankAccountMasked;
}): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const uid = normalizeId(fbUser.uid);
  const docPath = `users_private/${uid}`;
  const docRef = doc(db, 'users_private', uid);

  try {
    const patch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (params.userId) patch.userId = normalizeId(params.userId);
    if (params.cartItems !== undefined) {
      patch.cartItems = params.cartItems
        .filter((i) => i && typeof i.listingId === 'string')
        .slice(0, 50)
        .map((i) => {
          const entry: Record<string, unknown> = {
            listingId: normalizeId(i.listingId) || i.listingId.slice(0, 128),
            quantity: Math.max(1, Math.min(99, Math.floor(i.quantity || 1))),
          };
          if (i.selectedChoices && Object.keys(i.selectedChoices).length > 0) {
            entry.selectedChoices = i.selectedChoices;
          }
          return entry;
        });
    }
    if (params.recentlyViewedIds !== undefined) {
      patch.recentlyViewedIds = params.recentlyViewedIds
        .filter((id) => typeof id === 'string' && id.length > 0)
        .slice(0, 16)
        .map((id) => id.slice(0, 128));
    }
    if (params.termsAcceptedVersion) {
      patch.termsAcceptedVersion = params.termsAcceptedVersion.trim().slice(0, 48);
    }
    if (typeof params.termsAcceptedAt === 'number' && Number.isFinite(params.termsAcceptedAt)) {
      patch.termsAcceptedAt = Math.max(0, Math.floor(params.termsAcceptedAt));
    }
    if (typeof params.pushNotificationsEnabled === 'boolean') {
      patch.pushNotificationsEnabled = params.pushNotificationsEnabled;
    }
    if (
      typeof params.availablePayoutBalance === 'number' &&
      Number.isFinite(params.availablePayoutBalance)
    ) {
      patch.availablePayoutBalance = Math.max(0, params.availablePayoutBalance);
    }
    if (
      typeof params.totalWithdrawnToBank === 'number' &&
      Number.isFinite(params.totalWithdrawnToBank)
    ) {
      patch.totalWithdrawnToBank = Math.max(0, params.totalWithdrawnToBank);
    }
    const cleanBank = sanitizeBankAccountMasked(params.bankAccountMasked);
    if (cleanBank) {
      patch.bankAccountMasked = cleanBank;
    }

    const snap = await getDoc(docRef);
    if (snap.exists()) {
      await updateDoc(docRef, patch);
    } else {
      const cleanEmail = (params.email || fbUser.email || 'member@ecom.local').trim().slice(0, 160);
      await setDoc(docRef, {
        uid,
        email: cleanEmail.length >= 3 ? cleanEmail : 'member@ecom.local',
        ...patch,
      });
    }
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, docPath);
  }
}

export async function syncListingToFirestore(listing: Listing): Promise<boolean> {
  const fbUser = auth.currentUser;
  if (!fbUser) return false;
  const safeId = normalizeId(listing.id);
  if (!safeId) return false;
  const docPath = `listings/${safeId}`;
  const docRef = doc(db, 'listings', safeId);
  const myUid = normalizeId(fbUser.uid);

  try {
    const snap = await getDoc(docRef);
    const priceVal = Math.max(1, listing.buyItNowPrice ?? listing.currentBid ?? 1);
    const rawSellerName = (listing.sellerName || fbUser.displayName || 'Seller').trim();
    const safeSellerName =
      rawSellerName.length >= 2 ? rawSellerName.slice(0, 80) : `${rawSellerName || 'Seller'} Shop`.slice(0, 80);
    const cleanSpecifics: Record<string, string> = {};
    if (listing.specifics && typeof listing.specifics === 'object') {
      for (const [k, v] of Object.entries(listing.specifics).slice(0, 20)) {
        const ck = String(k || '').trim().slice(0, 40);
        const cv = String(v || '').trim().slice(0, 120);
        if (ck && cv) cleanSpecifics[ck] = cv;
      }
    }
    const safeImages = Array.isArray(listing.images)
      ? listing.images
          .filter((img) => typeof img === 'string' && !img.startsWith('data:'))
          .slice(0, 8)
      : [];
    const safeWatchers = Array.isArray(listing.watcherIds)
      ? listing.watcherIds.filter((id) => typeof id === 'string').slice(0, 500)
      : [];
    const safeChoices = Array.isArray(listing.choices)
      ? listing.choices
          .filter((c) => c && typeof c.name === 'string' && Array.isArray(c.options))
          .slice(0, 12)
          .map((c) => ({
            name: c.name.trim().slice(0, 60),
            options: c.options.filter((o) => typeof o === 'string').slice(0, 20),
          }))
      : [];
    const safeBids = Array.isArray(listing.bids)
      ? listing.bids.slice(0, 100).map((b) => ({
          id: String(b.id || '').slice(0, 64),
          listingId: safeId,
          bidderId: String(b.bidderId || '').slice(0, 128),
          bidderName: String(b.bidderName || 'Bidder').slice(0, 80),
          amount: Math.max(1, Number(b.amount || 1)),
          isAutoBid: Boolean(b.isAutoBid),
          createdAt: Number(b.createdAt || Date.now()),
        }))
      : [];

    if (snap.exists()) {
      const existingData = snap.data() as {
        sellerUid?: string;
        watcherIds?: string[];
        currentBid?: number;
        bidCount?: number;
        stock?: number;
        status?: string;
      };
      if (existingData.sellerUid && existingData.sellerUid !== myUid) {
        const existingWatchers = Array.isArray(existingData.watcherIds)
          ? existingData.watcherIds
          : [];
        const watchersChanged = existingWatchers.join('|') !== safeWatchers.join('|');
        const bidOrStockChanged =
          existingData.currentBid !== listing.currentBid ||
          existingData.bidCount !== listing.bidCount ||
          existingData.stock !== listing.stock ||
          existingData.status !== listing.status;

        if (watchersChanged && !bidOrStockChanged) {
          await updateDoc(docRef, {
            watcherIds: safeWatchers,
            updatedAt: serverTimestamp(),
          });
        } else if (bidOrStockChanged && existingData.status === 'active') {
          const buyerUpdate: Record<string, unknown> = {
            currentBid: Math.max(0, listing.currentBid || priceVal),
            bidCount: Math.max(0, listing.bidCount || 0),
            bids: safeBids,
            status: listing.status,
            stock: Math.max(0, listing.stock),
            soldCount: Math.max(0, listing.soldCount || 0),
            updatedAt: serverTimestamp(),
          };
          if (listing.highBidderId) {
            buyerUpdate.highBidderId = listing.highBidderId.slice(0, 128);
          }
          if (listing.highBidderName) {
            buyerUpdate.highBidderName = listing.highBidderName.slice(0, 80);
          }
          await updateDoc(docRef, buyerUpdate);
        }
        return true;
      }

      const updatePayload: Record<string, unknown> = {
        sellerName: safeSellerName,
        returnsPolicy: (listing.returnsPolicy || 'Held safely until delivery').slice(0, 240),
        title: listing.title.trim().slice(0, 160),
        subtitle: (listing.subtitle || '').slice(0, 200),
        description: (listing.description || '').slice(0, 4000),
        category: listing.category,
        condition: listing.condition,
        acceptsOffers: Boolean(listing.acceptsOffers),
        allowsLocalPickup: Boolean(listing.allowsLocalPickup),
        deliveryMethods: (listing.deliveryMethods || []).slice(0, 6),
        pickupCity: (listing.pickupCity || '').slice(0, 120),
        location: (listing.location || '').slice(0, 120),
        price: priceVal,
        startingBid: Math.max(0, listing.startingBid || priceVal),
        currentBid: Math.max(0, listing.currentBid || priceVal),
        buyItNowPrice: Math.max(0, listing.buyItNowPrice ?? priceVal),
        bidCount: Math.max(0, listing.bidCount || 0),
        watcherIds: safeWatchers,
        choices: safeChoices,
        specifics: cleanSpecifics,
        bids: safeBids,
        stock: Math.max(0, listing.stock),
        soldCount: Math.max(0, listing.soldCount || 0),
        shippingCost: Math.max(0, listing.shippingCost || 0),
        shippingService: (listing.shippingService || '').slice(0, 200),
        images: safeImages,
        endsAt: Math.max(0, listing.endsAt || Date.now()),
        status: listing.status,
        updatedAt: serverTimestamp(),
      };
      if (listing.sellerShopName) {
        updatePayload.sellerShopName = listing.sellerShopName.trim().slice(0, 80);
      }
      if (listing.sellerShopTagline) {
        updatePayload.sellerShopTagline = listing.sellerShopTagline.trim().slice(0, 160);
      }
      if (listing.sellerPhone) updatePayload.sellerPhone = listing.sellerPhone.trim().slice(0, 32);
      if (listing.sellerWhatsapp) {
        updatePayload.sellerWhatsapp = listing.sellerWhatsapp.trim().slice(0, 32);
      }
      if (listing.sellerEmail) updatePayload.sellerEmail = listing.sellerEmail.trim().slice(0, 160);
      if (listing.highBidderId) {
        updatePayload.highBidderId = listing.highBidderId.slice(0, 128);
      }
      if (listing.highBidderName) {
        updatePayload.highBidderName = listing.highBidderName.slice(0, 80);
      }
      if (listing.videoUrl && !listing.videoUrl.startsWith('data:')) {
        updatePayload.videoUrl = listing.videoUrl.slice(0, 600);
      }
      if (listing.identifiers?.upc) updatePayload.upc = listing.identifiers.upc.slice(0, 32);
      if (listing.identifiers?.ean) updatePayload.ean = listing.identifiers.ean.slice(0, 32);
      if (listing.identifiers?.isbn) updatePayload.isbn = listing.identifiers.isbn.slice(0, 32);
      if (listing.storeCategoryId) {
        updatePayload.storeCategoryId = listing.storeCategoryId.slice(0, 48);
      }
      if (typeof listing.isPromoted === 'boolean') {
        updatePayload.isPromoted = listing.isPromoted;
      }
      if (typeof listing.promotedAdRate === 'number' && Number.isFinite(listing.promotedAdRate)) {
        updatePayload.promotedAdRate = Math.max(0, Math.min(15, Math.round(listing.promotedAdRate)));
      }
      await updateDoc(docRef, updatePayload);
      return true;
    } else {
      const createPayload: Record<string, unknown> = {
        id: safeId,
        sellerUid: myUid,
        sellerId: normalizeId(listing.sellerId),
        sellerName: safeSellerName,
        returnsPolicy: (listing.returnsPolicy || 'Held safely until delivery').slice(0, 240),
        title: listing.title.trim().slice(0, 160),
        subtitle: (listing.subtitle || '').slice(0, 200),
        description: (listing.description || '').slice(0, 4000),
        category: listing.category,
        condition: listing.condition,
        format: listing.format,
        acceptsOffers: Boolean(listing.acceptsOffers),
        allowsLocalPickup: Boolean(listing.allowsLocalPickup),
        deliveryMethods: (listing.deliveryMethods || []).slice(0, 6),
        pickupCity: (listing.pickupCity || '').slice(0, 120),
        location: (listing.location || '').slice(0, 120),
        price: priceVal,
        startingBid: Math.max(0, listing.startingBid || priceVal),
        currentBid: Math.max(0, listing.currentBid || priceVal),
        buyItNowPrice: Math.max(0, listing.buyItNowPrice ?? priceVal),
        bidCount: Math.max(0, listing.bidCount || 0),
        watcherIds: safeWatchers,
        choices: safeChoices,
        specifics: cleanSpecifics,
        bids: safeBids,
        stock: Math.max(0, listing.stock),
        soldCount: Math.max(0, listing.soldCount || 0),
        shippingCost: Math.max(0, listing.shippingCost || 0),
        shippingService: (listing.shippingService || '').slice(0, 200),
        images: safeImages,
        endsAt: Math.max(0, listing.endsAt || Date.now()),
        status: listing.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (listing.sellerShopName) {
        createPayload.sellerShopName = listing.sellerShopName.trim().slice(0, 80);
      }
      if (listing.sellerShopTagline) {
        createPayload.sellerShopTagline = listing.sellerShopTagline.trim().slice(0, 160);
      }
      if (listing.sellerPhone) createPayload.sellerPhone = listing.sellerPhone.trim().slice(0, 32);
      if (listing.sellerWhatsapp) {
        createPayload.sellerWhatsapp = listing.sellerWhatsapp.trim().slice(0, 32);
      }
      if (listing.sellerEmail) createPayload.sellerEmail = listing.sellerEmail.trim().slice(0, 160);
      if (listing.highBidderId) {
        createPayload.highBidderId = listing.highBidderId.slice(0, 128);
      }
      if (listing.highBidderName) {
        createPayload.highBidderName = listing.highBidderName.slice(0, 80);
      }
      if (listing.videoUrl && !listing.videoUrl.startsWith('data:')) {
        createPayload.videoUrl = listing.videoUrl.slice(0, 600);
      }
      if (listing.itemCode) createPayload.itemCode = listing.itemCode.slice(0, 32);
      if (listing.identifiers?.upc) createPayload.upc = listing.identifiers.upc.slice(0, 32);
      if (listing.identifiers?.ean) createPayload.ean = listing.identifiers.ean.slice(0, 32);
      if (listing.identifiers?.isbn) createPayload.isbn = listing.identifiers.isbn.slice(0, 32);
      if (listing.storeCategoryId) {
        createPayload.storeCategoryId = listing.storeCategoryId.slice(0, 48);
      }
      if (typeof listing.isPromoted === 'boolean') {
        createPayload.isPromoted = listing.isPromoted;
      }
      if (typeof listing.promotedAdRate === 'number' && Number.isFinite(listing.promotedAdRate)) {
        createPayload.promotedAdRate = Math.max(0, Math.min(15, Math.round(listing.promotedAdRate)));
      }
      await setDoc(docRef, createPayload);
      return true;
    }
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, docPath);
    return false;
  }
}

export async function deleteListingFromFirestore(listingId: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeId = normalizeId(listingId);
  if (!safeId) return;
  try {
    await deleteDoc(doc(db, 'listings', safeId));
  } catch (error) {
    logFirestoreWarning(error, OperationType.DELETE, `listings/${safeId}`);
  }
}

export async function syncOrderToFirestore(order: Order, sellerUidOverride?: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const primaryItem = order.items[0];
  if (!primaryItem) return;
  const safeOrderId = normalizeId(order.id);
  const safeListingId = normalizeId(primaryItem.listingId);
  if (!safeOrderId || !safeListingId) return;

  const docPath = `orders/${safeOrderId}`;
  const docRef = doc(db, 'orders', safeOrderId);
  const myUid = normalizeId(fbUser.uid);

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const existingData = snap.data() as {
        buyerUid?: string;
        sellerUid?: string;
        escrowStatus?: string;
      };
      if (existingData.escrowStatus === 'RELEASED_TO_SELLER' || existingData.escrowStatus === 'REFUNDED') {
        return;
      }
      if (existingData.sellerUid === myUid) {
        const sellerUpdate: Record<string, unknown> = {
          status: order.status,
          updatedAt: serverTimestamp(),
        };
        if (order.dispatchInfo?.dropOffStationId) {
          sellerUpdate.dropOffStationId = order.dispatchInfo.dropOffStationId.slice(0, 64);
        }
        if (order.dispatchInfo?.dropOffStationCode) {
          sellerUpdate.dropOffStationCode = order.dispatchInfo.dropOffStationCode.slice(0, 32);
        }
        if (order.dispatchInfo?.dropOffStationName) {
          sellerUpdate.dropOffStationName = order.dispatchInfo.dropOffStationName.slice(0, 120);
        }
        if (order.dispatchInfo?.dropOffStationAddress) {
          sellerUpdate.dropOffStationAddress = order.dispatchInfo.dropOffStationAddress.slice(0, 240);
        }
        if (order.dispatchInfo?.courierReceiptRef) {
          sellerUpdate.courierReceiptRef = order.dispatchInfo.courierReceiptRef.slice(0, 64);
        }
        if (order.dispatchInfo?.waybillBarcode) {
          sellerUpdate.waybillBarcode = order.dispatchInfo.waybillBarcode.slice(0, 64);
        }
        if (order.dispatchInfo?.logisticsMode) {
          sellerUpdate.logisticsMode = order.dispatchInfo.logisticsMode;
        }
        if (order.dispatchInfo?.logisticsMilestone) {
          sellerUpdate.logisticsMilestone = order.dispatchInfo.logisticsMilestone;
        }
        if (order.dispatchInfo?.packedPhotoUrl && !order.dispatchInfo.packedPhotoUrl.startsWith('data:')) {
          sellerUpdate.packedPhotoUrl = order.dispatchInfo.packedPhotoUrl.slice(0, 600);
        }
        if (order.dispatchInfo?.receiptPhotoUrl && !order.dispatchInfo.receiptPhotoUrl.startsWith('data:')) {
          sellerUpdate.receiptPhotoUrl = order.dispatchInfo.receiptPhotoUrl.slice(0, 600);
        }
        await updateDoc(docRef, sellerUpdate);
      } else if (existingData.buyerUid === myUid) {
        if (order.escrowStatus === 'RELEASED_TO_SELLER' || order.escrowStatus === 'REFUNDED') {
          const buyerTerminal: Record<string, unknown> = {
            escrowStatus: order.escrowStatus,
            status: order.status,
            updatedAt: serverTimestamp(),
          };
          if (order.ownershipRecordId && order.escrowStatus === 'RELEASED_TO_SELLER') {
            buyerTerminal.ownershipRecordId = order.ownershipRecordId.slice(0, 128);
          }
          await updateDoc(docRef, buyerTerminal);
        } else if (order.paymentType === 'pay_on_delivery' && order.podBalanceConfirmed) {
          await updateDoc(docRef, {
            podBalanceConfirmed: true,
            deliveryPinLocked: false,
            updatedAt: serverTimestamp(),
          });
        } else if (order.paymentStatus) {
          const payUpdate: Record<string, unknown> = {
            paymentStatus: order.paymentStatus,
            updatedAt: serverTimestamp(),
          };
          if (order.mpesaReceipt) payUpdate.mpesaReceipt = order.mpesaReceipt.slice(0, 48);
          if (order.checkoutRequestId) {
            payUpdate.checkoutRequestId = order.checkoutRequestId.slice(0, 96);
          }
          await updateDoc(docRef, payUpdate);
        }
      }
    } else {
      const resolvedSellerUid = normalizeId(
        sellerUidOverride || order.sellerFirebaseUid || primaryItem.sellerFirebaseUid || primaryItem.sellerId
      );
      if (!resolvedSellerUid) return;
      const payload: Record<string, unknown> = {
        id: safeOrderId,
        buyerUid: myUid,
        sellerUid: resolvedSellerUid,
        buyerId: normalizeId(order.buyerId),
        sellerId: normalizeId(primaryItem.sellerId),
        buyerName: (order.buyerName || 'Buyer').slice(0, 80),
        listingId: safeListingId,
        itemTitle: (primaryItem.title || 'Item').slice(0, 160),
        itemImage: !primaryItem.image.startsWith('data:') ? primaryItem.image.slice(0, 600) : '',
        quantity: Math.max(1, Math.min(99, primaryItem.quantity || 1)),
        total: Math.max(1, order.total),
        tollFeeAmount: Math.max(0, order.tollFeeAmount),
        sellerNetPayout: Math.max(0, order.sellerNetPayout),
        escrowStatus: order.escrowStatus,
        status: order.status,
        fulfillmentMethod: order.fulfillmentMethod,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (order.trackingNumber) payload.trackingNumber = order.trackingNumber.slice(0, 48);
      if (order.pickupCode) payload.pickupCode = order.pickupCode.slice(0, 32);
      if (typeof order.tollFeeRate === 'number' && Number.isFinite(order.tollFeeRate)) {
        payload.tollFeeRate = order.tollFeeRate;
      }
      if (order.pickupStationId) payload.pickupStationId = order.pickupStationId.slice(0, 64);
      if (order.pickupStationName) payload.pickupStationName = order.pickupStationName.slice(0, 120);
      if (order.pickupStationAddress) payload.pickupStationAddress = order.pickupStationAddress.slice(0, 240);
      if (order.paymentType) payload.paymentType = order.paymentType;
      if (order.paymentStatus) payload.paymentStatus = order.paymentStatus;
      if (order.mpesaReceipt) payload.mpesaReceipt = order.mpesaReceipt.slice(0, 48);
      if (order.checkoutRequestId) payload.checkoutRequestId = order.checkoutRequestId.slice(0, 96);
      if (typeof order.upfrontDeliveryFeePaid === 'number') {
        payload.upfrontDeliveryFeePaid = Math.max(0, order.upfrontDeliveryFeePaid);
      }
      if (typeof order.remainingDueOnDelivery === 'number') {
        payload.remainingDueOnDelivery = Math.max(0, order.remainingDueOnDelivery);
      }
      if (typeof order.podBalanceConfirmed === 'boolean') {
        payload.podBalanceConfirmed = order.podBalanceConfirmed;
      }
      if (typeof order.deliveryPinLocked === 'boolean') {
        payload.deliveryPinLocked = order.deliveryPinLocked;
      }
      if (order.paymentLocation) payload.paymentLocation = order.paymentLocation.slice(0, 300);
      if (order.notificationChannel) payload.notificationChannel = order.notificationChannel;
      await setDoc(docRef, payload);

      // Buyer-only PIN isolated under /orders/{orderId}/buyer_pin/code
      if (order.deliverySecurityCode && !order.deliveryPinLocked) {
        const pinRef = doc(db, 'orders', safeOrderId, 'buyer_pin', 'code');
        await setDoc(pinRef, {
          orderId: safeOrderId,
          buyerUid: myUid,
          deliverySecurityCode: order.deliverySecurityCode.slice(0, 8),
          createdAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, docPath);
  }
}

export async function syncOwnershipRecordToFirestore(
  record: OwnershipRecord,
  sellerFirebaseUid?: string
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeId = normalizeId(record.id);
  const safeOrderId = normalizeId(record.orderId);
  const safeListingId = normalizeId(record.listingId);
  const sellerUid = normalizeId(sellerFirebaseUid || record.sellerId);
  if (!safeId || !safeOrderId || !safeListingId || !sellerUid) return;

  try {
    await setDoc(doc(db, 'ownership_records', safeId), {
      id: safeId,
      orderId: safeOrderId,
      listingId: safeListingId,
      itemTitle: (record.itemTitle || 'Item').slice(0, 160),
      itemImage: !record.itemImage.startsWith('data:') ? record.itemImage.slice(0, 600) : '',
      buyerUid: normalizeId(fbUser.uid),
      sellerUid,
      buyerName: (record.buyerName || 'Owner').slice(0, 80),
      sellerName: (record.sellerName || 'Seller').slice(0, 80),
      pricePaid: Math.max(0, record.pricePaid || 0),
      pickupStationName: (record.pickupStationName || '').slice(0, 120),
      verifiedAt: serverTimestamp(),
    });
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, `ownership_records/${safeId}`);
  }
}

export async function syncOfferToFirestore(
  offer: OfferEntry,
  sellerUidOverride?: string
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeId = normalizeId(offer.id);
  const safeListingId = normalizeId(offer.listingId);
  if (!safeId || !safeListingId) return;
  const docPath = `offers/${safeId}`;
  const docRef = doc(db, 'offers', safeId);

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const upd: Record<string, unknown> = {
        status: offer.status,
        amount: Math.max(1, offer.amount),
        updatedAt: serverTimestamp(),
      };
      if (typeof offer.counterAmount === 'number' && offer.counterAmount > 0) {
        upd.counterAmount = offer.counterAmount;
      }
      await updateDoc(docRef, upd);
    } else {
      const createPayload: Record<string, unknown> = {
        id: safeId,
        listingId: safeListingId,
        listingTitle: offer.listingTitle.trim().slice(0, 160),
        buyerUid: normalizeId(fbUser.uid),
        sellerUid: normalizeId(sellerUidOverride || offer.sellerId),
        buyerId: normalizeId(offer.buyerId),
        buyerName: (offer.buyerName || 'Buyer').trim().slice(0, 80),
        sellerId: normalizeId(offer.sellerId),
        amount: Math.max(1, offer.amount),
        status: offer.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (offer.note) createPayload.note = offer.note.slice(0, 500);
      await setDoc(docRef, createPayload);
    }
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, docPath);
  }
}

export async function syncOrderRequestToFirestore(
  reqItem: OrderRequest,
  sellerUidOverride?: string
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeId = normalizeId(reqItem.id);
  const safeListingId = normalizeId(reqItem.listingId);
  if (!safeId || !safeListingId) return;
  const docPath = `order_requests/${safeId}`;
  const docRef = doc(db, 'order_requests', safeId);

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const upd: Record<string, unknown> = {
        status: reqItem.status,
        updatedAt: serverTimestamp(),
      };
      if (reqItem.sellerNote) upd.sellerNote = reqItem.sellerNote.slice(0, 300);
      if (reqItem.orderId) upd.orderId = reqItem.orderId.slice(0, 128);
      await updateDoc(docRef, upd);
    } else {
      const payload: Record<string, unknown> = {
        id: safeId,
        listingId: safeListingId,
        listingTitle: reqItem.listingTitle.trim().slice(0, 160),
        listingImage: !reqItem.listingImage?.startsWith('data:')
          ? (reqItem.listingImage || '').slice(0, 600)
          : '',
        buyerUid: normalizeId(fbUser.uid),
        sellerUid: normalizeId(sellerUidOverride || reqItem.sellerId),
        buyerId: normalizeId(reqItem.buyerId),
        buyerName: (reqItem.buyerName || 'Buyer').trim().slice(0, 80),
        sellerId: normalizeId(reqItem.sellerId),
        sellerName: (reqItem.sellerName || 'Seller').trim().slice(0, 80),
        unitPrice: Math.max(1, reqItem.unitPrice),
        quantity: Math.max(1, Math.min(99, reqItem.quantity)),
        status: reqItem.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (reqItem.selectedChoices && Object.keys(reqItem.selectedChoices).length > 0) {
        payload.selectedChoices = reqItem.selectedChoices;
      }
      await setDoc(docRef, payload);
    }
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, docPath);
  }
}

export async function syncMessageToFirestore(
  message: ChatMessage,
  recipientUidOverride?: string
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeId = normalizeId(message.id);
  const safeListingId = normalizeId(message.listingId);
  const recipientUid = normalizeId(recipientUidOverride || message.recipientId);
  const senderUid = normalizeId(fbUser.uid);
  if (!safeId || !safeListingId || !recipientUid || recipientUid === senderUid) return;
  const docPath = `messages/${safeId}`;
  const docRef = doc(db, 'messages', safeId);

  try {
    await setDoc(docRef, {
      id: safeId,
      threadId: message.threadId.slice(0, 200),
      listingId: safeListingId,
      listingTitle: (message.listingTitle || '').trim().slice(0, 160),
      senderUid,
      recipientUid,
      senderId: normalizeId(message.senderId),
      recipientId: normalizeId(message.recipientId),
      senderName: message.senderName.trim().slice(0, 80),
      recipientName: (message.recipientName || 'Member').trim().slice(0, 80),
      body: message.body.trim().slice(0, 2000),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, docPath);
  }
}

export async function syncReviewToFirestore(
  review: FeedbackEntry,
  sellerUidOverride?: string
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeId = normalizeId(review.id);
  const safeListingId = normalizeId(review.listingId);
  const sellerUid = normalizeId(sellerUidOverride || review.sellerId);
  if (!safeId || !safeListingId || !sellerUid) return;
  const docPath = `reviews/${safeId}`;

  try {
    await setDoc(doc(db, 'reviews', safeId), {
      id: safeId,
      sellerUid,
      buyerUid: normalizeId(fbUser.uid),
      sellerId: normalizeId(review.sellerId),
      buyerId: normalizeId(review.buyerId),
      buyerName: review.buyerName.trim().slice(0, 80),
      listingId: safeListingId,
      listingTitle: (review.listingTitle || '').trim().slice(0, 160),
      rating: review.rating,
      comment: review.comment.trim().slice(0, 500),
      status: 'published',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, docPath);
  }
}

export async function syncSellerWithdrawalToFirestore(withdrawal: BankWithdrawal): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeId = normalizeId(withdrawal.id);
  if (!safeId) return;
  const docPath = `seller_withdrawals/${safeId}`;
  try {
    await setDoc(doc(db, 'seller_withdrawals', safeId), {
      id: safeId,
      userUid: normalizeId(fbUser.uid),
      userId: normalizeId(withdrawal.sellerId),
      bankName: withdrawal.bankName.trim().slice(0, 120),
      accountLast4: withdrawal.accountLast4.trim().slice(-4),
      accountHolderName: withdrawal.accountHolderName.trim().slice(0, 100),
      currency: withdrawal.currency === 'USD' ? 'USD' : 'KES',
      amount: Math.max(1, Number(withdrawal.amount || 1)),
      status: withdrawal.status === 'settled' ? 'completed' : 'processing',
      referenceCode: withdrawal.referenceCode.trim().slice(0, 48),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, docPath);
  }
}

export async function syncPushSubscriptionToFirestore(params: {
  id: string;
  userId: string;
  endpoint: string;
  userAgent?: string;
  enabled: boolean;
}): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeId = normalizeId(params.id);
  if (!safeId) return;
  const docPath = `push_subscriptions/${safeId}`;
  const docRef = doc(db, 'push_subscriptions', safeId);
  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      await updateDoc(docRef, {
        endpoint: params.endpoint.slice(0, 600),
        userAgent: (params.userAgent || '').slice(0, 200),
        enabled: params.enabled,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        id: safeId,
        userUid: normalizeId(fbUser.uid),
        userId: normalizeId(params.userId),
        endpoint: params.endpoint.slice(0, 600),
        userAgent: (params.userAgent || '').slice(0, 200),
        enabled: params.enabled,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, docPath);
  }
}

export async function removePushSubscriptionFromFirestore(subId: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeId = normalizeId(subId);
  if (!safeId) return;
  try {
    await deleteDoc(doc(db, 'push_subscriptions', safeId));
  } catch (error) {
    logFirestoreWarning(error, OperationType.DELETE, `push_subscriptions/${safeId}`);
  }
}

export async function syncSupportTicketToFirestore(ticket: SupportTicket): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeId = normalizeId(ticket.id);
  if (!safeId) return;
  const docPath = `support_tickets/${safeId}`;

  try {
    const payload: Record<string, unknown> = {
      id: safeId,
      userUid: normalizeId(fbUser.uid),
      name: ticket.name.trim().slice(0, 80),
      email: ticket.email.trim().slice(0, 160),
      category: ticket.category,
      subject: ticket.subject.trim().slice(0, 140),
      message: ticket.message.trim().slice(0, 2000),
      careEmail: ticket.careEmail.slice(0, 120),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (ticket.orderId) {
      payload.orderId = ticket.orderId.slice(0, 48);
    }
    await setDoc(doc(db, 'support_tickets', safeId), payload);
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, docPath);
  }
}

export async function syncScamReportToFirestore(report: ScamReport): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeId = normalizeId(report.id);
  if (!safeId) return;
  const docPath = `scam_reports/${safeId}`;

  try {
    await setDoc(doc(db, 'scam_reports', safeId), {
      id: safeId,
      reporterUid: normalizeId(fbUser.uid),
      reporterName: report.reporterName.trim().slice(0, 80),
      reporterEmail: report.reporterEmail.trim().slice(0, 160),
      targetType: report.targetType,
      targetId: report.targetId.trim().slice(0, 120),
      targetTitle: (report.targetTitle || '').trim().slice(0, 140),
      reason: report.reason,
      details: report.details.trim().slice(0, 1000),
      status: report.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, docPath);
  }
}

export async function syncReminderToFirestore(reminder: UserReminderMessage): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !reminder.userUid) return;
  const safeId = normalizeId(reminder.id);
  const safeUserUid = normalizeId(reminder.userUid);
  if (!safeId || !safeUserUid) return;
  const docPath = `user_reminders/${safeId}`;

  try {
    await setDoc(doc(db, 'user_reminders', safeId), {
      id: safeId,
      userId: normalizeId(reminder.userId),
      userUid: safeUserUid,
      userEmail: reminder.userEmail.trim().slice(0, 160),
      userName: reminder.userName.trim().slice(0, 80),
      title: reminder.title.trim().slice(0, 140),
      message: reminder.message.trim().slice(0, 1000),
      channel: reminder.channel,
      sentBy: reminder.sentBy.trim().slice(0, 160),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    logFirestoreWarning(error, OperationType.WRITE, docPath);
  }
}

export async function markReminderReadInFirestore(reminderId: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeId = normalizeId(reminderId);
  if (!safeId) return;
  const docPath = `user_reminders/${safeId}`;
  try {
    await updateDoc(doc(db, 'user_reminders', safeId), {
      readAt: Date.now(),
    });
  } catch (error) {
    logFirestoreWarning(error, OperationType.UPDATE, docPath);
  }
}

export async function resetFirestoreMarketplaceData(): Promise<{ deletedCount: number }> {
  const fbUser = auth.currentUser;
  if (!fbUser) return { deletedCount: 0 };

  const collections = [
    'listings',
    'orders',
    'ownership_records',
    'offers',
    'order_requests',
    'messages',
    'reviews',
    'support_tickets',
    'scam_reports',
    'user_reminders',
  ];

  let deletedCount = 0;
  for (const colName of collections) {
    try {
      const snap = await getDocs(query(collection(db, colName), limit(200)));
      for (const docSnap of snap.docs) {
        try {
          await deleteDoc(docSnap.ref);
          deletedCount += 1;
        } catch {
          // Ignore individual permission skips
        }
      }
    } catch {
      // Ignore collection read failures when unprivileged
    }
  }
  return { deletedCount };
}

export async function probeFirestoreHealth(): Promise<{
  ok: boolean;
  latencyMs: number;
  databaseId: string;
  error?: string;
}> {
  const started = performance.now();
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return {
      ok: true,
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
      databaseId: firebaseConfig.firestoreDatabaseId || '(default)',
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
      databaseId: firebaseConfig.firestoreDatabaseId || '(default)',
      error: err instanceof Error ? err.message : 'Connection failed',
    };
  }
}

function hydrateListingDoc(raw: Record<string, unknown>): Listing | null {
  if (typeof raw.id !== 'string' || typeof raw.title !== 'string') return null;
  const price = typeof raw.price === 'number' ? raw.price : 1;
  const specificsRaw =
    raw.specifics && typeof raw.specifics === 'object' && !Array.isArray(raw.specifics)
      ? (raw.specifics as Record<string, unknown>)
      : {};
  const specifics: Record<string, string> = {};
  for (const [k, v] of Object.entries(specificsRaw)) {
    if (typeof v === 'string') specifics[k] = v;
  }
  const choicesRaw = Array.isArray(raw.choices) ? raw.choices : [];
  const choices: ListingChoiceGroup[] = choicesRaw
    .filter(
      (c): c is ListingChoiceGroup =>
        Boolean(c && typeof c === 'object' && typeof (c as ListingChoiceGroup).name === 'string')
    )
    .map((c) => ({
      name: c.name,
      options: Array.isArray(c.options)
        ? c.options.filter((o): o is string => typeof o === 'string')
        : [],
    }));
  const bidsRaw = Array.isArray(raw.bids) ? raw.bids : [];
  const bids: BidEntry[] = bidsRaw
    .filter((b): b is BidEntry => Boolean(b && typeof b === 'object' && typeof (b as BidEntry).amount === 'number'))
    .map((b) => ({
      id: String(b.id || ''),
      listingId: raw.id as string,
      bidderId: String(b.bidderId || ''),
      bidderName: String(b.bidderName || 'Bidder'),
      amount: Number(b.amount || 1),
      isAutoBid: Boolean(b.isAutoBid),
      createdAt: toMillis(b.createdAt, Date.now()),
    }));

  return {
    id: raw.id,
    itemCode: typeof raw.itemCode === 'string' ? raw.itemCode : undefined,
    title: raw.title,
    subtitle: typeof raw.subtitle === 'string' ? raw.subtitle : '',
    description: typeof raw.description === 'string' ? raw.description : '',
    category: (raw.category as Exclude<CategoryId, 'all'>) || 'electronics',
    condition: (raw.condition as ItemCondition) || 'Pre-owned',
    format: (raw.format as ListingFormat) || 'buy_it_now',
    acceptsOffers: typeof raw.acceptsOffers === 'boolean' ? raw.acceptsOffers : true,
    allowsLocalPickup: typeof raw.allowsLocalPickup === 'boolean' ? raw.allowsLocalPickup : true,
    deliveryMethods: Array.isArray(raw.deliveryMethods)
      ? (raw.deliveryMethods as DeliveryMethod[])
      : ['pickup_station', 'door_delivery'],
    pickupCity: typeof raw.pickupCity === 'string' ? raw.pickupCity : 'Nairobi',
    startingBid: typeof raw.startingBid === 'number' ? raw.startingBid : price,
    currentBid: typeof raw.currentBid === 'number' ? raw.currentBid : price,
    buyItNowPrice: typeof raw.buyItNowPrice === 'number' ? raw.buyItNowPrice : price,
    bidCount: typeof raw.bidCount === 'number' ? raw.bidCount : bids.length,
    highBidderId: typeof raw.highBidderId === 'string' ? raw.highBidderId : undefined,
    highBidderName: typeof raw.highBidderName === 'string' ? raw.highBidderName : undefined,
    stock: typeof raw.stock === 'number' ? raw.stock : 1,
    soldCount: typeof raw.soldCount === 'number' ? raw.soldCount : 0,
    shippingCost: typeof raw.shippingCost === 'number' ? raw.shippingCost : 0,
    shippingService: typeof raw.shippingService === 'string' ? raw.shippingService : 'Pick-up Station',
    returnsPolicy:
      typeof raw.returnsPolicy === 'string' ? raw.returnsPolicy : 'Held safely until pickup',
    location: typeof raw.location === 'string' ? raw.location : 'Worldwide',
    sellerId: typeof raw.sellerId === 'string' ? raw.sellerId : String(raw.sellerUid || ''),
    sellerFirebaseUid: typeof raw.sellerUid === 'string' ? raw.sellerUid : undefined,
    sellerName: typeof raw.sellerName === 'string' ? raw.sellerName : 'Seller',
    sellerShopName: typeof raw.sellerShopName === 'string' ? raw.sellerShopName : undefined,
    sellerShopTagline: typeof raw.sellerShopTagline === 'string' ? raw.sellerShopTagline : undefined,
    sellerPhone: typeof raw.sellerPhone === 'string' ? raw.sellerPhone : '',
    sellerWhatsapp: typeof raw.sellerWhatsapp === 'string' ? raw.sellerWhatsapp : '',
    sellerEmail: typeof raw.sellerEmail === 'string' ? raw.sellerEmail : undefined,
    sellerFeedbackPercent: 100,
    sellerFeedbackCount: 0,
    images: Array.isArray(raw.images) ? (raw.images as string[]) : [],
    videoUrl: typeof raw.videoUrl === 'string' ? raw.videoUrl : undefined,
    identifiers: {
      upc: typeof raw.upc === 'string' ? raw.upc : undefined,
      ean: typeof raw.ean === 'string' ? raw.ean : undefined,
      isbn: typeof raw.isbn === 'string' ? raw.isbn : undefined,
    },
    choices: choices.length > 0 ? choices : undefined,
    specifics,
    storeCategoryId:
      typeof raw.storeCategoryId === 'string' ? raw.storeCategoryId : undefined,
    isPromoted: typeof raw.isPromoted === 'boolean' ? raw.isPromoted : undefined,
    promotedAdRate:
      typeof raw.promotedAdRate === 'number' ? raw.promotedAdRate : undefined,
    watcherIds: Array.isArray(raw.watcherIds)
      ? raw.watcherIds.filter((w): w is string => typeof w === 'string')
      : [],
    endsAt: toMillis(raw.endsAt, Date.now() + 7 * 86400_000),
    createdAt: toMillis(raw.createdAt, Date.now()),
    status: (raw.status as ListingStatus) || 'active',
    bids,
  };
}

function hydrateOrderDoc(raw: Record<string, unknown>): Order | null {
  if (typeof raw.id !== 'string' || typeof raw.listingId !== 'string') return null;
  const total = typeof raw.total === 'number' ? raw.total : 0;
  const tollFeeAmount = typeof raw.tollFeeAmount === 'number' ? raw.tollFeeAmount : 0;
  const sellerNetPayout = typeof raw.sellerNetPayout === 'number' ? raw.sellerNetPayout : 0;
  const createdAt = toMillis(raw.createdAt, Date.now());
  return {
    id: raw.id,
    buyerId: typeof raw.buyerId === 'string' ? raw.buyerId : String(raw.buyerUid || ''),
    buyerName: typeof raw.buyerName === 'string' ? raw.buyerName : 'Buyer',
    buyerPhone: '',
    buyerWhatsapp: '',
    items: [
      {
        listingId: raw.listingId,
        title: typeof raw.itemTitle === 'string' ? raw.itemTitle : 'Order Item',
        image: typeof raw.itemImage === 'string' ? raw.itemImage : '',
        quantity: typeof raw.quantity === 'number' ? raw.quantity : 1,
        unitPrice: total,
        shippingCost: 0,
        sellerId: typeof raw.sellerId === 'string' ? raw.sellerId : String(raw.sellerUid || ''),
        sellerFirebaseUid: typeof raw.sellerUid === 'string' ? raw.sellerUid : undefined,
        sellerName: 'Seller',
        sellerPhone: '',
        sellerWhatsapp: '',
      },
    ],
    subtotal: total,
    shippingTotal: 0,
    taxTotal: 0,
    total,
    escrowStatus: (raw.escrowStatus as EscrowStatus) || 'HELD_IN_ESCROW',
    tollFeeRate: typeof raw.tollFeeRate === 'number' ? raw.tollFeeRate : 0.052,
    tollFeeAmount,
    escrowHeldAmount: raw.escrowStatus === 'HELD_IN_ESCROW' ? total : 0,
    sellerNetPayout,
    fulfillmentMethod: (raw.fulfillmentMethod as DeliveryMethod) || 'pickup_station',
    pickupStationId: typeof raw.pickupStationId === 'string' ? raw.pickupStationId : undefined,
    pickupStationName: typeof raw.pickupStationName === 'string' ? raw.pickupStationName : undefined,
    pickupStationAddress:
      typeof raw.pickupStationAddress === 'string' ? raw.pickupStationAddress : undefined,
    pickupCode: typeof raw.pickupCode === 'string' ? raw.pickupCode : undefined,
    paymentLocation: typeof raw.paymentLocation === 'string' ? raw.paymentLocation : undefined,
    paymentType: (raw.paymentType as PaymentOptionType) || 'mpesa',
    paymentStatus: (raw.paymentStatus as OrderPaymentStatus) || undefined,
    mpesaReceipt: typeof raw.mpesaReceipt === 'string' ? raw.mpesaReceipt : undefined,
    checkoutRequestId:
      typeof raw.checkoutRequestId === 'string' ? raw.checkoutRequestId : undefined,
    upfrontDeliveryFeePaid:
      typeof raw.upfrontDeliveryFeePaid === 'number' ? raw.upfrontDeliveryFeePaid : undefined,
    remainingDueOnDelivery:
      typeof raw.remainingDueOnDelivery === 'number' ? raw.remainingDueOnDelivery : undefined,
    podBalanceConfirmed:
      typeof raw.podBalanceConfirmed === 'boolean' ? raw.podBalanceConfirmed : undefined,
    deliveryPinLocked:
      typeof raw.deliveryPinLocked === 'boolean' ? raw.deliveryPinLocked : undefined,
    ownershipRecordId:
      typeof raw.ownershipRecordId === 'string' ? raw.ownershipRecordId : undefined,
    sellerFirebaseUid: typeof raw.sellerUid === 'string' ? raw.sellerUid : undefined,
    notificationChannel: (raw.notificationChannel as NotificationChannel) || 'both',
    shippingAddress: {
      fullName: typeof raw.buyerName === 'string' ? raw.buyerName : 'Buyer',
      street: '',
      city: '',
      state: '',
      postalCode: '',
    },
    paymentMethod: raw.paymentType === 'pay_on_delivery' ? 'Pay on Delivery' : 'Prepaid',
    status: (raw.status as OrderStatus) || 'Order Placed',
    trackingNumber: typeof raw.trackingNumber === 'string' ? raw.trackingNumber : raw.id,
    dispatchInfo:
      typeof raw.dropOffStationName === 'string' ||
      typeof raw.packedPhotoUrl === 'string' ||
      typeof raw.waybillBarcode === 'string' ||
      typeof raw.courierReceiptRef === 'string'
        ? {
            carrierOrRider: 'Jumia Station Network',
            riderPhone: '',
            dispatchNote:
              typeof raw.logisticsMilestone === 'string'
                ? raw.logisticsMilestone
                : 'Dropped off at Jumia station',
            dispatchedAt: createdAt,
            dropOffStationId:
              typeof raw.dropOffStationId === 'string' ? raw.dropOffStationId : undefined,
            dropOffStationCode:
              typeof raw.dropOffStationCode === 'string' ? raw.dropOffStationCode : undefined,
            dropOffStationName:
              typeof raw.dropOffStationName === 'string' ? raw.dropOffStationName : undefined,
            dropOffStationAddress:
              typeof raw.dropOffStationAddress === 'string' ? raw.dropOffStationAddress : undefined,
            packedPhotoUrl:
              typeof raw.packedPhotoUrl === 'string' ? raw.packedPhotoUrl : undefined,
            receiptPhotoUrl:
              typeof raw.receiptPhotoUrl === 'string' ? raw.receiptPhotoUrl : undefined,
            courierReceiptRef:
              typeof raw.courierReceiptRef === 'string' ? raw.courierReceiptRef : undefined,
            waybillBarcode:
              typeof raw.waybillBarcode === 'string' ? raw.waybillBarcode : undefined,
            logisticsMode:
              raw.logisticsMode === 'partner_api' || raw.logisticsMode === 'agent_dropoff'
                ? raw.logisticsMode
                : undefined,
            logisticsMilestone:
              typeof raw.logisticsMilestone === 'string'
                ? (raw.logisticsMilestone as LogisticsMilestone)
                : undefined,
          }
        : undefined,
    feedbackLeftByListing: {},
    createdAt,
  };
}

function hydrateOwnershipDoc(raw: Record<string, unknown>): OwnershipRecord | null {
  if (typeof raw.id !== 'string' || typeof raw.orderId !== 'string') return null;
  return {
    id: raw.id,
    orderId: raw.orderId,
    listingId: typeof raw.listingId === 'string' ? raw.listingId : '',
    itemTitle: typeof raw.itemTitle === 'string' ? raw.itemTitle : 'Verified Item',
    itemImage: typeof raw.itemImage === 'string' ? raw.itemImage : '',
    buyerId: typeof raw.buyerUid === 'string' ? raw.buyerUid : '',
    buyerName: typeof raw.buyerName === 'string' ? raw.buyerName : 'Owner',
    buyerPhone: '',
    sellerId: typeof raw.sellerUid === 'string' ? raw.sellerUid : '',
    sellerName: typeof raw.sellerName === 'string' ? raw.sellerName : 'Seller',
    pricePaid: typeof raw.pricePaid === 'number' ? raw.pricePaid : 0,
    pickupStationName:
      typeof raw.pickupStationName === 'string' ? raw.pickupStationName : undefined,
    verifiedAt: toMillis(raw.verifiedAt, Date.now()),
  };
}

function hydratePublicShopDoc(raw: Record<string, unknown>): UserPublic | null {
  if (typeof raw.uid !== 'string' || typeof raw.displayName !== 'string') return null;
  const userId = typeof raw.userId === 'string' && raw.userId ? raw.userId : raw.uid;
  const hasShopFields =
    typeof raw.shopName === 'string' ||
    typeof raw.shopPhone === 'string' ||
    typeof raw.shopEmail === 'string' ||
    typeof raw.shopAddress === 'string' ||
    typeof raw.shopTagline === 'string';

  const initials = raw.displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'EC';

  return {
    id: userId,
    firebaseUid: raw.uid,
    username: typeof raw.username === 'string' && raw.username ? raw.username : userId,
    displayName: raw.displayName,
    email: '',
    phone: '',
    whatsapp: '',
    avatarInitials: initials,
    location: typeof raw.location === 'string' ? raw.location : 'Worldwide',
    availablePayoutBalance: 0,
    totalWithdrawnToBank: 0,
    feedbackScore: typeof raw.feedbackScore === 'number' ? raw.feedbackScore : 0,
    positivePercent: typeof raw.positivePercent === 'number' ? raw.positivePercent : 100,
    itemsSold: typeof raw.itemsSold === 'number' ? raw.itemsSold : 0,
    memberSince: typeof raw.memberSince === 'string' ? raw.memberSince : '2026',
    shopProfile: hasShopFields
      ? {
          shopName:
            typeof raw.shopName === 'string' && raw.shopName
              ? raw.shopName
              : `${raw.displayName}'s Shop`,
          shopSlug: typeof raw.shopSlug === 'string' ? raw.shopSlug : undefined,
          shopTagline: typeof raw.shopTagline === 'string' ? raw.shopTagline : undefined,
          shopBio: typeof raw.shopBio === 'string' ? raw.shopBio : undefined,
          primaryCategory:
            typeof raw.primaryCategory === 'string'
              ? (raw.primaryCategory as Exclude<CategoryId, 'all'> | 'multi')
              : undefined,
          shopPhone: typeof raw.shopPhone === 'string' ? raw.shopPhone : undefined,
          shopWhatsapp: typeof raw.shopWhatsapp === 'string' ? raw.shopWhatsapp : undefined,
          shopEmail: typeof raw.shopEmail === 'string' ? raw.shopEmail : undefined,
          shopAddress: typeof raw.shopAddress === 'string' ? raw.shopAddress : undefined,
          pickupStationId:
            typeof raw.pickupStationId === 'string' ? raw.pickupStationId : undefined,
          returnPolicy: typeof raw.returnPolicy === 'string' ? raw.returnPolicy : undefined,
          businessHours: typeof raw.businessHours === 'string' ? raw.businessHours : undefined,
          bannerUrl: typeof raw.bannerUrl === 'string' ? raw.bannerUrl : undefined,
          logoUrl: typeof raw.logoUrl === 'string' ? raw.logoUrl : undefined,
          accentColor: typeof raw.accentColor === 'string' ? raw.accentColor : undefined,
          followerCount: typeof raw.followerCount === 'number' ? raw.followerCount : undefined,
        }
      : undefined,
  };
}

function mergeStorefrontIntoShopProfile(
  base: ShopProfile | undefined,
  raw: Record<string, unknown>
): ShopProfile {
  return {
    ...(base || { shopName: String(raw.shopName || 'ecom Shop') }),
    shopName:
      typeof raw.shopName === 'string' && raw.shopName
        ? raw.shopName
        : base?.shopName || 'ecom Shop',
    shopSlug: typeof raw.shopSlug === 'string' ? raw.shopSlug : base?.shopSlug,
    shopTagline: typeof raw.shopTagline === 'string' ? raw.shopTagline : base?.shopTagline,
    shopBio: typeof raw.shopBio === 'string' ? raw.shopBio : base?.shopBio,
    primaryCategory:
      typeof raw.primaryCategory === 'string'
        ? (raw.primaryCategory as Exclude<CategoryId, 'all'> | 'multi')
        : base?.primaryCategory,
    shopPhone: typeof raw.shopPhone === 'string' ? raw.shopPhone : base?.shopPhone,
    shopWhatsapp: typeof raw.shopWhatsapp === 'string' ? raw.shopWhatsapp : base?.shopWhatsapp,
    shopEmail: typeof raw.shopEmail === 'string' ? raw.shopEmail : base?.shopEmail,
    shopAddress: typeof raw.shopAddress === 'string' ? raw.shopAddress : base?.shopAddress,
    pickupStationId:
      typeof raw.pickupStationId === 'string' ? raw.pickupStationId : base?.pickupStationId,
    returnPolicy: typeof raw.returnPolicy === 'string' ? raw.returnPolicy : base?.returnPolicy,
    businessHours: typeof raw.businessHours === 'string' ? raw.businessHours : base?.businessHours,
    bannerUrl: typeof raw.bannerUrl === 'string' ? raw.bannerUrl : base?.bannerUrl,
    bannerPreset: typeof raw.bannerPreset === 'string' ? raw.bannerPreset : base?.bannerPreset,
    logoUrl: typeof raw.logoUrl === 'string' ? raw.logoUrl : base?.logoUrl,
    accentColor: typeof raw.accentColor === 'string' ? raw.accentColor : base?.accentColor,
    heroHeadline: typeof raw.heroHeadline === 'string' ? raw.heroHeadline : base?.heroHeadline,
    heroSubtitle: typeof raw.heroSubtitle === 'string' ? raw.heroSubtitle : base?.heroSubtitle,
    announcementBar:
      typeof raw.announcementBar === 'string' ? raw.announcementBar : base?.announcementBar,
    layoutTheme:
      typeof raw.layoutTheme === 'string'
        ? (raw.layoutTheme as StorefrontLayoutTheme)
        : base?.layoutTheme,
    storeCategories: Array.isArray(raw.storeCategories)
      ? (raw.storeCategories as StoreCategory[])
      : base?.storeCategories,
    featuredListingIds: Array.isArray(raw.featuredListingIds)
      ? (raw.featuredListingIds as string[])
      : base?.featuredListingIds,
    featuredSectionTitle:
      typeof raw.featuredSectionTitle === 'string'
        ? raw.featuredSectionTitle
        : base?.featuredSectionTitle,
    sectionOrder: Array.isArray(raw.sectionOrder)
      ? (raw.sectionOrder as ('featured' | 'promotions' | 'categories' | 'catalog')[])
      : base?.sectionOrder,
    promotions: Array.isArray(raw.promotions)
      ? (raw.promotions as StorePromotion[])
      : base?.promotions,
    campaigns: Array.isArray(raw.campaigns)
      ? (raw.campaigns as StorefrontCampaign[])
      : base?.campaigns,
    followerCount:
      typeof raw.followerCount === 'number' ? raw.followerCount : base?.followerCount,
  };
}

export function subscribePublicShops(onShops: (shops: UserPublic[]) => void): () => void {
  let publicUsers: UserPublic[] = [];
  const storefrontByUid = new Map<string, Record<string, unknown>>();

  const emitMerged = () => {
    if (publicUsers.length === 0) return;
    const merged = publicUsers.map((user) => {
      const sf = user.firebaseUid ? storefrontByUid.get(user.firebaseUid) : undefined;
      if (!sf) return user;
      return {
        ...user,
        shopProfile: mergeStorefrontIntoShopProfile(user.shopProfile, sf),
      };
    });
    onShops(merged);
  };

  const shopsQuery = query(collection(db, 'users_public'), limit(100));
  const unsubPublic = onSnapshot(
    shopsQuery,
    (snap) => {
      const hydrated = snap.docs
        .map((d) => hydratePublicShopDoc(d.data() as Record<string, unknown>))
        .filter((x): x is UserPublic => Boolean(x));
      if (hydrated.length > 0) {
        publicUsers = hydrated;
        emitMerged();
      }
    },
    (error) => {
      logFirestoreWarning(error, OperationType.LIST, 'users_public');
    }
  );

  const storefrontsQuery = query(collection(db, 'storefronts'), limit(100));
  const unsubStorefronts = onSnapshot(
    storefrontsQuery,
    (snap) => {
      storefrontByUid.clear();
      for (const d of snap.docs) {
        const data = d.data() as Record<string, unknown>;
        const sellerUid = typeof data.sellerUid === 'string' ? data.sellerUid : d.id;
        storefrontByUid.set(sellerUid, data);
      }
      emitMerged();
    },
    (error) => {
      logFirestoreWarning(error, OperationType.LIST, 'storefronts');
    }
  );

  return () => {
    unsubPublic();
    unsubStorefronts();
  };
}

export function subscribePublicListings(
  onListings: (listings: Listing[]) => void
): () => void {
  const listingsQuery = query(
    collection(db, 'listings'),
    where('status', 'in', ['active', 'ended', 'sold']),
    limit(60)
  );
  return onSnapshot(
    listingsQuery,
    (snap) => {
      const hydrated = snap.docs
        .map((d) => hydrateListingDoc(d.data() as Record<string, unknown>))
        .filter((x): x is Listing => Boolean(x));
      if (hydrated.length > 0) {
        onListings(hydrated);
      }
    },
    (error) => {
      logFirestoreWarning(error, OperationType.LIST, 'listings');
    }
  );
}

export interface FirestoreUserPrivateSnapshot {
  userId?: string;
  notificationChannel?: NotificationChannel;
  phone?: string;
  whatsapp?: string;
  pushNotificationsEnabled?: boolean;
  termsAcceptedVersion?: string;
  termsAcceptedAt?: number;
  availablePayoutBalance?: number;
  totalWithdrawnToBank?: number;
  bankAccountMasked?: SellerBankAccountMasked;
  cartItems?: CartItem[];
  recentlyViewedIds?: string[];
  appOpenCount?: number;
  lastOpenedAt?: number;
  lastLoginAt?: number;
  lastSeenAt?: number;
}

function hydrateOfferDoc(raw: Record<string, unknown>): OfferEntry | null {
  if (typeof raw.id !== 'string' || typeof raw.listingId !== 'string') return null;
  return {
    id: raw.id,
    listingId: raw.listingId,
    listingTitle: typeof raw.listingTitle === 'string' ? raw.listingTitle : 'Item Offer',
    buyerId: typeof raw.buyerId === 'string' ? raw.buyerId : String(raw.buyerUid || ''),
    buyerName: typeof raw.buyerName === 'string' ? raw.buyerName : 'Buyer',
    sellerId: typeof raw.sellerId === 'string' ? raw.sellerId : String(raw.sellerUid || ''),
    amount: typeof raw.amount === 'number' ? raw.amount : 1,
    counterAmount: typeof raw.counterAmount === 'number' ? raw.counterAmount : undefined,
    note: typeof raw.note === 'string' ? raw.note : '',
    status: (raw.status as OfferEntry['status']) || 'pending',
    createdAt: toMillis(raw.createdAt, Date.now()),
    updatedAt: toMillis(raw.updatedAt, Date.now()),
  };
}

function hydrateOrderRequestDoc(raw: Record<string, unknown>): OrderRequest | null {
  if (typeof raw.id !== 'string' || typeof raw.listingId !== 'string') return null;
  const scRaw =
    raw.selectedChoices && typeof raw.selectedChoices === 'object'
      ? (raw.selectedChoices as Record<string, unknown>)
      : undefined;
  let selectedChoices: Record<string, string> | undefined;
  if (scRaw) {
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(scRaw)) {
      if (typeof v === 'string') clean[k] = v;
    }
    if (Object.keys(clean).length > 0) selectedChoices = clean;
  }
  return {
    id: raw.id,
    listingId: raw.listingId,
    listingTitle: typeof raw.listingTitle === 'string' ? raw.listingTitle : 'Item Request',
    listingImage: typeof raw.listingImage === 'string' ? raw.listingImage : '',
    unitPrice: typeof raw.unitPrice === 'number' ? raw.unitPrice : 1,
    quantity: typeof raw.quantity === 'number' ? raw.quantity : 1,
    selectedChoices,
    buyerId: typeof raw.buyerId === 'string' ? raw.buyerId : String(raw.buyerUid || ''),
    buyerName: typeof raw.buyerName === 'string' ? raw.buyerName : 'Buyer',
    buyerPhone: '',
    sellerId: typeof raw.sellerId === 'string' ? raw.sellerId : String(raw.sellerUid || ''),
    sellerName: typeof raw.sellerName === 'string' ? raw.sellerName : 'Seller',
    status: (raw.status as OrderRequestStatus) || 'pending',
    sellerNote: typeof raw.sellerNote === 'string' ? raw.sellerNote : undefined,
    orderId: typeof raw.orderId === 'string' ? raw.orderId : undefined,
    createdAt: toMillis(raw.createdAt, Date.now()),
    updatedAt: toMillis(raw.updatedAt, Date.now()),
  };
}

function hydrateMessageDoc(raw: Record<string, unknown>): ChatMessage | null {
  if (typeof raw.id !== 'string' || typeof raw.body !== 'string') return null;
  return {
    id: raw.id,
    threadId: typeof raw.threadId === 'string' ? raw.threadId : raw.id,
    listingId: typeof raw.listingId === 'string' ? raw.listingId : '',
    listingTitle: typeof raw.listingTitle === 'string' ? raw.listingTitle : 'Marketplace Item',
    listingImage: '',
    senderId: typeof raw.senderId === 'string' ? raw.senderId : String(raw.senderUid || ''),
    senderName: typeof raw.senderName === 'string' ? raw.senderName : 'Member',
    recipientId:
      typeof raw.recipientId === 'string' ? raw.recipientId : String(raw.recipientUid || ''),
    recipientName: typeof raw.recipientName === 'string' ? raw.recipientName : 'Member',
    body: raw.body,
    read: Boolean(raw.read),
    createdAt: toMillis(raw.createdAt, Date.now()),
  };
}

function hydrateWithdrawalDoc(raw: Record<string, unknown>): BankWithdrawal | null {
  if (typeof raw.id !== 'string' || typeof raw.amount !== 'number') return null;
  return {
    id: raw.id,
    sellerId: typeof raw.userId === 'string' ? raw.userId : String(raw.userUid || ''),
    bankName: typeof raw.bankName === 'string' ? raw.bankName : 'Bank Account',
    accountLast4: typeof raw.accountLast4 === 'string' ? raw.accountLast4 : '0000',
    accountHolderName:
      typeof raw.accountHolderName === 'string' ? raw.accountHolderName : 'Seller',
    amount: raw.amount,
    currency: raw.currency === 'USD' ? 'USD' : 'KES',
    marketplaceFeesSettled: 0,
    referenceCode: typeof raw.referenceCode === 'string' ? raw.referenceCode : raw.id,
    status: raw.status === 'completed' ? 'settled' : 'processing',
    createdAt: toMillis(raw.createdAt, Date.now()),
  };
}

function hydrateReminderDoc(raw: Record<string, unknown>): UserReminderMessage | null {
  if (typeof raw.id !== 'string' || typeof raw.title !== 'string' || typeof raw.message !== 'string') {
    return null;
  }
  return {
    id: raw.id,
    userId: typeof raw.userId === 'string' ? raw.userId : String(raw.userUid || ''),
    userUid: typeof raw.userUid === 'string' ? raw.userUid : undefined,
    userEmail: typeof raw.userEmail === 'string' ? raw.userEmail : '',
    userName: typeof raw.userName === 'string' ? raw.userName : 'Member',
    title: raw.title,
    message: raw.message,
    channel: (raw.channel as NotificationChannel) || 'both',
    sentBy: typeof raw.sentBy === 'string' ? raw.sentBy : 'polymind1234@gmail.com',
    readAt: typeof raw.readAt === 'number' ? raw.readAt : undefined,
    createdAt: toMillis(raw.createdAt, Date.now()),
  };
}

export function subscribeFirestoreLiveSync(params: {
  firebaseUid: string;
  onUserPrivate?: (priv: FirestoreUserPrivateSnapshot) => void;
  onOrdersHydrate?: (orders: Order[]) => void;
  onOwnershipHydrate?: (records: OwnershipRecord[]) => void;
  onRemindersHydrate?: (reminders: UserReminderMessage[]) => void;
  onOffersHydrate?: (offers: OfferEntry[]) => void;
  onOrderRequestsHydrate?: (requests: OrderRequest[]) => void;
  onMessagesHydrate?: (messages: ChatMessage[]) => void;
  onWithdrawalsHydrate?: (withdrawals: BankWithdrawal[]) => void;
  onOrdersCount?: (count: number) => void;
  onListingsCount?: (count: number) => void;
  onTicketsCount?: (count: number) => void;
}): () => void {
  const uid = normalizeId(params.firebaseUid);
  if (!uid || !auth.currentUser) {
    return () => undefined;
  }

  const unsubPrivate = onSnapshot(
    doc(db, 'users_private', uid),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as FirestoreUserPrivateSnapshot;
        params.onUserPrivate?.(data);
      }
    },
    (error) => {
      logFirestoreWarning(error, OperationType.GET, `users_private/${uid}`);
    }
  );

  const buyerOrdersQuery = query(
    collection(db, 'orders'),
    where('buyerUid', '==', uid),
    limit(50)
  );
  const unsubBuyerOrders = onSnapshot(
    buyerOrdersQuery,
    (snap) => {
      params.onOrdersCount?.(snap.size);
      const hydrated = snap.docs
        .map((d) => hydrateOrderDoc(d.data() as Record<string, unknown>))
        .filter((x): x is Order => Boolean(x));
      if (hydrated.length > 0) params.onOrdersHydrate?.(hydrated);
    },
    (error) => {
      logFirestoreWarning(error, OperationType.LIST, 'orders');
    }
  );

  const sellerOrdersQuery = query(
    collection(db, 'orders'),
    where('sellerUid', '==', uid),
    limit(50)
  );
  const unsubSellerOrders = onSnapshot(
    sellerOrdersQuery,
    (snap) => {
      const hydrated = snap.docs
        .map((d) => hydrateOrderDoc(d.data() as Record<string, unknown>))
        .filter((x): x is Order => Boolean(x));
      if (hydrated.length > 0) params.onOrdersHydrate?.(hydrated);
    },
    (error) => {
      logFirestoreWarning(error, OperationType.LIST, 'orders');
    }
  );

  const ownershipQuery = query(
    collection(db, 'ownership_records'),
    where('buyerUid', '==', uid),
    limit(50)
  );
  const unsubOwnership = onSnapshot(
    ownershipQuery,
    (snap) => {
      const hydrated = snap.docs
        .map((d) => hydrateOwnershipDoc(d.data() as Record<string, unknown>))
        .filter((x): x is OwnershipRecord => Boolean(x));
      if (hydrated.length > 0) params.onOwnershipHydrate?.(hydrated);
    },
    (error) => {
      logFirestoreWarning(error, OperationType.LIST, 'ownership_records');
    }
  );

  const buyerOffersQuery = query(
    collection(db, 'offers'),
    where('buyerUid', '==', uid),
    limit(50)
  );
  const unsubBuyerOffers = onSnapshot(
    buyerOffersQuery,
    (snap) => {
      const hydrated = snap.docs
        .map((d) => hydrateOfferDoc(d.data() as Record<string, unknown>))
        .filter((x): x is OfferEntry => Boolean(x));
      if (hydrated.length > 0) params.onOffersHydrate?.(hydrated);
    },
    (error) => {
      logFirestoreWarning(error, OperationType.LIST, 'offers');
    }
  );

  const sellerOffersQuery = query(
    collection(db, 'offers'),
    where('sellerUid', '==', uid),
    limit(50)
  );
  const unsubSellerOffers = onSnapshot(
    sellerOffersQuery,
    (snap) => {
      const hydrated = snap.docs
        .map((d) => hydrateOfferDoc(d.data() as Record<string, unknown>))
        .filter((x): x is OfferEntry => Boolean(x));
      if (hydrated.length > 0) params.onOffersHydrate?.(hydrated);
    },
    (error) => {
      logFirestoreWarning(error, OperationType.LIST, 'offers');
    }
  );

  const buyerRequestsQuery = query(
    collection(db, 'order_requests'),
    where('buyerUid', '==', uid),
    limit(50)
  );
  const unsubBuyerRequests = onSnapshot(
    buyerRequestsQuery,
    (snap) => {
      const hydrated = snap.docs
        .map((d) => hydrateOrderRequestDoc(d.data() as Record<string, unknown>))
        .filter((x): x is OrderRequest => Boolean(x));
      if (hydrated.length > 0) params.onOrderRequestsHydrate?.(hydrated);
    },
    (error) => {
      logFirestoreWarning(error, OperationType.LIST, 'order_requests');
    }
  );

  const sellerRequestsQuery = query(
    collection(db, 'order_requests'),
    where('sellerUid', '==', uid),
    limit(50)
  );
  const unsubSellerRequests = onSnapshot(
    sellerRequestsQuery,
    (snap) => {
      const hydrated = snap.docs
        .map((d) => hydrateOrderRequestDoc(d.data() as Record<string, unknown>))
        .filter((x): x is OrderRequest => Boolean(x));
      if (hydrated.length > 0) params.onOrderRequestsHydrate?.(hydrated);
    },
    (error) => {
      logFirestoreWarning(error, OperationType.LIST, 'order_requests');
    }
  );

  const sentMessagesQuery = query(
    collection(db, 'messages'),
    where('senderUid', '==', uid),
    limit(50)
  );
  const unsubSentMessages = onSnapshot(
    sentMessagesQuery,
    (snap) => {
      const hydrated = snap.docs
        .map((d) => hydrateMessageDoc(d.data() as Record<string, unknown>))
        .filter((x): x is ChatMessage => Boolean(x));
      if (hydrated.length > 0) params.onMessagesHydrate?.(hydrated);
    },
    (error) => {
      logFirestoreWarning(error, OperationType.LIST, 'messages');
    }
  );

  const receivedMessagesQuery = query(
    collection(db, 'messages'),
    where('recipientUid', '==', uid),
    limit(50)
  );
  const unsubReceivedMessages = onSnapshot(
    receivedMessagesQuery,
    (snap) => {
      const hydrated = snap.docs
        .map((d) => hydrateMessageDoc(d.data() as Record<string, unknown>))
        .filter((x): x is ChatMessage => Boolean(x));
      if (hydrated.length > 0) params.onMessagesHydrate?.(hydrated);
    },
    (error) => {
      logFirestoreWarning(error, OperationType.LIST, 'messages');
    }
  );

  const withdrawalsQuery = query(
    collection(db, 'seller_withdrawals'),
    where('userUid', '==', uid),
    limit(50)
  );
  const unsubWithdrawals = onSnapshot(
    withdrawalsQuery,
    (snap) => {
      const hydrated = snap.docs
        .map((d) => hydrateWithdrawalDoc(d.data() as Record<string, unknown>))
        .filter((x): x is BankWithdrawal => Boolean(x));
      if (hydrated.length > 0) params.onWithdrawalsHydrate?.(hydrated);
    },
    (error) => {
      logFirestoreWarning(error, OperationType.LIST, 'seller_withdrawals');
    }
  );

  const supportTicketsQuery = query(
    collection(db, 'support_tickets'),
    where('userUid', '==', uid),
    limit(25)
  );
  const unsubTickets = onSnapshot(
    supportTicketsQuery,
    (snap) => {
      params.onTicketsCount?.(snap.size);
    },
    (error) => {
      logFirestoreWarning(error, OperationType.LIST, 'support_tickets');
    }
  );

  const remindersQuery = query(
    collection(db, 'user_reminders'),
    where('userUid', '==', uid),
    limit(25)
  );
  const unsubReminders = onSnapshot(
    remindersQuery,
    (snap) => {
      const hydrated = snap.docs
        .map((d) => hydrateReminderDoc(d.data() as Record<string, unknown>))
        .filter((x): x is UserReminderMessage => Boolean(x));
      if (hydrated.length > 0) params.onRemindersHydrate?.(hydrated);
    },
    (error) => {
      logFirestoreWarning(error, OperationType.LIST, 'user_reminders');
    }
  );

  return () => {
    unsubPrivate();
    unsubBuyerOrders();
    unsubSellerOrders();
    unsubOwnership();
    unsubBuyerOffers();
    unsubSellerOffers();
    unsubBuyerRequests();
    unsubSellerRequests();
    unsubSentMessages();
    unsubReceivedMessages();
    unsubWithdrawals();
    unsubTickets();
    unsubReminders();
  };
}
