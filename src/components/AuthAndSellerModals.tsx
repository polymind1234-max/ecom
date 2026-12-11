import { Bell, ChevronDown, ChevronUp, ExternalLink, FileCheck2, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  auth,
  getCurrentFirebaseIdToken,
  isEmbeddedIframe,
  persistGoogleTermsInFirestore,
  signInWithGooglePopup,
  subscribeFirebaseAuth,
} from '../firebase';
import {
  ECOM_TERMS_VERSION,
  ECOM_USER_AGREEMENT_SECTIONS,
  buildTelHref,
  buildWhatsappHref,
  formatCurrency,
  formatRelativeTime,
} from '../utils/format';
import { getBrowserNotificationPermission, isWebPushSupported } from '../utils/push';
import { EcomLogo } from './EcomLogo';
import { ListingVisual } from './ListingVisual';
import type {
  EmailNotificationLogEntry,
  FeedbackEntry,
  Listing,
  NotificationChannel,
  UserPublic,
} from '../types';

interface AuthModalProps {
  open: boolean;
  authReason?: string | null;
  currentUser: UserPublic | null;
  emailLogs: EmailNotificationLogEntry[];
  emailConfigured: boolean;
  smsConfigured: boolean;
  pushEnabled?: boolean;
  onEnablePush?: () => Promise<{ ok: boolean; error?: string }>;
  onDisablePush?: () => Promise<{ ok: boolean; error?: string }>;
  onTestPush?: () => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
  onOpenShopDashboard?: () => void;
  onLogin: (
    identifier: string,
    password: string,
    termsAccepted?: boolean,
    termsVersion?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onFirebaseLogin: (
    idToken: string,
    termsAccepted?: boolean,
    termsVersion?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onRegister: (params: {
    displayName: string;
    email: string;
    password: string;
    location: string;
    phone: string;
    whatsapp: string;
    termsAccepted: boolean;
    termsVersion: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateProfile: (params: {
    displayName: string;
    location: string;
    phone: string;
    whatsapp: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateNotificationPreferences: (prefs: {
    notificationChannel: NotificationChannel;
    emailNotificationsEnabled?: boolean;
    phoneNotificationsEnabled?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onSendTestNotification: (channel?: NotificationChannel) => Promise<{
    ok: boolean;
    entry?: EmailNotificationLogEntry;
    entries?: EmailNotificationLogEntry[];
    error?: string;
  }>;
  onLogout: () => void;
}

export function AuthModal({
  open,
  authReason,
  currentUser,
  emailLogs,
  emailConfigured,
  smsConfigured,
  pushEnabled,
  onEnablePush,
  onDisablePush,
  onTestPush,
  onClose,
  onOpenShopDashboard,
  onLogin,
  onFirebaseLogin,
  onRegister,
  onUpdateProfile,
  onUpdateNotificationPreferences,
  onSendTestNotification,
  onLogout,
}: AuthModalProps) {
  const [mode, setMode] = useState<'register' | 'signin'>('register');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [location, setLocation] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');

  const [termsAgreed, setTermsAgreed] = useState(false);
  const [policyExpanded, setPolicyExpanded] = useState(false);
  const [needsPolicyHighlight, setNeedsPolicyHighlight] = useState(false);
  const [popupBlockedInIframe, setPopupBlockedInIframe] = useState(false);

  const [emailBusy, setEmailBusy] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(() => auth.currentUser);

  useEffect(() => {
    return subscribeFirebaseAuth((fbUser) => {
      setFirebaseUser(fbUser);
    });
  }, []);

  useEffect(() => {
    if (open) {
      setError(null);
      setNotice(null);
      setNeedsPolicyHighlight(false);
      setPopupBlockedInIframe(false);
      setFirebaseUser(auth.currentUser);
      if (!currentUser) {
        setTermsAgreed(false);
      }
    }
  }, [open, currentUser]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (currentUser) {
      setDisplayName(currentUser.displayName);
      setLocation(currentUser.location);
      setPhone(currentUser.phone || '');
      setWhatsapp(currentUser.whatsapp || '');
    }
  }, [currentUser]);

  if (!open) return null;

  const pushSupported = isWebPushSupported();
  const pushPermission = getBrowserNotificationPermission();
  const effectivePushEnabled = Boolean(pushEnabled ?? currentUser?.pushNotificationsEnabled);

  const handleContinueExistingFirebaseUser = async () => {
    if (!termsAgreed) {
      setNeedsPolicyHighlight(true);
      setError('Please review and accept the ecom User Agreement & Policies before continuing.');
      setPolicyExpanded(true);
      return;
    }
    setBusy(true);
    setError(null);
    setPopupBlockedInIframe(false);
    setNeedsPolicyHighlight(false);
    try {
      const existingIdToken = await getCurrentFirebaseIdToken(true);
      if (!existingIdToken) {
        setError('Your Google session expired. Please click "Continue with Google" below.');
        return;
      }
      void persistGoogleTermsInFirestore(ECOM_TERMS_VERSION);
      const existingRes = await onFirebaseLogin(existingIdToken, true, ECOM_TERMS_VERSION);
      if (existingRes.ok) {
        onClose();
      } else {
        setError(existingRes.error || 'Could not complete Google sign-in.');
      }
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not verify your Google session. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!termsAgreed) {
      setNeedsPolicyHighlight(true);
      setError('Please review and accept the ecom User Agreement & Policies before continuing.');
      setPolicyExpanded(true);
      return;
    }
    setBusy(true);
    setError(null);
    setPopupBlockedInIframe(false);
    setNeedsPolicyHighlight(false);
    try {
      // If user just returned from Google redirect or reloaded and needed to accept terms, reuse active Firebase user
      if (authReason && authReason.toLowerCase().includes('user agreement')) {
        const existingIdToken = await getCurrentFirebaseIdToken(true);
        if (existingIdToken) {
          void persistGoogleTermsInFirestore(ECOM_TERMS_VERSION);
          const existingRes = await onFirebaseLogin(existingIdToken, true, ECOM_TERMS_VERSION);
          if (existingRes.ok) {
            onClose();
            return;
          }
        }
      }
      const { idToken, redirected } = await signInWithGooglePopup({ termsAccepted: true });
      if (redirected || !idToken) {
        return;
      }
      void persistGoogleTermsInFirestore(ECOM_TERMS_VERSION);
      const res = await onFirebaseLogin(idToken, true, ECOM_TERMS_VERSION);
      if (res.ok) {
        onClose();
      } else {
        setError(res.error || 'Could not sign in with Google.');
      }
    } catch (err) {
      const errCode =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (
        isEmbeddedIframe() &&
        (errCode === 'auth/popup-blocked' ||
          errCode === 'auth/web-storage-unsupported' ||
          errCode === 'auth/operation-not-supported-in-this-environment')
      ) {
        setPopupBlockedInIframe(true);
      }
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Google sign-in was cancelled or blocked by your browser.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termsAgreed) {
      setNeedsPolicyHighlight(true);
      setError('Please accept the ecom User Agreement & Policies to sign in.');
      setPolicyExpanded(true);
      return;
    }
    setBusy(true);
    setError(null);
    setPopupBlockedInIframe(false);
    setNeedsPolicyHighlight(false);
    const res = await onLogin(identifier, password, true, ECOM_TERMS_VERSION);
    setBusy(false);
    if (res.ok) onClose();
    else setError(res.error || 'Invalid credentials.');
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termsAgreed) {
      setNeedsPolicyHighlight(true);
      setError('Please accept the ecom User Agreement & Policies to create your account.');
      setPolicyExpanded(true);
      return;
    }
    setBusy(true);
    setError(null);
    setPopupBlockedInIframe(false);
    setNeedsPolicyHighlight(false);
    const res = await onRegister({
      displayName,
      email,
      password,
      location,
      phone,
      whatsapp: whatsapp || phone,
      termsAccepted: true,
      termsVersion: ECOM_TERMS_VERSION,
    });
    setBusy(false);
    if (res.ok) onClose();
    else setError(res.error || 'Could not create account.');
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await onUpdateProfile({ displayName, location, phone, whatsapp });
    setBusy(false);
    if (res.ok) setNotice('Contact details saved.');
    else setError(res.error || 'Could not update profile.');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={currentUser ? 'Account & Alerts' : 'Welcome to ecom'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90dvh] overflow-y-auto p-4 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2 min-w-0">
            {currentUser ? (
              'Account & Alerts'
            ) : (
              <>
                <span>Welcome to</span>
                <EcomLogo size="sm" className="translate-y-[2px]" />
              </>
            )}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] px-2 text-xs font-medium text-slate-500 hover:text-slate-900 shrink-0"
          >
            Close
          </button>
        </div>

        {currentUser ? (
          <div className="space-y-5">
            <div className="p-3.5 sm:p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 truncate">
                  {currentUser.displayName}
                </div>
                <div className="text-xs text-slate-500 mt-0.5 truncate">
                  {currentUser.email} · @{currentUser.username}
                </div>
                {currentUser.termsAcceptedVersion && (
                  <div className="inline-flex items-center gap-1 mt-1 text-[11px] font-medium text-emerald-700">
                    <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                    <span>User Agreement ({currentUser.termsAcceptedVersion}) accepted</span>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  onLogout();
                  onClose();
                }}
                className="min-h-[36px] px-3 py-1.5 border border-slate-300 hover:bg-white rounded-lg text-xs font-semibold text-slate-700 shrink-0"
              >
                Sign out
              </button>
            </div>

            <div className="p-3.5 sm:p-4 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
              <div className="min-w-0">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  My ecom Shop &amp; Bank Payouts
                </div>
                <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                  {currentUser.shopProfile?.shopName || `${currentUser.displayName}'s Shop`}
                </div>
                <div className="text-xs text-slate-600 mt-0.5 tabular-nums">
                  Available for bank withdrawal:{' '}
                  <strong className="font-mono text-emerald-700">
                    {formatCurrency(currentUser.availablePayoutBalance ?? 0)}
                  </strong>
                  {currentUser.bankAccountMasked
                    ? ` · ${currentUser.bankAccountMasked.bankName} (••••${currentUser.bankAccountMasked.accountLast4})`
                    : ' · No bank attached yet'}
                </div>
              </div>
              {onOpenShopDashboard && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenShopDashboard();
                  }}
                  className="px-3.5 py-2 bg-[#3665f3] hover:bg-[#2851d8] text-white text-xs font-semibold rounded-full transition-colors shrink-0"
                >
                  Open My ecom Shop
                </button>
              )}
            </div>

            <div className="p-3.5 sm:p-4 border border-slate-200 rounded-xl space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    Order &amp; Delivery Alerts (Email &amp; Phone SMS)
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    To {currentUser.email}
                    {currentUser.phone ? ` · ${currentUser.phone}` : ' · Add phone below for SMS'}
                  </div>
                </div>
                <span className="text-[11px] font-medium text-slate-500">
                  Email: {emailConfigured ? 'Live' : 'Queued'} · SMS:{' '}
                  {smsConfigured ? 'Live' : 'Queued'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'both', label: 'Email + SMS' },
                    { id: 'email', label: 'Email Only' },
                    { id: 'phone', label: 'Phone SMS Only' },
                  ] as const
                ).map((ch) => {
                  const activeChannel: NotificationChannel =
                    currentUser.notificationChannel || 'both';
                  const active = activeChannel === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      disabled={emailBusy}
                      onClick={async () => {
                        setEmailBusy(true);
                        setError(null);
                        const res = await onUpdateNotificationPreferences({
                          notificationChannel: ch.id,
                          emailNotificationsEnabled: ch.id !== 'phone',
                          phoneNotificationsEnabled: ch.id !== 'email',
                        });
                        setEmailBusy(false);
                        if (res.ok) setNotice(`Alerts set to ${ch.label}.`);
                        else setError(res.error || 'Could not update alert preferences.');
                      }}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-blue-50 border-[#0064D2] text-[#0064D2]'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {ch.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-600">
                  {emailConfigured || smsConfigured
                    ? 'Live delivery & order alerts active'
                    : 'Configure SMTP/RESEND or AT_API_KEY/TWILIO in secrets for live inbox/SMS'}
                </span>
                <button
                  type="button"
                  disabled={emailBusy}
                  onClick={async () => {
                    setEmailBusy(true);
                    setError(null);
                    const ch: NotificationChannel = currentUser.notificationChannel || 'both';
                    const res = await onSendTestNotification(ch);
                    setEmailBusy(false);
                    if (res.ok && (res.entries?.[0] || res.entry)) {
                      setNotice((res.entries?.[0] || res.entry)!.detail);
                    } else {
                      setError(res.error || 'Could not send test alert.');
                    }
                  }}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-md"
                >
                  {emailBusy ? 'Sending...' : 'Send Test Alert'}
                </button>
              </div>
              {emailLogs.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100 max-h-36 overflow-y-auto">
                  {emailLogs.slice(0, 6).map((log) => (
                    <div
                      key={log.id}
                      className="flex items-start justify-between gap-2 text-[11px] text-slate-600"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold shrink-0 ${
                            log.channel === 'phone'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-blue-100 text-[#0064D2]'
                          }`}
                        >
                          {log.channel === 'phone' ? 'SMS' : 'EMAIL'}
                        </span>
                        <span className="truncate font-medium text-slate-800">
                          {log.messagePreview || log.subject}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 font-mono ${
                          log.status === 'sent'
                            ? 'text-emerald-700'
                            : log.status === 'failed'
                            ? 'text-red-600'
                            : 'text-amber-700'
                        }`}
                      >
                        {log.status === 'sent'
                          ? 'Sent'
                          : log.status === 'failed'
                          ? 'Failed'
                          : 'Queued'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Browser Web Push Notifications */}
            <div className="p-3.5 sm:p-4 border border-slate-200 rounded-xl space-y-3 bg-slate-50/60">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <Bell className="w-4 h-4 text-[#3665f3] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900">
                      Browser Web Push Notifications
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Receive instant alerts for orders, bids, buyer messages, and payouts even when the tab is minimized.
                    </p>
                  </div>
                </div>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded shrink-0 ${
                    !pushSupported
                      ? 'bg-slate-200 text-slate-600'
                      : effectivePushEnabled && pushPermission === 'granted'
                      ? 'bg-emerald-100 text-emerald-800'
                      : pushPermission === 'denied'
                      ? 'bg-red-100 text-red-700'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {!pushSupported
                    ? 'Unsupported'
                    : pushPermission === 'denied'
                    ? 'Blocked'
                    : effectivePushEnabled && pushPermission === 'granted'
                    ? 'Enabled'
                    : 'Off'}
                </span>
              </div>

              {pushSupported ? (
                <div className="flex flex-wrap items-center gap-2">
                  {effectivePushEnabled && pushPermission === 'granted' ? (
                    <>
                      {onTestPush && (
                        <button
                          type="button"
                          disabled={pushBusy}
                          onClick={async () => {
                            setPushBusy(true);
                            setError(null);
                            setNotice(null);
                            const res = await onTestPush();
                            setPushBusy(false);
                            if (res.ok) setNotice('Test push notification dispatched!');
                            else setError(res.error || 'Could not send test push.');
                          }}
                          className="px-3 py-1.5 bg-[#3665f3] hover:bg-[#2851d8] disabled:opacity-60 text-white text-xs font-semibold rounded-lg"
                        >
                          {pushBusy ? 'Sending...' : 'Send Test Push'}
                        </button>
                      )}
                      {onDisablePush && (
                        <button
                          type="button"
                          disabled={pushBusy}
                          onClick={async () => {
                            setPushBusy(true);
                            setError(null);
                            const res = await onDisablePush();
                            setPushBusy(false);
                            if (res.ok) setNotice('Web Push notifications disabled.');
                            else setError(res.error || 'Could not disable Web Push.');
                          }}
                          className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg"
                        >
                          Disable Push
                        </button>
                      )}
                    </>
                  ) : (
                    onEnablePush && (
                      <button
                        type="button"
                        disabled={pushBusy || pushPermission === 'denied'}
                        onClick={async () => {
                          setPushBusy(true);
                          setError(null);
                          setNotice(null);
                          const res = await onEnablePush();
                          setPushBusy(false);
                          if (res.ok) setNotice('Web Push notifications enabled on this device.');
                          else setError(res.error || 'Could not enable Web Push.');
                        }}
                        className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold rounded-lg"
                      >
                        {pushBusy
                          ? 'Enabling...'
                          : pushPermission === 'denied'
                          ? 'Blocked in Browser Settings'
                          : 'Enable Push Alerts'}
                      </button>
                    )
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">
                  Your current browser or embedded preview does not support PushManager alerts. Install ecom or open in a standard browser to enable Web Push.
                </p>
              )}
            </div>

            <form onSubmit={handleProfileSave} className="space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Pickup Contact Details
              </div>
              <input
                type="text"
                required
                placeholder="Display / Store name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <input
                type="text"
                placeholder="City & Country (e.g. Nairobi, Kenya or London, UK)"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="tel"
                  placeholder="Phone (e.g. +254 712 345 678)"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <input
                  type="tel"
                  placeholder="WhatsApp (e.g. +254712345678)"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  className="px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              {error && <p className="text-xs text-red-600">{error}</p>}
              {notice && <p className="text-xs text-emerald-700">{notice}</p>}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg"
              >
                Save Contact Info
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-slate-700 leading-relaxed">
              <div className="font-bold text-slate-900">
                {authReason ? 'Account required to continue' : 'Open Worldwide · Sign in or Create a Free Account'}
              </div>
              <p className="mt-0.5 text-slate-600">
                {authReason
                  ? `Sign in or create a quick account from anywhere in the world to ${authReason}.`
                  : 'Create a free account from anywhere on Earth to order, bid, chat with sellers, sell items, and track deliveries.'}
              </p>
            </div>
            {/* Mandatory User Agreement & Policies */}
            <div
              className={`border rounded-xl p-3.5 space-y-2.5 transition-colors ${
                needsPolicyHighlight && !termsAgreed
                  ? 'border-red-400 bg-red-50/60'
                  : 'border-slate-200 bg-slate-50/80'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck className="w-4 h-4 text-[#0064D2] shrink-0" />
                  <span className="text-xs font-bold text-slate-900">
                    ecom User Agreement &amp; Marketplace Policies
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPolicyExpanded((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0064D2] hover:underline shrink-0"
                >
                  <span>{policyExpanded ? 'Hide Policy Clauses' : 'Read Full Policies'}</span>
                  {policyExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {policyExpanded && (
                <div className="bg-white border border-slate-200 rounded-lg p-3 max-h-48 overflow-y-auto space-y-2.5 text-[11px] text-slate-700 leading-relaxed">
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 border-b border-slate-100 pb-1.5">
                    <span>Policy Version: {ECOM_TERMS_VERSION}</span>
                    <span>Applies Worldwide</span>
                  </div>
                  {ECOM_USER_AGREEMENT_SECTIONS.map((sec) => (
                    <div key={sec.id} className="space-y-0.5">
                      <div className="font-bold text-slate-900">{sec.title}</div>
                      <p className="text-slate-600">{sec.summary}</p>
                    </div>
                  ))}
                </div>
              )}

              <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-800 select-none">
                <input
                  type="checkbox"
                  checked={termsAgreed}
                  onChange={(e) => {
                    setTermsAgreed(e.target.checked);
                    if (e.target.checked) {
                      setError(null);
                      setNeedsPolicyHighlight(false);
                    }
                  }}
                  className="mt-0.5 w-4 h-4 accent-[#0064D2] rounded shrink-0"
                />
                <span className="leading-snug">
                  I have read and accept the{' '}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setPolicyExpanded(true);
                    }}
                    className="font-semibold text-[#0064D2] hover:underline"
                  >
                    ecom User Agreement, 4-Digit PIN Escrow Policy &amp; Privacy Policy
                  </button>{' '}
                  ({ECOM_TERMS_VERSION}).
                </span>
              </label>
            </div>

            {(firebaseUser || auth.currentUser) && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleContinueExistingFirebaseUser}
                  className="w-full py-2.5 px-4 bg-[#0064D2] hover:bg-[#0052ad] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  {busy
                    ? 'Connecting Firebase session...'
                    : `Continue as ${(firebaseUser || auth.currentUser)?.email || (firebaseUser || auth.currentUser)?.displayName || 'active Google account'}`}
                </button>
                <p className="text-[11px] text-emerald-700 text-center">
                  Google account connected to Firebase Auth — click above to continue or switch accounts below.
                </p>
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleSignIn}
              className="w-full py-2.5 px-4 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 text-slate-900 text-sm font-semibold rounded-lg transition-colors"
            >
              {busy
                ? 'Connecting to Google...'
                : firebaseUser || auth.currentUser
                ? 'Switch / Continue with Google Account'
                : 'Continue with Google'}
            </button>

            {(error || popupBlockedInIframe) && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 space-y-2"
              >
                {error && <p className="font-medium leading-relaxed">{error}</p>}
                {popupBlockedInIframe && (
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
                  >
                    <span>Open ecom in a new tab to sign in</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}

            <div className="flex items-center gap-3 text-xs text-slate-400">
              <span className="flex-1 h-px bg-slate-200" />
              <span>or</span>
              <span className="flex-1 h-px bg-slate-200" />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                  mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                  mode === 'signin' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Sign In
              </button>
            </div>

            {mode === 'signin' ? (
              <form onSubmit={handleSignIn} className="space-y-3">
                <input
                  type="text"
                  required
                  placeholder="Email or username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                />
                <input
                  type="password"
                  required
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                />
                {error && <p className="text-xs text-red-600">{error}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg"
                >
                  {busy ? 'Signing in...' : 'Sign in'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3">
                <input
                  type="text"
                  required
                  minLength={2}
                  placeholder="Full name or store name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                />
                <input
                  type="email"
                  required
                  placeholder="Email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Password (6+ characters)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                />
                <input
                  type="text"
                  placeholder="City & Country (e.g. Nairobi, Kenya or Toronto, Canada)"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="tel"
                    placeholder="Phone (+country code, optional)"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="tel"
                    placeholder="WhatsApp (optional)"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    className="px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                {error && <p className="text-xs text-red-600">{error}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 bg-[#3665f3] hover:bg-[#2851d8] text-white text-sm font-semibold rounded-full transition-colors"
                >
                  {busy ? 'Creating account...' : 'Create ecom account'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface SellerModalProps {
  sellerId: string | null;
  onClose: () => void;
  onSelectListing: (listingId: string) => void;
}

export function SellerModal({ sellerId, onClose, onSelectListing }: SellerModalProps) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<{
    seller: UserPublic;
    feedback: FeedbackEntry[];
    listings: Listing[];
  } | null>(null);

  useEffect(() => {
    if (!sellerId) {
      setData(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetch(`/api/sellers/${encodeURIComponent(sellerId)}/profile`)
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled && json.seller) setData(json);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sellerId]);

  useEffect(() => {
    if (!sellerId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sellerId, onClose]);

  if (!sellerId) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={data?.seller.displayName || 'Seller Profile'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[85dvh] flex flex-col overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-slate-900 truncate">
            {data?.seller.shopProfile?.shopName || data?.seller.displayName || 'Seller Shop'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] px-2 text-xs font-medium text-slate-500 hover:text-slate-900 shrink-0"
          >
            Close
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto space-y-6">
          {loading || !data ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Loading seller storefront...
            </div>
          ) : (
            <>
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="text-base font-bold text-slate-900 truncate">
                      {data.seller.shopProfile?.shopName || data.seller.displayName}
                    </div>
                    {data.seller.shopProfile?.shopTagline && (
                      <div className="text-xs font-medium text-[#3665f3]">
                        {data.seller.shopProfile.shopTagline}
                      </div>
                    )}
                    <div className="text-xs text-slate-500 tabular-nums">
                      Owner: {data.seller.displayName} (@{data.seller.username}) · Member since{' '}
                      {data.seller.memberSince} ·{' '}
                      {data.seller.shopProfile?.shopAddress || data.seller.location} ·{' '}
                      {data.seller.itemsSold} items sold
                    </div>
                  </div>
                  <div className="text-left sm:text-right tabular-nums shrink-0">
                    <div className="font-mono text-lg font-bold text-emerald-700">
                      {data.seller.positivePercent}%
                    </div>
                    <div className="text-xs text-slate-500">
                      {data.seller.feedbackScore} feedback score
                    </div>
                  </div>
                </div>

                {data.seller.shopProfile?.shopBio && (
                  <p className="text-xs text-slate-700 leading-relaxed border-t border-slate-200 pt-2.5">
                    {data.seller.shopProfile.shopBio}
                  </p>
                )}

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600 pt-1">
                  {data.seller.shopProfile?.businessHours && (
                    <span>Hours: {data.seller.shopProfile.businessHours}</span>
                  )}
                  {data.seller.shopProfile?.returnPolicy && (
                    <span>Policy: {data.seller.shopProfile.returnPolicy}</span>
                  )}
                </div>

                {(() => {
                  const sp = data.seller.shopProfile;
                  const shopTel = buildTelHref(sp?.shopPhone || data.seller.phone || '');
                  const shopWa = buildWhatsappHref(
                    sp?.shopWhatsapp || data.seller.whatsapp || sp?.shopPhone || data.seller.phone || '',
                    `Hello ${sp?.shopName || data.seller.displayName}, I saw your shop on ecom.`
                  );
                  const shopEmail = sp?.shopEmail || data.seller.email;
                  if (!shopTel && !shopWa && !shopEmail) return null;
                  return (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200">
                      {shopTel && (
                        <a
                          href={shopTel}
                          className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-800"
                        >
                          Call {sp?.shopPhone || data.seller.phone}
                        </a>
                      )}
                      {shopWa && (
                        <a
                          href={shopWa}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 rounded-lg text-xs font-semibold text-white"
                        >
                          WhatsApp Shop
                        </a>
                      )}
                      {shopEmail && (
                        <a
                          href={`mailto:${shopEmail}`}
                          className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-700"
                        >
                          Email {shopEmail}
                        </a>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 mb-3">
                  Listings from this seller ({data.listings.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {data.listings.map((lst) => (
                    <button
                      key={lst.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectListing(lst.id);
                      }}
                      className="p-2.5 border border-slate-200 hover:border-blue-600 rounded-lg flex items-center gap-3 text-left transition-colors"
                    >
                      <div className="w-14 h-11 rounded overflow-hidden bg-slate-100 shrink-0">
                        <ListingVisual src={lst.images[0] || ''} alt={lst.title} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 line-clamp-1">
                          {lst.title}
                        </div>
                        <div className="font-mono text-xs font-bold text-slate-700 mt-0.5 tabular-nums">
                          {formatCurrency(lst.currentBid)}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 mb-3">
                  Verified buyer feedback
                </h3>
                {data.feedback.length === 0 ? (
                  <p className="text-xs text-slate-500">No feedback notes yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {data.feedback.map((fb) => (
                      <div key={fb.id} className="py-3 space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800 capitalize">
                            {fb.rating} · {fb.buyerName}
                          </span>
                          <span className="text-slate-400">
                            {formatRelativeTime(fb.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700">{fb.comment}</p>
                        <div className="text-[11px] text-slate-400">{fb.listingTitle}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
