import type { CategoryId, Listing, ShopProfile, UserPublic } from '../types';
import { getListingPromoPrice } from './promotions.ts';

export interface CassiniScoreBreakdown {
  totalScore: number;
  seoHealthScore: number; // 0-100 deterministic listing quality score
  relevanceScore: number;
  listingQualityScore: number;
  conversionScore: number;
  sellerTrustScore: number;
  freshnessScore: number;
  promoBoostScore: number;
  matchTier?: 'exact' | 'synonym' | 'fuzzy' | 'partial' | 'browse';
  optimizationTips: string[];
}

export type CassiniMatchTier = 'exact' | 'synonym' | 'fuzzy' | 'partial' | 'none';

export interface CassiniMatchResult {
  matched: boolean;
  matchTier: CassiniMatchTier;
  matchedTokens: number;
  totalTokens: number;
  exactHits: number;
  synonymHits: number;
  fuzzyHits: number;
}

const CASSINI_SYNONYM_GROUPS: string[][] = [
  ['phone', 'smartphone', 'mobile', 'cellphone', 'handset', 'iphone', 'android', 'galaxy', 'pixel'],
  ['laptop', 'notebook', 'macbook', 'ultrabook', 'chromebook', 'computer', 'pc'],
  ['tablet', 'ipad', 'tab'],
  ['watch', 'timepiece', 'chronograph', 'wristwatch', 'smartwatch', 'rolex', 'seiko', 'casio'],
  ['camera', 'dslr', 'mirrorless', 'lens', 'camcorder', 'leica', 'canon', 'nikon', 'sony'],
  ['headphones', 'earphones', 'earbuds', 'airpods', 'headset', 'audio', 'speaker', 'speakers'],
  ['sneakers', 'shoes', 'trainers', 'kicks', 'footwear', 'boots', 'jordan', 'nike', 'adidas'],
  ['bag', 'handbag', 'backpack', 'tote', 'luggage', 'suitcase', 'purse', 'satchel'],
  ['tv', 'television', 'monitor', 'display', 'screen', 'oled', 'qled'],
  ['sofa', 'couch', 'chair', 'table', 'desk', 'furniture', 'lamp', 'decor'],
  ['drill', 'wrench', 'saw', 'grinder', 'toolbox', 'tools', 'hardware', 'bosch', 'makita'],
  ['bike', 'bicycle', 'cycling', 'mtb', 'helmet', 'scooter', 'motorbike', 'motorcycle'],
  ['book', 'textbook', 'novel', 'hardcover', 'paperback', 'manga', 'edition'],
  ['skincare', 'serum', 'perfume', 'fragrance', 'cosmetics', 'beauty', 'grooming', 'salon'],
  ['guitar', 'piano', 'keyboard', 'synth', 'synthesizer', 'drum', 'instrument', 'amp'],
  ['console', 'playstation', 'ps5', 'xbox', 'nintendo', 'switch', 'gaming', 'controller'],
  ['stroller', 'crib', 'toy', 'baby', 'kids', 'toddler'],
  ['espresso', 'coffee', 'blender', 'kettle', 'microwave', 'fridge', 'appliance', 'kitchen'],
];

const SYNONYM_MAP: Map<string, string[]> = (() => {
  const map = new Map<string, string[]>();
  for (const group of CASSINI_SYNONYM_GROUPS) {
    for (const term of group) {
      map.set(
        term,
        group.filter((g) => g !== term)
      );
    }
  }
  return map;
})();

