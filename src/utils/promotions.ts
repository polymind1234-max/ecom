import type { Listing, ShopProfile, StorePromotion, UserPublic } from '../types';

export interface ListingPromoPrice {
  originalPrice: number;
  finalPrice: number;
  discountAmount: number;
  markdownPercent: number;
  appliedPromo?: StorePromotion;
}

export interface AppliedPromoBreakdown {
  promotionId: string;
  sellerId: string;
  shopName: string;
  type: StorePromotion['type'];
  title: string;
  code?: string;
  savings: number;
}

export interface PromotionalCartSummary {
  grossSubtotal: number;
  discountTotal: number;
  netSubtotal: number;
  appliedPromotions: AppliedPromoBreakdown[];
  appliedPromoCodes: string[];
  couponStatus: 'none' | 'applied' | 'invalid';
  couponMessage?: string;
  itemEffectivePrices: Record<string, ListingPromoPrice>;
}

function isPromotionCurrentlyActive(promo: StorePromotion, now: number): boolean {
  if (!promo.active) return false;
  if (typeof promo.startsAt === 'number' && promo.startsAt > 0 && now < promo.startsAt) {
    return false;
  }
  if (typeof promo.endsAt === 'number' && promo.endsAt > 0 && now > promo.endsAt) {
    return false;
  }
  return promo.discountValue > 0;
}

export function doesPromoApplyToListing(promo: StorePromotion, listing: Listing): boolean {
  if (promo.targetScope === 'all') return true;
  if (promo.targetScope === 'category') {
    return Boolean(promo.targetCategory && listing.category === promo.targetCategory);
  }
  if (promo.targetScope === 'store_category') {
    return Boolean(
      promo.targetStoreCategoryId && listing.storeCategoryId === promo.targetStoreCategoryId
    );
  }
  if (promo.targetScope === 'selected') {
    return Boolean(promo.targetListingIds && promo.targetListingIds.includes(listing.id));
  }
  return false;
}

export function getActiveShopPromotions(
  shopOrProfile?: UserPublic | ShopProfile | null,
  now = Date.now()
): StorePromotion[] {
  const profile =
    shopOrProfile && 'shopProfile' in shopOrProfile
      ? shopOrProfile.shopProfile
      : (shopOrProfile as ShopProfile | null | undefined);
  const promos = profile?.promotions || [];
  return promos.filter((p) => isPromotionCurrentlyActive(p, now));
}

function computeSingleDiscount(
  baseAmount: number,
  discountType: 'percent' | 'fixed',
  discountValue: number,
  maxDiscount?: number
): number {
  if (baseAmount <= 1 || discountValue <= 0) return 0;
  let raw =
    discountType === 'percent'
      ? Math.round((baseAmount * Math.min(85, discountValue)) / 100)
      : Math.round(discountValue);
  if (typeof maxDiscount === 'number' && maxDiscount > 0) {
    raw = Math.min(raw, Math.round(maxDiscount));
  }
  return Math.max(0, Math.min(Math.max(0, baseAmount - 1), raw));
}

