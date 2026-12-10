import { X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORIES, getCategoryLabel } from '../utils/format';
import { MarketplaceAd, SlidingMarketplaceAd } from './MarketplaceAd';
import { ProductCard } from './ProductCard';
import type {
  CategoryId,
  ItemCondition,
  Listing,
  PaginatedListingsResponse,
  UserPublic,
} from '../types';

export type SortOption =
  | 'newly_listed'
  | 'ending_soonest'
  | 'price_asc'
  | 'price_desc'
  | 'most_bids';

interface BrowsePageProps {
  listings: Listing[];
  shopsById?: Record<string, UserPublic>;
  categoryCounts: Record<string, number>;
  now: number;
  searchQuery: string;
  selectedCategory: CategoryId;
  onCategoryChange: (cat: CategoryId) => void;
  formatFilter: 'all' | 'auction' | 'buy_it_now';
  onFormatChange: (fmt: 'all' | 'auction' | 'buy_it_now') => void;
  watchedIds: Set<string>;
  cartQtyById?: Record<string, number>;
  currentUserId?: string;
  onToggleWatch: (listingId: string) => void;
  onSelectListing: (listingId: string) => void;
  onAddToCart?: (listingId: string) => void;
  onClearSearch: () => void;
  onOpenShop?: () => void;
  onOpenCare?: (tab?: 'contact' | 'track' | 'faq') => void;
}

const CONDITIONS: ItemCondition[] = [
  'Pre-owned',
  'Open box',
  'Certified Refurbished',
  'Vintage',
  'New',
];

const PAGE_SIZE = 24;

