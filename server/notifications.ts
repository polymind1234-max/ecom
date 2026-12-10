import crypto from 'node:crypto';
import nodemailer, { type Transporter } from 'nodemailer';
import * as webpush from 'web-push';
import type {
  BankWithdrawal,
  EmailNotificationEventType,
  EmailNotificationLogEntry,
  MpesaPaymentAttempt,
  NotificationChannel,
  Order,
  StoredPushSubscription,
  SupportTicket,
  UserPublic,
} from '../src/types.ts';
import { formatTollFeePercent } from '../src/utils/format.ts';

export const CUSTOMER_CARE_EMAIL = 'polymind1234@gmail.com';

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSmtpConfig() {
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const host = (process.env.SMTP_HOST || (user.endsWith('@gmail.com') ? 'smtp.gmail.com' : '')).trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const from = (process.env.SMTP_FROM || user || 'noreply@ecom.marketplace').trim();

  return {
    configured: Boolean(host && user && pass),
    host,
    port: Number.isFinite(port) && port > 0 ? port : 587,
    secure,
    user,
    pass,
    from,
  };
}

function getResendConfig() {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const from = (process.env.SMTP_FROM || 'ecom <onboarding@resend.dev>').trim();
  return {
    configured: Boolean(apiKey),
    apiKey,
    from,
  };
}

function getAfricasTalkingConfig() {
  const username = (process.env.AFRICASTALKING_USERNAME || '').trim();
  const apiKey = (process.env.AFRICASTALKING_API_KEY || '').trim();
  const senderId = (process.env.AFRICASTALKING_SENDER_ID || '').trim();
  return {
    configured: Boolean(username && apiKey),
    username,
    apiKey,
    senderId,
  };
}

function getTwilioConfig() {
  const sid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const token = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const from = (process.env.TWILIO_FROM || '').trim();
  return {
    configured: Boolean(sid && token && from),
    sid,
    token,
    from,
  };
}

export function isEmailDeliveryConfigured(): {
  configured: boolean;
  provider: 'smtp' | 'resend' | 'none';
} {
  if (getSmtpConfig().configured) return { configured: true, provider: 'smtp' };
  if (getResendConfig().configured) return { configured: true, provider: 'resend' };
  return { configured: false, provider: 'none' };
}

export function isSmsDeliveryConfigured(): {
  configured: boolean;
  provider: 'africastalking' | 'twilio' | 'none';
} {
  if (getAfricasTalkingConfig().configured) return { configured: true, provider: 'africastalking' };
  if (getTwilioConfig().configured) return { configured: true, provider: 'twilio' };
  return { configured: false, provider: 'none' };
}

function normalizeKenyaSmsPhone(raw: string): string | null {
  const cleaned = String(raw || '').replace(/[\s()-]/g, '');
  if (!cleaned) return null;
  if (/^\+254(7|1)\d{8}$/.test(cleaned)) return cleaned;
  if (/^254(7|1)\d{8}$/.test(cleaned)) return `+${cleaned}`;
  if (/^0(7|1)\d{8}$/.test(cleaned)) return `+254${cleaned.slice(1)}`;
  if (/^(7|1)\d{8}$/.test(cleaned)) return `+254${cleaned}`;
  if (/^\+\d{9,15}$/.test(cleaned)) return cleaned;
  return null;
}

let cachedTransporter: Transporter | null = null;
let cachedTransporterKey = '';

function getOrCreateSmtpTransporter() {
  const cfg = getSmtpConfig();
  const key = `${cfg.host}:${cfg.port}:${cfg.secure}:${cfg.user}`;
  if (!cachedTransporter || cachedTransporterKey !== key) {
    cachedTransporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: {
        user: cfg.user,
        pass: cfg.pass,
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
    });
    cachedTransporterKey = key;
  }
  return { transporter: cachedTransporter, from: cfg.from };
}