const CATEGORY_INTENT_KEYWORDS: Array<{ category: Exclude<CategoryId, 'all'>; keywords: string[] }> = [
  { category: 'phones', keywords: ['iphone', 'samsung', 'pixel', 'smartphone', 'phone', 'ipad', 'tablet', 'xiaomi', 'tecno'] },
  { category: 'computing', keywords: ['macbook', 'laptop', 'thinkpad', 'ssd', 'ram', 'gpu', 'rtx', 'monitor', 'keyboard', 'desktop', 'ps5', 'xbox'] },
  { category: 'cameras', keywords: ['camera', 'leica', 'canon', 'nikon', 'sony', 'lens', 'tripod', 'dslr', 'mirrorless', 'fujifilm'] },
  { category: 'watches', keywords: ['watch', 'chronograph', 'rolex', 'omega', 'seiko', 'tissot', 'casio', 'timepiece'] },
  { category: 'bags', keywords: ['sneaker', 'sneakers', 'shoes', 'jordan', 'nike', 'adidas', 'bag', 'handbag', 'backpack', 'leather', 'jacket'] },
  { category: 'beauty', keywords: ['serum', 'perfume', 'fragrance', 'skincare', 'dryer', 'cream', 'cosmetic', 'beauty'] },
  { category: 'furniture', keywords: ['sofa', 'chair', 'desk', 'espresso', 'blender', 'kitchen', 'purifier', 'lamp', 'appliance', 'table'] },
  { category: 'kids', keywords: ['stroller', 'crib', 'lego', 'baby', 'kids', 'toy', 'toys'] },
  { category: 'instruments', keywords: ['guitar', 'synth', 'synthesizer', 'keyboard', 'piano', 'drum', 'fender', 'roland', 'microphone'] },
  { category: 'books', keywords: ['book', 'textbook', 'novel', 'hardcover', 'edition', 'bible', 'calculus'] },
  { category: 'sports', keywords: ['bicycle', 'bike', 'dumbbell', 'treadmill', 'camping', 'tent', 'gym', 'fitness', 'football'] },
  { category: 'tools', keywords: ['drill', 'makita', 'dewalt', 'bosch', 'wrench', 'saw', 'welder', 'multimeter', 'toolbox'] },
  { category: 'motors', keywords: ['helmet', 'tyre', 'tire', 'brake', 'car', 'motorcycle', 'dashcam', 'obd', 'alloy'] },
  { category: 'electronics', keywords: ['headphones', 'speaker', 'bluetooth', 'tv', 'television', 'amplifier', 'turntable', 'earbuds', 'bose'] },
  { category: 'collectibles', keywords: ['vintage', 'antique', 'coin', 'vinyl', 'stamp', 'figurine', 'limited', 'signed'] },
];

export function normalizeSearchText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeQuery(raw: string): string[] {
  const normalized = normalizeSearchText(raw);
  if (!normalized) return [];
  const rawTokens = normalized.split(' ').filter(Boolean);
  // Also split alpha-digit boundaries like "iphone15" -> ["iphone15", "iphone", "15"] when single token
  const expanded: string[] = [];
  for (const tok of rawTokens) {
    expanded.push(tok);
    const alphaNum = /^([a-z]{3,})(\d+)$/.exec(tok);
    if (alphaNum) {
      expanded.push(alphaNum[1], alphaNum[2]);
    }
  }
  return Array.from(new Set(expanded)).slice(0, 12);
}

function stemToken(token: string): string {
  if (token.length >= 5 && token.endsWith('ies')) {
    return `${token.slice(0, -3)}y`;
  }
  if (token.length >= 4 && token.endsWith('es') && !token.endsWith('ses')) {
    return token.slice(0, -2);
  }
  if (token.length >= 4 && token.endsWith('s') && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

export function levenshteinDistance(a: string, b: string, maxLimit = 2): number {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxLimit) return maxLimit + 1;
  if (a === b) return 0;

  let prev = new Array<number>(lenB + 1);
  let curr = new Array<number>(lenB + 1);
  for (let j = 0; j <= lenB; j += 1) prev[j] = j;

  for (let i = 1; i <= lenA; i += 1) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lenB; j += 1) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxLimit) return maxLimit + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lenB];
}

function tokenMatchesExactOrStem(text: string, token: string): boolean {
  if (!text || !token) return false;
  if (text.includes(token)) return true;
  const stemmed = stemToken(token);
  if (stemmed !== token && text.includes(stemmed)) return true;
  return false;
}

function isFuzzyMatchInWords(words: string[], token: string): boolean {
  if (token.length < 4) return false;
  const maxEdits = token.length >= 7 ? 2 : 1;
  const stemmed = stemToken(token);
  for (const w of words) {
    if (w.length < 3) continue;
    if (w.startsWith(stemmed) || (stemmed.length >= 4 && stemmed.startsWith(w))) {
      return true;
    }
    if (levenshteinDistance(token, w, maxEdits) <= maxEdits) {
      return true;
    }
  }
  return false;
}

