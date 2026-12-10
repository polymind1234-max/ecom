export interface ClientSafetyCheckResult {
  hasWarning: boolean;
  shouldBlockOnSend: boolean;
  reasons: string[];
}

const HIGH_RISK_PATTERNS: { pattern: RegExp; reason: string; block: boolean }[] = [
  {
    pattern: /\b(bit\.ly|tinyurl\.com|cutt\.ly|rb\.gy|goo\.gl|t\.me)\/\S+/i,
    reason: 'Shortened or external chat links are blocked to prevent phishing.',
    block: true,
  },
  {
    pattern: /https?:\/\/\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?/i,
    reason: 'Direct IP links are blocked for buyer safety.',
    block: true,
  },
  {
    pattern: /\b(send|share|give|tell)\b.{0,30}\b(4[- ]?digit|handover|secret|mpesa|m-pesa)\s*pin\b/i,
    reason: 'Never ask for or share a 4-digit Handover PIN or M-Pesa PIN in chat.',
    block: true,
  },
  {
    pattern: /\b[A-Z0-9]{8,12}\s+confirmed\.?\s*you\s+have\s+received\s+(ksh|kes)/i,
    reason: 'Pasting raw M-Pesa SMS confirmation text is blocked to stop fake-receipt scams.',
    block: true,
  },
  {
    pattern:
      /\b(pay outside (?:the )?(?:app|escrow|ecom)|avoid escrow|skip escrow|pay directly to my (?:personal )?(?:number|till|paybill)|send (?:a )?deposit first)\b/i,
    reason: 'Off-platform payment requests leave you unprotected. Always pay through ecom Escrow.',
    block: true,
  },
  {
    pattern: /\b(wa\.me\/|chat\.whatsapp\.com\/|whatsapp me|dm me on whatsapp|text me on telegram)\b/i,
    reason: 'Keep chats and payments inside ecom so your Ownership Pass and Escrow stay valid.',
    block: false,
  },
  {
    pattern: /\b(double your money|crypto airdrop|guaranteed returns|wire via western union)\b/i,
    reason: 'This looks like a common scam phrase. Keep deals strictly inside ecom.',
    block: true,
  },
];

export function checkMessageSafetyWarning(text: string): ClientSafetyCheckResult {
  const normalized = (text || '').trim();
  if (!normalized) {
    return { hasWarning: false, shouldBlockOnSend: false, reasons: [] };
  }
  const reasons: string[] = [];
  let shouldBlockOnSend = false;

  for (const rule of HIGH_RISK_PATTERNS) {
    if (rule.pattern.test(normalized)) {
      reasons.push(rule.reason);
      if (rule.block) shouldBlockOnSend = true;
    }
  }

  return {
    hasWarning: reasons.length > 0,
    shouldBlockOnSend,
    reasons,
  };
}
