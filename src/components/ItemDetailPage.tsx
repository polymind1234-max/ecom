import { ChevronLeft, ChevronRight, Clock, Flag, Headset, Mail, MapPin, Maximize2, MessageCircle, Phone, ShieldCheck, Store, Truck, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ListingVisual } from './ListingVisual';
import { MarketplaceAd, SlidingMarketplaceAd } from './MarketplaceAd';
import {
  CUSTOMER_CARE_EMAIL,
  PICKUP_STATIONS,
  buildTelHref,
  buildWhatsappHref,
  copyTextToClipboard,
  formatCountdown,
  formatCurrency,
  formatDeliverySummary,
  formatRelativeTime,
  getBidIncrement,
  getCategoryLabel,
  getMinimumNextBid,
  getPickupCounties,
  getPickupStationById,
} from '../utils/format';
import type { CategoryId, Listing, OfferEntry, Order, OrderRequest, ScamReportReason, UserPublic } from '../types';

interface ItemDetailPageProps {
  listing: Listing;
  allListings?: Listing[];
  shopsById?: Record<string, UserPublic>;
  sellerShop?: UserPublic | null;
  orders: Order[];
  offers: OfferEntry[];
  orderRequests: OrderRequest[];
  wsStatus?: 'connecting' | 'connected' | 'reconnecting';
  now: number;
  currentUser: UserPublic | null;
  isWatched: boolean;
  onBack: () => void;
  onSelectListing?: (listingId: string) => void;
  onToggleWatch: (listingId: string) => void;
  onPlaceBid: (listingId: string, amount: number) => Promise<{ ok: boolean; error?: string }>;
  onAddToCart: (
    listingId: string,
    quantity: number,
    openCheckout?: boolean,
    selectedChoices?: Record<string, string>
  ) => void;
  onSendOrderRequest: (
    listingId: string,
    quantity: number,
    selectedChoices?: Record<string, string>
  ) => Promise<{ ok: boolean; request?: OrderRequest; error?: string }>;
  onCancelOrderRequest: (requestId: string) => Promise<{ ok: boolean; error?: string }>;
  onOpenRequestPayment: (request: OrderRequest) => void;
  onPayWonAuction: (listing: Listing) => void;
  onMakeOffer: (listingId: string, amount: number, note: string) => Promise<{ ok: boolean; error?: string }>;
  onRespondOffer: (
    offerId: string,
    action: 'accept' | 'decline' | 'counter',
    counterAmount?: number
  ) => Promise<void>;
  onOpenOrders: () => void;
  onContactSeller: (listing: Listing) => void;
  onManageListing: () => void;
  onViewSeller: (sellerId: string) => void;
  onRequireAuth: () => void;
  onOpenCare?: (orderRef?: string) => void;
  onNavigateBrowse?: (options?: { category?: CategoryId; format?: 'all' | 'auction' | 'buy_it_now' }) => void;
  onSwitchToSeller?: () => void;
  onReportListing?: (params: {
    targetId: string;
    reason: ScamReportReason;
    details: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export function ItemDetailPage({
  listing,
  allListings = [],
  shopsById,
  sellerShop,
  orders,
  offers,
  orderRequests,
  wsStatus = 'connected',
  now,
  currentUser,
  isWatched,
  onBack,
  onSelectListing,
  onToggleWatch,
  onPlaceBid,
  onAddToCart,
  onSendOrderRequest,
  onCancelOrderRequest,
  onOpenRequestPayment,
  onPayWonAuction,
  onMakeOffer,
  onRespondOffer,
  onOpenOrders,
  onContactSeller,
  onManageListing,
  onViewSeller,
  onRequireAuth,
  onOpenCare,
  onNavigateBrowse,
  onSwitchToSeller,
  onReportListing,
}: ItemDetailPageProps) {
  const minNextBid = getMinimumNextBid(listing);
  const inc = getBidIncrement(listing.currentBid);

  const [mediaMode, setMediaMode] = useState<'image' | 'video'>('image');
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [stationCountyFilter, setStationCountyFilter] = useState('All');
  const [previewStationId, setPreviewStationId] = useState(PICKUP_STATIONS[0].id);
  const [selectedChoices, setSelectedChoices] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const group of listing.choices || []) {
      if (group.options.length > 0) initial[group.name] = group.options[0];
    }
    return initial;
  });

  const [bidAmount, setBidAmount] = useState(String(minNextBid));
  const [bidBusy, setBidBusy] = useState(false);
  const [bidFeedback, setBidFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [bidHistoryOpen, setBidHistoryOpen] = useState(false);

  const [quantity, setQuantity] = useState(1);
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerAmount, setOfferAmount] = useState(
    String(Math.round((listing.buyItNowPrice ?? listing.currentBid) * 0.9))
  );
  const [offerNote, setOfferNote] = useState('');
  const [offerFeedback, setOfferFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [offerBusy, setOfferBusy] = useState(false);
  const [orderReqBusy, setOrderReqBusy] = useState(false);
  const [orderReqError, setOrderReqError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ScamReportReason>('off_platform_payment');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportNotice, setReportNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [bidFlash, setBidFlash] = useState(false);
  const prevBidRef = useRef(listing.currentBid);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!lightboxOpen && !bidHistoryOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxOpen) setLightboxOpen(false);
        else if (bidHistoryOpen) setBidHistoryOpen(false);
      } else if (lightboxOpen && listing.images.length > 1) {
        if (e.key === 'ArrowLeft') {
          setActiveImageIdx((i) => (i - 1 + listing.images.length) % listing.images.length);
        } else if (e.key === 'ArrowRight') {
          setActiveImageIdx((i) => (i + 1) % listing.images.length);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen, bidHistoryOpen, listing.images.length]);

  useEffect(() => {
    setMediaMode('image');
    setActiveImageIdx(0);
    const initial: Record<string, string> = {};
    for (const group of listing.choices || []) {
      if (group.options.length > 0) initial[group.name] = group.options[0];
    }
    setSelectedChoices(initial);
  }, [listing.id]);

  useEffect(() => {
    setBidAmount(String(getMinimumNextBid(listing)));
    if (listing.currentBid !== prevBidRef.current) {
      prevBidRef.current = listing.currentBid;
      setBidFlash(true);
      const t = window.setTimeout(() => setBidFlash(false), 950);
      return () => window.clearTimeout(t);
    }
  }, [listing.currentBid, listing.bidCount, listing.id]);

  const hasAuction = listing.format === 'auction' || listing.format === 'both';
  const hasBin = listing.format === 'buy_it_now' || listing.format === 'both';
  const isSeller = currentUser?.id === listing.sellerId;
  const isHighBidder = Boolean(currentUser && listing.highBidderId === currentUser.id);
  const hasBidBefore = Boolean(
    currentUser && listing.bids.some((b) => b.bidderId === currentUser.id)
  );
  const isOutbid = hasBidBefore && !isHighBidder && listing.status === 'active';

