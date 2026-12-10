import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, OperationType } from '../firebase';
import type {
  LogisticsMilestone,
  OrderPaymentStatus,
  PaymentOptionType,
  PickupStation,
} from '../types';
import {
  PICKUP_STATIONS,
  calculateZoneDeliveryFee,
  findPickupStationById,
  getPickupStationById,
  getStationCodes,
} from '../utils/format';

// ============================================================================
// INTEGRATION CONFIGURATION
// ----------------------------------------------------------------------------
// Deploy `functions/index.js` with `firebase deploy --only functions` and set:
// - VITE_PAYMENT_API_URL: Full HTTPS URL of your Firebase Cloud Function
//   (e.g. https://us-central1-<project>.cloudfunctions.net/initiateMpesaStk)
//   or custom Daraja / Paystack / IntaSend backend proxy endpoint.
//   When left empty, ecom automatically runs in "Simulated Live STK Mode"
//   so checkout testing works offline/in preview without breaking.
// - VITE_MPESA_SHORTCODE: Safaricom Business Shortcode (Paybill or Till).
// - VITE_PAYMENT_PUBLIC_KEY: Paystack or IntaSend public checkout key.
// - VITE_LOGISTICS_API_URL: Jumia 3PL / Courier Partner API base URL.
//   When left empty, ecom runs in "Agent Drop-Off Mode" (default active mode).
// - VITE_LOGISTICS_API_KEY: Partner API bearer key for Jumia 3PL waybills.
// ============================================================================

function readViteEnv(key: string): string {
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, unknown> })?.env;
    if (metaEnv && typeof metaEnv[key] === 'string') {
      return (metaEnv[key] as string).trim();
    }
  } catch {
    // Fallback for non-Vite runtimes
  }
  return '';
}

export const INTEGRATION_CONFIG = {
  paymentApiUrl: readViteEnv('VITE_PAYMENT_API_URL'),
  mpesaShortcode: readViteEnv('VITE_MPESA_SHORTCODE') || '524890',
  paymentPublicKey: readViteEnv('VITE_PAYMENT_PUBLIC_KEY'),
  logisticsApiUrl: readViteEnv('VITE_LOGISTICS_API_URL'),
  logisticsApiKey: readViteEnv('VITE_LOGISTICS_API_KEY'),
} as const;

export function isLivePaymentGatewayConfigured(): boolean {
  return Boolean(INTEGRATION_CONFIG.paymentApiUrl);
}

export function isPartnerLogisticsApiConfigured(): boolean {
  return Boolean(INTEGRATION_CONFIG.logisticsApiUrl);
}

// ============================================================================
// 1. PAYMENT GATEWAY ADAPTER (Safaricom M-Pesa Daraja STK + Card Checkout)
// ============================================================================

export interface MappedPickupStation extends PickupStation {
  stationCode: string;
  countyCode: string;
}

export const JUMIA_STATION_DIRECTORY: MappedPickupStation[] = PICKUP_STATIONS.map((st) => {
  const { stationCode, countyCode } = getStationCodes(st);
  return {
    ...st,
    stationCode,
    countyCode,
  };
});

export function normalizeKenyanPhone254(
  rawPhone: string
): { ok: true; phone: string } | { ok: false; error: string } {
  const digits = (rawPhone || '').replace(/[^\d]/g, '');
  let normalized = '';
  if (digits.startsWith('254') && digits.length === 12) {
    normalized = digits;
  } else if (digits.startsWith('0') && digits.length === 10) {
    normalized = `254${digits.slice(1)}`;
  } else if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) {
    normalized = `254${digits}`;
  }

  if (!/^254[71]\d{8}$/.test(normalized)) {
    return {
      ok: false,
      error: 'Enter a valid Safaricom M-Pesa number (e.g. 0712345678 or 254712345678).',
    };
  }
  return { ok: true, phone: normalized };
}