export function inferQueryCategoryBoost(rawQuery: string): Set<Exclude<CategoryId, 'all'>> {
  const tokens = tokenizeQuery(rawQuery);
  const boosted = new Set<Exclude<CategoryId, 'all'>>();
  for (const tok of tokens) {
    const stemmed = stemToken(tok);
    for (const entry of CATEGORY_INTENT_KEYWORDS) {
      if (entry.keywords.includes(tok) || entry.keywords.includes(stemmed)) {
        boosted.add(entry.category);
      }
    }
  }
  return boosted;
}

export function buildCassiniSearchText(listing: Listing, shopProfile?: ShopProfile): string {
  const parts = [
    listing.title,
    listing.subtitle,
    listing.description,
    listing.category,
    listing.condition,
    listing.itemCode || '',
    listing.identifiers?.mpn || '',
    listing.identifiers?.upc || '',
    listing.identifiers?.ean || '',
    listing.identifiers?.isbn || '',
    listing.sellerName,
    shopProfile?.shopName || listing.sellerShopName || '',
    shopProfile?.shopSlug || '',
    shopProfile?.shopTagline || listing.sellerShopTagline || '',
    listing.pickupCity || '',
    listing.location || '',
    ...Object.entries(listing.specifics || {}).flatMap(([k, v]) => [k, v]),
    ...(listing.choices || []).flatMap((c) => [c.name, ...c.options]),
  ];
  return normalizeSearchText(parts.join(' '));
}

export function matchesCassiniQuery(
  listing: Listing,
  sellerShop: UserPublic | null | undefined,
  rawQuery: string,
  allowPartialFallback = false
): CassiniMatchResult {
  const tokens = tokenizeQuery(rawQuery);
  if (tokens.length === 0) {
    return {
      matched: true,
      matchTier: 'exact',
      matchedTokens: 0,
      totalTokens: 0,
      exactHits: 0,
      synonymHits: 0,
      fuzzyHits: 0,
    };
  }

  const hay = buildCassiniSearchText(listing, sellerShop?.shopProfile);
  const words = hay.split(' ').filter(Boolean);

  let exactHits = 0;
  let synonymHits = 0;
  let fuzzyHits = 0;

  for (const tok of tokens) {
    if (tokenMatchesExactOrStem(hay, tok)) {
      exactHits += 1;
      continue;
    }
    const synonyms = SYNONYM_MAP.get(tok) || SYNONYM_MAP.get(stemToken(tok)) || [];
    if (synonyms.some((syn) => tokenMatchesExactOrStem(hay, syn))) {
      synonymHits += 1;
      continue;
    }
    if (isFuzzyMatchInWords(words, tok)) {
      fuzzyHits += 1;
    }
  }

  const matchedTokens = exactHits + synonymHits + fuzzyHits;
  const fullMatch = matchedTokens === tokens.length;
  const minPartial = Math.max(1, Math.ceil(tokens.length * 0.5));
  const partialMatch = allowPartialFallback && matchedTokens >= minPartial;

  let matchTier: CassiniMatchTier = 'none';
  if (fullMatch) {
    if (fuzzyHits > 0) matchTier = 'fuzzy';
    else if (synonymHits > 0) matchTier = 'synonym';
    else matchTier = 'exact';
  } else if (partialMatch) {
    matchTier = 'partial';
  }

  return {
    matched: fullMatch || partialMatch,
    matchTier,
    matchedTokens,
    totalTokens: tokens.length,
    exactHits,
    synonymHits,
    fuzzyHits,
  };
}