function wrapEmailLayout(title: string, bodyHtml: string): string {
  const appUrl = (process.env.APP_URL || '').trim();
  const safeAppUrl =
    appUrl && (appUrl.startsWith('https://') || appUrl.startsWith('http://'))
      ? escapeHtml(appUrl)
      : '';
  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <div style="padding:20px 24px;border-bottom:1px solid #e2e8f0;background:#ffffff;">
        <span style="font-size:22px;font-weight:800;letter-spacing:-0.02em;">
          <span style="color:#E53238;">e</span><span style="color:#0064D2;">c</span><span style="color:#F5AF02;">o</span><span style="color:#86B817;">m</span>
        </span>
      </div>
      <div style="padding:24px;font-size:14px;line-height:1.6;">
        <h2 style="margin:0 0 12px 0;font-size:18px;color:#0f172a;">${escapeHtml(title)}</h2>
        ${bodyHtml}
        ${
          safeAppUrl
            ? `<p style="margin:20px 0 0 0;"><a href="${safeAppUrl}" style="display:inline-block;padding:10px 18px;background:#0064D2;color:#ffffff;text-decoration:none;font-weight:600;border-radius:8px;">Open ecom</a></p>`
            : ''
        }
      </div>
      <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
        ecom Marketplace · 47-County Pick-up Stations, Door Delivery &amp; Protected Escrow.
      </div>
    </div>
  </body>
</html>`;
}

export async function sendMarketplaceEmail(params: {
  userId: string;
  to: string;
  subject: string;
  text: string;
  htmlBody: string;
  event: EmailNotificationEventType;
}): Promise<EmailNotificationLogEntry> {
  const cleanTo = params.to.trim().toLowerCase();
  const baseEntry: Omit<EmailNotificationLogEntry, 'status' | 'provider' | 'detail'> = {
    id: `eml-${crypto.randomUUID().slice(0, 8)}`,
    userId: params.userId,
    channel: 'email',
    to: cleanTo,
    subject: params.subject.slice(0, 180),
    messagePreview: params.text.replace(/\s+/g, ' ').trim().slice(0, 220),
    event: params.event,
    createdAt: Date.now(),
  };

  if (!cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
    return {
      ...baseEntry,
      status: 'failed',
      provider: 'none',
      detail: 'Invalid recipient email address.',
    };
  }

  const smtp = getSmtpConfig();
  const resend = getResendConfig();
  const fullHtml = wrapEmailLayout(params.subject, params.htmlBody);

  if (smtp.configured) {
    try {
      const { transporter, from } = getOrCreateSmtpTransporter();
      await transporter.sendMail({
        from,
        to: cleanTo,
        subject: params.subject,
        text: params.text,
        html: fullHtml,
      });
      return {
        ...baseEntry,
        status: 'sent',
        provider: 'smtp',
        detail: `Delivered to ${cleanTo} via SMTP.`,
      };
    } catch (err) {
      return {
        ...baseEntry,
        status: 'failed',
        provider: 'smtp',
        detail: err instanceof Error ? `SMTP error: ${err.message.slice(0, 140)}` : 'SMTP delivery failed.',
      };
    }
  }

  if (resend.configured) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resend.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: resend.from,
          to: [cleanTo],
          subject: params.subject,
          text: params.text,
          html: fullHtml,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) {
        const bodyText = await res.text().catch(() => '');
        return {
          ...baseEntry,
          status: 'failed',
          provider: 'resend',
          detail: `Resend HTTP ${res.status}: ${bodyText.slice(0, 120)}`,
        };
      }
      return {
        ...baseEntry,
        status: 'sent',
        provider: 'resend',
        detail: `Delivered to ${cleanTo} via Resend.`,
      };
    } catch (err) {
      return {
        ...baseEntry,
        status: 'failed',
        provider: 'resend',
        detail: err instanceof Error ? `Resend error: ${err.message.slice(0, 140)}` : 'Resend delivery failed.',
      };
    }
  }

  return {
    ...baseEntry,
    status: 'queued_unconfigured',
    provider: 'none',
    detail: `Queued for ${cleanTo}. Configure SMTP_* or RESEND_API_KEY in server secrets for live email.`,
  };
}

export async function sendMarketplaceSms(params: {
  userId: string;
  toPhone: string;
  subject: string;
  message: string;
  event: EmailNotificationEventType;
}): Promise<EmailNotificationLogEntry> {
  const normalizedPhone = normalizeKenyaSmsPhone(params.toPhone);
  const cleanMsg = params.message.replace(/\s+/g, ' ').trim().slice(0, 320);
  const baseEntry: Omit<EmailNotificationLogEntry, 'status' | 'provider' | 'detail'> = {
    id: `sms-${crypto.randomUUID().slice(0, 8)}`,
    userId: params.userId,
    channel: 'phone',
    to: normalizedPhone || (params.toPhone || 'No phone number'),
    subject: params.subject.slice(0, 180),
    messagePreview: cleanMsg,
    event: params.event,
    createdAt: Date.now(),
  };

  if (!normalizedPhone) {
    return {
      ...baseEntry,
      status: 'failed',
      provider: 'none',
      detail: 'Add a valid Kenyan or international phone number (e.g. 0712345678) to receive SMS alerts.',
    };
  }

  const at = getAfricasTalkingConfig();
  if (at.configured) {
    try {
      const endpoint =
        at.username === 'sandbox'
          ? 'https://api.sandbox.africastalking.com/version1/messaging'
          : 'https://api.africastalking.com/version1/messaging';
      const bodyParams = new URLSearchParams({
        username: at.username,
        to: normalizedPhone,
        message: cleanMsg,
      });
      if (at.senderId) bodyParams.set('from', at.senderId);

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          apiKey: at.apiKey,
        },
        body: bodyParams.toString(),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return {
          ...baseEntry,
          status: 'failed',
          provider: 'africastalking',
          detail: `Africa's Talking HTTP ${res.status}: ${errText.slice(0, 120)}`,
        };
      }
      return {
        ...baseEntry,
        status: 'sent',
        provider: 'africastalking',
        detail: `SMS delivered to ${normalizedPhone} via Africa's Talking.`,
      };
    } catch (err) {
      return {
        ...baseEntry,
        status: 'failed',
        provider: 'africastalking',
        detail: err instanceof Error ? `SMS error: ${err.message.slice(0, 120)}` : 'SMS delivery failed.',
      };
    }
  }

  const twilio = getTwilioConfig();
  if (twilio.configured) {
    try {
      const authHeader = Buffer.from(`${twilio.sid}:${twilio.token}`).toString('base64');
      const bodyParams = new URLSearchParams({
        To: normalizedPhone,
        From: twilio.from,
        Body: cleanMsg,
      });
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilio.sid)}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authHeader}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: bodyParams.toString(),
        }
      );
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return {
          ...baseEntry,
          status: 'failed',
          provider: 'twilio',
          detail: `Twilio HTTP ${res.status}: ${errText.slice(0, 120)}`,
        };
      }
      return {
        ...baseEntry,
        status: 'sent',
        provider: 'twilio',
        detail: `SMS delivered to ${normalizedPhone} via Twilio.`,
      };
    } catch (err) {
      return {
        ...baseEntry,
        status: 'failed',
        provider: 'twilio',
        detail: err instanceof Error ? `Twilio error: ${err.message.slice(0, 120)}` : 'SMS delivery failed.',
      };
    }
  }

  return {
    ...baseEntry,
    status: 'queued_unconfigured',
    provider: 'none',
    detail: `SMS queued for ${normalizedPhone}. Configure AFRICASTALKING_* or TWILIO_* in server secrets to dispatch live SMS.`,
  };
}

