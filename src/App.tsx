import { BellRing, X } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthModal, SellerModal } from './components/AuthAndSellerModals';
import {
  CartDrawer,
  CheckoutModal,
  type MpesaCheckoutPayload,
  type PlaceOrderPayload,
} from './components/CartAndCheckout';
import { EcomLogo } from './components/EcomLogo';
import { Header, type AppRoute, type SellerTab } from './components/Header';
import { HomePage } from './components/HomePage';
import type { MyEmartTab } from './components/MyEmartPage';
import { ToastStack } from './components/ToastStack';

const BrowsePage = lazy(() =>
  import('./components/BrowsePage').then((m) => ({ default: m.BrowsePage }))
);
const ItemDetailPage = lazy(() =>
  import('./components/ItemDetailPage').then((m) => ({ default: m.ItemDetailPage }))
);
const SellPage = lazy(() =>
  import('./components/SellPage').then((m) => ({ default: m.SellPage }))
);
const MessagesPage = lazy(() =>
  import('./components/MessagesPage').then((m) => ({ default: m.MessagesPage }))
);
const MyEmartPage = lazy(() =>
  import('./components/MyEmartPage').then((m) => ({ default: m.MyEmartPage }))
);
const CustomerCareModal = lazy(() =>
  import('./components/CustomerCareModal').then((m) => ({ default: m.CustomerCareModal }))
);
import {
  auth,
  consumeGoogleRedirectResult,
  deleteListingFromFirestore,
  ensureFirebaseEmailSession,
  getCurrentFirebaseIdToken,
  hydrateUserProfileFromFirestore,
  markReminderReadInFirestore,
  persistGoogleTermsInFirestore,
  readFirestoreTermsAcceptance,
  removePushSubscriptionFromFirestore,
  signOutFirebase,
  subscribeFirebaseAuth,
  subscribeFirebaseIdToken,
  subscribeFirestoreLiveSync,
  subscribePublicListings,
  subscribePublicShops,
  syncListingToFirestore,
  syncMessageToFirestore,
  syncOfferToFirestore,
  syncOrderRequestToFirestore,
  syncOrderToFirestore,
  syncOwnershipRecordToFirestore,
  syncPushSubscriptionToFirestore,
  syncReviewToFirestore,
  syncScamReportToFirestore,
  syncSellerWithdrawalToFirestore,
  syncSupportTicketToFirestore,
  syncUserPrivateStateToFirestore,
  syncUserProfileToFirestore,
  uploadMediaToFirebaseStorage,
} from './firebase';
import { useMarketplaceSocket } from './hooks/useMarketplaceSocket';
import { handleServerBuildId } from './utils/appVersion';
import {
  CUSTOMER_CARE_EMAIL,
  ECOM_TERMS_VERSION,
  formatCurrency,
  formatTollFeePercent,
  getCartItemKey,
  VALID_CATEGORY_IDS,
} from './utils/format';
import {
  getActivePushSubscription,
  subscribeBrowserToWebPush,
  triggerTestWebPush,
  unsubscribeBrowserFromWebPush,
} from './utils/push';
import type {
  AppMode,
  BankWithdrawal,
  CartItem,
  CategoryId,
  ChatMessage,
  EmailNotificationLogEntry,
  Listing,
  LiveNotification,
  LogisticsMilestone,
  MpesaPaymentAttempt,
  NotificationChannel,
  OfferEntry,
  Order,
  OrderRequest,
  OwnershipRecord,
  PeerContactInfo,
  ScamReport,
  ScamReportReason,
  ShopProfile,
  UserPublic,
  UserReminderMessage,
  WsServerEvent,
} from './types';