export function analyzeCassiniSeoHealth(listing: Listing, sellerShop?: UserPublic | null): {
  seoHealthScore: number;
  optimizationTips: string[];
} {
  let score = 0;
  const tips: string[] = [];

  // 1. Title completeness (up to 20 pts)
  const titleLen = (listing.title || '').trim().length;
  if (titleLen >= 35 && titleLen <= 120) {
    score += 20;
  } else if (titleLen >= 18) {
    score += 13;
    tips.push('Expand title with Brand, Model & key specs (35+ chars)');
  } else {
    score += 5;
    tips.push('Write a descriptive 35+ character keyword-rich title');
  }

  // 2. Photos depth (up to 24 pts)
  const photoCount = Array.isArray(listing.images) ? listing.images.filter(Boolean).length : 0;
  if (photoCount >= 4) {
    score += 24;
  } else if (photoCount >= 2) {
    score += 15;
    tips.push(`Add ${4 - photoCount} more clear photos for full Cassini photo score`);
  } else if (photoCount === 1) {
    score += 8;
    tips.push('Add at least 3–4 multi-angle photos (+16 Cassini pts)');
  } else {
    tips.push('Upload real product photos to appear prominently in Best Match');
  }

  // 3. Video tour (up to 10 pts)
  if (listing.videoUrl) {
    score += 10;
  } else {
    tips.push('Attach a short video walk-around (+10 pts & higher buyer conversion)');
  }

  // 4. Item specifics & identifiers (up to 20 pts)
  const specEntries = Object.entries(listing.specifics || {}).filter(
    ([k, v]) => k.trim().length > 0 && String(v).trim().length > 0
  );
  if (specEntries.length >= 4) {
    score += 16;
  } else if (specEntries.length >= 2) {
    score += 10;
    tips.push('Add 2+ more Item Specifics (e.g. Brand, Color, Storage, Condition notes)');
  } else {
    score += 4;
    tips.push('Fill Brand, Model & key Item Specifics (+12 pts)');
  }
  if (listing.itemCode || listing.identifiers?.mpn || listing.identifiers?.upc) {
    score += 4;
  }

  // 5. Description depth (up to 12 pts)
  const descLen = (listing.description || '').trim().length;
  if (descLen >= 120) {
    score += 12;
  } else if (descLen >= 50) {
    score += 7;
    tips.push('Expand description with testing & accessories details (120+ chars)');
  } else {
    score += 3;
    tips.push('Write a thorough description covering condition & what is included');
  }

  // 6. Shipping, Returns & Merchandising signals (up to 14 pts)
  if (listing.shippingCost === 0 || (listing.deliveryMethods || []).includes('pickup_station')) {
    score += 6;
  } else {
    tips.push('Enable Free Shipping or Pick-up Station delivery to boost conversion');
  }
  if ((listing.returnsPolicy || '').trim().length >= 8) {
    score += 4;
  }
  if (listing.storeCategoryId) {
    score += 4;
  } else if ((sellerShop?.shopProfile?.storeCategories || []).length > 0) {
    tips.push('Assign this listing to a Store Category to improve storefront discovery');
  }

  return {
    seoHealthScore: Math.max(0, Math.min(100, Math.round(score))),
    optimizationTips: tips.slice(0, 4),
  };
}

/**
 * eBay Cassini-inspired Multi-Signal Ranking Score.
 * Balances Query Relevance (exact phrase/title/specs/SKU, synonyms & typo recovery),
 * Listing Quality & Completeness, Conversion Velocity (sold count, bids, watchers),
 * Delivery & Price Competitiveness, Seller Trust & Storefront Standing,
 * Freshness / Auction Urgency, and a bounded Fair Promoted / Markdown Boost.
 */