function resolveDesiredChannels(
  user: UserPublic,
  overrideChannel?: NotificationChannel
): { sendEmail: boolean; sendPhone: boolean } {
  if (overrideChannel === 'email') return { sendEmail: true, sendPhone: false };
  if (overrideChannel === 'phone') return { sendEmail: false, sendPhone: true };
  if (overrideChannel === 'both') return { sendEmail: true, sendPhone: Boolean(user.phone) };

  const pref = user.notificationChannel || 'both';
  const emailEnabled = user.emailNotificationsEnabled !== false;
  const phoneEnabled = user.phoneNotificationsEnabled !== false && Boolean(user.phone);

  if (pref === 'email') return { sendEmail: emailEnabled, sendPhone: false };
  if (pref === 'phone') return { sendEmail: false, sendPhone: phoneEnabled };
  return { sendEmail: emailEnabled, sendPhone: phoneEnabled };
}

export async function sendSignupWelcomeNotifications(
  user: UserPublic
): Promise<EmailNotificationLogEntry[]> {
  const entries: EmailNotificationLogEntry[] = [];
  const { sendEmail, sendPhone } = resolveDesiredChannels(user);
  const safeName = escapeHtml(user.displayName);
  const safeLoc = escapeHtml(user.location || 'Kenya');

  if (sendEmail) {
    entries.push(
      await sendMarketplaceEmail({
        userId: user.id,
        to: user.email,
        subject: 'Welcome to ecom — Your account is ready',
        text: `Hi ${user.displayName},\n\nWelcome to ecom! Your account (@${user.username}) is ready in ${user.location || 'Kenya'}.\n\nYou will receive updates for order placement, Pick-up Station arrivals, Delivery Security PINs, and M-Pesa escrow releases.`,
        htmlBody: `
          <p>Hi <strong>${safeName}</strong>,</p>
          <p>Welcome to <strong>ecom</strong>! Your account (<code>@${escapeHtml(user.username)}</code>) in <strong>${safeLoc}</strong> is now active.</p>
          <ul style="padding-left:18px;color:#334155;">
            <li>Pick-up Station &amp; Door Delivery across Kenya</li>
            <li>M-Pesa Express STK Push, Card &amp; Pay on Delivery options</li>
            <li>4-digit Delivery Security PIN protecting every handover</li>
          </ul>
        `,
        event: 'signup_welcome',
      })
    );
  }

  if (sendPhone && user.phone) {
    entries.push(
      await sendMarketplaceSms({
        userId: user.id,
        toPhone: user.phone,
        subject: 'Welcome SMS to ecom',
        message: `Welcome to ecom, ${user.displayName}! Your account @${user.username} is active. Shop pre-owned deals with M-Pesa, Pick-up Stations & Pay on Delivery.`,
        event: 'signup_welcome',
      })
    );
  }

  return entries;
}