  const timeLeft = formatCountdown(listing.endsAt, now);

  const shopProfile = sellerShop?.shopProfile;
  const shopDisplayName =
    shopProfile?.shopName || listing.sellerShopName || listing.sellerName;
  const shopTagline = shopProfile?.shopTagline || listing.sellerShopTagline || '';
  const shopBio = shopProfile?.shopBio || '';
  const shopAddress =
    shopProfile?.shopAddress ||
    sellerShop?.location ||
    listing.pickupCity ||
    listing.location;
  const shopHours = shopProfile?.businessHours || '';
  const shopReturnPolicy = shopProfile?.returnPolicy || listing.returnsPolicy;
  const shopPhone = shopProfile?.shopPhone || listing.sellerPhone || sellerShop?.phone || '';
  const shopWhatsapp =
    shopProfile?.shopWhatsapp ||
    listing.sellerWhatsapp ||
    sellerShop?.whatsapp ||
    shopPhone;
  const shopEmail = shopProfile?.shopEmail || listing.sellerEmail || sellerShop?.email || '';
  const shopFeedbackPercent = sellerShop?.positivePercent ?? listing.sellerFeedbackPercent;
  const shopFeedbackCount = sellerShop?.feedbackScore ?? listing.sellerFeedbackCount;
  const shopItemsSold = sellerShop?.itemsSold ?? listing.soldCount;

  const telHref = buildTelHref(shopPhone);
  const waHref = buildWhatsappHref(
    shopWhatsapp,
    `Hi ${shopDisplayName}, I'm interested in "${listing.title}" on ecom.`
  );

  const selectedStation = getPickupStationById(previewStationId);

