import {
  ArrowLeft,
  Award,
  Check,
  Clock,
  Copy,
  Edit3,
  Heart,
  Mail,
  MapPin,
  Megaphone,
  MessageSquare,
  Phone,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  Store,
  Tag,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { FeedbackEntry, Listing, UserPublic } from '../types';
import { scoreCassiniListing } from '../utils/cassini';
import { formatCurrency, PICKUP_STATIONS } from '../utils/format';
import {
  formatPromoRuleLabel,
  getActiveShopPromotions,
  getListingPromoPrice,
} from '../utils/promotions';
import { ListingVisual } from './ListingVisual';
import { ProductCard } from './ProductCard';

export interface StorefrontBannerPreset {
  id: string;
  label: string;
  image: string;
}

export const STOREFRONT_BANNER_PRESETS: StorefrontBannerPreset[] = [
  {
    id: 'emart_showcase',
    label: 'Marketplace Curated',
    image: '/src/assets/images/hero_emart_showcase_1796017923294.jpg',
  },
  {
    id: 'tech_computing',
    label: 'Tech & Computing Studio',
    image: '/src/assets/images/cat_computing_gaming_1796022833839.jpg',
  },
  {
    id: 'audio_gear',
    label: 'Audio & Instruments',
    image: '/src/assets/images/item_synthesizer_audio_1796017925719.jpg',
  },
  {
    id: 'watches_luxury',
    label: 'Timepieces & Luxury',
    image: '/src/assets/images/item_chronograph_watch_1796017923833.jpg',
  },
  {
    id: 'cameras_editorial',
    label: 'Cameras & Optics',
    image: '/src/assets/images/item_leica_camera_1796017924116.jpg',
  },
  {
    id: 'home_appliances',
    label: 'Home & Living',
    image: '/src/assets/images/cat_home_appliances_1796022832875.jpg',
  },
  {
    id: 'streetwear_drops',
    label: 'Fashion & Footwear',
    image: '/src/assets/images/item_sneakers_limited_1796017925326.jpg',
  },
  {
    id: 'motors_workshop',
    label: 'Motors & Hardware',
    image: '/src/assets/images/cat_motors_bikes_1796022834798.jpg',
  },
];

export function resolveStorefrontBanner(
  bannerUrl?: string,
  bannerPreset?: string
): string {
  if (bannerUrl && bannerUrl.trim()) return bannerUrl.trim();
  const preset = STOREFRONT_BANNER_PRESETS.find((p) => p.id === bannerPreset);
  return preset ? preset.image : STOREFRONT_BANNER_PRESETS[0].image;
}

type StorefrontTab = 'shop' | 'on_sale' | 'about' | 'reviews';

interface StorefrontPageProps {
  seller: UserPublic;
  listings: Listing[];
  feedback: FeedbackEntry[];
  isFollowing: boolean;
  currentUser: UserPublic | null;
  now: number;
  watchedIds: Set<string>;
  cartQuantities: Record<string, number>;
  onBack: () => void;
  onSelectListing: (listingId: string) => void;
  onToggleWatch: (listingId: string) => void;
  onAddToCart: (listingId: string) => void;
  onToggleFollow: (sellerId: string) => Promise<void>;
  onOpenSellerBuilder?: () => void;
  onMessageSeller?: (listingId: string, sellerId: string) => void;
}

export function StorefrontPage({
  seller,
  listings,
  feedback,
  isFollowing,
  currentUser,
  now,
  watchedIds,
  cartQuantities,
  onBack,
  onSelectListing,
  onToggleWatch,
  onAddToCart,
  onToggleFollow,
  onOpenSellerBuilder,
  onMessageSeller,
}: StorefrontPageProps) {
  const sp = seller.shopProfile;
  const accentColor = sp?.accentColor || '#3665f3';
  const layoutTheme = sp?.layoutTheme || 'classic_grid';
  const shopName = sp?.shopName || `${seller.displayName}'s Shop`;
  const isOwner = Boolean(
    currentUser &&
      (currentUser.id === seller.id ||
        (currentUser.firebaseUid && currentUser.firebaseUid === seller.firebaseUid))
  );

  const [activeTab, setActiveTab] = useState<StorefrontTab>('shop');
  const [selectedStoreCategoryId, setSelectedStoreCategoryId] = useState<string>('all');
  const [storeQuery, setStoreQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<'all' | 'auction' | 'buy_it_now'>('all');
  const [sortBy, setSortBy] = useState<
    'best_match' | 'price_asc' | 'price_desc' | 'ending_soonest' | 'newly_listed'
  >('best_match');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);

  useEffect(() => {
    setActiveTab('shop');
    setSelectedStoreCategoryId('all');
    setStoreQuery('');
    setFormatFilter('all');
  }, [seller.id]);

  const activePromos = useMemo(
    () => getActiveShopPromotions(seller, now),
    [seller, now]
  );

  const sellerActiveListings = useMemo(
    () =>
      listings.filter(
        (l) =>
          (l.sellerId === seller.id ||
            (seller.firebaseUid && l.sellerFirebaseUid === seller.firebaseUid)) &&
          l.status !== 'suspended'
      ),
    [listings, seller.id, seller.firebaseUid]
  );

  const storeCategories = useMemo(
    () =>
      [...(sp?.storeCategories || [])].sort(
        (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
      ),
    [sp?.storeCategories]
  );

  const categoryItemCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const l of sellerActiveListings) {
      if (l.status === 'active' && l.storeCategoryId) {
        counts[l.storeCategoryId] = (counts[l.storeCategoryId] || 0) + 1;
      }
    }
    return counts;
  }, [sellerActiveListings]);

  const onSaleListings = useMemo(
    () =>
      sellerActiveListings.filter((l) => {
        if (l.status !== 'active') return false;
        const promo = getListingPromoPrice(l, seller, now);
        return Boolean(promo.appliedPromo);
      }),
    [sellerActiveListings, seller, now]
  );

  const featuredListings = useMemo(() => {
    const ids = sp?.featuredListingIds || [];
    if (ids.length === 0) return [];
    const byId = new Map(sellerActiveListings.map((l) => [l.id, l]));
    return ids
      .map((id) => byId.get(id))
      .filter((l): l is Listing => Boolean(l && l.status === 'active'));
  }, [sp?.featuredListingIds, sellerActiveListings]);

  const filteredListings = useMemo(() => {
    const qTokens = storeQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const pool = activeTab === 'on_sale' ? onSaleListings : sellerActiveListings;

    const filtered = pool.filter((item) => {
      if (item.status !== 'active') return false;
      if (
        activeTab === 'shop' &&
        selectedStoreCategoryId !== 'all' &&
        item.storeCategoryId !== selectedStoreCategoryId
      ) {
        return false;
      }
      if (formatFilter === 'auction' && item.format === 'buy_it_now') return false;
      if (formatFilter === 'buy_it_now' && item.format === 'auction') return false;
      if (qTokens.length > 0) {
        const hay = `${item.title} ${item.subtitle || ''} ${item.description} ${Object.values(
          item.specifics || {}
        ).join(' ')}`.toLowerCase();
        for (const tok of qTokens) {
          if (!hay.includes(tok)) return false;
        }
      }
      return true;
    });

    const getEffPrice = (item: Listing) =>
      (item.format === 'buy_it_now' ? item.buyItNowPrice ?? item.currentBid : item.currentBid) +
      item.shippingCost;

    return [...filtered].sort((a, b) => {
      if (sortBy === 'best_match') {
        const sa = scoreCassiniListing(a, seller, storeQuery, now).totalScore;
        const sb = scoreCassiniListing(b, seller, storeQuery, now).totalScore;
        return sb - sa || b.createdAt - a.createdAt;
      }
      if (sortBy === 'price_asc') return getEffPrice(a) - getEffPrice(b);
      if (sortBy === 'price_desc') return getEffPrice(b) - getEffPrice(a);
      if (sortBy === 'ending_soonest') return a.endsAt - b.endsAt;
      return b.createdAt - a.createdAt;
    });
  }, [
    activeTab,
    onSaleListings,
    sellerActiveListings,
    selectedStoreCategoryId,
    formatFilter,
    storeQuery,
    sortBy,
    seller,
    now,
  ]);

  const pickupHub = useMemo(
    () =>
      sp?.pickupStationId
        ? PICKUP_STATIONS.find((s) => s.id === sp.pickupStationId)
        : undefined,
    [sp?.pickupStationId]
  );

  const heroImage = resolveStorefrontBanner(sp?.bannerUrl, sp?.bannerPreset);
  const shareUrl = useMemo(() => {
    const slug = sp?.shopSlug || seller.id;
    return `${window.location.origin}/?shop=${encodeURIComponent(slug)}`;
  }, [sp?.shopSlug, seller.id]);

  const handleCopyPromo = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleFollowClick = async () => {
    if (followBusy) return;
    setFollowBusy(true);
    try {
      await onToggleFollow(seller.id);
    } finally {
      setFollowBusy(false);
    }
  };

  const sectionOrder = sp?.sectionOrder || [
    'promotions',
    'featured',
    'categories',
    'catalog',
  ];

  const primaryInquiryListing = sellerActiveListings.find((l) => l.status === 'active') || sellerActiveListings[0];

  const gridColsClass =
    layoutTheme === 'boutique_minimal'
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6'
      : 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5';

  return (
    <div className="bg-white min-h-[75vh]">
      {sp?.announcementBar && (
        <div
          className="text-white text-xs sm:text-sm font-medium py-2 px-4 text-center"
          style={{ backgroundColor: accentColor }}
        >
          {sp.announcementBar}
        </div>
      )}

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-6 space-y-6">
        {/* Back + Quick Share Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#707070] hover:text-[#191919] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Marketplace</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {isOwner && onOpenSellerBuilder && (
              <button
                type="button"
                onClick={onOpenSellerBuilder}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold border border-[#191919] text-[#191919] hover:bg-[#f7f7f7] transition-colors whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Customize Storefront</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold border border-[#e5e5e5] hover:border-[#191919] text-[#191919] transition-colors whitespace-nowrap"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Share2 className="w-3.5 h-3.5" />}
              <span>{copiedLink ? 'Store Link Copied' : 'Share Shop URL'}</span>
            </button>
          </div>
        </div>

        {/* Storefront Hero Banner — Unobstructed Side-by-Side Layout */}
        <section
          className={`border border-[#e5e5e5] rounded-2xl overflow-hidden ${
            layoutTheme === 'editorial_showcase' ? 'bg-[#f7f7f7]' : 'bg-white'
          }`}
        >
          <div className="h-1.5 w-full" style={{ backgroundColor: accentColor }} />
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="flex items-start gap-4">
                  <div
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl border border-[#e5e5e5] bg-[#f7f7f7] overflow-hidden shrink-0 flex items-center justify-center font-bold text-xl text-white"
                    style={{ backgroundColor: sp?.logoUrl ? '#f7f7f7' : accentColor }}
                  >
                    {sp?.logoUrl ? (
                      <ListingVisual
                        src={sp.logoUrl}
                        alt={`${shopName} logo`}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span>{seller.avatarInitials}</span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#707070] mb-1">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#191919]">
                        <Store className="w-3.5 h-3.5" style={{ color: accentColor }} />
                        <span>Official ecom Storefront</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>@{sp?.shopSlug || seller.username}</span>
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-bold text-[#191919] tracking-tight break-words">
                      {shopName}
                    </h1>
                    {sp?.shopTagline && (
                      <p className="text-sm text-[#555555] mt-1">{sp.shopTagline}</p>
                    )}
                  </div>
                </div>

                {(sp?.heroHeadline || sp?.heroSubtitle) && (
                  <div className="pt-3 border-t border-[#e5e5e5] space-y-1">
                    {sp.heroHeadline && (
                      <h2 className="text-base sm:text-lg font-semibold text-[#191919]">
                        {sp.heroHeadline}
                      </h2>
                    )}
                    {sp.heroSubtitle && (
                      <p className="text-sm text-[#707070] leading-relaxed">{sp.heroSubtitle}</p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm text-[#191919] tabular-nums">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Award className="w-4 h-4 text-emerald-700" />
                    <span>{seller.positivePercent}% positive ({seller.feedbackScore})</span>
                  </span>
                  <span className="text-[#707070]">{seller.itemsSold} items sold</span>
                  <span className="inline-flex items-center gap-1 text-[#707070]">
                    <Users className="w-3.5 h-3.5" />
                    <span>{sp?.followerCount ?? 0} followers</span>
                  </span>
                  {(sp?.shopAddress || seller.location) && (
                    <span className="inline-flex items-center gap-1 text-[#707070]">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>{sp?.shopAddress || seller.location}</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {!isOwner && (
                  <button
                    type="button"
                    disabled={followBusy}
                    onClick={handleFollowClick}
                    className={`min-h-[40px] px-5 py-2 rounded-full text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                      isFollowing
                        ? 'bg-[#191919] text-white hover:bg-[#333333]'
                        : 'text-white hover:opacity-90'
                    }`}
                    style={!isFollowing ? { backgroundColor: accentColor } : undefined}
                  >
                    <Heart className={`w-4 h-4 ${isFollowing ? 'fill-white' : ''}`} />
                    <span>{isFollowing ? 'Following Seller' : 'Save this Seller'}</span>
                  </button>
                )}

                {!isOwner && onMessageSeller && primaryInquiryListing && (
                  <button
                    type="button"
                    onClick={() => onMessageSeller(primaryInquiryListing.id, seller.id)}
                    className="min-h-[40px] px-5 py-2 rounded-full text-sm font-semibold border border-[#e5e5e5] bg-white hover:border-[#191919] text-[#191919] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>Contact Shop</span>
                  </button>
                )}

                {sp?.shopPhone && (
                  <a
                    href={`tel:${sp.shopPhone.replace(/[^+\d]/g, '')}`}
                    className="min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold border border-[#e5e5e5] bg-white hover:border-[#191919] text-[#191919] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{sp.shopPhone}</span>
                  </a>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 bg-[#f7f7f7] border-t lg:border-t-0 lg:border-l border-[#e5e5e5] min-h-[220px] sm:min-h-[260px]">
              <ListingVisual
                src={heroImage}
                alt={`${shopName} storefront banner`}
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </section>

        {/* Storefront Navigation Tabs & In-Storefront Search */}
        <section className="border-b border-[#e5e5e5] pb-3 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => {
                setActiveTab('shop');
                setSelectedStoreCategoryId('all');
              }}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'shop' && selectedStoreCategoryId === 'all'
                  ? 'text-white'
                  : 'bg-[#f7f7f7] text-[#191919] hover:bg-[#ececec]'
              }`}
              style={
                activeTab === 'shop' && selectedStoreCategoryId === 'all'
                  ? { backgroundColor: accentColor }
                  : undefined
              }
            >
              All Items ({sellerActiveListings.filter((l) => l.status === 'active').length})
            </button>

            {onSaleListings.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('on_sale')}
                className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === 'on_sale'
                    ? 'bg-[#e53238] text-white'
                    : 'bg-[#f7f7f7] text-[#e53238] hover:bg-red-50'
                }`}
              >
                On Sale ({onSaleListings.length})
              </button>
            )}

            {storeCategories.map((cat) => {
              const isSelected =
                activeTab === 'shop' && selectedStoreCategoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setActiveTab('shop');
                    setSelectedStoreCategoryId(cat.id);
                  }}
                  className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    isSelected
                      ? 'text-white'
                      : 'bg-[#f7f7f7] text-[#191919] hover:bg-[#ececec]'
                  }`}
                  style={isSelected ? { backgroundColor: accentColor } : undefined}
                >
                  {cat.name} ({categoryItemCounts[cat.id] || 0})
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setActiveTab('about')}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'about'
                  ? 'bg-[#191919] text-white'
                  : 'bg-[#f7f7f7] text-[#191919] hover:bg-[#ececec]'
              }`}
            >
              About & Contacts
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('reviews')}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'reviews'
                  ? 'bg-[#191919] text-white'
                  : 'bg-[#f7f7f7] text-[#191919] hover:bg-[#ececec]'
              }`}
            >
              Feedback ({feedback.length})
            </button>
          </div>

          {(activeTab === 'shop' || activeTab === 'on_sale') && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-4 h-4 text-[#707070] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={storeQuery}
                  onChange={(e) => setStoreQuery(e.target.value)}
                  placeholder={`Search in ${shopName}...`}
                  className="w-full h-9 pl-9 pr-3 text-xs sm:text-sm bg-[#f7f7f7] border border-[#e5e5e5] rounded-full focus:outline-none focus:border-[#3665f3]"
                />
              </div>

              <select
                value={formatFilter}
                onChange={(e) =>
                  setFormatFilter(e.target.value as 'all' | 'auction' | 'buy_it_now')
                }
                aria-label="Filter shop format"
                className="h-9 px-3 text-xs sm:text-sm bg-white border border-[#e5e5e5] rounded-full focus:outline-none focus:border-[#3665f3]"
              >
                <option value="all">All Formats</option>
                <option value="buy_it_now">Fixed Price</option>
                <option value="auction">Auctions</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                aria-label="Sort storefront listings"
                className="h-9 px-3 text-xs sm:text-sm bg-white border border-[#e5e5e5] rounded-full focus:outline-none focus:border-[#3665f3]"
              >
                <option value="best_match">Best Match (Cassini)</option>
                <option value="newly_listed">Newly Listed</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="ending_soonest">Ending Soonest</option>
              </select>
            </div>
          )}
        </section>

        {/* Main Storefront Content */}
        {activeTab === 'about' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-5">
              <div className="border border-[#e5e5e5] rounded-2xl p-6 space-y-4">
                <h2 className="text-lg font-bold text-[#191919]">About {shopName}</h2>
                <p className="text-sm text-[#555555] leading-relaxed">
                  {sp?.shopBio ||
                    sp?.shopTagline ||
                    `${shopName} lists authentic, buyer-protected items on ecom with transparent pricing and station handover verification.`}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#e5e5e5] text-sm">
                  {sp?.shopPhone && (
                    <div className="flex items-start gap-2.5">
                      <Phone className="w-4 h-4 text-[#707070] mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs text-[#707070]">Phone</div>
                        <div className="font-medium text-[#191919]">{sp.shopPhone}</div>
                      </div>
                    </div>
                  )}
                  {sp?.shopWhatsapp && (
                    <div className="flex items-start gap-2.5">
                      <MessageSquare className="w-4 h-4 text-[#707070] mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs text-[#707070]">WhatsApp</div>
                        <div className="font-medium text-[#191919]">{sp.shopWhatsapp}</div>
                      </div>
                    </div>
                  )}
                  {sp?.shopEmail && (
                    <div className="flex items-start gap-2.5">
                      <Mail className="w-4 h-4 text-[#707070] mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs text-[#707070]">Shop Email</div>
                        <div className="font-medium text-[#191919] break-all">{sp.shopEmail}</div>
                      </div>
                    </div>
                  )}
                  {sp?.shopAddress && (
                    <div className="flex items-start gap-2.5">
                      <MapPin className="w-4 h-4 text-[#707070] mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs text-[#707070]">Shop Location</div>
                        <div className="font-medium text-[#191919]">{sp.shopAddress}</div>
                      </div>
                    </div>
                  )}
                  {sp?.businessHours && (
                    <div className="flex items-start gap-2.5">
                      <Clock className="w-4 h-4 text-[#707070] mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs text-[#707070]">Business Hours</div>
                        <div className="font-medium text-[#191919]">{sp.businessHours}</div>
                      </div>
                    </div>
                  )}
                  {sp?.returnPolicy && (
                    <div className="flex items-start gap-2.5">
                      <RotateCcw className="w-4 h-4 text-[#707070] mt-0.5 shrink-0" />
                      <div>
                        <div className="text-xs text-[#707070]">Returns & Escrow Policy</div>
                        <div className="font-medium text-[#191919]">{sp.returnPolicy}</div>
                      </div>
                    </div>
                  )}
                </div>

                {pickupHub && (
                  <div className="bg-[#f7f7f7] border border-[#e5e5e5] rounded-xl p-4 text-xs sm:text-sm">
                    <div className="font-semibold text-[#191919]">
                      Primary Dispatch Hub · {pickupHub.name}
                    </div>
                    <div className="text-[#707070] mt-0.5">
                      {pickupHub.address} ({pickupHub.county}) · {pickupHub.hours}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div className="border border-[#e5e5e5] rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-[#191919] inline-flex items-center gap-2">
                    <Megaphone className="w-4 h-4" style={{ color: accentColor }} />
                    <span>Latest Shop Announcements</span>
                  </h3>
                  <span className="text-xs text-[#707070] tabular-nums">
                    {sp?.campaigns?.length || 0} broadcasts
                  </span>
                </div>

                {!sp?.campaigns || sp.campaigns.length === 0 ? (
                  <p className="text-sm text-[#707070]">
                    No marketing broadcasts posted yet. Follow this shop to receive instant drops and promo alerts.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {sp.campaigns.map((cmp) => (
                      <div
                        key={cmp.id}
                        className="p-3.5 rounded-xl bg-[#f7f7f7] border border-[#e5e5e5] space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#191919]">
                            {cmp.title}
                          </span>
                          <span className="text-[11px] text-[#707070] shrink-0">
                            {new Date(cmp.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="text-xs text-[#555555] leading-relaxed">{cmp.message}</p>
                        {cmp.promoCode && (
                          <div className="pt-1 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleCopyPromo(cmp.promoCode!)}
                              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#e5e5e5] hover:border-[#3665f3] text-xs font-semibold text-[#191919]"
                            >
                              <Copy className="w-3 h-3" />
                              <span>
                                {copiedCode === cmp.promoCode
                                  ? `Copied ${cmp.promoCode}`
                                  : `Use Code: ${cmp.promoCode}`}
                              </span>
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : activeTab === 'reviews' ? (
          <div className="border border-[#e5e5e5] rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[#191919]">
                Verified Buyer Feedback ({feedback.length})
              </h2>
              <span className="text-sm font-semibold text-emerald-700 tabular-nums">
                {seller.positivePercent}% Positive Rating
              </span>
            </div>
            {feedback.length === 0 ? (
              <p className="text-sm text-[#707070]">
                No verified buyer reviews yet. Reviews unlock after confirmed 4-digit PIN delivery handover.
              </p>
            ) : (
              <div className="divide-y divide-[#e5e5e5]">
                {feedback.map((fb) => (
                  <div key={fb.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className={`font-semibold capitalize ${
                            fb.rating === 'positive'
                              ? 'text-emerald-700'
                              : fb.rating === 'negative'
                              ? 'text-[#e53238]'
                              : 'text-[#707070]'
                          }`}
                        >
                          {fb.rating}
                        </span>
                        <span className="text-[#707070]">·</span>
                        <span className="font-medium text-[#191919]">{fb.listingTitle}</span>
                      </div>
                      <p className="text-sm text-[#191919]">{fb.comment}</p>
                    </div>
                    <div className="text-xs text-[#707070] shrink-0">
                      {fb.buyerName} · {new Date(fb.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            {sectionOrder.map((sec) => {
              if (sec === 'promotions' && activePromos.length > 0) {
                return (
                  <section
                    key="promotions"
                    className="bg-[#f7f7f7] border border-[#e5e5e5] rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-bold text-[#191919] inline-flex items-center gap-2">
                        <Tag className="w-4 h-4" style={{ color: accentColor }} />
                        <span>Active Shop Deals & Promo Codes</span>
                      </h2>
                      <span className="text-xs text-[#707070]">
                        Auto-applied or enter code at checkout
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {activePromos.map((promo) => (
                        <div
                          key={promo.id}
                          className="bg-white border border-[#e5e5e5] rounded-xl p-4 flex flex-col justify-between gap-2"
                        >
                          <div>
                            <div className="text-xs font-semibold uppercase tracking-wide text-[#707070]">
                              {promo.type === 'coupon'
                                ? 'Coupon Code'
                                : promo.type === 'multibuy'
                                ? 'Multi-Buy Volume Deal'
                                : promo.type === 'order_threshold'
                                ? 'Order Threshold Deal'
                                : 'Markdown Sale'}
                            </div>
                            <div className="text-sm font-bold text-[#191919] mt-0.5">
                              {promo.title}
                            </div>
                            <div className="text-xs text-[#3665f3] font-medium mt-1">
                              {formatPromoRuleLabel(promo)}
                            </div>
                          </div>
                          {promo.type === 'coupon' && promo.code && (
                            <button
                              type="button"
                              onClick={() => handleCopyPromo(promo.code!)}
                              className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#191919] text-xs font-semibold text-[#191919] hover:bg-[#f7f7f7]"
                            >
                              {copiedCode === promo.code ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {copiedCode === promo.code ? 'Copied Code!' : `Copy ${promo.code}`}
                              </span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                );
              }

              if (
                sec === 'featured' &&
                activeTab === 'shop' &&
                selectedStoreCategoryId === 'all' &&
                !storeQuery.trim() &&
                featuredListings.length > 0
              ) {
                return (
                  <section key="featured" className="space-y-4">
                    <div className="flex items-center justify-between border-b border-[#e5e5e5] pb-2">
                      <h2 className="text-lg font-bold text-[#191919] inline-flex items-center gap-2">
                        <Sparkles className="w-4 h-4" style={{ color: accentColor }} />
                        <span>{sp?.featuredSectionTitle || 'Featured Storefront Picks'}</span>
                      </h2>
                      <span className="text-xs text-[#707070] tabular-nums">
                        {featuredListings.length} curated items
                      </span>
                    </div>
                    <div className={gridColsClass}>
                      {featuredListings.map((item) => (
                        <ProductCard
                          key={`feat-${item.id}`}
                          listing={item}
                          sellerShop={seller}
                          now={now}
                          isWatched={watchedIds.has(item.id)}
                          cartQuantity={cartQuantities[item.id] || 0}
                          onToggleWatch={onToggleWatch}
                          onSelect={onSelectListing}
                          onAddToCart={onAddToCart}
                        />
                      ))}
                    </div>
                  </section>
                );
              }

              if (
                sec === 'categories' &&
                activeTab === 'shop' &&
                selectedStoreCategoryId === 'all' &&
                !storeQuery.trim() &&
                storeCategories.length > 0
              ) {
                return (
                  <section key="categories" className="space-y-3">
                    <h2 className="text-base font-bold text-[#191919]">Shop by Store Aisle</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                      {storeCategories.map((cat) => (
                        <button
                          key={`aisle-${cat.id}`}
                          type="button"
                          onClick={() => setSelectedStoreCategoryId(cat.id)}
                          className="text-left p-4 rounded-xl border border-[#e5e5e5] bg-white hover:border-[#3665f3] transition-colors"
                        >
                          <div className="text-sm font-bold text-[#191919] truncate">
                            {cat.name}
                          </div>
                          {cat.description && (
                            <div className="text-xs text-[#707070] mt-0.5 line-clamp-1">
                              {cat.description}
                            </div>
                          )}
                          <div className="text-xs font-medium mt-2 tabular-nums" style={{ color: accentColor }}>
                            {categoryItemCounts[cat.id] || 0} active listings →
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                );
              }

              if (sec === 'catalog') {
                return (
                  <section key="catalog" className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e5e5] pb-2">
                      <h2 className="text-lg font-bold text-[#191919]">
                        {activeTab === 'on_sale'
                          ? 'On Sale in This Shop'
                          : selectedStoreCategoryId !== 'all'
                          ? storeCategories.find((c) => c.id === selectedStoreCategoryId)?.name ||
                            'Category Items'
                          : 'Storefront Catalog'}
                      </h2>
                      <span className="text-xs text-[#707070] tabular-nums">
                        {filteredListings.length} active{' '}
                        {filteredListings.length === 1 ? 'listing' : 'listings'}
                        {sortBy === 'best_match' ? ' · Ranked by Cassini' : ''}
                      </span>
                    </div>

                    {filteredListings.length === 0 ? (
                      <div className="border border-[#e5e5e5] rounded-2xl p-10 text-center space-y-3 bg-[#f7f7f7]">
                        <p className="text-sm font-medium text-[#191919]">
                          No active items match this shop filter yet.
                        </p>
                        {(selectedStoreCategoryId !== 'all' || storeQuery || formatFilter !== 'all') && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedStoreCategoryId('all');
                              setStoreQuery('');
                              setFormatFilter('all');
                              setActiveTab('shop');
                            }}
                            className="px-4 py-2 rounded-full text-xs font-semibold bg-[#3665f3] text-white hover:bg-[#2851d8]"
                          >
                            Show All Shop Listings
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className={gridColsClass}>
                        {filteredListings.map((item) => (
                          <ProductCard
                            key={item.id}
                            listing={item}
                            sellerShop={seller}
                            now={now}
                            isWatched={watchedIds.has(item.id)}
                            cartQuantity={cartQuantities[item.id] || 0}
                            onToggleWatch={onToggleWatch}
                            onSelect={onSelectListing}
                            onAddToCart={onAddToCart}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                );
              }

              return null;
            })}
          </div>
        )}
      </div>
    </div>
  );
}