export async function sendOrderPlacedNotifications(
  buyer: UserPublic,
  order: Order
): Promise<EmailNotificationLogEntry[]> {
  const entries: EmailNotificationLogEntry[] = [];
  const { sendEmail, sendPhone } = resolveDesiredChannels(buyer, order.notificationChannel);
  const summary = order.items.map((i) => `${i.title} x${i.quantity}`).join(', ');
  const deliveryLine = order.pickupStationName
    ? `Pick-up Station: ${order.pickupStationName} (${order.pickupStationAddress || ''})`
    : `Door Delivery: ${order.shippingAddress.street}, ${order.shippingAddress.city}`;
  const pickupCodeLine = order.pickupCode ? `Pickup Code: ${order.pickupCode}` : '';
  const trackingLine = `Tracking #: ${order.trackingNumber}`;
  const payLocLine =
    order.paymentType === 'pay_on_delivery' && order.paymentLocation
      ? `Where to Pay: ${order.paymentLocation}`
      : '';
  const pinLine =
    order.deliverySecurityCode && !order.deliveryPinLocked
      ? `4-digit Handover PIN: ${order.deliverySecurityCode}`
      : order.deliveryPinLocked
      ? '4-digit Handover PIN is LOCKED until you pay the item balance at the Jumia station.'
      : '';
  const targetPhone = order.shippingAddress.phone || order.buyerPhone || buyer.phone;

  if (sendEmail && buyer.email) {
    entries.push(
      await sendMarketplaceEmail({
        userId: buyer.id,
        to: buyer.email,
        subject: `Order #${order.id} placed — KSh ${order.total.toLocaleString()} (${order.status})`,
        text: `Hi ${buyer.displayName},\n\nYour ecom Order #${order.id} is placed!\n${trackingLine}\n${pickupCodeLine}\nItems: ${summary}\nTotal: KSh ${order.total.toLocaleString()}\nPayment: ${order.paymentMethod}\n${payLocLine ? `${payLocLine}\n` : ''}${deliveryLine}\n${pinLine}\n\nKeep your private 4-digit Delivery Security PIN secret until you inspect your item at collection.`,
        htmlBody: `
          <p>Hi <strong>${escapeHtml(buyer.displayName)}</strong>,</p>
          <p>Your ecom Order <strong>#${escapeHtml(order.id)}</strong> has been placed.</p>
          <p>
            <strong>Tracking #:</strong> <code>${escapeHtml(order.trackingNumber)}</code><br/>
            ${order.pickupCode ? `<strong>Pickup Code:</strong> <code>${escapeHtml(order.pickupCode)}</code><br/>` : ''}
            <strong>Items:</strong> ${escapeHtml(summary)}<br/>
            <strong>Total:</strong> KSh ${order.total.toLocaleString()}<br/>
            <strong>Payment:</strong> ${escapeHtml(order.paymentMethod)}<br/>
            <strong>Delivery:</strong> ${escapeHtml(deliveryLine)}
          </p>
          ${
            payLocLine
              ? `<div style="margin:12px 0;padding:12px 16px;background:#fefce8;border:1px solid #fde047;border-radius:8px;color:#713f12;">
                   <strong>Where to Pay (Pay on Delivery):</strong><br/>
                   ${escapeHtml(order.paymentLocation || '')}
                 </div>`
              : ''
          }
          ${
            order.deliverySecurityCode && !order.deliveryPinLocked
              ? `<div style="margin:12px 0;padding:12px 16px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;color:#1e3a8a;">
                   <strong>Private 4-Digit Handover PIN (Show Ownership Pass + National ID at station):</strong>
                   <span style="font-size:18px;font-weight:800;letter-spacing:0.15em;margin-left:8px;">${escapeHtml(order.deliverySecurityCode)}</span>
                 </div>`
              : order.deliveryPinLocked
              ? `<div style="margin:12px 0;padding:12px 16px;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;color:#991b1b;">
                   <strong>4-Digit Handover PIN Locked:</strong> Pay the remaining item balance at the station before opening to unlock your PIN.
                 </div>`
              : ''
          }
          <p>Show your <strong>Ownership Pass + National ID</strong> at the Jumia station to claim your item. Track anytime with <strong>#${escapeHtml(order.id)}</strong>.</p>
        `,
        event: 'order_confirmed',
      })
    );
  }

  if (sendPhone && targetPhone) {
    entries.push(
      await sendMarketplaceSms({
        userId: buyer.id,
        toPhone: targetPhone,
        subject: `Order #${order.id} Placed SMS`,
        message: `ecom Order #${order.id} (${order.pickupCode || order.trackingNumber}) placed: KSh ${order.total.toLocaleString()}. ${deliveryLine}. ${payLocLine ? `${payLocLine}. ` : ''}${pinLine}.`,
        event: 'order_confirmed',
      })
    );
  }

  return entries;
}

export async function sendSellerNewOrderNotifications(
  seller: UserPublic,
  order: Order
): Promise<EmailNotificationLogEntry[]> {
  const entries: EmailNotificationLogEntry[] = [];
  const { sendEmail, sendPhone } = resolveDesiredChannels(seller);
  const summary = order.items
    .filter((i) => i.sellerId === seller.id)
    .map((i) => `${i.title} x${i.quantity}`)
    .join(', ');
  const targetLoc = order.pickupStationName
    ? `Drop-off for ${order.pickupStationName}`
    : `${order.shippingAddress.street}, ${order.shippingAddress.city}`;
  const pickupCodeHint = order.pickupCode ? ` · Pickup Code: ${order.pickupCode}` : '';

  if (sendEmail && seller.email) {
    entries.push(
      await sendMarketplaceEmail({
        userId: seller.id,
        to: seller.email,
        subject: `New order #${order.id} — Pack & Dispatch (${summary.slice(0, 40)})`,
        text: `Hi ${seller.displayName},\n\n${order.buyerName} ordered ${summary} for KSh ${order.total.toLocaleString()} (${order.paymentMethod}).\nTracking #: ${order.trackingNumber}${pickupCodeHint}\nDestination: ${targetLoc}.\nOpen My ecom Shop -> Orders & Handover to pack and dispatch. Buyer will release payment using their private Delivery PIN upon handover.`,
        htmlBody: `
          <p>Hi <strong>${escapeHtml(seller.displayName)}</strong>,</p>
          <p><strong>${escapeHtml(order.buyerName)}</strong> placed an order for <strong>${escapeHtml(summary)}</strong> (<strong>KSh ${order.total.toLocaleString()}</strong>).</p>
          <p><strong>Tracking #:</strong> <code>${escapeHtml(order.trackingNumber)}</code>${order.pickupCode ? ` · <strong>Pickup Code:</strong> <code>${escapeHtml(order.pickupCode)}</code>` : ''}<br/>
          <strong>Payment:</strong> ${escapeHtml(order.paymentMethod)}<br/>
          <strong>Destination:</strong> ${escapeHtml(targetLoc)}</p>
          <p>Open <strong>My ecom Shop → Orders &amp; Handover</strong> to confirm, pack, and dispatch.</p>
        `,
        event: 'order_confirmed',
      })
    );
  }

  if (sendPhone && seller.phone) {
    entries.push(
      await sendMarketplaceSms({
        userId: seller.id,
        toPhone: seller.phone,
        subject: `New Order #${order.id} Seller SMS`,
        message: `ecom New Order #${order.id} (${order.pickupCode || order.trackingNumber}): ${summary} KSh ${order.total.toLocaleString()} from ${order.buyerName}. Open Seller Dispatcher to pack & dispatch.`,
        event: 'order_confirmed',
      })
    );
  }

  return entries;
}

