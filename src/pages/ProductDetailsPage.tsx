import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Barcode,
  CheckCircle2,
  Clock,
  Heart,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Star,
  Store,
  TrendingDown,
} from 'lucide-react';
import { PRODUCTS } from '../data/products';
import { getBasketCompletionSuggestions, getSimilarProducts } from '../engine/recommender';
import { useStore } from '../context/StoreContext';
import { ProductVisual } from '../components/ProductVisual';
import { ProductCard } from '../components/ProductCard';

interface ProductDetailsPageProps {
  productId: string;
  onBack: () => void;
  onOpenProduct: (productId: string) => void;
}

export const ProductDetailsPage: React.FC<ProductDetailsPageProps> = ({
  productId,
  onBack,
  onOpenProduct,
}) => {
  const {
    addToCart,
    addMultipleToCart,
    wishlist,
    toggleWishlist,
    recordView,
    hybridRecommendations,
    orders,
  } = useStore();
  const [qty, setQty] = useState(1);

  const product = useMemo(
    () => PRODUCTS.find((p) => p.id === productId) || PRODUCTS[0],
    [productId]
  );

  useEffect(() => {
    setQty(1);
    recordView(product.id);
  }, [product.id, recordView]);

  const recInfo = useMemo(
    () => hybridRecommendations.find((r) => r.product.id === product.id),
    [hybridRecommendations, product.id]
  );

  const similarProducts = useMemo(() => getSimilarProducts(product.id, 4), [product.id]);

  const fbtSuggestions = useMemo(
    () => getBasketCompletionSuggestions([product.id], 3, orders),
    [product.id, orders]
  );

  const cheaperAlternatives = useMemo(
    () =>
      PRODUCTS.filter(
        (p) =>
          p.id !== product.id &&
          p.stock > 0 &&
          p.category === product.category &&
          p.price < product.price
      )
        .sort((a, b) => a.price - b.price)
        .slice(0, 2),
    [product]
  );

  const isWishlisted = wishlist.includes(product.id);
  const isOutOfStock = product.stock <= 0;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-10">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-text-muted hover:text-fresh-green transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to aisles
      </button>

      {/* Main Two-Column Product Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Visual Gallery */}
        <div className="lg:col-span-5 bg-white border border-border-subtle rounded-3xl overflow-hidden shadow-sm">
          <div className="aspect-square bg-bg-light relative">
            <ProductVisual product={product} />
            {product.discountLabel && (
              <span className="absolute top-4 left-4 px-3 py-1 rounded-lg bg-warm-yellow text-white text-xs font-bold shadow">
                {product.discountLabel}
              </span>
            )}
          </div>
        </div>

        {/* Details & Explainable AI */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-border-subtle rounded-3xl p-6 sm:p-7 space-y-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-soft-mint text-fresh-green text-xs font-bold">
                {product.category}
              </span>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                <Star className="w-4 h-4 fill-warm-yellow text-warm-yellow" />
                <span>{product.rating.toFixed(1)}</span>
                <span className="text-text-muted font-normal">({product.reviewCount} reviews)</span>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-text-muted">
                {product.brand} · {product.subcategory}
              </p>
              <h1 className="font-heading font-bold text-2xl sm:text-3xl text-text-primary mt-1">
                {product.name}
              </h1>
              <div className="flex flex-wrap items-center gap-3 text-xs text-text-muted mt-1.5">
                <span>Pack Size: {product.packSize}</span>
                {product.barcode && (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] bg-bg-light px-2 py-0.5 rounded-md border border-border-subtle">
                    <Barcode className="w-3.5 h-3.5 text-fresh-green" />
                    {product.barcode}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-[11px]">
                  <Clock className="w-3 h-3 text-fresh-green" />
                  Updated {new Date(product.lastUpdatedAt).toLocaleDateString('en-IN')}
                </span>
              </div>
            </div>

            <div className="flex items-baseline gap-3">
              <span className="font-heading font-bold text-3xl text-text-primary">
                ₹{product.price}
              </span>
              {product.originalPrice && (
                <span className="text-base text-text-muted line-through">
                  ₹{product.originalPrice}
                </span>
              )}
              <span
                className={`ml-auto text-xs font-bold px-2.5 py-1 rounded-lg ${
                  isOutOfStock
                    ? 'bg-red-50 text-red-700'
                    : 'bg-emerald-50 text-fresh-green'
                }`}
              >
                {isOutOfStock ? 'Out of Stock' : `In Stock · ${product.stock} available`}
              </span>
            </div>

            <p className="text-sm text-text-muted leading-relaxed">{product.description}</p>

            {/* Quantity & Add Actions */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <div className="inline-flex items-center border border-border-subtle rounded-xl bg-bg-light">
                <button
                  type="button"
                  disabled={isOutOfStock || qty <= 1}
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="p-3 text-text-primary disabled:opacity-40 cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-10 text-center font-heading font-bold text-sm">{qty}</span>
                <button
                  type="button"
                  disabled={isOutOfStock || qty >= product.stock}
                  onClick={() => setQty((q) => Math.min(product.stock, q + 1))}
                  className="p-3 text-text-primary disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={isOutOfStock}
                onClick={() => addToCart(product.id, qty, 'standard')}
                className="flex-1 min-w-[180px] py-3.5 px-6 rounded-xl bg-fresh-green hover:bg-fresh-green-dark disabled:bg-gray-200 disabled:text-gray-500 text-white font-heading font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ShoppingCart className="w-4 h-4" />
                {isOutOfStock ? 'Currently Unavailable' : `Add to Cart · ₹${product.price * qty}`}
              </button>

              <button
                type="button"
                onClick={() => toggleWishlist(product.id)}
                className={`p-3.5 rounded-xl border transition-colors cursor-pointer ${
                  isWishlisted
                    ? 'bg-red-50 border-red-200 text-red-600'
                    : 'bg-white border-border-subtle text-text-primary hover:border-fresh-green'
                }`}
                aria-label="Toggle wishlist"
              >
                <Heart className={`w-5 h-5 ${isWishlisted ? 'fill-red-500' : ''}`} />
              </button>
            </div>

            <div className="flex flex-wrap gap-4 pt-3 border-t border-border-subtle text-xs text-text-muted">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-fresh-green" />
                Farm-fresh quality guarantee
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-fresh-green" />
                Free delivery over ₹499
              </span>
            </div>

            {/* Canonical Product vs Retailer Listings Comparison */}
            {product.retailerListings && product.retailerListings.length > 0 && (
              <div className="pt-4 border-t border-border-subtle space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-text-primary flex items-center gap-1.5">
                    <Store className="w-3.5 h-3.5 text-fresh-green" />
                    Retailer Availability &amp; Price Comparison
                  </p>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200">
                    Sample Demo Listings
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {product.retailerListings.map((listing) => (
                    <div
                      key={listing.retailerId}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-bg-light border border-border-subtle text-xs"
                    >
                      <div>
                        <p className="font-bold text-text-primary">{listing.retailerName}</p>
                        <p className="text-[10px] text-text-muted capitalize">
                          {listing.inventoryStatus.replace(/_/g, ' ')}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-heading font-bold text-fresh-green">
                          ₹{listing.price}
                        </p>
                        {listing.mrp > listing.price && (
                          <p className="text-[10px] text-text-muted line-through">
                            MRP ₹{listing.mrp}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Explainable AI Recommendation Panel */}
          <div className="bg-soft-mint/65 border border-fresh-green/20 rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4.5 h-4.5 text-fresh-green" />
                <h2 className="font-heading font-bold text-base text-text-primary">
                  Why FreshCart AI Recommends This
                </h2>
              </div>
              {recInfo && (
                <span className="px-2.5 py-1 rounded-lg bg-fresh-green text-white text-xs font-bold">
                  {recInfo.matchPercent}% Personalised Match
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white rounded-2xl p-3.5 border border-border-subtle">
                <p className="text-[10px] font-bold uppercase tracking-wider text-fresh-green">
                  Content Similarity (TF-IDF)
                </p>
                <p className="text-xs text-text-primary mt-1 leading-relaxed">
                  {recInfo?.explanations.contentBased ||
                    `Matches ${product.category} and ${product.brand} attributes in our catalogue.`}
                </p>
              </div>
              <div className="bg-white rounded-2xl p-3.5 border border-border-subtle">
                <p className="text-[10px] font-bold uppercase tracking-wider text-fresh-green">
                  Collaborative Signal
                </p>
                <p className="text-xs text-text-primary mt-1 leading-relaxed">
                  {recInfo?.explanations.collaborative ||
                    'Frequently co-purchased with top weekly FreshCart baskets.'}
                </p>
              </div>
              <div className="bg-white rounded-2xl p-3.5 border border-border-subtle">
                <p className="text-[10px] font-bold uppercase tracking-wider text-fresh-green">
                  Aisle & Dietary Fit
                </p>
                <p className="text-xs text-text-primary mt-1 leading-relaxed">
                  {recInfo?.explanations.categoryMatch ||
                    `Popular choice in ${product.category}.`}
                </p>
              </div>
            </div>

            {cheaperAlternatives.length > 0 && (
              <div className="pt-2 border-t border-fresh-green/15">
                <p className="text-xs font-bold text-text-primary flex items-center gap-1.5 mb-2">
                  <TrendingDown className="w-3.5 h-3.5 text-fresh-green" />
                  Budget-Friendly Alternatives in {product.category}
                </p>
                <div className="flex flex-wrap gap-2">
                  {cheaperAlternatives.map((alt) => (
                    <button
                      key={alt.id}
                      onClick={() => onOpenProduct(alt.id)}
                      className="px-3 py-1.5 rounded-xl bg-white border border-border-subtle hover:border-fresh-green text-xs font-semibold text-text-primary cursor-pointer"
                    >
                      {alt.shortName} · <span className="text-fresh-green font-bold">₹{alt.price}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Frequently Bought Together (Previous Orders + FP-Growth) */}
      {fbtSuggestions.length > 0 && (
        <section className="bg-soft-mint/55 border border-fresh-green/20 rounded-3xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-fresh-green">
                {fbtSuggestions.some((s) => s.fromPreviousOrder)
                  ? 'Previous Orders · FP-Growth Pairings'
                  : 'FP-Growth Basket Intelligence'}
              </p>
              <h2 className="font-heading font-bold text-xl text-text-primary mt-0.5">
                Frequently Bought Together with {product.shortName}
              </h2>
            </div>
            <button
              type="button"
              onClick={() =>
                addMultipleToCart(
                  [product.id, ...fbtSuggestions.map((s) => s.product.id)],
                  'bundle'
                )
              }
              className="px-4 py-2 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Add Bundle ({fbtSuggestions.length + 1} items · ₹
              {product.price + fbtSuggestions.reduce((sum, s) => sum + s.product.price, 0)})
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {fbtSuggestions.map((sugg) => (
              <div
                key={sugg.product.id}
                className="bg-white border border-border-subtle rounded-2xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenProduct(sugg.product.id)}
                    className="w-16 h-16 rounded-xl overflow-hidden bg-bg-light border border-border-subtle shrink-0 cursor-pointer"
                  >
                    <ProductVisual product={sugg.product} />
                  </button>
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenProduct(sugg.product.id)}
                      className="font-heading font-bold text-xs text-text-primary hover:text-fresh-green text-left line-clamp-2 cursor-pointer"
                    >
                      {sugg.product.shortName}
                    </button>
                    <p className="text-xs font-bold text-fresh-green tabular-nums mt-0.5">
                      ₹{sugg.product.price}
                    </p>
                    <p className="text-[10px] font-mono text-text-muted mt-0.5 tabular-nums">
                      {sugg.fromPreviousOrder && sugg.sourceOrderId
                        ? `Order ${sugg.sourceOrderId}`
                        : `Conf ${Math.round(sugg.confidence * 100)}% · Lift ${sugg.lift.toFixed(1)}×`}
                    </p>
                  </div>
                </div>
                <p className="text-[11px] text-text-muted leading-snug">{sugg.reason}</p>
                <button
                  type="button"
                  onClick={() => addToCart(sugg.product.id, 1, 'basket-completion')}
                  className="w-full py-2 rounded-xl bg-soft-mint hover:bg-fresh-green text-fresh-green hover:text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  + Add Pairing
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Similar Products Shelf (TF-IDF Cosine Similarity) */}
      <section>
        <div className="mb-4">
          <p className="text-xs font-bold uppercase tracking-wider text-fresh-green">
            Content-Based TF-IDF Similarity
          </p>
          <h2 className="font-heading font-bold text-2xl text-text-primary mt-0.5">
            Similar Products You May Like
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {similarProducts.map((p) => (
            <ProductCard key={p.id} product={p} onOpenProduct={onOpenProduct} />
          ))}
        </div>
      </section>
    </div>
  );
};
