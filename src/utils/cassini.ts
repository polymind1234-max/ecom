import type { Listing, ShopProfile, UserPublic } from '../types';
import { getListingPromoPrice } from './promotions';

export interface CassiniScoreBreakdown {
  totalScore: number;
  seoHealthScore: number; // 0-100 deterministic listing quality score
  relevanceScore: number;
  listingQualityScore: number;
  conversionScore: number;
  sellerTrustScore: number;
  freshnessScore: number;
  promoBoostScore: number;
  optimizationTips: string[];
}

function tokenizeQuery(raw: string): string[] {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s\-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 1);
}

function tokenMatchesText(text: string, token: string): boolean {
  if (!text || !token) return false;
  if (text.includes(token)) return true;
  if (token.length >= 4 && token.endsWith('s') && text.includes(token.slice(0, -1))) {
    return true;
  }
  return false;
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
  return parts.join(' ').toLowerCase();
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
 * Balances Query Relevance (exact title/specs/SKU match), Listing Quality & Completeness,
 * Conversion Velocity (sold count, bids, watchers), Seller Trust & Storefront Standing,
 * Freshness / Auction Urgency, and a bounded Fair Promoted / Markdown Boost.
 */
export function scoreCassiniListing(
  listing: Listing,
  sellerShop: UserPublic | null | undefined,
  rawQuery = '',
  now = Date.now()
): CassiniScoreBreakdown {
  const tokens = tokenizeQuery(rawQuery);
  const cleanPhrase = rawQuery.trim().toLowerCase();
  const titleLower = (listing.title || '').toLowerCase();
  const subtitleLower = (listing.subtitle || '').toLowerCase();
  const descLower = (listing.description || '').toLowerCase();
  const shopNameLower = (
    sellerShop?.shopProfile?.shopName ||
    listing.sellerShopName ||
    listing.sellerName ||
    ''
  ).toLowerCase();
  const specsBlob = Object.entries(listing.specifics || {})
    .flatMap(([k, v]) => [k, v])
    .join(' ')
    .toLowerCase();
  const codeBlob = [
    listing.itemCode || '',
    listing.identifiers?.mpn || '',
    listing.identifiers?.upc || '',
    listing.identifiers?.ean || '',
    listing.identifiers?.isbn || '',
  ]
    .join(' ')
    .toLowerCase();
  const catLower = (listing.category || '').toLowerCase();

  let relevanceScore = 0;
  if (tokens.length > 0) {
    if (cleanPhrase.length >= 3 && titleLower.includes(cleanPhrase)) {
      relevanceScore += 28;
    }
    if (cleanPhrase.length >= 3 && titleLower.startsWith(cleanPhrase)) {
      relevanceScore += 10;
    }
    let matchedInTitle = 0;
    for (const tok of tokens) {
      if (tokenMatchesText(titleLower, tok)) {
        relevanceScore += 16;
        matchedInTitle += 1;
      }
      if (tokenMatchesText(specsBlob, tok)) relevanceScore += 9;
      if (codeBlob.includes(tok)) relevanceScore += 18;
      if (tokenMatchesText(subtitleLower, tok)) relevanceScore += 6;
      if (tokenMatchesText(catLower, tok)) relevanceScore += 5;
      if (tokenMatchesText(shopNameLower, tok)) relevanceScore += 5;
      if (tokenMatchesText(descLower, tok)) relevanceScore += 3;
    }
    if (matchedInTitle === tokens.length) {
      relevanceScore += 12; // All keywords present directly in title
    }
    relevanceScore = Math.min(85, relevanceScore);
  } else {
    // Non-query browse baseline
    relevanceScore = 15;
  }

  const { seoHealthScore, optimizationTips } = analyzeCassiniSeoHealth(listing, sellerShop);
  const listingQualityScore = Number(((seoHealthScore / 100) * 26).toFixed(2));

  // Conversion velocity (sold count, live bids, watcher demand, accept offers)
  const soldSignal = Math.min(14, Math.log2(1 + (listing.soldCount || 0)) * 4.5);
  const bidSignal = Math.min(8, Math.log2(1 + (listing.bidCount || 0)) * 3);
  const watchSignal = Math.min(6, Math.log2(1 + (listing.watcherIds?.length || 0)) * 2.5);
  const offerSignal = listing.acceptsOffers ? 1.5 : 0;
  const stockPenalty = listing.stock <= 0 && listing.status === 'active' ? -15 : 0;
  const conversionScore = Number(
    Math.max(0, soldSignal + bidSignal + watchSignal + offerSignal + stockPenalty).toFixed(2)
  );

  // Seller trust & Storefront completeness
  const posPct = sellerShop?.positivePercent ?? listing.sellerFeedbackPercent ?? 100;
  const fbCount = sellerShop?.feedbackScore ?? listing.sellerFeedbackCount ?? 0;
  const trustPctScore = Math.max(0, (posPct - 85) * 0.65); // ~9.75 pts for 100%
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

  // Fair Cassini Promoted Listing & Active Markdown Boost (never overrides total irrelevance)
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

export function findMatchingShops(
  shops: UserPublic[],
  rawQuery: string
): UserPublic[] {
  const tokens = tokenizeQuery(rawQuery);
  if (tokens.length === 0) return [];
  const scored = shops
    .map((shop) => {
      const sp = shop.shopProfile;
      const hay = [
        sp?.shopName || shop.displayName,
        sp?.shopSlug || '',
        sp?.shopTagline || '',
        sp?.heroHeadline || '',
        sp?.shopAddress || shop.location || '',
        ...(sp?.storeCategories || []).map((c) => c.name),
      ]
        .join(' ')
        .toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if ((sp?.shopName || shop.displayName).toLowerCase().includes(tok)) score += 10;
        else if (hay.includes(tok)) score += 4;
      }
      if (sp?.bannerUrl || sp?.bannerPreset) score += 2;
      return { shop, score };
    })
    .filter((entry) => entry.score >= 8)
    .sort((a, b) => b.score - a.score || (b.shop.itemsSold || 0) - (a.shop.itemsSold || 0));
  return scored.slice(0, 6).map((s) => s.shop);
}
