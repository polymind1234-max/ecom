import { Check, Copy, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ListingVisual } from './ListingVisual';
import { MarketplaceAd, SlidingMarketplaceAd } from './MarketplaceAd';
import { ProductCard } from './ProductCard';
import {
  DELIVERY_METHOD_LABELS,
  buildTelHref,
  buildWhatsappHref,
  copyTextToClipboard,
  findPickupStationById,
  formatCountdown,
  formatCurrency,
  formatRelativeTime,
  formatTollFeePercent,
  getPayOnDeliveryDetails,
} from '../utils/format';
import { syncStationTracking } from '../services/integrations';
import type {
  CategoryId,
  Listing,
  LogisticsMilestone,
  MpesaPaymentAttempt,
  OfferEntry,
  Order,
  OrderRequest,
  OwnershipRecord,
  UserPublic,
} from '../types';

export type MyEmartTab = 'orders' | 'owned' | 'bids' | 'watchlist' | 'selling';

interface MyEmartPageProps {
  activeTab: MyEmartTab;
  onTabChange: (tab: MyEmartTab) => void;
  currentUser: UserPublic | null;
  listings: Listing[];
  shopsById?: Record<string, UserPublic>;
  offers: OfferEntry[];
  orders: Order[];
  ownershipRecords?: OwnershipRecord[];
  orderRequests?: OrderRequest[];
  now: number;
  watchedIds: Set<string>;
  cartQtyById?: Record<string, number>;
  activeMpesaPayment?: MpesaPaymentAttempt | null;
  onToggleWatch: (listingId: string) => void;
  onSelectListing: (listingId: string) => void;
  onAddToCart?: (listingId: string) => void;
  onOpenCare?: (orderRef?: string) => void;
  onPayWonAuction: (listing: Listing) => void;
  onOpenRequestPayment?: (request: OrderRequest) => void;
  onDuplicateListing: (listing: Listing) => void;
  onRespondOffer: (
    offerId: string,
    action: 'accept' | 'decline' | 'counter',
    counterAmount?: number
  ) => Promise<void>;
  onUpdateInventory: (
    listingId: string,
    payload: {
      stock?: number;
      buyItNowPrice?: number;
      status?: 'active' | 'ended';
      relist?: boolean;
      durationHours?: number;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteListing: (listingId: string) => Promise<{ ok: boolean; error?: string }>;
  onSchedulePickup: (
    orderId: string,
    payload: { scheduledDate: string; timeWindow: string; meetupLocation: string; notes: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdateOrderStatus: (
    orderId: string,
    status:
      | 'Confirmed & Packed'
      | 'At Drop-off Station'
      | 'In Transit'
      | 'Ready at Pick-up Station'
      | 'Dropped at Station'
      | 'Shipped to Hub'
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
  ) => Promise<{ ok: boolean; error?: string }>;
  onConfirmPodPayment?: (
    orderId: string,
    mpesaReceipt?: string
  ) => Promise<{ ok: boolean; order?: Order; error?: string }>;
  onInitiatePodMpesaPayment?: (
    orderId: string,
    phone: string
  ) => Promise<{ ok: boolean; payment?: MpesaPaymentAttempt; error?: string }>;
  onCheckMpesaStatus?: (
    paymentId: string
  ) => Promise<{ ok: boolean; payment?: MpesaPaymentAttempt; order?: Order; error?: string }>;
  onConfirmMpesaSandboxPin?: (
    paymentId: string,
    action: 'confirm' | 'cancel',
    pin?: string
  ) => Promise<{ ok: boolean; payment?: MpesaPaymentAttempt; order?: Order; error?: string }>;
  onClearMpesaPayment?: () => void;
  onVerifyHandover?: (
    orderCode: string,
    pin: string
  ) => Promise<{ ok: boolean; order?: Order; ownershipRecord?: OwnershipRecord; error?: string }>;
  onConfirmDelivery: (
    orderId: string,
    securityCode?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onRefundOrder: (orderId: string) => Promise<{ ok: boolean; error?: string }>;
  onOpenChatForListing: (listingId: string, recipientId: string) => void;
  onSubmitFeedback: (params: {
    orderId: string;
    listingId: string;
    rating: 'positive' | 'neutral' | 'negative';
    comment: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onGoSell: () => void;
  onBrowseDeals?: (options?: { category?: CategoryId; format?: 'all' | 'auction' | 'buy_it_now' }) => void;
  onRequireAuth: () => void;
}

export function MyEmartPage({
  activeTab,
  onTabChange,
  currentUser,
  listings,
  shopsById,
  offers,
  orders,
  ownershipRecords = [],
  orderRequests = [],
  now,
  watchedIds,
  cartQtyById,
  activeMpesaPayment,
  onToggleWatch,
  onSelectListing,
  onAddToCart,
  onOpenCare,
  onPayWonAuction,
  onOpenRequestPayment,
  onDuplicateListing,
  onRespondOffer,
  onUpdateInventory,
  onDeleteListing,
  onSchedulePickup,
  onUpdateOrderStatus,
  onConfirmPodPayment,
  onInitiatePodMpesaPayment,
  onCheckMpesaStatus,
  onConfirmMpesaSandboxPin,
  onClearMpesaPayment,
  onVerifyHandover,
  onConfirmDelivery,
  onRefundOrder,
  onOpenChatForListing,
  onSubmitFeedback,
  onGoSell,
  onBrowseDeals,
  onRequireAuth,
}: MyEmartPageProps) {
  const [counterOfferId, setCounterOfferId] = useState<string | null>(null);
  const [counterPrice, setCounterPrice] = useState('');
  const [stockDrafts, setStockDrafts] = useState<Record<string, { stock: string; price: string }>>(
    {}
  );
  const [saveNotice, setSaveNotice] = useState<Record<string, string>>({});

  const [pickupOrderId, setPickupOrderId] = useState<string | null>(null);
  const [pickupDate, setPickupDate] = useState('');
  const [pickupTime, setPickupTime] = useState('2:00 PM - 4:00 PM');
  const [pickupLocation, setPickupLocation] = useState('');
  const [pickupNotes, setPickupNotes] = useState('');
  const [orderBusyId, setOrderBusyId] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [pinDrafts, setPinDrafts] = useState<Record<string, string>>({});
  const [podPhoneDrafts, setPodPhoneDrafts] = useState<Record<string, string>>({});
  const [podReceiptDrafts, setPodReceiptDrafts] = useState<Record<string, string>>({});
  const [podMpesaPin, setPodMpesaPin] = useState('');
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);
  const [verifySuccessOrderId, setVerifySuccessOrderId] = useState<string | null>(null);

  const [feedbackModal, setFeedbackModal] = useState<{
    orderId: string;
    listingId: string;
    title: string;
  } | null>(null);
  const [fbRating, setFbRating] = useState<'positive' | 'neutral' | 'negative'>('positive');
  const [fbComment, setFbComment] = useState('');
  const [fbError, setFbError] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const noticeTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      noticeTimersRef.current.forEach((t) => window.clearTimeout(t));
      noticeTimersRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!feedbackModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFeedbackModal(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [feedbackModal]);

  const handleCopyOrderCode = async (orderId: string) => {
    const ok = await copyTextToClipboard(orderId);
    if (ok) {
      setCopiedOrderId(orderId);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(
        () => setCopiedOrderId((prev) => (prev === orderId ? null : prev)),
        1800
      );
    }
  };

  if (!currentUser) {
    return (
      <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-12 text-center">
        <div className="bg-[#f7f7f7] border border-[#e5e5e5] rounded-xl p-10">
          <h1 className="font-display text-2xl font-bold text-[#191919]">Your account</h1>
          <p className="text-sm text-[#707070] mt-2 max-w-md mx-auto">
            Sign in to see your orders, bids, watchlist, and listings.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-6 px-6 py-2.5 bg-[#3665f3] hover:bg-[#2851d8] text-white text-sm font-semibold rounded-full transition-colors"
          >
            Sign in
          </button>
        </div>

        <SlidingMarketplaceAd
          placement="my-emart"
          listings={listings}
          shopsById={shopsById}
          onSelectListing={onSelectListing}
          onNavigateBrowse={onBrowseDeals}
          onOpenShop={onGoSell}
          onOpenCare={() => onOpenCare?.()}
          onOpenOrders={() => onTabChange('orders')}
          className="mt-6 text-left"
        />

        <div className="w-screen relative left-1/2 -translate-x-1/2 bg-[#f7f7f7] border-b border-[#e5e5e5] py-8 text-left">
          <div className="max-w-[1280px] mx-auto px-3 sm:px-6 grid grid-cols-1 md:grid-cols-2 gap-5">
            <MarketplaceAd
              adId="my_resell_books"
              variant="card"
              actions={[
                {
                  label: 'Open My ecom Shop',
                  tone: 'primary',
                  onClick: onGoSell,
                },
              ]}
            />
            <MarketplaceAd
              adId="my_station_outdoors"
              variant="card"
              actions={[
                ...(onBrowseDeals
                  ? [
                      {
                        label: 'Browse Outdoor & Sports',
                        tone: 'light' as const,
                        onClick: () => onBrowseDeals({ category: 'sports', format: 'all' }),
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        </div>
      </div>
    );
  }

  const watchedListings = listings.filter((l) => watchedIds.has(l.id));
  const myBidListings = listings.filter((l) => l.bids.some((b) => b.bidderId === currentUser.id));
  const mySellerListings = listings.filter((l) => l.sellerId === currentUser.id);
  const pendingEscrowForSeller = orders
    .filter(
      (o) =>
        o.escrowStatus === 'HELD_IN_ESCROW' &&
        o.items.some((i) => i.sellerId === currentUser.id)
    )
    .reduce((sum, o) => sum + o.sellerNetPayout, 0);

  const flashNotice = (listingId: string, text: string) => {
    setSaveNotice((p) => ({ ...p, [listingId]: text }));
    const tid = window.setTimeout(() => {
      setSaveNotice((p) => {
        const copy = { ...p };
        delete copy[listingId];
        return copy;
      });
    }, 2400);
    noticeTimersRef.current.push(tid);
  };

  const handleSaveListingRow = async (lst: Listing) => {
    const draft = stockDrafts[lst.id];
    const nextStock = draft ? Number(draft.stock) : lst.stock;
    const nextPrice = draft ? Number(draft.price) : lst.buyItNowPrice;
    const res = await onUpdateInventory(lst.id, {
      stock: nextStock,
      buyItNowPrice: nextPrice,
    });
    if (res.ok) {
      flashNotice(lst.id, 'Saved');
    } else {
      flashNotice(lst.id, res.error || 'Could not save');
    }
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackModal) return;
    const res = await onSubmitFeedback({
      orderId: feedbackModal.orderId,
      listingId: feedbackModal.listingId,
      rating: fbRating,
      comment: fbComment,
    });
    if (res.ok) {
      setFeedbackModal(null);
      setFbComment('');
      setFbError(null);
    } else {
      setFbError(res.error || 'Could not save review.');
    }
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="bg-[#f7f7f7] border border-[#e5e5e5] rounded-xl p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4 sm:gap-6">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#3665f3] text-white font-display font-bold flex items-center justify-center text-base shrink-0">
            {currentUser.avatarInitials}
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-bold text-[#191919] truncate">
              {currentUser.displayName}
            </h1>
            <p className="text-xs text-[#707070] mt-0.5 tabular-nums truncate">
              @{currentUser.username} · {currentUser.location} · {currentUser.positivePercent}% positive
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 sm:gap-6 w-full sm:w-auto justify-between sm:justify-end">
          <div className="text-left sm:text-right tabular-nums">
            <div className="text-xs text-[#707070]">Available for Bank</div>
            <div className="font-mono text-base sm:text-lg font-bold text-emerald-700">
              {formatCurrency(currentUser.availablePayoutBalance ?? 0)}
            </div>
          </div>
          <div className="text-left sm:text-right tabular-nums">
            <div className="text-xs text-[#707070]">Pending Escrow</div>
            <div className="font-mono text-base sm:text-lg font-bold text-[#3665f3]">
              {formatCurrency(pendingEscrowForSeller)}
            </div>
          </div>
          <button
            type="button"
            onClick={onGoSell}
            className="min-h-[40px] px-4 py-2 bg-[#3665f3] hover:bg-[#2851d8] text-white text-sm font-semibold rounded-full transition-colors"
          >
            My ecom Shop
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 bg-[#e5e5e5]/70 rounded-lg w-fit overflow-x-auto max-w-full">
        {(
          [
            { id: 'orders', label: `Orders (${orders.length})` },
            { id: 'owned', label: `Items I Own (${ownershipRecords.length})` },
            { id: 'bids', label: `Bids & Offers (${myBidListings.length + offers.length})` },
            { id: 'watchlist', label: `Watchlist (${watchedListings.length})` },
            { id: 'selling', label: `My Listings (${mySellerListings.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md whitespace-nowrap transition-colors ${
              activeTab === tab.id
                ? 'bg-white text-[#191919] shadow-xs font-semibold'
                : 'text-[#707070] hover:text-[#191919]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'orders' && (
        <div className="space-y-4">
          {orderError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
              {orderError}
            </div>
          )}

          {orders.length === 0 ? (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              No orders yet.
            </div>
          ) : (
            orders.map((order) => {
              const isBuyer = order.buyerId === currentUser.id;
              const isSeller = order.items.some((i) => i.sellerId === currentUser.id);
              const primaryItem = order.items[0];
              const counterpartyId = isBuyer ? primaryItem.sellerId : order.buyerId;
              const counterpartyName = isBuyer ? primaryItem.sellerName : order.buyerName;
              const counterpartyPhone = isBuyer ? primaryItem.sellerPhone : order.buyerPhone;
              const counterpartyWa = isBuyer ? primaryItem.sellerWhatsapp : order.buyerWhatsapp;

              const telHref = buildTelHref(counterpartyPhone || '');
              const waHref = buildWhatsappHref(
                counterpartyWa || counterpartyPhone || '',
                `Hi ${counterpartyName}, regarding ecom Order #${order.id} (${primaryItem.title}).`
              );

              return (
                <div
                  key={order.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4 pb-4 border-b border-slate-100">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#3665f3]/10 border-2 border-[#3665f3]/40">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#3665f3]">
                            Order Code
                          </span>
                          <span className="font-mono text-sm sm:text-base font-extrabold text-[#191919] tabular-nums select-all">
                            {order.id}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyOrderCode(order.id)}
                            aria-label={`Copy order code ${order.id}`}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white border border-[#3665f3]/30 text-[11px] font-semibold text-[#3665f3] hover:bg-[#3665f3] hover:text-white transition-colors"
                          >
                            {copiedOrderId === order.id ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedOrderId === order.id ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                        <span
                          className={`text-xs font-semibold ${
                            order.escrowStatus === 'REFUNDED'
                              ? 'text-red-700'
                              : order.escrowStatus === 'RELEASED_TO_SELLER'
                              ? 'text-emerald-700'
                              : 'text-blue-700'
                          }`}
                        >
                          · {order.status}
                        </span>
                        {order.trackingNumber && (
                          <span className="font-mono text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                            Track {order.trackingNumber}
                          </span>
                        )}
                        {order.pickupCode && (
                          <span className="font-mono text-[11px] font-semibold text-[#0064D2] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                            Pickup {order.pickupCode}
                          </span>
                        )}
                        {order.dispatchInfo?.waybillBarcode && (
                          <span className="font-mono text-[11px] font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                            Waybill {order.dispatchInfo.waybillBarcode}
                          </span>
                        )}
                        {order.paymentStatus && (
                          <span
                            className={`font-mono text-[11px] font-semibold px-2 py-0.5 rounded border ${
                              order.paymentStatus === 'PAID_ESCROW'
                                ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                                : order.paymentStatus === 'FAILED'
                                ? 'text-red-700 bg-red-50 border-red-200'
                                : 'text-amber-800 bg-amber-50 border-amber-200'
                            }`}
                          >
                            {order.paymentStatus === 'PAID_ESCROW'
                              ? `Paid Escrow${order.mpesaReceipt ? ` · ${order.mpesaReceipt}` : ''}`
                              : order.paymentStatus === 'FAILED'
                              ? 'Payment Failed'
                              : 'Pending PIN'}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-1 tabular-nums">
                        {isBuyer ? `Seller: ${primaryItem.sellerName}` : `Buyer: ${order.buyerName}`} ·{' '}
                        {formatRelativeTime(order.createdAt)} ·{' '}
                        {DELIVERY_METHOD_LABELS[
                          order.fulfillmentMethod === 'shipping' ? 'courier' : order.fulfillmentMethod
                        ]}
                        {order.paymentMethod ? ` · ${order.paymentMethod}` : ''}
                      </div>
                    </div>

                    <div className="text-left sm:text-right tabular-nums">
                      <div className="font-mono text-base font-bold text-slate-900">
                        {formatCurrency(order.total)}
                      </div>
                      <div className="text-xs text-slate-500">
                        {order.escrowStatus === 'HELD_IN_ESCROW'
                          ? `Held safely · Seller gets ${formatCurrency(order.sellerNetPayout)} (${formatTollFeePercent(order.tollFeeRate ?? 0.052)} fee: ${formatCurrency(order.tollFeeAmount)})`
                          : order.escrowStatus === 'REFUNDED'
                          ? `Cancelled · ${formatCurrency(order.total)} refunded to buyer`
                          : `Paid seller ${formatCurrency(order.sellerNetPayout)} · ${formatCurrency(order.tollFeeAmount)} fee (${formatTollFeePercent(order.tollFeeRate ?? 0.052)})`}
                      </div>
                    </div>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {order.items.map((item, idx) => {
                      const leftFb = Boolean(order.feedbackLeftByListing[item.listingId]);
                      return (
                        <div
                          key={`${item.listingId}-${idx}`}
                          className="py-2.5 flex flex-wrap items-center justify-between gap-3 sm:gap-4"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="w-14 h-11 rounded overflow-hidden bg-slate-100 shrink-0">
                              <ListingVisual src={item.image} alt={item.title} />
                            </div>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onSelectListing(item.listingId)}
                                className="text-sm font-semibold text-slate-900 hover:text-blue-700 text-left line-clamp-1"
                              >
                                {item.title}
                              </button>
                              <div className="text-xs text-slate-500 tabular-nums">
                                Qty {item.quantity} × {formatCurrency(item.unitPrice)}
                                {item.selectedChoices &&
                                  Object.keys(item.selectedChoices).length > 0 &&
                                  ` · ${Object.entries(item.selectedChoices)
                                    .map(([k, v]) => `${k}: ${v}`)
                                    .join(', ')}`}
                              </div>
                            </div>
                          </div>

                          {isBuyer && order.escrowStatus === 'RELEASED_TO_SELLER' && (
                            <div>
                              {leftFb ? (
                                <span className="text-xs font-medium text-emerald-700">
                                  Reviewed
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFeedbackModal({
                                      orderId: order.id,
                                      listingId: item.listingId,
                                      title: item.title,
                                    })
                                  }
                                  className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-800"
                                >
                                  Leave review
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {(() => {
                    if (order.escrowStatus === 'REFUNDED') {
                      return (
                        <div className="bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-800">
                          Order cancelled · {formatCurrency(order.total)} refunded to buyer&apos;s original payment method.
                        </div>
                      );
                    }
                    const st = order.status;
                    const step2Done =
                      st === 'Confirmed & Packed' ||
                      st === 'At Drop-off Station' ||
                      st === 'In Transit' ||
                      st === 'Ready at Pick-up Station' ||
                      st === 'Dropped at Station' ||
                      st === 'Shipped to Hub' ||
                      st === 'Ready at Pickup Station' ||
                      st === 'Out for Delivery' ||
                      st === 'Ready for Pickup' ||
                      st === 'Sent by Courier' ||
                      order.escrowStatus === 'RELEASED_TO_SELLER';
                    const step3Done =
                      st === 'At Drop-off Station' ||
                      st === 'In Transit' ||
                      st === 'Ready at Pick-up Station' ||
                      st === 'Dropped at Station' ||
                      st === 'Shipped to Hub' ||
                      st === 'Ready at Pickup Station' ||
                      st === 'Out for Delivery' ||
                      st === 'Ready for Pickup' ||
                      st === 'Sent by Courier' ||
                      order.escrowStatus === 'RELEASED_TO_SELLER';
                    const step4Done =
                      st === 'Ready at Pick-up Station' ||
                      st === 'Ready at Pickup Station' ||
                      st === 'Out for Delivery' ||
                      st === 'Ready for Pickup' ||
                      st === 'Sent by Courier' ||
                      order.escrowStatus === 'RELEASED_TO_SELLER';
                    const step5Done = order.escrowStatus === 'RELEASED_TO_SELLER';

                    const steps = [
                      { label: 'Order Placed', done: true },
                      { label: 'Packed by Seller', done: step2Done },
                      { label: 'Dropped / In Transit', done: step3Done },
                      {
                        label:
                          order.fulfillmentMethod === 'pickup_station'
                            ? 'Ready at Station'
                            : order.fulfillmentMethod === 'pickup'
                            ? 'Ready for Meetup'
                            : 'Out for Delivery',
                        done: step4Done,
                      },
                      { label: 'Delivered · Paid', done: step5Done },
                    ];

                    return (
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {steps.map((step, i) => (
                          <div
                            key={step.label}
                            className={`rounded-lg border px-2.5 py-2 text-[11px] font-medium flex items-center gap-2 ${
                              step.done
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                : 'bg-slate-50 border-slate-200 text-slate-500'
                            }`}
                          >
                            <span
                              className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${
                                step.done
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-200 text-slate-600'
                              }`}
                            >
                              {step.done ? '✓' : i + 1}
                            </span>
                            <span className="truncate">{step.label}</span>
                          </div>
                        ))}
                      </div>
                    );
                  })()}

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3.5">
                    {order.pickupStationName && (
                      <div className="bg-white border border-blue-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-700 space-y-0.5">
                        <div className="font-semibold text-[#0064D2]">
                          Pick-up Station · {order.pickupStationName}
                        </div>
                        {order.pickupStationAddress && (
                          <div>{order.pickupStationAddress}</div>
                        )}
                        {order.deliveryEta && (
                          <div className="text-slate-500">{order.deliveryEta}</div>
                        )}
                      </div>
                    )}

                    {order.paymentType === 'pay_on_delivery' &&
                      order.escrowStatus === 'HELD_IN_ESCROW' && (() => {
                        const remainingAmt = order.remainingDueOnDelivery ?? order.total;
                        const podPhone =
                          podPhoneDrafts[order.id] ?? order.buyerPhone ?? currentUser.phone ?? '';
                        const podReceipt = podReceiptDrafts[order.id] ?? '';
                        const matchingPodPay =
                          activeMpesaPayment?.purpose === 'pod_balance' &&
                          activeMpesaPayment?.orderId === order.id
                            ? activeMpesaPayment
                            : null;
                        return (
                          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3.5 text-xs text-amber-950 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="font-bold text-sm">
                                {order.deliveryPinLocked
                                  ? `Remaining Station Payment: ${formatCurrency(remainingAmt)} (4-Digit PIN Locked)`
                                  : 'Station Payment Confirmed · 4-Digit PIN Unlocked'}
                              </div>
                              <span className="font-mono text-[11px] font-semibold bg-white border border-amber-300 px-2 py-0.5 rounded">
                                Delivery Fee Paid Upfront: {formatCurrency(order.upfrontDeliveryFeePaid ?? order.shippingTotal)}
                              </span>
                            </div>
                            <div className="text-amber-900">
                              {order.paymentLocation ||
                                getPayOnDeliveryDetails(
                                  order.fulfillmentMethod,
                                  findPickupStationById(order.pickupStationId),
                                  order.shippingAddress,
                                  remainingAmt
                                ).whereToPay}
                            </div>

                            {isBuyer && order.deliveryPinLocked && (
                              <div className="pt-1 space-y-2 border-t border-amber-200/80">
                                <div className="flex flex-wrap items-center gap-2">
                                  {onInitiatePodMpesaPayment && (
                                    <>
                                      <input
                                        type="tel"
                                        placeholder="M-Pesa phone (07...)"
                                        value={podPhone}
                                        onChange={(e) =>
                                          setPodPhoneDrafts((p) => ({
                                            ...p,
                                            [order.id]: e.target.value,
                                          }))
                                        }
                                        className="px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-xs w-40"
                                      />
                                      <button
                                        type="button"
                                        disabled={orderBusyId === order.id || !podPhone.trim()}
                                        onClick={async () => {
                                          setOrderBusyId(order.id);
                                          setOrderError(null);
                                          const res = await onInitiatePodMpesaPayment(
                                            order.id,
                                            podPhone.trim()
                                          );
                                          setOrderBusyId(null);
                                          if (!res.ok) {
                                            setOrderError(res.error || 'Could not start M-Pesa payment.');
                                          }
                                        }}
                                        className="min-h-[34px] px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg"
                                      >
                                        Pay {formatCurrency(remainingAmt)} via M-Pesa
                                      </button>
                                    </>
                                  )}

                                  {onConfirmPodPayment && (
                                    <>
                                      <input
                                        type="text"
                                        placeholder="M-Pesa receipt code (optional)"
                                        value={podReceipt}
                                        onChange={(e) =>
                                          setPodReceiptDrafts((p) => ({
                                            ...p,
                                            [order.id]: e.target.value.toUpperCase(),
                                          }))
                                        }
                                        className="px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg font-mono text-xs w-44 uppercase"
                                      />
                                      <button
                                        type="button"
                                        disabled={orderBusyId === order.id}
                                        onClick={async () => {
                                          setOrderBusyId(order.id);
                                          setOrderError(null);
                                          const res = await onConfirmPodPayment(
                                            order.id,
                                            podReceipt.trim() || undefined
                                          );
                                          setOrderBusyId(null);
                                          if (!res.ok) {
                                            setOrderError(res.error || 'Could not confirm station payment.');
                                          }
                                        }}
                                        className="min-h-[34px] px-3 py-1.5 bg-white border border-amber-400 hover:bg-amber-100 text-amber-950 font-semibold rounded-lg"
                                      >
                                        I Paid at Station · Unlock PIN
                                      </button>
                                    </>
                                  )}
                                </div>

                                {matchingPodPay && matchingPodPay.status === 'awaiting_pin' && (
                                  <div className="p-2.5 bg-white border border-emerald-200 rounded-lg flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-emerald-900">
                                      {matchingPodPay.resultDesc}
                                    </span>
                                    {matchingPodPay.mode === 'sandbox_pin_prompt' &&
                                      onConfirmMpesaSandboxPin && (
                                        <>
                                          <input
                                            type="password"
                                            inputMode="numeric"
                                            maxLength={4}
                                            placeholder="M-Pesa PIN"
                                            value={podMpesaPin}
                                            onChange={(e) =>
                                              setPodMpesaPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                                            }
                                            className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-center"
                                          />
                                          <button
                                            type="button"
                                            disabled={orderBusyId === order.id}
                                            onClick={async () => {
                                              setOrderBusyId(order.id);
                                              setOrderError(null);
                                              const res = await onConfirmMpesaSandboxPin(
                                                matchingPodPay.id,
                                                'confirm',
                                                podMpesaPin
                                              );
                                              setOrderBusyId(null);
                                              if (!res.ok) {
                                                setOrderError(res.error || 'M-Pesa PIN check failed.');
                                              } else {
                                                setPodMpesaPin('');
                                                onClearMpesaPayment?.();
                                              }
                                            }}
                                            className="px-3 py-1 bg-emerald-600 text-white font-semibold rounded"
                                          >
                                            Confirm M-Pesa PIN
                                          </button>
                                        </>
                                      )}
                                    {matchingPodPay.mode === 'daraja_live' && onCheckMpesaStatus && (
                                      <button
                                        type="button"
                                        onClick={() => onCheckMpesaStatus(matchingPodPay.id)}
                                        className="px-3 py-1 bg-[#0064D2] text-white font-semibold rounded"
                                      >
                                        Check Payment
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                    {isBuyer && order.escrowStatus !== 'REFUNDED' && (
                      <div className="bg-white border-2 border-[#0064D2]/30 rounded-xl p-4 space-y-3 shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-[#0064D2] text-white text-[10px] font-bold uppercase tracking-wider">
                              Ownership Pass
                            </span>
                            <span className="font-mono text-xs sm:text-sm font-extrabold text-[#0064D2] bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded select-all">
                              {order.id}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyOrderCode(order.id)}
                              aria-label={`Copy ownership pass code ${order.id}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-blue-200 text-[11px] font-semibold text-[#0064D2] hover:bg-[#0064D2] hover:text-white transition-colors"
                            >
                              {copiedOrderId === order.id ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedOrderId === order.id ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                          <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
                            Show this pass + your National ID at the Jumia station to claim your item.
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-16 h-14 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                              <ListingVisual src={primaryItem?.image || ''} alt={primaryItem?.title || order.id} />
                            </div>
                            <div className="min-w-0 space-y-0.5 text-xs">
                              <div className="font-bold text-slate-900 truncate">
                                {primaryItem?.title || 'Purchased Item'}
                              </div>
                              <div className="text-slate-600">
                                Owner: <strong className="text-slate-900">{order.buyerName}</strong> · Tel{' '}
                                <span className="font-mono">{order.buyerPhone || order.shippingAddress.phone}</span>
                              </div>
                              {order.pickupStationName && (
                                <div className="text-[#0064D2] font-medium">
                                  Claim at: {order.pickupStationName}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="text-right">
                            {order.deliveryPinLocked ? (
                              <div className="px-3.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900">
                                4-Digit PIN Locked (Pay balance to unlock)
                              </div>
                            ) : order.deliverySecurityCode ? (
                              <div className="space-y-1">
                                <div className="text-[11px] font-semibold text-slate-600">
                                  Secret Handover PIN (hidden from seller)
                                </div>
                                <span className="inline-block font-mono text-lg font-extrabold tracking-[0.25em] px-3.5 py-1.5 bg-blue-50 border border-blue-300 rounded-lg text-[#0064D2] tabular-nums">
                                  {order.deliverySecurityCode}
                                </span>
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    )}

                    {order.fulfillmentMethod !== 'pickup' &&
                      (order.shippingAddress.street ||
                        order.shippingAddress.city ||
                        order.shippingAddress.phone ||
                        order.shippingAddress.notes) && (
                        <div className="bg-white border border-slate-200 rounded-lg px-3 py-2.5 text-xs text-slate-700 space-y-0.5">
                          <div className="font-semibold text-slate-900">
                            Delivery details · {order.shippingAddress.fullName}
                          </div>
                          <div>
                            {[order.shippingAddress.street, order.shippingAddress.city]
                              .filter(Boolean)
                              .join(', ')}
                            {order.shippingAddress.phone
                              ? ` · Tel ${order.shippingAddress.phone}`
                              : ''}
                          </div>
                          {order.shippingAddress.notes && (
                            <div className="text-slate-500">
                              Landmark / note: {order.shippingAddress.notes}
                            </div>
                          )}
                        </div>
                      )}

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-slate-800">
                        {order.pickupSchedule
                          ? order.fulfillmentMethod === 'pickup'
                            ? `Meetup: ${order.pickupSchedule.scheduledDate} (${order.pickupSchedule.timeWindow}) at ${order.pickupSchedule.meetupLocation}`
                            : `Delivery window: ${order.pickupSchedule.scheduledDate} (${order.pickupSchedule.timeWindow}) — ${order.pickupSchedule.meetupLocation}`
                          : order.fulfillmentMethod === 'pickup'
                          ? 'Set up pickup meetup'
                          : 'Set delivery window & drop-off note'}
                      </span>

                      <button
                        type="button"
                        onClick={() => {
                          setPickupOrderId(pickupOrderId === order.id ? null : order.id);
                          setPickupDate(order.pickupSchedule?.scheduledDate || '');
                          setPickupTime(order.pickupSchedule?.timeWindow || '2:00 PM - 4:00 PM');
                          setPickupLocation(
                            order.pickupSchedule?.meetupLocation ||
                              (order.fulfillmentMethod !== 'pickup'
                                ? [order.shippingAddress.street, order.shippingAddress.city]
                                    .filter(Boolean)
                                    .join(', ')
                                : '')
                          );
                          setPickupNotes(
                            order.pickupSchedule?.notes || order.shippingAddress.notes || ''
                          );
                        }}
                        className="text-xs font-semibold text-blue-700 hover:underline"
                      >
                        {order.pickupSchedule
                          ? order.fulfillmentMethod === 'pickup'
                            ? 'Change meetup'
                            : 'Change window'
                          : order.fulfillmentMethod === 'pickup'
                          ? 'Set meetup time'
                          : 'Set delivery window'}
                      </button>
                    </div>

                    {order.pickupSchedule?.notes && (
                      <p className="text-xs text-slate-600">
                        Note: “{order.pickupSchedule.notes}”
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenChatForListing(primaryItem.listingId, counterpartyId)}
                        className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-800"
                      >
                        Chat with {counterpartyName}
                      </button>

                      {telHref && (
                        <a
                          href={telHref}
                          className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-800"
                        >
                          Call {counterpartyPhone}
                        </a>
                      )}

                      {waHref && (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 rounded-lg text-xs font-semibold text-white"
                        >
                          WhatsApp
                        </a>
                      )}

                      {onOpenCare && (
                        <button
                          type="button"
                          onClick={() => onOpenCare(order.id)}
                          className="px-3 py-1.5 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg text-xs font-semibold text-[#0064D2]"
                        >
                          Need Help · Care
                        </button>
                      )}
                    </div>

                    {pickupOrderId === order.id && (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          setOrderError(null);
                          const res = await onSchedulePickup(order.id, {
                            scheduledDate: pickupDate,
                            timeWindow: pickupTime,
                            meetupLocation: pickupLocation,
                            notes: pickupNotes,
                          });
                          if (res.ok) setPickupOrderId(null);
                          else setOrderError(res.error || 'Could not save schedule.');
                        }}
                        className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-2.5"
                      >
                        <input
                          type="date"
                          required
                          value={pickupDate}
                          onChange={(e) => setPickupDate(e.target.value)}
                          className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                        />
                        <input
                          type="text"
                          required
                          placeholder="Time window"
                          value={pickupTime}
                          onChange={(e) => setPickupTime(e.target.value)}
                          className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                        />
                        <input
                          type="text"
                          required
                          placeholder={
                            order.fulfillmentMethod === 'pickup'
                              ? 'Pickup landmark / place'
                              : 'Drop-off area / estate / gate'
                          }
                          value={pickupLocation}
                          onChange={(e) => setPickupLocation(e.target.value)}
                          className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                        />
                        <input
                          type="text"
                          placeholder="Landmark / instructions (optional)"
                          value={pickupNotes}
                          onChange={(e) => setPickupNotes(e.target.value)}
                          className="sm:col-span-2 px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
                        >
                          {order.fulfillmentMethod === 'pickup'
                            ? 'Save Meetup'
                            : 'Save Delivery Window'}
                        </button>
                      </form>
                    )}
                    {order.dispatchInfo && (
                      <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2.5 text-xs text-emerald-900 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <strong className="font-semibold">
                              {order.dispatchInfo.dropOffStationName
                                ? `Dropped at ${order.dispatchInfo.dropOffStationName}:`
                                : 'Updated:'}
                            </strong>{' '}
                            {order.dispatchInfo.carrierOrRider}
                            {order.dispatchInfo.riderPhone
                              ? ` · Tel ${order.dispatchInfo.riderPhone}`
                              : ''}
                            {order.dispatchInfo.courierReceiptRef
                              ? ` · Receipt ${order.dispatchInfo.courierReceiptRef}`
                              : ''}
                            {order.dispatchInfo.waybillBarcode
                              ? ` · Waybill ${order.dispatchInfo.waybillBarcode}`
                              : ''}
                            {order.dispatchInfo.dispatchNote
                              ? ` · ${order.dispatchInfo.dispatchNote}`
                              : ''}
                          </span>
                          <span className="text-[11px] text-emerald-700">
                            {order.dispatchInfo.logisticsMilestone
                              ? `${order.dispatchInfo.logisticsMilestone} · `
                              : ''}
                            {formatRelativeTime(order.dispatchInfo.dispatchedAt)}
                          </span>
                        </div>
                        {(order.dispatchInfo.packedPhotoUrl || order.dispatchInfo.receiptPhotoUrl) && (
                          <div className="flex flex-wrap items-center gap-3 pt-1">
                            {order.dispatchInfo.packedPhotoUrl && (
                              <div className="flex items-center gap-2 bg-white border border-emerald-200 rounded-lg p-1.5">
                                <img
                                  src={order.dispatchInfo.packedPhotoUrl}
                                  alt="Packed parcel"
                                  className="w-12 h-10 object-cover rounded"
                                />
                                <span className="text-[11px] font-semibold text-emerald-900">Packed Parcel Photo</span>
                              </div>
                            )}
                            {order.dispatchInfo.receiptPhotoUrl && (
                              <div className="flex items-center gap-2 bg-white border border-emerald-200 rounded-lg p-1.5">
                                <img
                                  src={order.dispatchInfo.receiptPhotoUrl}
                                  alt="Drop-off receipt"
                                  className="w-12 h-10 object-cover rounded"
                                />
                                <span className="text-[11px] font-semibold text-emerald-900">Drop-off Receipt</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {order.escrowStatus === 'HELD_IN_ESCROW' && (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <span className="text-xs text-slate-600">
                        <strong className="font-mono">{formatCurrency(order.escrowHeldAmount)}</strong>{' '}
                        {order.paymentType === 'pay_on_delivery'
                          ? 'due & protected upon delivery.'
                          : 'held safely until delivery.'}
                      </span>

                      <div className="flex flex-wrap items-center gap-2">
                        {isSeller && (() => {
                          const stageRank = (stName: string) => {
                            if (stName === 'Order Placed' || stName === 'Held safely') return 0;
                            if (stName === 'Confirmed & Packed') return 1;
                            if (stName === 'At Drop-off Station' || stName === 'Dropped at Station')
                              return 2;
                            if (stName === 'In Transit' || stName === 'Shipped to Hub') return 3;
                            if (stName === 'Delivered · Paid') return 5;
                            return 4;
                          };
                          const currentRank = stageRank(order.status);
                          const nextSt =
                            order.status === 'Order Placed' || order.status === 'Held safely'
                              ? 'Confirmed & Packed'
                              : order.status === 'Confirmed & Packed'
                              ? 'In Transit'
                              : order.status === 'At Drop-off Station' ||
                                order.status === 'Dropped at Station'
                              ? 'In Transit'
                              : order.fulfillmentMethod === 'pickup_station'
                              ? 'Ready at Pick-up Station'
                              : 'Out for Delivery';
                          const milestoneFor = (targetSt: string): LogisticsMilestone | undefined => {
                            if (targetSt === 'At Drop-off Station' || targetSt === 'Dropped at Station')
                              return 'At Drop-off Station';
                            if (targetSt === 'In Transit' || targetSt === 'Shipped to Hub')
                              return 'In Transit';
                            if (
                              targetSt === 'Ready at Pick-up Station' ||
                              targetSt === 'Ready at Pickup Station'
                            )
                              return 'Ready at Pick-up Station';
                            return order.dispatchInfo?.logisticsMilestone;
                          };
                          const dispatchPayloadFor = (targetSt: string) => ({
                            carrierOrRider:
                              order.dispatchInfo?.carrierOrRider ||
                              (order.fulfillmentMethod === 'pickup_station'
                                ? order.pickupStationName || 'ecom Pick-up Station'
                                : order.fulfillmentMethod === 'pickup'
                                ? 'Seller Meetup Desk'
                                : 'Express Rider / Courier'),
                            riderPhone: order.dispatchInfo?.riderPhone || order.items[0]?.sellerPhone || '',
                            dispatchNote: `Updated to ${targetSt}`,
                            dropOffStationId: order.dispatchInfo?.dropOffStationId,
                            dropOffStationCode: order.dispatchInfo?.dropOffStationCode,
                            packedPhotoUrl: order.dispatchInfo?.packedPhotoUrl,
                            receiptPhotoUrl: order.dispatchInfo?.receiptPhotoUrl,
                            courierReceiptRef: order.dispatchInfo?.courierReceiptRef,
                            waybillBarcode: order.dispatchInfo?.waybillBarcode,
                            logisticsMode: order.dispatchInfo?.logisticsMode,
                            logisticsMilestone: milestoneFor(targetSt),
                          });
                          const runSellerStatusUpdate = async (
                            targetSt:
                              | 'Confirmed & Packed'
                              | 'At Drop-off Station'
                              | 'In Transit'
                              | 'Ready at Pick-up Station'
                              | 'Out for Delivery'
                          ) => {
                            setOrderBusyId(order.id);
                            setOrderError(null);
                            const payload = dispatchPayloadFor(targetSt);
                            const milestone = milestoneFor(targetSt);
                            if (
                              milestone === 'In Transit' ||
                              milestone === 'Ready at Pick-up Station'
                            ) {
                              await syncStationTracking({
                                orderId: order.id,
                                milestone,
                                dropOffStationId: payload.dropOffStationId,
                                courierReceiptRef: payload.courierReceiptRef,
                                waybillBarcode: payload.waybillBarcode,
                                packedPhotoUrl: payload.packedPhotoUrl,
                                receiptPhotoUrl: payload.receiptPhotoUrl,
                              });
                            }
                            const res = await onUpdateOrderStatus(order.id, targetSt, payload);
                            setOrderBusyId(null);
                            if (!res.ok) setOrderError(res.error || 'Could not update status.');
                          };
                          return (
                            <>
                              {currentRank < 4 && (
                                <button
                                  type="button"
                                  disabled={orderBusyId === order.id}
                                  onClick={() => runSellerStatusUpdate(nextSt)}
                                  className="min-h-[38px] px-3.5 py-1.5 bg-[#0064D2] hover:bg-[#0051ab] text-white rounded-lg text-xs font-semibold"
                                >
                                  {order.status === 'Order Placed' || order.status === 'Held safely'
                                    ? 'Pack & Confirm'
                                    : order.status === 'Confirmed & Packed' ||
                                      order.status === 'At Drop-off Station' ||
                                      order.status === 'Dropped at Station'
                                    ? 'Mark In Transit'
                                    : order.fulfillmentMethod === 'pickup_station'
                                    ? 'Ready at Pick-up Station'
                                    : 'Out for Delivery'}
                                </button>
                              )}
                              {(
                                [
                                  'Confirmed & Packed',
                                  'At Drop-off Station',
                                  'In Transit',
                                  'Ready at Pick-up Station',
                                  'Out for Delivery',
                                ] as const
                              ).map((st) => {
                                const btnRank = stageRank(st);
                                const isCurrent = order.status === st;
                                const isBackward = btnRank < currentRank;
                                return (
                                  <button
                                    key={st}
                                    type="button"
                                    disabled={orderBusyId === order.id || isCurrent || isBackward}
                                    onClick={() => runSellerStatusUpdate(st)}
                                    className={`min-h-[36px] px-2.5 py-1.5 border rounded-lg text-[11px] font-semibold ${
                                      isCurrent
                                        ? 'bg-blue-50 border-blue-300 text-blue-800'
                                        : isBackward
                                        ? 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                                        : 'border-slate-300 hover:bg-slate-50 text-slate-800'
                                    }`}
                                  >
                                    {st}
                                  </button>
                                );
                              })}
                            </>
                          );
                        })()}

                        {(isSeller ||
                          (isBuyer &&
                            (order.status === 'Order Placed' || order.status === 'Held safely'))) && (
                          <button
                            type="button"
                            disabled={orderBusyId === order.id}
                            onClick={async () => {
                              setOrderBusyId(order.id);
                              setOrderError(null);
                              const res = await onRefundOrder(order.id);
                              setOrderBusyId(null);
                              if (!res.ok) setOrderError(res.error || 'Could not refund order.');
                            }}
                            className="min-h-[36px] px-3 py-1.5 border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold rounded-lg transition-colors"
                          >
                            {orderBusyId === order.id ? 'Refunding...' : 'Cancel & Refund'}
                          </button>
                        )}

                        {isBuyer && (() => {
                          const awaitingDispatch =
                            order.status === 'Order Placed' || order.status === 'Held safely';
                          const pinLocked = Boolean(order.deliveryPinLocked);
                          const enteredPin = (pinDrafts[order.id] ?? '').trim();
                          const readyToVerify = !awaitingDispatch && !pinLocked;
                          return (
                            <div className="w-full mt-2 rounded-xl border-2 border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                                    <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                                    <span>Verify Handover · Complete Pickup &amp; Ownership</span>
                                  </div>
                                  <p className="text-xs text-slate-700 leading-relaxed">
                                    Inspect your item at pickup, then enter your 4-digit Handover PIN to transfer official ownership to{' '}
                                    <strong>Items I Own</strong> and release {formatCurrency(order.sellerNetPayout)} to the seller.
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleCopyOrderCode(order.id)}
                                  aria-label={`Copy order code ${order.id}`}
                                  className="inline-flex items-center gap-1.5 font-mono text-xs font-extrabold text-[#0064D2] bg-white hover:bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-md shrink-0 transition-colors"
                                >
                                  <span>Code: {order.id}</span>
                                  {copiedOrderId === order.id ? (
                                    <Check className="w-3 h-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                <div className="text-xs text-slate-600">
                                  {pinLocked ? (
                                    <span className="font-semibold text-amber-800">
                                      Step needed: Pay the remaining station balance above via M-Pesa to unlock your 4-digit PIN.
                                    </span>
                                  ) : awaitingDispatch ? (
                                    <span className="font-semibold text-slate-700">
                                      Waiting for seller: Verify Handover unlocks as soon as the seller packs or drops off your parcel.
                                    </span>
                                  ) : (
                                    <span className="text-emerald-900 font-medium">
                                      Ready at handover: Enter the 4-digit PIN from your Ownership Pass above.
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={4}
                                    placeholder="4-digit PIN"
                                    aria-label="4-digit Handover PIN"
                                    disabled={!readyToVerify}
                                    value={pinDrafts[order.id] ?? ''}
                                    onChange={(e) =>
                                      setPinDrafts((prev) => ({
                                        ...prev,
                                        [order.id]: e.target.value.replace(/\D/g, '').slice(0, 4),
                                      }))
                                    }
                                    onKeyDown={async (e) => {
                                      if (
                                        e.key === 'Enter' &&
                                        readyToVerify &&
                                        enteredPin.length === 4 &&
                                        orderBusyId !== order.id
                                      ) {
                                        e.preventDefault();
                                        setOrderBusyId(order.id);
                                        setOrderError(null);
                                        const res = onVerifyHandover
                                          ? await onVerifyHandover(order.id, enteredPin)
                                          : await onConfirmDelivery(order.id, enteredPin);
                                        setOrderBusyId(null);
                                        if (!res.ok) {
                                          setOrderError(res.error || 'Could not verify handover.');
                                        } else {
                                          setVerifySuccessOrderId(order.id);
                                        }
                                      }
                                    }}
                                    className="w-28 min-h-[40px] px-3 py-1.5 border border-slate-300 disabled:bg-slate-100 rounded-lg font-mono text-sm font-bold text-center tracking-widest bg-white"
                                  />
                                  <button
                                    type="button"
                                    disabled={
                                      orderBusyId === order.id ||
                                      !readyToVerify ||
                                      enteredPin.length !== 4
                                    }
                                    onClick={async () => {
                                      setOrderBusyId(order.id);
                                      setOrderError(null);
                                      const res = onVerifyHandover
                                        ? await onVerifyHandover(order.id, enteredPin)
                                        : await onConfirmDelivery(order.id, enteredPin);
                                      setOrderBusyId(null);
                                      if (!res.ok) {
                                        setOrderError(res.error || 'Could not verify handover.');
                                      } else {
                                        setVerifySuccessOrderId(order.id);
                                      }
                                    }}
                                    className="min-h-[40px] px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold rounded-lg transition-colors shadow-sm"
                                  >
                                    {orderBusyId === order.id
                                      ? 'Verifying...'
                                      : 'Verify Handover & Claim Ownership'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  )}

                  {isBuyer && order.escrowStatus === 'RELEASED_TO_SELLER' && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <span className="font-semibold text-emerald-900">
                        {verifySuccessOrderId === order.id
                          ? `Handover complete for ${order.id}! Ownership is saved and seller payout released.`
                          : `Handover verified for ${order.id} · Official proof saved in Items I Own.`}
                      </span>
                      <button
                        type="button"
                        onClick={() => onTabChange('owned')}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg"
                      >
                        View in Items I Own →
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {activeTab === 'owned' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">Items I Own</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Digital proof of ownership transferred to your account when parcel handover is verified.
            </p>
          </div>
          {ownershipRecords.length === 0 ? (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              No verified items yet. Once you complete a station handover with your 4-digit PIN, your ownership proof appears here.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {ownershipRecords.map((rec) => (
                <div
                  key={rec.id}
                  className="border-2 border-emerald-200 bg-emerald-50/30 rounded-xl p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-emerald-200/70">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-[#0064D2] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                        Order Code: {rec.orderId}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-emerald-900">
                        {rec.id}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wider">
                      Verified Owner
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-16 h-14 rounded-lg overflow-hidden bg-white border border-slate-200 shrink-0">
                      <ListingVisual src={rec.itemImage} alt={rec.itemTitle} />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <button
                        type="button"
                        onClick={() => onSelectListing(rec.listingId)}
                        className="text-sm font-bold text-slate-900 hover:text-[#0064D2] text-left line-clamp-1"
                      >
                        {rec.itemTitle}
                      </button>
                      <div className="text-xs text-slate-600">
                        Owner: <strong className="text-slate-900">{rec.buyerName}</strong> ({rec.buyerPhone})
                      </div>
                      <div className="text-xs text-slate-600 tabular-nums">
                        Paid <span className="font-mono font-semibold">{formatCurrency(rec.pricePaid)}</span> · Seller: {rec.sellerName}
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span>{rec.pickupStationName || 'Jumia Pick-up Station Handover'}</span>
                    <span>Verified {formatRelativeTime(rec.verifiedAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'selling' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <h2 className="font-display text-lg font-bold text-slate-900">Listings &amp; Stock</h2>
            <button
              type="button"
              onClick={onGoSell}
              className="min-h-[38px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
            >
              New Listing
            </button>
          </div>

          {mySellerListings.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">No listings yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {mySellerListings.map((lst) => {
                const draft = stockDrafts[lst.id] ?? {
                  stock: String(lst.stock),
                  price: String(lst.buyItNowPrice ?? lst.currentBid),
                };
                return (
                  <div
                    key={lst.id}
                    className="py-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1 sm:max-w-md">
                      <div className="w-16 h-12 rounded-md overflow-hidden bg-slate-100 shrink-0">
                        <ListingVisual src={lst.images[0] || ''} alt={lst.title} />
                      </div>
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onSelectListing(lst.id)}
                          className="text-sm font-semibold text-slate-900 hover:text-blue-700 text-left line-clamp-1"
                        >
                          {lst.title}
                        </button>
                        <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {lst.status} · {lst.bidCount} bids · {lst.soldCount} sold
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      <label className="text-xs text-slate-600 flex items-center gap-1.5">
                        <span>Stock</span>
                        <input
                          type="number"
                          min="0"
                          value={draft.stock}
                          onChange={(e) =>
                            setStockDrafts((p) => ({
                              ...p,
                              [lst.id]: { ...draft, stock: e.target.value },
                            }))
                          }
                          className="w-16 px-2 py-1.5 border border-slate-300 rounded font-mono text-xs tabular-nums"
                        />
                      </label>

                      {lst.format !== 'auction' && (
                        <>
                          <label className="text-xs text-slate-600 flex items-center gap-1.5">
                            <span>KSh</span>
                            <input
                              type="number"
                              min="1"
                              value={draft.price}
                              onChange={(e) =>
                                setStockDrafts((p) => ({
                                  ...p,
                                  [lst.id]: { ...draft, price: e.target.value },
                                }))
                              }
                              className="w-24 px-2 py-1.5 border border-slate-300 rounded font-mono text-xs tabular-nums"
                            />
                          </label>
                          {lst.status === 'active' && (
                            <button
                              type="button"
                              onClick={async () => {
                                const dropped = Math.max(10, Math.round(Number(draft.price || 100) * 0.9));
                                setStockDrafts((p) => ({
                                  ...p,
                                  [lst.id]: { ...draft, price: String(dropped) },
                                }));
                                const res = await onUpdateInventory(lst.id, { buyItNowPrice: dropped });
                                flashNotice(lst.id, res.ok ? 'Dropped 10%' : res.error || 'Error');
                              }}
                              className="min-h-[34px] px-2.5 py-1.5 border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold rounded-md"
                            >
                              -10%
                            </button>
                          )}
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => handleSaveListingRow(lst)}
                        className="min-h-[34px] px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-md"
                      >
                        Save
                      </button>

                      <button
                        type="button"
                        onClick={() => onDuplicateListing(lst)}
                        className="min-h-[34px] px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-md"
                      >
                        Copy
                      </button>

                      {lst.status === 'active' ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await onUpdateInventory(lst.id, { status: 'ended' });
                            flashNotice(lst.id, res.ok ? 'Ended' : res.error || 'Error');
                          }}
                          className="min-h-[34px] px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-md"
                        >
                          End
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await onUpdateInventory(lst.id, {
                              relist: true,
                              stock: Math.max(1, Number(draft.stock) || 1),
                              durationHours: 72,
                            });
                            flashNotice(lst.id, res.ok ? 'Relisted' : res.error || 'Error');
                          }}
                          className="min-h-[34px] px-3 py-1.5 border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold rounded-md"
                        >
                          Relist
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={async () => {
                          const res = await onDeleteListing(lst.id);
                          if (!res.ok) flashNotice(lst.id, res.error || 'Cannot delete');
                        }}
                        className="min-h-[34px] px-3 py-1.5 border border-red-200 hover:bg-red-50 text-red-700 text-xs font-medium rounded-md"
                      >
                        Delete
                      </button>

                      {saveNotice[lst.id] && (
                        <span className="text-xs font-medium text-emerald-700">
                          {saveNotice[lst.id]}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'bids' && (
        <div className="space-y-8">
          <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6">
            <h2 className="font-display text-lg font-bold text-slate-900 mb-4">Bids</h2>
            {myBidListings.length === 0 ? (
              <p className="text-sm text-slate-500">No bids yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {myBidListings.map((lst) => {
                  const isWinning = lst.highBidderId === currentUser.id;
                  const alreadyOrdered = orders.some(
                    (o) => o.escrowStatus !== 'REFUNDED' && o.items.some((i) => i.listingId === lst.id)
                  );
                  const needsEscrowPayment = lst.status === 'sold' && isWinning && !alreadyOrdered;

                  return (
                    <div
                      key={lst.id}
                      className="py-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                        <div className="w-16 h-12 rounded-md overflow-hidden bg-slate-100 shrink-0">
                          <ListingVisual src={lst.images[0] || ''} alt={lst.title} />
                        </div>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onSelectListing(lst.id)}
                            className="text-sm font-semibold text-slate-900 hover:text-blue-700 text-left line-clamp-1"
                          >
                            {lst.title}
                          </button>
                          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            Current bid{' '}
                            <span className="font-mono font-semibold text-slate-800">
                              {formatCurrency(lst.currentBid)}
                            </span>{' '}
                            · {lst.bidCount} bids ·{' '}
                            {lst.status === 'active'
                              ? `${formatCountdown(lst.endsAt, now)} left`
                              : lst.status}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <span
                          className={`text-xs font-semibold ${
                            isWinning ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {lst.status === 'active'
                            ? isWinning
                              ? 'Winning'
                              : 'Outbid'
                            : isWinning
                            ? 'Won'
                            : 'Ended'}
                        </span>
                        {needsEscrowPayment && (
                          <button
                            type="button"
                            onClick={() => onPayWonAuction(lst)}
                            className="min-h-[36px] px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold"
                          >
                            Pay Safely Now
                          </button>
                        )}
                        {lst.status === 'sold' && isWinning && alreadyOrdered && (
                          <button
                            type="button"
                            onClick={() => onTabChange('orders')}
                            className="min-h-[36px] px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
                          >
                            View Order
                          </button>
                        )}
                        {lst.sellerId !== currentUser.id && (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpenChatForListing(lst.id, lst.sellerId)}
                              className="min-h-[36px] px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-800"
                            >
                              Chat Seller
                            </button>
                            {buildTelHref(lst.sellerPhone || '') && (
                              <a
                                href={buildTelHref(lst.sellerPhone || '') || undefined}
                                className="min-h-[36px] px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-800 inline-flex items-center"
                              >
                                Call
                              </a>
                            )}
                            {buildWhatsappHref(
                              lst.sellerWhatsapp || lst.sellerPhone || '',
                              `Hi ${lst.sellerName}, regarding "${lst.title}" on ecom.`
                            ) && (
                              <a
                                href={
                                  buildWhatsappHref(
                                    lst.sellerWhatsapp || lst.sellerPhone || '',
                                    `Hi ${lst.sellerName}, regarding "${lst.title}" on ecom.`
                                  ) || undefined
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[36px] px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold inline-flex items-center"
                              >
                                WhatsApp
                              </a>
                            )}
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectListing(lst.id)}
                          className="min-h-[36px] px-3.5 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-medium text-slate-800"
                        >
                          {lst.status === 'active' && !isWinning ? 'Raise Bid' : 'View'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6">
            <h2 className="font-display text-lg font-bold text-slate-900 mb-4">Offers</h2>
            {offers.length === 0 ? (
              <p className="text-sm text-slate-500">No offers yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {offers.map((offer) => {
                  const isSeller = offer.sellerId === currentUser.id;
                  const canRespond =
                    (isSeller && offer.status === 'pending') ||
                    (!isSeller && offer.status === 'countered');
                  const lst = listings.find((l) => l.id === offer.listingId);
                  const peerId = isSeller ? offer.buyerId : offer.sellerId;
                  const sellerTel = !isSeller ? buildTelHref(lst?.sellerPhone || '') : null;
                  const sellerWa = !isSeller
                    ? buildWhatsappHref(
                        lst?.sellerWhatsapp || lst?.sellerPhone || '',
                        `Hi ${lst?.sellerName || 'there'}, regarding my offer on "${offer.listingTitle}".`
                      )
                    : null;

                  return (
                    <div key={offer.id} className="py-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => onSelectListing(offer.listingId)}
                            className="text-sm font-semibold text-slate-900 hover:text-blue-700 text-left line-clamp-1"
                          >
                            {offer.listingTitle}
                          </button>
                          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {isSeller
                              ? `From ${offer.buyerName}`
                              : lst?.sellerName
                              ? `To ${lst.sellerName}`
                              : 'Your offer'}{' '}
                            ·{' '}
                            <span className="font-mono font-semibold text-slate-900">
                              {formatCurrency(offer.amount)}
                            </span>
                            {offer.counterAmount && (
                              <span className="ml-2 font-mono font-semibold text-blue-700">
                                → Counter {formatCurrency(offer.counterAmount)}
                              </span>
                            )}
                            <span className="ml-2 capitalize">· {offer.status}</span>
                          </div>
                          {offer.note && (
                            <p className="text-xs text-slate-600 mt-1 italic">“{offer.note}”</p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {canRespond && (
                            <>
                              <button
                                type="button"
                                onClick={() => onRespondOffer(offer.id, 'accept')}
                                className="min-h-[36px] px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                              >
                                {!isSeller ? 'Accept & Pay Safely' : 'Accept'}
                              </button>
                              {isSeller && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCounterOfferId(offer.id);
                                    setCounterPrice(String(Math.round(offer.amount * 1.05)));
                                  }}
                                  className="min-h-[36px] px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg"
                                >
                                  Counter
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onRespondOffer(offer.id, 'decline')}
                                className="min-h-[36px] px-3 py-1.5 border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold rounded-lg"
                              >
                                Decline
                              </button>
                            </>
                          )}

                          {offer.status === 'accepted' && (() => {
                            const pendingCheckoutReq =
                              !isSeller && offer.acceptedOrderRequestId
                                ? orderRequests.find(
                                    (r) =>
                                      r.id === offer.acceptedOrderRequestId && r.status === 'available'
                                  )
                                : undefined;
                            if (pendingCheckoutReq && onOpenRequestPayment) {
                              return (
                                <button
                                  type="button"
                                  onClick={() => onOpenRequestPayment(pendingCheckoutReq)}
                                  className="min-h-[36px] px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                                >
                                  Complete Checkout &amp; Pay
                                </button>
                              );
                            }
                            return (
                              <button
                                type="button"
                                onClick={() => onTabChange('orders')}
                                className="min-h-[36px] px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
                              >
                                View Order
                              </button>
                            );
                          })()}

                          {(offer.status === 'accepted' || offer.status === 'countered') && (
                            <button
                              type="button"
                              onClick={() => onOpenChatForListing(offer.listingId, peerId)}
                              className="min-h-[36px] px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg"
                            >
                              {isSeller ? 'Chat Buyer' : 'Chat Seller'}
                            </button>
                          )}

                          {sellerTel && (offer.status === 'accepted' || offer.status === 'countered') && (
                            <a
                              href={sellerTel}
                              className="min-h-[36px] px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center"
                            >
                              Call
                            </a>
                          )}

                          {sellerWa && (offer.status === 'accepted' || offer.status === 'countered') && (
                            <a
                              href={sellerWa}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[36px] px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center"
                            >
                              WhatsApp
                            </a>
                          )}
                        </div>
                      </div>

                      {counterOfferId === offer.id && (
                        <div className="flex flex-wrap items-center gap-2 bg-slate-50 p-3 rounded-lg">
                          <input
                            type="number"
                            min="1"
                            value={counterPrice}
                            onChange={(e) => setCounterPrice(e.target.value)}
                            className="w-32 px-2.5 py-1.5 bg-white border border-slate-300 rounded font-mono text-sm"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const parsed = Number(counterPrice);
                              if (!Number.isFinite(parsed) || parsed < 1) return;
                              await onRespondOffer(offer.id, 'counter', parsed);
                              setCounterOfferId(null);
                            }}
                            className="min-h-[36px] px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-md"
                          >
                            Send
                          </button>
                          <button
                            type="button"
                            onClick={() => setCounterOfferId(null)}
                            className="min-h-[36px] px-2 py-1.5 text-xs text-slate-500"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'watchlist' && (
        <div>
          {watchedListings.length === 0 ? (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Your watchlist is empty.
            </div>
          ) : (
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
              {watchedListings.map((lst) => (
                <ProductCard
                  key={lst.id}
                  listing={lst}
                  sellerShop={
                    shopsById?.[lst.sellerId] ||
                    (lst.sellerFirebaseUid ? shopsById?.[lst.sellerFirebaseUid] : undefined)
                  }
                  now={now}
                  isWatched={true}
                  isWinning={lst.highBidderId === currentUser.id}
                  cartQuantity={cartQtyById?.[lst.id] || 0}
                  onToggleWatch={onToggleWatch}
                  onSelect={onSelectListing}
                  onAddToCart={onAddToCart}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Marketplace Resale & Station Highlights */}
      <section className="mt-10 pt-6 border-t border-[#e5e5e5]">
        <SlidingMarketplaceAd
          placement="my-emart"
          listings={listings}
          shopsById={shopsById}
          onSelectListing={onSelectListing}
          onNavigateBrowse={onBrowseDeals}
          onOpenShop={onGoSell}
          onOpenCare={() => onOpenCare?.()}
          onOpenOrders={() => onTabChange('orders')}
        />

        <div className="w-screen relative left-1/2 -translate-x-1/2 bg-[#f7f7f7] border-b border-[#e5e5e5] py-8">
          <div className="max-w-[1280px] mx-auto px-3 sm:px-6 space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#191919]">
                Buy &amp; Resell Across ecom
              </h2>
              <span className="text-xs text-[#707070]">
                67 Pick-up Stations · 4-Digit PIN Safety
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <MarketplaceAd
                adId="my_resell_books"
                variant="card"
                actions={[
                  {
                    label: 'Open My ecom Shop',
                    tone: 'primary',
                    onClick: onGoSell,
                  },
                  ...(onBrowseDeals
                    ? [
                        {
                          label: 'Browse Books',
                          tone: 'ghost' as const,
                          onClick: () => onBrowseDeals({ category: 'books', format: 'all' }),
                        },
                      ]
                    : []),
                ]}
              />
              <MarketplaceAd
                adId="my_station_outdoors"
                variant="card"
                actions={[
                  {
                    label: 'Check My Orders',
                    tone: 'light',
                    onClick: () => onTabChange('orders'),
                  },
                  ...(onBrowseDeals
                    ? [
                        {
                          label: 'Shop Sports & Outdoors',
                          tone: 'ghost' as const,
                          onClick: () => onBrowseDeals({ category: 'sports', format: 'all' }),
                        },
                      ]
                    : []),
                ]}
              />
            </div>
          </div>
        </div>
      </section>

      {feedbackModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Leave a review"
          onClick={(e) => {
            if (e.target === e.currentTarget) setFeedbackModal(null);
          }}
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleFeedbackSubmit}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">Leave a review</h3>
              <button
                type="button"
                onClick={() => setFeedbackModal(null)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-slate-500">{feedbackModal.title}</p>

            <div className="grid grid-cols-3 gap-2">
              {(['positive', 'neutral', 'negative'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setFbRating(r)}
                  className={`py-2 text-xs font-semibold capitalize rounded-lg border ${
                    fbRating === r
                      ? 'border-blue-600 bg-blue-50 text-blue-800'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              required
              minLength={3}
              placeholder="Write a short review..."
              value={fbComment}
              onChange={(e) => setFbComment(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            {fbError && <p className="text-xs text-red-600">{fbError}</p>}
            <button
              type="submit"
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg"
            >
              Submit
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