  const handleBidSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setBidBusy(true);
    setBidFeedback(null);
    const res = await onPlaceBid(listing.id, Number(bidAmount));
    setBidBusy(false);
    if (res.ok) {
      setBidFeedback({ type: 'success', text: 'Bid placed.' });
    } else {
      setBidFeedback({ type: 'error', text: res.error || 'Could not place bid.' });
    }
  };

  const handleOfferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setOfferBusy(true);
    setOfferFeedback(null);
    const res = await onMakeOffer(listing.id, Number(offerAmount), offerNote);
    setOfferBusy(false);
    if (res.ok) {
      setOfferFeedback({ type: 'success', text: 'Offer sent to seller.' });
      setOfferNote('');
    } else {
      setOfferFeedback({ type: 'error', text: res.error || 'Could not send offer.' });
    }
  };

  const hasIdentifiers = Boolean(
    listing.identifiers?.upc ||
      listing.identifiers?.ean ||
      listing.identifiers?.isbn ||
      listing.identifiers?.mpn
  );

  const buyerActiveOrder = currentUser
    ? orders.find(
        (o) =>
          o.buyerId === currentUser.id &&
          o.escrowStatus !== 'REFUNDED' &&
          o.items.some((i) => i.listingId === listing.id)
      )
    : undefined;

  const myListingOffers = currentUser
    ? offers.filter(
        (o) =>
          o.listingId === listing.id &&
          o.buyerId === currentUser.id &&
          o.status !== 'declined'
      )
    : [];

  const myOrderRequest = currentUser
    ? orderRequests.find(
        (r) =>
          r.listingId === listing.id &&
          r.buyerId === currentUser.id &&
          r.status !== 'cancelled' &&
          r.status !== 'paid'
      )
    : undefined;

  const hasWonUnpaid =
    listing.status === 'sold' &&
    isHighBidder &&
    !orders.some(
      (o) =>
        o.escrowStatus !== 'REFUNDED' && o.items.some((i) => i.listingId === listing.id)
    );

  const handleTriggerOrderRequest = async () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setOrderReqBusy(true);
    setOrderReqError(null);
    const res = await onSendOrderRequest(listing.id, quantity, selectedChoices);
    setOrderReqBusy(false);
    if (!res.ok) {
      setOrderReqError(res.error || 'Could not send order request.');
    }
  };

  const actionPanelRef = useRef<HTMLDivElement | null>(null);
  const showMobileBar =
    listing.status === 'active' && !isSeller && (hasBin || hasAuction);

  return (
    <div className={`max-w-[1360px] mx-auto px-3 sm:px-6 py-5 sm:py-7 ${showMobileBar ? 'pb-24 lg:pb-8' : ''}`}>
      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-[#707070] mb-4 sm:mb-5 min-w-0">
        <button
          type="button"
          onClick={onBack}
          className="text-[#191919] hover:text-[#3665f3] font-medium min-h-[30px]"
        >
          Back to Catalog
        </button>
        <span aria-hidden="true">/</span>
        <span>{getCategoryLabel(listing.category)}</span>
        <span aria-hidden="true">/</span>
        <span className="truncate min-w-0 max-w-full sm:max-w-md text-[#191919]">{listing.title}</span>
      </div>

      {/* 3-Column PDP Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Main Left + Center Card (9 cols on lg) */}
        <div className="lg:col-span-9 space-y-5 min-w-0">
          <div className="bg-white border border-[#e5e5e5] rounded-xl p-4 sm:p-6">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              {/* Product Media Gallery */}
              <div className="md:col-span-6 space-y-3 min-w-0">
                <div className="relative aspect-[4/3] rounded-lg overflow-hidden bg-[#f7f7f7] border border-[#e5e5e5]">
                  {mediaMode === 'video' && listing.videoUrl ? (
                    <video
                      src={listing.videoUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-contain bg-black"
                    />
                  ) : (
                    <>
                      <ListingVisual
                        src={listing.images[activeImageIdx] || listing.images[0] || ''}
                        alt={listing.title}
                        priority
                      />
                      {listing.images.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setLightboxOpen(true)}
                          aria-label="Enlarge photo"
                          className="absolute bottom-3 right-3 p-2 rounded-lg bg-slate-900/75 hover:bg-slate-900 text-white transition-colors"
                        >
                          <Maximize2 className="w-4 h-4" />
                        </button>
                      )}
                      {listing.images.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setActiveImageIdx(
                                (i) => (i - 1 + listing.images.length) % listing.images.length
                              )
                            }
                            aria-label="Previous photo"
                            className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white text-slate-900 flex items-center justify-center shadow"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setActiveImageIdx((i) => (i + 1) % listing.images.length)
                            }
                            aria-label="Next photo"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white text-slate-900 flex items-center justify-center shadow"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </>
                  )}
                  {listing.status !== 'active' && (
                    <div className="absolute inset-0 bg-slate-900/45 flex items-center justify-center pointer-events-none">
                      <span className="px-4 py-2 bg-white text-slate-900 font-semibold text-sm rounded-lg">
                        {listing.status === 'sold' ? 'Sold' : 'Ended'}
                      </span>
                    </div>
                  )}
                </div>

                {(listing.images.length > 1 || listing.videoUrl) && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {listing.images.map((img, i) => (
                      <button
                        key={img + i}
                        type="button"
                        onClick={() => {
                          setMediaMode('image');
                          setActiveImageIdx(i);
                        }}
                        className={`w-16 h-12 rounded-md overflow-hidden border-2 shrink-0 ${
                          mediaMode === 'image' && activeImageIdx === i
                            ? 'border-[#0064D2]'
                            : 'border-slate-200'
                        }`}
                      >
                        <ListingVisual src={img} alt={`${listing.title} ${i + 1}`} />
                      </button>
                    ))}
                    {listing.videoUrl && (
                      <button
                        type="button"
                        onClick={() => setMediaMode('video')}
                        className={`h-12 px-3 rounded-md border-2 text-xs font-semibold shrink-0 bg-slate-900 text-white ${
                          mediaMode === 'video' ? 'border-[#0064D2]' : 'border-transparent'
                        }`}
                      >
                        Video
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Center Purchase & Action Box */}
              <div ref={actionPanelRef} className="md:col-span-6 space-y-4 min-w-0">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mb-2 tabular-nums">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#0064D2]">
                      {listing.condition} · {listing.watcherIds.length} saved
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={async () => {
                          const shareUrl = `${window.location.origin}/?item=${encodeURIComponent(
                            listing.id
                          )}`;
                          const code = listing.itemCode ? ` (${listing.itemCode})` : '';
                          const text = `${listing.title}${code} — ${formatCurrency(
                            listing.buyItNowPrice ?? listing.currentBid
                          )} on ecom ${shareUrl}`;
                          let shared = false;
                          if (navigator.share) {
                            try {
                              await navigator.share({ title: listing.title, text, url: shareUrl });
                              shared = true;
                            } catch {
                              shared = false;
                            }
                          }
                          const copied = shared || (await copyTextToClipboard(shareUrl));
                          if (copied) {
                            setCopiedLink(true);
                            if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
                            copyTimerRef.current = window.setTimeout(
                              () => setCopiedLink(false),
                              1800
                            );
                          }
                        }}
                        className="font-medium text-slate-600 hover:text-slate-900"
                      >
                        {copiedLink ? 'Link copied' : 'Share'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleWatch(listing.id)}
                        className={`font-medium ${
                          isWatched ? 'text-red-600' : 'text-slate-700 hover:text-[#0064D2]'
                        }`}
                      >
                        {isWatched ? 'Saved' : 'Save'}
                      </button>
                    </div>
                  </div>

                  <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 leading-snug break-words min-w-0">
                    {listing.title}
                  </h1>
                  {listing.subtitle && (
                    <p className="text-sm text-slate-500 mt-1 break-words">{listing.subtitle}</p>
                  )}
                </div>

                {listing.choices && listing.choices.length > 0 && (
                  <div className="pt-3 border-t border-slate-200 space-y-2.5">
                    {listing.choices.map((group) => (
                      <div key={group.name}>
                        <div className="text-xs font-semibold text-slate-700 mb-1.5">
                          {group.name}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {group.options.map((opt) => {
                            const active = selectedChoices[group.name] === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() =>
                                  setSelectedChoices((prev) => ({ ...prev, [group.name]: opt }))
                                }
                                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                                  active
                                    ? 'border-[#0064D2] bg-blue-50 text-[#0064D2] font-semibold'
                                    : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {isHighBidder && listing.status === 'active' && (
                  <div className="px-3.5 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-800">
                    You have the highest bid.
                  </div>
                )}
                {isOutbid && (
                  <div className="px-3.5 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs font-medium text-amber-900">
                    Someone placed a higher bid.
                  </div>
                )}

                {myOrderRequest && !buyerActiveOrder && (
                  <div
                    className={`p-3.5 rounded-xl border space-y-2 ${
                      myOrderRequest.status === 'available'
                        ? 'bg-emerald-50 border-emerald-200'
                        : myOrderRequest.status === 'unavailable'
                        ? 'bg-red-50 border-red-200'
                        : 'bg-blue-50 border-blue-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`text-xs font-bold ${
                          myOrderRequest.status === 'available'
                            ? 'text-emerald-900'
                            : myOrderRequest.status === 'unavailable'
                            ? 'text-red-900'
                            : 'text-blue-900'
                        }`}
                      >
                        {myOrderRequest.status === 'available'
                          ? 'Item available — ready to pay'
                          : myOrderRequest.status === 'unavailable'
                          ? 'Seller marked unavailable'
                          : `Order request sent to ${listing.sellerName}`}
                      </span>
                      {wsStatus === 'reconnecting' && myOrderRequest.status === 'pending' && (
                        <span className="text-[11px] font-medium text-amber-800">
                          Reconnecting...
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-xs leading-relaxed ${
                        myOrderRequest.status === 'available'
                          ? 'text-emerald-800'
                          : myOrderRequest.status === 'unavailable'
                          ? 'text-red-800'
                          : 'text-blue-800'
                      }`}
                    >
                      {myOrderRequest.status === 'available'
                        ? `${listing.sellerName} confirmed availability. Choose Pick-up Station or Door Delivery and your payment method.`
                        : myOrderRequest.status === 'unavailable'
                        ? myOrderRequest.sellerNote ||
                          'This item is currently unavailable from the seller.'
                        : 'Waiting for seller confirmation. As soon as availability is confirmed, checkout opens automatically.'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {myOrderRequest.status === 'available' && (
                        <button
                          type="button"
                          onClick={() => onOpenRequestPayment(myOrderRequest)}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                        >
                          Proceed to Checkout
                        </button>
                      )}
                      {myOrderRequest.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => onContactSeller(listing)}
                            className="px-3 py-1.5 bg-white border border-blue-300 hover:bg-blue-100 text-blue-900 text-xs font-semibold rounded-lg"
                          >
                            Message Seller
                          </button>
                          <button
                            type="button"
                            onClick={() => onCancelOrderRequest(myOrderRequest.id)}
                            className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            Cancel request
                          </button>
                        </>
                      )}
                      {myOrderRequest.status === 'unavailable' && listing.stock > 0 && (
                        <button
                          type="button"
                          disabled={orderReqBusy}
                          onClick={handleTriggerOrderRequest}
                          className="px-3.5 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                        >
                          Send request again
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {buyerActiveOrder && (
                  <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-blue-900">
                        Order #{buyerActiveOrder.id} · {buyerActiveOrder.status}
                      </span>
                      <span className="font-mono text-xs font-bold text-blue-900 tabular-nums">
                        {formatCurrency(buyerActiveOrder.total)}
                      </span>
                    </div>
                    {buyerActiveOrder.deliverySecurityCode && (
                      <div className="text-xs text-blue-900">
                        Delivery Security PIN:{' '}
                        <span className="font-mono font-bold tracking-widest bg-white px-2 py-0.5 rounded border border-blue-200">
                          {buyerActiveOrder.deliverySecurityCode}
                        </span>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={onOpenOrders}
                        className="px-4 py-2 bg-[#3665f3] hover:bg-[#2851d8] text-white text-xs font-semibold rounded-full transition-colors"
                      >
                        Track &amp; Confirm Delivery
                      </button>
                      <button
                        type="button"
                        onClick={() => onContactSeller(listing)}
                        className="px-3.5 py-2 bg-white border border-blue-300 hover:bg-blue-100 text-blue-900 text-xs font-semibold rounded-lg"
                      >
                        Message Seller
                      </button>
                    </div>
                  </div>
                )}

                {myListingOffers.length > 0 && !buyerActiveOrder && (
                  <div className="space-y-2">
                    {myListingOffers.slice(0, 2).map((off) => (
                      <div
                        key={off.id}
                        className={`p-3 rounded-xl border text-xs space-y-2 ${
                          off.status === 'countered'
                            ? 'bg-blue-50 border-blue-200 text-blue-950'
                            : off.status === 'accepted'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                            : 'bg-slate-50 border-slate-200 text-slate-800'
                        }`}
                      >
                        <span className="font-semibold block">
                          {off.status === 'countered' && off.counterAmount
                            ? `Seller countered: ${formatCurrency(off.counterAmount)}`
                            : off.status === 'accepted'
                            ? `Offer accepted (${formatCurrency(off.counterAmount ?? off.amount)})`
                            : `Offer pending: ${formatCurrency(off.amount)}`}
                        </span>
                        {off.status === 'countered' && (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => onRespondOffer(off.id, 'accept')}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-md"
                            >
                              Accept &amp; Pay Safely
                            </button>
                            <button
                              type="button"
                              onClick={() => onRespondOffer(off.id, 'decline')}
                              className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold rounded-md"
                            >
                              Decline
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {hasWonUnpaid && (
                  <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-3">
                    <div className="text-sm font-bold text-emerald-900">
                      You won this auction for {formatCurrency(listing.currentBid)}!
                    </div>
                    <button
                      type="button"
                      onClick={() => onPayWonAuction(listing)}
                      className="w-full min-h-[42px] py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg"
                    >
                      Complete Payment · {formatCurrency(listing.currentBid)}
                    </button>
                  </div>
                )}

                {isSeller && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs font-medium text-slate-700">Your listing</span>
                    <button
                      type="button"
                      onClick={onManageListing}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md"
                    >
                      Manage Stock &amp; Dispatcher
                    </button>
                  </div>
                )}

                {hasAuction && (
                  <div className="pt-3 border-t border-slate-200 space-y-3">
                    <div
                      className={`flex items-baseline justify-between gap-4 rounded-lg p-1 -m-1 transition-colors ${
                        bidFlash ? 'animate-bid-flash' : ''
                      }`}
                    >
                      <div>
                        <div className="text-xs text-slate-500">
                          {listing.bidCount > 0 ? 'Current bid' : 'Starting bid'}
                        </div>
                        <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
                          {formatCurrency(listing.currentBid)}
                        </div>
                      </div>
                      <div className="text-right">
                        <button
                          type="button"
                          onClick={() => setBidHistoryOpen(true)}
                          className="text-xs font-semibold text-[#0064D2] hover:underline tabular-nums"
                        >
                          {listing.bidCount} {listing.bidCount === 1 ? 'bid' : 'bids'}
                        </button>
                        <div className="text-xs text-slate-600 mt-0.5 tabular-nums">
                          <span
                            className={listing.endsAt - now < 3600_000 ? 'text-red-600 font-semibold' : ''}
                          >
                            {listing.status === 'active' ? `${timeLeft} left` : 'Ended'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {listing.status === 'active' && !isSeller && (
                      <form onSubmit={handleBidSubmit} className="space-y-2.5">
                        <div className="grid grid-cols-3 gap-1.5">
                          {[minNextBid, minNextBid + inc, minNextBid + inc * 3].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setBidAmount(String(preset))}
                              className="min-w-0 truncate py-1.5 px-2 text-[11px] sm:text-xs font-mono font-medium border border-slate-200 hover:border-[#0064D2] hover:text-[#0064D2] rounded-md tabular-nums"
                            >
                              {formatCurrency(preset)}
                            </button>
                          ))}
                        </div>

                        <div className="flex gap-2">
                          <div className="relative flex-1 min-w-0">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 font-mono text-xs">
                              KSh
                            </span>
                            <input
                              type="number"
                              min={minNextBid}
                              step="1"
                              value={bidAmount}
                              onChange={(e) => setBidAmount(e.target.value)}
                              aria-label="Your bid"
                              className="w-full min-w-0 pl-11 pr-3 py-2 border border-slate-300 rounded-lg font-mono text-sm font-semibold text-slate-900 tabular-nums focus:outline-none focus:border-[#0064D2]"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={bidBusy}
                            className="px-5 min-h-[42px] bg-[#3665f3] hover:bg-[#2851d8] disabled:opacity-60 text-white text-sm font-semibold rounded-full whitespace-nowrap shrink-0 transition-colors"
                          >
                            {bidBusy ? 'Bidding...' : 'Place bid'}
                          </button>
                        </div>
                      </form>
                    )}

                    {bidFeedback && (
                      <div
                        className={`text-xs px-3 py-2 rounded-lg border ${
                          bidFeedback.type === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-red-50 border-red-200 text-red-700'
                        }`}
                      >
                        {bidFeedback.text}
                      </div>
                    )}
                  </div>
                )}

                {hasBin && listing.buyItNowPrice && (
                  <div className="pt-3 border-t border-[#e5e5e5] space-y-3">
                    <div className="flex items-baseline justify-between">
                      <div>
                        <div className="text-xs text-[#707070]">Price</div>
                        <div className="font-mono text-2xl font-extrabold text-[#191919] tabular-nums mt-0.5">
                          {formatCurrency(listing.buyItNowPrice)}
                        </div>
                      </div>
                      <div
                        className={`text-xs font-semibold tabular-nums ${
                          listing.stock > 0 ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {listing.stock > 0 ? `${listing.stock} units left` : 'Out of stock'}
                      </div>
                    </div>

                    {listing.status === 'active' && listing.stock > 0 && !isSeller && (
                      <div className="space-y-2.5">
                        {listing.stock > 1 && (
                          <div className="flex items-center gap-3 text-sm">
                            <span className="text-[#707070] text-xs">Qty:</span>
                            <div className="inline-flex items-center border border-[#e5e5e5] rounded-lg">
                              <button
                                type="button"
                                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                                className="px-3 py-1 text-[#191919] hover:bg-[#f7f7f7]"
                              >
                                -
                              </button>
                              <span className="px-3 py-1 font-mono text-sm tabular-nums">
                                {quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => setQuantity((q) => Math.min(listing.stock, q + 1))}
                                className="px-3 py-1 text-[#191919] hover:bg-[#f7f7f7]"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={orderReqBusy || myOrderRequest?.status === 'pending'}
                          onClick={() => {
                            if (myOrderRequest?.status === 'available') {
                              onOpenRequestPayment(myOrderRequest);
                            } else {
                              handleTriggerOrderRequest();
                            }
                          }}
                          className="w-full min-h-[44px] py-2.5 px-5 bg-[#3665f3] hover:bg-[#2851d8] disabled:opacity-70 text-white text-sm font-bold rounded-full transition-colors shadow-xs"
                        >
                          {orderReqBusy
                            ? 'Sending Order Request...'
                            : myOrderRequest?.status === 'pending'
                            ? 'Waiting for Seller Confirmation...'
                            : myOrderRequest?.status === 'available'
                            ? 'Available — Choose Payment Method'
                            : 'Order'}
                        </button>

                        {orderReqError && <p className="text-xs text-red-600">{orderReqError}</p>}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onAddToCart(listing.id, quantity, true, selectedChoices)
                            }
                            className="w-full py-2.5 px-4 bg-[#191919] hover:bg-[#333333] text-white text-xs sm:text-sm font-semibold rounded-full transition-colors"
                          >
                            Instant Checkout
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onAddToCart(listing.id, quantity, false, selectedChoices)
                            }
                            className="w-full py-2.5 px-4 bg-white hover:bg-[#f7f7f7] text-[#191919] border border-[#e5e5e5] hover:border-[#3665f3] text-xs sm:text-sm font-semibold rounded-full transition-colors"
                          >
                            Add to Cart
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {listing.acceptsOffers && listing.status === 'active' && listing.stock > 0 && !isSeller && (
                  <div className="pt-3 border-t border-slate-200">
                    {!offerOpen ? (
                      <button
                        type="button"
                        onClick={() => setOfferOpen(true)}
                        className="w-full py-2 px-4 border border-[#3665f3] text-[#3665f3] hover:bg-[#3665f3]/5 text-xs sm:text-sm font-semibold rounded-full transition-colors"
                      >
                        Make an offer
                      </button>
                    ) : (
                      <form
                        onSubmit={handleOfferSubmit}
                        className="space-y-3 bg-[#f7f7f7] p-3.5 rounded-lg border border-[#e5e5e5]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-[#191919]">Your offer</span>
                          <button
                            type="button"
                            onClick={() => setOfferOpen(false)}
                            className="text-xs text-[#707070] hover:text-[#191919]"
                          >
                            Close
                          </button>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {[10, 15, 20].map((pct) => {
                            const base = listing.buyItNowPrice ?? listing.currentBid;
                            const suggested = Math.max(
                              50,
                              Math.round((base * (1 - pct / 100)) / 10) * 10
                            );
                            return (
                              <button
                                key={pct}
                                type="button"
                                onClick={() => setOfferAmount(String(suggested))}
                                className="min-w-0 truncate py-1.5 px-1.5 text-[11px] font-mono border border-[#e5e5e5] bg-white hover:border-[#3665f3] rounded text-[#191919] tabular-nums"
                              >
                                -{pct}% · {formatCurrency(suggested)}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={offerAmount}
                          onChange={(e) => setOfferAmount(e.target.value)}
                          required
                          className="w-full px-3 py-2 bg-white border border-[#e5e5e5] rounded-lg font-mono text-sm tabular-nums"
                        />
                        <textarea
                          rows={2}
                          placeholder="Note for seller (optional)"
                          value={offerNote}
                          onChange={(e) => setOfferNote(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-[#e5e5e5] rounded-lg text-xs"
                        />
                        <button
                          type="submit"
                          disabled={offerBusy}
                          className="w-full py-2 bg-[#3665f3] hover:bg-[#2851d8] text-white text-xs font-semibold rounded-full transition-colors"
                        >
                          {offerBusy ? 'Sending...' : 'Send offer'}
                        </button>
                        {offerFeedback && (
                          <p
                            className={`text-xs ${
                              offerFeedback.type === 'success' ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {offerFeedback.text}
                          </p>
                        )}
                      </form>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Product Details & Description Below */}
          <section className="bg-white border border-[#e5e5e5] rounded-xl p-5 sm:p-6">
            <h2 className="font-display text-base sm:text-lg font-bold text-[#191919] mb-3">
              Description
            </h2>
            <p className="text-sm text-[#191919]/85 leading-relaxed whitespace-pre-line">
              {listing.description}
            </p>
          </section>

          <section className="bg-white border border-[#e5e5e5] rounded-xl p-5 sm:p-6">
            <h2 className="font-display text-base sm:text-lg font-bold text-[#191919] mb-4">
              Specifications
            </h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2.5 text-sm">
              <div className="flex justify-between gap-4 py-2 border-b border-slate-100 min-w-0">
                <dt className="text-slate-500 shrink-0">Condition</dt>
                <dd className="font-medium text-slate-900 text-right break-words min-w-0">
                  {listing.condition}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2 border-b border-slate-100 min-w-0">
                <dt className="text-slate-500 shrink-0">Category</dt>
                <dd className="font-medium text-slate-900 text-right break-words min-w-0">
                  {getCategoryLabel(listing.category)}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2 border-b border-slate-100 min-w-0">
                <dt className="text-slate-500 shrink-0">Delivery</dt>
                <dd className="font-medium text-slate-900 text-right break-words min-w-0">
                  {formatDeliverySummary(listing)}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2 border-b border-slate-100 min-w-0">
                <dt className="text-slate-500 shrink-0">Seller Location</dt>
                <dd className="font-medium text-slate-900 text-right break-words min-w-0">
                  {shopAddress}
                </dd>
              </div>
              {(listing.itemCode || listing.identifiers?.mpn) && (
                <div className="flex justify-between gap-4 py-2 border-b border-slate-100 min-w-0">
                  <dt className="text-slate-500 shrink-0">Item code</dt>
                  <dd className="font-mono font-medium text-slate-900 text-right break-all min-w-0">
                    {listing.itemCode || listing.identifiers?.mpn}
                  </dd>
                </div>
              )}
              {hasIdentifiers && listing.identifiers?.upc && (
                <div className="flex justify-between gap-4 py-2 border-b border-slate-100 min-w-0">
                  <dt className="text-slate-500 shrink-0">UPC</dt>
                  <dd className="font-mono font-medium text-slate-900 text-right break-all min-w-0">
                    {listing.identifiers.upc}
                  </dd>
                </div>
              )}
              {hasIdentifiers && listing.identifiers?.ean && (
                <div className="flex justify-between gap-4 py-2 border-b border-slate-100 min-w-0">
                  <dt className="text-slate-500 shrink-0">EAN</dt>
                  <dd className="font-mono font-medium text-slate-900 text-right break-all min-w-0">
                    {listing.identifiers.ean}
                  </dd>
                </div>
              )}
              {hasIdentifiers && listing.identifiers?.isbn && (
                <div className="flex justify-between gap-4 py-2 border-b border-slate-100 min-w-0">
                  <dt className="text-slate-500 shrink-0">ISBN</dt>
                  <dd className="font-mono font-medium text-slate-900 text-right break-all min-w-0">
                    {listing.identifiers.isbn}
                  </dd>
                </div>
              )}
              {Object.entries(listing.specifics).map(([key, val]) => (
                <div key={key} className="flex justify-between gap-4 py-2 border-b border-slate-100 min-w-0">
                  <dt className="text-slate-500 shrink-0">{key}</dt>
                  <dd className="font-medium text-slate-900 text-right break-words min-w-0">{val}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Dedicated Shop Details & Direct Contacts directly under listed product */}
          <section
            aria-label="Shop Details and Contacts"
            className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4 min-w-0"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 text-[#0064D2] flex items-center justify-center shrink-0">
                  <Store className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Sold &amp; Fulfilled by ecom Shop
                  </div>
                  <button
                    type="button"
                    onClick={() => onViewSeller(listing.sellerId)}
                    className="font-display text-lg font-bold text-slate-900 hover:text-[#0064D2] hover:underline text-left break-words"
                  >
                    {shopDisplayName}
                  </button>
                  {shopTagline && (
                    <p className="text-xs font-medium text-[#3665f3] mt-0.5 break-words">
                      {shopTagline}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 mt-1 tabular-nums">
                    <span>Owner: {listing.sellerName}</span>
                    {sellerShop?.memberSince && <span>· Member since {sellerShop.memberSince}</span>}
                    <span className="font-semibold text-emerald-700">
                      · {shopFeedbackPercent}% positive ({shopFeedbackCount} reviews)
                    </span>
                    <span>· {shopItemsSold} sold</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onViewSeller(listing.sellerId)}
                className="px-4 py-2 border border-slate-300 hover:border-[#0064D2] hover:text-[#0064D2] rounded-full text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0 transition-colors"
              >
                Visit Full Shopfront →
              </button>
            </div>

            {shopBio && (
              <p className="text-sm text-slate-700 leading-relaxed break-words">
                {shopBio}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg min-w-0">
                <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                  <MapPin className="w-3.5 h-3.5 text-[#0064D2] shrink-0" />
                  <span>Shop Location / Dispatch Hub</span>
                </div>
                <div className="text-slate-900 font-medium mt-1 break-words">
                  {shopAddress || 'Worldwide'}
                </div>
              </div>

              {shopHours && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                    <Clock className="w-3.5 h-3.5 text-[#0064D2] shrink-0" />
                    <span>Opening Hours</span>
                  </div>
                  <div className="text-slate-900 font-medium mt-1 break-words">
                    {shopHours}
                  </div>
                </div>
              )}

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg min-w-0">
                <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>Returns &amp; Handover Policy</span>
                </div>
                <div className="text-slate-900 font-medium mt-1 break-words">
                  {shopReturnPolicy}
                </div>
              </div>

              {shopPhone && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                    <Phone className="w-3.5 h-3.5 text-[#0064D2] shrink-0" />
                    <span>Shop Phone</span>
                  </div>
                  <div className="font-mono text-slate-900 font-medium mt-1 break-all">
                    {shopPhone}
                  </div>
                </div>
              )}

              {shopWhatsapp && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>Shop WhatsApp</span>
                  </div>
                  <div className="font-mono text-slate-900 font-medium mt-1 break-all">
                    {shopWhatsapp}
                  </div>
                </div>
              )}

              {shopEmail && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                    <Mail className="w-3.5 h-3.5 text-[#0064D2] shrink-0" />
                    <span>Shop Email</span>
                  </div>
                  <div className="text-slate-900 font-medium mt-1 break-all">
                    {shopEmail}
                  </div>
                </div>
              )}
            </div>

            {!isSeller && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onContactSeller(listing)}
                  className="min-h-[38px] px-4 py-2 bg-[#191919] hover:bg-[#333333] text-white text-xs font-semibold rounded-full transition-colors inline-flex items-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Message Shop</span>
                </button>
                {telHref && (
                  <a
                    href={telHref}
                    className="min-h-[38px] px-4 py-2 border border-[#e5e5e5] hover:border-[#3665f3] text-[#191919] text-xs font-semibold rounded-full inline-flex items-center gap-1.5"
                  >
                    <Phone className="w-3.5 h-3.5 shrink-0 text-[#3665f3]" />
                    <span>Call {shopPhone}</span>
                  </a>
                )}
                {waHref && (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-full inline-flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>WhatsApp Shop</span>
                  </a>
                )}
                {shopEmail && (
                  <a
                    href={`mailto:${shopEmail}`}
                    className="min-h-[38px] px-4 py-2 border border-[#e5e5e5] hover:border-[#3665f3] text-[#191919] text-xs font-semibold rounded-full inline-flex items-center gap-1.5"
                  >
                    <Mail className="w-3.5 h-3.5 shrink-0 text-[#3665f3]" />
                    <span>Email Shop</span>
                  </a>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Right Delivery & Returns + Seller Information Sidebar (3 cols on lg) */}
        <aside className="lg:col-span-3 lg:sticky lg:top-20 space-y-4 min-w-0">
          <div className="bg-white border border-[#e5e5e5] rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-[#f7f7f7] border-b border-[#e5e5e5]">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#191919]">
                Delivery &amp; Returns
              </h2>
            </div>

            <div className="p-4 space-y-4 text-xs">
              {/* Interactive County-Filtered Station Preview */}
              {(() => {
                const counties = getPickupCounties();
                const filteredStations =
                  stationCountyFilter === 'All'
                    ? PICKUP_STATIONS
                    : PICKUP_STATIONS.filter(
                        (st) => (st.county || st.city) === stationCountyFilter
                      );
                return (
                  <div className="space-y-2">
                    <label className="block font-semibold text-slate-700">
                      47 Counties · {PICKUP_STATIONS.length} Pick-up Stations
                    </label>
                    <select
                      value={stationCountyFilter}
                      onChange={(e) => {
                        const nextCounty = e.target.value;
                        setStationCountyFilter(nextCounty);
                        const firstInCounty =
                          nextCounty === 'All'
                            ? PICKUP_STATIONS[0]
                            : PICKUP_STATIONS.find((s) => (s.county || s.city) === nextCounty);
                        if (firstInCounty) setPreviewStationId(firstInCounty.id);
                      }}
                      aria-label="Filter pick-up stations by county"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-[#0064D2]"
                    >
                      <option value="All">All 47 Counties ({PICKUP_STATIONS.length} stations)</option>
                      {counties.map((county) => (
                        <option key={county} value={county}>
                          {county}
                        </option>
                      ))}
                    </select>
                    <select
                      value={previewStationId}
                      onChange={(e) => setPreviewStationId(e.target.value)}
                      aria-label="Pick-up station location"
                      className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-[#0064D2]"
                    >
                      {filteredStations.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.county} · {st.name} ({formatCurrency(st.fee)})
                        </option>
                      ))}
                    </select>
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                      <div className="flex items-start gap-2">
                        <MapPin className="w-4 h-4 text-[#0064D2] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900">
                            {selectedStation.name} · {formatCurrency(selectedStation.fee)}
                          </div>
                          <div className="text-[#0064D2] font-semibold mt-0.5">
                            {selectedStation.eta}
                            {selectedStation.agentCode ? ` · Desk ${selectedStation.agentCode}` : ''}
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            {selectedStation.address}
                          </div>
                          {selectedStation.landmark && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              Landmark: {selectedStation.landmark}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Hours: {selectedStation.hours}
                          </div>
                          {selectedStation.paybillOrTill && (
                            <div className="text-[11px] text-amber-800 font-medium mt-0.5">
                              Pay on Delivery: {selectedStation.paymentDesk || 'Station Counter'} ({selectedStation.paybillOrTill} or Cash)
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="flex items-start gap-2.5 pt-2 border-t border-slate-100">
                <Truck className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-slate-900">
                    Door Delivery ·{' '}
                    {listing.shippingCost === 0
                      ? 'Free / Negotiable'
                      : formatCurrency(listing.shippingCost)}
                  </div>
                  <div className="text-slate-600 mt-0.5">
                    Delivered to your home or office (1–3 days)
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2.5 pt-2 border-t border-slate-100">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-slate-900">Safe Payment &amp; 4-Digit PIN</div>
                  <div className="text-slate-600 mt-0.5 leading-snug">
                    Supports M-Pesa Express, Pay on Delivery &amp; Card. Every order gets an Official Code (ECOM-...), Ownership Pass, and private 4-digit PIN.
                  </div>
                </div>
              </div>

              {onOpenCare && (
                <div className="pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => onOpenCare()}
                    className="w-full py-2 px-3 rounded-lg bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-200 text-slate-700 hover:text-[#0064D2] font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Headset className="w-3.5 h-3.5 text-[#0064D2] shrink-0" />
                    <span className="truncate">Need help? {CUSTOMER_CARE_EMAIL}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="bg-[#f7f7f7] border border-[#e5e5e5] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wider text-[#707070]">
                Shop Information &amp; Contacts
              </div>
              <button
                type="button"
                onClick={() => onViewSeller(listing.sellerId)}
                className="text-[11px] font-semibold text-[#3665f3] hover:underline shrink-0"
              >
                Visit Shop
              </button>
            </div>
              <div>
                <button
                  type="button"
                  onClick={() => onViewSeller(listing.sellerId)}
                  className="font-display text-base font-bold text-[#191919] hover:text-[#3665f3] hover:underline text-left truncate block max-w-full"
                >
                  {shopDisplayName}
                </button>
                {shopTagline && (
                  <div className="text-[11px] font-medium text-[#3665f3] mt-0.5 break-words">
                    {shopTagline}
                  </div>
                )}
                <div className="text-xs text-[#707070] mt-1 tabular-nums break-words">
                  Seller: {listing.sellerName} · {shopFeedbackPercent}% positive · {shopAddress}
                </div>
                {shopEmail && (
                  <div className="text-[11px] text-[#707070] mt-0.5 truncate">
                    Shop email: {shopEmail}
                  </div>
                )}
              </div>

              {!isSeller && (
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onContactSeller(listing)}
                    className="w-full min-h-[38px] px-4 py-2 bg-[#191919] hover:bg-[#333333] rounded-full text-xs font-semibold text-white transition-colors"
                  >
                    Chat &amp; Arrange Delivery
                  </button>
                  <div className="flex flex-wrap gap-2">
                    {telHref && (
                      <a
                        href={telHref}
                        className="flex-1 min-h-[36px] inline-flex items-center justify-center px-2.5 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-800 truncate"
                      >
                        Call
                      </a>
                    )}
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 min-h-[36px] inline-flex items-center justify-center px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 rounded-lg text-xs font-semibold text-white"
                      >
                        WhatsApp
                      </a>
                    )}
                    {shopEmail && (
                      <a
                        href={`mailto:${shopEmail}`}
                        className="flex-1 min-h-[36px] inline-flex items-center justify-center px-2.5 py-1.5 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-800 truncate"
                      >
                        Email
                      </a>
                    )}
                  </div>
                <p className="text-[11px] text-slate-500 pt-1 leading-snug">
                  Safety tip: Keep all payments inside ecom Escrow. Never pay deposits outside the platform.
                </p>

                {onReportListing && (
                  <div className="pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        if (!currentUser) {
                          onRequireAuth();
                          return;
                        }
                        setReportOpen((v) => !v);
                        setReportNotice(null);
                      }}
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 hover:text-red-700"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>Report suspicious listing or scam</span>
                    </button>

                    {reportOpen && (
                      <div className="mt-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                        <select
                          value={reportReason}
                          onChange={(e) => setReportReason(e.target.value as ScamReportReason)}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded text-xs"
                        >
                          <option value="off_platform_payment">Asking to pay outside Escrow</option>
                          <option value="counterfeit_or_fake">Fake or misleading item</option>
                          <option value="phishing_link">Suspicious link or phishing</option>
                          <option value="suspicious_pricing">Unrealistic / bait pricing scam</option>
                          <option value="spam_or_flood">Spam / duplicate listing</option>
                          <option value="other">Other safety concern</option>
                        </select>
                        <textarea
                          rows={2}
                          value={reportDetails}
                          onChange={(e) => setReportDetails(e.target.value)}
                          placeholder="Tell our safety team what happened..."
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded text-xs"
                        />
                        {reportNotice && (
                          <p
                            className={`text-[11px] font-medium ${
                              reportNotice.type === 'success' ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {reportNotice.text}
                          </p>
                        )}
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setReportOpen(false)}
                            className="px-2.5 py-1 text-[11px] text-slate-600 hover:text-slate-900"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={reportBusy}
                            onClick={async () => {
                              setReportBusy(true);
                              setReportNotice(null);
                              const res = await onReportListing({
                                targetId: listing.id,
                                reason: reportReason,
                                details: reportDetails,
                              });
                              setReportBusy(false);
                              if (res.ok) {
                                setReportNotice({
                                  type: 'success',
                                  text: 'Report sent to safety team. Thank you for keeping ecom safe.',
                                });
                                setReportDetails('');
                              } else {
                                setReportNotice({
                                  type: 'error',
                                  text: res.error || 'Could not send report.',
                                });
                              }
                            }}
                            className="px-3 py-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-[11px] font-semibold rounded"
                          >
                            {reportBusy ? 'Sending...' : 'Submit Report'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {onSwitchToSeller && (
            <MarketplaceAd
              adId="item_sidebar_sell_similar"
              variant="sidebar"
              actions={[
                {
                  label: 'Open My ecom Shop',
                  tone: 'primary',
                  onClick: onSwitchToSeller,
                },
              ]}
            />
          )}
        </aside>
      </div>

      {/* Big Sliding Marketplace & Live Product Spotlight (Full-Screen Edge-to-Edge) */}
      <SlidingMarketplaceAd
        placement="item"
        listings={allListings}
        shopsById={shopsById}
        excludeListingId={listing.id}
        onSelectListing={onSelectListing}
        onNavigateBrowse={onNavigateBrowse}
        onOpenShop={onSwitchToSeller}
        onViewSeller={onViewSeller}
        onOpenCare={() => onOpenCare?.()}
        className="mt-8"
      />

      {/* Bottom Marketplace Editorial Ads (Full-Screen Edge-to-Edge Band) */}
      <div className="w-screen relative left-1/2 -translate-x-1/2 bg-[#f7f7f7] border-b border-[#e5e5e5] py-8">
        <div className="max-w-[1360px] mx-auto px-3 sm:px-6 grid grid-cols-1 md:grid-cols-2 gap-5">
          <MarketplaceAd
            adId="item_stations_network"
            variant="card"
            actions={[
              ...(onOpenCare
                ? [
                    {
                      label: 'Station & PIN Help',
                      tone: 'light' as const,
                      onClick: () => onOpenCare(),
                    },
                  ]
                : []),
              ...(onNavigateBrowse
                ? [
                    {
                      label: 'Browse All Deals',
                      tone: 'ghost' as const,
                      onClick: () => onNavigateBrowse({ category: 'all', format: 'all' }),
                    },
                  ]
                : []),
            ]}
          />
          <MarketplaceAd
            adId="item_watches_craft"
            variant="card"
            actions={[
              ...(onNavigateBrowse
                ? [
                    {
                      label: 'Shop Watches & Jewelry',
                      tone: 'light' as const,
                      onClick: () => onNavigateBrowse({ category: 'watches', format: 'all' }),
                    },
                    {
                      label: 'Explore Cameras',
                      tone: 'ghost' as const,
                      onClick: () => onNavigateBrowse({ category: 'cameras', format: 'all' }),
                    },
                  ]
                : []),
              ...(!onNavigateBrowse
                ? [
                    {
                      label: 'Back to Catalog',
                      tone: 'light' as const,
                      onClick: onBack,
                    },
                  ]
                : []),
            ]}
          />
        </div>
      </div>

      {/* Bid History Modal */}
      {bidHistoryOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Bid history"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBidHistoryOpen(false);
          }}
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-lg max-h-[80vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">Bids</h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {listing.bidCount} bids · {formatCurrency(listing.currentBid)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBidHistoryOpen(false)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                Close
              </button>
            </div>

            <div className="p-6 overflow-y-auto">
              {listing.bids.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-6">No bids yet.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                      <th className="pb-2 font-medium">Buyer</th>
                      <th className="pb-2 font-medium">Bid</th>
                      <th className="pb-2 font-medium text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {listing.bids.map((b, i) => (
                      <tr key={b.id}>
                        <td className="py-2.5 font-medium text-slate-800">
                          {b.bidderName}
                          {i === 0 && (
                            <span className="ml-2 text-xs text-emerald-700 font-semibold">
                              High
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 font-mono font-semibold text-slate-900 tabular-nums">
                          {formatCurrency(b.amount)}
                        </td>
                        <td className="py-2.5 text-right text-xs text-slate-500">
                          {formatRelativeTime(b.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Photo Lightbox */}
      {lightboxOpen && listing.images.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${listing.title} gallery`}
          className="fixed inset-0 z-50 bg-slate-950/92 flex flex-col justify-between p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <div className="flex items-center justify-between text-white text-xs">
            <span className="truncate max-w-md">{listing.title}</span>
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white"
              aria-label="Close photo"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div
            className="flex-1 flex items-center justify-center relative max-h-[80dvh] my-2"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={listing.images[activeImageIdx] || listing.images[0]}
              alt={listing.title}
              className="max-w-full max-h-full object-contain rounded-lg"
            />
            {listing.images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setActiveImageIdx((i) => (i - 1 + listing.images.length) % listing.images.length)
                  }
                  aria-label="Previous photo"
                  className="absolute left-2 sm:left-4 w-10 h-10 rounded-full bg-white/90 text-slate-900 flex items-center justify-center"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveImageIdx((i) => (i + 1) % listing.images.length)}
                  aria-label="Next photo"
                  className="absolute right-2 sm:right-4 w-10 h-10 rounded-full bg-white/90 text-slate-900 flex items-center justify-center"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>
          <div className="text-center text-xs text-slate-300 tabular-nums">
            Photo {activeImageIdx + 1} of {listing.images.length}
          </div>
        </div>
      )}

      {/* Compact Mobile Bottom Action Bar */}
      {showMobileBar && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 px-3 h-14 flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] text-slate-500 truncate">
              {hasBin && !hasAuction ? 'Price' : hasAuction ? `${listing.bidCount} bids` : ''}
            </div>
            <div className="font-mono text-sm font-bold text-slate-900 tabular-nums truncate">
              {formatCurrency(
                hasBin && !hasAuction
                  ? listing.buyItNowPrice ?? listing.currentBid
                  : listing.currentBid
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onContactSeller(listing)}
            className="px-3 min-h-[40px] border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            Chat
          </button>
          <button
            type="button"
            disabled={orderReqBusy}
            onClick={() => {
              if (hasBin && listing.stock > 0 && !hasAuction) {
                if (myOrderRequest?.status === 'available') {
                  onOpenRequestPayment(myOrderRequest);
                } else if (myOrderRequest?.status === 'pending') {
                  actionPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                } else {
                  handleTriggerOrderRequest();
                }
              } else {
                actionPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }
            }}
            className="px-5 min-h-[40px] bg-[#3665f3] hover:bg-[#2851d8] disabled:opacity-60 text-white text-xs font-bold rounded-full whitespace-nowrap shrink-0 transition-colors"
          >
            {hasBin && listing.stock > 0 && !hasAuction
              ? myOrderRequest?.status === 'available'
                ? 'Pay Now'
                : myOrderRequest?.status === 'pending'
                ? 'Requested'
                : 'Order'
              : hasBin && hasAuction
              ? 'Bid / Order'
              : 'Place Bid'}
          </button>
        </div>
      )}
    </div>
  );
}
