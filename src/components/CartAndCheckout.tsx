import { Check, Copy, Headset, Lock, MapPin, Search, ShieldCheck, Truck, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ListingVisual } from './ListingVisual';
import { syncOrderToFirestore } from '../firebase';
import {
  INTEGRATION_CONFIG,
  initiatePayment,
  isLivePaymentGatewayConfigured,
  normalizeKenyanPhone254,
  verifyPaymentWebhook,
} from '../services/integrations';
import {
  CUSTOMER_CARE_EMAIL,
  PICKUP_STATIONS,
  buildTelHref,
  buildWhatsappHref,
  calcFeeBreakdown,
  calculateZoneDeliveryFee,
  copyTextToClipboard,
  formatCurrency,
  getCartItemKey,
  getListingDeliveryMethods,
  getPayOnDeliveryDetails,
  getPickupCounties,
  getPickupStationById,
  getStationCodes,
} from '../utils/format';
import type {
  CartItem,
  DeliveryMethod,
  Listing,
  MpesaPaymentAttempt,
  NotificationChannel,
  Order,
  OrderPaymentStatus,
  OrderRequest,
  PaymentOptionType,
  UserPublic,
} from '../types';

interface CartDrawerProps {
  open: boolean;
  cart: CartItem[];
  listings: Listing[];
  onClose: () => void;
  onUpdateQty: (itemKey: string, qty: number) => void;
  onRemove: (itemKey: string) => void;
  onProceedCheckout: () => void;
}

