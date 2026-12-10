import crypto from 'node:crypto';

export function normalizeMpesaPhone(
  raw: string
): { ok: true; phone: string } | { ok: false; error: string } {
  const digits = String(raw || '').replace(/[^\d+]/g, '');
  let normalized = digits.replace(/^\+/, '');
  if (normalized.startsWith('07') && normalized.length === 10) {
    normalized = `254${normalized.slice(1)}`;
  } else if (normalized.startsWith('01') && normalized.length === 10) {
    normalized = `254${normalized.slice(1)}`;
  } else if (normalized.startsWith('7') && normalized.length === 9) {
    normalized = `254${normalized}`;
  } else if (normalized.startsWith('1') && normalized.length === 9) {
    normalized = `254${normalized}`;
  }

  if (!/^254(7|1)\d{8}$/.test(normalized)) {
    return {
      ok: false,
      error: 'Enter a valid Safaricom M-Pesa phone number (e.g. 0712345678 or +254712345678).',
    };
  }
  return { ok: true, phone: normalized };
}

function getDarajaEnvConfig() {
  const env: 'sandbox' | 'production' =
    (process.env.MPESA_ENV || 'sandbox').trim().toLowerCase() === 'production'
      ? 'production'
      : 'sandbox';
  const baseUrl =
    env === 'production'
      ? 'https://api.safaricom.co.ke'
      : 'https://sandbox.safaricom.co.ke';

  const consumerKey = (process.env.MPESA_CONSUMER_KEY || '').trim();
  const consumerSecret = (process.env.MPESA_CONSUMER_SECRET || '').trim();
  const shortcode = (process.env.MPESA_SHORTCODE || '').trim();
  const passkey = (process.env.MPESA_PASSKEY || '').trim();
  const webhookToken = (process.env.MPESA_WEBHOOK_TOKEN || '').trim();

  let callbackUrl = (process.env.MPESA_CALLBACK_URL || '').trim();
  if (!callbackUrl && process.env.APP_URL) {
    const appUrl = process.env.APP_URL.trim().replace(/\/+$/, '');
    if (appUrl.startsWith('https://') || appUrl.startsWith('http://')) {
      callbackUrl = webhookToken
        ? `${appUrl}/api/mpesa/callback?token=${encodeURIComponent(webhookToken)}`
        : `${appUrl}/api/mpesa/callback`;
    }
  }

  return {
    env,
    baseUrl,
    consumerKey,
    consumerSecret,
    shortcode,
    passkey,
    callbackUrl,
    webhookToken,
    configured: Boolean(consumerKey && consumerSecret && shortcode && passkey),
  };
}

export function isDarajaConfigured(): boolean {
  return getDarajaEnvConfig().configured;
}

export function getDarajaPublicSummary(): {
  darajaConfigured: boolean;
  mpesaEnv: 'sandbox' | 'production';
} {
  const cfg = getDarajaEnvConfig();
  return {
    darajaConfigured: cfg.configured,
    mpesaEnv: cfg.env,
  };
}

export function verifyWebhookToken(providedToken: string): boolean {
  const expected = getDarajaEnvConfig().webhookToken;
  if (!expected) return true;
  if (!providedToken || providedToken.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(providedToken), Buffer.from(expected));
}

let cachedToken: { token: string; expiresAt: number } | null = null;

async function fetchDarajaAccessToken(): Promise<
  { ok: true; token: string } | { ok: false; error: string }
> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) {
    return { ok: true, token: cachedToken.token };
  }

  const cfg = getDarajaEnvConfig();
  if (!cfg.configured) {
    return { ok: false, error: 'M-Pesa Daraja credentials are not configured.' };
  }

  const auth = Buffer.from(`${cfg.consumerKey}:${cfg.consumerSecret}`).toString('base64');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(
      `${cfg.baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
      {
        method: 'GET',
        headers: {
          Authorization: `Basic ${auth}`,
        },
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);
    const data = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: string;
      errorMessage?: string;
    };
    if (!res.ok || !data.access_token) {
      return {
        ok: false,
        error: data.errorMessage || `Daraja OAuth failed (HTTP ${res.status}).`,
      };
    }
    const ttlSeconds = Math.max(60, Number(data.expires_in || 3500) - 60);
    cachedToken = {
      token: data.access_token,
      expiresAt: Date.now() + ttlSeconds * 1000,
    };
    return { ok: true, token: data.access_token };
  } catch (err) {
    clearTimeout(timeout);
    return {
      ok: false,
      error: err instanceof Error ? `Daraja connection error: ${err.message}` : 'Daraja OAuth error.',
    };
  }
}

function formatDarajaTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
}

export async function initiateDarajaStkPush(params: {
  phone: string;
  amount: number;
  accountReference: string;
  transactionDesc: string;
}): Promise<
  | {
      ok: true;
      merchantRequestId: string;
      checkoutRequestId: string;
      customerMessage: string;
    }
  | { ok: false; error: string }
> {
  const cfg = getDarajaEnvConfig();
  if (!cfg.configured) {
    return { ok: false, error: 'M-Pesa Daraja credentials are not configured.' };
  }
  if (!cfg.callbackUrl) {
    return {
      ok: false,
      error: 'MPESA_CALLBACK_URL or APP_URL must be configured for Daraja STK callbacks.',
    };
  }

  const tokenRes = await fetchDarajaAccessToken();
  if (!tokenRes.ok) return tokenRes;

  const timestamp = formatDarajaTimestamp();
  const password = Buffer.from(`${cfg.shortcode}${cfg.passkey}${timestamp}`).toString('base64');
  const integerAmount = Math.max(1, Math.round(params.amount));

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${cfg.baseUrl}/mpesa/stkpush/v1/processrequest`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenRes.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        BusinessShortCode: cfg.shortcode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: 'CustomerPayBillOnline',
        Amount: integerAmount,
        PartyA: params.phone,
        PartyB: cfg.shortcode,
        PhoneNumber: params.phone,
        CallBackURL: cfg.callbackUrl,
        AccountReference: params.accountReference.slice(0, 12) || 'ecom',
        TransactionDesc: params.transactionDesc.slice(0, 13) || 'ecom Payment',
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const data = (await res.json().catch(() => ({}))) as {
      MerchantRequestID?: string;
      CheckoutRequestID?: string;
      ResponseCode?: string;
      ResponseDescription?: string;
      CustomerMessage?: string;
      errorMessage?: string;
    };

    if (!res.ok || data.ResponseCode !== '0' || !data.CheckoutRequestID) {
      return {
        ok: false,
        error:
          data.errorMessage ||
          data.ResponseDescription ||
          `M-Pesa STK Push rejected (HTTP ${res.status}).`,
      };
    }

    return {
      ok: true,
      merchantRequestId: data.MerchantRequestID || `mr-${crypto.randomUUID().slice(0, 8)}`,
      checkoutRequestId: data.CheckoutRequestID,
      customerMessage:
        data.CustomerMessage ||
        'Success. Request accepted for processing. Enter M-Pesa PIN on your phone.',
    };
  } catch (err) {
    clearTimeout(timeout);
    return {
      ok: false,
      error: err instanceof Error ? `STK Push error: ${err.message}` : 'STK Push failed.',
    };
  }
}

