import {
  CheckCircle2,
  ChevronDown,
  Copy,
  Headset,
  Mail,
  PackageSearch,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  CUSTOMER_CARE_EMAIL,
  PICKUP_STATIONS,
  copyTextToClipboard,
  formatRelativeTime,
} from '../utils/format';
import type {
  LogisticsMilestone,
  OrderPaymentStatus,
  OrderStatus,
  OrderStatusEvent,
  PaymentOptionType,
  SupportTicket,
  SupportTicketCategory,
  UserPublic,
} from '../types';

interface TrackedOrderSummary {
  id: string;
  trackingNumber: string;
  pickupCode?: string;
  waybillBarcode?: string;
  courierReceiptRef?: string;
  logisticsMilestone?: LogisticsMilestone;
  status: OrderStatus;
  escrowStatus: string;
  fulfillmentMethod: string;
  paymentType?: PaymentOptionType;
  paymentStatus?: OrderPaymentStatus;
  mpesaReceipt?: string;
  paymentLocation?: string;
  pickupStationName?: string;
  pickupStationAddress?: string;
  deliveryEta?: string;
  deliveryPinLocked?: boolean;
  dropOffStationName?: string;
  packedPhotoUrl?: string;
  receiptPhotoUrl?: string;
  itemCount: number;
  createdAt: number;
  dispatchedAt?: number;
  escrowReleasedAt?: number;
  statusHistory?: OrderStatusEvent[];
}

interface CustomerCareModalProps {
  open: boolean;
  initialTab?: 'contact' | 'track' | 'faq';
  initialOrderRef?: string;
  currentUser: UserPublic | null;
  token: string | null;
  onClose: () => void;
  onTicketSubmitted?: (ticket: SupportTicket) => void;
}

const CARE_CATEGORIES: { id: SupportTicketCategory; label: string }[] = [
  { id: 'order_delivery', label: 'Order & Delivery Status' },
  { id: 'pickup_station', label: 'Pick-up Station Inquiry' },
  { id: 'payment_mpesa', label: 'M-Pesa / Payment Help' },
  { id: 'item_dispute', label: 'Item Issue / Return / Refund' },
  { id: 'account_security', label: 'Account & Security' },
  { id: 'general', label: 'General Help' },
];

const FAQS: { q: string; a: string }[] = [
  {
    q: 'How do ecom Pick-up Stations work across all 47 counties?',
    a: `Choose from ${PICKUP_STATIONS.length} real Kenyan stations covering all 47 counties. The seller drops off your packed item at their nearest station with a photo + receipt, and you collect it at your chosen station with your Ownership Pass + National ID.`,
  },
  {
    q: 'How is my money kept safe when buying?',
    a: 'Every M-Pesa Express, Card, and Wallet payment stays held safely until pickup is verified. Sellers cannot release funds on your behalf—you inspect first and confirm handover using your private 4-digit PIN.',
  },
  {
    q: 'How does Pay on Delivery work?',
    a: 'Pay only the delivery fee upfront via M-Pesa at checkout so sellers stay protected. When your item reaches the station, pay the remaining item balance via M-Pesa Paybill/Till before opening to unlock your 4-digit Handover PIN.',
  },
  {
    q: 'How do I report suspicious activity or get urgent order help?',
    a: `Submit a support ticket here or email ${CUSTOMER_CARE_EMAIL} directly with your Order Code (ECOM-...) or Tracking #. Never share your password, M-Pesa PIN, or 4-digit Handover PIN before checking your item.`,
  },
];

