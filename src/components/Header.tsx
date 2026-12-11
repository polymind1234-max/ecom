import { Headset, Menu, Search, ShoppingCart, Store, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getCassiniAutocompleteSuggestions } from '../utils/cassini';
import { CATEGORIES, CUSTOMER_CARE_EMAIL, formatCurrency, getCategoryLabel } from '../utils/format';
import { EcomLogo } from './EcomLogo';
import { ListingVisual } from './ListingVisual';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';
import type { AppMode, CategoryId, Listing, UserPublic } from '../types';

export type AppRoute = 'home' | 'browse' | 'item' | 'sell' | 'messages' | 'my-emart';
export type SellerTab = 'overview' | 'payouts' | 'listings' | 'orders' | 'create';

interface HeaderProps {
  appMode: AppMode;
  onModeChange: (mode: AppMode) => void;
  currentRoute: AppRoute;
  sellerTab: SellerTab;
  onSellerTabChange: (tab: SellerTab) => void;
  onNavigate: (
    route: AppRoute,
    options?: {
      category?: CategoryId;
      format?: 'all' | 'auction' | 'buy_it_now';
      tab?: string;
      sellerTab?: SellerTab;
    }
  ) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedCategory: CategoryId;
  onCategoryChange: (cat: CategoryId) => void;
  onSearchSubmit: () => void;
  cartCount: number;
  onOpenCart: () => void;
  currentUser: UserPublic | null;
  onOpenAuth: () => void;
  onOpenCare: (tab?: 'contact' | 'track' | 'faq') => void;
  unreadMessages: number;
  watchlistCount: number;
  activeOrdersCount?: number;
  listings?: Listing[];
  shopsById?: Record<string, UserPublic>;
  onSelectListing?: (listingId: string) => void;
  onViewSeller?: (sellerId: string) => void;
}

const STRIP_CATEGORIES: CategoryId[] = [
  'electronics',
  'phones',
  'computing',
  'cameras',
  'watches',
  'bags',
  'beauty',
  'furniture',
];

