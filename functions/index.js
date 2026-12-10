// Firebase Cloud Function (functions/index.js) — M-Pesa Daraja STK Push + Callback
// Deploy with: firebase deploy --only functions
// Set secrets in Cloud Functions runtime environment (never hardcode keys):
//   MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET, MPESA_SHORTCODE,
//   MPESA_PASSKEY, MPESA_CALLBACK_URL, MPESA_ENV ("sandbox" | "production"),
//   MPESA_WEBHOOK_TOKEN (optional shared secret appended to callback URL),
//   FIRESTORE_DATABASE_ID (defaults to configured ecom Firestore database)

const crypto = require("crypto");
const functions = require("firebase-functions");
const admin = require("firebase-admin");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const axios = require("axios");

admin.initializeApp();

const DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID ||
  "ai-studio-emart-9766d31f-d7d5-4d86-a0b5-4aed84c86559";

const db = DATABASE_ID ? getFirestore(admin.app(), DATABASE_ID) : admin.firestore();

function getDarajaBaseUrl() {
  return process.env.MPESA_ENV === "production"
    ? "https://api.safaricom.co.ke"
    : "https://sandbox.safaricom.co.ke";
}

function normalizeKenyaPhone(rawPhone) {
  const digits = String(rawPhone || "").replace(/[^\d]/g, "");
  if (digits.startsWith("254") && digits.length === 12) return digits;
  if (digits.startsWith("0") && digits.length === 10) return `254${digits.slice(1)}`;
  if ((digits.startsWith("7") || digits.startsWith("1")) && digits.length === 9) {
    return `254${digits}`;
  }
  return null;
}

function isValidOrderId(orderId) {
  return typeof orderId === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(orderId);
}

