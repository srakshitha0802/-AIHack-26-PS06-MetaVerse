import React, { useState } from 'react';
import {
  Heart,
  Info,
  Minus,
  MoreHorizontal,
  Plus,
  Star,
  ThumbsUp,
} from 'lucide-react';
import { ExplainableRecommendationPayload, FeedbackType, Product } from '../types';
import { useStore } from '../context/StoreContext';
import { ProductVisual } from './ProductVisual';

interface ProductCardProps {
  product: Product;
  onOpenProduct: (productId: string) => void;
  reason?: string;
  badgeLabel?: string;
  matchPercent?: number;
  showReason?: boolean;
  source?: 'standard' | 'ai-pick' | 'bundle' | 'basket-completion';
  explanationPayload?: ExplainableRecommendationPayload;
  onAddOverride?: (productId: string) => void;
  onQtyOverride?: (productId: string, nextQty: number) => void;
  cartQtyOverride?: number;
  addLabelOverride?: string;
}

const FEEDBACK_OPTIONS: Array<{ type: FeedbackType; label: string }> = [
  { type: 'like', label: 'Like this pick' },
  { type: 'not_interested', label: 'Not interested' },
  { type: 'dont_recommend_again', label: "Don't recommend again" },
  { type: 'wrong_size', label: 'Wrong pack size' },
  { type: 'too_expensive', label: 'Too expensive' },
  { type: 'already_purchased', label: 'Already purchased' },
  { type: 'not_relevant', label: 'Not relevant' },
];

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  onOpenProduct,
  reason,
  matchPercent,
  showReason = false,
  source = 'standard',
  explanationPayload,
  onAddOverride,
  onQtyOverride,
  cartQtyOverride,
  addLabelOverride,
}) => {
  const {
    cart,
    addToCart,
    updateQuantity,
    wishlist,
    toggleWishlist,
    prefs,
    recordRecommendationClick,
    submitFeedback,
    openExplanationModal,
  } = useStore();

  const [feedbackMenuOpen, setFeedbackMenuOpen] = useState(false);

  const isWishlisted = wishlist.includes(product.id);
  const inCartQty =
    cartQtyOverride !== undefined
      ? cartQtyOverride
      : cart.find((c) => c.productId === product.id)?.quantity || 0;
  const isOutOfStock = product.stock <= 0;

  const handleOpen = () => {
    if (showReason) {
      recordRecommendationClick(
        product.id,
        source === 'ai-pick' ? 'Recommended for You' : 'Catalogue'
      );
    }
    onOpenProduct(product.id);
  };

  const handleAdd = () => {
    if (onAddOverride) {
      onAddOverride(product.id);
    } else {
      addToCart(product.id, 1, source);
    }
  };

  const handleStep = (nextQty: number) => {
    if (onQtyOverride) {
      onQtyOverride(product.id, nextQty);
    } else {
      updateQuantity(product.id, nextQty);
    }
  };

  return (
    <article className="group bg-white border border-border-subtle rounded-2xl overflow-hidden flex flex-col hover:shadow-md hover:border-fresh-green/40 transition-all">
      {/* Image Container */}
      <div
        onClick={handleOpen}
        className="relative aspect-[4/3] bg-bg-light overflow-hidden cursor-pointer"
      >
        <ProductVisual
          product={product}
          className="group-hover:scale-105 transition-transform duration-300"
        />

        {/* Single primary status badge max (clean visual hierarchy) */}
        {isOutOfStock ? (
          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-gray-900/90 text-white text-[10px] font-bold">
            Out of Stock
          </span>
        ) : product.discountLabel ? (
          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-warm-yellow text-white text-[10px] font-bold tracking-wide shadow-sm">
            {product.discountLabel}
          </span>
        ) : product.isNewProduct ? (
          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-fresh-green text-white text-[10px] font-bold tracking-wide shadow-sm">
            New Arrival
          </span>
        ) : null}

        {/* Wishlist & 7-Type Feedback Menu */}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setFeedbackMenuOpen((o) => !o);
              }}
              aria-label={`Recommendation feedback for ${product.name}`}
              title="Give feedback on this recommendation"
              className="w-8 h-8 rounded-full bg-white/90 hover:bg-white shadow-sm flex items-center justify-center text-text-muted hover:text-text-primary transition-colors cursor-pointer"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {feedbackMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 mt-1.5 w-48 bg-white border border-border-subtle rounded-xl shadow-xl py-1.5 z-30"
              >
                <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  Recommendation Feedback
                </p>
                {FEEDBACK_OPTIONS.map((opt) => (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() => {
                      submitFeedback(product.id, opt.type);
                      setFeedbackMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs text-text-primary hover:bg-soft-mint hover:text-fresh-green transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    {opt.type === 'like' && <ThumbsUp className="w-3 h-3 text-fresh-green" />}
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleWishlist(product.id);
            }}
            aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
            className="w-8 h-8 rounded-full bg-white/90 hover:bg-white shadow-sm flex items-center justify-center transition-colors cursor-pointer"
          >
            <Heart
              className={`w-4 h-4 ${
                isWishlisted ? 'fill-red-500 text-red-500' : 'text-text-muted'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Card Body — Zero-Pill Clean Typography */}
      <div className="p-3.5 flex-1 flex flex-col">
        <div className="flex items-center justify-between gap-2 text-[11px] text-text-muted mb-1">
          <span className="truncate font-medium">
            {product.brand} · {product.weight}
          </span>
          <span className="flex items-center gap-0.5 text-text-primary font-semibold shrink-0 tabular-nums">
            <Star className="w-3 h-3 fill-warm-yellow text-warm-yellow" />
            {product.rating.toFixed(1)}
          </span>
        </div>

        <button
          type="button"
          onClick={handleOpen}
          className="text-left font-heading font-bold text-sm text-text-primary group-hover:text-fresh-green transition-colors line-clamp-2 cursor-pointer"
        >
          {product.name}
        </button>

        {/* Grounded Explanation + "Why recommended?" trigger */}
        {showReason && reason && prefs.showAiExplanations && (
          <div className="mt-2 pt-2 border-t border-border-subtle/70 space-y-1">
            <p className="text-[11px] text-text-muted leading-snug line-clamp-2">{reason}</p>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => openExplanationModal(product, explanationPayload)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-fresh-green hover:underline cursor-pointer whitespace-nowrap"
              >
                <Info className="w-3 h-3" />
                Why recommended?
              </button>
              {matchPercent ? (
                <span className="text-[11px] font-semibold text-fresh-green tabular-nums">
                  {matchPercent}% match
                </span>
              ) : null}
            </div>
          </div>
        )}

        {/* Footer Price + Add / Quantity Controls */}
        <div className="mt-auto pt-3 flex items-center justify-between gap-2">
          <div>
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span className="font-heading font-bold text-base text-text-primary">
                ₹{product.price}
              </span>
              {product.originalPrice && (
                <span className="text-xs text-text-muted line-through">
                  ₹{product.originalPrice}
                </span>
              )}
            </div>
            <p className="text-[10px] text-text-muted tabular-nums">
              {isOutOfStock ? 'Restocking soon' : `${product.stock} in stock`}
            </p>
          </div>

          {inCartQty > 0 ? (
            <div className="inline-flex items-center border border-fresh-green/40 rounded-xl bg-soft-mint/60 overflow-hidden shrink-0">
              <button
                type="button"
                onClick={() => handleStep(inCartQty - 1)}
                aria-label={`Decrease quantity of ${product.name}`}
                className="px-2 py-1.5 text-fresh-green hover:bg-fresh-green hover:text-white transition-colors cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 text-xs font-bold text-text-primary tabular-nums">
                {inCartQty}
              </span>
              <button
                type="button"
                disabled={inCartQty >= product.stock}
                onClick={() => handleStep(inCartQty + 1)}
                aria-label={`Increase quantity of ${product.name}`}
                className="px-2 py-1.5 text-fresh-green hover:bg-fresh-green hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isOutOfStock}
              onClick={handleAdd}
              className={`flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                isOutOfStock
                  ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                  : 'bg-fresh-green hover:bg-fresh-green-dark text-white cursor-pointer shadow-sm'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isOutOfStock ? 'Unavailable' : addLabelOverride || 'Add'}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