export function CustomerCareModal({
  open,
  initialTab = 'contact',
  initialOrderRef = '',
  currentUser,
  token,
  onClose,
  onTicketSubmitted,
}: CustomerCareModalProps) {
  const [tab, setTab] = useState<'contact' | 'track' | 'faq'>(initialTab);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  // Contact form state
  const [name, setName] = useState(currentUser?.displayName || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [orderId, setOrderId] = useState(initialOrderRef);
  const [category, setCategory] = useState<SupportTicketCategory>('order_delivery');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedTicket, setSubmittedTicket] = useState<SupportTicket | null>(null);
  const [myTickets, setMyTickets] = useState<SupportTicket[]>([]);

  // Order tracking state
  const [trackRef, setTrackRef] = useState(initialOrderRef);
  const [trackBusy, setTrackBusy] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackResult, setTrackResult] = useState<TrackedOrderSummary | null>(null);

  // FAQ state
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setFormError(null);
    setSubmittedTicket(null);
    if (initialOrderRef) {
      setOrderId(initialOrderRef);
      setTrackRef(initialOrderRef);
    }
    if (currentUser) {
      setName((prev) => prev || currentUser.displayName);
      setEmail((prev) => prev || currentUser.email);
      setPhone((prev) => prev || currentUser.phone || '');
    }
    if (token) {
      fetch('/api/support-tickets', {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d?.tickets)) setMyTickets(d.tickets);
        })
        .catch(() => {});
    }
  }, [open, initialTab, initialOrderRef, currentUser, token]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyCareEmail = async () => {
    const ok = await copyTextToClipboard(CUSTOMER_CARE_EMAIL);
    setCopiedEmail(ok);
    if (ok) {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedEmail(false), 2000);
    }
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch('/api/support-tickets', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          name,
          email,
          phone,
          orderId,
          category,
          subject,
          message,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Could not send request.');
      } else if (data.ticket) {
        const created = data.ticket as SupportTicket;
        setSubmittedTicket(created);
        setMyTickets((prev) => [created, ...prev]);
        setSubject('');
        setMessage('');
        onTicketSubmitted?.(created);
      }
    } catch {
      setFormError('Network error reaching Customer Care. Try again or email us directly.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrackLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = trackRef.trim();
    if (!cleaned) {
      setTrackError('Enter an Order Code (ECOM-...), Tracking #, or Pickup Code.');
      return;
    }
    setTrackBusy(true);
    setTrackError(null);
    setTrackResult(null);
    try {
      const res = await fetch(`/api/orders/track/${encodeURIComponent(cleaned)}`);
      const data = await res.json();
      if (!res.ok || !data.summary) {
        setTrackError(data.error || 'Parcel not found for that reference.');
      } else {
        setTrackResult(data.summary as TrackedOrderSummary);
      }
    } catch {
      setTrackError('Could not look up parcel right now.');
    } finally {
      setTrackBusy(false);
    }
  };

  const stageIndex = (status: OrderStatus): number => {
    if (status === 'Delivered · Paid') return 4;
    if (
      status === 'Ready at Pick-up Station' ||
      status === 'Ready at Pickup Station' ||
      status === 'Ready for Pickup' ||
      status === 'Out for Delivery' ||
      status === 'Sent by Courier'
    )
      return 3;
    if (
      status === 'Shipped to Hub' ||
      status === 'Dropped at Station' ||
      status === 'At Drop-off Station' ||
      status === 'In Transit'
    )
      return 2;
    if (status === 'Confirmed & Packed') return 1;
    return 0;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ecom Customer Care"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
        {/* Top Banner */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0064D2] text-white flex items-center justify-center shrink-0">
              <Headset className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                ecom Customer Care
              </h2>
              <p className="text-xs text-slate-600 truncate">
                Official Helpdesk · {CUSTOMER_CARE_EMAIL}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Customer Care"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/60"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Direct Email Bar */}
        <div className="px-5 sm:px-6 py-2.5 bg-blue-50/80 border-b border-blue-100 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Mail className="w-3.5 h-3.5 text-[#0064D2] shrink-0" />
            <span className="text-slate-700">Direct support email:</span>
            <a
              href={`mailto:${CUSTOMER_CARE_EMAIL}?subject=${encodeURIComponent(
                orderId ? `ecom Support - Order ${orderId}` : 'ecom Customer Care Inquiry'
              )}`}
              className="font-mono font-semibold text-[#0064D2] hover:underline truncate"
            >
              {CUSTOMER_CARE_EMAIL}
            </a>
          </div>
          <button
            type="button"
            onClick={handleCopyCareEmail}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-blue-200 hover:bg-blue-100/60 text-[#0064D2] font-semibold rounded-md transition-colors"
          >
            <Copy className="w-3 h-3" />
            <span>{copiedEmail ? 'Copied!' : 'Copy Email'}</span>
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 sm:px-6 pt-3 border-b border-slate-200 flex items-center gap-4 text-xs sm:text-sm font-semibold">
          {[
            { id: 'contact' as const, label: 'Contact Support' },
            { id: 'track' as const, label: 'Track Order' },
            { id: 'faq' as const, label: 'Help & FAQs' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`pb-2.5 border-b-2 transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'border-[#0064D2] text-[#0064D2]'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {tab === 'contact' && (
            <div className="space-y-5">
              {submittedTicket ? (
                <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3 text-center">
                  <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Ticket #{submittedTicket.id} Sent to Customer Care
                  </h3>
                  <p className="text-xs text-slate-700 leading-relaxed max-w-md mx-auto">
                    Your inquiry has been routed to <strong>{CUSTOMER_CARE_EMAIL}</strong> and a confirmation copy sent to{' '}
                    <strong>{submittedTicket.email}</strong>.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSubmittedTicket(null)}
                      className="px-4 py-2 bg-[#0064D2] hover:bg-[#0051ab] text-white text-xs font-semibold rounded-lg"
                    >
                      Send Another Message
                    </button>
                    <a
                      href={`mailto:${CUSTOMER_CARE_EMAIL}?subject=${encodeURIComponent(
                        `[ecom Care #${submittedTicket.id}] ${submittedTicket.subject}`
                      )}`}
                      className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg"
                    >
                      Open in Mail App
                    </a>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitTicket} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Your Name
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Full name"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0064D2]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Reply Email
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0064D2]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Phone Number (optional)
                      </label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="0712 345 678"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0064D2]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Order / Tracking Ref (optional)
                      </label>
                      <input
                        type="text"
                        value={orderId}
                        onChange={(e) => setOrderId(e.target.value)}
                        placeholder="ECOM-4821 or EC-JUM-..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono focus:outline-none focus:border-[#0064D2]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Help Topic
                      </label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:border-[#0064D2]"
                      >
                        {CARE_CATEGORIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Subject
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        placeholder="Short summary of your issue"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0064D2]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      How can ecom Customer Care help?
                    </label>
                    <textarea
                      rows={4}
                      required
                      minLength={8}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Include listing title, pickup station, M-Pesa receipt, or issue details..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:border-[#0064D2]"
                    />
                  </div>

                  {formError && <p className="text-xs text-red-600">{formError}</p>}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <span className="text-[11px] text-slate-500 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      Sent directly to {CUSTOMER_CARE_EMAIL}
                    </span>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#3665f3] hover:bg-[#2851d8] disabled:opacity-60 text-white text-xs sm:text-sm font-bold rounded-full transition-colors"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{submitting ? 'Sending...' : 'Submit to Customer Care'}</span>
                    </button>
                  </div>
                </form>
              )}

              {myTickets.length > 0 && (
                <div className="pt-4 border-t border-slate-200 space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Your Recent Care Tickets ({myTickets.length})
                  </div>
                  <div className="space-y-2">
                    {myTickets.slice(0, 5).map((t) => (
                      <div
                        key={t.id}
                        className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">
                            #{t.id} · {t.subject}
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            {t.category.replace(/_/g, ' ')} · {formatRelativeTime(t.createdAt)}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-[#0064D2] font-semibold capitalize">
                          {t.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'track' && (
            <div className="space-y-4">
              <form onSubmit={handleTrackLookup} className="flex flex-col sm:flex-row gap-2">
                <div className="flex-1 flex items-center border border-slate-300 focus-within:border-[#0064D2] rounded-lg px-3 bg-white">
                  <PackageSearch className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
                  <input
                    type="text"
                    value={trackRef}
                    onChange={(e) => setTrackRef(e.target.value)}
                    placeholder="Order Code (ECOM-...), Tracking #, or Pickup Code"
                    className="w-full py-2 text-sm font-mono focus:outline-none bg-transparent"
                  />
                </div>
                <button
                  type="submit"
                  disabled={trackBusy}
                  className="px-5 py-2.5 bg-[#3665f3] hover:bg-[#2851d8] text-white text-xs sm:text-sm font-bold rounded-full whitespace-nowrap transition-colors"
                >
                  {trackBusy ? 'Tracking...' : 'Track Parcel'}
                </button>
              </form>

              {trackError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {trackError}
                </div>
              )}

              {trackResult && (
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono font-semibold text-[#0064D2]">
                        <span className="px-2.5 py-0.5 rounded-md bg-[#3665f3]/10 border border-[#3665f3]/40 text-[#191919] font-extrabold select-all">
                          Order Code: {trackResult.id}
                        </span>
                        <span className="text-slate-600">{trackResult.trackingNumber}</span>
                        {trackResult.pickupCode && (
                          <span className="px-2 py-0.5 rounded bg-blue-100 text-[#0064D2]">
                            Pickup {trackResult.pickupCode}
                          </span>
                        )}
                        {trackResult.waybillBarcode && (
                          <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                            Waybill {trackResult.waybillBarcode}
                          </span>
                        )}
                        {trackResult.mpesaReceipt && (
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                            {trackResult.mpesaReceipt}
                          </span>
                        )}
                      </div>
                      <h3 className="font-display text-base font-bold text-slate-900 mt-1">
                        {trackResult.status}
                      </h3>
                    </div>
                    <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-xs font-semibold text-slate-800">
                      {trackResult.itemCount} {trackResult.itemCount === 1 ? 'item' : 'items'}
                    </span>
                  </div>

                  {trackResult.status !== 'Cancelled · Refunded' && (
                    <div className="grid grid-cols-5 gap-1.5 text-[11px]">
                      {['Placed', 'Packed', 'At Hub', 'Ready / Out', 'Delivered'].map((label, idx) => {
                        const active = stageIndex(trackResult.status) >= idx;
                        return (
                          <div key={label} className="space-y-1 text-center">
                            <div
                              className={`h-1.5 rounded-full ${
                                active ? 'bg-[#0064D2]' : 'bg-slate-200'
                              }`}
                            />
                            <span className={active ? 'font-semibold text-slate-900' : 'text-slate-400'}>
                              {label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {trackResult.pickupStationName && (
                    <div className="p-3 bg-white border border-slate-200 rounded-lg text-xs space-y-0.5">
                      <div className="font-semibold text-slate-900">
                        Station: {trackResult.pickupStationName}
                      </div>
                      {trackResult.pickupStationAddress && (
                        <div className="text-slate-600">{trackResult.pickupStationAddress}</div>
                      )}
                      {trackResult.deliveryEta && (
                        <div className="text-[#0064D2] font-semibold">{trackResult.deliveryEta}</div>
                      )}
                    </div>
                  )}

                  {trackResult.paymentType === 'pay_on_delivery' && trackResult.paymentLocation && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-950 space-y-0.5">
                      <div className="font-bold">Where to Pay on Delivery</div>
                      <div className="text-amber-900">{trackResult.paymentLocation}</div>
                    </div>
                  )}

                  {(trackResult.dropOffStationName ||
                    trackResult.courierReceiptRef ||
                    trackResult.packedPhotoUrl ||
                    trackResult.receiptPhotoUrl) && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-950 space-y-2">
                      {trackResult.dropOffStationName && (
                        <div className="font-semibold">
                          Seller Drop-off Station: {trackResult.dropOffStationName}
                          {trackResult.courierReceiptRef
                            ? ` · Receipt ${trackResult.courierReceiptRef}`
                            : ''}
                          {trackResult.logisticsMilestone
                            ? ` (${trackResult.logisticsMilestone})`
                            : ''}
                        </div>
                      )}
                      {(trackResult.packedPhotoUrl || trackResult.receiptPhotoUrl) && (
                        <div className="flex flex-wrap items-center gap-3">
                          {trackResult.packedPhotoUrl && (
                            <div className="flex items-center gap-2 bg-white border border-emerald-200 rounded p-1">
                              <img
                                src={trackResult.packedPhotoUrl}
                                alt="Packed parcel"
                                className="w-11 h-9 object-cover rounded"
                              />
                              <span className="text-[11px] font-semibold">Packed Photo</span>
                            </div>
                          )}
                          {trackResult.receiptPhotoUrl && (
                            <div className="flex items-center gap-2 bg-white border border-emerald-200 rounded p-1">
                              <img
                                src={trackResult.receiptPhotoUrl}
                                alt="Drop-off receipt"
                                className="w-11 h-9 object-cover rounded"
                              />
                              <span className="text-[11px] font-semibold">Receipt Photo</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {trackResult.statusHistory && trackResult.statusHistory.length > 0 && (
                    <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-1.5 text-xs">
                      <div className="font-semibold text-slate-800">Dispatch Timeline</div>
                      <div className="space-y-1">
                        {trackResult.statusHistory.map((ev, i) => (
                          <div key={`${ev.status}-${ev.timestamp}-${i}`} className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-medium text-slate-800">
                              {ev.status}
                              {ev.note ? ` — ${ev.note}` : ''}
                            </span>
                            <span className="text-slate-500 shrink-0">{formatRelativeTime(ev.timestamp)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="text-slate-500">
                      Placed {formatRelativeTime(trackResult.createdAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setOrderId(trackResult.id);
                        setSubject(`Order #${trackResult.id} delivery inquiry`);
                        setTab('contact');
                      }}
                      className="font-semibold text-[#0064D2] hover:underline"
                    >
                      Need help with this parcel? →
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'faq' && (
            <div className="space-y-2.5">
              {FAQS.map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div
                    key={item.q}
                    className="border border-slate-200 rounded-xl overflow-hidden bg-white"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold text-slate-900 hover:bg-slate-50"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-4 pb-3.5 text-xs text-slate-600 leading-relaxed border-t border-slate-100 pt-2.5">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