export function Header({
  appMode,
  onModeChange,
  currentRoute,
  sellerTab,
  onSellerTabChange,
  onNavigate,
  searchQuery,
  onSearchChange,
  selectedCategory,
  onCategoryChange,
  onSearchSubmit,
  cartCount,
  onOpenCart,
  currentUser,
  onOpenAuth,
  onOpenCare,
  unreadMessages,
  watchlistCount,
  activeOrdersCount = 0,
  listings = [],
  shopsById,
  onSelectListing,
  onViewSeller,
}: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const desktopSearchRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchRef = useRef<HTMLInputElement | null>(null);
  const desktopWrapRef = useRef<HTMLDivElement | null>(null);
  const mobileWrapRef = useRef<HTMLDivElement | null>(null);

  const suggestions = useMemo(() => {
    if (searchQuery.trim().length < 2 || listings.length === 0) {
      return { listings: [], shops: [], categories: [] };
    }
    return getCassiniAutocompleteSuggestions(searchQuery, listings, shopsById);
  }, [searchQuery, listings, shopsById]);

  const showSuggestions =
    appMode === 'buyer' &&
    searchFocused &&
    searchQuery.trim().length >= 2 &&
    (suggestions.listings.length > 0 ||
      suggestions.shops.length > 0 ||
      suggestions.categories.length > 0);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (!t) return;
      if (desktopWrapRef.current?.contains(t) || mobileWrapRef.current?.contains(t)) {
        return;
      }
      setSearchFocused(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (searchFocused) {
          setSearchFocused(false);
        }
        if (mobileMenuOpen) {
          setMobileMenuOpen(false);
        }
        return;
      }
      if (e.key === '/' && appMode === 'buyer' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target?.isContentEditable
        ) {
          return;
        }
        e.preventDefault();
        if (window.innerWidth >= 768) {
          desktopSearchRef.current?.focus();
        } else {
          mobileSearchRef.current?.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appMode, mobileMenuOpen, searchFocused]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchFocused(false);
    onSearchSubmit();
  };

  const renderSuggestionsDropdown = () => {
    if (!showSuggestions) return null;
    return (
      <div
        role="listbox"
        aria-label="Best Match search suggestions"
        className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-[#e5e5e5] rounded-xl shadow-lg overflow-hidden text-left"
      >
        <div className="px-3.5 py-2 bg-[#f7f7f7] border-b border-[#e5e5e5] flex items-center justify-between gap-2 text-[11px] text-[#707070]">
          <span className="font-semibold text-[#191919]">eBay Cassini Best Match</span>
          <button
            type="button"
            onClick={() => {
              setSearchFocused(false);
              onSearchSubmit();
            }}
            className="font-semibold text-[#3665f3] hover:underline"
          >
            See all results for “{searchQuery.trim()}” →
          </button>
        </div>

        {suggestions.categories.length > 0 && (
          <div className="px-3.5 py-2 border-b border-[#e5e5e5] flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[#707070] mr-1">Categories:</span>
            {suggestions.categories.map((catId) => (
              <button
                key={catId}
                type="button"
                onClick={() => {
                  setSearchFocused(false);
                  onNavigate('browse', { category: catId, format: 'all' });
                }}
                className="px-2.5 py-1 text-[11px] font-medium bg-[#f7f7f7] hover:bg-blue-50 hover:text-[#3665f3] text-[#191919] rounded-full border border-[#e5e5e5] transition-colors"
              >
                {getCategoryLabel(catId)}
              </button>
            ))}
          </div>
        )}

        {suggestions.listings.length > 0 && (
          <div className="divide-y divide-[#f0f0f0]">
            {suggestions.listings.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSearchFocused(false);
                  if (onSelectListing) {
                    onSelectListing(item.id);
                  } else {
                    onSearchSubmit();
                  }
                }}
                className="w-full px-3.5 py-2 flex items-center gap-3 hover:bg-[#f7f7f7] transition-colors text-left"
              >
                <div className="w-10 h-10 rounded-md overflow-hidden border border-[#e5e5e5] bg-white shrink-0">
                  <ListingVisual src={item.images[0] || ''} alt={item.title} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold text-[#191919] truncate">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-[#707070] truncate">
                    {item.condition} · {getCategoryLabel(item.category)}
                    {item.isPromoted ? ' · Featured' : ''}
                  </div>
                </div>
                <div className="text-xs font-mono font-bold text-[#191919] shrink-0">
                  {formatCurrency(item.buyItNowPrice ?? item.currentBid)}
                </div>
              </button>
            ))}
          </div>
        )}

        {suggestions.shops.length > 0 && (
          <div className="px-3.5 py-2 bg-[#f7f7f7] border-t border-[#e5e5e5] flex flex-wrap items-center gap-2">
            {suggestions.shops.map((shop) => (
              <button
                key={shop.id}
                type="button"
                onClick={() => {
                  setSearchFocused(false);
                  if (onViewSeller) {
                    onViewSeller(shop.id);
                  } else {
                    onSearchSubmit();
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-[#e5e5e5] hover:border-[#3665f3] rounded-full text-[11px] font-semibold text-[#191919]"
              >
                <Store className="w-3 h-3 text-[#3665f3]" />
                <span>Shop: {shop.shopProfile?.shopName || shop.displayName}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <OfflineIndicator />

      {/* Top Utility Bar (Variation 5 - non-sticky to keep mobile viewport unobstructed) */}
      <div className="bg-white border-b border-[#e5e5e5] text-xs text-[#707070]">
        <div className="max-w-[1280px] mx-auto px-3 sm:px-6 min-h-[32px] py-1 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-4 min-w-0 flex-1">
            <button
              type="button"
              onClick={onOpenAuth}
              className="hover:text-[#191919] truncate max-w-[140px] min-[400px]:max-w-[200px] sm:max-w-none whitespace-nowrap"
            >
              {currentUser ? (
                <span>
                  Hi, <span className="font-semibold text-[#191919]">{currentUser.displayName.split(' ')[0]}</span>
                </span>
              ) : (
                <span>
                  Hi! <span className="text-[#3665f3] font-medium hover:underline">Sign in or register</span>
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('browse', { category: 'all', format: 'all' })}
              className="hidden sm:inline hover:text-[#191919] whitespace-nowrap"
            >
              Daily Deals
            </button>
            <button
              type="button"
              onClick={() => onOpenCare('contact')}
              className="hidden md:inline-flex items-center gap-1 hover:text-[#191919] whitespace-nowrap"
            >
              <Headset className="w-3.5 h-3.5 text-[#3665f3]" />
              <span>Help &amp; Contact</span>
            </button>
          </div>

          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            <button
              type="button"
              onClick={() => {
                onModeChange('seller');
                onSellerTabChange('overview');
                onNavigate('sell', { sellerTab: 'overview' });
              }}
              className="font-semibold text-[#3665f3] hover:underline whitespace-nowrap"
            >
              My ecom Shop
            </button>
            <button
              type="button"
              onClick={() => onNavigate('my-emart', { tab: 'watchlist' })}
              className="hidden sm:inline hover:text-[#191919] whitespace-nowrap tabular-nums"
            >
              Watchlist{watchlistCount > 0 ? ` (${watchlistCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('my-emart', { tab: 'orders' })}
              className="hidden sm:inline hover:text-[#191919] whitespace-nowrap tabular-nums"
            >
              My ecom{activeOrdersCount > 0 ? ` (${activeOrdersCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('messages')}
              className="hidden md:inline hover:text-[#191919] whitespace-nowrap tabular-nums"
            >
              Messages{unreadMessages > 0 ? ` (${unreadMessages})` : ''}
            </button>
            <button
              type="button"
              onClick={() => onOpenCare('faq')}
              className="hidden lg:inline hover:text-[#191919] whitespace-nowrap"
            >
              Safe Payment
            </button>
            <span className="hidden min-[380px]:inline-flex">
              <PWAInstallButton variant="topbar" label="Shortcut" />
            </span>
          </div>
        </div>
      </div>

      {/* Main Sticky Marketplace Header (Variation 5) */}
      <header className="sticky top-0 z-40 bg-white border-b border-[#e5e5e5]">
        <div className="max-w-[1280px] mx-auto px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-5">
          {/* Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              onModeChange('buyer');
              onNavigate('home');
            }}
            className="whitespace-nowrap shrink-0 flex items-center focus-visible:outline-none rounded px-0.5 py-0.5"
            aria-label="ecom home"
          >
            <EcomLogo size="header" />
          </button>

          {/* Center: Classic Pill Search Bar with Category Select OR Seller Workspace Tabs */}
          {appMode === 'buyer' ? (
            <div ref={desktopWrapRef} className="hidden md:block flex-1 min-w-0 max-w-3xl relative">
              <form
                onSubmit={handleFormSubmit}
                className="flex w-full items-center border-2 border-[#191919] rounded-full bg-white h-10 overflow-hidden focus-within:border-[#3665f3]"
              >
                <select
                  value={selectedCategory}
                  onChange={(e) => onCategoryChange(e.target.value as CategoryId)}
                  aria-label="Filter by category"
                  className="h-full pl-4 pr-2 bg-transparent border-r border-[#e5e5e5] text-xs font-medium text-[#707070] focus:outline-none cursor-pointer max-w-[155px] truncate shrink-0"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
                <div className="flex-1 min-w-0 flex items-center px-3">
                  <Search className="w-4 h-4 text-[#707070] shrink-0 mr-2" />
                  <input
                    ref={desktopSearchRef}
                    type="text"
                    value={searchQuery}
                    onFocus={() => setSearchFocused(true)}
                    onChange={(e) => {
                      onSearchChange(e.target.value);
                      setSearchFocused(true);
                    }}
                    placeholder="Search pre-owned products, brands, and categories..."
                    aria-label="Search marketplace"
                    className="w-full min-w-0 text-sm text-[#191919] placeholder:text-[#707070] focus:outline-none bg-transparent"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => onSearchChange('')}
                      aria-label="Clear search"
                      className="text-[#707070] hover:text-[#191919] p-1 shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className="h-full px-6 bg-[#3665f3] hover:bg-[#2851d8] text-white text-sm font-semibold rounded-full transition-colors whitespace-nowrap shrink-0"
                >
                  Search
                </button>
              </form>
              {renderSuggestionsDropdown()}
            </div>
          ) : (
            <nav className="hidden xl:flex items-center gap-4 text-sm font-medium text-[#707070] min-w-0">
              <button
                type="button"
                onClick={() => onNavigate('sell', { sellerTab: 'overview' })}
                aria-current={currentRoute === 'sell' && sellerTab === 'overview' ? 'page' : undefined}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#191919] pb-0.5 ${
                  currentRoute === 'sell' && sellerTab === 'overview'
                    ? 'text-[#191919] font-semibold border-b-2 border-[#3665f3]'
                    : ''
                }`}
              >
                Manage Shop
              </button>
              <button
                type="button"
                onClick={() => onNavigate('sell', { sellerTab: 'payouts' })}
                aria-current={currentRoute === 'sell' && sellerTab === 'payouts' ? 'page' : undefined}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#191919] pb-0.5 ${
                  currentRoute === 'sell' && sellerTab === 'payouts'
                    ? 'text-[#191919] font-semibold border-b-2 border-[#3665f3]'
                    : ''
                }`}
              >
                Bank &amp; Payouts
              </button>
              <button
                type="button"
                onClick={() => onNavigate('sell', { sellerTab: 'listings' })}
                aria-current={currentRoute === 'sell' && sellerTab === 'listings' ? 'page' : undefined}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#191919] pb-0.5 ${
                  currentRoute === 'sell' && sellerTab === 'listings'
                    ? 'text-[#191919] font-semibold border-b-2 border-[#3665f3]'
                    : ''
                }`}
              >
                Listings &amp; Stock
              </button>
              <button
                type="button"
                onClick={() => onNavigate('sell', { sellerTab: 'orders' })}
                aria-current={currentRoute === 'sell' && sellerTab === 'orders' ? 'page' : undefined}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#191919] pb-0.5 ${
                  currentRoute === 'sell' && sellerTab === 'orders'
                    ? 'text-[#191919] font-semibold border-b-2 border-[#3665f3]'
                    : ''
                }`}
              >
                Orders &amp; Handover
              </button>
              <button
                type="button"
                onClick={() => onNavigate('sell', { sellerTab: 'create' })}
                aria-current={currentRoute === 'sell' && sellerTab === 'create' ? 'page' : undefined}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#191919] pb-0.5 ${
                  currentRoute === 'sell' && sellerTab === 'create'
                    ? 'text-[#191919] font-semibold border-b-2 border-[#3665f3]'
                    : ''
                }`}
              >
                List Item
              </button>
              <button
                type="button"
                onClick={() => onNavigate('messages')}
                aria-current={currentRoute === 'messages' ? 'page' : undefined}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#191919] pb-0.5 tabular-nums ${
                  currentRoute === 'messages'
                    ? 'text-[#191919] font-semibold border-b-2 border-[#3665f3]'
                    : ''
                }`}
              >
                Messages{unreadMessages > 0 ? ` (${unreadMessages})` : ''}
              </button>
              <button
                type="button"
                onClick={() => {
                  onModeChange('buyer');
                  onNavigate('home');
                }}
                className="text-xs font-semibold text-[#3665f3] hover:underline whitespace-nowrap shrink-0"
              >
                Back to Buyer Shop
              </button>
            </nav>
          )}

          {/* Right Utility Actions */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0 min-w-0">
            {appMode === 'buyer' && (
              <button
                type="button"
                onClick={() => onNavigate('browse', { category: 'all', format: 'all' })}
                className={`hidden xl:inline text-xs font-medium hover:text-[#3665f3] whitespace-nowrap ${
                  currentRoute === 'browse' ? 'text-[#3665f3] font-semibold' : 'text-[#707070]'
                }`}
              >
                All Deals
              </button>
            )}

            <button
              type="button"
              onClick={onOpenAuth}
              className="px-3 sm:px-4 min-h-[36px] max-w-[130px] sm:max-w-[190px] truncate text-xs font-semibold text-white bg-[#3665f3] hover:bg-[#2851d8] rounded-full transition-colors whitespace-nowrap shrink-0"
              title={currentUser ? `${currentUser.displayName} (${currentUser.email})` : 'Sign in or register'}
            >
              {currentUser ? currentUser.displayName.split(' ')[0] : 'Account'}
            </button>

            {appMode === 'buyer' && (
              <button
                type="button"
                onClick={onOpenCart}
                className="relative flex items-center gap-1.5 px-2.5 min-h-[36px] text-xs font-medium text-[#191919] hover:text-[#3665f3] hover:bg-[#f7f7f7] rounded-full transition-colors whitespace-nowrap shrink-0"
                aria-label="Open cart"
              >
                <ShoppingCart className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Cart</span>
                {cartCount > 0 && (
                  <span className="tabular-nums font-mono text-[11px] font-bold px-1.5 py-0.5 rounded-full bg-[#3665f3] text-white leading-none">
                    {cartCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              className={`${
                appMode === 'seller' ? 'xl:hidden' : 'lg:hidden'
              } min-w-[36px] min-h-[36px] flex items-center justify-center text-[#707070] hover:text-[#191919] hover:bg-[#f7f7f7] rounded-full shrink-0`}
              aria-label="Menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Compact Pill Search (only below md, keeps header compact) */}
        {appMode === 'buyer' && (
          <div ref={mobileWrapRef} className="md:hidden border-t border-[#e5e5e5] px-3 py-2 bg-white relative">
            <form
              onSubmit={handleFormSubmit}
              className="flex items-center border border-[#191919] rounded-full bg-white h-9 overflow-hidden focus-within:border-[#3665f3]"
            >
              <Search className="w-4 h-4 text-[#707070] shrink-0 ml-3 mr-1.5" />
              <input
                ref={mobileSearchRef}
                type="text"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder="Search pre-owned products..."
                aria-label="Search marketplace"
                className="flex-1 min-w-0 text-sm text-[#191919] placeholder:text-[#707070] focus:outline-none bg-transparent"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Clear search"
                  className="text-[#707070] hover:text-[#191919] p-1 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="submit"
                className="h-full px-4 bg-[#3665f3] hover:bg-[#2851d8] text-white text-xs font-semibold rounded-full transition-colors whitespace-nowrap shrink-0"
              >
                Search
              </button>
            </form>
            {renderSuggestionsDropdown()}
          </div>
        )}

        {/* Mobile / Tablet Drawer */}
        {mobileMenuOpen && (
          <div
            className={`${
              appMode === 'seller' ? 'xl:hidden' : 'lg:hidden'
            } border-t border-[#e5e5e5] bg-white px-4 py-3 space-y-1 max-h-[70dvh] overflow-y-auto`}
          >
            <div className="pb-2">
              <PWAInstallButton variant="card" />
            </div>
            {(appMode === 'buyer'
              ? [
                  { label: 'Shop All Deals', action: () => onNavigate('browse', { category: 'all', format: 'all' }) },
                  { label: 'Live Auctions', action: () => onNavigate('browse', { format: 'auction' }) },
                  {
                    label: 'My ecom Shop',
                    action: () => {
                      onModeChange('seller');
                      onSellerTabChange('overview');
                      onNavigate('sell', { sellerTab: 'overview' });
                    },
                  },
                  {
                    label: `Watchlist${watchlistCount > 0 ? ` (${watchlistCount})` : ''}`,
                    action: () => onNavigate('my-emart', { tab: 'watchlist' }),
                  },
                  {
                    label: `Messages${unreadMessages > 0 ? ` (${unreadMessages})` : ''}`,
                    action: () => onNavigate('messages'),
                  },
                  {
                    label: `My Orders${activeOrdersCount > 0 ? ` (${activeOrdersCount})` : ''}`,
                    action: () => onNavigate('my-emart', { tab: 'orders' }),
                  },
                  {
                    label: `Help & Contact (${CUSTOMER_CARE_EMAIL})`,
                    action: () => onOpenCare('contact'),
                  },
                ]
              : [
                  { label: 'Manage Shop', action: () => onNavigate('sell', { sellerTab: 'overview' }) },
                  { label: 'Bank & Payouts', action: () => onNavigate('sell', { sellerTab: 'payouts' }) },
                  { label: 'Listings & Stock', action: () => onNavigate('sell', { sellerTab: 'listings' }) },
                  { label: 'Orders & Handover', action: () => onNavigate('sell', { sellerTab: 'orders' }) },
                  { label: 'List Item', action: () => onNavigate('sell', { sellerTab: 'create' }) },
                  {
                    label: `Messages${unreadMessages > 0 ? ` (${unreadMessages})` : ''}`,
                    action: () => onNavigate('messages'),
                  },
                  {
                    label: 'Back to Buyer Shop',
                    action: () => {
                      onModeChange('buyer');
                      onNavigate('home');
                    },
                  },
                  { label: 'Help & Contact', action: () => onOpenCare('contact') },
                ]
            ).map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  item.action();
                  setMobileMenuOpen(false);
                }}
                className="flex items-center w-full min-h-[40px] text-left px-3 py-2 text-sm font-medium text-[#191919] hover:bg-[#f7f7f7] rounded-lg"
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Secondary Horizontal Category Strip (Variation 5 - non-sticky) */}
      {appMode === 'buyer' && (
        <div className="bg-white border-b border-[#e5e5e5]">
          <div className="max-w-[1280px] mx-auto px-3 sm:px-6 flex items-center gap-6 overflow-x-auto h-10 text-xs font-medium text-[#707070] whitespace-nowrap">
            <button
              type="button"
              onClick={() => onNavigate('my-emart', { tab: 'watchlist' })}
              className="hover:text-[#3665f3] transition-colors shrink-0 py-2"
            >
              Saved{watchlistCount > 0 ? ` (${watchlistCount})` : ''}
            </button>
            {STRIP_CATEGORIES.map((catId) => {
              const cat = CATEGORIES.find((c) => c.id === catId);
              if (!cat) return null;
              const isActive = currentRoute === 'browse' && selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onNavigate('browse', { category: cat.id, format: 'all' })}
                  aria-current={isActive ? 'page' : undefined}
                  className={`transition-colors shrink-0 py-2 border-b-2 ${
                    isActive
                      ? 'text-[#3665f3] border-[#3665f3] font-semibold'
                      : 'border-transparent hover:text-[#3665f3]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => onNavigate('browse', { category: 'all', format: 'all' })}
              className="hover:text-[#3665f3] transition-colors shrink-0 py-2"
            >
              More...
            </button>
          </div>
        </div>
      )}
    </>
  );
}
