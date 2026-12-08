import React, { useMemo } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  Clock,
  Info,
  Mic,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import { AppRoute, ColdStartAisle, GroceryCategory } from '../types';
import { ALL_CATEGORIES, BUNDLE_PRODUCT_IDS, PRODUCTS } from '../data/products';
import { useStore } from '../context/StoreContext';
import { ProductCard } from '../components/ProductCard';
import { ProductVisual } from '../components/ProductVisual';

interface HomePageProps {
  onOpenProduct: (productId: string) => void;
  onNavigate: (route: AppRoute) => void;
  onSelectCategory: (cat: GroceryCategory | 'All') => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  onOpenProduct,
  onNavigate,
  onSelectCategory,
}) => {
  const {
    customerName,
    customerLocation,
    shoppingMode,
    setShoppingMode,
    behaviourProfile,
    refreshSession,
    refreshRecommendations,
    recommendedForYou,
    favouriteCategoryShelves,
    advancedBasketSuggestions,
    buyAgainSuggestions,
    newProductDiscovery,
    activeGroup,
    activeGroupRecs,
    addToCart,
    addMultipleToCart,
    recentlyViewed,
    coldStartAisles,
    toggleColdStartAisle,
    onboardingSkipped,
    skipOnboarding,
    setVisualSearchOpen,
    openExplanationModal,
  } = useStore();

  const bundleProducts = useMemo(
    () => BUNDLE_PRODUCT_IDS.map((id) => PRODUCTS.find((p) => p.id === id)!).filter(Boolean),
    []
  );
  const bundlePrice = useMemo(
    () => bundleProducts.reduce((s, p) => s + p.price, 0),
    [bundleProducts]
  );
  const bundleDiscounted = Math.round(bundlePrice * 0.92);

  const recentlyViewedProducts = useMemo(
    () =>
      recentlyViewed
        .map((id) => PRODUCTS.find((p) => p.id === id))
        .filter((p): p is NonNullable<typeof p> => Boolean(p))
        .slice(0, 4),
    [recentlyViewed]
  );

  const firstName = customerName.split(' ')[0];
  const showOnboardingCard =
    !onboardingSkipped &&
    (behaviourProfile.coldStartStage === 'stage_1_zero' ||
      behaviourProfile.coldStartStage === 'stage_2_early');

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-12">
      {/* 1. Clean Personalised Storefront Header */}
      <section className="bg-white border border-border-subtle rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-xs">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-semibold text-fresh-green">
            Welcome back, {firstName} · Delivering to {customerLocation}
          </p>
          <h1 className="font-heading font-bold text-2xl sm:text-3xl text-text-primary tracking-tight text-balance">
            Your Personalised Grocery Shelf
          </h1>
          <p className="text-sm text-text-muted leading-relaxed">
            Tailored to your regular staples, favourite aisles, and current basket. Tap “Why
            recommended?” on any item to inspect or adjust your picks.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
          {/* Shopping Mode Switcher */}
          <div className="inline-flex bg-bg-light border border-border-subtle rounded-xl p-1 gap-1 self-start lg:self-end">
            {(
              [
                { id: 'personal', label: 'Personal' },
                { id: 'friends', label: 'Friends' },
                { id: 'shared_cart', label: 'Shared Cart' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setShoppingMode(m.id);
                  if (m.id !== 'personal') onNavigate('friends');
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  shoppingMode === m.id
                    ? 'bg-fresh-green text-white'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Direct Shopping Tools */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('catalogue')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Browse Catalogue
            </button>
            <button
              type="button"
              onClick={() => onNavigate('voice')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-soft-mint hover:bg-fresh-green text-fresh-green hover:text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" />
              Voice Order
            </button>
            <button
              type="button"
              onClick={() => setVisualSearchOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-border-subtle hover:border-fresh-green text-text-primary hover:text-fresh-green text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-fresh-green" />
              Visual Scan
            </button>
          </div>
        </div>
      </section>

      {/* 2. Optional Quick Onboarding (New & Early Shoppers) */}
      {showOnboardingCard && (
        <section className="bg-white border border-fresh-green/30 rounded-2xl p-6 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-fresh-green">Optional Quick Setup</p>
              <h2 className="font-heading font-bold text-lg text-text-primary mt-0.5">
                Pick the aisles you shop most often
              </h2>
              <p className="text-xs text-text-muted mt-0.5">
                Select a few categories to personalise your shelf right away, or skip to explore
                popular everyday staples.
              </p>
            </div>
            <button
              type="button"
              onClick={skipOnboarding}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-border-subtle text-xs font-semibold text-text-muted hover:text-text-primary cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              Skip
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {ALL_CATEGORIES.map((aisle) => {
              const active = coldStartAisles.includes(aisle as ColdStartAisle);
              return (
                <button
                  key={aisle}
                  type="button"
                  onClick={() => toggleColdStartAisle(aisle as ColdStartAisle)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-fresh-green text-white border-fresh-green'
                      : 'bg-bg-light text-text-primary border-border-subtle hover:border-fresh-green'
                  }`}
                >
                  {active && <Check className="w-3.5 h-3.5" />}
                  {aisle}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Picked for You (Controlled Refresh Preserving Category Hierarchy) */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="font-heading font-bold text-2xl text-text-primary">Picked for You</h2>
            <p className="text-xs text-text-muted mt-1">
              A balanced mix of your favourite staples, complementary aisles, and fresh discoveries
              {refreshSession.refreshCount > 0 && (
                <span className="tabular-nums">
                  {' '}
                  · Refreshed {refreshSession.refreshCount}× (top aisles kept in order)
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={refreshRecommendations}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-border-subtle hover:border-fresh-green text-xs font-bold text-text-primary hover:text-fresh-green transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Picks
            </button>
            <button
              type="button"
              onClick={() => onNavigate('catalogue')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-fresh-green hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              All {PRODUCTS.length} items
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {recommendedForYou.slice(0, 8).map((rec) => (
            <ProductCard
              key={rec.product.id}
              product={rec.product}
              onOpenProduct={onOpenProduct}
              reason={rec.reason}
              badgeLabel={rec.badgeLabel}
              matchPercent={rec.matchPercent}
              explanationPayload={rec.explanationPayload}
              showReason
              source="ai-pick"
            />
          ))}
        </div>
      </section>

      {/* 4. Your Top Aisles (Dynamically Ordered by Your Shopping Habits) */}
      <section className="pt-10 border-t border-border-subtle space-y-8">
        <div>
          <h2 className="font-heading font-bold text-2xl text-text-primary">Your Top Aisles</h2>
          <p className="text-xs text-text-muted mt-1">
            Ordered automatically from how often and how recently you shop each category.
          </p>
        </div>

        <div className="space-y-9">
          {favouriteCategoryShelves.map(({ pref, items }) => (
            <div key={pref.category} className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-border-subtle">
                <div>
                  <h3 className="font-heading font-bold text-lg text-text-primary">
                    {pref.category}
                  </h3>
                  <p className="text-xs text-text-muted tabular-nums">
                    {pref.ordersContainingCategory > 0
                      ? `In ${Math.round(pref.orderFrequency * 100)}% of your past orders (${pref.ordersContainingCategory} order${pref.ordersContainingCategory > 1 ? 's' : ''})`
                      : 'Based on your selected aisle preferences'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectCategory(pref.category);
                    onNavigate('catalogue');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-fresh-green hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  View aisle
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {items.map((rec) => (
                  <ProductCard
                    key={rec.product.id}
                    product={rec.product}
                    onOpenProduct={onOpenProduct}
                    reason={rec.reason}
                    matchPercent={rec.matchPercent}
                    explanationPayload={rec.explanationPayload}
                    showReason
                    source="ai-pick"
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 5. Buy Again (Easy Restock for Regular Essentials) */}
      {buyAgainSuggestions.length > 0 && (
        <section className="pt-10 border-t border-border-subtle space-y-5">
          <div>
            <h2 className="font-heading font-bold text-2xl text-text-primary flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-fresh-green" />
              Buy Again
            </h2>
            <p className="text-xs text-text-muted mt-1">
              Quick one-tap restocks based on your usual order cycle and pack sizes.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {buyAgainSuggestions.map((sugg) => (
              <div
                key={sugg.product.id}
                className="bg-white border border-border-subtle rounded-2xl p-4 flex flex-col justify-between gap-3.5"
              >
                <div className="flex items-start gap-3.5">
                  <button
                    type="button"
                    onClick={() => onOpenProduct(sugg.product.id)}
                    className="w-16 h-16 rounded-xl overflow-hidden bg-bg-light border border-border-subtle shrink-0 cursor-pointer"
                  >
                    <ProductVisual product={sugg.product} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onOpenProduct(sugg.product.id)}
                      className="font-heading font-bold text-sm text-text-primary hover:text-fresh-green text-left line-clamp-1 cursor-pointer"
                    >
                      {sugg.product.name}
                    </button>
                    <p className="text-xs text-text-muted tabular-nums mt-0.5">
                      {sugg.product.brand} · ₹{sugg.product.price} · Ordered {sugg.purchaseCount}×
                    </p>
                    <p className="text-xs text-fresh-green-dark mt-1 leading-snug">
                      {sugg.gentleMessage}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-border-subtle">
                  <span className="text-xs text-text-muted tabular-nums">
                    Usual qty: {sugg.typicalQuantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => addToCart(sugg.product.id, sugg.typicalQuantity, 'standard')}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-soft-mint hover:bg-fresh-green text-fresh-green hover:text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Reorder {sugg.typicalQuantity}×
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 6. Complete Your Basket */}
      {advancedBasketSuggestions.length > 0 && (
        <section className="pt-10 border-t border-border-subtle space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-heading font-bold text-2xl text-text-primary">
                Complete Your Basket
              </h2>
              <p className="text-xs text-text-muted mt-1">
                Helpful pairings, better-value swaps, and restock ideas for what is in your cart
                right now.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('cart')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-fresh-green hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Cart
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {advancedBasketSuggestions.slice(0, 6).map((item) => (
              <div
                key={`${item.suggestionType}_${item.product.id}`}
                className="bg-white border border-border-subtle rounded-2xl p-4 flex flex-col justify-between gap-3.5"
              >
                <div className="flex items-start gap-3.5">
                  <button
                    type="button"
                    onClick={() => onOpenProduct(item.product.id)}
                    className="w-16 h-16 rounded-xl overflow-hidden bg-bg-light border border-border-subtle shrink-0 cursor-pointer"
                  >
                    <ProductVisual product={item.product} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold capitalize text-fresh-green">
                      {item.suggestionType.replace('_', ' ')}
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenProduct(item.product.id)}
                      className="font-heading font-bold text-sm text-text-primary hover:text-fresh-green text-left line-clamp-1 cursor-pointer"
                    >
                      {item.product.shortName}
                    </button>
                    <p className="text-xs font-bold text-text-primary tabular-nums mt-0.5">
                      ₹{item.product.price}{' '}
                      <span className="font-normal text-text-muted">· {item.product.weight}</span>
                    </p>
                    <p className="text-xs text-text-muted mt-1 leading-snug line-clamp-2">
                      {item.reason}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-border-subtle">
                  <button
                    type="button"
                    onClick={() => openExplanationModal(item.product, item.explanationPayload)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-fresh-green hover:underline cursor-pointer"
                  >
                    <Info className="w-3.5 h-3.5" />
                    Why recommended?
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      addToCart(item.product.id, item.suggestedQuantity || 1, 'basket-completion')
                    }
                    className="px-3.5 py-1.5 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    + Add{item.suggestedQuantity ? ` (${item.suggestedQuantity}×)` : ''}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 7. Frequently Bought Together Bundle */}
      <section className="bg-soft-mint/60 border border-fresh-green/20 rounded-3xl p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-md space-y-1.5">
            <p className="text-xs font-semibold text-fresh-green">Popular Pairing · Save 8%</p>
            <h2 className="font-heading font-bold text-2xl text-text-primary">
              Frequently Bought Together
            </h2>
            <p className="text-sm text-text-muted leading-relaxed">
              Shoppers often combine Artisan Sourdough, Cultured Butter, and Wild Strawberry Jam in
              one quick breakfast bundle.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {bundleProducts.map((prod, idx) => (
              <React.Fragment key={prod.id}>
                <button
                  type="button"
                  onClick={() => onOpenProduct(prod.id)}
                  className="bg-white border border-border-subtle rounded-2xl p-2.5 w-32 sm:w-36 text-left hover:border-fresh-green transition-colors cursor-pointer"
                >
                  <div className="aspect-square rounded-xl overflow-hidden bg-bg-light mb-2">
                    <ProductVisual product={prod} />
                  </div>
                  <p className="font-heading font-bold text-xs text-text-primary truncate">
                    {prod.shortName}
                  </p>
                  <p className="text-xs font-bold text-fresh-green tabular-nums mt-0.5">
                    ₹{prod.price}
                  </p>
                </button>
                {idx < bundleProducts.length - 1 && (
                  <Plus className="w-4 h-4 text-fresh-green shrink-0" />
                )}
              </React.Fragment>
            ))}

            <div className="bg-white border border-border-subtle rounded-2xl p-4 min-w-[180px] flex flex-col justify-between">
              <div>
                <p className="text-xs text-text-muted font-medium">Bundle Total</p>
                <div className="flex items-baseline gap-2 mt-0.5 tabular-nums">
                  <span className="font-heading font-bold text-2xl text-text-primary">
                    ₹{bundleDiscounted}
                  </span>
                  <span className="text-xs text-text-muted line-through">₹{bundlePrice}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => addMultipleToCart(BUNDLE_PRODUCT_IDS, 'bundle')}
                className="mt-3 w-full py-2.5 px-4 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Add All 3 to Cart
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 8. Popular With Your Friends */}
      {activeGroup && activeGroupRecs && activeGroupRecs.recommendations.length > 0 && (
        <section className="pt-10 border-t border-border-subtle space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-fresh-green flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                {activeGroup.name} · {activeGroupRecs.includedMemberCount} consenting member(s)
              </p>
              <h2 className="font-heading font-bold text-2xl text-text-primary mt-0.5">
                Popular With Your Friends
              </h2>
              <p className="text-xs text-text-muted mt-1 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-fresh-green shrink-0" />
                Only high-level category preferences from consenting friends are combined.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShoppingMode('friends');
                onNavigate('friends');
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-fresh-green hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Friends &amp; Shared Cart
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {activeGroupRecs.recommendations.slice(0, 4).map((rec) => (
              <ProductCard
                key={rec.product.id}
                product={rec.product}
                onOpenProduct={onOpenProduct}
                reason={rec.reason}
                matchPercent={rec.matchPercent}
                explanationPayload={rec.explanationPayload}
                showReason
                source="ai-pick"
              />
            ))}
          </div>
        </section>
      )}

      {/* 9. New & Trending Arrivals */}
      {newProductDiscovery.length > 0 && (
        <section className="pt-10 border-t border-border-subtle space-y-5">
          <div>
            <h2 className="font-heading font-bold text-2xl text-text-primary">
              New &amp; Trending Arrivals
            </h2>
            <p className="text-xs text-text-muted mt-1">
              Freshly added products matched to the aisles and tastes you already enjoy.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {newProductDiscovery.map((item) => (
              <ProductCard
                key={item.product.id}
                product={item.product}
                onOpenProduct={onOpenProduct}
                reason={item.matchReason}
                explanationPayload={item.explanationPayload}
                showReason
                source="ai-pick"
              />
            ))}
          </div>
        </section>
      )}

      {/* 10. Recently Viewed */}
      {recentlyViewedProducts.length > 0 && (
        <section className="pt-10 border-t border-border-subtle space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-heading font-bold text-xl text-text-primary flex items-center gap-2">
              <Clock className="w-4.5 h-4.5 text-fresh-green" />
              Recently Viewed
            </h2>
            <span className="text-xs text-text-muted">Pick up where you left off</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {recentlyViewedProducts.map((prod) => (
              <ProductCard key={prod.id} product={prod} onOpenProduct={onOpenProduct} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