export async function sendOrderDispatchedNotifications(
  buyer: UserPublic,
  order: Order
): Promise<EmailNotificationLogEntry[]> {
  const entries: EmailNotificationLogEntry[] = [];
  const { sendEmail, sendPhone } = resolveDesiredChannels(buyer, order.notificationChannel);
  const rider = order.dispatchInfo?.carrierOrRider
    ? `Carrier/Hub: ${order.dispatchInfo.carrierOrRider}${
        order.dispatchInfo.riderPhone ? ` (${order.dispatchInfo.riderPhone})` : ''
      }`
    : '';
  const stationHint = order.pickupStationName ? `Station: ${order.pickupStationName}` : '';
  const pickupCodeHint = order.pickupCode ? `Pickup Code: ${order.pickupCode}` : '';
  const payLocHint =
    order.paymentType === 'pay_on_delivery' && order.paymentLocation
      ? `Where to Pay: ${order.paymentLocation}`
      : '';
  const pinHint =
    order.deliverySecurityCode && !order.deliveryPinLocked
      ? `4-digit Handover PIN: ${order.deliverySecurityCode}`
      : order.deliveryPinLocked
      ? '4-digit PIN locked until station balance is paid'
      : '';
  const targetPhone = order.shippingAddress.phone || order.buyerPhone || buyer.phone;

  if (sendEmail && buyer.email) {
    entries.push(
      await sendMarketplaceEmail({
        userId: buyer.id,
        to: buyer.email,
        subject: `Order #${order.id} update: ${order.status}`,
        text: `Hi ${buyer.displayName},\n\nYour ecom Order #${order.id} (${order.trackingNumber}) is now: ${order.status}.\n${pickupCodeHint}\n${stationHint}\n${rider}\n${payLocHint}\n${pinHint}\n${order.dispatchInfo?.dispatchNote || ''}`,
        htmlBody: `
          <p>Hi <strong>${escapeHtml(buyer.displayName)}</strong>,</p>
          <p>Your ecom Order <strong>#${escapeHtml(order.id)}</strong> (<code>${escapeHtml(order.trackingNumber)}</code>) status is now: <strong>${escapeHtml(order.status)}</strong>.</p>
          ${order.pickupCode ? `<p><strong>Pickup Code:</strong> <code>${escapeHtml(order.pickupCode)}</code></p>` : ''}
          ${order.dispatchInfo?.dropOffStationName ? `<p><strong>Dropped at Station:</strong> ${escapeHtml(order.dispatchInfo.dropOffStationName)}</p>` : ''}
          ${stationHint ? `<p>${escapeHtml(stationHint)}</p>` : ''}
          ${rider ? `<p>${escapeHtml(rider)}</p>` : ''}
          ${payLocHint ? `<p><strong>Where to Pay:</strong> ${escapeHtml(order.paymentLocation || '')}</p>` : ''}
          ${order.deliverySecurityCode && !order.deliveryPinLocked ? `<p><strong>4-Digit Handover PIN:</strong> <code>${escapeHtml(order.deliverySecurityCode)}</code></p>` : ''}
          ${order.dispatchInfo?.dispatchNote ? `<p>Note: ${escapeHtml(order.dispatchInfo.dispatchNote)}</p>` : ''}
        `,
        event: 'order_dispatched',
      })
    );
  }

  if (sendPhone && targetPhone) {
    entries.push(
      await sendMarketplaceSms({
        userId: buyer.id,
        toPhone: targetPhone,
        subject: `Order #${order.id} Delivery Update SMS`,
        message: `ecom #${order.id} (${order.pickupCode || order.trackingNumber}): ${order.status}. ${stationHint || rider}. ${payLocHint ? `${payLocHint}. ` : ''}${pinHint}`,
        event: 'order_dispatched',
      })
    );
  }

  return entries;
}

export async function sendDeliveryReleasedNotifications(
  seller: UserPublic,
  order: Order
): Promise<EmailNotificationLogEntry[]> {
  const entries: EmailNotificationLogEntry[] = [];
  const { sendEmail, sendPhone } = resolveDesiredChannels(seller);
  const feePctLabel = formatTollFeePercent(order.tollFeeRate);
  const isDirectCashMeetup =
    order.paymentType === 'pay_on_delivery' && order.fulfillmentMethod === 'pickup';

  if (sendEmail && seller.email) {
    entries.push(
      await sendMarketplaceEmail({
        userId: seller.id,
        to: seller.email,
        subject: isDirectCashMeetup
          ? `Handover confirmed for Order #${order.id}`
          : `Payout released for Order #${order.id} — KSh ${order.sellerNetPayout.toLocaleString()}`,
        text: isDirectCashMeetup
          ? `Hi ${seller.displayName},\n\n${order.buyerName} confirmed meetup handover for Order #${order.id} (KSh ${order.total.toLocaleString()} collected directly at handover).`
          : `Hi ${seller.displayName},\n\n${order.buyerName} confirmed delivery for Order #${order.id}. Net payout of KSh ${order.sellerNetPayout.toLocaleString()} is now ready in My ecom Shop for withdrawal to your bank account (after ${feePctLabel} marketplace final fee of KSh ${order.tollFeeAmount.toLocaleString()}).`,
        htmlBody: isDirectCashMeetup
          ? `<p>Hi <strong>${escapeHtml(seller.displayName)}</strong>,</p><p><strong>${escapeHtml(order.buyerName)}</strong> confirmed meetup handover for Order <strong>#${escapeHtml(order.id)}</strong> (<strong>KSh ${order.total.toLocaleString()}</strong> collected directly at handover).</p>`
          : `<p>Hi <strong>${escapeHtml(seller.displayName)}</strong>,</p><p><strong>${escapeHtml(order.buyerName)}</strong> confirmed delivery for Order <strong>#${escapeHtml(order.id)}</strong>.</p><p><strong>KSh ${order.sellerNetPayout.toLocaleString()}</strong> is now ready in <strong>My ecom Shop</strong> for withdrawal to your bank account (after ${escapeHtml(feePctLabel)} marketplace final fee of KSh ${order.tollFeeAmount.toLocaleString()}).</p>`,
        event: 'delivery_released',
      })
    );
  }

  if (sendPhone && seller.phone) {
    entries.push(
      await sendMarketplaceSms({
        userId: seller.id,
        toPhone: seller.phone,
        subject: `Payout Released SMS #${order.id}`,
        message: `ecom Payout: KSh ${order.sellerNetPayout.toLocaleString()} ready in My ecom Shop for bank withdrawal (Order #${order.id}).`,
        event: 'delivery_released',
      })
    );
  }

  return entries;
}