function generateReceiptCode(prefix: 'SLK' | 'CRD' | 'MPE'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 7; i += 1) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${prefix}${suffix}`;
}

function sanitizeDocId(raw: string): string {
  return (raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

async function writeOrderPaymentToFirestore(
  orderId: string,
  fields: {
    paymentStatus: OrderPaymentStatus;
    mpesaReceipt?: string;
    checkoutRequestId?: string;
  }
): Promise<boolean> {
  const safeOrderId = sanitizeDocId(orderId);
  if (!safeOrderId || !auth.currentUser) return false;
  const orderRef = doc(db, 'orders', safeOrderId);
  try {
    const snap = await getDoc(orderRef);
    if (!snap.exists()) return false;
    const payload: Record<string, unknown> = {
      paymentStatus: fields.paymentStatus,
      updatedAt: serverTimestamp(),
    };
    if (fields.mpesaReceipt) {
      payload.mpesaReceipt = fields.mpesaReceipt.slice(0, 48);
    }
    if (fields.checkoutRequestId) {
      payload.checkoutRequestId = fields.checkoutRequestId.slice(0, 96);
    }
    await updateDoc(orderRef, payload);
    return true;
  } catch (err) {
    console.warn('Firestore payment status sync warning:', {
      operation: OperationType.UPDATE,
      path: `orders/${safeOrderId}`,
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

export interface InitiatePaymentParams {
  orderId: string;
  amount: number;
  phone?: string;
  paymentType: PaymentOptionType | 'card' | 'mpesa' | 'pay_on_delivery';
  email?: string;
  onCountdownTick?: (secondsLeft: number) => void;
  onStatusChange?: (update: {
    paymentStatus: OrderPaymentStatus;
    mpesaReceipt?: string;
    checkoutRequestId?: string;
    message?: string;
  }) => void;
}

export interface InitiatePaymentResult {
  ok: boolean;
  mode: 'live_gateway' | 'simulated_live_stk';
  orderId: string;
  paymentStatus: OrderPaymentStatus;
  checkoutRequestId?: string;
  mpesaReceipt?: string;
  gatewayReference?: string;
  message: string;
  unsubscribe?: Unsubscribe;
  cancelSimulation?: () => void;
  error?: string;
}

export function subscribeOrderPaymentStatus(
  orderId: string,
  onStatus: (data: {
    paymentStatus: OrderPaymentStatus;
    mpesaReceipt?: string;
    checkoutRequestId?: string;
  }) => void
): Unsubscribe {
  const safeOrderId = sanitizeDocId(orderId);
  if (!safeOrderId) return () => undefined;
  const orderRef = doc(db, 'orders', safeOrderId);
  return onSnapshot(
    orderRef,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as {
        paymentStatus?: OrderPaymentStatus;
        mpesaReceipt?: string;
        checkoutRequestId?: string;
      };
      if (data.paymentStatus) {
        onStatus({
          paymentStatus: data.paymentStatus,
          mpesaReceipt: data.mpesaReceipt,
          checkoutRequestId: data.checkoutRequestId,
        });
      }
    },
    (err) => {
      console.warn('Order payment snapshot listener warning:', {
        operation: OperationType.GET,
        path: `orders/${safeOrderId}`,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  );
}

/**
 * Initiates M-Pesa Daraja STK Push or Card checkout (Paystack / IntaSend ready).
 * - When `VITE_PAYMENT_API_URL` is configured: POSTs `{ orderId, amount, phone, paymentType }`
 *   to the Cloud Function / backend webhook and listens to `orders/{orderId}.paymentStatus`.
 * - When `VITE_PAYMENT_API_URL` is unset: Runs a realistic 5-second "Simulated Live STK Mode"
 *   confirmation flow and writes the verified receipt code to Firestore.
 */
export async function initiatePayment(
  params: InitiatePaymentParams
): Promise<InitiatePaymentResult> {
  const safeAmount = Math.ceil(Number(params.amount) || 0);
  if (safeAmount <= 0) {
    return {
      ok: false,
      mode: isLivePaymentGatewayConfigured() ? 'live_gateway' : 'simulated_live_stk',
      orderId: params.orderId,
      paymentStatus: 'FAILED',
      message: 'Payment amount must be greater than KSh 0.',
      error: 'Payment amount must be greater than KSh 0.',
    };
  }

  let formattedPhone = '';
  if (params.paymentType !== 'card') {
    const norm = normalizeKenyanPhone254(params.phone || '');
    if (!norm.ok) {
      return {
        ok: false,
        mode: isLivePaymentGatewayConfigured() ? 'live_gateway' : 'simulated_live_stk',
        orderId: params.orderId,
        paymentStatus: 'FAILED',
        message: norm.error,
        error: norm.error,
      };
    }
    formattedPhone = norm.phone;
  }

  if (isLivePaymentGatewayConfigured()) {
    try {
      const response = await fetch(INTEGRATION_CONFIG.paymentApiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(INTEGRATION_CONFIG.paymentPublicKey
            ? { 'X-Payment-Public-Key': INTEGRATION_CONFIG.paymentPublicKey }
            : {}),
        },
        body: JSON.stringify({
          orderId: params.orderId,
          amount: safeAmount,
          phone: formattedPhone || undefined,
          email: params.email || undefined,
          paymentType: params.paymentType,
          shortcode: INTEGRATION_CONFIG.mpesaShortcode || undefined,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        checkoutRequestId?: string;
        CheckoutRequestID?: string;
        gatewayReference?: string;
        message?: string;
        error?: string;
      };
      if (!response.ok) {
        return {
          ok: false,
          mode: 'live_gateway',
          orderId: params.orderId,
          paymentStatus: 'FAILED',
          message: data.error || 'Payment gateway request failed.',
          error: data.error || 'Payment gateway request failed.',
        };
      }

      const checkoutRequestId =
        data.checkoutRequestId || data.CheckoutRequestID || data.gatewayReference;

      await writeOrderPaymentToFirestore(params.orderId, {
        paymentStatus: 'PENDING_PIN',
        checkoutRequestId,
      });

      const unsubscribe = subscribeOrderPaymentStatus(params.orderId, (statusUpdate) => {
        params.onStatusChange?.(statusUpdate);
      });

      return {
        ok: true,
        mode: 'live_gateway',
        orderId: params.orderId,
        paymentStatus: 'PENDING_PIN',
        checkoutRequestId,
        gatewayReference: data.gatewayReference || checkoutRequestId,
        message:
          data.message ||
          (params.paymentType === 'card'
            ? 'Card checkout started. Waiting for gateway webhook confirmation...'
            : `M-Pesa STK prompt sent to +${formattedPhone}. Enter PIN on your phone.`),
        unsubscribe,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error calling payment gateway.';
      return {
        ok: false,
        mode: 'live_gateway',
        orderId: params.orderId,
        paymentStatus: 'FAILED',
        message: msg,
        error: msg,
      };
    }
  }

  // Simulated Live STK / Card Mode (5-second interactive flow + Firestore receipt sync)
  const checkoutRequestId = `SIM_CO_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`;
  const receiptPrefix = params.paymentType === 'card' ? 'CRD' : 'SLK';
  const generatedReceipt = generateReceiptCode(receiptPrefix);

  await writeOrderPaymentToFirestore(params.orderId, {
    paymentStatus: 'PENDING_PIN',
    checkoutRequestId,
  });

  params.onStatusChange?.({
    paymentStatus: 'PENDING_PIN',
    checkoutRequestId,
    message:
      params.paymentType === 'card'
        ? 'Authorizing card payment...'
        : `STK Push sent to +${formattedPhone}. Confirming PIN...`,
  });

  let cancelled = false;
  let timerId: ReturnType<typeof setInterval> | null = null;

  await new Promise<void>((resolve) => {
    let remaining = 5;
    params.onCountdownTick?.(remaining);
    timerId = setInterval(() => {
      if (cancelled) {
        if (timerId) clearInterval(timerId);
        resolve();
        return;
      }
      remaining -= 1;
      params.onCountdownTick?.(Math.max(0, remaining));
      if (remaining <= 0) {
        if (timerId) clearInterval(timerId);
        resolve();
      }
    }, 1000);
  });

  if (cancelled) {
    await writeOrderPaymentToFirestore(params.orderId, {
      paymentStatus: 'FAILED',
      checkoutRequestId,
    });
    params.onStatusChange?.({
      paymentStatus: 'FAILED',
      checkoutRequestId,
      message: 'Payment prompt cancelled.',
    });
    return {
      ok: false,
      mode: 'simulated_live_stk',
      orderId: params.orderId,
      paymentStatus: 'FAILED',
      checkoutRequestId,
      message: 'Payment cancelled before confirmation.',
      error: 'Payment cancelled before confirmation.',
    };
  }

  await writeOrderPaymentToFirestore(params.orderId, {
    paymentStatus: 'PAID_ESCROW',
    mpesaReceipt: generatedReceipt,
    checkoutRequestId,
  });

  params.onStatusChange?.({
    paymentStatus: 'PAID_ESCROW',
    mpesaReceipt: generatedReceipt,
    checkoutRequestId,
    message: `Confirmed! Receipt ${generatedReceipt} held safely in Escrow.`,
  });

  return {
    ok: true,
    mode: 'simulated_live_stk',
    orderId: params.orderId,
    paymentStatus: 'PAID_ESCROW',
    checkoutRequestId,
    mpesaReceipt: generatedReceipt,
    message: `Payment confirmed (${generatedReceipt}). Held in Escrow until station handover.`,
    cancelSimulation: () => {
      cancelled = true;
      if (timerId) clearInterval(timerId);
    },
  };
}

export interface PaymentWebhookPayload {
  Body?: {
    stkCallback?: {
      CheckoutRequestID?: string;
      ResultCode?: number;
      ResultDesc?: string;
      CallbackMetadata?: {
        Item?: { Name: string; Value?: unknown }[];
      };
    };
  };
  event?: string;
  data?: {
    reference?: string;
    status?: string;
  };
  paymentStatus?: OrderPaymentStatus;
  mpesaReceipt?: string;
}

/**
 * Verifies payment confirmation either from an incoming gateway webhook payload
 * or directly from Firestore `orders/{orderId}.paymentStatus`.
 */
export async function verifyPaymentWebhook(
  orderId: string,
  payload?: PaymentWebhookPayload
): Promise<{
  verified: boolean;
  orderId: string;
  paymentStatus: OrderPaymentStatus;
  mpesaReceipt?: string;
  checkoutRequestId?: string;
  resultDesc: string;
}> {
  if (payload?.Body?.stkCallback) {
    const cb = payload.Body.stkCallback;
    const receiptItem = cb.CallbackMetadata?.Item?.find(
      (i) => i.Name === 'MpesaReceiptNumber'
    );
    const receipt =
      typeof receiptItem?.Value === 'string' && receiptItem.Value.trim()
        ? receiptItem.Value.trim()
        : undefined;
    const paid = cb.ResultCode === 0;
    const paymentStatus: OrderPaymentStatus = paid ? 'PAID_ESCROW' : 'FAILED';
    await writeOrderPaymentToFirestore(orderId, {
      paymentStatus,
      mpesaReceipt: receipt,
      checkoutRequestId: cb.CheckoutRequestID,
    });
    return {
      verified: paid,
      orderId,
      paymentStatus,
      mpesaReceipt: receipt,
      checkoutRequestId: cb.CheckoutRequestID,
      resultDesc: cb.ResultDesc || (paid ? 'M-Pesa payment confirmed' : 'M-Pesa payment failed'),
    };
  }

  if (payload?.paymentStatus) {
    const verified = payload.paymentStatus === 'PAID_ESCROW';
    await writeOrderPaymentToFirestore(orderId, {
      paymentStatus: payload.paymentStatus,
      mpesaReceipt: payload.mpesaReceipt,
    });
    return {
      verified,
      orderId,
      paymentStatus: payload.paymentStatus,
      mpesaReceipt: payload.mpesaReceipt,
      resultDesc: verified ? 'Webhook verified payment in Escrow' : 'Payment not settled',
    };
  }

  // Fallback: read live Firestore order document status
  const safeOrderId = sanitizeDocId(orderId);
  if (safeOrderId && auth.currentUser) {
    try {
      const snap = await getDoc(doc(db, 'orders', safeOrderId));
      if (snap.exists()) {
        const data = snap.data() as {
          paymentStatus?: OrderPaymentStatus;
          mpesaReceipt?: string;
          checkoutRequestId?: string;
        };
        const st = data.paymentStatus || 'PENDING_PIN';
        return {
          verified: st === 'PAID_ESCROW',
          orderId,
          paymentStatus: st,
          mpesaReceipt: data.mpesaReceipt,
          checkoutRequestId: data.checkoutRequestId,
          resultDesc:
            st === 'PAID_ESCROW'
              ? `Payment verified (${data.mpesaReceipt || 'Escrow'})`
              : st === 'FAILED'
              ? 'Payment failed or cancelled'
              : 'Waiting for PIN confirmation',
        };
      }
    } catch {
      // Ignore offline read failure
    }
  }

  return {
    verified: false,
    orderId,
    paymentStatus: 'PENDING_PIN',
    resultDesc: 'Awaiting payment confirmation',
  };
}

// ============================================================================
// 2. JUMIA 3PL LOGISTICS & STATION SYNC ADAPTER
// ============================================================================

export { calculateZoneDeliveryFee };

export interface CreateStationShipmentParams {
  orderId: string;
  orderCode?: string;
  dropOffStationId: string;
  pickupStationId?: string;
  buyerPhone?: string;
  courierReceiptRef: string;
  packedPhotoUrl?: string;
  receiptPhotoUrl?: string;
  carrierOrRider?: string;
}

export interface StationShipmentResult {
  ok: boolean;
  mode: 'partner_api' | 'agent_dropoff';
  orderId: string;
  orderCode: string;
  dropOffStation: MappedPickupStation;
  pickupStation: MappedPickupStation;
  waybillBarcode: string;
  courierReceiptRef: string;
  zonePricing: ReturnType<typeof calculateZoneDeliveryFee>;
  milestone: LogisticsMilestone;
  error?: string;
}

async function writeShipmentMilestoneToFirestore(
  orderId: string,
  fields: {
    status: string;
    logisticsMilestone: LogisticsMilestone;
    logisticsMode: 'partner_api' | 'agent_dropoff';
    dropOffStationId?: string;
    dropOffStationCode?: string;
    dropOffStationName?: string;
    dropOffStationAddress?: string;
    courierReceiptRef?: string;
    waybillBarcode?: string;
    packedPhotoUrl?: string;
    receiptPhotoUrl?: string;
  }
): Promise<boolean> {
  const safeOrderId = sanitizeDocId(orderId);
  if (!safeOrderId || !auth.currentUser) return false;
  const orderRef = doc(db, 'orders', safeOrderId);
  try {
    const snap = await getDoc(orderRef);
    if (!snap.exists()) return false;
    const existing = snap.data() as { escrowStatus?: string };
    if (
      existing.escrowStatus === 'RELEASED_TO_SELLER' ||
      existing.escrowStatus === 'REFUNDED'
    ) {
      return false;
    }

    const updatePayload: Record<string, unknown> = {
      status: fields.status,
      logisticsMilestone: fields.logisticsMilestone,
      logisticsMode: fields.logisticsMode,
      updatedAt: serverTimestamp(),
    };
    if (fields.dropOffStationId) {
      updatePayload.dropOffStationId = fields.dropOffStationId.slice(0, 64);
    }
    if (fields.dropOffStationCode) {
      updatePayload.dropOffStationCode = fields.dropOffStationCode.slice(0, 32);
    }
    if (fields.dropOffStationName) {
      updatePayload.dropOffStationName = fields.dropOffStationName.slice(0, 120);
    }
    if (fields.dropOffStationAddress) {
      updatePayload.dropOffStationAddress = fields.dropOffStationAddress.slice(0, 240);
    }
    if (fields.courierReceiptRef) {
      updatePayload.courierReceiptRef = fields.courierReceiptRef.slice(0, 64);
    }
    if (fields.waybillBarcode) {
      updatePayload.waybillBarcode = fields.waybillBarcode.slice(0, 64);
    }
    if (fields.packedPhotoUrl && !fields.packedPhotoUrl.startsWith('data:')) {
      updatePayload.packedPhotoUrl = fields.packedPhotoUrl.slice(0, 600);
    }
    if (fields.receiptPhotoUrl && !fields.receiptPhotoUrl.startsWith('data:')) {
      updatePayload.receiptPhotoUrl = fields.receiptPhotoUrl.slice(0, 600);
    }

    await updateDoc(orderRef, updatePayload);
    return true;
  } catch (err) {
    console.warn('Firestore logistics sync warning:', {
      operation: OperationType.UPDATE,
      path: `orders/${safeOrderId}`,
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

/**
 * Registers a station-to-station parcel drop-off:
 * - Partner API Mode (`VITE_LOGISTICS_API_URL` set): calls Jumia 3PL API to generate an official waybill barcode.
 * - Agent Drop-Off Mode (default): records drop-off station + courier receipt ref + photos and sets milestone "At Drop-off Station".
 */
export async function createStationShipment(
  params: CreateStationShipmentParams
): Promise<StationShipmentResult> {
  const dropRaw =
    findPickupStationById(params.dropOffStationId) || PICKUP_STATIONS[0];
  const pickRaw = getPickupStationById(params.pickupStationId);
  const dropCodes = getStationCodes(dropRaw);
  const pickCodes = getStationCodes(pickRaw);
  const dropOffStation: MappedPickupStation = { ...dropRaw, ...dropCodes };
  const pickupStation: MappedPickupStation = { ...pickRaw, ...pickCodes };

  const orderCode = (params.orderCode || params.orderId).toUpperCase();
  const receiptRef = params.courierReceiptRef.trim().toUpperCase();
  const zonePricing = calculateZoneDeliveryFee({
    dropOffStationId: dropOffStation.id,
    pickupStationId: pickupStation.id,
  });

  if (!receiptRef) {
    return {
      ok: false,
      mode: isPartnerLogisticsApiConfigured() ? 'partner_api' : 'agent_dropoff',
      orderId: params.orderId,
      orderCode,
      dropOffStation,
      pickupStation,
      waybillBarcode: '',
      courierReceiptRef: '',
      zonePricing,
      milestone: 'At Drop-off Station',
      error: 'Enter the Jumia / courier drop-off receipt reference number.',
    };
  }

  let mode: 'partner_api' | 'agent_dropoff' = 'agent_dropoff';
  let waybillBarcode = `JM-${dropCodes.stationCode}-${orderCode.replace(/[^A-Z0-9]/g, '').slice(-6)}`;

  if (isPartnerLogisticsApiConfigured()) {
    mode = 'partner_api';
    try {
      const res = await fetch(`${INTEGRATION_CONFIG.logisticsApiUrl.replace(/\/$/, '')}/shipments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(INTEGRATION_CONFIG.logisticsApiKey
            ? { Authorization: `Bearer ${INTEGRATION_CONFIG.logisticsApiKey}` }
            : {}),
        },
        body: JSON.stringify({
          orderCode,
          dropOffStationCode: dropCodes.stationCode,
          dropOffCountyCode: dropCodes.countyCode,
          pickupStationCode: pickCodes.stationCode,
          pickupCountyCode: pickCodes.countyCode,
          buyerPhone: params.buyerPhone || '',
          courierReceiptRef: receiptRef,
          zoneFee: zonePricing.fee,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        waybillBarcode?: string;
        waybill?: string;
        error?: string;
      };
      if (!res.ok) {
        return {
          ok: false,
          mode,
          orderId: params.orderId,
          orderCode,
          dropOffStation,
          pickupStation,
          waybillBarcode: '',
          courierReceiptRef: receiptRef,
          zonePricing,
          milestone: 'At Drop-off Station',
          error: data.error || 'Partner 3PL API rejected shipment creation.',
        };
      }
      if (data.waybillBarcode || data.waybill) {
        waybillBarcode = (data.waybillBarcode || data.waybill || waybillBarcode).trim();
      }
    } catch (err) {
      return {
        ok: false,
        mode,
        orderId: params.orderId,
        orderCode,
        dropOffStation,
        pickupStation,
        waybillBarcode: '',
        courierReceiptRef: receiptRef,
        zonePricing,
        milestone: 'At Drop-off Station',
        error:
          err instanceof Error
            ? err.message
            : 'Could not reach Jumia 3PL logistics endpoint.',
      };
    }
  }

  const milestone: LogisticsMilestone = 'At Drop-off Station';
  await writeShipmentMilestoneToFirestore(params.orderId, {
    status: milestone,
    logisticsMilestone: milestone,
    logisticsMode: mode,
    dropOffStationId: dropOffStation.id,
    dropOffStationCode: dropCodes.stationCode,
    dropOffStationName: dropOffStation.name,
    dropOffStationAddress: dropOffStation.address,
    courierReceiptRef: receiptRef,
    waybillBarcode,
    packedPhotoUrl: params.packedPhotoUrl,
    receiptPhotoUrl: params.receiptPhotoUrl,
  });

  return {
    ok: true,
    mode,
    orderId: params.orderId,
    orderCode,
    dropOffStation,
    pickupStation,
    waybillBarcode,
    courierReceiptRef: receiptRef,
    zonePricing,
    milestone,
  };
}