export function scoreCassiniListing(
  listing: Listing,
  sellerShop: UserPublic | null | undefined,
  rawQuery = '',
  now = Date.now()
): CassiniScoreBreakdown {
  const tokens = tokenizeQuery(rawQuery);
  const cleanPhrase = normalizeSearchText(rawQuery);
  const titleNorm = normalizeSearchText(listing.title || '');
  const subtitleNorm = normalizeSearchText(listing.subtitle || '');
  const descNorm = normalizeSearchText(listing.description || '');
  const shopNameNorm = normalizeSearchText(
    sellerShop?.shopProfile?.shopName ||
      listing.sellerShopName ||
      listing.sellerName ||
      ''
  );
  const specsNorm = normalizeSearchText(
    Object.entries(listing.specifics || {})
      .flatMap(([k, v]) => [k, v])
      .join(' ')
  );
  const codeNorm = normalizeSearchText(
    [
      listing.itemCode || '',
      listing.identifiers?.mpn || '',
      listing.identifiers?.upc || '',
      listing.identifiers?.ean || '',
      listing.identifiers?.isbn || '',
    ].join(' ')
  );
  const catNorm = normalizeSearchText(listing.category || '');
  const titleWords = titleNorm.split(' ').filter(Boolean);
  const categoryIntentBoosts = inferQueryCategoryBoost(rawQuery);

  let relevanceScore = 0;
  let matchTier: CassiniScoreBreakdown['matchTier'] = 'browse';

  if (tokens.length > 0) {
    if (cleanPhrase.length >= 3 && titleNorm.includes(cleanPhrase)) {
      relevanceScore += 30;
    }
    if (cleanPhrase.length >= 3 && titleNorm.startsWith(cleanPhrase)) {
      relevanceScore += 12;
    }
    let matchedInTitle = 0;
    let exactTokenMatches = 0;
    let synTokenMatches = 0;
    let fuzzyTokenMatches = 0;

    for (const tok of tokens) {
      let tokHit = false;
      if (tokenMatchesExactOrStem(titleNorm, tok)) {
        relevanceScore += 17;
        matchedInTitle += 1;
        exactTokenMatches += 1;
        tokHit = true;
      }
      if (tokenMatchesExactOrStem(specsNorm, tok)) {
        relevanceScore += 9;
        tokHit = true;
      }
      if (codeNorm.includes(tok)) {
        relevanceScore += 19;
        tokHit = true;
      }
      if (tokenMatchesExactOrStem(subtitleNorm, tok)) {
        relevanceScore += 6;
        tokHit = true;
      }
      if (tokenMatchesExactOrStem(catNorm, tok)) {
        relevanceScore += 5;
        tokHit = true;
      }
      if (tokenMatchesExactOrStem(shopNameNorm, tok)) {
        relevanceScore += 5;
        tokHit = true;
      }
      if (tokenMatchesExactOrStem(descNorm, tok)) {
        relevanceScore += 3;
        tokHit = true;
      }

      if (!tokHit) {
        const syns = SYNONYM_MAP.get(tok) || SYNONYM_MAP.get(stemToken(tok)) || [];
        if (syns.some((s) => tokenMatchesExactOrStem(titleNorm, s))) {
          relevanceScore += 10;
          synTokenMatches += 1;
          tokHit = true;
        } else if (syns.some((s) => tokenMatchesExactOrStem(`${specsNorm} ${catNorm} ${descNorm}`, s))) {
          relevanceScore += 6;
          synTokenMatches += 1;
          tokHit = true;
        }
      }

      if (!tokHit && isFuzzyMatchInWords(titleWords, tok)) {
        relevanceScore += 7;
        fuzzyTokenMatches += 1;
      }
    }

    if (matchedInTitle === tokens.length) {
      relevanceScore += 12;
    }
    if (categoryIntentBoosts.has(listing.category)) {
      relevanceScore += 7;
    }

    if (exactTokenMatches === tokens.length) matchTier = 'exact';
    else if (synTokenMatches > 0) matchTier = 'synonym';
    else if (fuzzyTokenMatches > 0) matchTier = 'fuzzy';
    else matchTier = 'partial';

    relevanceScore = Math.min(92, relevanceScore);
  } else {
    relevanceScore = 15;
  }

  const { seoHealthScore, optimizationTips } = analyzeCassiniSeoHealth(listing, sellerShop);
  const listingQualityScore = Number(((seoHealthScore / 100) * 26).toFixed(2));

  // Conversion velocity (sold count, live bids, watcher demand, accept offers, competitive shipping)
  const soldSignal = Math.min(14, Math.log2(1 + (listing.soldCount || 0)) * 4.5);
  const bidSignal = Math.min(8, Math.log2(1 + (listing.bidCount || 0)) * 3);
  const watchSignal = Math.min(6, Math.log2(1 + (listing.watcherIds?.length || 0)) * 2.5);
  const offerSignal = listing.acceptsOffers ? 1.5 : 0;
  const shippingSignal =
    listing.shippingCost === 0 ? 3 : (listing.deliveryMethods || []).includes('pickup_station') ? 1.5 : 0;
  const stockPenalty = listing.stock <= 0 && listing.status === 'active' ? -15 : 0;
  const conversionScore = Number(
    Math.max(0, soldSignal + bidSignal + watchSignal + offerSignal + shippingSignal + stockPenalty).toFixed(2)
  );

  // Seller trust & Storefront completeness
  const posPct = sellerShop?.positivePercent ?? listing.sellerFeedbackPercent ?? 100;
  const fbCount = sellerShop?.feedbackScore ?? listing.sellerFeedbackCount ?? 0;
  const trustPctScore = Math.max(0, (posPct - 85) * 0.65);
  const volumeScore = Math.min(6, Math.log2(1 + fbCount) * 1.4);
  const storefrontConfiguredBoost =
    sellerShop?.shopProfile?.bannerUrl ||
    sellerShop?.shopProfile?.bannerPreset ||
    (sellerShop?.shopProfile?.storeCategories?.length || 0) > 0
      ? 2.5
      : 0;
  const sellerTrustScore = Number((trustPctScore + volumeScore + storefrontConfiguredBoost).toFixed(2));

  // Freshness & auction urgency
  const ageHours = Math.max(0, (now - (listing.createdAt || now)) / 3600000);
  const recencyPts = Math.max(0, 7 - Math.min(7, ageHours / 36));
  const msLeft = (listing.endsAt || now) - now;
  const endingSoonPts =
    listing.format !== 'buy_it_now' && msLeft > 0 && msLeft < 24 * 3600 * 1000
      ? 6 * (1 - msLeft / (24 * 3600 * 1000))
      : 0;
  const freshnessScore = Number((recencyPts + endingSoonPts).toFixed(2));

  // Fair Cassini Promoted Listing & Active Markdown Boost (never overrides irrelevance)
  let promoBoostScore = 0;
  if (tokens.length === 0 || relevanceScore >= 14) {
    if (listing.isPromoted) {
      const rate = Math.max(2, Math.min(15, Number(listing.promotedAdRate) || 5));
      promoBoostScore += Math.min(12, 4 + rate * 0.65);
    }
    const promo = getListingPromoPrice(listing, sellerShop, now);
    if (promo.markdownPercent > 0) {
      promoBoostScore += Math.min(5, 2 + promo.markdownPercent * 0.08);
    }
  }
  promoBoostScore = Number(promoBoostScore.toFixed(2));

  const totalScore = Number(
    (
      relevanceScore +
      listingQualityScore +
      conversionScore +
      sellerTrustScore +
      freshnessScore +
      promoBoostScore
    ).toFixed(2)
  );

  return {
    totalScore,
    seoHealthScore,
    relevanceScore,
    listingQualityScore,
    conversionScore,
    sellerTrustScore,
    freshnessScore,
    promoBoostScore,
    matchTier,
    optimizationTips,
  };
}

