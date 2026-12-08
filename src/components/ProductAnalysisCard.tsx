import React from 'react';
import { Check, Plus, ShoppingCart, Star } from 'lucide-react';
import { ProductAnalysisOption, ProductAnalysisResult } from '../types';
import { PRODUCTS } from '../data/products';
import { ProductVisual } from './ProductVisual';

interface ProductAnalysisCardProps {
  analysis: ProductAnalysisResult;
  cartQuantities: Record<string, number>;
  onAddOption: (option: ProductAnalysisOption) => void;
  compact?: boolean;
}

export const ProductAnalysisCard: React.FC<ProductAnalysisCardProps> = ({
  analysis,
  cartQuantities,
  onAddOption,
  compact = false,
}) => {
  if (!analysis.found || !analysis.primary) {
    return null;
  }

  const primary = analysis.primary;
  const primaryProduct = PRODUCTS.find((p) => p.id === primary.productId);
  const inCartQty = cartQuantities[primary.productId] || 0;

  return (
    <div className="bg-white border border-border-subtle rounded-2xl overflow-hidden shadow-sm">
      {/* Top Analysis Summary Header */}
      <div className="px-4 py-2.5 bg-soft-mint/65 border-b border-border-subtle flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-text-primary">
          Price & Quality Analysis · {analysis.requestedSummary}
        </span>
        <span className="text-fresh-green font-semibold tabular-nums">
          {primary.inStock ? `${primary.stock} in stock` : 'Out of stock'}
        </span>
      </div>

      {/* Primary Option Details */}
      <div className={`${compact ? 'p-3.5' : 'p-4'} flex flex-col sm:flex-row gap-4`}>
        {primaryProduct && (
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-bg-light border border-border-subtle shrink-0">
            <ProductVisual product={primaryProduct} />
          </div>
        )}

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="font-heading font-bold text-base text-text-primary leading-snug">
                {primary.shortName}
              </h3>
              <p className="text-xs text-text-muted mt-0.5 flex flex-wrap items-center gap-1.5">
                <span>{primary.brand}</span>
                <span aria-hidden="true">·</span>
                <span>{primary.weight} pack</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5 text-text-primary font-medium">
                  <Star className="w-3 h-3 fill-warm-yellow text-warm-yellow" />
                  {primary.rating}
                </span>
                {primary.isOrganic && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-fresh-green font-medium">Organic</span>
                  </>
                )}
              </p>
            </div>

            <div className="text-right">
              <div className="font-heading font-bold text-xl text-fresh-green tabular-nums">
                ₹{primary.totalPrice}
              </div>
              <div className="text-[11px] text-text-muted tabular-nums">
                {primary.pricePerBaseUnitLabel}
                {primary.savings > 0 && (
                  <span className="text-fresh-green font-semibold ml-1.5">
                    Save ₹{primary.savings}
                  </span>
                )}
              </div>
            </div>
          </div>

          <p className="mt-2 text-xs text-text-muted leading-relaxed">
            {primary.description}
          </p>

          {/* Pack Calculation & Direct Add CTA */}
          <div className="mt-3 pt-3 border-t border-border-subtle/80 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-text-primary">
              <span className="text-text-muted">Calculated: </span>
              <strong className="tabular-nums">{primary.effectiveQuantityLabel}</strong>
              {primary.packNote && (
                <span className="block text-[11px] text-text-muted mt-0.5">{primary.packNote}</span>
              )}
            </div>

            <button
              type="button"
              disabled={!primary.inStock}
              onClick={() => onAddOption(primary)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                inCartQty > 0
                  ? 'bg-soft-mint text-fresh-green border border-fresh-green/30 hover:bg-fresh-green hover:text-white'
                  : 'bg-fresh-green hover:bg-fresh-green-dark text-white shadow-sm'
              }`}
            >
              {inCartQty > 0 ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    In Cart ({inCartQty}) · Add {primary.packsNeeded} more (₹{primary.totalPrice})
                  </span>
                </>
              ) : (
                <>
                  <ShoppingCart className="w-3.5 h-3.5" />
                  <span>
                    Add {primary.effectiveQuantityLabel} · ₹{primary.totalPrice}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Comparable Alternatives */}
      {analysis.alternatives.length > 0 && (
        <div className="px-4 py-2.5 bg-bg-light border-t border-border-subtle">
          <p className="text-[11px] font-semibold text-text-muted mb-2">
            Other matching options in store
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {analysis.alternatives.slice(0, 2).map((alt) => (
              <div
                key={alt.productId}
                className="flex items-center justify-between gap-2 bg-white border border-border-subtle rounded-xl px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-text-primary truncate">
                    {alt.shortName}
                  </p>
                  <p className="text-[11px] text-text-muted truncate tabular-nums">
                    {alt.brand} · ₹{alt.unitPrice} / {alt.weight}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!alt.inStock}
                  onClick={() => onAddOption({ ...alt, packsNeeded: 1, totalPrice: alt.unitPrice, effectiveQuantityLabel: alt.weight })}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-soft-mint hover:bg-fresh-green text-fresh-green hover:text-white text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-3 h-3" />
                  ₹{alt.unitPrice}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
