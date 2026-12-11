import { ArrowUpRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CategoryId, Listing, UserPublic } from '../types';
import { PICKUP_STATIONS, formatCurrency, getCategoryLabel } from '../utils/format';
import { ListingVisual } from './ListingVisual';

export type MarketplaceAdId =
  | 'home_appliances_spotlight'
  | 'sneakers_drops'
  | 'chronograph_auctions'
  | 'beauty_wellness'
  | 'browse_computing_escrow'
  | 'browse_sidebar_studio'
  | 'browse_tools_payouts'
  | 'item_sidebar_sell_similar'
  | 'item_stations_network'
  | 'item_watches_craft'
  | 'sell_bank_withdrawals'
  | 'sell_video_listings'
  | 'messages_escrow_shield'
  | 'my_resell_books'
  | 'my_station_outdoors';

export interface MarketplaceAdAction {
  label: string;
  tone?: 'primary' | 'light' | 'ghost';
  onClick: () => void;
}

interface MarketplaceAdSpec {
  id: MarketplaceAdId;
  kickerLeft: string;
  kickerRight: string;
  headline: string;
  body: string;
  image: string;
  imageAlt: string;
  fallbackBg: string;
  defaultCategory?: CategoryId;
  defaultFormat?: 'all' | 'auction' | 'buy_it_now';
}

const AD_CATALOG: Record<MarketplaceAdId, MarketplaceAdSpec> = {
  home_appliances_spotlight: {
    id: 'home_appliances_spotlight',
    kickerLeft: 'Home & Kitchen',
    kickerRight: '4-Digit PIN Escrow',
    headline: 'Espresso machines, air purifiers & smart kitchen gear ready for a second home.',
    body: 'Save up to half off retail on tested home appliances with real seller photos, upfront delivery timelines, and escrow protection until PIN handover.',
    image: '/src/assets/images/cat_home_appliances_1796022832875.jpg',
    imageAlt: 'Pre-owned stainless espresso machine and modern home appliances on ecom',
    fallbackBg: 'from-[#f7f7f7] to-[#ececec]',
    defaultCategory: 'furniture',
    defaultFormat: 'buy_it_now',
  },
  sneakers_drops: {
    id: 'sneakers_drops',
    kickerLeft: 'Footwear & Drops',
    kickerRight: 'Curated Pre-Owned',
    headline: 'Rare pairs and daily classics from independent local shops.',
    body: 'Compare sole condition, size tags, and verified shop reviews before you bid or check out via M-Pesa Express.',
    image: '/src/assets/images/item_sneakers_limited_1796017925326.jpg',
    imageAlt: 'Limited edition sneakers showcased on ecom marketplace',
    fallbackBg: 'from-[#f7f7f7] to-[#ececec]',
    defaultCategory: 'bags',
  },
  chronograph_auctions: {
    id: 'chronograph_auctions',
    kickerLeft: 'Live Auctions',
    kickerRight: 'Watches & Timepieces',
    headline: 'Mechanical chronographs and collectible dials starting low.',
    body: 'Bid live with automatic proxy increments and inspect serial markings at any Pick-up Station before sharing your PIN.',
    image: '/src/assets/images/item_chronograph_watch_1796017923833.jpg',
    imageAlt: 'Stainless chronograph wristwatch featured in ecom live auctions',
    fallbackBg: 'from-[#f7f7f7] to-[#ececec]',
    defaultCategory: 'watches',
    defaultFormat: 'auction',
  },
  beauty_wellness: {
    id: 'beauty_wellness',
    kickerLeft: 'Beauty & Personal Care',
    kickerRight: 'Sealed & Open-Box',
    headline: 'Skincare sets, salon tools, and wellness essentials without markups.',
    body: 'Discover unused gift sets and studio styling tools listed by verified shops across Kenya.',
    image: '/src/assets/images/cat_beauty_wellness_1796841578820.jpg',
    imageAlt: 'Amber glass skincare bottles and beauty essentials sold on ecom',
    fallbackBg: 'from-[#f7f7f7] to-[#ececec]',
    defaultCategory: 'beauty',
  },
  browse_computing_escrow: {
    id: 'browse_computing_escrow',
    kickerLeft: 'Tech & Computing',
    kickerRight: 'Buyer PIN Escrow',
    headline: 'Tested laptops, tablets, and studio audio — inspect before money moves.',
    body: 'Filter by video tours or fixed price, pay once into protected escrow, and check battery health before releasing your 4-digit PIN.',
    image: '/src/assets/images/cat_computing_gaming_1796022833839.jpg',
    imageAlt: 'Pre-owned laptop and gaming desk hardware listed on ecom',
    fallbackBg: 'from-[#f7f7f7] to-[#ececec]',
    defaultCategory: 'computing',
  },
  browse_sidebar_studio: {
    id: 'browse_sidebar_studio',
    kickerLeft: 'My ecom Shop',
    kickerRight: 'Zero Listing Fee',
    headline: 'Turn studio gear or tech into bank cash.',
    body: 'Customize your public shop contacts, list in under a minute, and withdraw cleared earnings to your bank.',
    image: '/src/assets/images/item_studio_headphones_1796017925217.jpg',
    imageAlt: 'Studio monitoring headphones ready to sell on My ecom Shop',
    fallbackBg: 'from-[#f7f7f7] to-[#ececec]',
    defaultCategory: 'electronics',
  },
  browse_tools_payouts: {
    id: 'browse_tools_payouts',
    kickerLeft: 'Tools & Workshop',
    kickerRight: 'Direct Bank Payouts',
    headline: 'Pro drills, measurement gear, and hardware that holds its value.',
    body: 'List workshop equipment for local contractors or hobbyists and withdraw net payouts straight to your attached bank.',
    image: '/src/assets/images/cat_tools_hardware_1796841581572.jpg',
    imageAlt: 'Cordless drill and workshop hand tools sold on ecom',
    fallbackBg: 'from-[#f7f7f7] to-[#ececec]',
    defaultCategory: 'tools',
  },
  item_sidebar_sell_similar: {
    id: 'item_sidebar_sell_similar',
    kickerLeft: 'Sell With Confidence',
    kickerRight: 'My ecom Shop',
    headline: 'Have studio gear or electronics sitting idle?',
    body: 'Set your own fixed price or auction reserve and attach your real bank account for direct payouts.',
    image: '/src/assets/images/item_synthesizer_audio_1796017925719.jpg',
    imageAlt: 'Analog audio synthesizer sold on My ecom Shop',
    fallbackBg: 'from-[#f7f7f7] to-[#ececec]',
    defaultCategory: 'instruments',
  },
  item_stations_network: {
    id: 'item_stations_network',
    kickerLeft: 'Nationwide Logistics',
    kickerRight: `${PICKUP_STATIONS.length} Pick-up Stations`,
    headline: 'From Nairobi CBD to Mombasa & Kisumu — collect securely on your schedule.',
    body: 'Every station verifies your Ownership Pass and 4-digit PIN before seller payout is unlocked.',
    image: '/src/assets/images/cat_motors_bikes_1796022834798.jpg',
    imageAlt: 'Motorcycle helmet and automotive accessories transported across ecom stations',
    fallbackBg: 'from-[#f7f7f7] to-[#ececec]',
    defaultCategory: 'motors',
  },
  item_watches_craft: {
    id: 'item_watches_craft',
    kickerLeft: 'Curated Catalog',
    kickerRight: 'Transparent Pricing',
    headline: 'Keep exploring verified watches, cameras, and collectibles.',
    body: 'Watch your favorite pieces or negotiate directly with independent shops that accept offers.',
    image: '/src/assets/images/item_chronograph_watch_1796017923833.jpg',
    imageAlt: 'Detailed stainless watch bezel and dial on ecom catalog',
    fallbackBg: 'from-[#f7f7f7] to-[#ececec]',
    defaultCategory: 'watches',
  },
  sell_bank_withdrawals: {
    id: 'sell_bank_withdrawals',
    kickerLeft: 'Seller Payouts',
    kickerRight: 'Linked Bank Settlement',
    headline: 'Attach your real bank account and withdraw cleared earnings anytime.',
    body: 'Each completed PIN handover automatically deducts the transparent tiered fee and moves net proceeds into your available bank balance.',
    image: '/src/assets/images/cat_furniture_decor_1796841578882.jpg',
    imageAlt: 'Warm studio living space representing independent ecom shops',
    fallbackBg: 'from-[#f7f7f7] to-[#ececec]',
  },
  sell_video_listings: {
    id: 'sell_video_listings',
    kickerLeft: 'Seller Playbook',
    kickerRight: 'Faster Checkouts',
    headline: 'Add a quick video walk-around and honest condition notes.',
    body: 'Buyers filter for listings with video tours and transparent defect notes — helping your shop convert faster.',
    image: '/src/assets/images/item_leica_camera_1796017924116.jpg',
    imageAlt: 'Rangefinder camera demonstrating high-trust media presentation',
    fallbackBg: 'from-[#f7f7f7] to-[#ececec]',
  },
  messages_escrow_shield: {
    id: 'messages_escrow_shield',
    kickerLeft: 'ecom Safety Shield',
    kickerRight: 'Protected Checkout',
    headline: 'Agree on pickup in chat — always pay inside ecom Escrow.',
    body: 'Your 4-digit Handover PIN protects both buyer and seller. Never transfer deposits off-platform or share your PIN before holding the item.',
    image: '/src/assets/images/cat_phones_tablets_1796841578286.jpg',
    imageAlt: 'Smartphones and tablets protected by ecom escrow messaging',
    fallbackBg: 'from-[#f7f7f7] to-[#ececec]',
  },
  my_resell_books: {
    id: 'my_resell_books',
    kickerLeft: 'Circular Marketplace',
    kickerRight: 'Resell Unused Gear',
    headline: 'Finished a semester or upgraded? List it in My ecom Shop.',
    body: 'Textbooks, cameras, baby gear, and gadgets still carry real value — convert clutter into bank transfers.',
    image: '/src/assets/images/cat_books_media_1796022834838.jpg',
    imageAlt: 'Curated stack of textbooks and hardcover books for resale on ecom',
    fallbackBg: 'from-[#f7f7f7] to-[#ececec]',
    defaultCategory: 'books',
  },
  my_station_outdoors: {
    id: 'my_station_outdoors',
    kickerLeft: 'Ownership Pass',
    kickerRight: 'Weekend Gear & More',
    headline: `Show your Order Code & 4-digit PIN across ${PICKUP_STATIONS.length} hubs.`,
    body: 'Keep your Ownership Pass handy after checkout and discover cycling, fitness, and outdoor gear nearby.',
    image: '/src/assets/images/cat_sports_outdoors_1796022834634.jpg',
    imageAlt: 'Outdoor cycling and sports equipment available via ecom stations',
    fallbackBg: 'from-[#f7f7f7] to-[#ececec]',
    defaultCategory: 'sports',
  },
};

