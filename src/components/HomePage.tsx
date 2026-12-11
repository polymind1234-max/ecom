import { ChevronRight, Headset, MapPin, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CATEGORIES,
  CUSTOMER_CARE_EMAIL,
  PICKUP_STATIONS,
  formatCurrency,
  type CategoryMeta,
} from '../utils/format';
import { EcomLogo } from './EcomLogo';
import { MarketplaceAd, SlidingMarketplaceAd } from './MarketplaceAd';
import { ProductCard } from './ProductCard';
import { PWAInstallButton } from './PWAInstallButton';
import type { AppMode, CategoryId, Listing, UserPublic } from '../types';
import type { AppRoute } from './Header';

interface HomePageProps {
  listings: Listing[];
  shopsById?: Record<string, UserPublic>;
  categoryCounts: Record<string, number>;
  recentlyViewed: Listing[];
  now: number;
  watchedIds: Set<string>;
  cartQtyById?: Record<string, number>;
  currentUserId?: string;
  appMode?: AppMode;
  onToggleWatch: (listingId: string) => void;
  onSelectListing: (listingId: string) => void;
  onAddToCart?: (listingId: string) => void;
  onOpenCare?: (tab?: 'contact' | 'track' | 'faq') => void;
  onNavigate: (
    route: AppRoute,
    options?: { category?: CategoryId; format?: 'all' | 'auction' | 'buy_it_now' }
  ) => void;
  onSwitchToBuyer?: () => void;
  onSwitchToSeller: () => void;
  onOpenAuth?: () => void;
}

const CATEGORY_GROUPS: CategoryMeta['group'][] = [
  'All',
  'Tech & Media',
  'Style & Personal',
  'Living & Kids',
  'Gear & Wheels',
];