export interface SyncStationTrackingParams {
  orderId: string;
  milestone: LogisticsMilestone;
  dropOffStationId?: string;
  courierReceiptRef?: string;
  waybillBarcode?: string;
  packedPhotoUrl?: string;
  receiptPhotoUrl?: string;
}

/**
 * Syncs live Jumia station milestones (`At Drop-off Station` -> `In Transit` -> `Ready at Pick-up Station`)
 * to Partner API (when configured) and in real time via Firestore.
 */
export async function syncStationTracking(
  params: SyncStationTrackingParams
): Promise<{
  ok: boolean;
  mode: 'partner_api' | 'agent_dropoff';
  milestone: LogisticsMilestone;
  waybillBarcode?: string;
  syncedAt: number;
  error?: string;
}> {
  const mode: 'partner_api' | 'agent_dropoff' = isPartnerLogisticsApiConfigured()
    ? 'partner_api'
    : 'agent_dropoff';

  if (mode === 'partner_api') {
    try {
      const res = await fetch(
        `${INTEGRATION_CONFIG.logisticsApiUrl.replace(/\/$/, '')}/tracking/${encodeURIComponent(
          params.orderId
        )}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(INTEGRATION_CONFIG.logisticsApiKey
              ? { Authorization: `Bearer ${INTEGRATION_CONFIG.logisticsApiKey}` }
              : {}),
          },
          body: JSON.stringify({
            milestone: params.milestone,
            waybillBarcode: params.waybillBarcode,
            courierReceiptRef: params.courierReceiptRef,
          }),
        }
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        return {
          ok: false,
          mode,
          milestone: params.milestone,
          syncedAt: Date.now(),
          error: body.error || 'Partner tracking webhook update failed.',
        };
      }
    } catch (err) {
      return {
        ok: false,
        mode,
        milestone: params.milestone,
        syncedAt: Date.now(),
        error: err instanceof Error ? err.message : 'Logistics tracking request failed.',
      };
    }
  }

  const dropStation = findPickupStationById(params.dropOffStationId);
  const dropCodes = dropStation ? getStationCodes(dropStation) : undefined;

  await writeShipmentMilestoneToFirestore(params.orderId, {
    status: params.milestone,
    logisticsMilestone: params.milestone,
    logisticsMode: mode,
    dropOffStationId: dropStation?.id,
    dropOffStationCode: dropCodes?.stationCode,
    dropOffStationName: dropStation?.name,
    dropOffStationAddress: dropStation?.address,
    courierReceiptRef: params.courierReceiptRef,
    waybillBarcode: params.waybillBarcode,
    packedPhotoUrl: params.packedPhotoUrl,
    receiptPhotoUrl: params.receiptPhotoUrl,
  });

  return {
    ok: true,
    mode,
    milestone: params.milestone,
    waybillBarcode: params.waybillBarcode,
    syncedAt: Date.now(),
  };
}

export function subscribeStationTracking(
  orderId: string,
  onTrackingUpdate: (update: {
    status?: string;
    logisticsMilestone?: LogisticsMilestone;
    waybillBarcode?: string;
    courierReceiptRef?: string;
  }) => void
): Unsubscribe {
  const safeOrderId = sanitizeDocId(orderId);
  if (!safeOrderId) return () => undefined;
  return onSnapshot(
    doc(db, 'orders', safeOrderId),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as {
        status?: string;
        logisticsMilestone?: LogisticsMilestone;
        waybillBarcode?: string;
        courierReceiptRef?: string;
      };
      onTrackingUpdate({
        status: data.status,
        logisticsMilestone: data.logisticsMilestone,
        waybillBarcode: data.waybillBarcode,
        courierReceiptRef: data.courierReceiptRef,
      });
    },
    (err) => {
      console.warn('Station tracking snapshot warning:', {
        operation: OperationType.GET,
        path: `orders/${safeOrderId}`,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  );
}