interface MarketplaceAdProps {
  adId: MarketplaceAdId;
  variant?: 'banner' | 'card' | 'sidebar';
  fullBleed?: boolean;
  actions: MarketplaceAdAction[];
  className?: string;
}

/**
 * Variation 5 Marketplace Ad Card/Sidebar/Banner.
 * Images sit cleanly in dedicated unobstructed containers so text never covers or obscures photography.
 */
export function MarketplaceAd({
  adId,
  variant = 'card',
  fullBleed = false,
  actions,
  className = '',
}: MarketplaceAdProps) {
  const spec = AD_CATALOG[adId];

  if (variant === 'sidebar') {
    return (
      <article
        className={`bg-[#f7f7f7] border border-[#e5e5e5] rounded-lg overflow-hidden text-[#191919] flex flex-col ${className}`}
      >
        <div className="aspect-[16/10] w-full bg-white border-b border-[#e5e5e5] overflow-hidden shrink-0">
          <img
            src={spec.image}
            alt={spec.imageAlt}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
          />
        </div>
        <div className="p-4 space-y-2.5 flex-1 flex flex-col justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#707070]">
              <span className="text-[#3665f3] font-semibold">{spec.kickerLeft}</span>
              <span aria-hidden="true">·</span>
              <span>{spec.kickerRight}</span>
            </div>
            <h3 className="font-display text-base font-bold leading-snug text-[#191919] [text-wrap:balance]">
              {spec.headline}
            </h3>
            <p className="text-xs text-[#707070] leading-relaxed">{spec.body}</p>
          </div>
          <div className="pt-1 flex flex-wrap gap-2">
            {actions.map((act) => (
              <button
                key={act.label}
                type="button"
                onClick={act.onClick}
                className={`inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
                  act.tone === 'light'
                    ? 'bg-white border border-[#e5e5e5] hover:border-[#3665f3] text-[#191919]'
                    : act.tone === 'ghost'
                    ? 'text-[#3665f3] hover:underline underline-offset-4 px-1'
                    : 'bg-[#3665f3] hover:bg-[#2851d8] text-white'
                }`}
              >
                <span>{act.label}</span>
                {act.tone !== 'ghost' && <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />}
              </button>
            ))}
          </div>
        </div>
      </article>
    );
  }

  if (variant === 'banner') {
    const outerClass = fullBleed
      ? `w-screen relative left-1/2 -translate-x-1/2 bg-[#f7f7f7] border-y border-[#e5e5e5] overflow-hidden text-[#191919] grid grid-cols-1 md:grid-cols-12 items-stretch ${className}`
      : `bg-[#f7f7f7] border border-[#e5e5e5] rounded-lg overflow-hidden text-[#191919] grid grid-cols-1 md:grid-cols-12 items-stretch ${className}`;
    const copyPadding = fullBleed
      ? 'md:col-span-6 px-5 sm:px-8 lg:pl-[max(2.5rem,calc((100vw-1280px)/2+1.5rem))] lg:pr-10 py-6 sm:py-8'
      : 'md:col-span-7 p-5 sm:p-7';

    return (
      <article className={outerClass}>
        <div className={`${copyPadding} flex flex-col justify-center space-y-2.5 min-w-0`}>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#707070]">
            <span className="text-[#3665f3] font-semibold">{spec.kickerLeft}</span>
            <span aria-hidden="true">·</span>
            <span>{spec.kickerRight}</span>
          </div>
          <h3 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight leading-snug text-[#191919] [text-wrap:balance]">
            {spec.headline}
          </h3>
          <p className="text-xs sm:text-sm text-[#707070] leading-relaxed max-w-xl">{spec.body}</p>
          <div className="pt-1 flex flex-wrap items-center gap-2.5">
            {actions.map((act) => (
              <button
                key={act.label}
                type="button"
                onClick={act.onClick}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
                  act.tone === 'light'
                    ? 'bg-white border border-[#e5e5e5] hover:border-[#3665f3] text-[#191919]'
                    : act.tone === 'ghost'
                    ? 'px-2 text-[#191919] hover:text-[#3665f3] hover:underline underline-offset-4'
                    : 'bg-[#3665f3] hover:bg-[#2851d8] text-white'
                }`}
              >
                <span>{act.label}</span>
                {act.tone !== 'ghost' && <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />}
              </button>
            ))}
          </div>
        </div>
        <div
          className={`${
            fullBleed ? 'md:col-span-6' : 'md:col-span-5'
          } order-first md:order-last aspect-[16/10] md:aspect-auto md:min-h-[240px] bg-white border-b md:border-b-0 md:border-l border-[#e5e5e5] overflow-hidden`}
        >
          <img
            src={spec.image}
            alt={spec.imageAlt}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
          />
        </div>
      </article>
    );
  }

  return (
    <article
      className={`bg-[#f7f7f7] border border-[#e5e5e5] rounded-lg overflow-hidden text-[#191919] flex flex-col ${className}`}
    >
      <div className="aspect-[16/10] w-full bg-white border-b border-[#e5e5e5] overflow-hidden shrink-0">
        <img
          src={spec.image}
          alt={spec.imageAlt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center"
        />
      </div>
      <div className="p-5 sm:p-6 space-y-2.5 flex-1 flex flex-col justify-between min-w-0">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#707070]">
            <span className="text-[#3665f3] font-semibold">{spec.kickerLeft}</span>
            <span aria-hidden="true">·</span>
            <span>{spec.kickerRight}</span>
          </div>
          <h3 className="font-display text-lg sm:text-xl font-bold tracking-tight leading-snug text-[#191919] [text-wrap:balance]">
            {spec.headline}
          </h3>
          <p className="text-xs sm:text-sm text-[#707070] leading-relaxed">{spec.body}</p>
        </div>
        <div className="pt-1 flex flex-wrap items-center gap-2.5">
          {actions.map((act) => (
            <button
              key={act.label}
              type="button"
              onClick={act.onClick}
              className={`inline-flex items-center gap-1 text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
                act.tone === 'light'
                  ? 'px-4 py-2 bg-white border border-[#e5e5e5] hover:border-[#3665f3] text-[#191919]'
                  : act.tone === 'ghost'
                  ? 'text-[#3665f3] hover:underline underline-offset-4 py-1'
                  : 'px-4 py-2 bg-[#3665f3] hover:bg-[#2851d8] text-white'
              }`}
            >
              <span>{act.label}</span>
              {act.tone !== 'ghost' && <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />}
            </button>
          ))}
        </div>
      </div>
    </article>
  );
}

export type SlidingAdPlacement = 'home' | 'browse' | 'item' | 'sell' | 'messages' | 'my-emart';

interface SlidingAdSlide {
  id: string;
  kind: 'feature' | 'listing' | 'shop';
  kickerLeft: string;
  kickerRight: string;
  headline: string;
  body: string;
  image: string;
  imageAlt: string;
  listing?: Listing;
  shopName?: string;
  shopLocation?: string;
  primaryAction: MarketplaceAdAction;
  secondaryAction?: MarketplaceAdAction;
}

interface SlidingMarketplaceAdProps {
  placement: SlidingAdPlacement;
  listings?: Listing[];
  shopsById?: Record<string, UserPublic>;
  excludeListingId?: string;
  fullWidth?: boolean;
  onSelectListing?: (listingId: string) => void;
  onNavigateBrowse?: (opts?: {
    category?: CategoryId;
    format?: 'all' | 'auction' | 'buy_it_now';
  }) => void;
  onOpenShop?: () => void;
  onViewSeller?: (sellerId: string) => void;
  onOpenCare?: (tab?: 'contact' | 'track' | 'faq') => void;
  onOpenOrders?: () => void;
  autoPlayMs?: number;
  className?: string;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Produces a non-repeating permuted cycle of slide IDs for a given placement and cycle epoch,
 * avoiding adjacent category/headline duplicates and preventing back-to-back repeats across cycles.
 */
function buildNonRepeatingCycle(
  slides: SlidingAdSlide[],
  seedStr: string,
  avoidFirstId?: string
): string[] {
  if (slides.length <= 1) return slides.map((s) => s.id);
  const rand = mulberry32(hashSeed(seedStr));
  const pool = [...slides];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  // Spread out consecutive slides of the exact same kind when mixed pool allows
  const arranged: SlidingAdSlide[] = [];
  const remaining = [...pool];
  while (remaining.length > 0) {
    const prev = arranged[arranged.length - 1];
    let pickIdx = remaining.findIndex((candidate) => {
      if (arranged.length === 0 && avoidFirstId && candidate.id === avoidFirstId) {
        return false;
      }
      if (!prev) return true;
      return candidate.kind !== prev.kind && candidate.kickerLeft !== prev.kickerLeft;
    });
    if (pickIdx === -1) {
      pickIdx = remaining.findIndex(
        (candidate) =>
          !(arranged.length === 0 && avoidFirstId && candidate.id === avoidFirstId)
      );
    }
    if (pickIdx === -1) pickIdx = 0;
    arranged.push(remaining.splice(pickIdx, 1)[0]);
  }
  return arranged.map((s) => s.id);
}

const SLIDE_DURATION_MS = 520;

/**
 * Full-Screen End-to-End Variation 5 Infinite Sliding Carousel.
 * Continuously advances forward through an un-capped, non-repeating deck of ALL live products,
 * custom shops, and ecom marketplace features. Text stays cleanly on the left while photography is 100% unobstructed on the right.
 */
export function SlidingMarketplaceAd({
  placement,
  listings = [],
  shopsById,
  excludeListingId,
  fullWidth = true,
  onSelectListing,
  onNavigateBrowse,
  onOpenShop,
  onViewSeller,
  onOpenCare,
  onOpenOrders,
  autoPlayMs = 5200,
  className = '',
}: SlidingMarketplaceAdProps) {
  const [isPaused, setIsPaused] = useState(false);
  const [totalShownCount, setTotalShownCount] = useState(1);
  const sessionSaltRef = useRef<string>(
    `${placement}-${Math.random().toString(36).slice(2, 8)}-${Date.now().toString(36)}`
  );

  const slides: SlidingAdSlide[] = useMemo(() => {
    const browseAction = (
      label: string,
      opts?: { category?: CategoryId; format?: 'all' | 'auction' | 'buy_it_now' },
      tone: 'primary' | 'light' | 'ghost' = 'primary'
    ): MarketplaceAdAction => ({
      label,
      tone,
      onClick: () => {
        if (onNavigateBrowse) {
          onNavigateBrowse(opts);
        } else if (onOpenOrders) {
          onOpenOrders();
        }
      },
    });

    const shopAction = (
      label = 'Open My ecom Shop',
      tone: 'primary' | 'light' | 'ghost' = 'light'
    ): MarketplaceAdAction => ({
      label,
      tone,
      onClick: () => {
        if (onOpenShop) {
          onOpenShop();
        } else if (onNavigateBrowse) {
          onNavigateBrowse({ category: 'all', format: 'all' });
        }
      },
    });

    const careAction = (
      label = 'How PIN Escrow Works',
      tab: 'contact' | 'track' | 'faq' = 'faq'
    ): MarketplaceAdAction => ({
      label,
      tone: 'ghost',
      onClick: () => {
        if (onOpenCare) {
          onOpenCare(tab);
        } else if (onNavigateBrowse) {
          onNavigateBrowse({ category: 'all', format: 'all' });
        }
      },
    });

    // Comprehensive unique feature campaigns covering every ecom capability
    const featurePool: SlidingAdSlide[] = [
      {
        id: 'feat-escrow-pin',
        kind: 'feature',
        kickerLeft: 'ecom Protected Escrow',
        kickerRight: '4-Digit Handover PIN Safety',
        headline: 'Inspect your pre-owned order first. Money moves only after your PIN.',
        body: `Pay once via M-Pesa Express or Card, inspect the item in person or at any of ${PICKUP_STATIONS.length} Kenyan Pick-up Stations, and unlock seller payout only when satisfied.`,
        image: '/src/assets/images/hero_emart_showcase_1796017923294.jpg',
        imageAlt: 'Curated electronics, camera gear, and lifestyle goods protected by ecom escrow',
        primaryAction: browseAction('Shop Escrow Deals', { category: 'all', format: 'all' }, 'primary'),
        secondaryAction: onOpenCare ? careAction('Read PIN Rules', 'faq') : shopAction(),
      },
      {
        id: 'feat-pickup-stations',
        kind: 'feature',
        kickerLeft: '47-County Delivery Network',
        kickerRight: `${PICKUP_STATIONS.length} Verified Pick-up Stations`,
        headline: 'Collect on your own schedule across Nairobi, Mombasa, Kisumu & beyond.',
        body: 'Choose Pay on Delivery or Prepaid Station Collection, verify your Ownership Pass + National ID at the desk, and inspect hardware ports before handover.',
        image: '/src/assets/images/cat_motors_bikes_1796022834798.jpg',
        imageAlt: 'Nationwide delivery gear and accessories moving across ecom Pick-up Stations',
        primaryAction: browseAction('Browse Station Eligible', { category: 'all', format: 'all' }, 'primary'),
        secondaryAction: onOpenCare ? careAction('Track an Order', 'track') : shopAction(),
      },
      {
        id: 'feat-seller-payouts',
        kind: 'feature',
        kickerLeft: 'My ecom Shop',
        kickerRight: 'Direct Real Bank Withdrawals',
        headline: 'Turn unused gear into bank transfers — zero listing fees to start.',
        body: 'Customize your storefront branding, organize custom shop categories, and withdraw cleared net earnings directly to your linked bank account.',
        image: '/src/assets/images/cat_furniture_decor_1796841578882.jpg',
        imageAlt: 'Independent seller storefront studio for My ecom Shop',
        primaryAction: shopAction('Open My ecom Shop', 'primary'),
        secondaryAction: browseAction('See Live Shops', { category: 'all', format: 'all' }, 'light'),
      },
      {
        id: 'feat-mpesa-pod',
        kind: 'feature',
        kickerLeft: 'Flexible Checkout',
        kickerRight: 'M-Pesa Express & Pay on Delivery',
        headline: 'Instant STK Push checkout or pay only when your item reaches the station.',
        body: 'Check out single items or full multi-shop carts in seconds with live M-Pesa Express receipts, tiered 5.2%–10% protection, and real-time order tracking.',
        image: '/src/assets/images/cat_phones_tablets_1796841578286.jpg',
        imageAlt: 'Smartphones and mobile checkout options on ecom marketplace',
        primaryAction: browseAction('Explore Phones & Tech', { category: 'phones', format: 'all' }, 'primary'),
        secondaryAction: onOpenCare ? careAction('Payment FAQ', 'faq') : undefined,
      },
      {
        id: 'feat-video-auctions',
        kind: 'feature',
        kickerLeft: 'Live Proxy Auctions',
        kickerRight: 'Video Walk-Arounds',
        headline: 'Bid transparently on tested cameras, chronographs & studio audio.',
        body: 'Watch seller video walk-arounds, inspect cosmetic honesty notes, place automatic max bids, or make an instant offer on eligible listings.',
        image: '/src/assets/images/item_leica_camera_1796017924116.jpg',
        imageAlt: 'Rangefinder camera featured in ecom live auctions and video tours',
        primaryAction: browseAction('Bid Live Auctions', { category: 'all', format: 'auction' }, 'primary'),
        secondaryAction: browseAction('Browse Cameras', { category: 'cameras', format: 'all' }, 'light'),
      },
      {
        id: 'feat-cassini-search',
        kind: 'feature',
        kickerLeft: 'eBay Cassini Discovery',
        kickerRight: 'Best Match Ranking',
        headline: 'Find exact models faster with synonym expansion & typo recovery.',
        body: 'Our Cassini search algorithm scores exact specs, item codes, seller trust, free delivery, and live markdowns so the right gear surfaces first.',
        image: '/src/assets/images/cat_computing_gaming_1796022833839.jpg',
        imageAlt: 'Laptops and gaming gear ranked cleanly by eBay Cassini search on ecom',
        primaryAction: browseAction('Search Best Match', { category: 'computing', format: 'all' }, 'primary'),
        secondaryAction: browseAction('Electronics Deals', { category: 'electronics', format: 'all' }, 'light'),
      },
      {
        id: 'feat-custom-storefronts',
        kind: 'feature',
        kickerLeft: 'Storefront Branding',
        kickerRight: 'Custom Shop Pages',
        headline: 'Build your own branded ecom storefront with custom banners & sales.',
        body: 'Launch markdown promotions, seasonal sales, custom store categories, follower updates, and verified buyer contacts under every product.',
        image: '/src/assets/images/item_synthesizer_audio_1796017925719.jpg',
        imageAlt: 'Audio studio hardware showcased inside a customized ecom seller storefront',
        primaryAction: shopAction('Customize Your Storefront', 'primary'),
        secondaryAction: browseAction('Explore Audio & Gear', { category: 'instruments', format: 'all' }, 'light'),
      },
      {
        id: 'feat-home-appliances',
        kind: 'feature',
        kickerLeft: 'Home & Kitchen',
        kickerRight: 'Tested Appliances',
        headline: 'Espresso machines, purifiers & modern living upgrades for less.',
        body: 'Browse verified pre-owned kitchen appliances and decor with honest condition photos and nationwide station handover.',
        image: '/src/assets/images/cat_home_appliances_1796022832875.jpg',
        imageAlt: 'Modern kitchen espresso machine and home appliances on ecom',
        primaryAction: browseAction('Shop Home & Living', { category: 'furniture', format: 'all' }, 'primary'),
        secondaryAction: shopAction('Sell Home Appliances', 'light'),
      },
      {
        id: 'feat-sneakers-bags',
        kind: 'feature',
        kickerLeft: 'Fashion & Accessories',
        kickerRight: 'Authentic Finds',
        headline: 'Limited sneakers, travel bags & everyday classics from local shops.',
        body: 'Inspect stitching, soles, and seller ratings before placing bids or locking in fixed-price bargains.',
        image: '/src/assets/images/item_sneakers_limited_1796017925326.jpg',
        imageAlt: 'Limited edition sneakers available on ecom',
        primaryAction: browseAction('Shop Fashion & Bags', { category: 'bags', format: 'all' }, 'primary'),
        secondaryAction: browseAction('Under KSh 5,000', { category: 'all', format: 'buy_it_now' }, 'light'),
      },
      {
        id: 'feat-watches-timepieces',
        kind: 'feature',
        kickerLeft: 'Watches & Collectibles',
        kickerRight: 'Verified Condition',
        headline: 'Precision chronographs & vintage dials guarded by PIN Escrow.',
        body: 'Verify bezel engravings and movement accuracy at collection before releasing funds to the shop.',
        image: '/src/assets/images/item_chronograph_watch_1796017923833.jpg',
        imageAlt: 'Stainless steel chronograph watch listed on ecom',
        primaryAction: browseAction('Explore Watches', { category: 'watches', format: 'all' }, 'primary'),
        secondaryAction: browseAction('Live Watch Auctions', { category: 'watches', format: 'auction' }, 'light'),
      },
      {
        id: 'feat-tools-workshop',
        kind: 'feature',
        kickerLeft: 'Tools & Hardware',
        kickerRight: 'Contractor Ready',
        headline: 'Cordless power tools, testers & heavy gear built to last.',
        body: 'Equip your workshop for a fraction of retail or cash out surplus tools with direct bank payouts.',
        image: '/src/assets/images/cat_tools_hardware_1796841581572.jpg',
        imageAlt: 'Cordless drills and workshop tools on ecom',
        primaryAction: browseAction('Browse Tools', { category: 'tools', format: 'all' }, 'primary'),
        secondaryAction: shopAction('List Your Tools', 'light'),
      },
      {
        id: 'feat-beauty-sports',
        kind: 'feature',
        kickerLeft: 'Beauty, Books & Outdoors',
        kickerRight: 'Circular Commerce',
        headline: 'From unopened skincare sets to trail bikes and university textbooks.',
        body: 'Keep high-value everyday items circulating safely across verified Kenyan buyers and independent shops.',
        image: '/src/assets/images/cat_sports_outdoors_1796022834634.jpg',
        imageAlt: 'Cycling helmets and outdoor sports equipment on ecom',
        primaryAction: browseAction('Shop Sports & Outdoors', { category: 'sports', format: 'all' }, 'primary'),
        secondaryAction: browseAction('Shop Beauty & Books', { category: 'beauty', format: 'all' }, 'light'),
      },
    ];

    // ALL active listed products (never capped — unique per listing id)
    const seenListingIds = new Set<string>();
    const activeListed = listings
      .filter((l) => {
        if (
          l.status !== 'active' ||
          l.id === excludeListingId ||
          !Array.isArray(l.images) ||
          !l.images[0] ||
          seenListingIds.has(l.id)
        ) {
          return false;
        }
        seenListingIds.add(l.id);
        return true;
      })
      .sort((a, b) => {
        const aScore =
          (a.isPromoted ? 4 : 0) +
          (a.videoUrl ? 3 : 0) +
          (a.bidCount > 0 ? 2 : 0) +
          (a.watcherIds?.length || 0) * 0.5 +
          (a.soldCount || 0) * 0.25;
        const bScore =
          (b.isPromoted ? 4 : 0) +
          (b.videoUrl ? 3 : 0) +
          (b.bidCount > 0 ? 2 : 0) +
          (b.watcherIds?.length || 0) * 0.5 +
          (b.soldCount || 0) * 0.25;
        return bScore - aScore || b.createdAt - a.createdAt;
      });

    const listingSlides: SlidingAdSlide[] = activeListed.map((lst) => {
      const shop =
        shopsById?.[lst.sellerId] ||
        (lst.sellerFirebaseUid ? shopsById?.[lst.sellerFirebaseUid] : undefined);
      const resolvedShopName = shop?.shopProfile?.shopName || lst.sellerShopName || lst.sellerName;
      const resolvedLocation =
        shop?.shopProfile?.shopAddress || lst.pickupCity || lst.location || 'Kenya';
      const displayPrice = lst.buyItNowPrice ?? lst.currentBid;
      const isAuctionOnly = lst.format === 'auction';
      const cleanDesc = (lst.description || '').replace(/\s+/g, ' ').trim();
      const shortDesc =
        cleanDesc.length > 155 ? `${cleanDesc.slice(0, 152).trim()}...` : cleanDesc;

      return {
        id: `listing-${lst.id}`,
        kind: 'listing',
        kickerLeft: `Listed on ecom · ${getCategoryLabel(lst.category)}`,
        kickerRight: `${lst.condition}${lst.videoUrl ? ' · Video Tour' : ''}`,
        headline: lst.title,
        body:
          shortDesc ||
          `Available from ${resolvedShopName} in ${resolvedLocation} with ecom 4-digit PIN escrow protection.`,
        image: lst.images[0],
        imageAlt: lst.title,
        listing: lst,
        shopName: resolvedShopName,
        shopLocation: resolvedLocation,
        primaryAction: {
          label: isAuctionOnly
            ? `Bid ${formatCurrency(displayPrice)}`
            : `View · ${formatCurrency(displayPrice)}`,
          tone: 'primary',
          onClick: () => {
            if (onSelectListing) {
              onSelectListing(lst.id);
            } else if (onNavigateBrowse) {
              onNavigateBrowse({ category: lst.category, format: 'all' });
            }
          },
        },
        secondaryAction: browseAction(
          `More ${getCategoryLabel(lst.category)}`,
          { category: lst.category, format: 'all' },
          'light'
        ),
      };
    });

    // Spotlight active customized Seller Storefronts with live inventory
    const shopSlides: SlidingAdSlide[] = [];
    if (shopsById) {
      const seenShops = new Set<string>();
      for (const shop of Object.values(shopsById)) {
        if (!shop || !shop.id || seenShops.has(shop.id)) continue;
        seenShops.add(shop.id);
        const shopActiveListings = activeListed.filter(
          (l) => l.sellerId === shop.id || (shop.firebaseUid && l.sellerFirebaseUid === shop.firebaseUid)
        );
        if (shopActiveListings.length === 0 || !shop.shopProfile?.shopName) continue;
        const heroItem = shopActiveListings[0];
        shopSlides.push({
          id: `shop-${shop.id}`,
          kind: 'shop',
          kickerLeft: 'Featured ecom Shop',
          kickerRight: `${shop.positivePercent}% Positive · ${shopActiveListings.length} Active`,
          headline: shop.shopProfile.heroHeadline || shop.shopProfile.shopName,
          body:
            shop.shopProfile.shopTagline ||
            shop.shopProfile.shopBio ||
            `Shop curated pre-owned deals from ${shop.shopProfile.shopName} in ${shop.shopProfile.shopAddress || shop.location}.`,
          image: shop.shopProfile.bannerUrl || heroItem.images[0],
          imageAlt: `${shop.shopProfile.shopName} storefront spotlight`,
          shopName: shop.shopProfile.shopName,
          shopLocation: shop.shopProfile.shopAddress || shop.location,
          primaryAction: {
            label: `Visit ${shop.shopProfile.shopName}`,
            tone: 'primary',
            onClick: () => {
              if (onViewSeller) {
                onViewSeller(shop.id);
              } else if (onSelectListing) {
                onSelectListing(heroItem.id);
              }
            },
          },
          secondaryAction: onSelectListing
            ? {
                label: 'View Flagship Item',
                tone: 'light',
                onClick: () => onSelectListing(heroItem.id),
              }
            : shopAction(),
        });
      }
    }

    return [...featurePool, ...listingSlides, ...shopSlides];
  }, [
    listings,
    shopsById,
    excludeListingId,
    onSelectListing,
    onNavigateBrowse,
    onOpenShop,
    onViewSeller,
    onOpenCare,
    onOpenOrders,
  ]);

  const slidesById = useMemo(() => {
    const map = new Map<string, SlidingAdSlide>();
    for (const s of slides) map.set(s.id, s);
    return map;
  }, [slides]);

  // Infinite non-repeating deck & rolling history state
  const deckStateRef = useRef<{
    epoch: number;
    unseenQueue: string[];
  }>({ epoch: 0, unseenQueue: [] });

  const pullNextNonRepeatingId = useCallback(
    (avoidId?: string): string => {
      if (slides.length === 0) return '';
      if (slides.length === 1) return slides[0].id;

      // Filter queue to currently valid slide IDs
      deckStateRef.current.unseenQueue = deckStateRef.current.unseenQueue.filter((id) =>
        slidesById.has(id)
      );

      if (deckStateRef.current.unseenQueue.length === 0) {
        deckStateRef.current.epoch += 1;
        deckStateRef.current.unseenQueue = buildNonRepeatingCycle(
          slides,
          `${sessionSaltRef.current}::cycle-${deckStateRef.current.epoch}`,
          avoidId
        );
      }

      let nextId = deckStateRef.current.unseenQueue.shift() || slides[0].id;
      if (nextId === avoidId && deckStateRef.current.unseenQueue.length > 0) {
        deckStateRef.current.unseenQueue.push(nextId);
        nextId = deckStateRef.current.unseenQueue.shift() || slides[0].id;
      }
      return nextId;
    },
    [slides, slidesById]
  );

  const [carousel, setCarousel] = useState<{
    history: string[];
    cursor: number;
    animDir: 'idle' | 'next' | 'prev';
  }>(() => ({
    history: [],
    cursor: 0,
    animDir: 'idle',
  }));

  // Seed initial timeline whenever slides become ready
  useEffect(() => {
    if (slides.length === 0) return;
    setCarousel((prev) => {
      const cleaned = prev.history.filter((id) => slidesById.has(id));
      if (cleaned.length >= 2) {
        const clampedCursor = Math.min(prev.cursor, cleaned.length - 1);
        return { ...prev, history: cleaned, cursor: clampedCursor };
      }
      deckStateRef.current = { epoch: 0, unseenQueue: [] };
      const first = pullNextNonRepeatingId();
      const second = pullNextNonRepeatingId(first);
      const third = pullNextNonRepeatingId(second);
      return {
        history: [first, second, third].filter(Boolean),
        cursor: 1,
        animDir: 'idle',
      };
    });
  }, [slides, slidesById, pullNextNonRepeatingId]);

  const commitTimerRef = useRef<number | null>(null);

  const commitTransition = useCallback(
    (dir: 'next' | 'prev') => {
      if (commitTimerRef.current !== null) {
        window.clearTimeout(commitTimerRef.current);
        commitTimerRef.current = null;
      }

      setCarousel((prev) => {
        if (prev.animDir !== dir || prev.history.length === 0) return prev;
        if (dir === 'next') {
          let nextCursor = prev.cursor + 1;
          const nextHistory = [...prev.history];
          while (nextHistory.length - 1 - nextCursor < 2) {
            const tail = nextHistory[nextHistory.length - 1];
            nextHistory.push(pullNextNonRepeatingId(tail));
          }
          // Bound rolling memory to 60 recent items without disrupting current position
          if (nextHistory.length > 60 && nextCursor > 20) {
            const drop = nextHistory.length - 50;
            nextHistory.splice(0, drop);
            nextCursor -= drop;
          }
          return { history: nextHistory, cursor: nextCursor, animDir: 'idle' };
        } else {
          let prevCursor = prev.cursor - 1;
          const nextHistory = [...prev.history];
          if (prevCursor <= 0) {
            const head = nextHistory[0];
            nextHistory.unshift(pullNextNonRepeatingId(head));
            prevCursor = 1;
          }
          return { history: nextHistory, cursor: prevCursor, animDir: 'idle' };
        }
      });

      setTotalShownCount((c) => c + 1);
    },
    [pullNextNonRepeatingId]
  );

  const startSlide = useCallback(
    (dir: 'next' | 'prev') => {
      if (slides.length <= 1) return;
      setCarousel((prev) => {
        if (prev.animDir !== 'idle') return prev;
        return { ...prev, animDir: dir };
      });
      if (commitTimerRef.current !== null) {
        window.clearTimeout(commitTimerRef.current);
      }
      commitTimerRef.current = window.setTimeout(() => {
        commitTransition(dir);
      }, SLIDE_DURATION_MS + 30);
    },
    [slides.length, commitTransition]
  );

  useEffect(() => {
    return () => {
      if (commitTimerRef.current !== null) {
        window.clearTimeout(commitTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (slides.length <= 1 || isPaused) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      startSlide('next');
    }, autoPlayMs);
    return () => window.clearInterval(timer);
  }, [slides.length, isPaused, autoPlayMs, startSlide]);

  if (slides.length === 0 || carousel.history.length === 0) return null;

  const currId = carousel.history[carousel.cursor] || slides[0].id;
  const prevId =
    carousel.history[Math.max(0, carousel.cursor - 1)] || slides[slides.length - 1].id;
  const nextId =
    carousel.history[Math.min(carousel.history.length - 1, carousel.cursor + 1)] || slides[0].id;

  const currentSlide = slidesById.get(currId) || slides[0];
  const prevSlide = slidesById.get(prevId) || slides[0];
  const nextSlide = slidesById.get(nextId) || slides[0];
  const paneSlides = [prevSlide, currentSlide, nextSlide];

  const trackTransform =
    carousel.animDir === 'next'
      ? 'translateX(-200%)'
      : carousel.animDir === 'prev'
      ? 'translateX(0%)'
      : 'translateX(-100%)';

  const outerBleedClass = fullWidth
    ? 'w-screen relative left-1/2 -translate-x-1/2 bg-[#f7f7f7] border-y border-[#e5e5e5] overflow-hidden text-[#191919]'
    : 'bg-[#f7f7f7] border border-[#e5e5e5] rounded-lg overflow-hidden text-[#191919]';

  const copyColumnPadding = fullWidth
    ? 'px-4 sm:px-8 lg:pl-[max(2.5rem,calc((100vw-1280px)/2+1.5rem))] lg:pr-12 py-6 sm:py-9'
    : 'p-5 sm:p-8 lg:p-10';

  return (
    <section
      aria-label="Featured ecom and marketplace spotlight"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
      className={`${outerBleedClass} ${className}`}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left Copy & Controls Column — completely separate from photography so wordings never block photos */}
        <div
          className={`lg:col-span-6 ${copyColumnPadding} flex flex-col justify-between gap-5 min-w-0 order-last lg:order-first`}
        >
          <div key={`${currentSlide.id}-${carousel.cursor}`} className="space-y-3.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-[#707070]">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="text-[#3665f3] font-semibold">{currentSlide.kickerLeft}</span>
                <span aria-hidden="true">·</span>
                <span>{currentSlide.kickerRight}</span>
              </div>
              <span className="font-mono text-[11px] text-[#707070] tabular-nums shrink-0">
                Spotlight #{String(totalShownCount).padStart(2, '0')} · {slides.length} Live Stories
              </span>
            </div>

            <h2
              style={{ fontFamily: 'var(--font-editorial)' }}
              className="text-2xl sm:text-[32px] font-bold tracking-tight leading-[1.16] text-[#191919] [text-wrap:balance] break-words"
            >
              {currentSlide.headline}
            </h2>

            {currentSlide.kind === 'listing' && currentSlide.listing && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[#191919] pt-0.5 tabular-nums">
                <span className="font-mono font-bold text-base text-[#191919]">
                  {formatCurrency(
                    currentSlide.listing.buyItNowPrice ?? currentSlide.listing.currentBid
                  )}
                </span>
                <span aria-hidden="true" className="text-[#707070]">
                  ·
                </span>
                <span className="font-medium text-[#3665f3]">{currentSlide.shopName}</span>
                <span aria-hidden="true" className="text-[#707070]">
                  ·
                </span>
                <span className="text-[#707070]">
                  {currentSlide.shopLocation} ·{' '}
                  {currentSlide.listing.format === 'auction'
                    ? `${currentSlide.listing.bidCount} bids`
                    : `${currentSlide.listing.stock} in stock`}
                </span>
              </div>
            )}

            {currentSlide.kind === 'shop' && currentSlide.shopName && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[#191919] pt-0.5">
                <span className="font-semibold text-[#3665f3]">{currentSlide.shopName}</span>
                {currentSlide.shopLocation && (
                  <>
                    <span aria-hidden="true" className="text-[#707070]">
                      ·
                    </span>
                    <span className="text-[#707070]">{currentSlide.shopLocation}</span>
                  </>
                )}
              </div>
            )}

            <p className="text-sm sm:text-base text-[#707070] leading-relaxed max-w-xl">
              {currentSlide.body}
            </p>

            <div className="pt-1 flex flex-wrap items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={currentSlide.primaryAction.onClick}
                className="inline-flex items-center gap-1.5 px-5 sm:px-6 py-2.5 bg-[#3665f3] hover:bg-[#2851d8] text-white text-xs sm:text-sm font-semibold rounded-full transition-colors whitespace-nowrap"
              >
                <span>{currentSlide.primaryAction.label}</span>
                <ArrowUpRight className="w-4 h-4 shrink-0" />
              </button>
              {currentSlide.secondaryAction && (
                <button
                  type="button"
                  onClick={currentSlide.secondaryAction.onClick}
                  className={
                    currentSlide.secondaryAction.tone === 'ghost'
                      ? 'px-3 py-2 text-xs sm:text-sm font-semibold text-[#191919] hover:text-[#3665f3] underline underline-offset-4 whitespace-nowrap'
                      : 'px-5 py-2.5 border border-[#3665f3] text-[#3665f3] hover:bg-blue-50/80 text-xs sm:text-sm font-semibold rounded-full transition-colors whitespace-nowrap'
                  }
                >
                  {currentSlide.secondaryAction.label}
                </button>
              )}
            </div>
          </div>

          {/* Infinite Stream Navigation Controls */}
          {slides.length > 1 && (
            <div className="pt-3 border-t border-[#e5e5e5] flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#707070] font-medium">
                Continuous unique discovery · Never repeats back-to-back
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsPaused((p) => !p)}
                  aria-label={isPaused ? 'Resume sliding ads' : 'Pause sliding ads'}
                  className="w-9 h-9 rounded-full bg-white border border-[#e5e5e5] hover:border-[#3665f3] text-[#707070] hover:text-[#191919] flex items-center justify-center transition-colors"
                >
                  {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => startSlide('prev')}
                  aria-label="Previous featured ad"
                  className="w-9 h-9 rounded-full bg-white border border-[#e5e5e5] hover:border-[#3665f3] text-[#191919] flex items-center justify-center transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => startSlide('next')}
                  aria-label="Next featured ad"
                  className="w-9 h-9 rounded-full bg-white border border-[#e5e5e5] hover:border-[#3665f3] text-[#191919] flex items-center justify-center transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Photo Column — 100% Unobstructed Infinite Carousel Track */}
        <div
          onClick={currentSlide.primaryAction.onClick}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              currentSlide.primaryAction.onClick();
            }
          }}
          aria-label={currentSlide.imageAlt}
          className="lg:col-span-6 order-first lg:order-last bg-white border-b lg:border-b-0 lg:border-l border-[#e5e5e5] relative overflow-hidden aspect-[16/10] lg:aspect-auto lg:min-h-[360px] cursor-pointer group"
        >
          <div
            onTransitionEnd={() => {
              if (carousel.animDir === 'next' || carousel.animDir === 'prev') {
                commitTransition(carousel.animDir);
              }
            }}
            className={`flex h-full w-full ${
              carousel.animDir === 'idle'
                ? 'transition-none'
                : 'transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]'
            }`}
            style={{ transform: trackTransform }}
          >
            {paneSlides.map((sl, slotIdx) => (
              <div
                key={`${slotIdx}-${sl.id}`}
                className="w-full h-full shrink-0 bg-white overflow-hidden"
              >
                {sl.kind === 'listing' ? (
                  <ListingVisual
                    src={sl.image}
                    alt={sl.imageAlt}
                    className="w-full h-full transition-transform duration-500 group-hover:scale-[1.02]"
                  />
                ) : (
                  <img
                    src={sl.image}
                    alt={sl.imageAlt}
                    loading="eager"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.02]"
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