export function rankListingsCassini(
  listings: Listing[],
  shopsById: Record<string, UserPublic> | undefined,
  query = '',
  now = Date.now()
): Listing[] {
  const scored = listings.map((listing) => {
    const shop =
      shopsById?.[listing.sellerId] ||
      (listing.sellerFirebaseUid ? shopsById?.[listing.sellerFirebaseUid] : undefined);
    const breakdown = scoreCassiniListing(listing, shop, query, now);
    return { listing, score: breakdown.totalScore };
  });
  scored.sort(
    (a, b) => b.score - a.score || (b.listing.createdAt || 0) - (a.listing.createdAt || 0)
  );
  return scored.map((s) => s.listing);
}

export function filterAndRankListingsCassini(
  listings: Listing[],
  shopsById: Record<string, UserPublic> | undefined,
  rawQuery: string,
  now = Date.now()
): { items: Listing[]; relaxedMatch: boolean } {
  const tokens = tokenizeQuery(rawQuery);
  const active = listings.filter((l) => l.status === 'active');
  if (tokens.length === 0) {
    return { items: rankListingsCassini(active, shopsById, '', now), relaxedMatch: false };
  }

  const strictMatched: Array<{ listing: Listing; score: number }> = [];
  for (const item of active) {
    const shop =
      shopsById?.[item.sellerId] ||
      (item.sellerFirebaseUid ? shopsById?.[item.sellerFirebaseUid] : undefined);
    const m = matchesCassiniQuery(item, shop, rawQuery, false);
    if (m.matched) {
      const score = scoreCassiniListing(item, shop, rawQuery, now).totalScore;
      strictMatched.push({ listing: { ...item, cassiniScore: score }, score });
    }
  }

  if (strictMatched.length > 0) {
    strictMatched.sort(
      (a, b) => b.score - a.score || (b.listing.createdAt || 0) - (a.listing.createdAt || 0)
    );
    return { items: strictMatched.map((s) => s.listing), relaxedMatch: false };
  }

  const partialMatched: Array<{ listing: Listing; score: number }> = [];
  for (const item of active) {
    const shop =
      shopsById?.[item.sellerId] ||
      (item.sellerFirebaseUid ? shopsById?.[item.sellerFirebaseUid] : undefined);
    const m = matchesCassiniQuery(item, shop, rawQuery, true);
    if (m.matched) {
      const score = scoreCassiniListing(item, shop, rawQuery, now).totalScore;
      partialMatched.push({ listing: { ...item, cassiniScore: score }, score });
    }
  }
  partialMatched.sort(
    (a, b) => b.score - a.score || (b.listing.createdAt || 0) - (a.listing.createdAt || 0)
  );
  return { items: partialMatched.map((s) => s.listing), relaxedMatch: partialMatched.length > 0 };
}