export function HomePage({
  listings,
  shopsById,
  categoryCounts,
  now,
  watchedIds,
  cartQtyById,
  currentUserId,
  appMode = 'buyer',
  onToggleWatch,
  onSelectListing,
  onAddToCart,
  onOpenCare,
  onNavigate,
  onSwitchToBuyer,
  onSwitchToSeller,
  onOpenAuth,
}: HomePageProps) {
  const [activeGroup, setActiveGroup] = useState<CategoryMeta['group']>('All');
  const [showAllCats, setShowAllCats] = useState(false);

  const allCategories = useMemo(() => CATEGORIES.filter((c) => c.id !== 'all'), []);
  const groupFiltered = useMemo(
    () =>
      activeGroup === 'All'
        ? allCategories
        : allCategories.filter((c) => c.group === activeGroup),
    [allCategories, activeGroup]
  );
  const visibleCategories =
    activeGroup === 'All' && !showAllCats ? groupFiltered.slice(0, 10) : groupFiltered;

  const activeAuctions = useMemo(
    () =>
      listings
        .filter((l) => l.status === 'active' && (l.format === 'auction' || l.format === 'both'))
        .sort((a, b) => a.endsAt - b.endsAt)
        .slice(0, 5),
    [listings]
  );

  const featuredFixedPrice = useMemo(
    () =>
      listings
        .filter((l) => l.status === 'active' && (l.format === 'buy_it_now' || l.format === 'both'))
        .slice(0, 10),
    [listings]
  );

  return (
    <div className="bg-white text-[#191919]">
      <div className="max-w-[1280px] mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-10">
        {/* 1. Variation 5 Hero Banner with Mode Toggle */}
        <section className="bg-[#f7f7f7] border border-[#e5e5e5] rounded-lg p-4 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 items-center min-w-0">
          <div className="lg:col-span-7 space-y-4 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-[#707070]">
              <span className="text-[#3665f3] font-semibold">Open Worldwide</span>
              <span aria-hidden="true">·</span>
              <span>{PICKUP_STATIONS.length} Kenyan Pick-up Stations</span>
              <span aria-hidden="true">·</span>
              <span>M-Pesa Express &amp; Pay on Delivery</span>
            </div>

            <h1 className="font-display text-2xl sm:text-[38px] font-extrabold tracking-tight leading-[1.14] text-[#191919] [text-wrap:balance] break-words">
              Pre-owned items at prices you&apos;ll love.
            </h1>

            <p className="text-sm sm:text-base text-[#707070] max-w-xl leading-relaxed">
              Sell what you no longer use. Order pre-owned safely. Payments stay protected in escrow until you claim your order with your 4-digit delivery PIN.
            </p>

            <div className="pt-1 flex flex-wrap items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => onNavigate('browse', { format: 'all', category: 'all' })}
                className="px-5 sm:px-6 py-2.5 bg-[#3665f3] hover:bg-[#2851d8] text-white text-sm font-semibold rounded-full transition-colors whitespace-nowrap"
              >
                Shop All Deals
              </button>
              <button
                type="button"
                onClick={onSwitchToSeller}
                className="px-5 sm:px-6 py-2.5 border border-[#3665f3] text-[#3665f3] hover:bg-blue-50/80 text-sm font-semibold rounded-full transition-colors whitespace-nowrap"
              >
                Open My ecom Shop
              </button>
              {!currentUserId && onOpenAuth && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="px-3 sm:px-4 py-2 text-sm font-medium text-[#191919] hover:text-[#3665f3] underline underline-offset-4 whitespace-nowrap"
                >
                  Sign in or register
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col gap-3 min-w-0">
            {/* Variation 5 Mode Toggle neatly placed in Hero */}
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <div className="inline-flex items-center p-1 bg-[#e5e5e5] rounded-full max-w-full">
                <button
                  type="button"
                  onClick={() => {
                    onSwitchToBuyer?.();
                  }}
                  className={`px-3 sm:px-4 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
                    appMode === 'buyer'
                      ? 'bg-white text-[#191919] shadow-xs'
                      : 'text-[#707070] hover:text-[#191919]'
                  }`}
                >
                  Buyer Shop
                </button>
                <button
                  type="button"
                  onClick={onSwitchToSeller}
                  className={`px-3 sm:px-4 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
                    appMode === 'seller'
                      ? 'bg-[#191919] text-white shadow-xs'
                      : 'text-[#707070] hover:text-[#191919]'
                  }`}
                >
                  My ecom Shop
                </button>
              </div>
              <PWAInstallButton variant="topbar" label="App Shortcut" />
            </div>

            <div className="relative aspect-[16/10] rounded-lg overflow-hidden border border-[#e5e5e5] bg-white">
              <img
                src="/src/assets/images/hero_emart_showcase_1796017923294.jpg"
                alt="Curated pre-owned marketplace showcase"
                loading="eager"
                decoding="async"
                fetchPriority="high"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#707070]">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#3665f3] shrink-0" />
                <span>{PICKUP_STATIONS.length} real Pick-up Stations across Kenya</span>
              </span>
              {onOpenCare && (
                <button
                  type="button"
                  onClick={() => onOpenCare('contact')}
                  className="inline-flex items-center gap-1 font-medium text-[#3665f3] hover:underline"
                >
                  <Headset className="w-3.5 h-3.5 shrink-0" />
                  <span>Care · {CUSTOMER_CARE_EMAIL}</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* 2. 5-Column Explore Trending Categories & Live Items */}
        <section>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 mb-5 border-b border-[#e5e5e5]">
            <div className="flex items-baseline gap-4">
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#191919]">
                Explore Trending Categories
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('browse', { category: 'all', format: 'all' })}
                className="inline-flex items-center gap-0.5 text-sm font-semibold text-[#3665f3] hover:underline whitespace-nowrap"
              >
                <span>See all</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1 bg-[#f7f7f7] border border-[#e5e5e5] p-1 rounded-full overflow-x-auto max-w-full">
              {CATEGORY_GROUPS.map((grp) => (
                <button
                  key={grp}
                  type="button"
                  onClick={() => {
                    setActiveGroup(grp);
                    setShowAllCats(false);
                  }}
                  className={`px-3.5 py-1 text-xs font-medium rounded-full transition-colors whitespace-nowrap shrink-0 ${
                    activeGroup === grp
                      ? 'bg-white text-[#191919] shadow-xs font-semibold'
                      : 'text-[#707070] hover:text-[#191919]'
                  }`}
                >
                  {grp}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-5">
            {visibleCategories.map((cat) => {
              const catListings = listings.filter((l) => l.category === cat.id && l.status === 'active');
              const count = categoryCounts[cat.id] ?? catListings.length;
              const minPrice =
                catListings.length > 0
                  ? Math.min(...catListings.map((l) => l.buyItNowPrice ?? l.currentBid))
                  : null;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onNavigate('browse', { category: cat.id, format: 'all' })}
                  className="group min-w-0 text-left flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div className="relative aspect-square w-full bg-[#f7f7f7] border border-[#e5e5e5] rounded-lg overflow-hidden mb-2.5">
                    {cat.image ? (
                      <img
                        src={cat.image}
                        alt={cat.label}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    ) : (
                      <div
                        className={`w-full h-full flex flex-col items-center justify-center ${
                          cat.accentBg || 'bg-[#f7f7f7] text-[#191919]'
                        }`}
                      >
                        <span className="font-display text-3xl font-extrabold tracking-tight">
                          {cat.monogram || cat.shortLabel.slice(0, 2).toUpperCase()}
                        </span>
                      </div>
                    )}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/25 via-black/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                    />
                  </div>
                  <div className="text-sm font-semibold text-[#191919] group-hover:text-[#3665f3] group-hover:underline line-clamp-1 leading-snug">
                    {cat.label}
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-[#707070] mt-1 tabular-nums">
                    {minPrice !== null ? (
                      <span className="font-bold text-[#191919]">From {formatCurrency(minPrice)}</span>
                    ) : (
                      <span>{cat.group}</span>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>
                      {count} {count === 1 ? 'listing' : 'listings'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {activeGroup === 'All' && groupFiltered.length > 10 && (
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={() => setShowAllCats((v) => !v)}
                className="px-5 py-2 border border-[#e5e5e5] hover:border-[#3665f3] hover:text-[#3665f3] text-[#191919] text-xs font-semibold rounded-full transition-colors"
              >
                {showAllCats
                  ? 'Show fewer categories'
                  : `Show all ${groupFiltered.length} categories`}
              </button>
            </div>
          )}
        </section>

        {/* Big Sliding Variation 5 Feature & Live Product Ad Carousel (Full-Screen Edge-to-Edge) */}
        <SlidingMarketplaceAd
          placement="home"
          listings={listings}
          shopsById={shopsById}
          onSelectListing={onSelectListing}
          onNavigateBrowse={(opts) => onNavigate('browse', opts)}
          onOpenShop={onSwitchToSeller}
          onOpenCare={onOpenCare}
        />

        {/* 3. Live Marketplace Feed (or Clean Call-to-Sell when empty) */}
        {listings.length === 0 ? (
          <section className="bg-[#f7f7f7] border border-[#e5e5e5] rounded-lg p-8 sm:p-10 text-center">
            <h2 className="font-display text-xl font-bold text-[#191919]">
              Ready for your first pre-owned item
            </h2>
            <p className="text-sm text-[#707070] mt-2 max-w-md mx-auto">
              Open My ecom Shop to create your shop profile, upload photos or video, set your price, and attach your bank account for payouts.
            </p>
            <button
              type="button"
              onClick={onSwitchToSeller}
              className="mt-5 px-6 py-2.5 bg-[#3665f3] hover:bg-[#2851d8] text-white text-sm font-semibold rounded-full transition-colors"
            >
              Open My ecom Shop
            </button>
          </section>
        ) : (
          <section className="space-y-8">
            {featuredFixedPrice.length > 0 && (
              <div>
                <div className="flex items-baseline justify-between pb-3 mb-5 border-b border-[#e5e5e5]">
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#191919]">
                    Top Pre-Owned Deals
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('browse', { format: 'buy_it_now' })}
                    className="inline-flex items-center gap-0.5 text-sm font-semibold text-[#3665f3] hover:underline whitespace-nowrap"
                  >
                    <span>See all</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-5">
                  {featuredFixedPrice.map((listing) => (
                    <ProductCard
                      key={listing.id}
                      listing={listing}
                      sellerShop={
                        shopsById?.[listing.sellerId] ||
                        (listing.sellerFirebaseUid ? shopsById?.[listing.sellerFirebaseUid] : undefined)
                      }
                      now={now}
                      isWatched={watchedIds.has(listing.id)}
                      isWinning={Boolean(currentUserId && listing.highBidderId === currentUserId)}
                      cartQuantity={cartQtyById?.[listing.id] || 0}
                      onToggleWatch={onToggleWatch}
                      onSelect={onSelectListing}
                      onAddToCart={onAddToCart}
                    />
                  ))}
                </div>
              </div>
            )}

            {activeAuctions.length > 0 && (
              <div>
                <div className="flex items-baseline justify-between pb-3 mb-5 border-b border-[#e5e5e5]">
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#191919]">
                    Live Pre-Owned Auctions
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('browse', { format: 'auction' })}
                    className="inline-flex items-center gap-0.5 text-sm font-semibold text-[#3665f3] hover:underline whitespace-nowrap"
                  >
                    <span>See all</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-5">
                  {activeAuctions.map((listing) => (
                    <ProductCard
                      key={listing.id}
                      listing={listing}
                      sellerShop={
                        shopsById?.[listing.sellerId] ||
                        (listing.sellerFirebaseUid ? shopsById?.[listing.sellerFirebaseUid] : undefined)
                      }
                      now={now}
                      isWatched={watchedIds.has(listing.id)}
                      isWinning={Boolean(currentUserId && listing.highBidderId === currentUserId)}
                      cartQuantity={cartQtyById?.[listing.id] || 0}
                      onToggleWatch={onToggleWatch}
                      onSelect={onSelectListing}
                      onAddToCart={onAddToCart}
                    />
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* 4. Editorial ecom Marketplace Campaigns */}
        <section aria-label="Featured ecom Marketplace Highlights" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#e5e5e5]">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#191919] flex flex-wrap items-center gap-2">
              <span>Inside the</span>
              <EcomLogo size="sm" className="translate-y-[2px]" />
              <span>Marketplace</span>
            </h2>
            <span className="text-xs font-medium text-[#707070]">
              Escrow safety · Nationwide stations · Direct bank payouts
            </span>
          </div>

          {/* Primary Campaign Feature Ad (Full-Screen Edge-to-Edge split — image completely unobstructed) */}
          <article className="w-screen relative left-1/2 -translate-x-1/2 bg-[#f7f7f7] border-y border-[#e5e5e5] overflow-hidden text-[#191919] grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-6 px-5 sm:px-10 lg:pl-[max(2.5rem,calc((100vw-1280px)/2+1.5rem))] lg:pr-12 py-7 sm:py-10 flex flex-col justify-center space-y-3.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#707070]">
                <span className="text-[#3665f3] font-semibold">ecom Protected Commerce</span>
                <span aria-hidden="true">·</span>
                <span>M-Pesa, Card &amp; Pay on Delivery</span>
              </div>
              <h3
                style={{ fontFamily: 'var(--font-editorial)' }}
                className="text-2xl sm:text-4xl font-semibold tracking-tight leading-[1.15] text-[#191919] [text-wrap:balance]"
              >
                Second-hand finds, verified before money moves.
              </h3>
              <p className="text-sm sm:text-base text-[#707070] leading-relaxed max-w-xl">
                Buyers pay into escrow and inspect items at any of {PICKUP_STATIONS.length} Kenyan Pick-up Stations. Sellers release funds instantly when the buyer shares their private 4-digit handover PIN.
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('browse', { category: 'all', format: 'all' })}
                  className="px-5 py-2.5 bg-[#3665f3] hover:bg-[#2851d8] text-white text-xs sm:text-sm font-semibold rounded-full transition-colors whitespace-nowrap"
                >
                  Browse All Listings
                </button>
                {onOpenCare && (
                  <button
                    type="button"
                    onClick={() => onOpenCare('faq')}
                    className="px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#191919] hover:text-[#3665f3] hover:underline underline-offset-4 whitespace-nowrap"
                  >
                    Read 4-Digit PIN Rules
                  </button>
                )}
              </div>
            </div>
            <div className="lg:col-span-6 order-first lg:order-last aspect-[16/10] lg:aspect-auto lg:min-h-[340px] bg-white border-b lg:border-b-0 lg:border-l border-[#e5e5e5] overflow-hidden">
              <img
                src="/src/assets/images/cat_furniture_decor_1796841578882.jpg"
                alt="Curated living space furniture and lighting on ecom marketplace"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center"
              />
            </div>
          </article>

          {/* Secondary Two-Column Marketplace Ads (Unobstructed top image + Variation 5 copy below) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <article className="bg-[#f7f7f7] border border-[#e5e5e5] rounded-lg overflow-hidden text-[#191919] flex flex-col">
              <div className="aspect-[16/10] w-full bg-white border-b border-[#e5e5e5] overflow-hidden shrink-0">
                <img
                  src="/src/assets/images/cat_bags_accessories_1796841578069.jpg"
                  alt="Leather weekender bag and accessories sold through My ecom Shop"
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center"
                />
              </div>
              <div className="p-6 sm:p-7 space-y-2.5 flex-1 flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs text-[#707070]">
                    <span className="text-[#3665f3] font-semibold">My ecom Shop</span>
                    <span aria-hidden="true">·</span>
                    <span>Direct Bank Settlement</span>
                  </div>
                  <h3
                    style={{ fontFamily: 'var(--font-editorial)' }}
                    className="text-xl sm:text-2xl font-semibold tracking-tight leading-snug text-[#191919] [text-wrap:balance]"
                  >
                    Open your shop. Withdraw clear earnings to your bank.
                  </h3>
                  <p className="text-xs sm:text-sm text-[#707070] leading-relaxed max-w-md">
                    Customize your storefront contact card, track station drop-offs, and transfer net payouts after final fees directly to your linked bank account.
                  </p>
                </div>
                <div className="pt-1.5">
                  <button
                    type="button"
                    onClick={onSwitchToSeller}
                    className="px-5 py-2 bg-[#3665f3] hover:bg-[#2851d8] text-white text-xs font-semibold rounded-full transition-colors whitespace-nowrap"
                  >
                    Open My ecom Shop
                  </button>
                </div>
              </div>
            </article>

            <article className="bg-[#f7f7f7] border border-[#e5e5e5] rounded-lg overflow-hidden text-[#191919] flex flex-col">
              <div className="aspect-[16/10] w-full bg-white border-b border-[#e5e5e5] overflow-hidden shrink-0">
                <img
                  src="/src/assets/images/item_leica_camera_1796017924116.jpg"
                  alt="Pre-owned rangefinder camera and studio audio equipment on ecom"
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center"
                />
              </div>
              <div className="p-6 sm:p-7 space-y-2.5 flex-1 flex flex-col justify-between">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs text-[#707070]">
                    <span className="text-[#3665f3] font-semibold">Cameras, Audio &amp; Flagship Tech</span>
                    <span aria-hidden="true">·</span>
                    <span>Real Seller Photos</span>
                  </div>
                  <h3
                    style={{ fontFamily: 'var(--font-editorial)' }}
                    className="text-xl sm:text-2xl font-semibold tracking-tight leading-snug text-[#191919] [text-wrap:balance]"
                  >
                    Tested optics, phones, and watches without guesswork.
                  </h3>
                  <p className="text-xs sm:text-sm text-[#707070] leading-relaxed max-w-md">
                    Message local shops directly, inspect serial numbers or cosmetic notes, and bid live or buy outright at transparent prices.
                  </p>
                </div>
                <div className="pt-1.5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('browse', { category: 'phones', format: 'all' })}
                    className="px-5 py-2 bg-white border border-[#e5e5e5] hover:border-[#3665f3] text-[#191919] text-xs font-semibold rounded-full transition-colors whitespace-nowrap"
                  >
                    Browse Phones &amp; Tech
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('browse', { category: 'cameras', format: 'all' })}
                    className="text-xs font-semibold text-[#3665f3] hover:underline underline-offset-4 whitespace-nowrap"
                  >
                    Explore Cameras
                  </button>
                </div>
              </div>
            </article>
          </div>

          {/* Tertiary Three-Column Editorial Ad Row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <MarketplaceAd
              adId="sneakers_drops"
              variant="card"
              actions={[
                {
                  label: 'Shop Bags & Style',
                  tone: 'light',
                  onClick: () => onNavigate('browse', { category: 'bags', format: 'all' }),
                },
              ]}
            />
            <MarketplaceAd
              adId="chronograph_auctions"
              variant="card"
              actions={[
                {
                  label: 'Bid Live Auctions',
                  tone: 'primary',
                  onClick: () => onNavigate('browse', { category: 'watches', format: 'auction' }),
                },
              ]}
            />
            <MarketplaceAd
              adId="beauty_wellness"
              variant="card"
              actions={[
                {
                  label: 'Shop Beauty & Care',
                  tone: 'light',
                  onClick: () => onNavigate('browse', { category: 'beauty', format: 'all' }),
                },
              ]}
            />
          </div>
        </section>

        {/* 5. Variation 5 Warm Amber Highlight Protection Banner */}
        <section className="bg-[#fffde7] border border-[#fff9c4] rounded-lg p-6 sm:p-7 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-10 h-10 rounded-full bg-[#fff9c4] text-[#996600] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-base sm:text-lg font-bold text-[#191919]">
                Safe Handover via 4-Digit Delivery PIN
              </h2>
              <p className="text-xs sm:text-sm text-[#707070] max-w-2xl leading-relaxed">
                Buyer payments stay held safely until handover is confirmed with your Ownership Pass and National ID at any of our {PICKUP_STATIONS.length} Pick-up Stations. Automatic 5.2%–10% tiered protection covers every order.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onSwitchToSeller}
              className="px-4 py-2 bg-[#191919] hover:bg-black text-white text-xs font-semibold rounded-full transition-colors whitespace-nowrap"
            >
              Open My ecom Shop
            </button>
            {onOpenCare && (
              <button
                type="button"
                onClick={() => onOpenCare('track')}
                className="px-4 py-2 bg-white border border-[#e5e5e5] hover:border-[#3665f3] text-[#191919] text-xs font-semibold rounded-full transition-colors whitespace-nowrap"
              >
                Track Order
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