export function getListingPromoPrice(
  listing: Listing,
  sellerShop?: UserPublic | ShopProfile | null,
  now = Date.now(),
  overrideBasePrice?: number
): ListingPromoPrice {
  const basePrice = Math.max(
    1,
    Math.round(overrideBasePrice ?? listing.buyItNowPrice ?? listing.currentBid ?? 0)
  );
  // Active markdown sales apply to fixed-price / buy-it-now prices (auctions remain live bids)
  if (listing.format === 'auction' && !listing.buyItNowPrice) {
    return {
      originalPrice: basePrice,
      finalPrice: basePrice,
      discountAmount: 0,
      markdownPercent: 0,
    };
  }

  const activePromos = getActiveShopPromotions(sellerShop, now).filter(
    (p) => p.type === 'markdown' && doesPromoApplyToListing(p, listing)
  );
  if (activePromos.length === 0) {
    return {
      originalPrice: basePrice,
      finalPrice: basePrice,
      discountAmount: 0,
      markdownPercent: 0,
    };
  }

  let bestDiscount = 0;
  let bestPromo: StorePromotion | undefined;
  for (const promo of activePromos) {
    const disc = computeSingleDiscount(
      basePrice,
      promo.discountType,
      promo.discountValue,
      promo.maxDiscount
    );
    if (disc > bestDiscount) {
      bestDiscount = disc;
      bestPromo = promo;
    }
  }

  const finalPrice = Math.max(1, basePrice - bestDiscount);
  const pct = basePrice > 0 ? Math.round((bestDiscount / basePrice) * 100) : 0;

  return {
    originalPrice: basePrice,
    finalPrice,
    discountAmount: bestDiscount,
    markdownPercent: pct,
    appliedPromo: bestPromo,
  };
}

export function formatPromoRuleLabel(promo: StorePromotion): string {
  const valLabel =
    promo.discountType === 'percent'
      ? `${promo.discountValue}% OFF`
      : `KSh ${promo.discountValue.toLocaleString()} OFF`;
  if (promo.type === 'coupon') {
    const min = promo.minSpend ? ` on KSh ${promo.minSpend.toLocaleString()}+` : '';
    return `Code ${promo.code || 'PROMO'}: ${valLabel}${min}`;
  }
  if (promo.type === 'multibuy') {
    return `Buy ${promo.minQty || 2}+ Save ${valLabel}`;
  }
  if (promo.type === 'order_threshold') {
    return `Spend KSh ${(promo.minSpend || 0).toLocaleString()}+ Save ${valLabel}`;
  }
  return `Sale: ${valLabel}`;
}