export function CartDrawer({
  open,
  cart,
  listings,
  onClose,
  onUpdateQty,
  onRemove,
  onProceedCheckout,
}: CartDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const resolved = cart
    .map((ci) => {
      const listing = listings.find((l) => l.id === ci.listingId);
      return listing ? { ...ci, listing, itemKey: getCartItemKey(ci.listingId, ci.selectedChoices) } : null;
    })
    .filter(Boolean) as {
    itemKey: string;
    listingId: string;
    quantity: number;
    selectedChoices?: Record<string, string>;
    listing: Listing;
  }[];

  const subtotal = resolved.reduce((acc, item) => {
    const unit = item.listing.buyItNowPrice ?? item.listing.currentBid;
    return acc + unit * item.quantity;
  }, 0);

  const hasStockIssue = resolved.some(
    (item) => item.listing.status !== 'active' || item.listing.stock < item.quantity
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Shopping cart"
      className="fixed inset-0 z-50 bg-slate-900/45 flex justify-end"
    >
      <div className="flex-1" onClick={onClose} />
      <aside className="w-full max-w-md bg-white h-full flex flex-col border-l border-slate-200">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Cart ({resolved.reduce((s, r) => s + r.quantity, 0)})
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-medium text-slate-500 hover:text-slate-900 px-2 py-1"
            aria-label="Close cart"
          >
            Close
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          {resolved.length === 0 ? (
            <div className="text-center py-14 text-sm text-slate-500">Your cart is empty.</div>
          ) : (
            resolved.map(({ itemKey, listing, quantity, selectedChoices }) => {
              const unit = listing.buyItNowPrice ?? listing.currentBid;
              const unavailable = listing.status !== 'active' || listing.stock < quantity;
              return (
                <div
                  key={itemKey}
                  className="p-3.5 border border-slate-200 rounded-xl flex gap-3.5"
                >
                  <div className="w-20 h-16 rounded-md overflow-hidden bg-slate-100 shrink-0">
                    <ListingVisual src={listing.images[0] || ''} alt={listing.title} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-slate-900 line-clamp-2">
                      {listing.title}
                    </div>
                    {selectedChoices && Object.keys(selectedChoices).length > 0 && (
                      <div className="text-xs text-slate-500 mt-0.5 truncate">
                        {Object.entries(selectedChoices)
                          .map(([k, v]) => `${k}: ${v}`)
                          .join(' · ')}
                      </div>
                    )}
                    <div className="font-mono text-sm font-bold text-slate-900 tabular-nums mt-1">
                      {formatCurrency(unit)}
                    </div>
                    {unavailable && (
                      <div className="text-xs font-medium text-red-600 mt-1">
                        Only {listing.stock} left
                      </div>
                    )}
                    <div className="flex items-center justify-between mt-2.5">
                      <div className="inline-flex items-center border border-slate-300 rounded-md">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(itemKey, Math.max(1, quantity - 1))}
                          className="px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
                        >
                          -
                        </button>
                        <span className="px-2.5 py-1 font-mono text-xs tabular-nums">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateQty(
                              itemKey,
                              Math.min(Math.max(1, listing.stock), quantity + 1)
                            )
                          }
                          className="px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
                        >
                          +
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemove(itemKey)}
                        className="text-xs text-red-600 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {resolved.length > 0 && (
          <div className="p-5 sm:p-6 border-t border-slate-200 bg-slate-50 space-y-3">
            <div className="flex justify-between text-sm text-slate-600 tabular-nums">
              <span>Items subtotal</span>
              <span className="font-mono font-medium text-slate-900">
                {formatCurrency(subtotal)}
              </span>
            </div>
            <div className="text-xs text-slate-500">
              Select Pick-up Station, Door Delivery, or Seller Meetup &amp; payment option at checkout.
            </div>
            <button
              type="button"
              disabled={hasStockIssue}
              onClick={onProceedCheckout}
              className="w-full py-3 bg-[#3665f3] hover:bg-[#2851d8] disabled:opacity-50 text-white text-sm font-bold rounded-full transition-colors"
            >
              {hasStockIssue ? 'Update quantities' : `Checkout (${formatCurrency(subtotal)})`}
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}

export interface PlaceOrderPayload {
  items: { listingId: string; quantity: number; selectedChoices?: Record<string, string> }[];
  fulfillmentMethod: DeliveryMethod;
  pickupStationId?: string;
  paymentType?: PaymentOptionType;
  paymentStatus?: OrderPaymentStatus;
  mpesaReceipt?: string;
  checkoutRequestId?: string;
  notificationChannel?: NotificationChannel;
  shippingAddress: Order['shippingAddress'];
  paymentMethod: string;
  orderRequestId?: string;
  pickupSchedule?: {
    scheduledDate: string;
    timeWindow: string;
    meetupLocation: string;
    notes: string;
  };
}

export interface MpesaCheckoutPayload {
  phone: string;
  paymentType?: PaymentOptionType;
  items: { listingId: string; quantity: number; selectedChoices?: Record<string, string> }[];
  fulfillmentMethod: DeliveryMethod;
  pickupStationId?: string;
  notificationChannel?: NotificationChannel;
  shippingAddress: Order['shippingAddress'];
  orderRequestId?: string;
  pickupSchedule?: {
    scheduledDate: string;
    timeWindow: string;
    meetupLocation: string;
    notes: string;
  };
}

interface CheckoutModalProps {
  open: boolean;
  cart: CartItem[];
  listings: Listing[];
  orderRequests?: OrderRequest[];
  currentUser: UserPublic | null;
  orderRequestId?: string | null;
  focusPayment?: boolean;
  activeMpesaPayment?: MpesaPaymentAttempt | null;
  mpesaCompletedOrder?: Order | null;
  onClose: () => void;
  onPlaceOrder: (
    params: PlaceOrderPayload
  ) => Promise<{ ok: boolean; order?: Order; error?: string }>;
  onInitiateMpesaCheckout?: (
    params: MpesaCheckoutPayload
  ) => Promise<{ ok: boolean; payment?: MpesaPaymentAttempt; error?: string }>;
  onCheckMpesaStatus: (
    paymentId: string
  ) => Promise<{ ok: boolean; payment?: MpesaPaymentAttempt; order?: Order; error?: string }>;
  onConfirmMpesaSandboxPin: (
    paymentId: string,
    action: 'confirm' | 'cancel',
    pin?: string
  ) => Promise<{ ok: boolean; payment?: MpesaPaymentAttempt; order?: Order; error?: string }>;
  onClearMpesaPayment: () => void;
  onOpenChatForListing?: (listingId: string, recipientId: string) => void;
  onRequireAuth: () => void;
  onViewOrders: () => void;
  onOpenCare?: (orderRef?: string) => void;
}

const CHECKOUT_PREFS_KEY = 'emart_checkout_prefs_v1';

function loadCheckoutPrefs(): {
  fulfillmentMethod?: DeliveryMethod;
  pickupStationId?: string;
  street?: string;
  city?: string;
  stateCode?: string;
  postalCode?: string;
  phone?: string;
} {
  try {
    const raw = window.localStorage.getItem(CHECKOUT_PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function CheckoutModal({
  open,
  cart,
  listings,
  orderRequests = [],
  currentUser,
  orderRequestId,
  focusPayment = false,
  activeMpesaPayment,
  mpesaCompletedOrder,
  onClose,
  onPlaceOrder,
  onCheckMpesaStatus,
  onConfirmMpesaSandboxPin,
  onClearMpesaPayment,
  onOpenChatForListing,
  onRequireAuth,
  onViewOrders,
  onOpenCare,
}: CheckoutModalProps) {
  const initialPrefs = loadCheckoutPrefs();
  const [fulfillmentMethod, setFulfillmentMethod] = useState<DeliveryMethod>(
    initialPrefs.fulfillmentMethod || 'pickup_station'
  );
  const [pickupStationId, setPickupStationId] = useState(
    initialPrefs.pickupStationId || PICKUP_STATIONS[0].id
  );
  const [stationCountyFilter, setStationCountyFilter] = useState<string>('All');
  const [stationSearch, setStationSearch] = useState('');
  const [notificationChannel, setNotificationChannel] = useState<NotificationChannel>(
    currentUser?.notificationChannel || 'both'
  );

  const [fullName, setFullName] = useState(currentUser?.displayName || '');
  const [deliveryPhone, setDeliveryPhone] = useState(
    initialPrefs.phone || currentUser?.phone || ''
  );
  const [street, setStreet] = useState(initialPrefs.street || '');
  const [city, setCity] = useState(initialPrefs.city || currentUser?.location || '');
  const [stateCode, setStateCode] = useState(initialPrefs.stateCode || '');
  const [postalCode, setPostalCode] = useState(initialPrefs.postalCode || '00100');
  const [deliveryNotes, setDeliveryNotes] = useState('');

  const [pickupDate, setPickupDate] = useState('');
  const [pickupTime, setPickupTime] = useState('2:00 PM - 4:00 PM');
  const [meetupLocation, setMeetupLocation] = useState('');
  const [pickupNotes, setPickupNotes] = useState('');

  const [paymentType, setPaymentType] = useState<PaymentOptionType>('mpesa');
  const [mobilePayPhone, setMobilePayPhone] = useState(
    initialPrefs.phone || currentUser?.phone || ''
  );
  const [mpesaPin, setMpesaPin] = useState('');
  const [mpesaBusy, setMpesaBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [copiedOrderCode, setCopiedOrderCode] = useState(false);
  const [gatewayPrompt, setGatewayPrompt] = useState<{
    mode: 'live_gateway' | 'simulated_live_stk';
    paymentType: PaymentOptionType;
    phone: string;
    amount: number;
    secondsLeft: number;
    paymentStatus: OrderPaymentStatus;
    message: string;
    mpesaReceipt?: string;
    checkoutRequestId?: string;
    order?: Order;
  } | null>(null);
  const paymentSectionRef = useRef<HTMLDivElement | null>(null);
  const gatewayAbortedRef = useRef(false);
  const gatewayUnsubRef = useRef<(() => void) | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CHECKOUT_PREFS_KEY,
        JSON.stringify({
          fulfillmentMethod,
          pickupStationId,
          street: street.slice(0, 120),
          city: city.slice(0, 80),
          stateCode: stateCode.slice(0, 80),
          postalCode: postalCode.slice(0, 20),
          phone: deliveryPhone.slice(0, 24),
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [fulfillmentMethod, pickupStationId, street, city, stateCode, postalCode, deliveryPhone]);

  const resolved = cart
    .map((ci) => {
      const listing = listings.find((l) => l.id === ci.listingId);
      return listing ? { ...ci, listing } : null;
    })
    .filter(Boolean) as {
    listingId: string;
    quantity: number;
    selectedChoices?: Record<string, string>;
    listing: Listing;
  }[];

  const allowsMeetup =
    resolved.length === 0 ||
    resolved.some((r) => getListingDeliveryMethods(r.listing).includes('pickup'));

  useEffect(() => {
    if (open) {
      gatewayAbortedRef.current = false;
      setError(null);
      setConfirmedOrder(null);
      setGatewayPrompt(null);
      setMpesaPin('');
      if (currentUser) {
        setFullName((prev) => prev || currentUser.displayName);
        setCity((prev) => prev || currentUser.location);
        setDeliveryPhone((prev) => prev || currentUser.phone || '');
        setMobilePayPhone((prev) => prev || currentUser.phone || '');
        if (currentUser.notificationChannel) {
          setNotificationChannel(currentUser.notificationChannel);
        }
      }
      if (focusPayment) {
        window.setTimeout(() => {
          paymentSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 120);
      }
    } else {
      gatewayAbortedRef.current = true;
      gatewayUnsubRef.current?.();
      gatewayUnsubRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, currentUser?.id, cart.length, focusPayment]);

  useEffect(() => {
    if (mpesaCompletedOrder && activeMpesaPayment?.purpose === 'order') {
      setConfirmedOrder(mpesaCompletedOrder);
    }
  }, [mpesaCompletedOrder, activeMpesaPayment?.purpose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConfirmedOrder(null);
        onClearMpesaPayment();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClearMpesaPayment, onClose]);

  if (!open) return null;

  const primaryListing = resolved[0]?.listing;
  const selectedStation = getPickupStationById(pickupStationId);
  const selectedStationCodes = getStationCodes(selectedStation);
  const zonePricing = calculateZoneDeliveryFee({
    sellerLocation: primaryListing?.pickupCity || primaryListing?.location,
    pickupStationId: selectedStation.id,
  });
  const activeOrderRequest = orderRequestId
    ? orderRequests.find((r) => r.id === orderRequestId && r.status === 'available')
    : undefined;

  const subtotal = resolved.reduce((s, item) => {
    const isWonAuction =
      item.listing.status === 'sold' &&
      Boolean(currentUser && item.listing.highBidderId === currentUser.id);
    const hasNegotiatedUnit =
      activeOrderRequest &&
      activeOrderRequest.listingId === item.listingId &&
      Number.isFinite(activeOrderRequest.unitPrice) &&
      activeOrderRequest.unitPrice > 0;
    const unit = hasNegotiatedUnit
      ? activeOrderRequest.unitPrice
      : isWonAuction
      ? item.listing.currentBid
      : item.listing.buyItNowPrice ?? item.listing.currentBid;
    return s + unit * item.quantity;
  }, 0);

  let shipping = 0;
  if (fulfillmentMethod === 'pickup_station') {
    shipping = zonePricing.fee;
  } else if (fulfillmentMethod === 'door_delivery' || fulfillmentMethod === 'courier' || fulfillmentMethod === 'delivery') {
    const seen = new Set<string>();
    for (const item of resolved) {
      if (!seen.has(item.listing.id)) {
        seen.add(item.listing.id);
        shipping += item.listing.shippingCost;
      }
    }
  }

  const podDeliveryFee =
    paymentType === 'pay_on_delivery' && fulfillmentMethod !== 'pickup'
      ? shipping > 0
        ? shipping
        : 150
      : shipping;
  const effectiveShipping = paymentType === 'pay_on_delivery' ? podDeliveryFee : shipping;
  const total = Math.round((subtotal + effectiveShipping) * 100) / 100;
  const feeBreakdown = calcFeeBreakdown(total);

  const paymentMethodLabel =
    paymentType === 'mpesa'
      ? `M-Pesa (${mobilePayPhone.trim() || 'Phone'})`
      : paymentType === 'pay_on_delivery'
      ? `Pay on Delivery (Delivery fee via M-Pesa ${mobilePayPhone.trim() || 'Phone'})`
      : 'Debit / Credit Card (Held safely)';

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }

    if (
      (notificationChannel === 'phone' || notificationChannel === 'both') &&
      !deliveryPhone.trim() &&
      !mobilePayPhone.trim() &&
      !currentUser.phone
    ) {
      setError('Enter a phone number to get SMS order and pickup PIN messages.');
      return;
    }

    if (paymentType === 'pay_on_delivery' && fulfillmentMethod === 'pickup') {
      setError('Pay on Delivery needs a Jumia Pick-up Station or Door Delivery.');
      return;
    }

    const addressPayload =
      fulfillmentMethod === 'pickup_station'
        ? {
            fullName: fullName.trim() || currentUser.displayName,
            street: selectedStation.name,
            city: selectedStation.city,
            state: 'Kenya',
            postalCode: '00100',
            phone: deliveryPhone.trim() || mobilePayPhone.trim() || currentUser.phone || '',
            notes: selectedStation.address,
          }
        : {
            fullName: fullName.trim() || currentUser.displayName,
            street: street.trim() || 'Meetup / Pickup',
            city: city.trim() || currentUser.location,
            state: stateCode.trim(),
            postalCode: postalCode.trim() || '00100',
            phone: deliveryPhone.trim() || mobilePayPhone.trim() || currentUser.phone || '',
            notes: deliveryNotes.trim(),
          };

    const pickupPayload =
      fulfillmentMethod === 'pickup' && pickupDate && meetupLocation
        ? {
            scheduledDate: pickupDate,
            timeWindow: pickupTime,
            meetupLocation,
            notes: pickupNotes,
          }
        : undefined;

    if (paymentType === 'mpesa' || paymentType === 'pay_on_delivery' || paymentType === 'card') {
      const mpesaNumber = mobilePayPhone.trim() || deliveryPhone.trim() || currentUser.phone || '';
      let formattedPhone = '';
      if (paymentType === 'mpesa' || paymentType === 'pay_on_delivery') {
        const phoneCheck = normalizeKenyanPhone254(mpesaNumber);
        if (!phoneCheck.ok) {
          setError(
            paymentType === 'pay_on_delivery'
              ? `Enter a valid Safaricom M-Pesa number to pay the upfront Delivery Fee (${formatCurrency(effectiveShipping)}).`
              : phoneCheck.error
          );
          return;
        }
        formattedPhone = phoneCheck.phone;
      }

      const chargeAmount = paymentType === 'pay_on_delivery' ? effectiveShipping : total;
      const liveGateway = isLivePaymentGatewayConfigured();

      if (liveGateway) {
        setBusy(true);
        setError(null);
        const pendingRes = await onPlaceOrder({
          items: cart,
          fulfillmentMethod,
          pickupStationId: fulfillmentMethod === 'pickup_station' ? pickupStationId : undefined,
          paymentType,
          paymentStatus: 'PENDING_PIN',
          checkoutRequestId: 'LIVE_GATEWAY_PENDING',
          notificationChannel,
          shippingAddress: addressPayload,
          paymentMethod: paymentMethodLabel,
          orderRequestId: orderRequestId || undefined,
          pickupSchedule: pickupPayload,
        });
        if (!pendingRes.ok || !pendingRes.order) {
          setBusy(false);
          setError(pendingRes.error || 'Could not start checkout order.');
          return;
        }
        const pendingOrder = pendingRes.order;
        await syncOrderToFirestore(pendingOrder, pendingOrder.sellerFirebaseUid).catch(() => {});

        setGatewayPrompt({
          mode: 'live_gateway',
          paymentType,
          phone: formattedPhone,
          amount: chargeAmount,
          secondsLeft: 5,
          paymentStatus: 'PENDING_PIN',
          message:
            paymentType === 'card'
              ? 'Connecting to Card checkout gateway...'
              : `Sending M-Pesa STK prompt to +${formattedPhone}...`,
          order: pendingOrder,
        });

        const payInit = await initiatePayment({
          orderId: pendingOrder.id,
          amount: chargeAmount,
          phone: formattedPhone || undefined,
          paymentType,
          email: currentUser.email,
          onStatusChange: (upd) => {
            setGatewayPrompt((prev) =>
              prev
                ? {
                    ...prev,
                    paymentStatus: upd.paymentStatus,
                    mpesaReceipt: upd.mpesaReceipt || prev.mpesaReceipt,
                    checkoutRequestId: upd.checkoutRequestId || prev.checkoutRequestId,
                    message: upd.message || prev.message,
                  }
                : prev
            );
            if (upd.paymentStatus === 'PAID_ESCROW') {
              gatewayUnsubRef.current?.();
              gatewayUnsubRef.current = null;
              const settledOrder: Order = {
                ...pendingOrder,
                paymentStatus: paymentType === 'pay_on_delivery' ? 'PENDING_PIN' : 'PAID_ESCROW',
                mpesaReceipt: upd.mpesaReceipt,
                checkoutRequestId: upd.checkoutRequestId,
              };
              setGatewayPrompt(null);
              setConfirmedOrder(settledOrder);
            } else if (upd.paymentStatus === 'FAILED') {
              setError('Payment failed or was cancelled. Try again or pick another method.');
            }
          },
        });
        setBusy(false);
        if (!payInit.ok) {
          setGatewayPrompt(null);
          setError(payInit.error || 'Could not initiate payment.');
          return;
        }
        if (payInit.unsubscribe) {
          gatewayUnsubRef.current = payInit.unsubscribe;
        }
        setGatewayPrompt((prev) =>
          prev
            ? {
                ...prev,
                checkoutRequestId: payInit.checkoutRequestId || prev.checkoutRequestId,
                message: payInit.message,
              }
            : prev
        );
        return;
      }

      // Simulated Live STK Mode (5-second realistic PIN/Card confirmation + Firestore sync)
      gatewayAbortedRef.current = false;
      setBusy(true);
      setError(null);
      const previewRef = `SIM-${Date.now().toString(36).toUpperCase()}`;
      setGatewayPrompt({
        mode: 'simulated_live_stk',
        paymentType,
        phone: formattedPhone,
        amount: chargeAmount,
        secondsLeft: 5,
        paymentStatus: 'PENDING_PIN',
        message:
          paymentType === 'card'
            ? 'Authorizing card with secure 3D-Secure check...'
            : `M-Pesa STK Push sent to +${formattedPhone} (Till ${INTEGRATION_CONFIG.mpesaShortcode}). Confirm PIN on your phone...`,
      });

      const simResult = await initiatePayment({
        orderId: previewRef,
        amount: chargeAmount,
        phone: formattedPhone || undefined,
        paymentType,
        email: currentUser.email,
        onCountdownTick: (sec) => {
          if (gatewayAbortedRef.current) return;
          setGatewayPrompt((prev) =>
            prev ? { ...prev, secondsLeft: sec } : prev
          );
        },
        onStatusChange: (upd) => {
          if (gatewayAbortedRef.current) return;
          setGatewayPrompt((prev) =>
            prev
              ? {
                  ...prev,
                  paymentStatus: upd.paymentStatus,
                  mpesaReceipt: upd.mpesaReceipt || prev.mpesaReceipt,
                  checkoutRequestId: upd.checkoutRequestId || prev.checkoutRequestId,
                  message: upd.message || prev.message,
                }
              : prev
          );
        },
      });

      if (gatewayAbortedRef.current) {
        setBusy(false);
        setGatewayPrompt(null);
        return;
      }

      if (!simResult.ok) {
        setBusy(false);
        setGatewayPrompt(null);
        setError(simResult.error || 'Payment confirmation failed.');
        return;
      }

      const finalPayStatus: OrderPaymentStatus =
        paymentType === 'pay_on_delivery' ? 'PENDING_PIN' : 'PAID_ESCROW';
      const orderRes = await onPlaceOrder({
        items: cart,
        fulfillmentMethod,
        pickupStationId: fulfillmentMethod === 'pickup_station' ? pickupStationId : undefined,
        paymentType,
        paymentStatus: finalPayStatus,
        mpesaReceipt: simResult.mpesaReceipt,
        checkoutRequestId: simResult.checkoutRequestId,
        notificationChannel,
        shippingAddress: addressPayload,
        paymentMethod: `${paymentMethodLabel}${simResult.mpesaReceipt ? ` · ${simResult.mpesaReceipt}` : ''}`,
        orderRequestId: orderRequestId || undefined,
        pickupSchedule: pickupPayload,
      });
      setBusy(false);
      setGatewayPrompt(null);

      if (orderRes.ok && orderRes.order) {
        await verifyPaymentWebhook(orderRes.order.id, {
          paymentStatus: finalPayStatus,
          mpesaReceipt: simResult.mpesaReceipt,
        }).catch(() => {});
        setConfirmedOrder(orderRes.order);
      } else {
        setError(orderRes.error || 'Checkout could not finish. Please check your details.');
      }
      return;
    }

    setBusy(true);
    setError(null);
    const res = await onPlaceOrder({
      items: cart,
      fulfillmentMethod,
      pickupStationId: fulfillmentMethod === 'pickup_station' ? pickupStationId : undefined,
      paymentType,
      paymentStatus: 'PAID_ESCROW',
      notificationChannel,
      shippingAddress: addressPayload,
      paymentMethod: paymentMethodLabel,
      orderRequestId: orderRequestId || undefined,
      pickupSchedule: pickupPayload,
    });
    setBusy(false);
    if (res.ok && res.order) {
      setConfirmedOrder(res.order);
    } else {
      setError(res.error || 'Checkout could not finish. Please check your details.');
    }
  };

  const confirmedPrimaryItem = confirmedOrder?.items[0];
  const confirmedTel = confirmedPrimaryItem ? buildTelHref(confirmedPrimaryItem.sellerPhone || '') : null;
  const confirmedWa = confirmedPrimaryItem
    ? buildWhatsappHref(
        confirmedPrimaryItem.sellerWhatsapp || confirmedPrimaryItem.sellerPhone || '',
        `Hi ${confirmedPrimaryItem.sellerName}, regarding Order #${confirmedOrder?.id} (${confirmedPrimaryItem.title}) on ecom.`
      )
    : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={confirmedOrder ? 'Order Confirmed' : 'Secure Checkout'}
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-3 sm:p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[92dvh] overflow-y-auto shadow-2xl">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#0064D2]" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              {confirmedOrder ? 'Order Confirmed' : 'Secure Checkout'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmedOrder(null);
              onClearMpesaPayment();
              onClose();
            }}
            className="text-xs font-medium text-slate-500 hover:text-slate-900 px-2 py-1"
          >
            Close
          </button>
        </div>

        {confirmedOrder ? (
          <div className="p-5 sm:p-7 space-y-5">
            <div className="text-center space-y-3">
              {/* Highlighted Order Code Hero Box */}
              <div className="mx-auto max-w-md rounded-xl border-2 border-[#3665f3] bg-[#3665f3]/5 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-left">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#3665f3]">
                    Official Order Code
                  </div>
                  <div className="font-mono text-lg sm:text-xl font-extrabold tracking-wide text-[#191919] select-all">
                    {confirmedOrder.id}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextToClipboard(confirmedOrder.id);
                    if (ok) {
                      setCopiedOrderCode(true);
                      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
                      copyTimerRef.current = window.setTimeout(() => setCopiedOrderCode(false), 2000);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#3665f3] hover:bg-[#2851d8] text-white text-xs font-bold transition-colors"
                >
                  {copiedOrderCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedOrderCode ? 'Copied' : 'Copy Code'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                {confirmedOrder.pickupCode && (
                  <span className="inline-block font-mono text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                    Pickup Code: {confirmedOrder.pickupCode}
                  </span>
                )}
                {confirmedOrder.mpesaReceipt && (
                  <span className="inline-block font-mono text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-300 px-3 py-1 rounded-full">
                    Receipt: {confirmedOrder.mpesaReceipt}
                  </span>
                )}
              </div>
              <h3 className="font-display text-xl font-bold text-slate-900">
                Order Placed · {formatCurrency(confirmedOrder.total)}
              </h3>
              <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                {confirmedOrder.paymentType === 'pay_on_delivery'
                  ? `Delivery fee (${formatCurrency(confirmedOrder.upfrontDeliveryFeePaid ?? confirmedOrder.shippingTotal)}) paid. Pay ${formatCurrency(confirmedOrder.remainingDueOnDelivery ?? confirmedOrder.subtotal)} at the station before opening.`
                  : 'Your money is held safely until pickup is verified.'}{' '}
                Messages sent via{' '}
                <strong>
                  {confirmedOrder.notificationChannel === 'email'
                    ? 'Email'
                    : confirmedOrder.notificationChannel === 'phone'
                    ? 'Phone SMS'
                    : 'Email & Phone SMS'}
                </strong>
                .
              </p>
            </div>

            {/* Digital Ownership Pass */}
            <div className="border-2 border-[#0064D2]/30 bg-gradient-to-br from-blue-50/70 via-white to-slate-50 rounded-xl p-4 space-y-3 text-left">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-blue-100">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#0064D2]">
                    Ownership Pass
                  </div>
                  <div className="text-xs text-slate-600">
                    Buyer proof of purchase &amp; handover claim card
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextToClipboard(confirmedOrder.id);
                    if (ok) {
                      setCopiedOrderCode(true);
                      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
                      copyTimerRef.current = window.setTimeout(() => setCopiedOrderCode(false), 2000);
                    }
                  }}
                  title="Copy Order Code"
                  className="inline-flex items-center gap-1.5 font-mono text-xs sm:text-sm font-extrabold text-[#0064D2] bg-blue-50 hover:bg-blue-100 border-2 border-[#0064D2]/40 px-3 py-1 rounded-md transition-colors"
                >
                  <span className="select-all">{confirmedOrder.id}</span>
                  {copiedOrderCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>

              <div className="flex items-center gap-3">
                {confirmedPrimaryItem && (
                  <div className="w-16 h-16 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                    <ListingVisual
                      src={confirmedPrimaryItem.image}
                      alt={confirmedPrimaryItem.title}
                    />
                  </div>
                )}
                <div className="flex-1 min-w-0 space-y-0.5 text-xs">
                  <div className="font-bold text-slate-900 truncate">
                    {confirmedPrimaryItem?.title || 'Ordered Item'}
                  </div>
                  <div className="text-slate-700">
                    <strong>Buyer:</strong> {confirmedOrder.buyerName} ·{' '}
                    <span className="font-mono">
                      {confirmedOrder.buyerPhone || confirmedOrder.shippingAddress.phone || 'Phone on file'}
                    </span>
                  </div>
                  <div className="text-slate-500">
                    <strong>Tracking #:</strong> {confirmedOrder.trackingNumber}
                  </div>
                </div>
              </div>

              {confirmedOrder.deliverySecurityCode && !confirmedOrder.deliveryPinLocked ? (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-center space-y-0.5">
                  <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-[#0064D2] uppercase tracking-wider">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Secret 4-Digit Handover PIN (Buyer Only)</span>
                  </div>
                  <div className="font-mono text-2xl font-extrabold tracking-[0.35em] text-slate-900">
                    {confirmedOrder.deliverySecurityCode}
                  </div>
                </div>
              ) : (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-950 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold">
                    <Lock className="w-3.5 h-3.5 text-amber-700" />
                    <span>4-Digit Handover PIN Locked</span>
                  </div>
                  <div className="leading-relaxed">
                    {confirmedOrder.paymentLocation ||
                      getPayOnDeliveryDetails(
                        confirmedOrder.fulfillmentMethod,
                        confirmedOrder.pickupStationId
                          ? getPickupStationById(confirmedOrder.pickupStationId)
                          : null,
                        confirmedOrder.shippingAddress,
                        confirmedOrder.remainingDueOnDelivery ?? confirmedOrder.subtotal
                      ).whereToPay}{' '}
                    to unlock your 4-digit PIN.
                  </div>
                </div>
              )}

              <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-xs font-semibold text-emerald-900">
                Show this pass + your National ID at the Jumia station to claim your item.
              </div>
            </div>

            {confirmedOrder.pickupStationName && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-left text-xs space-y-1">
                <div className="font-bold text-slate-900">
                  Pick-up Station: {confirmedOrder.pickupStationName}
                </div>
                {confirmedOrder.pickupStationAddress && (
                  <div className="text-slate-600">{confirmedOrder.pickupStationAddress}</div>
                )}
                {confirmedOrder.deliveryEta && (
                  <div className="text-[#0064D2] font-semibold">{confirmedOrder.deliveryEta}</div>
                )}
              </div>
            )}

            {confirmedPrimaryItem && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-left space-y-3">
                <div className="text-xs font-semibold text-slate-700">
                  Seller Contact ({confirmedPrimaryItem.sellerName})
                </div>
                <div className="flex flex-wrap gap-2">
                  {onOpenChatForListing && (
                    <button
                      type="button"
                      onClick={() => {
                        const lid = confirmedPrimaryItem.listingId;
                        const sid = confirmedPrimaryItem.sellerId;
                        setConfirmedOrder(null);
                        onClearMpesaPayment();
                        onClose();
                        onOpenChatForListing(lid, sid);
                      }}
                      className="flex-1 min-h-[38px] px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
                    >
                      Message Seller
                    </button>
                  )}
                  {confirmedTel && (
                    <a
                      href={confirmedTel}
                      className="min-h-[38px] inline-flex items-center px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg"
                    >
                      Call {confirmedPrimaryItem.sellerPhone}
                    </a>
                  )}
                  {confirmedWa && (
                    <a
                      href={confirmedWa}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] inline-flex items-center px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                    >
                      WhatsApp
                    </a>
                  )}
                </div>
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setConfirmedOrder(null);
                  onClearMpesaPayment();
                  onClose();
                  onViewOrders();
                }}
                className="w-full sm:w-auto px-6 py-2.5 bg-[#0064D2] hover:bg-[#0051ab] text-white text-sm font-bold rounded-lg"
              >
                Open My Orders &amp; Ownership Pass
              </button>
              {onOpenCare && (
                <button
                  type="button"
                  onClick={() => {
                    const ordId = confirmedOrder.id;
                    setConfirmedOrder(null);
                    onClearMpesaPayment();
                    onClose();
                    onOpenCare(ordId);
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg"
                >
                  <Headset className="w-3.5 h-3.5 text-[#0064D2]" />
                  <span>Need Help? Customer Care</span>
                </button>
              )}
            </div>
          </div>
        ) : gatewayPrompt ? (
          <div className="p-5 sm:p-7 space-y-5">
            <div className="p-5 rounded-xl border-2 border-emerald-300 bg-emerald-50/70 space-y-3 text-center">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-emerald-200 text-xs font-bold text-emerald-800">
                <span>
                  {gatewayPrompt.mode === 'live_gateway'
                    ? 'Live Payment Gateway · Waiting for Webhook'
                    : 'Simulated Live STK Mode · M-Pesa / Card'}
                </span>
              </div>
              <div className="font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
                {formatCurrency(gatewayPrompt.amount)}
              </div>
              {gatewayPrompt.phone && (
                <div className="font-mono text-xs font-semibold text-emerald-900">
                  Phone: +{gatewayPrompt.phone} · Paybill / Till {INTEGRATION_CONFIG.mpesaShortcode}
                </div>
              )}
              <p className="text-xs sm:text-sm text-emerald-950 max-w-md mx-auto leading-relaxed">
                {gatewayPrompt.message}
              </p>

              {gatewayPrompt.mode === 'simulated_live_stk' && (
                <div className="pt-2 space-y-2">
                  <div className="font-mono text-3xl font-extrabold text-[#0064D2] tabular-nums">
                    {gatewayPrompt.secondsLeft > 0 ? `${gatewayPrompt.secondsLeft}s` : 'Verified'}
                  </div>
                  <div className="w-full max-w-xs mx-auto h-2 rounded-full bg-emerald-200 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all duration-700"
                      style={{
                        width: `${Math.min(100, Math.max(10, ((5 - gatewayPrompt.secondsLeft) / 5) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {gatewayPrompt.mpesaReceipt && (
                <div className="font-mono text-xs font-bold text-emerald-800">
                  Receipt: {gatewayPrompt.mpesaReceipt}
                </div>
              )}
            </div>

            {error && <p className="text-xs text-red-600 text-center">{error}</p>}

            <div className="flex flex-wrap items-center justify-center gap-3">
              {gatewayPrompt.mode === 'live_gateway' && gatewayPrompt.order && (
                <button
                  type="button"
                  onClick={async () => {
                    const check = await verifyPaymentWebhook(gatewayPrompt.order!.id);
                    if (check.verified) {
                      gatewayUnsubRef.current?.();
                      gatewayUnsubRef.current = null;
                      setConfirmedOrder({
                        ...gatewayPrompt.order!,
                        paymentStatus:
                          gatewayPrompt.paymentType === 'pay_on_delivery'
                            ? 'PENDING_PIN'
                            : 'PAID_ESCROW',
                        mpesaReceipt: check.mpesaReceipt,
                      });
                      setGatewayPrompt(null);
                    } else {
                      setError(check.resultDesc);
                    }
                  }}
                  className="px-4 py-2 bg-[#0064D2] hover:bg-[#0051ab] text-white text-xs font-semibold rounded-lg"
                >
                  Check Payment Status Now
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  gatewayAbortedRef.current = true;
                  gatewayUnsubRef.current?.();
                  gatewayUnsubRef.current = null;
                  setGatewayPrompt(null);
                  setBusy(false);
                  setError(null);
                }}
                className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg"
              >
                Cancel &amp; Use Another Method
              </button>
            </div>
          </div>
        ) : activeMpesaPayment && activeMpesaPayment.purpose === 'order' ? (
          <div className="p-5 sm:p-6 space-y-5">
            <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                  {activeMpesaPayment.status === 'awaiting_pin'
                    ? 'Connected to M-Pesa · Enter PIN'
                    : activeMpesaPayment.status === 'completed'
                    ? 'M-Pesa Confirmed'
                    : 'M-Pesa Request Ended'}
                </span>
                <span className="font-mono text-xs text-emerald-900">
                  +{activeMpesaPayment.phone}
                </span>
              </div>
              <div className="font-display text-lg font-bold text-slate-900 tabular-nums">
                {formatCurrency(activeMpesaPayment.amount)}
              </div>
              <p className="text-xs text-emerald-900 leading-relaxed">
                {activeMpesaPayment.resultDesc ||
                  `Check your phone (+${activeMpesaPayment.phone}) and enter your M-Pesa PIN to keep funds held safely until pickup.`}
              </p>
              <div className="text-[11px] font-mono text-emerald-800/80">
                Checkout ID: {activeMpesaPayment.checkoutRequestId}
              </div>
            </div>

            {activeMpesaPayment.status === 'awaiting_pin' &&
              activeMpesaPayment.mode === 'sandbox_pin_prompt' && (
                <div className="p-4 border border-slate-200 bg-slate-50 rounded-xl space-y-3">
                  <div className="text-xs font-bold text-slate-900">
                    M-Pesa PIN Prompt (Preview Mode)
                  </div>
                  <p className="text-xs text-slate-600">
                    Enter your 4-digit M-Pesa PIN below to confirm payment and create your order:
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      placeholder="4-digit PIN"
                      value={mpesaPin}
                      onChange={(e) => {
                        setMpesaPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                        setError(null);
                      }}
                      className="w-40 px-3 py-2 border border-slate-300 rounded-lg font-mono text-sm tracking-widest text-center bg-white"
                    />
                    <button
                      type="button"
                      disabled={mpesaBusy}
                      onClick={async () => {
                        setMpesaBusy(true);
                        setError(null);
                        const res = await onConfirmMpesaSandboxPin(
                          activeMpesaPayment.id,
                          'confirm',
                          mpesaPin
                        );
                        setMpesaBusy(false);
                        if (!res.ok) setError(res.error || 'Could not confirm M-Pesa PIN.');
                        else if (res.order) setConfirmedOrder(res.order);
                      }}
                      className="min-h-[40px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
                    >
                      {mpesaBusy ? 'Confirming...' : 'Confirm with PIN'}
                    </button>
                    <button
                      type="button"
                      disabled={mpesaBusy}
                      onClick={async () => {
                        setMpesaBusy(true);
                        await onConfirmMpesaSandboxPin(activeMpesaPayment.id, 'cancel');
                        setMpesaBusy(false);
                      }}
                      className="min-h-[40px] px-3 py-2 border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

            {activeMpesaPayment.status === 'awaiting_pin' &&
              activeMpesaPayment.mode === 'daraja_live' && (
                <div className="p-4 border border-blue-200 bg-blue-50/70 rounded-xl space-y-3">
                  <p className="text-xs text-blue-950 leading-relaxed">
                    An M-Pesa prompt was sent to <strong>+{activeMpesaPayment.phone}</strong>. Enter your M-Pesa PIN on your phone.
                  </p>
                  <button
                    type="button"
                    disabled={mpesaBusy}
                    onClick={async () => {
                      setMpesaBusy(true);
                      setError(null);
                      const res = await onCheckMpesaStatus(activeMpesaPayment.id);
                      setMpesaBusy(false);
                      if (!res.ok) setError(res.error || 'Could not check M-Pesa status.');
                      else if (res.order) setConfirmedOrder(res.order);
                    }}
                    className="min-h-[38px] px-4 py-2 bg-[#0064D2] hover:bg-[#0051ab] text-white text-xs font-semibold rounded-lg"
                  >
                    {mpesaBusy ? 'Checking M-Pesa...' : 'Check M-Pesa Status'}
                  </button>
                </div>
              )}

            {error && <p className="text-xs text-red-600">{error}</p>}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <span className="text-xs text-slate-500">Live M-Pesa updates active</span>
              <button
                type="button"
                onClick={() => {
                  onClearMpesaPayment();
                  setError(null);
                }}
                className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg"
              >
                Use Another Payment Method
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleConfirm} className="p-5 sm:p-6 space-y-6">
            {focusPayment && (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900">
                <strong className="font-semibold">Item confirmed available!</strong> Choose your Jumia-style delivery method, alert channel, and payment option below.
              </div>
            )}

            {!currentUser && (
              <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-lg flex items-center justify-between">
                <span className="text-xs text-blue-900">Sign in to complete checkout.</span>
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="px-3 py-1.5 bg-[#0064D2] text-white text-xs font-semibold rounded-md"
                >
                  Sign in
                </button>
              </div>
            )}

            {primaryListing && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="text-slate-500">Seller: </span>
                  <span className="font-semibold text-slate-900">{primaryListing.sellerName}</span>
                  <span className="text-slate-500"> · Item area: </span>
                  <span className="font-medium text-slate-800">
                    {primaryListing.pickupCity || primaryListing.location}
                  </span>
                </div>
                {primaryListing.sellerPhone && (
                  <span className="font-mono text-slate-700">{primaryListing.sellerPhone}</span>
                )}
              </div>
            )}

            {/* Step 1: Customer Details & Notification Channel (Phone SMS or Email) */}
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                1. Customer Details &amp; Delivery Notifications
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <input
                  type="tel"
                  placeholder="Phone number (e.g. 0712345678)"
                  value={deliveryPhone}
                  onChange={(e) => {
                    setDeliveryPhone(e.target.value);
                    if (!mobilePayPhone) setMobilePayPhone(e.target.value);
                  }}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-700">
                  Send order, dispatch &amp; Delivery PIN notifications via:
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'both', label: 'Email & Phone SMS' },
                      { id: 'email', label: 'Email Only' },
                      { id: 'phone', label: 'Phone SMS Only' },
                    ] as const
                  ).map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setNotificationChannel(ch.id)}
                      className={`px-2.5 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                        notificationChannel === ch.id
                          ? 'border-[#0064D2] bg-blue-50 text-[#0064D2]'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Step 2: Delivery Method (Jumia Pick-up Station / Door Delivery / Meetup) */}
            <div className="space-y-3 pt-4 border-t border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">2. Delivery Method</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => setFulfillmentMethod('pickup_station')}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    fulfillmentMethod === 'pickup_station'
                      ? 'border-[#0064D2] bg-blue-50 text-slate-900'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <MapPin className="w-3.5 h-3.5 text-[#0064D2]" />
                    <span>Pick-up Station</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {formatCurrency(zonePricing.fee)} · {zonePricing.zone === 'same_county' ? 'Same County' : 'Inter-County'}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setFulfillmentMethod('door_delivery')}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    fulfillmentMethod === 'door_delivery' || fulfillmentMethod === 'courier' || fulfillmentMethod === 'delivery'
                      ? 'border-[#0064D2] bg-blue-50 text-slate-900'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Truck className="w-3.5 h-3.5 text-[#0064D2]" />
                    <span>Door Delivery</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">To your doorstep</div>
                </button>

                {allowsMeetup && (
                  <button
                    type="button"
                    onClick={() => setFulfillmentMethod('pickup')}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      fulfillmentMethod === 'pickup'
                        ? 'border-[#0064D2] bg-blue-50 text-slate-900'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Users className="w-3.5 h-3.5 text-[#0064D2]" />
                      <span>Seller Meetup</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Free · meet locally</div>
                  </button>
                )}
              </div>

              {fulfillmentMethod === 'pickup_station' && (() => {
                const counties = getPickupCounties();
                const term = stationSearch.trim().toLowerCase();
                const filteredStations = PICKUP_STATIONS.filter((st) => {
                  const stCounty = st.county || st.city;
                  if (stationCountyFilter !== 'All' && stCounty !== stationCountyFilter) return false;
                  if (!term) return true;
                  return `${st.name} ${st.city} ${stCounty} ${st.address} ${st.landmark || ''}`
                    .toLowerCase()
                    .includes(term);
                });

                return (
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-800">
                        Select Jumia-style Pick-up Station ({PICKUP_STATIONS.length} across all 47 counties)
                      </label>
                      <div className="flex items-center gap-2">
                        {(stationCountyFilter !== 'All' || stationSearch.trim()) && (
                          <button
                            type="button"
                            onClick={() => {
                              setStationCountyFilter('All');
                              setStationSearch('');
                            }}
                            className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 underline"
                          >
                            Reset filter
                          </button>
                        )}
                        <span className="text-[11px] font-semibold text-[#0064D2]">
                          {filteredStations.length} shown
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={stationCountyFilter}
                        onChange={(e) => {
                          const next = e.target.value;
                          setStationCountyFilter(next);
                          if (next !== 'All') {
                            const firstMatch = PICKUP_STATIONS.find(
                              (s) => (s.county || s.city) === next
                            );
                            if (firstMatch) setPickupStationId(firstMatch.id);
                          }
                        }}
                        aria-label="Filter stations by county"
                        className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:border-[#0064D2]"
                      >
                        <option value="All">All 47 Counties ({PICKUP_STATIONS.length} stations)</option>
                        {counties.map((county) => (
                          <option key={county} value={county}>
                            {county}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center bg-white border border-slate-300 focus-within:border-[#0064D2] rounded-lg px-2.5">
                        <Search className="w-3.5 h-3.5 text-slate-400 mr-1.5 shrink-0" />
                        <input
                          type="text"
                          value={stationSearch}
                          onChange={(e) => setStationSearch(e.target.value)}
                          placeholder="Search county, town, landmark..."
                          className="w-full py-2 text-xs focus:outline-none bg-transparent"
                        />
                      </div>
                    </div>

                    <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                      {filteredStations.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-500 bg-white border border-slate-200 rounded-lg">
                          No pick-up stations match "{stationSearch}".
                        </div>
                      ) : (
                        filteredStations.map((st) => {
                          const active = st.id === pickupStationId;
                          const stCodes = getStationCodes(st);
                          const stZone = calculateZoneDeliveryFee({
                            sellerLocation: primaryListing?.pickupCity || primaryListing?.location,
                            pickupStationId: st.id,
                          });
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => setPickupStationId(st.id)}
                              className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                                active
                                  ? 'border-[#0064D2] bg-blue-50/70'
                                  : 'border-slate-200 bg-white hover:border-slate-300'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="text-xs font-bold text-slate-900">
                                  {st.name}
                                  <span className="ml-1.5 font-normal text-slate-500">
                                    · {st.county}
                                  </span>
                                  <span className="ml-1.5 font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                    {stCodes.stationCode} · {stCodes.countyCode}
                                  </span>
                                </div>
                                <span className="font-mono text-xs font-bold text-[#0064D2] shrink-0">
                                  {formatCurrency(stZone.fee)}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-600 mt-0.5">{st.address}</div>
                              {st.landmark && (
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  Landmark: {st.landmark}
                                </div>
                              )}
                              <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap gap-x-2">
                                <span>{st.hours}</span>
                                <span className="font-semibold text-emerald-700">{st.eta}</span>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>

                    <div className="p-3 bg-white border border-blue-200 rounded-lg text-xs text-slate-700 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          Selected: {selectedStation.name} ({zonePricing.label})
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-[#0064D2]">
                          {selectedStationCodes.stationCode} · {selectedStationCodes.countyCode}
                        </span>
                      </div>
                      <div>{selectedStation.address}</div>
                      {selectedStation.landmark && (
                        <div className="text-[11px] text-slate-500">
                          Landmark: {selectedStation.landmark}
                        </div>
                      )}
                      <div className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2 py-1 mt-1">
                        Easy 3-step pickup: 1) Show Order # or Pickup Code (PK-...) · 2) Inspect item{' '}
                        {selectedStation.paymentDesk ? `at ${selectedStation.paymentDesk}` : 'at counter'} · 3) Confirm with your 4-digit PIN.
                      </div>
                    </div>
                  </div>
                );
              })()}

              {(fulfillmentMethod === 'door_delivery' ||
                fulfillmentMethod === 'courier' ||
                fulfillmentMethod === 'delivery') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Street / Estate / Building"
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    required
                    placeholder="City / Town"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      placeholder="County / Area"
                      value={stateCode}
                      onChange={(e) => setStateCode(e.target.value)}
                      className="min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Postal code"
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      className="min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Landmark or delivery note (optional)"
                    value={deliveryNotes}
                    onChange={(e) => setDeliveryNotes(e.target.value)}
                    className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              )}

              {fulfillmentMethod === 'pickup' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="date"
                    value={pickupDate}
                    onChange={(e) => setPickupDate(e.target.value)}
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Time (e.g. 2:00 PM - 4:00 PM)"
                    value={pickupTime}
                    onChange={(e) => setPickupTime(e.target.value)}
                    className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder={`Meetup spot (e.g. ${
                      primaryListing?.pickupCity || primaryListing?.location || 'CBD / Mall'
                    })`}
                    value={meetupLocation}
                    onChange={(e) => setMeetupLocation(e.target.value)}
                    className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Note for seller (optional)"
                    value={pickupNotes}
                    onChange={(e) => setPickupNotes(e.target.value)}
                    className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              )}
            </div>

            {/* Step 3: Payment Options */}
            <div
              ref={paymentSectionRef}
              className={`space-y-3 pt-4 border-t border-slate-200 ${
                focusPayment ? 'p-3.5 -mx-1 rounded-xl border-2 border-blue-200 bg-blue-50/40' : ''
              }`}
            >
              <h3 className="text-sm font-bold text-slate-900">3. Payment Method</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  {
                    id: 'mpesa' as const,
                    label: 'M-Pesa (Instant PIN)',
                    sub: 'Pay all now · held safely until pickup',
                  },
                  {
                    id: 'pay_on_delivery' as const,
                    label: 'Pay on Delivery',
                    sub: `Pay ${formatCurrency(effectiveShipping)} delivery fee now via M-Pesa`,
                  },
                  {
                    id: 'card' as const,
                    label: 'Debit / Credit Card',
                    sub: 'Paid now · held safely until pickup',
                  },
                ].map((pm) => (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => {
                      setPaymentType(pm.id);
                      if (pm.id === 'pay_on_delivery' && fulfillmentMethod === 'pickup') {
                        setFulfillmentMethod('pickup_station');
                      }
                      setError(null);
                    }}
                    className={`p-3 border rounded-xl text-left transition-colors ${
                      paymentType === pm.id
                        ? 'border-[#0064D2] bg-blue-50 text-slate-900'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-bold">{pm.label}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{pm.sub}</div>
                  </button>
                ))}
              </div>

              {(paymentType === 'mpesa' || paymentType === 'pay_on_delivery') && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    {paymentType === 'pay_on_delivery'
                      ? `M-Pesa Phone Number (Pay ${formatCurrency(effectiveShipping)} Delivery Fee upfront)`
                      : 'M-Pesa Phone Number (Get PIN prompt on your phone)'}
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="e.g. 0712345678 or +254712345678"
                    value={mobilePayPhone}
                    onChange={(e) => setMobilePayPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm bg-white"
                  />
                </div>
              )}

              {paymentType === 'pay_on_delivery' && (() => {
                const pod = getPayOnDeliveryDetails(
                  fulfillmentMethod,
                  fulfillmentMethod === 'pickup_station' ? selectedStation : null,
                  { street, city, state: stateCode },
                  subtotal
                );
                return (
                  <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl space-y-1.5 text-xs">
                    <div className="font-bold text-amber-950">Pay on Delivery Rules ({pod.title})</div>
                    <div className="text-amber-900 font-semibold">{pod.whereToPay}</div>
                    <div className="text-amber-900">
                      <strong className="font-semibold">Upfront Delivery Fee:</strong>{' '}
                      {formatCurrency(effectiveShipping)} paid now via M-Pesa so sellers don&apos;t lose money on uncollected parcels.
                    </div>
                    <div className="text-[11px] text-amber-800 leading-relaxed pt-0.5">
                      {pod.securityWarning}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Order Summary */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-sm tabular-nums">
              <div className="flex justify-between text-slate-600">
                <span>Items ({resolved.reduce((s, r) => s + r.quantity, 0)})</span>
                <span className="font-mono">{formatCurrency(subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>
                  {fulfillmentMethod === 'pickup_station'
                    ? `Pick-up Station Fee (${selectedStation.city} · ${zonePricing.zone === 'same_county' ? 'Same County' : 'Inter-County'})`
                    : fulfillmentMethod === 'pickup'
                    ? 'Seller Meetup'
                    : 'Door Delivery Fee'}
                </span>
                <span className="font-mono">
                  {effectiveShipping === 0 ? 'Free' : formatCurrency(effectiveShipping)}
                </span>
              </div>
              <div className="flex justify-between font-bold text-slate-900 text-base pt-2 border-t border-slate-200">
                <span>Total Order Value</span>
                <span className="font-mono">{formatCurrency(total)}</span>
              </div>
              {paymentType === 'pay_on_delivery' && (
                <div className="pt-1 border-t border-slate-200 space-y-1 text-xs">
                  <div className="flex justify-between font-semibold text-[#0064D2]">
                    <span>Pay Now via M-Pesa (Delivery Fee)</span>
                    <span className="font-mono">{formatCurrency(effectiveShipping)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-amber-900">
                    <span>Pay at Station Before Opening</span>
                    <span className="font-mono">{formatCurrency(subtotal)}</span>
                  </div>
                </div>
              )}
              <div className="text-[11px] text-slate-500 pt-1 space-y-0.5">
                <div>
                  Includes your Ownership Pass + 4-digit PIN · Seller receives{' '}
                  {formatCurrency(feeBreakdown.sellerNet)} after {feeBreakdown.ratePercent} protection fee (
                  {formatCurrency(feeBreakdown.tollFee)}).
                </div>
                <div className="text-slate-400">
                  Protection fee tiers: 5.2% under KSh 5,000 · 8% KSh 5,000–25,000 · 10% above KSh 25,000.
                </div>
              </div>
            </div>

            {error && <p className="text-xs text-red-600">{error}</p>}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span className="flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Ownership Pass + National ID protection</span>
                </span>
                {onOpenCare && (
                  <button
                    type="button"
                    onClick={() => onOpenCare()}
                    className="inline-flex items-center gap-1 text-[#0064D2] hover:underline font-medium"
                  >
                    <Headset className="w-3.5 h-3.5" />
                    <span>Need help? ({CUSTOMER_CARE_EMAIL})</span>
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={busy || resolved.length === 0}
                className="px-6 py-2.5 bg-[#3665f3] hover:bg-[#2851d8] disabled:opacity-50 text-white text-sm font-bold rounded-full whitespace-nowrap transition-colors"
              >
                {busy
                  ? paymentType === 'mpesa' || paymentType === 'pay_on_delivery'
                    ? 'Connecting M-Pesa...'
                    : 'Placing Order...'
                  : paymentType === 'mpesa'
                  ? `Pay ${formatCurrency(total)} via M-Pesa`
                  : paymentType === 'pay_on_delivery'
                  ? `Pay Delivery Fee (${formatCurrency(effectiveShipping)}) via M-Pesa`
                  : `Confirm & Pay ${formatCurrency(total)}`}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