export function findMatchingShops(
  shops: UserPublic[],
  rawQuery: string
): UserPublic[] {
  const tokens = tokenizeQuery(rawQuery);
  if (tokens.length === 0) return [];
  const scored = shops
    .map((shop) => {
      const sp = shop.shopProfile;
      const hay = normalizeSearchText(
        [
          sp?.shopName || shop.displayName,
          sp?.shopSlug || '',
          sp?.shopTagline || '',
          sp?.heroHeadline || '',
          sp?.shopAddress || shop.location || '',
          ...(sp?.storeCategories || []).map((c) => c.name),
        ].join(' ')
      );
      const words = hay.split(' ').filter(Boolean);
      const nameNorm = normalizeSearchText(sp?.shopName || shop.displayName);
      let score = 0;
      for (const tok of tokens) {
        if (nameNorm.includes(tok)) score += 10;
        else if (hay.includes(tok)) score += 5;
        else if (isFuzzyMatchInWords(words, tok)) score += 4;
      }
      if (sp?.bannerUrl || sp?.bannerPreset) score += 2;
      return { shop, score };
    })
    .filter((entry) => entry.score >= 5)
    .sort((a, b) => b.score - a.score || (b.shop.itemsSold || 0) - (a.shop.itemsSold || 0));
  return scored.slice(0, 6).map((s) => s.shop);
}

export interface CassiniAutocompleteResult {
  listings: Listing[];
  shops: UserPublic[];
  categories: Exclude<CategoryId, 'all'>[];
}

export function getCassiniAutocompleteSuggestions(
  rawQuery: string,
  listings: Listing[],
  shopsById: Record<string, UserPublic> | undefined
): CassiniAutocompleteResult {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return { listings: [], shops: [], categories: [] };
  }
  const { items } = filterAndRankListingsCassini(listings, shopsById, trimmed);
  const topListings = items.slice(0, 4);

  const uniqueShopsMap = new Map<string, UserPublic>();
  if (shopsById) {
    for (const shop of Object.values(shopsById)) {
      if (shop && shop.id && !uniqueShopsMap.has(shop.id)) {
        uniqueShopsMap.set(shop.id, shop);
      }
    }
  }
  const matchedShops = findMatchingShops(Array.from(uniqueShopsMap.values()), trimmed).slice(0, 2);

  const catCounts = new Map<Exclude<CategoryId, 'all'>, number>();
  for (const cat of inferQueryCategoryBoost(trimmed)) {
    catCounts.set(cat, (catCounts.get(cat) || 0) + 10);
  }
  for (const item of items.slice(0, 12)) {
    catCounts.set(item.category, (catCounts.get(item.category) || 0) + 1);
  }
  const categories = Array.from(catCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([c]) => c);

  return {
    listings: topListings,
    shops: matchedShops,
    categories,
  };
}