// 1. Trigger M-Pesa STK Push to Buyer's Phone
exports.initiateMpesaStk = functions.https.onRequest(async (req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Payment-Public-Key");
  if (req.method === "OPTIONS") return res.status(204).send("");
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { orderId, phone, amount } = req.body || {};
  if (!isValidOrderId(orderId)) {
    return res.status(400).json({ error: "Invalid orderId." });
  }

  const formattedPhone = normalizeKenyaPhone(phone);
  if (!formattedPhone) {
    return res.status(400).json({ error: "Invalid Safaricom phone format (use 2547XXXXXXXX)." });
  }

  const numericAmount = Math.ceil(Number(amount));
  if (!Number.isFinite(numericAmount) || numericAmount < 1 || numericAmount > 10000000) {
    return res.status(400).json({ error: "Amount must be between KSh 1 and KSh 10,000,000." });
  }

  const consumerKey = process.env.MPESA_CONSUMER_KEY;
  const consumerSecret = process.env.MPESA_CONSUMER_SECRET;
  const shortcode = process.env.MPESA_SHORTCODE;
  const passkey = process.env.MPESA_PASSKEY;

  if (!consumerKey || !consumerSecret || !shortcode || !passkey) {
    return res.status(503).json({
      error: "M-Pesa Daraja environment variables are not configured on this Cloud Function.",
    });
  }

  const baseCallbackUrl = process.env.MPESA_CALLBACK_URL;
  if (!baseCallbackUrl) {
    return res.status(503).json({
      error: "MPESA_CALLBACK_URL environment variable is required.",
    });
  }

  try {
    const baseUrl = getDarajaBaseUrl();
    const auth = Buffer.from(`${consumerKey}:${consumerSecret}`).toString("base64");
    const tokenRes = await axios.get(
      `${baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
      { headers: { Authorization: `Basic ${auth}` }, timeout: 10000 }
    );

    const accessToken = tokenRes.data && tokenRes.data.access_token;
    if (!accessToken) {
      return res.status(502).json({ error: "Failed to obtain Daraja access token." });
    }

    const now = new Date();
    const timestamp = now.toISOString().replace(/[^0-9]/g, "").slice(0, 14);
    const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString("base64");

    const callbackSep = baseCallbackUrl.includes("?") ? "&" : "?";
    const webhookTokenParam = process.env.MPESA_WEBHOOK_TOKEN
      ? `&token=${encodeURIComponent(process.env.MPESA_WEBHOOK_TOKEN)}`
      : "";
    const callbackUrl = `${baseCallbackUrl}${callbackSep}orderId=${encodeURIComponent(orderId)}${webhookTokenParam}`;

    const stkRes = await axios.post(
      `${baseUrl}/mpesa/stkpush/v1/processrequest`,
      {
        BusinessShortCode: shortcode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: "CustomerPayBillOnline",
        Amount: numericAmount,
        PartyA: formattedPhone,
        PartyB: shortcode,
        PhoneNumber: formattedPhone,
        CallBackURL: callbackUrl,
        AccountReference: orderId,
        TransactionDesc: `ecom order ${orderId}`.slice(0, 32),
      },
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        timeout: 12000,
      }
    );

    const checkoutRequestId = stkRes.data && stkRes.data.CheckoutRequestID;

    await db.collection("orders").doc(orderId).set(
      {
        paymentStatus: "PENDING_PIN",
        checkoutRequestId: checkoutRequestId || null,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return res.status(200).json({
      ok: true,
      checkoutRequestId,
      customerMessage:
        (stkRes.data && stkRes.data.CustomerMessage) ||
        "M-Pesa STK prompt sent. Enter PIN on your phone.",
    });
  } catch (err) {
    console.error("Daraja STK Push error:", err && err.message ? err.message : err);
    return res.status(502).json({ error: "Failed to initiate M-Pesa STK Push." });
  }
});

// 2. Safaricom Daraja Callback Webhook -> Updates Firestore orders/{orderId}.paymentStatus
exports.mpesaCallback = functions.https.onRequest(async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({ ResultCode: 1, ResultDesc: "Method not allowed" });
  }

  const expectedToken = process.env.MPESA_WEBHOOK_TOKEN;
  if (expectedToken) {
    const providedToken = String(
      req.query.token || req.get("x-mpesa-webhook-token") || ""
    );
    const a = Buffer.from(expectedToken, "utf8");
    const b = Buffer.from(providedToken, "utf8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(401).json({ ResultCode: 1, ResultDesc: "Unauthorized" });
    }
  }

  const orderId = typeof req.query.orderId === "string" ? req.query.orderId : "";
  const stkCallback = req.body && req.body.Body && req.body.Body.stkCallback;

  if (!isValidOrderId(orderId) || !stkCallback) {
    return res.status(400).json({ ResultCode: 1, ResultDesc: "Invalid callback payload" });
  }

  const resultCode = Number(stkCallback.ResultCode);
  const checkoutRequestId = stkCallback.CheckoutRequestID || null;
  const items =
    (stkCallback.CallbackMetadata && Array.isArray(stkCallback.CallbackMetadata.Item)
      ? stkCallback.CallbackMetadata.Item
      : []) || [];
  const receiptEntry = items.find((i) => i && i.Name === "MpesaReceiptNumber");
  const mpesaReceipt = receiptEntry && receiptEntry.Value ? String(receiptEntry.Value) : null;

  try {
    if (resultCode === 0) {
      await db.collection("orders").doc(orderId).set(
        {
          paymentStatus: "PAID_ESCROW",
          mpesaReceipt: mpesaReceipt || undefined,
          checkoutRequestId: checkoutRequestId || undefined,
          paidAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      await db.collection("orders").doc(orderId).set(
        {
          paymentStatus: "FAILED",
          checkoutRequestId: checkoutRequestId || undefined,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }
    return res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted" });
  } catch (err) {
    console.error("M-Pesa callback Firestore update error:", err);
    return res.status(500).json({ ResultCode: 1, ResultDesc: "Internal error" });
  }
});