export default function App() {
  const [appMode, setAppMode] = useState<AppMode>('buyer');
  const [route, setRoute] = useState<AppRoute>('home');
  const [sellerTab, setSellerTab] = useState<SellerTab>('overview');
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);
  const [myEmartTab, setMyEmartTab] = useState<MyEmartTab>('orders');
  const [duplicateSource, setDuplicateSource] = useState<Listing | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryId>('all');
  const [formatFilter, setFormatFilter] = useState<'all' | 'auction' | 'buy_it_now'>('all');

  const [listings, setListings] = useState<Listing[]>([]);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>([]);
  const [now, setNow] = useState<number>(() => Date.now());

  const [token, setToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<UserPublic | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authReason, setAuthReason] = useState<string | null>(null);

  const openAuthModal = useCallback((reason?: string) => {
    setAuthReason(reason || null);
    setAuthModalOpen(true);
  }, []);

  const [offers, setOffers] = useState<OfferEntry[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [bankWithdrawals, setBankWithdrawals] = useState<BankWithdrawal[]>([]);
  const [ownershipRecords, setOwnershipRecords] = useState<OwnershipRecord[]>([]);
  const [orderRequests, setOrderRequests] = useState<OrderRequest[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [peerContacts, setPeerContacts] = useState<Record<string, PeerContactInfo>>({});
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [draftListingTarget, setDraftListingTarget] = useState<Listing | null>(null);
  const [draftRecipientOverride, setDraftRecipientOverride] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [typingMap, setTypingMap] = useState<Record<string, string>>({});

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = window.localStorage.getItem('emart_cart_v1');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is CartItem =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof item.listingId === 'string' &&
              Number.isInteger(item.quantity) &&
              item.quantity >= 1 &&
              item.quantity <= 99
          )
      );
    } catch {
      return [];
    }
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutOrderRequestId, setCheckoutOrderRequestId] = useState<string | null>(null);
  const [checkoutFocusPayment, setCheckoutFocusPayment] = useState(false);
  const [activeMpesaPayment, setActiveMpesaPayment] = useState<MpesaPaymentAttempt | null>(null);
  const [mpesaCompletedOrder, setMpesaCompletedOrder] = useState<Order | null>(null);
  const [emailLogs, setEmailLogs] = useState<EmailNotificationLogEntry[]>([]);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [smsConfigured, setSmsConfigured] = useState(false);
  const [sellerModalId, setSellerModalId] = useState<string | null>(null);
  const [careModalOpen, setCareModalOpen] = useState(false);
  const [careInitialTab, setCareInitialTab] = useState<'contact' | 'track' | 'faq'>('contact');
  const [careOrderRef, setCareOrderRef] = useState('');
  const [notifications, setNotifications] = useState<LiveNotification[]>([]);
  const [userReminders, setUserReminders] = useState<UserReminderMessage[]>([]);
  const [shopsById, setShopsById] = useState<Record<string, UserPublic>>({});
  const [pushEnabled, setPushEnabled] = useState(false);

  const currentUserRef = useRef(currentUser);
  const tokenRef = useRef(token);
  const listingsRef = useRef(listings);
  const shopsByIdRef = useRef(shopsById);
  const activePushSubIdRef = useRef<string | null>(null);
  const explicitLogoutRef = useRef(false);
  const useFirebaseBearerRef = useRef(false);
  const firebaseAuthInFlightRef = useRef(false);
  const urlHydratedRef = useRef(false);
  const autoOpenedRequestIdsRef = useRef<Set<string>>(new Set());
  const toastTimersRef = useRef<Set<number>>(new Set());
  const resetAtRef = useRef<number>(0);

  const applyResetEpoch = useCallback((incomingResetAt?: number) => {
    if (typeof incomingResetAt !== 'number' || incomingResetAt <= 0) return;
    resetAtRef.current = Math.max(resetAtRef.current, incomingResetAt);
    try {
      const prevEpoch = window.localStorage.getItem('ecom_reset_epoch');
      if (prevEpoch !== String(incomingResetAt)) {
        window.localStorage.setItem('ecom_reset_epoch', String(incomingResetAt));
        window.localStorage.removeItem('emart_cart_v1');
        setCart([]);
        setRecentlyViewedIds([]);
        setListings((prev) => prev.filter((l) => l.createdAt >= incomingResetAt));
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    listingsRef.current = listings;
  }, [listings]);

  useEffect(() => {
    shopsByIdRef.current = shopsById;
  }, [shopsById]);

  useEffect(() => {
    if (!currentUser) return;
    setShopsById((prev) => {
      const next = { ...prev, [currentUser.id]: currentUser };
      if (currentUser.firebaseUid) next[currentUser.firebaseUid] = currentUser;
      if (currentUser.username) next[currentUser.username] = currentUser;
      return next;
    });
  }, [currentUser]);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timerId of timers) window.clearTimeout(timerId);
      timers.clear();
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem('emart_cart_v1', JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
  }, [cart]);

  const openCareModal = useCallback(
    (tab: 'contact' | 'track' | 'faq' = 'contact', orderRef = '') => {
      setCareInitialTab(tab);
      setCareOrderRef(orderRef);
      setCareModalOpen(true);
    },
    []
  );

  const pushNotification = useCallback((notif: Omit<LiveNotification, 'id' | 'createdAt'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setNotifications((prev) => [{ ...notif, id, createdAt: Date.now() }, ...prev].slice(0, 4));
    const timerId = window.setTimeout(() => {
      toastTimersRef.current.delete(timerId);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
    }, 6500);
    toastTimersRef.current.add(timerId);
  }, []);

  // Restore URL query state on mount + handle browser back/forward
  const applyUrlLocation = useCallback(() => {
    const params = new URLSearchParams(window.location.search);
    const item = params.get('item');
    const q = params.get('q') || '';
    const cat = params.get('cat');
    const fmt = params.get('format');
    const view = params.get('view');
    const mode = params.get('mode');
    const tab = params.get('tab');

    setSearchQuery(q);
    if (cat && (cat === 'all' || VALID_CATEGORY_IDS.includes(cat as Exclude<CategoryId, 'all'>))) {
      setSelectedCategory(cat as CategoryId);
    }
    if (fmt === 'auction' || fmt === 'buy_it_now' || fmt === 'all') {
      setFormatFilter(fmt);
    }
    if (mode === 'seller' || mode === 'buyer') {
      setAppMode(mode);
    }
    if (item) {
      setSelectedListingId(item);
      setRoute('item');
      fetch(`/api/listings/${encodeURIComponent(item)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.listing) {
            const fetched = d.listing as Listing;
            setListings((prev) => (prev.some((l) => l.id === fetched.id) ? prev : [...prev, fetched]));
          }
        })
        .catch(() => {});
    } else if (
      view === 'browse' ||
      view === 'sell' ||
      view === 'messages' ||
      view === 'my-emart' ||
      view === 'home'
    ) {
      setRoute(view);
      if (view === 'sell') {
        setAppMode('seller');
        if (
          tab === 'overview' ||
          tab === 'payouts' ||
          tab === 'listings' ||
          tab === 'orders' ||
          tab === 'create'
        ) {
          setSellerTab(tab);
        }
      } else if (
        view === 'my-emart' &&
        (tab === 'orders' ||
          tab === 'owned' ||
          tab === 'bids' ||
          tab === 'watchlist' ||
          tab === 'selling')
      ) {
        setMyEmartTab(tab);
      }
    }
    urlHydratedRef.current = true;
  }, []);

  useEffect(() => {
    applyUrlLocation();
    window.addEventListener('popstate', applyUrlLocation);
    return () => window.removeEventListener('popstate', applyUrlLocation);
  }, [applyUrlLocation]);

  // Track initial app open per session
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem('ecom_app_open_anon_v1')) return;
      window.sessionStorage.setItem('ecom_app_open_anon_v1', '1');
      fetch('/api/telemetry/app-open', { method: 'POST' }).catch(() => {});
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Track authenticated user app opens & sync to Firestore
  useEffect(() => {
    if (!currentUser?.id || !token) return;
    const key = `ecom_app_open_user_${currentUser.id}`;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, '1');
    } catch {
      // Proceed even if sessionStorage is unavailable
    }
    fetch('/api/telemetry/app-open', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user) {
          const updatedUser = d.user as UserPublic;
          setCurrentUser(updatedUser);
          syncUserProfileToFirestore(updatedUser).catch(() => {});
        }
      })
      .catch(() => {});
  }, [currentUser?.id, token]);

  useEffect(() => {
    if (!urlHydratedRef.current) return;
    const params = new URLSearchParams();
    if (route !== 'home') {
      params.set('view', route);
    }
    if (route === 'item' && selectedListingId) params.set('item', selectedListingId);
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (selectedCategory !== 'all') params.set('cat', selectedCategory);
    if (formatFilter !== 'all') params.set('format', formatFilter);
    if (appMode === 'seller') params.set('mode', 'seller');
    const qs = params.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
    window.history.replaceState(null, '', nextUrl);
  }, [route, selectedListingId, searchQuery, selectedCategory, formatFilter, appMode]);

  useEffect(() => {
    fetch('/api/listings?limit=48')
      .then((r) => r.json())
      .then((d) => {
        if (typeof d.resetAt === 'number') {
          applyResetEpoch(d.resetAt);
        }
        if (Array.isArray(d.listings)) {
          setListings((prev) => {
            const incomingIds = new Set((d.listings as Listing[]).map((l) => l.id));
            const extras = prev.filter(
              (l) => !incomingIds.has(l.id) && (resetAtRef.current === 0 || l.createdAt >= resetAtRef.current)
            );
            return [...(d.listings as Listing[]), ...extras];
          });
        }
        if (d.categoryCounts) setCategoryCounts(d.categoryCounts);
      })
      .catch(() => {});
  }, [applyResetEpoch]);

  // Cross-device real-time Firestore public listings sync (works signed in or signed out)
  useEffect(() => {
    const unsub = subscribePublicListings((remoteListings) => {
      setListings((prev) => {
        const mergedMap = new Map<string, Listing>();
        for (const item of prev) {
          mergedMap.set(item.id, item);
        }
        let changed = false;
        for (const remote of remoteListings) {
          if (resetAtRef.current > 0 && remote.createdAt < resetAtRef.current) {
            continue;
          }
          const existing = mergedMap.get(remote.id);
          if (!existing) {
            mergedMap.set(remote.id, remote);
            changed = true;
          } else {
            const imagesChanged =
              remote.images.length > 0 &&
              (existing.images.length === 0 ||
                remote.images.join('|') !== existing.images.join('|'));
            const shopMetaChanged =
              remote.sellerShopName !== existing.sellerShopName ||
              remote.sellerShopTagline !== existing.sellerShopTagline ||
              remote.sellerEmail !== existing.sellerEmail;
            if (
              remote.stock !== existing.stock ||
              remote.status !== existing.status ||
              remote.buyItNowPrice !== existing.buyItNowPrice ||
              imagesChanged ||
              (remote.videoUrl && remote.videoUrl !== existing.videoUrl) ||
              shopMetaChanged
            ) {
              mergedMap.set(remote.id, {
                ...existing,
                stock: remote.stock,
                status: remote.status,
                buyItNowPrice: remote.buyItNowPrice,
                images: remote.images.length > 0 ? remote.images : existing.images,
                videoUrl: remote.videoUrl || existing.videoUrl,
                sellerShopName: remote.sellerShopName || existing.sellerShopName,
                sellerShopTagline: remote.sellerShopTagline || existing.sellerShopTagline,
                sellerEmail: remote.sellerEmail || existing.sellerEmail,
                sellerFirebaseUid: remote.sellerFirebaseUid || existing.sellerFirebaseUid,
              });
              changed = true;
            }
          }
        }
        if (!changed) return prev;
        const nextList = Array.from(mergedMap.values()).sort((a, b) => b.createdAt - a.createdAt);
        const counts: Record<string, number> = {};
        for (const lst of nextList) {
          if (lst.status === 'active') {
            counts[lst.category] = (counts[lst.category] || 0) + 1;
          }
        }
        setCategoryCounts(counts);
        return nextList;
      });
    });
    return () => unsub();
  }, []);

  // Cross-device real-time Firestore public shops hydration (for Shop Details under every listing)
  useEffect(() => {
    const unsub = subscribePublicShops((shops) => {
      setShopsById((prev) => {
        const next = { ...prev };
        for (const shop of shops) {
          if (shop.id) next[shop.id] = shop;
          if (shop.firebaseUid) next[shop.firebaseUid] = shop;
          if (shop.username) next[shop.username] = shop;
        }
        return next;
      });
    });
    return () => unsub();
  }, []);

  // Keep Google/Firebase Auth session restored across page reloads and OAuth redirects
  useEffect(() => {
    let active = true;

    const exchangeFirebaseToken = async (
      idToken: string,
      termsAccepted?: boolean,
      fbUid?: string
    ): Promise<void> => {
      if (firebaseAuthInFlightRef.current) return;
      firebaseAuthInFlightRef.current = true;
      try {
        const postExchange = async (
          acceptTerms?: boolean,
          acceptedTermsVersion = ECOM_TERMS_VERSION
        ) => {
          const res = await fetch('/api/auth/firebase', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              idToken,
              ...(acceptTerms ? { termsAccepted: true, termsVersion: acceptedTermsVersion } : {}),
            }),
          });
          const rawText = await res.text();
          let data: Record<string, unknown> = {};
          try {
            data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
          } catch {
            data = {};
          }
          return { res, data };
        };

        let { res, data } = await postExchange(termsAccepted, ECOM_TERMS_VERSION);
        if (!active) return;

        if (res.status === 400 && data.requiresTermsAcceptance && !termsAccepted) {
          const targetUid = fbUid || auth.currentUser?.uid || '';
          const savedTermsVersion = targetUid
            ? await readFirestoreTermsAcceptance(targetUid)
            : null;
          if (!active) return;
          if (savedTermsVersion) {
            const retried = await postExchange(true, savedTermsVersion);
            if (!active) return;
            res = retried.res;
            data = retried.data;
          }
        }

        if (res.ok && data.user && typeof data.token === 'string') {
          const baseUser = data.user as UserPublic;
          const targetUid = fbUid || auth.currentUser?.uid || baseUser.firebaseUid || '';
          const hydratedUser = targetUid
            ? await hydrateUserProfileFromFirestore(targetUid, baseUser)
            : baseUser;
          if (!active) return;
          useFirebaseBearerRef.current = Boolean(data.useFirebaseBearerToken);
          setToken(data.token);
          setCurrentUser(hydratedUser);
          syncUserProfileToFirestore(hydratedUser).catch(() => {});
        } else if (res.status === 400 && data.requiresTermsAcceptance) {
          openAuthModal('accept the updated ecom User Agreement & Policies to continue');
        } else if ((res.status === 404 || res.status >= 500) && auth.currentUser) {
          const targetUid = fbUid || auth.currentUser.uid;
          const savedTermsVersion = await readFirestoreTermsAcceptance(targetUid);
          if (!active || !savedTermsVersion) return;
          const displayName =
            auth.currentUser.displayName || auth.currentUser.email?.split('@')[0] || 'ecom Member';
          const initials =
            displayName
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((p) => p[0]?.toUpperCase() || '')
              .join('') || 'EC';
          const fallbackUser: UserPublic = {
            id: `fb-${targetUid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)}`,
            firebaseUid: targetUid,
            username: (auth.currentUser.email || targetUid).split('@')[0] || 'member',
            displayName,
            email: auth.currentUser.email || '',
            phone: '',
            whatsapp: '',
            avatarInitials: initials,
            location: 'Worldwide',
            availablePayoutBalance: 0,
            totalWithdrawnToBank: 0,
            feedbackScore: 0,
            positivePercent: 100,
            itemsSold: 0,
            memberSince: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
            termsAcceptedVersion: savedTermsVersion,
            termsAcceptedAt: Date.now(),
          };
          const hydratedUser = await hydrateUserProfileFromFirestore(targetUid, fallbackUser);
          if (!active) return;
          useFirebaseBearerRef.current = true;
          setToken(idToken);
          setCurrentUser(hydratedUser);
          syncUserProfileToFirestore(hydratedUser).catch(() => {});
        }
      } catch {
        // Ignore silent restore errors
      } finally {
        firebaseAuthInFlightRef.current = false;
      }
    };

    // Process any pending Google OAuth redirect result BEFORE subscribing to auth state
    const redirectPromise = consumeGoogleRedirectResult()
      .then(async (redirectRes) => {
        if (!active || !redirectRes || explicitLogoutRef.current) return;
        await exchangeFirebaseToken(
          redirectRes.idToken,
          redirectRes.termsAccepted,
          redirectRes.firebaseUser.uid
        );
      })
      .catch((err) => {
        if (!active) return;
        pushNotification({
          type: 'order',
          title: 'Google sign-in issue',
          body: err instanceof Error ? err.message : 'Could not complete Google sign-in redirect.',
        });
      });

    const unsubAuth = subscribeFirebaseAuth(async (fbUser) => {
      await redirectPromise;
      if (!active || !fbUser || explicitLogoutRef.current || tokenRef.current) return;
      try {
        const idToken = await fbUser.getIdToken();
        await exchangeFirebaseToken(idToken, false, fbUser.uid);
      } catch {
        // Ignore silent restore errors
      }
    });

    const unsubIdToken = subscribeFirebaseIdToken(async (fbUser) => {
      if (!fbUser || explicitLogoutRef.current || !useFirebaseBearerRef.current || !tokenRef.current) {
        return;
      }
      try {
        const freshToken = await fbUser.getIdToken();
        if (active && freshToken && freshToken !== tokenRef.current) {
          setToken(freshToken);
        }
      } catch {
        // Ignore token refresh errors
      }
    });

    return () => {
      active = false;
      unsubAuth();
      unsubIdToken();
    };
  }, [openAuthModal, pushNotification]);

  // Real-time Firestore live sync for signed-in Firebase users
  useEffect(() => {
    const fbUid = currentUser?.firebaseUid;
    if (!fbUid) return;
    const unsub = subscribeFirestoreLiveSync({
      firebaseUid: fbUid,
      onUserPrivate: (priv) => {
        setCurrentUser((prev) => {
          if (!prev) return prev;
          const nextChannel = priv.notificationChannel || prev.notificationChannel;
          const nextPhone = priv.phone ?? prev.phone;
          const nextWa = priv.whatsapp ?? prev.whatsapp;
          const nextPush =
            typeof priv.pushNotificationsEnabled === 'boolean'
              ? priv.pushNotificationsEnabled
              : prev.pushNotificationsEnabled;
          const nextTermsVer = priv.termsAcceptedVersion ?? prev.termsAcceptedVersion;
          const nextTermsAt = priv.termsAcceptedAt ?? prev.termsAcceptedAt;
          const nextAvail =
            typeof priv.availablePayoutBalance === 'number'
              ? priv.availablePayoutBalance
              : prev.availablePayoutBalance;
          const nextWithdrawn =
            typeof priv.totalWithdrawnToBank === 'number'
              ? priv.totalWithdrawnToBank
              : prev.totalWithdrawnToBank;
          const nextBank = priv.bankAccountMasked ?? prev.bankAccountMasked;
          if (
            nextChannel === prev.notificationChannel &&
            nextPhone === prev.phone &&
            nextWa === prev.whatsapp &&
            nextPush === prev.pushNotificationsEnabled &&
            nextTermsVer === prev.termsAcceptedVersion &&
            nextTermsAt === prev.termsAcceptedAt &&
            nextAvail === prev.availablePayoutBalance &&
            nextWithdrawn === prev.totalWithdrawnToBank &&
            nextBank === prev.bankAccountMasked
          ) {
            return prev;
          }
          return {
            ...prev,
            notificationChannel: nextChannel,
            phone: nextPhone,
            whatsapp: nextWa,
            pushNotificationsEnabled: nextPush,
            termsAcceptedVersion: nextTermsVer,
            termsAcceptedAt: nextTermsAt,
            availablePayoutBalance: nextAvail,
            totalWithdrawnToBank: nextWithdrawn,
            bankAccountMasked: nextBank,
          };
        });
        if (Array.isArray(priv.cartItems) && priv.cartItems.length > 0) {
          setCart((prev) => (prev.length === 0 ? priv.cartItems! : prev));
        }
        if (Array.isArray(priv.recentlyViewedIds) && priv.recentlyViewedIds.length > 0) {
          setRecentlyViewedIds((prev) => (prev.length === 0 ? priv.recentlyViewedIds! : prev));
        }
      },
      onOrdersHydrate: (remoteOrders) => {
        setOrders((prev) => {
          const byId = new Map(prev.map((o) => [o.id, o]));
          let changed = false;
          for (const ro of remoteOrders) {
            if (!byId.has(ro.id)) {
              byId.set(ro.id, ro);
              changed = true;
            }
          }
          return changed
            ? Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt)
            : prev;
        });
      },
      onOwnershipHydrate: (remoteRecords) => {
        setOwnershipRecords((prev) => {
          const byId = new Map(prev.map((r) => [r.id, r]));
          let changed = false;
          for (const rr of remoteRecords) {
            if (!byId.has(rr.id)) {
              byId.set(rr.id, rr);
              changed = true;
            }
          }
          return changed
            ? Array.from(byId.values()).sort((a, b) => b.verifiedAt - a.verifiedAt)
            : prev;
        });
      },
      onOffersHydrate: (remoteOffers) => {
        setOffers((prev) => {
          const byId = new Map(prev.map((o) => [o.id, o]));
          let changed = false;
          for (const ro of remoteOffers) {
            const ex = byId.get(ro.id);
            if (!ex || ro.updatedAt > ex.updatedAt) {
              byId.set(ro.id, ro);
              changed = true;
            }
          }
          return changed
            ? Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt)
            : prev;
        });
      },
      onOrderRequestsHydrate: (remoteReqs) => {
        setOrderRequests((prev) => {
          const byId = new Map(prev.map((r) => [r.id, r]));
          let changed = false;
          for (const rr of remoteReqs) {
            const ex = byId.get(rr.id);
            if (!ex || rr.updatedAt > ex.updatedAt) {
              byId.set(rr.id, rr);
              changed = true;
            }
          }
          return changed
            ? Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt)
            : prev;
        });
      },
      onMessagesHydrate: (remoteMsgs) => {
        setMessages((prev) => {
          const byId = new Map(prev.map((m) => [m.id, m]));
          let changed = false;
          for (const rm of remoteMsgs) {
            if (!byId.has(rm.id)) {
              byId.set(rm.id, rm);
              changed = true;
            }
          }
          return changed
            ? Array.from(byId.values()).sort((a, b) => a.createdAt - b.createdAt)
            : prev;
        });
      },
      onWithdrawalsHydrate: (remoteWds) => {
        setBankWithdrawals((prev) => {
          const byId = new Map(prev.map((w) => [w.id, w]));
          let changed = false;
          for (const rw of remoteWds) {
            if (!byId.has(rw.id)) {
              byId.set(rw.id, rw);
              changed = true;
            }
          }
          return changed
            ? Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt)
            : prev;
        });
      },
      onRemindersHydrate: (remoteReminders) => {
        setUserReminders((prev) => {
          const byId = new Map(prev.map((r) => [r.id, r]));
          let changed = false;
          for (const rr of remoteReminders) {
            const existing = byId.get(rr.id);
            if (!existing || (!existing.readAt && rr.readAt)) {
              byId.set(rr.id, rr);
              changed = true;
            }
          }
          return changed
            ? Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt)
            : prev;
        });
      },
    });
    return () => unsub();
  }, [currentUser?.firebaseUid]);

  // Persist buyer cart & recently viewed history to Firestore for signed-in users
  useEffect(() => {
    if (!currentUser?.firebaseUid) return;
    const timer = window.setTimeout(() => {
      syncUserPrivateStateToFirestore({
        email: currentUser.email,
        userId: currentUser.id,
        cartItems: cart,
        recentlyViewedIds,
      }).catch(() => {});
    }, 600);
    return () => window.clearTimeout(timer);
  }, [cart, recentlyViewedIds, currentUser?.firebaseUid, currentUser?.email, currentUser?.id]);

  // Detect active browser Web Push subscription on load/sign-in
  useEffect(() => {
    if (!currentUser) {
      setPushEnabled(false);
      return;
    }
    let cancelled = false;
    getActivePushSubscription()
      .then((sub) => {
        if (!cancelled) {
          setPushEnabled(Boolean(sub) || Boolean(currentUser.pushNotificationsEnabled));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  const openCheckoutFromOrderRequest = useCallback((req: OrderRequest) => {
    setListings((prev) => {
      if (prev.some((l) => l.id === req.listingId)) return prev;
      fetch(`/api/listings/${encodeURIComponent(req.listingId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.listing) {
            const fetched = d.listing as Listing;
            setListings((curr) => (curr.some((l) => l.id === fetched.id) ? curr : [...curr, fetched]));
          }
        })
        .catch(() => {});
      return prev;
    });
    setCart([
      {
        listingId: req.listingId,
        quantity: req.quantity,
        selectedChoices: req.selectedChoices,
      },
    ]);
    setCheckoutOrderRequestId(req.id);
    setCheckoutFocusPayment(true);
    setCartOpen(false);
    setCheckoutOpen(true);
  }, []);

  const refreshUserPrivateState = useCallback(
    async (authToken: string) => {
      const headers = { Authorization: `Bearer ${authToken}` };
      const [offRes, ordRes, ownRes, reqRes, msgRes, emlRes, remRes, wdlRes] = await Promise.all([
        fetch('/api/offers', { headers }),
        fetch('/api/orders', { headers }),
        fetch('/api/ownership', { headers }),
        fetch('/api/order-requests', { headers }),
        fetch('/api/messages', { headers }),
        fetch('/api/notifications/email', { headers }),
        fetch('/api/reminders', { headers }),
        fetch('/api/shop/withdrawals', { headers }),
      ]);
      if (offRes.ok) {
        const d = await offRes.json();
        setOffers(d.offers || []);
      }
      if (ordRes.ok) {
        const d = await ordRes.json();
        setOrders(d.orders || []);
      }
      if (ownRes.ok) {
        const d = await ownRes.json();
        setOwnershipRecords(d.records || []);
      }
      if (reqRes.ok) {
        const d = await reqRes.json();
        const incomingRequests = (d.requests || []) as OrderRequest[];
        setOrderRequests(incomingRequests);
        const meId = currentUserRef.current?.id;
        if (meId) {
          const newlyAvailable = incomingRequests.find(
            (r) =>
              r.buyerId === meId &&
              r.status === 'available' &&
              !autoOpenedRequestIdsRef.current.has(r.id)
          );
          if (newlyAvailable) {
            autoOpenedRequestIdsRef.current.add(newlyAvailable.id);
            openCheckoutFromOrderRequest(newlyAvailable);
          }
        }
      }
      if (msgRes.ok) {
        const d = await msgRes.json();
        setMessages(d.messages || []);
        setPeerContacts(d.peers || {});
      }
      if (emlRes.ok) {
        const d = await emlRes.json();
        setEmailLogs(d.logs || []);
        setEmailConfigured(Boolean(d.emailConfigured));
        setSmsConfigured(Boolean(d.smsConfigured));
      }
      if (remRes.ok) {
        const d = await remRes.json();
        setUserReminders(d.reminders || []);
      }
      if (wdlRes.ok) {
        const d = await wdlRes.json();
        setBankWithdrawals(d.withdrawals || []);
      }
    },
    [openCheckoutFromOrderRequest]
  );

  useEffect(() => {
    if (!token) {
      setOffers([]);
      setOrders([]);
      setBankWithdrawals([]);
      setOwnershipRecords([]);
      setOrderRequests([]);
      setMessages([]);
      setPeerContacts({});
      setEmailLogs([]);
      setUserReminders([]);
      setActiveMpesaPayment(null);
      setMpesaCompletedOrder(null);
      autoOpenedRequestIdsRef.current.clear();
      return;
    }
    refreshUserPrivateState(token);
  }, [token, refreshUserPrivateState]);

  const needsFastCountdownTick = useMemo(() => {
    if (route !== 'home' && route !== 'browse' && route !== 'item' && route !== 'my-emart') {
      return false;
    }
    const cutoff = Date.now() + 86_400_000;
    return listings.some(
      (l) =>
        l.status === 'active' &&
        (l.format === 'auction' || l.format === 'both') &&
        l.endsAt <= cutoff
    );
  }, [listings, route]);

  const hasAnyActiveAuction = useMemo(
    () =>
      (route === 'home' || route === 'browse' || route === 'item' || route === 'my-emart') &&
      listings.some(
        (l) => l.status === 'active' && (l.format === 'auction' || l.format === 'both')
      ),
    [listings, route]
  );

  useEffect(() => {
    if (!hasAnyActiveAuction) return;
    const intervalMs = needsFastCountdownTick ? 1000 : 30_000;
    let timerId: number | null = null;

    const startTick = () => {
      if (timerId !== null) window.clearInterval(timerId);
      if (document.visibilityState === 'hidden') {
        timerId = null;
        return;
      }
      setNow(Date.now());
      timerId = window.setInterval(() => setNow(Date.now()), intervalMs);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        startTick();
      } else if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    };

    startTick();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      if (timerId !== null) window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [hasAnyActiveAuction, needsFastCountdownTick]);

  const handleWsEvent = useCallback(
    (event: WsServerEvent) => {
      const me = currentUserRef.current;

      switch (event.type) {
        case 'sync:init': {
          if (event.payload.buildId) {
            handleServerBuildId(event.payload.buildId);
          }
          if (typeof event.payload.resetAt === 'number') {
            applyResetEpoch(event.payload.resetAt);
          }
          setListings((prev) => {
            const incomingIds = new Set(event.payload.listings.map((l) => l.id));
            const extras = prev.filter(
              (l) => !incomingIds.has(l.id) && (resetAtRef.current === 0 || l.createdAt >= resetAtRef.current)
            );
            return [...event.payload.listings, ...extras];
          });
          if (event.payload.categoryCounts) {
            setCategoryCounts(event.payload.categoryCounts);
          }
          if (tokenRef.current) {
            void refreshUserPrivateState(tokenRef.current);
          }
          break;
        }
        case 'listing:created': {
          const incoming = event.payload.listing;
          setListings((prev) =>
            prev.some((l) => l.id === incoming.id) ? prev : [incoming, ...prev]
          );
          if (event.payload.categoryCounts) {
            setCategoryCounts(event.payload.categoryCounts);
          } else if (incoming.status === 'active') {
            setCategoryCounts((prev) => ({
              ...prev,
              [incoming.category]: (prev[incoming.category] || 0) + 1,
            }));
          }
          break;
        }
        case 'listing:updated': {
          const updated = event.payload.listing;
          setListings((prev) =>
            prev.some((l) => l.id === updated.id)
              ? prev.map((l) => (l.id === updated.id ? updated : l))
              : [updated, ...prev]
          );
          if (event.payload.categoryCounts) {
            setCategoryCounts(event.payload.categoryCounts);
          }
          break;
        }
        case 'listing:deleted': {
          const { listingId, categoryCounts: nextCounts } = event.payload;
          setListings((prev) => prev.filter((l) => l.id !== listingId));
          setCart((prev) => prev.filter((c) => c.listingId !== listingId));
          setSelectedListingId((prev) => (prev === listingId ? null : prev));
          if (nextCounts) {
            setCategoryCounts(nextCounts);
          }
          break;
        }
        case 'bid:placed': {
          const { listing, newBid, outbidUserId } = event.payload;
          setListings((prev) => prev.map((l) => (l.id === listing.id ? listing : l)));

          if (me && outbidUserId === me.id) {
            pushNotification({
              type: 'outbid',
              title: 'Outbid',
              body: `${listing.title} is now ${formatCurrency(listing.currentBid)}`,
              listingId: listing.id,
            });
          } else if (me && newBid.bidderId !== me.id && listing.watcherIds.includes(me.id)) {
            pushNotification({
              type: 'bid',
              title: 'New bid',
              body: `${formatCurrency(listing.currentBid)} on ${listing.title}`,
              listingId: listing.id,
            });
          }
          break;
        }
        case 'auction:ended': {
          const ended = event.payload.listing;
          setListings((prev) => prev.map((l) => (l.id === ended.id ? ended : l)));
          if (event.payload.categoryCounts) {
            setCategoryCounts(event.payload.categoryCounts);
          }
          if (me && ended.highBidderId === me.id) {
            pushNotification({
              type: 'won',
              title: 'Auction won',
              body: `You won ${ended.title} for ${formatCurrency(ended.currentBid)}.`,
              listingId: ended.id,
            });
          }
          break;
        }
        case 'offer:created': {
          const offer = event.payload.offer;
          setOffers((prev) => (prev.some((o) => o.id === offer.id) ? prev : [offer, ...prev]));
          if (me && offer.sellerId === me.id) {
            pushNotification({
              type: 'offer',
              title: 'New offer',
              body: `${offer.buyerName} offered ${formatCurrency(offer.amount)}`,
              listingId: offer.listingId,
            });
          }
          break;
        }
        case 'offer:updated': {
          const offer = event.payload.offer;
          setOffers((prev) => prev.map((o) => (o.id === offer.id ? offer : o)));
          if (me && offer.buyerId === me.id) {
            pushNotification({
              type: 'offer',
              title: `Offer ${offer.status}`,
              body: `${offer.listingTitle}${
                offer.counterAmount ? ` · ${formatCurrency(offer.counterAmount)}` : ''
              }`,
              listingId: offer.listingId,
            });
          }
          break;
        }
        case 'order_request:created': {
          const req = event.payload.request;
          setOrderRequests((prev) => (prev.some((r) => r.id === req.id) ? prev : [req, ...prev]));
          if (me && req.sellerId === me.id) {
            pushNotification({
              type: 'request',
              title: 'New order request',
              body: `${req.buyerName} wants to order ${req.listingTitle}`,
              listingId: req.listingId,
            });
          }
          break;
        }
        case 'order_request:updated': {
          const req = event.payload.request;
          setOrderRequests((prev) =>
            prev.some((r) => r.id === req.id)
              ? prev.map((r) => (r.id === req.id ? req : r))
              : [req, ...prev]
          );
          if (me && req.buyerId === me.id) {
            if (req.status === 'available' && !autoOpenedRequestIdsRef.current.has(req.id)) {
              autoOpenedRequestIdsRef.current.add(req.id);
              pushNotification({
                type: 'request',
                title: 'Item available — ready to pay',
                body: `${req.listingTitle} confirmed by seller. Choose payment method now.`,
                listingId: req.listingId,
              });
              openCheckoutFromOrderRequest(req);
            } else if (req.status === 'unavailable') {
              pushNotification({
                type: 'request',
                title: 'Item unavailable',
                body: `${req.sellerName} marked ${req.listingTitle} as unavailable.`,
                listingId: req.listingId,
              });
            }
          }
          break;
        }
        case 'order:created': {
          const order = event.payload.order;
          setOrders((prev) => (prev.some((o) => o.id === order.id) ? prev : [order, ...prev]));
          if (me && order.items.some((i) => i.sellerId === me.id)) {
            pushNotification({
              type: 'escrow',
              title: 'New order',
              body: `${order.buyerName} paid ${formatCurrency(order.total)} (held safely).`,
            });
          }
          break;
        }
        case 'order:updated': {
          const order = event.payload.order;
          const ownershipRec = event.payload.ownershipRecord;
          setOrders((prev) =>
            prev.some((o) => o.id === order.id)
              ? prev.map((o) => (o.id === order.id ? order : o))
              : [order, ...prev]
          );
          if (ownershipRec) {
            setOwnershipRecords((prev) =>
              prev.some((r) => r.id === ownershipRec.id) ? prev : [ownershipRec, ...prev]
            );
          }
          if (me && order.escrowStatus === 'RELEASED_TO_SELLER' && order.items.some((i) => i.sellerId === me.id)) {
            pushNotification({
              type: 'payout',
              title: 'Payout cleared',
              body: `${formatCurrency(order.sellerNetPayout)} cleared for bank withdrawal.`,
            });
          } else if (me && order.escrowStatus === 'REFUNDED' && (order.buyerId === me.id || order.items.some((i) => i.sellerId === me.id))) {
            pushNotification({
              type: 'escrow',
              title: 'Order refunded',
              body: `Order #${order.id} cancelled and ${formatCurrency(order.total)} refunded.`,
            });
          } else if (
            me &&
            order.buyerId === me.id &&
            order.escrowStatus === 'HELD_IN_ESCROW' &&
            order.paymentType === 'pay_on_delivery' &&
            order.podBalanceConfirmed &&
            !order.deliveryPinLocked
          ) {
            pushNotification({
              type: 'escrow',
              title: `PIN Unlocked for #${order.id}`,
              body: 'Payment confirmed! Check your Ownership Pass to view your 4-digit Handover PIN.',
            });
          } else if (
            me &&
            order.buyerId === me.id &&
            order.escrowStatus === 'HELD_IN_ESCROW' &&
            (order.status === 'Confirmed & Packed' ||
              order.status === 'Dropped at Station' ||
              order.status === 'Shipped to Hub' ||
              order.status === 'Ready at Pickup Station' ||
              order.status === 'Ready for Pickup' ||
              order.status === 'Sent by Courier' ||
              order.status === 'Out for Delivery')
          ) {
            pushNotification({
              type: 'escrow',
              title: `Order #${order.id}: ${order.status}`,
              body: order.pickupStationName
                ? `${order.pickupStationName} · Show your Ownership Pass + National ID to collect.`
                : 'Check your Ownership Pass in My Orders for collection details.',
            });
          }
          break;
        }
        case 'treasury:updated': {
          break;
        }
        case 'payout:updated': {
          const {
            userId,
            availablePayoutBalance,
            totalWithdrawnToBank,
            bankAccountMasked,
            withdrawal,
          } = event.payload;
          setCurrentUser((prev) =>
            prev && prev.id === userId
              ? {
                  ...prev,
                  availablePayoutBalance,
                  totalWithdrawnToBank,
                  ...(bankAccountMasked !== undefined ? { bankAccountMasked } : {}),
                }
              : prev
          );
          if (withdrawal && me && me.id === userId) {
            setBankWithdrawals((prev) =>
              prev.some((w) => w.id === withdrawal.id) ? prev : [withdrawal, ...prev]
            );
          }
          break;
        }
        case 'shop:updated': {
          const { sellerId, shopProfile } = event.payload;
          setCurrentUser((prev) =>
            prev && prev.id === sellerId
              ? {
                  ...prev,
                  shopProfile,
                }
              : prev
          );
          setListings((prev) =>
            prev.map((l) =>
              l.sellerId === sellerId
                ? {
                    ...l,
                    sellerShopName: shopProfile.shopName || l.sellerShopName,
                    sellerShopTagline: shopProfile.shopTagline || l.sellerShopTagline,
                    sellerEmail: shopProfile.shopEmail || l.sellerEmail,
                    sellerPhone: shopProfile.shopPhone || l.sellerPhone,
                    sellerWhatsapp: shopProfile.shopWhatsapp || l.sellerWhatsapp,
                  }
                : l
            )
          );
          break;
        }
        case 'message:new': {
          const msg = event.payload.message;
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          if (me && msg.recipientId === me.id) {
            pushNotification({
              type: 'message',
              title: `Message from ${msg.senderName}`,
              body: msg.body,
              listingId: msg.listingId,
            });
          }
          break;
        }
        case 'typing:update': {
          const { threadId, userId, userName, isTyping } = event.payload;
          if (me && userId === me.id) return;
          setTypingMap((prev) => {
            const next = { ...prev };
            if (isTyping) next[threadId] = userName;
            else delete next[threadId];
            return next;
          });
          break;
        }
        case 'mpesa:payment_updated': {
          const { payment, order } = event.payload;
          setActiveMpesaPayment((prev) =>
            !prev || prev.id === payment.id ? payment : prev
          );
          if (payment.status === 'completed') {
            if (order) {
              setMpesaCompletedOrder(order);
              setOrders((prev) =>
                prev.some((o) => o.id === order.id)
                  ? prev.map((o) => (o.id === order.id ? order : o))
                  : [order, ...prev]
              );
              if (payment.purpose === 'order') {
                setCart([]);
                setCheckoutOrderRequestId(null);
                setCheckoutFocusPayment(false);
              }
              syncOrderToFirestore(order, order.sellerFirebaseUid).catch(() => {});
              pushNotification({
                type: 'mpesa',
                title:
                  payment.purpose === 'pod_balance'
                    ? 'PIN Unlocked via M-Pesa'
                    : 'M-Pesa Payment Confirmed',
                body:
                  payment.purpose === 'pod_balance'
                    ? `Receipt ${payment.mpesaReceiptNumber || payment.checkoutRequestId} · Check your Ownership Pass for your 4-digit PIN.`
                    : `Receipt ${payment.mpesaReceiptNumber || payment.checkoutRequestId} · ${formatCurrency(
                        payment.amount
                      )} held safely.`,
              });
            } else {
              pushNotification({
                type: 'mpesa',
                title: 'M-Pesa Payment Confirmed',
                body: `${formatCurrency(payment.amount)} confirmed via M-Pesa (${
                  payment.mpesaReceiptNumber || 'Confirmed'
                }).`,
              });
            }
          } else if (payment.status === 'failed' || payment.status === 'cancelled') {
            pushNotification({
              type: 'mpesa',
              title: payment.status === 'cancelled' ? 'M-Pesa Cancelled' : 'M-Pesa Failed',
              body: payment.resultDesc || 'M-Pesa request did not complete.',
            });
          }
          break;
        }
        case 'email:notification_sent': {
          const { entry } = event.payload;
          setEmailLogs((prev) =>
            prev.some((x) => x.id === entry.id) ? prev : [entry, ...prev].slice(0, 25)
          );
          break;
        }
        case 'feedback:added': {
          const { sellerId, feedbackScore, positivePercent } = event.payload;
          setListings((prev) =>
            prev.map((l) =>
              l.sellerId === sellerId
                ? {
                    ...l,
                    sellerFeedbackCount: feedbackScore,
                    sellerFeedbackPercent: positivePercent,
                  }
                : l
            )
          );
          break;
        }
        case 'developer:reminder': {
          const { reminder } = event.payload;
          setUserReminders((prev) =>
            prev.some((r) => r.id === reminder.id) ? prev : [reminder, ...prev]
          );
          pushNotification({
            type: 'reminder',
            title: reminder.title,
            body: reminder.message,
          });
          break;
        }
        case 'app:reset': {
          setListings([]);
          setCategoryCounts({});
          setRecentlyViewedIds([]);
          setSelectedListingId(null);
          setOffers([]);
          setOrders([]);
          setBankWithdrawals([]);
          setOwnershipRecords([]);
          setOrderRequests([]);
          setMessages([]);
          setPeerContacts({});
          setUserReminders([]);
          setCart([]);
          setEmailLogs([]);
          setActiveMpesaPayment(null);
          setMpesaCompletedOrder(null);
          setRoute('home');
          pushNotification({
            type: 'order',
            title: 'Marketplace Refreshed',
            body: 'App data has been cleared for a fresh start.',
          });
          break;
        }
      }
    },
    [pushNotification, refreshUserPrivateState, openCheckoutFromOrderRequest]
  );

  const { status: wsStatus, sendTyping, sendListingView } = useMarketplaceSocket({
    token,
    onEvent: handleWsEvent,
  });

  useEffect(() => {
    if (route === 'item' && selectedListingId) {
      sendListingView(selectedListingId);
    } else {
      sendListingView(null);
    }
  }, [route, selectedListingId, sendListingView]);

  const handleDismissReminder = async (reminderId: string) => {
    setUserReminders((prev) =>
      prev.map((r) => (r.id === reminderId ? { ...r, readAt: Date.now() } : r))
    );
    markReminderReadInFirestore(reminderId).catch(() => {});
    if (token) {
      await fetch(`/api/reminders/${encodeURIComponent(reminderId)}/read`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  };

  const handleNavigate = (
    nextRoute: AppRoute,
    options?: {
      category?: CategoryId;
      format?: 'all' | 'auction' | 'buy_it_now';
      tab?: string;
      sellerTab?: SellerTab;
    }
  ) => {
    if (options?.category !== undefined) setSelectedCategory(options.category);
    if (options?.format !== undefined) setFormatFilter(options.format);
    if (options?.tab) setMyEmartTab(options.tab as MyEmartTab);
    if (options?.sellerTab) setSellerTab(options.sellerTab);
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectListing = useCallback((listingId: string) => {
    setSelectedListingId(listingId);
    setRecentlyViewedIds((prev) => [listingId, ...prev.filter((id) => id !== listingId)].slice(0, 8));
    setRoute('item');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (!listingsRef.current.some((l) => l.id === listingId)) {
      fetch(`/api/listings/${encodeURIComponent(listingId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.listing) {
            const fetched = d.listing as Listing;
            setListings((prev) => (prev.some((l) => l.id === fetched.id) ? prev : [...prev, fetched]));
          }
        })
        .catch(() => {});
    }
  }, []);

  const syncFirebaseAccountSession = async (
    authToken: string,
    email: string,
    password: string,
    mode: 'login' | 'register'
  ) => {
    const fbToken = await ensureFirebaseEmailSession(email, password, mode);
    if (!fbToken) return;
    try {
      const linkRes = await fetch('/api/auth/firebase-link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ idToken: fbToken }),
      });
      if (linkRes.ok) {
        const linkedData = await linkRes.json();
        if (linkedData.user) {
          setCurrentUser(linkedData.user);
          syncUserProfileToFirestore(linkedData.user).catch(() => {});
        }
      }
    } catch {
      // Non-blocking background link
    }
  };

  // Auth handlers
  const handleLogin = async (
    identifier: string,
    password: string,
    termsAccepted = true,
    termsVersion = ECOM_TERMS_VERSION
  ) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password, termsAccepted, termsVersion }),
    });
    const rawText = await res.text();
    let data: {
      token?: string;
      user?: UserPublic;
      error?: string;
    } = {};
    try {
      data = rawText ? (JSON.parse(rawText) as typeof data) : {};
    } catch {
      data = {};
    }
    if (!res.ok) {
      const errMsg = typeof data.error === 'string' ? data.error : 'Invalid credentials.';
      if (
        res.status === 401 &&
        identifier.includes('@') &&
        !errMsg.includes('Continue with Google')
      ) {
        const fbToken = await ensureFirebaseEmailSession(identifier, password, 'login');
        if (fbToken) {
          return await handleFirebaseLogin(fbToken, termsAccepted, termsVersion);
        }
      }
      return { ok: false, error: errMsg };
    }
    if (!data.token || !data.user) {
      return { ok: false, error: 'Invalid response from authentication server.' };
    }
    explicitLogoutRef.current = false;
    setToken(data.token);
    setCurrentUser(data.user);
    await syncFirebaseAccountSession(data.token, data.user.email || identifier, password, 'login');
    return { ok: true };
  };

  const handleFirebaseLogin = async (
    idToken: string,
    termsAccepted = true,
    termsVersion = ECOM_TERMS_VERSION
  ) => {
    const completeFallbackLogin = async (): Promise<{ ok: boolean; error?: string }> => {
      const fbUser = auth.currentUser;
      if (!fbUser || !termsAccepted) {
        return {
          ok: false,
          error: 'Could not reach authentication server. Please check your connection.',
        };
      }
      const displayName = fbUser.displayName || fbUser.email?.split('@')[0] || 'ecom Member';
      const initials =
        displayName
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((p) => p[0]?.toUpperCase() || '')
          .join('') || 'EC';
      const baseUser: UserPublic = {
        id: `fb-${fbUser.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)}`,
        firebaseUid: fbUser.uid,
        username: (fbUser.email || fbUser.uid).split('@')[0] || 'member',
        displayName,
        email: fbUser.email || '',
        phone: '',
        whatsapp: '',
        avatarInitials: initials,
        location: 'Worldwide',
        availablePayoutBalance: 0,
        totalWithdrawnToBank: 0,
        feedbackScore: 0,
        positivePercent: 100,
        itemsSold: 0,
        memberSince: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
        termsAcceptedVersion: termsVersion,
        termsAcceptedAt: Date.now(),
      };
      const hydratedUser = await hydrateUserProfileFromFirestore(fbUser.uid, baseUser);
      await persistGoogleTermsInFirestore(hydratedUser.termsAcceptedVersion || termsVersion, hydratedUser);
      useFirebaseBearerRef.current = true;
      explicitLogoutRef.current = false;
      setToken(idToken);
      setCurrentUser(hydratedUser);
      syncUserProfileToFirestore(hydratedUser).catch(() => {});
      return { ok: true };
    };

    let res: Response;
    try {
      res = await fetch('/api/auth/firebase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken, termsAccepted, termsVersion }),
      });
    } catch {
      return await completeFallbackLogin();
    }

    const rawText = await res.text();
    let data: {
      token?: string;
      useFirebaseBearerToken?: boolean;
      user?: UserPublic;
      error?: string;
      emailNotification?: EmailNotificationLogEntry | null;
    } = {};
    try {
      data = rawText ? (JSON.parse(rawText) as typeof data) : {};
    } catch {
      data = {};
    }

    if (!res.ok) {
      if ((res.status === 404 || res.status >= 500) && auth.currentUser && termsAccepted) {
        return await completeFallbackLogin();
      }
      return {
        ok: false,
        error:
          data.error ||
          (res.status === 404
            ? 'Authentication API route (/api/auth/firebase) is not reachable on this deployment.'
            : `Sign-in failed (${res.status}). Please try again.`),
      };
    }

    if (!data.token || !data.user) {
      if (auth.currentUser && termsAccepted) {
        return await completeFallbackLogin();
      }
      return { ok: false, error: 'Invalid response from authentication server.' };
    }

    const targetUid = auth.currentUser?.uid || data.user.firebaseUid || '';
    const hydratedUser = targetUid
      ? await hydrateUserProfileFromFirestore(targetUid, data.user)
      : data.user;
    if (termsAccepted) {
      persistGoogleTermsInFirestore(
        hydratedUser.termsAcceptedVersion || termsVersion,
        hydratedUser
      ).catch(() => {});
    }

    useFirebaseBearerRef.current = Boolean(data.useFirebaseBearerToken);
    explicitLogoutRef.current = false;
    setToken(data.token);
    setCurrentUser(hydratedUser);
    syncUserProfileToFirestore(hydratedUser).catch(() => {});
    if (data.emailNotification) {
      const eml = data.emailNotification;
      setEmailLogs((prev) => [eml, ...prev]);
      pushNotification({
        type: 'order',
        title: eml.status === 'sent' ? 'Welcome email sent' : 'Welcome email queued',
        body: eml.detail,
      });
    }
    return { ok: true };
  };

  const handleRegister = async (params: {
    displayName: string;
    email: string;
    password: string;
    location: string;
    phone: string;
    whatsapp: string;
    termsAccepted: boolean;
    termsVersion: string;
  }) => {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const rawText = await res.text();
    let data: {
      token?: string;
      user?: UserPublic;
      error?: string;
      emailNotification?: EmailNotificationLogEntry | null;
    } = {};
    try {
      data = rawText ? (JSON.parse(rawText) as typeof data) : {};
    } catch {
      data = {};
    }
    if (!res.ok) return { ok: false, error: data.error || 'Could not create account.' };
    if (!data.token || !data.user) {
      return { ok: false, error: 'Invalid response from registration server.' };
    }
    explicitLogoutRef.current = false;
    setToken(data.token);
    setCurrentUser(data.user);
    await syncFirebaseAccountSession(data.token, params.email, params.password, 'register');
    if (data.emailNotification) {
      const eml = data.emailNotification;
      setEmailLogs((prev) => [eml, ...prev]);
      pushNotification({
        type: 'order',
        title: eml.status === 'sent' ? 'Welcome email sent' : 'Account email notification',
        body: eml.detail,
      });
    }
    return { ok: true };
  };

  const handleUpdateProfile = async (params: {
    displayName: string;
    location: string;
    phone: string;
    whatsapp: string;
  }) => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    const res = await fetch('/api/auth/profile', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    setCurrentUser(data.user);
    syncUserProfileToFirestore(data.user).catch(() => {});
    return { ok: true };
  };

  const handleSaveShopProfile = async (profile: Partial<ShopProfile>) => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    const res = await fetch('/api/shop/profile', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(profile),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (data.user) {
      setCurrentUser(data.user);
      syncUserProfileToFirestore(data.user).catch(() => {});
    }
    pushNotification({
      type: 'payout',
      title: 'Shop Info Updated',
      body: `${profile.shopName || 'My ecom Shop'} details are now live to buyers.`,
    });
    return { ok: true };
  };

  const handleSaveBankAccount = async (payload: {
    bankName: string;
    accountHolderName: string;
    accountNumber: string;
    branchOrSwiftCode?: string;
    accountType?: 'checking' | 'savings' | 'business';
    bankCountry?: string;
    currency?: 'KES' | 'USD';
  }) => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    const res = await fetch('/api/shop/bank-account', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (data.user) {
      setCurrentUser(data.user);
      syncUserProfileToFirestore(data.user).catch(() => {});
    }
    pushNotification({
      type: 'payout',
      title: 'Bank Account Attached',
      body: `${payload.bankName} (••••${payload.accountNumber.replace(/\D/g, '').slice(-4)}) ready for payouts.`,
    });
    return { ok: true };
  };

  const handleWithdrawToBank = async (amount: number) => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    const res = await fetch('/api/shop/withdraw', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ amount }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (data.user) {
      setCurrentUser(data.user);
      syncUserProfileToFirestore(data.user).catch(() => {});
    }
    if (data.withdrawal) {
      const wd = data.withdrawal as BankWithdrawal;
      setBankWithdrawals((prev) => (prev.some((w) => w.id === wd.id) ? prev : [wd, ...prev]));
      syncSellerWithdrawalToFirestore(wd).catch(() => {});
      pushNotification({
        type: 'payout',
        title: `Bank Withdrawal ${wd.referenceCode}`,
        body: `${formatCurrency(wd.amount)} sent to ${wd.bankName} (••••${wd.accountLast4}).`,
      });
      return { ok: true, withdrawal: wd };
    }
    return { ok: true };
  };

  const handleInitiateMpesaCheckout = async (params: MpesaCheckoutPayload) => {
    if (!token) {
      openAuthModal('pay via M-Pesa and receive your Ownership Pass');
      return { ok: false, error: 'Account required to continue.' };
    }
    setMpesaCompletedOrder(null);
    const res = await fetch('/api/mpesa/stk-push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ purpose: 'order', ...params }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    setActiveMpesaPayment(data.payment as MpesaPaymentAttempt);
    return { ok: true, payment: data.payment as MpesaPaymentAttempt };
  };

  const handleInitiatePodMpesaPayment = async (orderId: string, phone: string) => {
    if (!token) {
      openAuthModal('unlock your 4-digit Handover PIN');
      return { ok: false, error: 'Account required to continue.' };
    }
    const res = await fetch('/api/mpesa/stk-push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ purpose: 'pod_balance', orderId, phone }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    setActiveMpesaPayment(data.payment as MpesaPaymentAttempt);
    return { ok: true, payment: data.payment as MpesaPaymentAttempt };
  };

  const handleCheckMpesaStatus = async (paymentId: string) => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    const res = await fetch(`/api/mpesa/stk-status/${encodeURIComponent(paymentId)}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (data.payment) setActiveMpesaPayment(data.payment as MpesaPaymentAttempt);
    if (data.order) {
      const ord = data.order as Order;
      setMpesaCompletedOrder(ord);
      setOrders((prev) =>
        prev.some((o) => o.id === ord.id)
          ? prev.map((o) => (o.id === ord.id ? ord : o))
          : [ord, ...prev]
      );
      if ((data.payment as MpesaPaymentAttempt | undefined)?.purpose !== 'pod_balance') {
        setCart([]);
        setCheckoutOrderRequestId(null);
        setCheckoutFocusPayment(false);
      }
      syncOrderToFirestore(ord, ord.sellerFirebaseUid).catch(() => {});
    }
    if (data.user) setCurrentUser(data.user);
    return { ok: true, payment: data.payment as MpesaPaymentAttempt, order: data.order as Order | undefined };
  };

  const handleConfirmMpesaSandboxPin = async (
    paymentId: string,
    action: 'confirm' | 'cancel',
    pin?: string
  ) => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    const res = await fetch(`/api/mpesa/pin-confirm/${encodeURIComponent(paymentId)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, pin }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (data.payment) setActiveMpesaPayment(data.payment as MpesaPaymentAttempt);
    if (data.order) {
      const ord = data.order as Order;
      setMpesaCompletedOrder(ord);
      setOrders((prev) =>
        prev.some((o) => o.id === ord.id)
          ? prev.map((o) => (o.id === ord.id ? ord : o))
          : [ord, ...prev]
      );
      if ((data.payment as MpesaPaymentAttempt | undefined)?.purpose !== 'pod_balance') {
        setCart([]);
        setCheckoutOrderRequestId(null);
        setCheckoutFocusPayment(false);
      }
      syncOrderToFirestore(ord, ord.sellerFirebaseUid).catch(() => {});
    }
    if (data.user) setCurrentUser(data.user);
    return { ok: true, payment: data.payment as MpesaPaymentAttempt, order: data.order as Order | undefined };
  };

  const handleUpdateNotificationPreferences = async (prefs: {
    notificationChannel: NotificationChannel;
    emailNotificationsEnabled?: boolean;
    phoneNotificationsEnabled?: boolean;
  }) => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    const res = await fetch('/api/notifications/preferences', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(prefs),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    setCurrentUser(data.user);
    syncUserProfileToFirestore(data.user).catch(() => {});
    return { ok: true };
  };

  const handleSendTestNotification = async (channel?: NotificationChannel) => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    const res = await fetch('/api/notifications/test-email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ channel }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    const incomingEntries: EmailNotificationLogEntry[] = Array.isArray(data.entries)
      ? data.entries
      : data.entry
      ? [data.entry]
      : [];
    if (incomingEntries.length > 0) {
      setEmailLogs((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        const fresh = incomingEntries.filter((x) => !seen.has(x.id));
        return [...fresh, ...prev].slice(0, 25);
      });
      return { ok: true, entry: incomingEntries[0], entries: incomingEntries };
    }
    return { ok: true };
  };

  const handleEnableWebPush = async () => {
    if (!token || !currentUser) return { ok: false, error: 'Sign in required.' };
    const res = await subscribeBrowserToWebPush(token);
    if (!res.ok) return { ok: false, error: res.error };
    setPushEnabled(true);
    setCurrentUser((prev) => (prev ? { ...prev, pushNotificationsEnabled: true } : prev));
    const subId = res.subscriptionId || `sub_${Date.now()}`;
    activePushSubIdRef.current = subId;
    syncPushSubscriptionToFirestore({
      id: subId,
      userId: currentUser.id,
      endpoint: res.subscription.endpoint,
      userAgent: navigator.userAgent,
      enabled: true,
    }).catch(() => {});
    syncUserPrivateStateToFirestore({
      email: currentUser.email,
      userId: currentUser.id,
      pushNotificationsEnabled: true,
    }).catch(() => {});
    pushNotification({
      type: 'order',
      title: 'Web Push Enabled',
      body: 'Live alerts for orders, bids, chats, and payouts are active on this device.',
    });
    return { ok: true };
  };

  const handleDisableWebPush = async () => {
    if (!token || !currentUser) return { ok: false, error: 'Sign in required.' };
    const res = await unsubscribeBrowserFromWebPush(token);
    if (!res.ok) return { ok: false, error: res.error };
    setPushEnabled(false);
    setCurrentUser((prev) => (prev ? { ...prev, pushNotificationsEnabled: false } : prev));
    if (activePushSubIdRef.current) {
      removePushSubscriptionFromFirestore(activePushSubIdRef.current).catch(() => {});
      activePushSubIdRef.current = null;
    }
    syncUserPrivateStateToFirestore({
      email: currentUser.email,
      userId: currentUser.id,
      pushNotificationsEnabled: false,
    }).catch(() => {});
    return { ok: true };
  };

  const handleTestWebPush = async () => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    return triggerTestWebPush(token);
  };

  const handleLogout = () => {
    explicitLogoutRef.current = true;
    useFirebaseBearerRef.current = false;
    setToken(null);
    setCurrentUser(null);
    setPushEnabled(false);
    signOutFirebase().catch(() => {});
  };

  // Marketplace Actions
  const handleToggleWatch = useCallback(async (listingId: string) => {
    const activeToken = tokenRef.current;
    if (!activeToken) {
      openAuthModal('save items to your watchlist');
      return;
    }
    const res = await fetch(`/api/listings/${encodeURIComponent(listingId)}/watch`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${activeToken}` },
    });
    if (res.ok) {
      const data = await res.json();
      setListings((prev) => prev.map((l) => (l.id === data.listing.id ? data.listing : l)));
      syncListingToFirestore(data.listing as Listing).catch(() => {});
    }
  }, [openAuthModal]);

  const handlePlaceBid = async (listingId: string, amount: number) => {
    if (!token) {
      openAuthModal('place a live bid');
      return { ok: false, error: 'Account required to continue.' };
    }
    const res = await fetch(`/api/listings/${encodeURIComponent(listingId)}/bid`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ amount }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    setListings((prev) => prev.map((l) => (l.id === data.listing.id ? data.listing : l)));
    syncListingToFirestore(data.listing as Listing).catch(() => {});
    return { ok: true };
  };

  const handleMakeOffer = async (listingId: string, amount: number, note: string) => {
    if (!token) {
      openAuthModal('send a price offer to the seller');
      return { ok: false, error: 'Account required to continue.' };
    }
    const res = await fetch(`/api/listings/${encodeURIComponent(listingId)}/offers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ amount, note }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (data.offer) {
      const offer = data.offer as OfferEntry;
      const sellerUid =
        listingsRef.current.find((l) => l.id === offer.listingId)?.sellerFirebaseUid ||
        shopsByIdRef.current[offer.sellerId]?.firebaseUid;
      syncOfferToFirestore(offer, sellerUid).catch(() => {});
    }
    return { ok: true };
  };

  const handleRespondOffer = async (
    offerId: string,
    action: 'accept' | 'decline' | 'counter',
    counterAmount?: number
  ) => {
    if (!token) return;
    const res = await fetch(`/api/offers/${encodeURIComponent(offerId)}/respond`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, counterAmount }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.offer) syncOfferToFirestore(data.offer as OfferEntry).catch(() => {});
      if (data.request) {
        const reqItem = data.request as OrderRequest;
        setOrderRequests((prev) =>
          prev.some((r) => r.id === reqItem.id)
            ? prev.map((r) => (r.id === reqItem.id ? reqItem : r))
            : [reqItem, ...prev]
        );
      }
    }
  };

  const parseJsonSafe = async (res: Response): Promise<Record<string, unknown>> => {
    try {
      const raw = await res.text();
      if (!raw) return {};
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  };

  const fetchWithAuthRetry = async (
    url: string,
    init: RequestInit,
    baseHeaders: Record<string, string> = {}
  ): Promise<Response> => {
    const buildHeaders = async (forceRefresh: boolean): Promise<Record<string, string>> => {
      const fbToken = auth.currentUser ? await getCurrentFirebaseIdToken(forceRefresh) : null;
      const bearer = useFirebaseBearerRef.current && fbToken ? fbToken : tokenRef.current || fbToken || '';
      if (forceRefresh && useFirebaseBearerRef.current && fbToken && fbToken !== tokenRef.current) {
        setToken(fbToken);
      }
      const headers: Record<string, string> = { ...baseHeaders };
      if (bearer) {
        headers.Authorization = `Bearer ${bearer}`;
      }
      if (fbToken) {
        headers['X-Firebase-Token'] = fbToken;
      }
      return headers;
    };

    const firstHeaders = await buildHeaders(false);
    const firstRes = await fetch(url, { ...init, headers: firstHeaders });
    if (firstRes.status === 401 && auth.currentUser) {
      const retryHeaders = await buildHeaders(true);
      return fetch(url, { ...init, headers: retryHeaders });
    }
    return firstRes;
  };

  const handleUploadMedia = async (
    blob: Blob,
    filename?: string,
    folder: 'listings' | 'orders' = 'listings'
  ) => {
    if (!token && !auth.currentUser) {
      setAuthModalOpen(true);
      return { ok: false, error: 'Sign in required.' };
    }
    try {
      // Try Firebase Cloud Storage first (fast circuit-breaker protected), then server binary upload
      const cloudUpload = await uploadMediaToFirebaseStorage(blob, folder, filename);
      if (cloudUpload.ok) {
        return cloudUpload;
      }

      const cleanMime = (blob.type || 'application/octet-stream').split(';')[0].trim();
      const res = await fetchWithAuthRetry(
        '/api/uploads/media',
        { method: 'POST', body: blob },
        { 'Content-Type': cleanMime || 'application/octet-stream' }
      );
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        if (res.status === 413) {
          return {
            ok: false,
            error: 'File is too large to upload. Please select a smaller photo or video.',
          };
        }
        return {
          ok: false,
          error:
            (typeof data.error === 'string' && data.error) ||
            `Upload failed (${res.status}). Please try again.`,
        };
      }
      return {
        ok: true,
        url: data.url as string,
        kind: (data.kind as 'image' | 'video') || 'image',
      };
    } catch {
      return {
        ok: false,
        error: 'Network error uploading media. Please check your connection and try again.',
      };
    }
  };

  const handlePublishListing = async (payload: Record<string, unknown>) => {
    if (!token && !auth.currentUser) {
      openAuthModal('sell an item on ecom');
      return { ok: false, error: 'Account required to continue.' };
    }

    const upsertPublishedListing = (created: Listing) => {
      setListings((prev) =>
        prev.some((l) => l.id === created.id)
          ? prev.map((l) => (l.id === created.id ? created : l))
          : [created, ...prev]
      );
      if (created.status === 'active') {
        setCategoryCounts((prev) => ({
          ...prev,
          [created.category]: (prev[created.category] || 0) + 1,
        }));
      }
    };

    const tryDirectFirestorePublish = async (): Promise<
      { ok: true; listing: Listing } | { ok: false; error: string } | null
    > => {
      if (!currentUserRef.current || !auth.currentUser) return null;
      const seller = currentUserRef.current;
      const now = Date.now();
      const format =
        payload.format === 'auction' || payload.format === 'both' || payload.format === 'buy_it_now'
          ? payload.format
          : 'buy_it_now';
      const startPrice = Math.max(1, Number(payload.startingBid ?? payload.buyItNowPrice ?? 0));
      const binPrice =
        format === 'auction'
          ? undefined
          : typeof payload.buyItNowPrice === 'number' && payload.buyItNowPrice > 0
          ? payload.buyItNowPrice
          : startPrice;
      const cat =
        typeof payload.category === 'string' &&
        VALID_CATEGORY_IDS.includes(payload.category as Exclude<CategoryId, 'all'>)
          ? (payload.category as Exclude<CategoryId, 'all'>)
          : 'electronics';
      const fallbackId = `lst-${Math.random().toString(36).slice(2, 10)}`;
      const fallbackListing: Listing = {
        id: fallbackId,
        itemCode: `EM-${cat.slice(0, 3).toUpperCase()}-${fallbackId.slice(-6).toUpperCase()}`,
        title: String(payload.title || '').trim().slice(0, 160),
        subtitle: String(payload.subtitle || '').trim().slice(0, 200),
        description: String(payload.description || '').trim().slice(0, 4000),
        category: cat,
        condition: (payload.condition as Listing['condition']) || 'Pre-owned',
        format,
        acceptsOffers: Boolean(payload.acceptsOffers),
        allowsLocalPickup: Boolean(payload.allowsLocalPickup),
        deliveryMethods: Array.isArray(payload.deliveryMethods)
          ? (payload.deliveryMethods as Listing['deliveryMethods'])
          : ['pickup_station', 'door_delivery'],
        pickupCity: String(payload.pickupCity || seller.location || '').slice(0, 120),
        startingBid: startPrice,
        currentBid: binPrice ?? startPrice,
        buyItNowPrice: binPrice,
        bidCount: 0,
        stock: Math.max(1, Math.floor(Number(payload.stock ?? 1))),
        soldCount: 0,
        shippingCost: Math.max(0, Number(payload.shippingCost ?? 0)),
        shippingService: String(payload.shippingService || 'Courier or Meetup').slice(0, 80),
        returnsPolicy: String(payload.returnsPolicy || 'Held safely until delivery').slice(0, 240),
        location: seller.shopProfile?.shopAddress || seller.location,
        sellerId: seller.id,
        sellerFirebaseUid: auth.currentUser.uid,
        sellerName: seller.displayName,
        sellerShopName: seller.shopProfile?.shopName,
        sellerShopTagline: seller.shopProfile?.shopTagline,
        sellerPhone: seller.shopProfile?.shopPhone || seller.phone,
        sellerWhatsapp: seller.shopProfile?.shopWhatsapp || seller.whatsapp,
        sellerEmail: seller.shopProfile?.shopEmail || seller.email,
        sellerFeedbackPercent: seller.positivePercent,
        sellerFeedbackCount: seller.feedbackScore,
        images: Array.isArray(payload.images) ? (payload.images as string[]).slice(0, 6) : [],
        videoUrl: typeof payload.videoUrl === 'string' ? payload.videoUrl : undefined,
        choices: Array.isArray(payload.choices)
          ? (payload.choices as Listing['choices'])
          : undefined,
        specifics:
          payload.specifics && typeof payload.specifics === 'object'
            ? (payload.specifics as Record<string, string>)
            : {},
        watcherIds: [],
        endsAt: now + Math.max(1, Number(payload.durationHours ?? 48)) * 3600 * 1000,
        createdAt: now,
        status: 'active',
        bids: [],
      };
      const saved = await syncListingToFirestore(fallbackListing);
      if (!saved) return null;
      upsertPublishedListing(fallbackListing);
      return { ok: true, listing: fallbackListing };
    };

    try {
      const res = await fetchWithAuthRetry(
        '/api/listings',
        { method: 'POST', body: JSON.stringify(payload) },
        { 'Content-Type': 'application/json' }
      );
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        if (res.status === 404 || res.status >= 500) {
          const fallback = await tryDirectFirestorePublish();
          if (fallback) return fallback;
        }
        return {
          ok: false,
          error:
            (typeof data.error === 'string' && data.error) ||
            (res.status === 401
              ? 'Your session expired. Please sign in again to publish.'
              : `Could not publish listing (${res.status}).`),
        };
      }
      const created = data.listing as Listing | undefined;
      if (!created || !created.id) {
        return { ok: false, error: 'Server returned an incomplete listing response.' };
      }
      upsertPublishedListing(created);
      syncListingToFirestore(created).catch(() => {});
      return { ok: true, listing: created };
    } catch {
      const fallback = await tryDirectFirestorePublish();
      if (fallback) return fallback;
      return {
        ok: false,
        error: 'Network error while publishing. Please check your connection and try again.',
      };
    }
  };

  const handleUpdateInventory = async (
    listingId: string,
    payload: {
      stock?: number;
      buyItNowPrice?: number;
      status?: 'active' | 'ended';
      relist?: boolean;
      durationHours?: number;
    }
  ) => {
    if (!token && !auth.currentUser) return { ok: false, error: 'Sign in required.' };
    try {
      const res = await fetchWithAuthRetry(
        `/api/listings/${encodeURIComponent(listingId)}`,
        { method: 'PATCH', body: JSON.stringify(payload) },
        { 'Content-Type': 'application/json' }
      );
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        return {
          ok: false,
          error: (typeof data.error === 'string' && data.error) || 'Could not update listing.',
        };
      }
      if (data.listing) {
        const updated = data.listing as Listing;
        setListings((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
        syncListingToFirestore(updated).catch(() => {});
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error updating listing.' };
    }
  };

  const handleUpdateListingFull = async (
    listingId: string,
    payload: Record<string, unknown>
  ) => {
    if (!token && !auth.currentUser) return { ok: false, error: 'Sign in required.' };
    try {
      const res = await fetchWithAuthRetry(
        `/api/listings/${encodeURIComponent(listingId)}`,
        { method: 'PATCH', body: JSON.stringify(payload) },
        { 'Content-Type': 'application/json' }
      );
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        return {
          ok: false,
          error: (typeof data.error === 'string' && data.error) || 'Could not save listing changes.',
        };
      }
      if (data.listing) {
        const updated = data.listing as Listing;
        setListings((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
        syncListingToFirestore(updated).catch(() => {});
        return { ok: true, listing: updated };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error saving listing changes.' };
    }
  };

  const handleBulkUpdateListings = async (
    listingIds: string[],
    action: 'activate' | 'pause' | 'restock_plus' | 'discount_percent',
    value?: number
  ) => {
    if (!token && !auth.currentUser) return { ok: false, error: 'Sign in required.' };
    try {
      const res = await fetchWithAuthRetry(
        '/api/listings/bulk',
        { method: 'POST', body: JSON.stringify({ listingIds, action, value }) },
        { 'Content-Type': 'application/json' }
      );
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        return {
          ok: false,
          error: (typeof data.error === 'string' && data.error) || 'Could not apply bulk update.',
        };
      }
      const updatedList = (data.updated || []) as Listing[];
      if (updatedList.length > 0) {
        const byId = new Map(updatedList.map((u) => [u.id, u]));
        setListings((prev) => prev.map((l) => byId.get(l.id) ?? l));
        for (const u of updatedList) {
          syncListingToFirestore(u).catch(() => {});
        }
      }
      return { ok: true, updated: updatedList };
    } catch {
      return { ok: false, error: 'Network error applying bulk update.' };
    }
  };

  const handleDeleteListing = async (listingId: string) => {
    if (!token && !auth.currentUser) return { ok: false, error: 'Sign in required.' };
    try {
      const res = await fetchWithAuthRetry(`/api/listings/${encodeURIComponent(listingId)}`, {
        method: 'DELETE',
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        return {
          ok: false,
          error: (typeof data.error === 'string' && data.error) || 'Could not delete listing.',
        };
      }
      setListings((prev) => prev.filter((l) => l.id !== listingId));
      setCart((prev) => prev.filter((c) => c.listingId !== listingId));
      if (data.categoryCounts) {
        setCategoryCounts(data.categoryCounts as Record<string, number>);
      }
      deleteListingFromFirestore(listingId).catch(() => {});
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error deleting listing.' };
    }
  };

  const handleAddToCart = useCallback(
    (
      listingId: string,
      quantity: number,
      openCheckout = false,
      selectedChoices?: Record<string, string>,
      openDrawer = true
    ) => {
      const listing = listingsRef.current.find((l) => l.id === listingId);
      if (!listing || listing.stock < 1) return;

      const targetKey = getCartItemKey(listingId, selectedChoices);

      setCart((prev) => {
        const existing = prev.find((i) => getCartItemKey(i.listingId, i.selectedChoices) === targetKey);
        if (existing) {
          return prev.map((i) =>
            getCartItemKey(i.listingId, i.selectedChoices) === targetKey
              ? {
                  ...i,
                  quantity: Math.min(listing.stock, 99, i.quantity + quantity),
                }
              : i
          );
        }
        return [
          ...prev,
          {
            listingId,
            quantity: Math.min(listing.stock, 99, Math.max(1, quantity)),
            selectedChoices,
          },
        ];
      });

      if (openCheckout) {
        setCheckoutOrderRequestId(null);
        setCheckoutFocusPayment(false);
        setCartOpen(false);
        setCheckoutOpen(true);
      } else if (openDrawer) {
        setCartOpen(true);
      } else {
        pushNotification({
          type: 'order',
          title: 'Added to Cart',
          body: `${listing.title} · Tap Open Cart to checkout`,
          listingId: listing.id,
        });
      }
    },
    [pushNotification]
  );

  const handlePayWonAuction = (listing: Listing) => {
    if (!currentUser) {
      openAuthModal('pay for your won auction');
      return;
    }
    if (listing.status !== 'sold' || listing.highBidderId !== currentUser.id) return;
    setCart([{ listingId: listing.id, quantity: 1 }]);
    setCheckoutOrderRequestId(null);
    setCheckoutFocusPayment(false);
    setCartOpen(false);
    setCheckoutOpen(true);
  };

  const handleSendOrderRequest = async (
    listingId: string,
    quantity: number,
    selectedChoices?: Record<string, string>
  ) => {
    if (!token) {
      openAuthModal('place an order request');
      return { ok: false, error: 'Account required to continue.' };
    }
    const res = await fetch('/api/order-requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ listingId, quantity, selectedChoices }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    const created = data.request as OrderRequest;
    setOrderRequests((prev) =>
      prev.some((r) => r.id === created.id)
        ? prev.map((r) => (r.id === created.id ? created : r))
        : [created, ...prev]
    );
    const sellerUid =
      listingsRef.current.find((l) => l.id === created.listingId)?.sellerFirebaseUid ||
      shopsByIdRef.current[created.sellerId]?.firebaseUid;
    syncOrderRequestToFirestore(created, sellerUid).catch(() => {});
    return { ok: true, request: created };
  };

  const handleCancelOrderRequest = async (requestId: string) => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    const res = await fetch(`/api/order-requests/${encodeURIComponent(requestId)}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    const updated = data.request as OrderRequest;
    setOrderRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    syncOrderRequestToFirestore(updated).catch(() => {});
    return { ok: true };
  };

  const handleRespondOrderRequest = async (
    requestId: string,
    action: 'available' | 'unavailable',
    sellerNote?: string
  ) => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    const res = await fetch(`/api/order-requests/${encodeURIComponent(requestId)}/respond`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, sellerNote }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    const updated = data.request as OrderRequest;
    setOrderRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    syncOrderRequestToFirestore(updated).catch(() => {});
    return { ok: true };
  };

  const handlePlaceOrder = async (params: PlaceOrderPayload) => {
    if (!token) {
      openAuthModal('place an order and generate your Ownership Pass');
      return { ok: false, error: 'Account required to continue.' };
    }
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    setCart([]);
    setCheckoutOrderRequestId(null);
    setCheckoutFocusPayment(false);
    if (data.user) setCurrentUser(data.user);
    if (Array.isArray(data.updatedRequests) && data.updatedRequests.length > 0) {
      const byId = new Map((data.updatedRequests as OrderRequest[]).map((r) => [r.id, r]));
      setOrderRequests((prev) => prev.map((r) => byId.get(r.id) ?? r));
    }
    const createdOrder = data.order as Order;
    setOrders((prev) =>
      prev.some((o) => o.id === createdOrder.id)
        ? prev.map((o) => (o.id === createdOrder.id ? createdOrder : o))
        : [createdOrder, ...prev]
    );
    syncOrderToFirestore(createdOrder, createdOrder.sellerFirebaseUid).catch(() => {});
    return { ok: true, order: createdOrder };
  };

  const handleSchedulePickup = async (
    orderId: string,
    payload: { scheduledDate: string; timeWindow: string; meetupLocation: string; notes: string }
  ) => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/pickup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    setOrders((prev) => prev.map((o) => (o.id === data.order.id ? data.order : o)));
    return { ok: true };
  };

  const handleUpdateOrderStatus = async (
    orderId: string,
    status:
      | 'Confirmed & Packed'
      | 'Dropped at Station'
      | 'At Drop-off Station'
      | 'In Transit'
      | 'Shipped to Hub'
      | 'Ready at Pick-up Station'
      | 'Ready at Pickup Station'
      | 'Out for Delivery'
      | 'Ready for Pickup'
      | 'Sent by Courier',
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
    }
  ) => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status, dispatchInfo }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    const updatedOrder = data.order as Order;
    setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
    syncOrderToFirestore(updatedOrder, updatedOrder.sellerFirebaseUid).catch(() => {});
    return { ok: true };
  };

  const handleConfirmPodPayment = async (orderId: string, mpesaReceipt?: string) => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/confirm-pod-payment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(mpesaReceipt ? { mpesaReceipt } : {}),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    const updatedOrder = data.order as Order;
    setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
    syncOrderToFirestore(updatedOrder, updatedOrder.sellerFirebaseUid).catch(() => {});
    pushNotification({
      type: 'escrow',
      title: `4-Digit PIN Unlocked (#${updatedOrder.id})`,
      body: 'Open your Ownership Pass in My Orders to see your 4-digit Handover PIN.',
    });
    return { ok: true, order: updatedOrder };
  };

  const handleVerifyHandover = async (orderCode: string, pin: string) => {
    if (!token) {
      openAuthModal('verify station handover');
      return { ok: false, error: 'Account required to continue.' };
    }
    const res = await fetch('/api/orders/verify-handover', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ orderCode, pin }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    const updatedOrder = data.order as Order;
    const record = data.ownershipRecord as OwnershipRecord | undefined;
    setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
    if (record) {
      setOwnershipRecords((prev) =>
        prev.some((r) => r.id === record.id) ? prev : [record, ...prev]
      );
      syncOwnershipRecordToFirestore(record, updatedOrder.sellerFirebaseUid).catch(() => {});
    }
    syncOrderToFirestore(updatedOrder, updatedOrder.sellerFirebaseUid).catch(() => {});
    pushNotification({
      type: 'escrow',
      title: `Handover Verified (#${updatedOrder.id})`,
      body: `Ownership moved to buyer and ${formatCurrency(updatedOrder.sellerNetPayout)} released to seller.`,
    });
    return { ok: true, order: updatedOrder, ownershipRecord: record };
  };

  const handleConfirmDelivery = async (orderId: string, securityCode?: string) => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/confirm-delivery`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(securityCode ? { securityCode } : {}),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    const updatedOrder = data.order as Order;
    const record = data.ownershipRecord as OwnershipRecord | undefined;
    setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)));
    if (record) {
      setOwnershipRecords((prev) =>
        prev.some((r) => r.id === record.id) ? prev : [record, ...prev]
      );
      syncOwnershipRecordToFirestore(record, updatedOrder.sellerFirebaseUid).catch(() => {});
    }
    syncOrderToFirestore(updatedOrder, updatedOrder.sellerFirebaseUid).catch(() => {});
    pushNotification({
      type: 'escrow',
      title: 'Handover verified',
      body: `Seller paid ${formatCurrency(updatedOrder.sellerNetPayout)} · ${formatTollFeePercent(updatedOrder.tollFeeRate ?? 0.052)} protection fee settled.`,
    });
    return { ok: true };
  };

  const handleRefundOrder = async (orderId: string) => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/refund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    setOrders((prev) => prev.map((o) => (o.id === data.order.id ? data.order : o)));
    if (data.user && currentUser && data.order.buyerId === currentUser.id) {
      setCurrentUser(data.user);
    }
    syncOrderToFirestore(data.order as Order, (data.order as Order).sellerFirebaseUid).catch(() => {});
    pushNotification({
      type: 'escrow',
      title: 'Order cancelled & refunded',
      body: `Order #${data.order.id} cancelled and refunded to original payment method.`,
    });
    return { ok: true };
  };

  const handleSubmitFeedback = async (params: {
    orderId: string;
    listingId: string;
    rating: 'positive' | 'neutral' | 'negative';
    comment: string;
  }) => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    const res = await fetch(`/api/orders/${encodeURIComponent(params.orderId)}/feedback`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        listingId: params.listingId,
        rating: params.rating,
        comment: params.comment,
      }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    setOrders((prev) => prev.map((o) => (o.id === data.order.id ? data.order : o)));
    if (data.feedback) {
      syncReviewToFirestore(data.feedback).catch(() => {});
    }
    return { ok: true };
  };

  const handleContactSeller = (listing: Listing) => {
    if (!currentUser) {
      openAuthModal('message the seller');
      return;
    }
    const sortedUsers = [currentUser.id, listing.sellerId].sort().join('::');
    const threadId = `${listing.id}::${sortedUsers}`;
    setDraftListingTarget(listing);
    setDraftRecipientOverride({ id: listing.sellerId, name: listing.sellerName });
    setActiveThreadId(threadId);
    setRoute('messages');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenChatForListing = async (listingId: string, recipientId: string) => {
    if (!currentUser) {
      openAuthModal('open chat messages');
      return;
    }

    let listing = listings.find((l) => l.id === listingId);
    if (!listing) {
      try {
        const res = await fetch(`/api/listings/${encodeURIComponent(listingId)}`);
        if (res.ok) {
          const data = await res.json();
          if (data?.listing) {
            listing = data.listing as Listing;
            setListings((prev) =>
              prev.some((l) => l.id === listing!.id) ? prev : [...prev, listing!]
            );
          }
        }
      } catch {
        // Fallback to order item metadata below
      }
    }

    const orderWithPeer = orders.find(
      (o) =>
        o.items.some((i) => i.listingId === listingId) &&
        (o.buyerId === recipientId || o.items.some((i) => i.sellerId === recipientId))
    );
    const orderItem = orderWithPeer?.items.find((i) => i.listingId === listingId);

    if (!listing && orderItem) {
      listing = {
        id: listingId,
        title: orderItem.title,
        subtitle: '',
        description: '',
        category: 'electronics',
        condition: 'Pre-owned',
        format: 'buy_it_now',
        acceptsOffers: false,
        allowsLocalPickup: true,
        deliveryMethods: ['pickup'],
        pickupCity: '',
        startingBid: orderItem.unitPrice,
        currentBid: orderItem.unitPrice,
        buyItNowPrice: orderItem.unitPrice,
        bidCount: 0,
        stock: 1,
        soldCount: 1,
        shippingCost: 0,
        shippingService: '',
        returnsPolicy: '',
        location: '',
        sellerId: orderItem.sellerId,
        sellerName: orderItem.sellerName,
        sellerPhone: orderItem.sellerPhone || '',
        sellerWhatsapp: orderItem.sellerWhatsapp || orderItem.sellerPhone || '',
        sellerFeedbackPercent: 100,
        sellerFeedbackCount: 0,
        images: orderItem.image ? [orderItem.image] : [],
        videoUrl: '',
        specifics: {},
        watcherIds: [],
        endsAt: Date.now(),
        createdAt: Date.now(),
        status: 'sold',
        bids: [],
      };
    }

    if (!listing) return;

    const sortedUsers = [currentUser.id, recipientId].sort().join('::');
    const threadId = `${listing.id}::${sortedUsers}`;
    const peerName =
      recipientId === listing.sellerId
        ? listing.sellerName
        : orderWithPeer?.buyerName || 'Buyer';

    setDraftListingTarget(listing);
    setDraftRecipientOverride({ id: recipientId, name: peerName });
    setActiveThreadId(threadId);
    setRoute('messages');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSendMessage = async (params: {
    listingId: string;
    recipientId: string;
    body: string;
  }) => {
    if (!token) return { ok: false, error: 'Sign in required.' };
    const res = await fetch('/api/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    setDraftListingTarget(null);
    setDraftRecipientOverride(null);
    if (data.message) {
      const msg = data.message as ChatMessage;
      const recUid =
        shopsByIdRef.current[msg.recipientId]?.firebaseUid ||
        listingsRef.current.find((l) => l.id === msg.listingId && l.sellerId === msg.recipientId)
          ?.sellerFirebaseUid;
      syncMessageToFirestore(msg, recUid).catch(() => {});
    }
    return { ok: true, threadId: data.message.threadId as string };
  };

  const handleMarkThreadRead = async (threadId: string) => {
    if (!token || !currentUser) return;
    setMessages((prev) =>
      prev.map((m) =>
        m.threadId === threadId && m.recipientId === currentUser.id ? { ...m, read: true } : m
      )
    );
    await fetch('/api/messages/read', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ threadId }),
    });
  };

  const handleSubmitScamReport = async (params: {
    targetType: 'listing' | 'message' | 'user';
    targetId: string;
    reason: ScamReportReason;
    details: string;
  }) => {
    if (!token) {
      openAuthModal('submit a safety report');
      return { ok: false, error: 'Account required to continue.' };
    }
    const res = await fetch('/api/safety/report', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (data.report) {
      syncScamReportToFirestore(data.report as ScamReport).catch(() => {});
    }
    pushNotification({
      type: 'safety',
      title: 'Safety Report Submitted',
      body: 'Thank you. Our team reviews suspicious listings and chats promptly.',
    });
    return { ok: true };
  };

  const watchedIds = useMemo(() => {
    if (!currentUser) return new Set<string>();
    return new Set(listings.filter((l) => l.watcherIds.includes(currentUser.id)).map((l) => l.id));
  }, [listings, currentUser]);

  const unreadMessagesCount = useMemo(() => {
    if (!currentUser) return 0;
    return messages.filter((m) => m.recipientId === currentUser.id && !m.read).length;
  }, [messages, currentUser]);

  const activeBuyerOrdersCount = useMemo(() => {
    if (!currentUser) return 0;
    const heldCount = orders.filter(
      (o) => o.buyerId === currentUser.id && o.escrowStatus === 'HELD_IN_ESCROW'
    ).length;
    const unpaidWonAuctions = listings.filter(
      (l) =>
        l.status === 'sold' &&
        l.highBidderId === currentUser.id &&
        !orders.some(
          (o) => o.escrowStatus !== 'REFUNDED' && o.items.some((i) => i.listingId === l.id)
        )
    ).length;
    return heldCount + unpaidWonAuctions;
  }, [currentUser, orders, listings]);

  const recentlyViewed = useMemo(() => {
    const byId = new Map(listings.map((l) => [l.id, l]));
    return recentlyViewedIds.map((id) => byId.get(id)).filter((l): l is Listing => Boolean(l));
  }, [recentlyViewedIds, listings]);

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartQtyById = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of cart) {
      map[item.listingId] = (map[item.listingId] || 0) + item.quantity;
    }
    return map;
  }, [cart]);
  const handleQuickAddFromCard = useCallback(
    (listingId: string) => handleAddToCart(listingId, 1, false, undefined, false),
    [handleAddToCart]
  );
  const activeListing = selectedListingId
    ? listings.find((l) => l.id === selectedListingId) ?? null
    : null;

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#191919] overflow-x-clip">
      <Header
        appMode={appMode}
        onModeChange={setAppMode}
        currentRoute={route}
        sellerTab={sellerTab}
        onSellerTabChange={setSellerTab}
        onNavigate={handleNavigate}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        selectedCategory={selectedCategory}
        onCategoryChange={setSelectedCategory}
        onSearchSubmit={() => setRoute('browse')}
        cartCount={cartCount}
        onOpenCart={() => setCartOpen(true)}
        currentUser={currentUser}
        onOpenAuth={() => openAuthModal()}
        onOpenCare={(tab) => openCareModal(tab || 'contact')}
        unreadMessages={unreadMessagesCount}
        watchlistCount={watchedIds.size}
        activeOrdersCount={activeBuyerOrdersCount}
        listings={listings}
        shopsById={shopsById}
        onSelectListing={handleSelectListing}
        onViewSeller={(sid) => setSellerModalId(sid)}
      />

      {currentUser && userReminders.some((r) => !r.readAt) && (
        <div className="bg-blue-50 border-b border-blue-200">
          <div className="max-w-[1360px] mx-auto px-3 sm:px-6 py-2.5 space-y-2">
            {userReminders
              .filter((r) => !r.readAt)
              .slice(0, 2)
              .map((rem) => (
                <div
                  key={rem.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-800"
                >
                  <div className="flex items-start sm:items-center gap-2 min-w-0">
                    <BellRing className="w-4 h-4 text-[#0064D2] shrink-0 mt-0.5 sm:mt-0" />
                    <div className="min-w-0">
                      <span className="font-bold text-slate-900">{rem.title}:</span>{' '}
                      <span className="text-slate-700">{rem.message}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        void handleDismissReminder(rem.id);
                        handleNavigate('browse', { format: 'all' });
                      }}
                      className="px-2.5 py-1 bg-[#0064D2] hover:bg-[#0051ab] text-white font-semibold rounded"
                    >
                      Explore Deals
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDismissReminder(rem.id)}
                      aria-label="Dismiss reminder"
                      className="p-1 text-slate-500 hover:text-slate-900 rounded"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      <main className="flex-1">
        <Suspense
          fallback={
            <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16 text-center text-sm text-[#707070]">
              Loading page...
            </div>
          }
        >
        {route === 'home' && (
          <HomePage
            listings={listings}
            shopsById={shopsById}
            categoryCounts={categoryCounts}
            recentlyViewed={recentlyViewed}
            now={now}
            watchedIds={watchedIds}
            cartQtyById={cartQtyById}
            currentUserId={currentUser?.id}
            appMode={appMode}
            onToggleWatch={handleToggleWatch}
            onSelectListing={handleSelectListing}
            onAddToCart={handleQuickAddFromCard}
            onOpenCare={(tab) => openCareModal(tab || 'contact')}
            onNavigate={handleNavigate}
            onSwitchToBuyer={() => {
              setAppMode('buyer');
              setRoute('home');
            }}
            onSwitchToSeller={() => {
              setAppMode('seller');
              setSellerTab('overview');
              setRoute('sell');
            }}
            onOpenAuth={() => openAuthModal('order, bid, sell, and track deliveries worldwide')}
          />
        )}

        {route === 'browse' && (
          <BrowsePage
            listings={listings}
            shopsById={shopsById}
            categoryCounts={categoryCounts}
            now={now}
            searchQuery={searchQuery}
            selectedCategory={selectedCategory}
            onCategoryChange={setSelectedCategory}
            formatFilter={formatFilter}
            onFormatChange={setFormatFilter}
            watchedIds={watchedIds}
            cartQtyById={cartQtyById}
            currentUserId={currentUser?.id}
            onToggleWatch={handleToggleWatch}
            onSelectListing={handleSelectListing}
            onAddToCart={handleQuickAddFromCard}
            onClearSearch={() => setSearchQuery('')}
            onOpenShop={() => {
              setAppMode('seller');
              setSellerTab('overview');
              setRoute('sell');
            }}
            onViewSeller={(sid) => setSellerModalId(sid)}
            onOpenCare={(tab) => openCareModal(tab || 'faq')}
          />
        )}

        {route === 'item' && activeListing && (
          <ItemDetailPage
            listing={activeListing}
            allListings={listings}
            shopsById={shopsById}
            sellerShop={
              shopsById[activeListing.sellerId] ||
              (activeListing.sellerFirebaseUid
                ? shopsById[activeListing.sellerFirebaseUid]
                : undefined) ||
              null
            }
            orders={orders}
            offers={offers}
            orderRequests={orderRequests}
            wsStatus={wsStatus}
            now={now}
            currentUser={currentUser}
            isWatched={watchedIds.has(activeListing.id)}
            onBack={() => setRoute('browse')}
            onSelectListing={handleSelectListing}
            onToggleWatch={handleToggleWatch}
            onPlaceBid={handlePlaceBid}
            onAddToCart={handleAddToCart}
            onSendOrderRequest={handleSendOrderRequest}
            onCancelOrderRequest={handleCancelOrderRequest}
            onOpenRequestPayment={openCheckoutFromOrderRequest}
            onPayWonAuction={handlePayWonAuction}
            onMakeOffer={handleMakeOffer}
            onRespondOffer={handleRespondOffer}
            onContactSeller={handleContactSeller}
            onOpenOrders={() => handleNavigate('my-emart', { tab: 'orders' })}
            onManageListing={() => {
              setAppMode('seller');
              setSellerTab('listings');
              setRoute('sell');
            }}
            onViewSeller={(sid) => setSellerModalId(sid)}
            onRequireAuth={() => openAuthModal('buy, bid, or message this seller')}
            onOpenCare={(orderRef) => openCareModal('contact', orderRef)}
            onNavigateBrowse={(opts) => handleNavigate('browse', opts)}
            onSwitchToSeller={() => {
              setAppMode('seller');
              setSellerTab('overview');
              setRoute('sell');
            }}
            onReportListing={(p) =>
              handleSubmitScamReport({
                targetType: 'listing',
                targetId: p.targetId,
                reason: p.reason,
                details: p.details,
              })
            }
          />
        )}

        {route === 'item' && !activeListing && (
          <div className="max-w-xl mx-auto py-20 px-4 text-center">
            <h2 className="font-display text-xl font-bold text-[#191919]">Item not found</h2>
            <button
              type="button"
              onClick={() => setRoute('browse')}
              className="mt-4 px-5 py-2.5 bg-[#3665f3] hover:bg-[#2851d8] text-white text-sm font-semibold rounded-full transition-colors"
            >
              Back to shop
            </button>
          </div>
        )}

        {route === 'sell' && (
          <SellPage
            key={duplicateSource?.id || 'fresh'}
            activeTab={sellerTab}
            onTabChange={setSellerTab}
            currentUser={currentUser}
            listings={listings}
            shopsById={shopsById}
            orders={orders}
            orderRequests={orderRequests}
            bankWithdrawals={bankWithdrawals}
            duplicateSource={duplicateSource}
            onClearDuplicate={() => setDuplicateSource(null)}
            onRequireAuth={() => openAuthModal('open My ecom Shop and manage bank payouts')}
            onBrowseDeals={(opts) => handleNavigate('browse', opts)}
            onOpenCare={(tab) => openCareModal(tab || 'faq')}
            onSaveShopProfile={handleSaveShopProfile}
            onSaveBankAccount={handleSaveBankAccount}
            onWithdrawToBank={handleWithdrawToBank}
            onViewPublicShop={(sid) => setSellerModalId(sid)}
            onPublishListing={handlePublishListing}
            onUploadMedia={(blob, filename) => handleUploadMedia(blob, filename, 'listings')}
            onUploadOrderProof={(blob, filename) => handleUploadMedia(blob, filename, 'orders')}
            onUpdateInventory={handleUpdateInventory}
            onUpdateListingFull={handleUpdateListingFull}
            onBulkUpdateListings={handleBulkUpdateListings}
            onDeleteListing={handleDeleteListing}
            pushEnabled={pushEnabled}
            onTogglePush={() => (pushEnabled ? handleDisableWebPush() : handleEnableWebPush())}
            onTestPush={handleTestWebPush}
            onRespondOrderRequest={handleRespondOrderRequest}
            onUpdateOrderStatus={handleUpdateOrderStatus}
            onVerifyHandover={handleVerifyHandover}
            onRefundOrder={handleRefundOrder}
            onDuplicateListing={(lst) => {
              setDuplicateSource(lst);
              setAppMode('seller');
              setSellerTab('create');
              setRoute('sell');
            }}
            onOpenChatForListing={handleOpenChatForListing}
            onListingCreated={(id) => handleSelectListing(id)}
            onSelectListing={handleSelectListing}
          />
        )}

        {route === 'messages' && (
          <MessagesPage
            currentUser={currentUser}
            messages={messages}
            listings={listings}
            shopsById={shopsById}
            orders={orders}
            peerContacts={peerContacts}
            activeThreadId={activeThreadId}
            draftListingTarget={draftListingTarget}
            draftRecipientOverride={draftRecipientOverride}
            typingMap={typingMap}
            onSelectThread={(id) => setActiveThreadId(id)}
            onSendMessage={handleSendMessage}
            onTyping={sendTyping}
            onMarkRead={handleMarkThreadRead}
            onOpenListing={handleSelectListing}
            onOpenOrders={() => handleNavigate('my-emart', { tab: 'orders' })}
            onBrowseDeals={(opts) => handleNavigate('browse', opts)}
            onOpenShop={() => {
              setAppMode('seller');
              setSellerTab('overview');
              setRoute('sell');
            }}
            onOpenCare={(tab) => openCareModal(tab || 'faq')}
            onRequireAuth={() => openAuthModal('view or send messages')}
            onReportChat={(p) =>
              handleSubmitScamReport({
                targetType: 'message',
                targetId: p.targetId,
                reason: p.reason,
                details: p.details,
              })
            }
          />
        )}

        {route === 'my-emart' && (
          <MyEmartPage
            activeTab={myEmartTab}
            onTabChange={setMyEmartTab}
            currentUser={currentUser}
            listings={listings}
            shopsById={shopsById}
            offers={offers}
            orders={orders}
            ownershipRecords={ownershipRecords}
            orderRequests={orderRequests}
            now={now}
            watchedIds={watchedIds}
            cartQtyById={cartQtyById}
            activeMpesaPayment={activeMpesaPayment}
            onToggleWatch={handleToggleWatch}
            onSelectListing={handleSelectListing}
            onAddToCart={handleQuickAddFromCard}
            onOpenCare={(orderRef) => openCareModal('contact', orderRef)}
            onPayWonAuction={handlePayWonAuction}
            onOpenRequestPayment={openCheckoutFromOrderRequest}
            onDuplicateListing={(lst) => {
              setDuplicateSource(lst);
              setAppMode('seller');
              setSellerTab('create');
              setRoute('sell');
            }}
            onRespondOffer={handleRespondOffer}
            onUpdateInventory={handleUpdateInventory}
            onDeleteListing={handleDeleteListing}
            onSchedulePickup={handleSchedulePickup}
            onUpdateOrderStatus={handleUpdateOrderStatus}
            onConfirmPodPayment={handleConfirmPodPayment}
            onInitiatePodMpesaPayment={handleInitiatePodMpesaPayment}
            onCheckMpesaStatus={handleCheckMpesaStatus}
            onConfirmMpesaSandboxPin={handleConfirmMpesaSandboxPin}
            onClearMpesaPayment={() => setActiveMpesaPayment(null)}
            onVerifyHandover={handleVerifyHandover}
            onConfirmDelivery={handleConfirmDelivery}
            onRefundOrder={handleRefundOrder}
            onOpenChatForListing={handleOpenChatForListing}
            onSubmitFeedback={handleSubmitFeedback}
            onGoSell={() => {
              setDuplicateSource(null);
              setAppMode('seller');
              setSellerTab('overview');
              setRoute('sell');
            }}
            onBrowseDeals={(opts) => handleNavigate('browse', opts)}
            onRequireAuth={() => openAuthModal('view orders, Ownership Pass, and watchlist')}
          />
        )}
        </Suspense>
      </main>

      <footer className="border-t border-[#e5e5e5] bg-[#f7f7f7] mt-14 text-xs text-[#707070]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-8 pb-8 border-b border-[#e5e5e5]">
            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-[#191919]">Buy</h3>
              <ul className="space-y-2">
                <li>
                  <button
                    type="button"
                    onClick={() => openAuthModal('sign in or create your ecom account')}
                    className="hover:text-[#3665f3] hover:underline text-left"
                  >
                    Registration &amp; Sign In
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleNavigate('browse', { category: 'all', format: 'all' })}
                    className="hover:text-[#3665f3] hover:underline text-left"
                  >
                    Shop All Deals
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleNavigate('browse', { format: 'auction' })}
                    className="hover:text-[#3665f3] hover:underline text-left"
                  >
                    Live Auctions
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleNavigate('my-emart', { tab: 'orders' })}
                    className="hover:text-[#3665f3] hover:underline text-left"
                  >
                    My Orders &amp; Ownership Pass
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-[#191919]">My ecom Shop</h3>
              <ul className="space-y-2">
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setAppMode('seller');
                      setSellerTab('overview');
                      handleNavigate('sell', { sellerTab: 'overview' });
                    }}
                    className="hover:text-[#3665f3] hover:underline text-left"
                  >
                    Manage Shop
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setAppMode('seller');
                      setSellerTab('payouts');
                      handleNavigate('sell', { sellerTab: 'payouts' });
                    }}
                    className="hover:text-[#3665f3] hover:underline text-left"
                  >
                    Bank &amp; Payouts
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setAppMode('seller');
                      setSellerTab('listings');
                      handleNavigate('sell', { sellerTab: 'listings' });
                    }}
                    className="hover:text-[#3665f3] hover:underline text-left"
                  >
                    Listings &amp; Stock
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      setAppMode('seller');
                      setSellerTab('orders');
                      handleNavigate('sell', { sellerTab: 'orders' });
                    }}
                    className="hover:text-[#3665f3] hover:underline text-left"
                  >
                    Orders &amp; Handover
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-[#191919]">About ecom</h3>
              <ul className="space-y-2">
                <li>
                  <button
                    type="button"
                    onClick={() => openCareModal('faq')}
                    className="hover:text-[#3665f3] hover:underline text-left"
                  >
                    4-Digit PIN Escrow Safety
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openCareModal('faq')}
                    className="hover:text-[#3665f3] hover:underline text-left"
                  >
                    67 Real Pick-up Stations
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openCareModal('faq')}
                    className="hover:text-[#3665f3] hover:underline text-left"
                  >
                    Protection Tiers (5.2%–10%)
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-[#191919]">Help &amp; Contact</h3>
              <ul className="space-y-2">
                <li>
                  <button
                    type="button"
                    onClick={() => openCareModal('track')}
                    className="hover:text-[#3665f3] hover:underline text-left"
                  >
                    Track an Order
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => handleNavigate('messages')}
                    className="hover:text-[#3665f3] hover:underline text-left"
                  >
                    Messages &amp; Buyer Chat
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openCareModal('contact')}
                    className="font-semibold text-[#3665f3] hover:underline text-left"
                  >
                    Customer Care · {CUSTOMER_CARE_EMAIL}
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <EcomLogo size="sm" />
              <span>
                Copyright &copy; {new Date().getFullYear()} ecom Marketplace. All Rights Reserved.
              </span>
            </div>
            <div>
              Customer Care:{' '}
              <button
                type="button"
                onClick={() => openCareModal('contact')}
                className="font-semibold text-[#3665f3] hover:underline"
              >
                {CUSTOMER_CARE_EMAIL}
              </button>
            </div>
          </div>
        </div>
      </footer>

      <CartDrawer
        open={cartOpen}
        cart={cart}
        listings={listings}
        onClose={() => setCartOpen(false)}
        onUpdateQty={(itemKey, qty) =>
          setCart((prev) =>
            prev.map((i) =>
              getCartItemKey(i.listingId, i.selectedChoices) === itemKey
                ? { ...i, quantity: qty }
                : i
            )
          )
        }
        onRemove={(itemKey) =>
          setCart((prev) =>
            prev.filter((i) => getCartItemKey(i.listingId, i.selectedChoices) !== itemKey)
          )
        }
        onProceedCheckout={() => {
          setCartOpen(false);
          if (!currentUser) {
            openAuthModal('proceed to checkout and pay safely');
            return;
          }
          setCheckoutOrderRequestId(null);
          setCheckoutFocusPayment(false);
          setCheckoutOpen(true);
        }}
      />

      <CheckoutModal
        open={checkoutOpen}
        cart={cart}
        listings={listings}
        orderRequests={orderRequests}
        currentUser={currentUser}
        orderRequestId={checkoutOrderRequestId}
        focusPayment={checkoutFocusPayment}
        activeMpesaPayment={activeMpesaPayment}
        mpesaCompletedOrder={mpesaCompletedOrder}
        onClose={() => {
          setCheckoutOpen(false);
          setCheckoutOrderRequestId(null);
          setCheckoutFocusPayment(false);
          setActiveMpesaPayment(null);
          setMpesaCompletedOrder(null);
        }}
        onPlaceOrder={handlePlaceOrder}
        onInitiateMpesaCheckout={handleInitiateMpesaCheckout}
        onCheckMpesaStatus={handleCheckMpesaStatus}
        onConfirmMpesaSandboxPin={handleConfirmMpesaSandboxPin}
        onClearMpesaPayment={() => {
          setActiveMpesaPayment(null);
          setMpesaCompletedOrder(null);
        }}
        onRequireAuth={() => openAuthModal('complete your order')}
        onViewOrders={() => handleNavigate('my-emart', { tab: 'orders' })}
        onOpenChatForListing={handleOpenChatForListing}
        onOpenCare={(orderRef) => openCareModal('contact', orderRef)}
      />

      <AuthModal
        open={authModalOpen}
        authReason={authReason}
        currentUser={currentUser}
        emailLogs={emailLogs}
        emailConfigured={emailConfigured}
        smsConfigured={smsConfigured}
        pushEnabled={pushEnabled}
        onEnablePush={handleEnableWebPush}
        onDisablePush={handleDisableWebPush}
        onTestPush={handleTestWebPush}
        onClose={() => {
          setAuthModalOpen(false);
          setAuthReason(null);
        }}
        onOpenShopDashboard={() => {
          setAppMode('seller');
          setSellerTab('overview');
          handleNavigate('sell', { sellerTab: 'overview' });
        }}
        onLogin={handleLogin}
        onFirebaseLogin={handleFirebaseLogin}
        onRegister={handleRegister}
        onUpdateProfile={handleUpdateProfile}
        onUpdateNotificationPreferences={handleUpdateNotificationPreferences}
        onSendTestNotification={handleSendTestNotification}
        onLogout={handleLogout}
      />

      <Suspense fallback={null}>
        {careModalOpen && (
          <CustomerCareModal
            open={careModalOpen}
            initialTab={careInitialTab}
            initialOrderRef={careOrderRef}
            currentUser={currentUser}
            token={token}
            onClose={() => setCareModalOpen(false)}
            onTicketSubmitted={(ticket) => {
              syncSupportTicketToFirestore(ticket).catch(() => {});
              pushNotification({
                type: 'support',
                title: `Care Ticket #${ticket.id} Sent`,
                body: `Routed to ${CUSTOMER_CARE_EMAIL}`,
              });
            }}
          />
        )}
      </Suspense>

      <SellerModal
        sellerId={sellerModalId}
        onClose={() => setSellerModalId(null)}
        onSelectListing={handleSelectListing}
      />

      <ToastStack
        notifications={notifications}
        onDismiss={(id) => setNotifications((prev) => prev.filter((n) => n.id !== id))}
        onAction={(n) => {
          setNotifications((prev) => prev.filter((x) => x.id !== n.id));
          if (n.type === 'message') {
            setRoute('messages');
          } else if (n.type === 'order') {
            setCartOpen(true);
          } else if (n.type === 'support') {
            openCareModal('contact');
          } else if (n.type === 'payout') {
            setAppMode('seller');
            setSellerTab('payouts');
            handleNavigate('sell', { sellerTab: 'payouts' });
          } else if (n.type === 'escrow' || n.type === 'mpesa') {
            handleNavigate('my-emart', { tab: 'orders' });
          } else if (n.type === 'request') {
            const matchedReq = orderRequests.find(
              (r) => r.listingId === n.listingId && r.sellerId === currentUser?.id
            );
            if (matchedReq) {
              setAppMode('seller');
              setSellerTab('orders');
              handleNavigate('sell', { sellerTab: 'orders' });
            } else if (n.listingId) {
              handleSelectListing(n.listingId);
            }
          } else if (n.type === 'offer') {
            handleNavigate('my-emart', { tab: 'bids' });
          } else if (n.type === 'reminder') {
            handleNavigate('browse', { format: 'all' });
          } else if (n.listingId) {
            handleSelectListing(n.listingId);
          }
        }}
      />
    </div>
  );
}