export async function queryDarajaStkStatus(checkoutRequestId: string): Promise<
  | { ok: true; pending: boolean; resultCode?: number; resultDesc?: string }
  | { ok: false; error: string }
> {
  const cfg = getDarajaEnvConfig();
  if (!cfg.configured) {
    return { ok: false, error: 'M-Pesa Daraja credentials are not configured.' };
  }
  const tokenRes = await fetchDarajaAccessToken();
  if (!tokenRes.ok) return tokenRes;

  const timestamp = formatDarajaTimestamp();
  const password = Buffer.from(`${cfg.shortcode}${cfg.passkey}${timestamp}`).toString('base64');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(`${cfg.baseUrl}/mpesa/stkpushquery/v1/query`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenRes.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        BusinessShortCode: cfg.shortcode,
        Password: password,
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const data = (await res.json().catch(() => ({}))) as {
      ResultCode?: string | number;
      ResultDesc?: string;
      errorCode?: string;
      errorMessage?: string;
    };

    // Daraja returns errorCode 500.001.1001 while transaction is still in progress (user hasn't entered PIN yet)
    if (data.errorCode === '500.001.1001') {
      return { ok: true, pending: true, resultDesc: 'Waiting for M-Pesa PIN on handset.' };
    }
    if (data.ResultCode !== undefined && data.ResultCode !== null && data.ResultCode !== '') {
      return {
        ok: true,
        pending: false,
        resultCode: Number(data.ResultCode),
        resultDesc: data.ResultDesc || 'Processed',
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        error: data.errorMessage || `STK status query failed (HTTP ${res.status}).`,
      };
    }
    return { ok: true, pending: true };
  } catch (err) {
    clearTimeout(timeout);
    return {
      ok: false,
      error: err instanceof Error ? `STK query error: ${err.message}` : 'STK query failed.',
    };
  }
}

export function parseDarajaCallbackPayload(body: unknown): {
  valid: boolean;
  checkoutRequestId?: string;
  merchantRequestId?: string;
  resultCode?: number;
  resultDesc?: string;
  mpesaReceiptNumber?: string;
} {
  if (!body || typeof body !== 'object') return { valid: false };
  const stk = (body as { Body?: { stkCallback?: Record<string, unknown> } }).Body?.stkCallback;
  if (!stk || typeof stk !== 'object') return { valid: false };

  const checkoutRequestId =
    typeof stk.CheckoutRequestID === 'string' ? stk.CheckoutRequestID.trim() : '';
  const merchantRequestId =
    typeof stk.MerchantRequestID === 'string' ? stk.MerchantRequestID.trim() : '';
  const resultCode = typeof stk.ResultCode === 'number' ? stk.ResultCode : Number(stk.ResultCode);
  const resultDesc =
    typeof stk.ResultDesc === 'string' ? stk.ResultDesc.slice(0, 240) : 'M-Pesa callback';

  if (!checkoutRequestId || !Number.isFinite(resultCode)) {
    return { valid: false };
  }

  let mpesaReceiptNumber: string | undefined;
  const items = (stk.CallbackMetadata as { Item?: Array<{ Name?: string; Value?: unknown }> })?.Item;
  if (Array.isArray(items)) {
    const receiptItem = items.find((it) => it?.Name === 'MpesaReceiptNumber');
    if (receiptItem && receiptItem.Value !== undefined && receiptItem.Value !== null) {
      mpesaReceiptNumber = String(receiptItem.Value).slice(0, 64);
    }
  }

  return {
    valid: true,
    checkoutRequestId,
    merchantRequestId,
    resultCode,
    resultDesc,
    mpesaReceiptNumber,
  };
}