export function calculatePromotionalCartTotals(params: {
  items: { listing: Listing; quantity: number; overrideUnitPrice?: number }[];
  shopsById?: Record<string, UserPublic>;
  couponCode?: string;
  now?: number;
}): PromotionalCartSummary {
  const now = params.now ?? Date.now();
  const cleanCode = (params.couponCode || '').trim().toUpperCase();
  const appliedPromotions: AppliedPromoBreakdown[] = [];
  const itemEffectivePrices: Record<string, ListingPromoPrice> = {};

  let grossSubtotal = 0;
  let totalDiscount = 0;

  // Group cart lines by seller so multi-buy, order threshold & shop coupons calculate cleanly per shop
  const linesBySeller = new Map<
    string,
    {
      sellerId: string;
      shop?: UserPublic;
      lines: {
        listing: Listing;
        quantity: number;
        unitGross: number;
        unitAfterMarkdown: number;
        lineMarkdownSavings: number;
      }[];
    }
  >();

  for (const entry of params.items) {
    const shop =
      params.shopsById?.[entry.listing.sellerId] ||
      (entry.listing.sellerFirebaseUid
        ? params.shopsById?.[entry.listing.sellerFirebaseUid]
        : undefined);
    const hasCustomPrice =
      typeof entry.overrideUnitPrice === 'number' && entry.overrideUnitPrice > 0;
    const promoPrice = hasCustomPrice
      ? {
          originalPrice: Math.round(entry.overrideUnitPrice!),
          finalPrice: Math.round(entry.overrideUnitPrice!),
          discountAmount: 0,
          markdownPercent: 0,
        }
      : getListingPromoPrice(entry.listing, shop, now);

    itemEffectivePrices[entry.listing.id] = promoPrice;
    const lineGross = promoPrice.originalPrice * entry.quantity;
    const lineMarkdownSavings = promoPrice.discountAmount * entry.quantity;
    grossSubtotal += lineGross;
    totalDiscount += lineMarkdownSavings;

    if (lineMarkdownSavings > 0 && promoPrice.appliedPromo) {
      const existingMd = appliedPromotions.find(
        (a) => a.promotionId === promoPrice.appliedPromo!.id
      );
      if (existingMd) {
        existingMd.savings += lineMarkdownSavings;
      } else {
        appliedPromotions.push({
          promotionId: promoPrice.appliedPromo.id,
          sellerId: entry.listing.sellerId,
          shopName:
            shop?.shopProfile?.shopName || entry.listing.sellerShopName || entry.listing.sellerName,
          type: 'markdown',
          title: promoPrice.appliedPromo.title,
          savings: lineMarkdownSavings,
        });
      }
    }

    const bucket = linesBySeller.get(entry.listing.sellerId) || {
      sellerId: entry.listing.sellerId,
      shop,
      lines: [],
    };
    bucket.lines.push({
      listing: entry.listing,
      quantity: entry.quantity,
      unitGross: promoPrice.originalPrice,
      unitAfterMarkdown: promoPrice.finalPrice,
      lineMarkdownSavings,
    });
    linesBySeller.set(entry.listing.sellerId, bucket);
  }

  let matchedCoupon = false;
  let bestCouponFailureReason = '';

  for (const [, bucket] of linesBySeller) {
    const shopName =
      bucket.shop?.shopProfile?.shopName ||
      bucket.lines[0]?.listing.sellerShopName ||
      bucket.lines[0]?.listing.sellerName ||
      'Shop';
    const activePromos = getActiveShopPromotions(bucket.shop, now);

    // Remaining spend in this shop after markdowns
    let shopRemainingSubtotal = bucket.lines.reduce(
      (s, ln) => s + ln.unitAfterMarkdown * ln.quantity,
      0
    );

    // 1. Multi-buy / Volume discounts (e.g. Buy 2+ Save 10%)
    const multiBuyPromos = activePromos.filter((p) => p.type === 'multibuy');
    let bestMultiBuy: { promo: StorePromotion; savings: number } | null = null;
    for (const promo of multiBuyPromos) {
      const eligibleLines = bucket.lines.filter((ln) => doesPromoApplyToListing(promo, ln.listing));
      const eligibleQty = eligibleLines.reduce((s, ln) => s + ln.quantity, 0);
      const minQty = Math.max(2, promo.minQty || 2);
      if (eligibleQty >= minQty) {
        const eligibleSubtotal = eligibleLines.reduce(
          (s, ln) => s + ln.unitAfterMarkdown * ln.quantity,
          0
        );
        const sav = computeSingleDiscount(
          eligibleSubtotal,
          promo.discountType,
          promo.discountValue,
          promo.maxDiscount
        );
        if (sav > 0 && (!bestMultiBuy || sav > bestMultiBuy.savings)) {
          bestMultiBuy = { promo, savings: sav };
        }
      }
    }
    if (bestMultiBuy && shopRemainingSubtotal > bestMultiBuy.savings) {
      totalDiscount += bestMultiBuy.savings;
      shopRemainingSubtotal -= bestMultiBuy.savings;
      appliedPromotions.push({
        promotionId: bestMultiBuy.promo.id,
        sellerId: bucket.sellerId,
        shopName,
        type: 'multibuy',
        title: bestMultiBuy.promo.title,
        savings: bestMultiBuy.savings,
      });
    }

    // 2. Order Threshold discounts (e.g. Spend KSh 10,000+ Save KSh 1,000)
    const thresholdPromos = activePromos.filter((p) => p.type === 'order_threshold');
    let bestThreshold: { promo: StorePromotion; savings: number } | null = null;
    for (const promo of thresholdPromos) {
      const eligibleSubtotal = bucket.lines
        .filter((ln) => doesPromoApplyToListing(promo, ln.listing))
        .reduce((s, ln) => s + ln.unitAfterMarkdown * ln.quantity, 0);
      const cappedEligible = Math.min(eligibleSubtotal, shopRemainingSubtotal);
      if (cappedEligible >= (promo.minSpend || 0)) {
        const sav = computeSingleDiscount(
          cappedEligible,
          promo.discountType,
          promo.discountValue,
          promo.maxDiscount
        );
        if (sav > 0 && (!bestThreshold || sav > bestThreshold.savings)) {
          bestThreshold = { promo, savings: sav };
        }
      }
    }
    if (bestThreshold && shopRemainingSubtotal > bestThreshold.savings) {
      totalDiscount += bestThreshold.savings;
      shopRemainingSubtotal -= bestThreshold.savings;
      appliedPromotions.push({
        promotionId: bestThreshold.promo.id,
        sellerId: bucket.sellerId,
        shopName,
        type: 'order_threshold',
        title: bestThreshold.promo.title,
        savings: bestThreshold.savings,
      });
    }

    // 3. Shop Promo Coupon Code
    if (cleanCode) {
      const matchingCoupon = activePromos.find(
        (p) => p.type === 'coupon' && (p.code || '').toUpperCase() === cleanCode
      );
      if (matchingCoupon) {
        const eligibleSubtotal = bucket.lines
          .filter((ln) => doesPromoApplyToListing(matchingCoupon, ln.listing))
          .reduce((s, ln) => s + ln.unitAfterMarkdown * ln.quantity, 0);
        const cappedEligible = Math.min(eligibleSubtotal, shopRemainingSubtotal);
        if (eligibleSubtotal <= 0) {
          bestCouponFailureReason = `Code "${cleanCode}" applies to selected items in ${shopName} only.`;
        } else if (
          typeof matchingCoupon.minSpend === 'number' &&
          matchingCoupon.minSpend > 0 &&
          cappedEligible < matchingCoupon.minSpend
        ) {
          bestCouponFailureReason = `Spend KSh ${matchingCoupon.minSpend.toLocaleString()}+ in ${shopName} to use "${cleanCode}".`;
        } else {
          const sav = computeSingleDiscount(
            cappedEligible,
            matchingCoupon.discountType,
            matchingCoupon.discountValue,
            matchingCoupon.maxDiscount
          );
          if (sav > 0 && shopRemainingSubtotal > sav) {
            totalDiscount += sav;
            shopRemainingSubtotal -= sav;
            matchedCoupon = true;
            appliedPromotions.push({
              promotionId: matchingCoupon.id,
              sellerId: bucket.sellerId,
              shopName,
              type: 'coupon',
              title: matchingCoupon.title,
              code: matchingCoupon.code,
              savings: sav,
            });
          }
        }
      }
    }
  }

  const safeDiscount = Math.max(0, Math.min(Math.max(0, grossSubtotal - 1), Math.round(totalDiscount)));
  const netSubtotal = Math.max(grossSubtotal > 0 ? 1 : 0, Math.round(grossSubtotal - safeDiscount));
  const appliedPromoCodes = Array.from(
    new Set(appliedPromotions.map((a) => a.code).filter((c): c is string => Boolean(c)))
  );

  let couponStatus: PromotionalCartSummary['couponStatus'] = 'none';
  let couponMessage: string | undefined;
  if (cleanCode) {
    if (matchedCoupon) {
      couponStatus = 'applied';
      const couponSavings = appliedPromotions
        .filter((a) => a.type === 'coupon')
        .reduce((s, a) => s + a.savings, 0);
      couponMessage = `Promo code ${cleanCode} applied (-KSh ${couponSavings.toLocaleString()})`;
    } else {
      couponStatus = 'invalid';
      couponMessage =
        bestCouponFailureReason ||
        `Promo code "${cleanCode}" is not active or does not apply to items in your cart.`;
    }
  }

  return {
    grossSubtotal: Math.round(grossSubtotal),
    discountTotal: safeDiscount,
    netSubtotal,
    appliedPromotions,
    appliedPromoCodes,
    couponStatus,
    couponMessage,
    itemEffectivePrices,
  };
}