export function BrowsePage({
  listings,
  shopsById,
  categoryCounts: globalCategoryCounts,
  now,
  searchQuery,
  selectedCategory,
  onCategoryChange,
  formatFilter,
  onFormatChange,
  watchedIds,
  cartQtyById,
  currentUserId,
  onToggleWatch,
  onSelectListing,
  onAddToCart,
  onClearSearch,
  onOpenShop,
  onOpenCare,
}: BrowsePageProps) {
  const [selectedConditions, setSelectedConditions] = useState<Set<ItemCondition>>(new Set());
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [freeShippingOnly, setFreeShippingOnly] = useState(false);
  const [localPickupOnly, setLocalPickupOnly] = useState(false);
  const [acceptsOffersOnly, setAcceptsOffersOnly] = useState(false);
  const [hasVideoOnly, setHasVideoOnly] = useState(false);
  const [includeEnded, setIncludeEnded] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('newly_listed');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [pagedItems, setPagedItems] = useState<Listing[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [serverCounts, setServerCounts] = useState<Record<string, number>>(globalCategoryCounts);
  const fetchIdRef = useRef(0);

  const conditionsKey = Array.from(selectedConditions).sort().join(',');

  const buildQueryParams = (targetPage: number) => {
    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (selectedCategory !== 'all') params.set('category', selectedCategory);
    if (formatFilter !== 'all') params.set('format', formatFilter);
    if (conditionsKey) params.set('condition', conditionsKey);
    if (minPrice.trim()) params.set('minPrice', minPrice.trim());
    if (maxPrice.trim()) params.set('maxPrice', maxPrice.trim());
    if (freeShippingOnly) params.set('freeShippingOnly', '1');
    if (localPickupOnly) params.set('pickupOnly', '1');
    if (acceptsOffersOnly) params.set('acceptsOffersOnly', '1');
    if (hasVideoOnly) params.set('hasVideo', '1');
    if (includeEnded) params.set('includeEnded', '1');
    params.set('sort', sortBy);
    params.set('page', String(targetPage));
    params.set('limit', String(PAGE_SIZE));
    return params;
  };

  useEffect(() => {
    const currentFetchId = ++fetchIdRef.current;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      if (pagedItems.length === 0) setLoading(true);
      try {
        const params = buildQueryParams(1);
        const res = await fetch(`/api/listings?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as PaginatedListingsResponse;
        if (currentFetchId !== fetchIdRef.current) return;
        setPagedItems(data.listings || []);
        setPage(data.page || 1);
        setTotal(data.total || 0);
        setHasMore(Boolean(data.hasMore));
        if (data.categoryCounts) setServerCounts(data.categoryCounts);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      } finally {
        if (currentFetchId === fetchIdRef.current) setLoading(false);
      }
    }, 120);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    searchQuery,
    selectedCategory,
    formatFilter,
    conditionsKey,
    minPrice,
    maxPrice,
    freeShippingOnly,
    localPickupOnly,
    acceptsOffersOnly,
    hasVideoOnly,
    includeEnded,
    sortBy,
    listings.length,
  ]);

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const params = buildQueryParams(nextPage);
      const res = await fetch(`/api/listings?${params.toString()}`);
      if (!res.ok) return;
      const data = (await res.json()) as PaginatedListingsResponse;
      setPagedItems((prev) => {
        const seen = new Set(prev.map((l) => l.id));
        const merged = [...prev];
        for (const item of data.listings || []) {
          if (!seen.has(item.id)) merged.push(item);
        }
        return merged;
      });
      setPage(data.page || nextPage);
      setTotal(data.total || 0);
      setHasMore(Boolean(data.hasMore));
    } finally {
      setLoadingMore(false);
    }
  };

  // Merge live WebSocket updates (bids, stock, status) into displayed paginated items
  const displayedItems = useMemo(() => {
    if (listings.length === 0) return pagedItems;
    const liveById = new Map(listings.map((l) => [l.id, l]));
    return pagedItems.map((item) => liveById.get(item.id) ?? item);
  }, [pagedItems, listings]);

  const effectiveCounts =
    Object.keys(serverCounts).length > 0 ? serverCounts : globalCategoryCounts;

  const toggleCondition = (cond: ItemCondition) => {
    setSelectedConditions((prev) => {
      const next = new Set(prev);
      if (next.has(cond)) next.delete(cond);
      else next.add(cond);
      return next;
    });
  };

  const resetAllFilters = () => {
    onCategoryChange('all');
    onFormatChange('all');
    onClearSearch();
    setSelectedConditions(new Set());
    setMinPrice('');
    setMaxPrice('');
    setFreeShippingOnly(false);
    setLocalPickupOnly(false);
    setAcceptsOffersOnly(false);
    setHasVideoOnly(false);
    setIncludeEnded(false);
  };

  useEffect(() => {
    if (!mobileFiltersOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileFiltersOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileFiltersOpen]);

  const filterSidebar = (
    <div className="space-y-6 text-sm bg-[#f7f7f7] border border-[#e5e5e5] rounded-xl p-4 sm:p-5">
      <div>
        <h3 className="font-semibold text-[#191919] mb-2.5">Type</h3>
        <div className="space-y-1.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'auction', label: 'Auction' },
              { id: 'buy_it_now', label: 'Fixed Price' },
            ] as const
          ).map((fmt) => (
            <label
              key={fmt.id}
              className="flex items-center gap-2.5 cursor-pointer text-[#191919] hover:text-[#3665f3]"
            >
              <input
                type="radio"
                name="buying-format"
                checked={formatFilter === fmt.id}
                onChange={() => onFormatChange(fmt.id)}
                className="accent-[#3665f3]"
              />
              <span>{fmt.label}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="border-t border-[#e5e5e5] pt-5">
        <h3 className="font-semibold text-[#191919] mb-2.5">Category</h3>
        <div className="space-y-1 max-h-80 overflow-y-auto pr-1">
          {CATEGORIES.map((cat) => {
            const count =
              cat.id === 'all'
                ? Object.values(effectiveCounts).reduce((a, b) => a + b, 0)
                : effectiveCounts[cat.id] || 0;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onCategoryChange(cat.id)}
                className={`flex items-center justify-between gap-2 w-full text-left px-2.5 py-1.5 rounded-md transition-colors ${
                  selectedCategory === cat.id
                    ? 'bg-white border border-[#e5e5e5] text-[#3665f3] font-semibold'
                    : 'text-[#707070] hover:bg-white/80 hover:text-[#191919]'
                }`}
              >
                <span className="truncate">{cat.label}</span>
                {count > 0 && (
                  <span className="text-[11px] text-[#707070] tabular-nums shrink-0">{count}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="border-t border-[#e5e5e5] pt-5">
        <h3 className="font-semibold text-[#191919] mb-2.5">Condition</h3>
        <div className="space-y-1.5">
          {CONDITIONS.map((cond) => (
            <label
              key={cond}
              className="flex items-center gap-2.5 cursor-pointer text-[#191919] hover:text-[#3665f3]"
            >
              <input
                type="checkbox"
                checked={selectedConditions.has(cond)}
                onChange={() => toggleCondition(cond)}
                className="rounded accent-[#3665f3]"
              />
              <span>{cond}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="border-t border-[#e5e5e5] pt-5">
        <h3 className="font-semibold text-[#191919] mb-2.5">Price (KSh)</h3>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min="0"
            placeholder="Min KSh"
            value={minPrice}
            onChange={(e) => setMinPrice(e.target.value)}
            className="w-full px-2.5 py-1.5 bg-white border border-[#e5e5e5] rounded-md text-sm tabular-nums focus:outline-none focus:border-[#3665f3]"
          />
          <span className="text-[#707070]">–</span>
          <input
            type="number"
            min="0"
            placeholder="Max KSh"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            className="w-full px-2.5 py-1.5 bg-white border border-[#e5e5e5] rounded-md text-sm tabular-nums focus:outline-none focus:border-[#3665f3]"
          />
        </div>
      </div>

      <div className="border-t border-[#e5e5e5] pt-5 space-y-2">
        <h3 className="font-semibold text-[#191919] mb-2">Delivery &amp; Offers</h3>
        <label className="flex items-center gap-2.5 cursor-pointer text-[#191919]">
          <input
            type="checkbox"
            checked={localPickupOnly}
            onChange={(e) => setLocalPickupOnly(e.target.checked)}
            className="rounded accent-[#3665f3]"
          />
          <span>Pick-up Station / Meetup</span>
        </label>
        <label className="flex items-center gap-2.5 cursor-pointer text-[#191919]">
          <input
            type="checkbox"
            checked={freeShippingOnly}
            onChange={(e) => setFreeShippingOnly(e.target.checked)}
            className="rounded accent-[#3665f3]"
          />
          <span>Free delivery / courier</span>
        </label>
        <label className="flex items-center gap-2.5 cursor-pointer text-[#191919]">
          <input
            type="checkbox"
            checked={acceptsOffersOnly}
            onChange={(e) => setAcceptsOffersOnly(e.target.checked)}
            className="rounded accent-[#3665f3]"
          />
          <span>Accepts offers</span>
        </label>
        <label className="flex items-center gap-2.5 cursor-pointer text-[#191919]">
          <input
            type="checkbox"
            checked={hasVideoOnly}
            onChange={(e) => setHasVideoOnly(e.target.checked)}
            className="rounded accent-[#3665f3]"
          />
          <span>With product video</span>
        </label>
        <label className="flex items-center gap-2.5 cursor-pointer text-[#191919]">
          <input
            type="checkbox"
            checked={includeEnded}
            onChange={(e) => setIncludeEnded(e.target.checked)}
            className="rounded accent-[#3665f3]"
          />
          <span>Show sold items</span>
        </label>
      </div>

      <button
        type="button"
        onClick={resetAllFilters}
        className="w-full py-2 text-xs font-semibold text-[#191919] bg-white border border-[#e5e5e5] hover:border-[#3665f3] hover:text-[#3665f3] rounded-full transition-colors"
      >
        Reset filters
      </button>

      {onOpenShop && (
        <MarketplaceAd
          adId="browse_sidebar_studio"
          variant="sidebar"
          actions={[
            {
              label: 'Open My ecom Shop',
              tone: 'primary',
              onClick: onOpenShop,
            },
          ]}
        />
      )}
    </div>
  );

  const activeFilterChips: { key: string; label: string; onClear: () => void }[] = [];
  if (searchQuery.trim()) {
    activeFilterChips.push({
      key: 'q',
      label: `Search: "${searchQuery.trim()}"`,
      onClear: onClearSearch,
    });
  }
  if (selectedCategory !== 'all') {
    activeFilterChips.push({
      key: 'cat',
      label: getCategoryLabel(selectedCategory),
      onClear: () => onCategoryChange('all'),
    });
  }
  if (formatFilter !== 'all') {
    activeFilterChips.push({
      key: 'fmt',
      label: formatFilter === 'auction' ? 'Auction' : 'Fixed Price',
      onClear: () => onFormatChange('all'),
    });
  }
  for (const cond of selectedConditions) {
    activeFilterChips.push({
      key: `cond-${cond}`,
      label: cond,
      onClear: () => toggleCondition(cond),
    });
  }
  if (minPrice.trim() || maxPrice.trim()) {
    activeFilterChips.push({
      key: 'price',
      label: `KSh ${minPrice.trim() || '0'} – ${maxPrice.trim() || '∞'}`,
      onClear: () => {
        setMinPrice('');
        setMaxPrice('');
      },
    });
  }
  if (localPickupOnly) {
    activeFilterChips.push({
      key: 'pickup',
      label: 'Station / Meetup',
      onClear: () => setLocalPickupOnly(false),
    });
  }
  if (freeShippingOnly) {
    activeFilterChips.push({
      key: 'freeship',
      label: 'Free Delivery',
      onClear: () => setFreeShippingOnly(false),
    });
  }
  if (acceptsOffersOnly) {
    activeFilterChips.push({
      key: 'offers',
      label: 'Accepts Offers',
      onClear: () => setAcceptsOffersOnly(false),
    });
  }
  if (hasVideoOnly) {
    activeFilterChips.push({
      key: 'video',
      label: 'With Video',
      onClear: () => setHasVideoOnly(false),
    });
  }
  if (includeEnded) {
    activeFilterChips.push({
      key: 'ended',
      label: 'Include Sold',
      onClear: () => setIncludeEnded(false),
    });
  }
  const hasActiveFilter = activeFilterChips.length > 0;

  return (
    <div className="max-w-[1360px] mx-auto px-3 sm:px-6 py-5 sm:py-8">
      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 min-w-0">
        <aside className="hidden lg:block w-60 shrink-0">{filterSidebar}</aside>

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 pb-4 mb-4 border-b border-[#e5e5e5]">
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(true)}
                className="lg:hidden px-3.5 min-h-[40px] border border-[#e5e5e5] rounded-full text-sm font-medium text-[#191919] hover:bg-[#f7f7f7] shrink-0"
              >
                Filters{activeFilterChips.length > 0 ? ` (${activeFilterChips.length})` : ''}
              </button>
              <div className="text-sm text-[#707070] tabular-nums min-w-0">
                <span className="font-semibold text-[#191919]">{total.toLocaleString()}</span>{' '}
                {total === 1 ? 'item' : 'items'}
                {displayedItems.length > 0 && displayedItems.length < total && (
                  <span className="text-[#707070]"> · showing {displayedItems.length}</span>
                )}
                {searchQuery.trim() ? (
                  <span className="break-words">
                    {' '}
                    for <span className="font-semibold text-[#191919]">“{searchQuery.trim()}”</span>
                  </span>
                ) : null}
              </div>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="text-xs font-semibold text-[#3665f3] hover:underline whitespace-nowrap"
                >
                  Clear all
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0 max-w-full">
              <div className="flex items-center gap-1 bg-[#f7f7f7] border border-[#e5e5e5] p-1 rounded-lg max-w-full overflow-x-auto">
                <button
                  type="button"
                  onClick={() => onFormatChange('all')}
                  className={`px-2.5 sm:px-3 min-h-[32px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    formatFilter === 'all' ? 'bg-white text-[#191919] shadow-xs font-semibold' : 'text-[#707070]'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => onFormatChange('auction')}
                  className={`px-2.5 sm:px-3 min-h-[32px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    formatFilter === 'auction' ? 'bg-white text-[#191919] shadow-xs font-semibold' : 'text-[#707070]'
                  }`}
                >
                  Auction
                </button>
                <button
                  type="button"
                  onClick={() => onFormatChange('buy_it_now')}
                  className={`px-2.5 sm:px-3 min-h-[32px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    formatFilter === 'buy_it_now' ? 'bg-white text-[#191919] shadow-xs font-semibold' : 'text-[#707070]'
                  }`}
                >
                  Fixed Price
                </button>
              </div>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort"
                className="px-3 min-h-[40px] max-w-full bg-white border border-[#e5e5e5] rounded-lg text-sm text-[#191919] focus:outline-none focus:border-[#3665f3]"
              >
                <option value="newly_listed">Newest</option>
                <option value="ending_soonest">Ending soon</option>
                <option value="price_asc">Price: low to high</option>
                <option value="price_desc">Price: high to low</option>
                <option value="most_bids">Most bids</option>
              </select>

              <div className="hidden sm:flex items-center border border-[#e5e5e5] rounded-lg overflow-hidden text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`px-3 min-h-[38px] ${
                    viewMode === 'grid' ? 'bg-[#191919] text-white' : 'bg-white text-[#707070] hover:bg-[#f7f7f7]'
                  }`}
                >
                  Grid
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`px-3 min-h-[38px] ${
                    viewMode === 'list' ? 'bg-[#191919] text-white' : 'bg-white text-[#707070] hover:bg-[#f7f7f7]'
                  }`}
                >
                  List
                </button>
              </div>
            </div>
          </div>

          {/* Quick Pre-Owned Discovery Shortcuts */}
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <button
              type="button"
              onClick={() => setMaxPrice((p) => (p === '5000' ? '' : '5000'))}
              className={`px-3.5 min-h-[36px] rounded-full border text-xs font-medium transition-colors whitespace-nowrap ${
                maxPrice === '5000'
                  ? 'border-[#3665f3] bg-[#3665f3] text-white'
                  : 'border-[#e5e5e5] text-[#191919] hover:border-[#3665f3] hover:text-[#3665f3]'
              }`}
            >
              Under KSh 5,000
            </button>
            <button
              type="button"
              onClick={() => setLocalPickupOnly((v) => !v)}
              className={`px-3.5 min-h-[36px] rounded-full border text-xs font-medium transition-colors whitespace-nowrap ${
                localPickupOnly
                  ? 'border-[#3665f3] bg-[#3665f3] text-white'
                  : 'border-[#e5e5e5] text-[#191919] hover:border-[#3665f3] hover:text-[#3665f3]'
              }`}
            >
              Meetup / Pickup
            </button>
            <button
              type="button"
              onClick={() => setAcceptsOffersOnly((v) => !v)}
              className={`px-3.5 min-h-[36px] rounded-full border text-xs font-medium transition-colors whitespace-nowrap ${
                acceptsOffersOnly
                  ? 'border-[#3665f3] bg-[#3665f3] text-white'
                  : 'border-[#e5e5e5] text-[#191919] hover:border-[#3665f3] hover:text-[#3665f3]'
              }`}
            >
              Accepts Offers
            </button>
            <button
              type="button"
              onClick={() => setHasVideoOnly((v) => !v)}
              className={`px-3.5 min-h-[36px] rounded-full border text-xs font-medium transition-colors whitespace-nowrap ${
                hasVideoOnly
                  ? 'border-[#3665f3] bg-[#3665f3] text-white'
                  : 'border-[#e5e5e5] text-[#191919] hover:border-[#3665f3] hover:text-[#3665f3]'
              }`}
            >
              With Video Tour
            </button>
          </div>

          {activeFilterChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mb-5 text-xs">
              <span className="text-[#707070] mr-1">Active:</span>
              {activeFilterChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.onClear}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#f7f7f7] border border-[#e5e5e5] text-[#191919] font-medium hover:border-[#3665f3] hover:text-[#3665f3] transition-colors"
                >
                  <span>{chip.label}</span>
                  <X className="w-3 h-3 shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}

          <SlidingMarketplaceAd
            placement="browse"
            listings={listings}
            shopsById={shopsById}
            onSelectListing={onSelectListing}
            onNavigateBrowse={(opts) => {
              if (opts?.category) onCategoryChange(opts.category);
              if (opts?.format) onFormatChange(opts.format);
            }}
            onOpenShop={onOpenShop}
            onOpenCare={onOpenCare}
            className="mb-6"
          />

          {loading && displayedItems.length === 0 ? (
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6">
              {[1, 2, 3, 4, 5, 6].map((idx) => (
                <div
                  key={idx}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden animate-pulse"
                >
                  <div className="aspect-[4/3] bg-slate-100" />
                  <div className="p-4 space-y-3">
                    <div className="h-3 bg-slate-100 rounded w-1/2" />
                    <div className="h-4 bg-slate-100 rounded w-5/6" />
                    <div className="h-4 bg-slate-100 rounded w-1/3 mt-3" />
                  </div>
                </div>
              ))}
            </div>
          ) : displayedItems.length === 0 ? (
            <div className="bg-stone-surface border border-slate-200 rounded-xl p-12 text-center">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                No items match these filters
              </h3>
              <p className="text-sm text-slate-500 mt-1.5">
                Try another keyword, category, or clear your filters.
              </p>
              <button
                type="button"
                onClick={resetAllFilters}
                className="mt-4 px-5 py-2.5 bg-[#3665f3] hover:bg-[#2851d8] text-white text-sm font-semibold rounded-full transition-colors"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <>
              {viewMode === 'grid' ? (
                <div className="grid grid-cols-1 min-[480px]:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6">
                  {displayedItems.map((item) => (
                    <ProductCard
                      key={item.id}
                      listing={item}
                      sellerShop={
                        shopsById?.[item.sellerId] ||
                        (item.sellerFirebaseUid ? shopsById?.[item.sellerFirebaseUid] : undefined)
                      }
                      now={now}
                      isWatched={watchedIds.has(item.id)}
                      isWinning={Boolean(currentUserId && item.highBidderId === currentUserId)}
                      cartQuantity={cartQtyById?.[item.id] || 0}
                      onToggleWatch={onToggleWatch}
                      onSelect={onSelectListing}
                      onAddToCart={onAddToCart}
                    />
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  {displayedItems.map((item) => (
                    <ProductCard
                      key={item.id}
                      listing={item}
                      sellerShop={
                        shopsById?.[item.sellerId] ||
                        (item.sellerFirebaseUid ? shopsById?.[item.sellerFirebaseUid] : undefined)
                      }
                      now={now}
                      isWatched={watchedIds.has(item.id)}
                      isWinning={Boolean(currentUserId && item.highBidderId === currentUserId)}
                      cartQuantity={cartQtyById?.[item.id] || 0}
                      onToggleWatch={onToggleWatch}
                      onSelect={onSelectListing}
                      onAddToCart={onAddToCart}
                      layout="list"
                    />
                  ))}
                </div>
              )}

              {hasMore && (
                <div className="mt-8 flex flex-col items-center gap-2">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={handleLoadMore}
                    className="px-6 py-2.5 bg-white border border-[#e5e5e5] hover:border-[#3665f3] hover:text-[#3665f3] text-[#191919] text-sm font-semibold rounded-full transition-colors"
                  >
                    {loadingMore
                      ? 'Loading more...'
                      : `Load more items (${displayedItems.length} of ${total.toLocaleString()})`}
                  </button>
                </div>
              )}
            </>
          )}

          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-5">
            <MarketplaceAd
              adId="sneakers_drops"
              variant="card"
              actions={[
                {
                  label: 'Browse Style & Bags',
                  tone: 'light',
                  onClick: () => onCategoryChange('bags'),
                },
                {
                  label: 'Filter With Video',
                  tone: 'ghost',
                  onClick: () => setHasVideoOnly(true),
                },
              ]}
            />
            <MarketplaceAd
              adId="browse_tools_payouts"
              variant="card"
              actions={[
                {
                  label: 'Browse Tools & Hardware',
                  tone: 'light',
                  onClick: () => onCategoryChange('tools'),
                },
                ...(onOpenShop
                  ? [
                      {
                        label: 'Sell Your Gear',
                        tone: 'primary' as const,
                        onClick: onOpenShop,
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        </div>
      </div>

      {mobileFiltersOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Filters"
          className="fixed inset-0 z-50 bg-slate-900/40 flex"
        >
          <div className="w-80 max-w-full bg-white h-full overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-6">
              <h2 className="font-display text-lg font-bold text-slate-900">Filters</h2>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="min-h-[36px] px-2 text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                Close
              </button>
            </div>
            {filterSidebar}
          </div>
          <div className="flex-1" onClick={() => setMobileFiltersOpen(false)} />
        </div>
      )}
    </div>
  );
}
