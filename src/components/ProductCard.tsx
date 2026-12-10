import { Heart, ShoppingCart } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import { ListingVisual } from './ListingVisual';
import {
  formatCountdown,
  formatCurrency,
  formatDeliverySummary,
  getCategoryLabel,
} from '../utils/format';
import type { Listing, UserPublic } from '../types';

interface ProductCardProps {
  listing: Listing;
  sellerShop?: UserPublic | null;
  now: number;
  isWatched: boolean;
  isWinning?: boolean;
  cartQuantity?: number;
  onToggleWatch: (listingId: string) => void;
  onSelect: (listingId: string) => void;
  onAddToCart?: (listingId: string) => void;
  layout?: 'grid' | 'list';
}

export const ProductCard = memo(function ProductCard({
  listing,
  sellerShop,
  now,
  isWatched,
  isWinning,
  cartQuantity = 0,
  onToggleWatch,
  onSelect,
  onAddToCart,
  layout = 'grid',
}: ProductCardProps) {
  const [bidFlash, setBidFlash] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const prevBidRef = useRef(listing.currentBid);
  const justAddedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (justAddedTimerRef.current) window.clearTimeout(justAddedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (listing.currentBid !== prevBidRef.current) {
      prevBidRef.current = listing.currentBid;
      setBidFlash(true);
      const timer = window.setTimeout(() => setBidFlash(false), 900);
      return () => window.clearTimeout(timer);
    }
  }, [listing.currentBid]);

  const hasAuction = listing.format === 'auction' || listing.format === 'both';
  const hasBin = listing.format === 'buy_it_now' || listing.format === 'both';
  const canAddToCart = Boolean(onAddToCart && hasBin && listing.status === 'active' && listing.stock > 0);
  const timeRemaining = hasAuction ? formatCountdown(listing.endsAt, now) : null;
  const isEndingSoon =
    hasAuction && listing.status === 'active' && listing.endsAt - now < 2 * 3600 * 1000;

  const formatLabel =
    listing.format === 'both'
      ? 'Auction · Fixed Price'
      : listing.format === 'auction'
      ? 'Auction'
      : 'Fixed Price';

  const deliveryText = formatDeliverySummary(listing);
  const shopDisplayName =
    sellerShop?.shopProfile?.shopName || listing.sellerShopName || listing.sellerName;
  const shopLocation =
    sellerShop?.shopProfile?.shopAddress ||
    sellerShop?.location ||
    listing.pickupCity ||
    listing.location;
  const shopPositive = sellerShop?.positivePercent ?? listing.sellerFeedbackPercent;

  const handleQuickAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onAddToCart) return;
    onAddToCart(listing.id);
    setJustAdded(true);
    if (justAddedTimerRef.current) window.clearTimeout(justAddedTimerRef.current);
    justAddedTimerRef.current = window.setTimeout(() => setJustAdded(false), 1100);
  };

  const handleCardKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(listing.id);
    }
  };

  if (layout === 'list') {
    return (
      <article className="group bg-white border border-[#e5e5e5] rounded-lg p-3.5 sm:p-4 flex flex-col sm:flex-row gap-4 sm:gap-5 hover:border-[#3665f3] transition-all min-w-0">
        <div
          onClick={() => onSelect(listing.id)}
          className="relative w-full sm:w-52 aspect-square rounded-lg overflow-hidden bg-[#f7f7f7] shrink-0 cursor-pointer"
        >
          <ListingVisual
            src={listing.images[0] || ''}
            alt={listing.title}
            className="transition-transform duration-300 group-hover:scale-[1.03]"
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleWatch(listing.id);
            }}
            aria-pressed={isWatched}
            aria-label={isWatched ? 'Remove from saved' : 'Save item'}
            className="absolute top-2.5 right-2.5 w-9 h-9 rounded-full bg-white/95 hover:bg-white flex items-center justify-center shadow-sm transition-colors"
          >
            <Heart
              className={`w-4 h-4 ${
                isWatched ? 'fill-[#e53238] text-[#e53238]' : 'text-[#707070]'
              }`}
            />
          </button>
        </div>

        <div className="flex-1 min-w-0 flex flex-col justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#707070] mb-1">
              <span>{getCategoryLabel(listing.category)}</span>
              <span aria-hidden="true">·</span>
              <span>{listing.condition}</span>
              <span aria-hidden="true">·</span>
              <span className={hasAuction ? 'text-[#996600] font-semibold' : ''}>{formatLabel}</span>
              {listing.videoUrl && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#3665f3] font-medium">Video</span>
                </>
              )}
            </div>
            <h3
              onClick={() => onSelect(listing.id)}
              className="text-base font-medium text-[#191919] group-hover:text-[#3665f3] group-hover:underline cursor-pointer line-clamp-2 break-words"
            >
              {listing.title}
            </h3>
            <div className="text-xs text-[#707070] mt-1 truncate">
              <span className="font-medium text-[#191919]">{shopDisplayName}</span>
              {shopLocation ? ` · ${shopLocation}` : ''} · {shopPositive}% positive
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-[#e5e5e5] flex flex-wrap items-end justify-between gap-3 sm:gap-4 min-w-0">
            <div
              className={`rounded px-1.5 py-0.5 -mx-1.5 transition-colors min-w-0 ${
                bidFlash ? 'animate-bid-flash' : ''
              }`}
            >
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-lg font-bold text-[#191919] tabular-nums whitespace-nowrap">
                  {formatCurrency(
                    hasAuction ? listing.currentBid : listing.buyItNowPrice ?? listing.currentBid
                  )}
                </span>
                {listing.format === 'both' && listing.buyItNowPrice && (
                  <span className="text-xs text-[#707070] tabular-nums whitespace-nowrap">
                    or {formatCurrency(listing.buyItNowPrice)} fixed
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#707070] mt-0.5 tabular-nums">
                {hasAuction ? (
                  <>
                    <span className="text-[#996600] font-semibold">
                      {listing.bidCount} {listing.bidCount === 1 ? 'bid' : 'bids'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={isEndingSoon ? 'text-[#e53238] font-medium' : ''}>
                      {listing.status === 'active'
                        ? `${timeRemaining} left`
                        : listing.status === 'sold'
                        ? 'Sold'
                        : 'Ended'}
                    </span>
                  </>
                ) : (
                  <span className={listing.stock <= 2 && listing.stock > 0 ? 'text-[#e53238] font-medium' : ''}>
                    {listing.stock > 0 ? `${listing.stock} left` : 'Out of stock'}
                  </span>
                )}
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-full">{deliveryText}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-[#707070] min-w-0">
              {canAddToCart && (
                <button
                  type="button"
                  onClick={handleQuickAdd}
                  className={`min-h-[36px] px-4 py-1.5 text-xs font-semibold rounded-full transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                    justAdded
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#3665f3] hover:bg-[#2851d8] text-white'
                  }`}
                >
                  <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {justAdded
                      ? 'Added!'
                      : cartQuantity > 0
                      ? `In Cart (${cartQuantity}) · +1`
                      : 'Add to Cart'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onSelect(listing.id)}
                className={`min-h-[36px] px-4 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
                  canAddToCart
                    ? 'border border-[#e5e5e5] hover:border-[#3665f3] text-[#191919]'
                    : 'bg-[#3665f3] hover:bg-[#2851d8] text-white'
                }`}
              >
                {hasAuction && listing.status === 'active' ? 'View & Bid' : 'Order'}
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      tabIndex={0}
      onClick={() => onSelect(listing.id)}
      onKeyDown={handleCardKeyDown}
      className="group bg-white flex flex-col cursor-pointer hover:-translate-y-0.5 transition-all duration-200 rounded-lg focus-visible:outline-none"
    >
      <div className="relative aspect-square bg-[#f7f7f7] rounded-lg overflow-hidden mb-2.5 border border-[#e5e5e5]/70">
        <ListingVisual
          src={listing.images[0] || ''}
          alt={listing.title}
          className="transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleWatch(listing.id);
          }}
          aria-pressed={isWatched}
          aria-label={isWatched ? 'Remove from saved' : 'Save item'}
          className="absolute top-2.5 right-2.5 w-9 h-9 rounded-full bg-white/95 hover:bg-white flex items-center justify-center shadow-xs transition-colors"
        >
          <Heart
            className={`w-4 h-4 ${
              isWatched ? 'fill-[#e53238] text-[#e53238]' : 'text-[#707070]'
            }`}
          />
        </button>
        {listing.status !== 'active' && (
          <div className="absolute inset-0 bg-[#191919]/45 flex items-center justify-center">
            <span className="px-3 py-1 bg-white text-[#191919] text-xs font-semibold rounded-full">
              {listing.status === 'sold' ? 'Sold' : 'Ended'}
            </span>
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-medium text-[#191919] leading-snug line-clamp-2 break-words min-h-[2.45rem] group-hover:text-[#3665f3] group-hover:underline transition-colors">
            {listing.title}
          </h3>
          <div className="flex items-center justify-between gap-2 text-xs text-[#707070] mt-1 min-w-0">
            <span className="truncate min-w-0">
              {listing.condition}
              {listing.videoUrl ? ' · Video' : ''}
            </span>
            {isWinning && (
              <span className="text-emerald-700 font-semibold shrink-0">
                {listing.status === 'sold' ? 'Won' : 'Winning'}
              </span>
            )}
          </div>
          <div className="text-[11px] text-[#707070] mt-0.5 truncate min-w-0">
            <span className="font-medium text-[#191919]">{shopDisplayName}</span>
            {shopLocation ? ` · ${shopLocation}` : ''} · {shopPositive}%
          </div>
        </div>

        <div className="min-w-0 space-y-1">
          <div className={`rounded px-1 -mx-1 transition-colors ${bidFlash ? 'animate-bid-flash' : ''}`}>
            <div className="flex items-baseline justify-between gap-2 min-w-0">
              <span className="text-base font-bold text-[#191919] tabular-nums whitespace-nowrap">
                {formatCurrency(
                  hasAuction ? listing.currentBid : listing.buyItNowPrice ?? listing.currentBid
                )}
              </span>
              {hasBin && hasAuction && listing.buyItNowPrice && (
                <span className="text-[11px] text-[#707070] tabular-nums truncate min-w-0">
                  {formatCurrency(listing.buyItNowPrice)} fixed
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs text-[#707070] tabular-nums min-w-0">
            {hasAuction ? (
              <>
                <span className="text-[#996600] font-semibold whitespace-nowrap">
                  {listing.bidCount} {listing.bidCount === 1 ? 'bid' : 'bids'} · Auction
                </span>
                <span className={`whitespace-nowrap ${isEndingSoon ? 'text-[#e53238] font-medium' : ''}`}>
                  {listing.status === 'active'
                    ? `${timeRemaining}`
                    : listing.status === 'sold'
                    ? 'Sold'
                    : 'Ended'}
                </span>
              </>
            ) : (
              <>
                <span className="truncate min-w-0">{deliveryText}</span>
                {listing.stock <= 2 && listing.stock > 0 && (
                  <span className="text-[#e53238] font-medium whitespace-nowrap shrink-0">
                    {listing.stock} left
                  </span>
                )}
              </>
            )}
          </div>

          {canAddToCart ? (
            <button
              type="button"
              onClick={handleQuickAdd}
              className={`mt-2 w-full min-h-[34px] px-3 py-1.5 text-xs font-semibold rounded-full transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                justAdded
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#3665f3] hover:bg-[#2851d8] text-white'
              }`}
            >
              <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {justAdded
                  ? 'Added to Cart'
                  : cartQuantity > 0
                  ? `In Cart (${cartQuantity}) · +1`
                  : 'Add to Cart'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(listing.id);
              }}
              className="mt-2 w-full min-h-[34px] px-3 py-1.5 border border-[#e5e5e5] hover:border-[#3665f3] hover:text-[#3665f3] text-[#191919] text-xs font-semibold rounded-full transition-colors whitespace-nowrap truncate"
            >
              {hasAuction && listing.status === 'active' ? 'View & Bid' : 'View Details'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
});