export async function sendPodUnlockedPinNotifications(
  buyer: UserPublic,
  order: Order
): Promise<EmailNotificationLogEntry[]> {
  const entries: EmailNotificationLogEntry[] = [];
  if (!order.deliverySecurityCode || order.deliveryPinLocked) return entries;
  const { sendEmail, sendPhone } = resolveDesiredChannels(buyer, order.notificationChannel);
  const targetPhone = order.shippingAddress.phone || order.buyerPhone || buyer.phone;

  if (sendEmail && buyer.email) {
    entries.push(
      await sendMarketplaceEmail({
        userId: buyer.id,
        to: buyer.email,
        subject: `4-Digit Handover PIN unlocked for Order #${order.id}`,
        text: `Hi ${buyer.displayName},\n\nYour Pay on Delivery payment for Order #${order.id} is confirmed.\nYour 4-Digit Handover PIN is now unlocked: ${order.deliverySecurityCode}\n\nShow your Ownership Pass + National ID at ${order.pickupStationName || 'the Jumia station'} to claim your item.`,
        htmlBody: `
          <p>Hi <strong>${escapeHtml(buyer.displayName)}</strong>,</p>
          <p>Your payment for Order <strong>#${escapeHtml(order.id)}</strong> is confirmed. Your 4-Digit Handover PIN is now unlocked:</p>
          <div style="margin:12px 0;padding:12px 16px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;color:#1e3a8a;">
            <strong>4-Digit Handover PIN:</strong>
            <span style="font-size:20px;font-weight:800;letter-spacing:0.2em;margin-left:8px;">${escapeHtml(order.deliverySecurityCode)}</span>
          </div>
          <p>Show your Ownership Pass + National ID at the station to claim your item.</p>
        `,
        event: 'pod_pin_unlocked',
      })
    );
  }

  if (sendPhone && targetPhone) {
    entries.push(
      await sendMarketplaceSms({
        userId: buyer.id,
        toPhone: targetPhone,
        subject: `Handover PIN unlocked #${order.id}`,
        message: `ecom Order #${order.id}: Payment confirmed! Your 4-digit Handover PIN is ${order.deliverySecurityCode}. Show Ownership Pass + National ID at station.`,
        event: 'pod_pin_unlocked',
      })
    );
  }

  return entries;
}

export async function sendMpesaReceiptNotifications(
  user: UserPublic,
  payment: MpesaPaymentAttempt
): Promise<EmailNotificationLogEntry[]> {
  const entries: EmailNotificationLogEntry[] = [];
  const { sendEmail, sendPhone } = resolveDesiredChannels(user);
  const actionLabel =
    payment.purpose === 'pod_balance'
      ? `Pay on Delivery Balance${payment.orderId ? ` (#${payment.orderId})` : ''}`
      : `Order Checkout${payment.orderId ? ` (#${payment.orderId})` : ''}`;

  if (sendEmail && user.email) {
    entries.push(
      await sendMarketplaceEmail({
        userId: user.id,
        to: user.email,
        subject: `M-Pesa Receipt ${payment.mpesaReceiptNumber || payment.checkoutRequestId} — KSh ${payment.amount.toLocaleString()}`,
        text: `Hi ${user.displayName},\n\nYour M-Pesa payment of KSh ${payment.amount.toLocaleString()} from ${payment.phone} for ${actionLabel} succeeded.\nReceipt: ${payment.mpesaReceiptNumber || payment.checkoutRequestId}`,
        htmlBody: `
          <p>Hi <strong>${escapeHtml(user.displayName)}</strong>,</p>
          <p>Your M-Pesa payment succeeded:</p>
          <ul style="padding-left:18px;color:#334155;">
            <li><strong>Amount:</strong> KSh ${payment.amount.toLocaleString()}</li>
            <li><strong>Phone:</strong> ${escapeHtml(payment.phone)}</li>
            <li><strong>Purpose:</strong> ${escapeHtml(actionLabel)}</li>
            <li><strong>M-Pesa Receipt:</strong> <code>${escapeHtml(payment.mpesaReceiptNumber || payment.checkoutRequestId)}</code></li>
          </ul>
        `,
        event: 'mpesa_receipt',
      })
    );
  }

  if (sendPhone && (payment.phone || user.phone)) {
    entries.push(
      await sendMarketplaceSms({
        userId: user.id,
        toPhone: payment.phone || user.phone,
        subject: `M-Pesa Receipt SMS`,
        message: `ecom M-Pesa confirmed: KSh ${payment.amount.toLocaleString()} for ${actionLabel}. Receipt ${payment.mpesaReceiptNumber || payment.checkoutRequestId}.`,
        event: 'mpesa_receipt',
      })
    );
  }

  return entries;
}

export async function sendBankWithdrawalNotifications(
  seller: UserPublic,
  withdrawal: BankWithdrawal
): Promise<EmailNotificationLogEntry[]> {
  const entries: EmailNotificationLogEntry[] = [];
  const { sendEmail, sendPhone } = resolveDesiredChannels(seller);
  const targetEmail = seller.shopProfile?.shopEmail || seller.email;
  const targetPhone = seller.shopProfile?.shopPhone || seller.phone;

  if (sendEmail && targetEmail) {
    entries.push(
      await sendMarketplaceEmail({
        userId: seller.id,
        to: targetEmail,
        subject: `Bank Withdrawal Initiated — KSh ${withdrawal.amount.toLocaleString()} (${withdrawal.bankName})`,
        text: `Hi ${seller.displayName},\n\nYour payout withdrawal of KSh ${withdrawal.amount.toLocaleString()} has been sent to ${withdrawal.bankName} (Account ••••${withdrawal.accountLast4}, Holder: ${withdrawal.accountHolderName}).\nBank Reference: ${withdrawal.referenceCode}`,
        htmlBody: `
          <p>Hi <strong>${escapeHtml(seller.displayName)}</strong>,</p>
          <p>Your My ecom Shop bank withdrawal has been processed:</p>
          <ul style="padding-left:18px;color:#334155;">
            <li><strong>Amount Sent:</strong> KSh ${withdrawal.amount.toLocaleString()}</li>
            <li><strong>Destination Bank:</strong> ${escapeHtml(withdrawal.bankName)} (••••${escapeHtml(withdrawal.accountLast4)})</li>
            <li><strong>Account Holder:</strong> ${escapeHtml(withdrawal.accountHolderName)}</li>
            <li><strong>Transfer Reference:</strong> <code>${escapeHtml(withdrawal.referenceCode)}</code></li>
          </ul>
        `,
        event: 'payout_withdrawal',
      })
    );
  }

  if (sendPhone && targetPhone) {
    entries.push(
      await sendMarketplaceSms({
        userId: seller.id,
        toPhone: targetPhone,
        subject: `Bank Withdrawal ${withdrawal.id}`,
        message: `ecom Payout: KSh ${withdrawal.amount.toLocaleString()} sent to ${withdrawal.bankName} (••••${withdrawal.accountLast4}). Ref ${withdrawal.referenceCode}.`,
        event: 'payout_withdrawal',
      })
    );
  }

  return entries;
}

export async function sendTestNotifications(
  user: UserPublic,
  channel?: NotificationChannel
): Promise<EmailNotificationLogEntry[]> {
  const entries: EmailNotificationLogEntry[] = [];
  const { sendEmail, sendPhone } = resolveDesiredChannels(user, channel);

  if (sendEmail && user.email) {
    entries.push(
      await sendMarketplaceEmail({
        userId: user.id,
        to: user.email,
        subject: 'ecom Order & Delivery Alerts Test',
        text: `Hi ${user.displayName},\n\nThis is a live test email from ecom confirming your order & delivery email notifications are active.`,
        htmlBody: `
          <p>Hi <strong>${escapeHtml(user.displayName)}</strong>,</p>
          <p>Your <strong>ecom</strong> email notifications are active and delivering to <strong>${escapeHtml(user.email)}</strong>.</p>
        `,
        event: 'test',
      })
    );
  }

  if (sendPhone) {
    entries.push(
      await sendMarketplaceSms({
        userId: user.id,
        toPhone: user.phone,
        subject: 'ecom Phone SMS Alerts Test',
        message: `Hi ${user.displayName}, your ecom phone SMS order & delivery notifications are active.`,
        event: 'test',
      })
    );
  }

  return entries;
}

export async function sendSupportTicketNotifications(
  ticket: SupportTicket,
  user?: UserPublic
): Promise<EmailNotificationLogEntry[]> {
  const entries: EmailNotificationLogEntry[] = [];
  const logOwnerId = user?.id || ticket.userId || 'guest';

  // 1. Dispatch to official Customer Care inbox (polymind1234@gmail.com)
  entries.push(
    await sendMarketplaceEmail({
      userId: logOwnerId,
      to: CUSTOMER_CARE_EMAIL,
      subject: `[ecom Care #${ticket.id}] ${ticket.category.replace(/_/g, ' ').toUpperCase()}: ${ticket.subject}`,
      text: `Ticket ID: ${ticket.id}\nFrom: ${ticket.name} (${ticket.email})\nPhone: ${ticket.phone || 'Not provided'}\nOrder Ref: ${ticket.orderId || 'N/A'}\nCategory: ${ticket.category}\n\nMessage:\n${ticket.message}`,
      htmlBody: `
        <p>New Customer Care ticket submitted on <strong>ecom</strong>:</p>
        <ul style="padding-left:18px;color:#334155;">
          <li><strong>Ticket ID:</strong> <code>${escapeHtml(ticket.id)}</code></li>
          <li><strong>Customer:</strong> ${escapeHtml(ticket.name)} (${escapeHtml(ticket.email)})</li>
          <li><strong>Phone:</strong> ${escapeHtml(ticket.phone || 'Not provided')}</li>
          <li><strong>Order Reference:</strong> ${escapeHtml(ticket.orderId || 'N/A')}</li>
          <li><strong>Topic:</strong> ${escapeHtml(ticket.category)}</li>
        </ul>
        <p><strong>Message:</strong></p>
        <p style="background:#f8fafc;padding:12px;border-radius:8px;border:1px solid #e2e8f0;">${escapeHtml(ticket.message)}</p>
      `,
      event: 'support_ticket',
    })
  );

  // 2. Confirmation email to customer
  if (ticket.email) {
    entries.push(
      await sendMarketplaceEmail({
        userId: logOwnerId,
        to: ticket.email,
        subject: `We received your ecom Care request #${ticket.id}`,
        text: `Hi ${ticket.name},\n\nThank you for contacting ecom Customer Care (${CUSTOMER_CARE_EMAIL}).\nReference: ${ticket.id}\nSubject: ${ticket.subject}\n\nOur support team will reply to you shortly.`,
        htmlBody: `
          <p>Hi <strong>${escapeHtml(ticket.name)}</strong>,</p>
          <p>We received your support request (Reference: <strong>#${escapeHtml(ticket.id)}</strong>).</p>
          <p><strong>Subject:</strong> ${escapeHtml(ticket.subject)}</p>
          <p>You can also reply directly to <a href="mailto:${CUSTOMER_CARE_EMAIL}">${CUSTOMER_CARE_EMAIL}</a> quoting <strong>#${escapeHtml(ticket.id)}</strong>.</p>
        `,
        event: 'support_ticket',
      })
    );
  }

  return entries;
}

export async function sendDeveloperReminderNotifications(
  user: UserPublic,
  params: {
    title: string;
    message: string;
    channel?: NotificationChannel;
  }
): Promise<EmailNotificationLogEntry[]> {
  const entries: EmailNotificationLogEntry[] = [];
  const { sendEmail, sendPhone } = resolveDesiredChannels(user, params.channel);
  const safeName = escapeHtml(user.displayName);
  const safeTitle = escapeHtml(params.title);
  const safeMsg = escapeHtml(params.message).replace(/\n/g, '<br/>');

  if (sendEmail && user.email) {
    entries.push(
      await sendMarketplaceEmail({
        userId: user.id,
        to: user.email,
        subject: params.title.slice(0, 140),
        text: `Hi ${user.displayName},\n\n${params.message}\n\nOpen ecom to check new arrivals, orders, and messages.\n\nSupport: ${CUSTOMER_CARE_EMAIL}`,
        htmlBody: `
          <p>Hi <strong>${safeName}</strong>,</p>
          <p style="font-size:15px;font-weight:700;color:#0f172a;">${safeTitle}</p>
          <div style="margin:12px 0;padding:14px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;color:#334155;">
            ${safeMsg}
          </div>
          <p style="font-size:12px;color:#64748b;">Need help? Contact <a href="mailto:${CUSTOMER_CARE_EMAIL}">${CUSTOMER_CARE_EMAIL}</a>.</p>
        `,
        event: 'developer_reminder',
      })
    );
  }

  if (sendPhone && user.phone) {
    entries.push(
      await sendMarketplaceSms({
        userId: user.id,
        toPhone: user.phone,
        subject: `Reminder: ${params.title.slice(0, 80)}`,
        message: `ecom reminder for ${user.displayName}: ${params.title} — ${params.message}`.slice(
          0,
          300
        ),
        event: 'developer_reminder',
      })
    );
  }

  return entries;
}

export async function sendWebPushNotifications(params: {
  subscriptions: StoredPushSubscription[];
  vapid: { publicKey: string; privateKey: string; subject: string };
  payload: {
    title: string;
    body: string;
    url?: string;
    tag?: string;
    icon?: string;
  };
  onExpiredEndpoint?: (endpoint: string) => void;
}): Promise<{ delivered: number; failed: number; expired: string[] }> {
  if (!params.subscriptions.length || !params.vapid.publicKey || !params.vapid.privateKey) {
    return { delivered: 0, failed: 0, expired: [] };
  }

  let delivered = 0;
  let failed = 0;
  const expired: string[] = [];

  const bodyJson = JSON.stringify({
    title: params.payload.title,
    body: params.payload.body,
    url: params.payload.url || '/',
    tag: params.payload.tag || 'ecom-update',
    icon: params.payload.icon || '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
  });

  for (const sub of params.subscriptions) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          expirationTime: sub.expirationTime ?? null,
          keys: {
            p256dh: sub.keys.p256dh,
            auth: sub.keys.auth,
          },
        },
        bodyJson,
        {
          vapidDetails: {
            subject: params.vapid.subject || `mailto:${CUSTOMER_CARE_EMAIL}`,
            publicKey: params.vapid.publicKey,
            privateKey: params.vapid.privateKey,
          },
          TTL: 60 * 60 * 12,
        }
      );
      delivered += 1;
    } catch (err) {
      const statusCode = (err as { statusCode?: number })?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        expired.push(sub.endpoint);
        params.onExpiredEndpoint?.(sub.endpoint);
      } else {
        failed += 1;
      }
    }
  }

  return { delivered, failed, expired };
}

