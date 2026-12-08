import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Info,
  Minus,
  Plus,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Trash2,
  Truck,
  Users,
} from 'lucide-react';
import { AppRoute, Order } from '../types';
import { PRODUCTS } from '../data/products';
import { useStore } from '../context/StoreContext';
import { ProductVisual } from '../components/ProductVisual';

interface CartPageProps {
  onNavigate: (route: AppRoute) => void;
  onOpenProduct: (productId: string) => void;
}

export const CartPage: React.FC<CartPageProps> = ({ onNavigate, onOpenProduct }) => {
  const {
    cartSummary,
    updateQuantity,
    removeFromCart,
    clearCart,
    addToCart,
    addMultipleToCart,
    basketSuggestions,
    advancedBasketSuggestions,
    placeOrder,
    customerLocation,
    lastCartUndo,
    undoLastCartAction,
    saveForLater,
    saveItemForLater,
    moveSavedToCart,
    removeSavedForLater,
    activeGroup,
    sharedCartSummary,
    mutateSharedCart,
    openExplanationModal,
  } = useStore();

  const [cartView, setCartView] = useState<'personal' | 'shared'>('personal');
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmCheckout, setConfirmCheckout] = useState(false);
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);

  const amountToFreeDelivery = Math.max(
    0,
    cartSummary.freeDeliveryThreshold - cartSummary.subtotal
  );
  const freeDeliveryProgress = Math.min(
    100,
    Math.round((cartSummary.subtotal / cartSummary.freeDeliveryThreshold) * 100)
  );

  const handleConfirmOrder = () => {
    const order = placeOrder();
    setConfirmCheckout(false);
    if (order) {
      setPlacedOrder(order);
    }
  };

  if (placedOrder) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-border-subtle rounded-3xl p-8 text-center shadow-sm space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-soft-mint text-fresh-green mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-fresh-green">
              Order Confirmed
            </p>
            <h1 className="font-heading font-bold text-2xl sm:text-3xl text-text-primary mt-1">
              Thank you! Order {placedOrder.id}
            </h1>
            <p className="text-sm text-text-muted mt-1">
              Delivering to {placedOrder.deliveryLocation} · Paid ₹{placedOrder.total}
            </p>
          </div>

          <div className="bg-bg-light border border-border-subtle rounded-2xl p-4 text-left space-y-2">
            {placedOrder.items.map((item) => (
              <div key={item.productId} className="flex justify-between text-xs text-text-primary">
                <span>
                  {item.quantity}× {item.name}
                </span>
                <span className="font-bold">₹{item.price * item.quantity}</span>
              </div>
            ))}
            <div className="pt-2 border-t border-border-subtle flex justify-between text-sm font-bold text-text-primary">
              <span>Final Total</span>
              <span className="text-fresh-green tabular-nums">₹{placedOrder.total}</span>
            </div>
          </div>

          <p className="text-xs text-fresh-green font-medium">
            Your purchased items have been added to your Frequently Bought Together pairings and neural taste profile.
          </p>

          <div className="flex flex-wrap justify-center gap-3">
            <button
              onClick={() => {
                setPlacedOrder(null);
                onNavigate('profile');
              }}
              className="px-5 py-2.5 rounded-xl bg-fresh-green text-white text-xs font-bold cursor-pointer"
            >
              View Order History
            </button>
            <button
              onClick={() => {
                setPlacedOrder(null);
                onNavigate('home');
              }}
              className="px-5 py-2.5 rounded-xl bg-soft-mint text-fresh-green text-xs font-bold cursor-pointer"
            >
              Continue Shopping
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-fresh-green">
            Smart Basket Intelligence
          </p>
          <h1 className="font-heading font-bold text-2xl sm:text-3xl text-text-primary mt-0.5">
            Your Shopping Cart ({cartSummary.itemCount})
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeGroup && (
            <div className="inline-flex bg-white border border-border-subtle rounded-xl p-1 gap-1">
              <button
                type="button"
                onClick={() => setCartView('personal')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  cartView === 'personal'
                    ? 'bg-fresh-green text-white'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                Personal ({cartSummary.itemCount})
              </button>
              <button
                type="button"
                onClick={() => setCartView('shared')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  cartView === 'shared'
                    ? 'bg-fresh-green text-white'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                {activeGroup.name} ({sharedCartSummary.itemCount})
              </button>
            </div>
          )}

          {cartView === 'personal' && cartSummary.items.length > 0 && !confirmClear && (
            <button
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Cart
            </button>
          )}
        </div>
      </div>

      {/* Isolated Shared Group Cart View */}
      {cartView === 'shared' && activeGroup && (
        <section className="bg-white border border-border-subtle rounded-3xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading font-bold text-lg text-text-primary">
                {activeGroup.name} — Shared Cart
              </h2>
              <p className="text-xs text-text-muted">
                Strictly isolated from your personal cart. Subtotal: ₹{sharedCartSummary.subtotal} ·
                Split across {activeGroup.members.length} member(s): ₹
                {Math.round(sharedCartSummary.total / Math.max(1, activeGroup.members.length))} each
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('friends')}
                className="px-3.5 py-2 rounded-xl bg-soft-mint text-fresh-green text-xs font-bold cursor-pointer"
              >
                Manage Group &amp; Consent
              </button>
              {sharedCartSummary.items.length > 0 && (
                <button
                  type="button"
                  onClick={() => mutateSharedCart(activeGroup.id, 'clear')}
                  className="px-3.5 py-2 rounded-xl border border-red-200 text-red-600 text-xs font-bold cursor-pointer"
                >
                  Clear Shared Cart
                </button>
              )}
            </div>
          </div>

          {sharedCartSummary.items.length === 0 ? (
            <p className="text-xs text-text-muted py-6 text-center">
              Your shared cart is empty. Visit the Friends page to add shared group picks.
            </p>
          ) : (
            <div className="divide-y divide-border-subtle">
              {sharedCartSummary.items.map(({ product, quantity, lineTotal }) => (
                <div key={product.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-14 h-14 rounded-xl overflow-hidden bg-bg-light border border-border-subtle shrink-0">
                      <ProductVisual product={product} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-heading font-bold text-xs text-text-primary truncate">
                        {product.name}
                      </p>
                      <p className="text-[11px] text-text-muted tabular-nums">
                        {product.brand} · ₹{product.price} × {quantity} = ₹{lineTotal}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        mutateSharedCart(activeGroup.id, 'update', product.id, quantity - 1)
                      }
                      className="p-1.5 rounded-lg border border-border-subtle cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center text-xs font-bold tabular-nums">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        mutateSharedCart(activeGroup.id, 'update', product.id, quantity + 1)
                      }
                      className="p-1.5 rounded-lg border border-border-subtle cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Reversible Cart Action Undo Banner */}
      {lastCartUndo && (
        <div className="bg-soft-mint border border-fresh-green/25 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-medium text-fresh-green-dark">
            Last cart change: <strong>{lastCartUndo.label}</strong>
          </p>
          <button
            type="button"
            onClick={undoLastCartAction}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-fresh-green/30 text-fresh-green hover:bg-fresh-green hover:text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Undo
          </button>
        </div>
      )}

      {/* Explicit Clear Cart Confirmation Guard */}
      {confirmClear && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-red-800 text-xs font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Are you sure you want to remove all {cartSummary.itemCount} item(s) from your cart?
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setConfirmClear(false)}
              className="px-3.5 py-1.5 rounded-lg bg-white border border-border-subtle text-xs font-semibold text-text-primary cursor-pointer"
            >
              Keep Items
            </button>
            <button
              onClick={() => {
                clearCart();
                setConfirmClear(false);
              }}
              className="px-3.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
            >
              Confirm Clear Cart
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Cart Items + FP-Growth Basket Completion */}
        <div className="lg:col-span-8 space-y-6">
          {cartSummary.items.length === 0 ? (
            <div className="bg-white border border-border-subtle rounded-3xl p-10 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-soft-mint text-fresh-green mx-auto flex items-center justify-center">
                <ShoppingBag className="w-7 h-7" />
              </div>
              <div>
                <h2 className="font-heading font-bold text-xl text-text-primary">
                  Your FreshCart basket is empty
                </h2>
                <p className="text-xs text-text-muted mt-1">
                  Add organic groceries from our aisles or try our AI Voice Agent.
                </p>
              </div>
              <button
                onClick={() => onNavigate('catalogue')}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-fresh-green text-white text-xs font-bold cursor-pointer"
              >
                Browse Grocery Aisles
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="bg-white border border-border-subtle rounded-3xl divide-y divide-border-subtle overflow-hidden">
              {cartSummary.items.map(({ product, quantity, lineTotal, source }) => (
                <div
                  key={product.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4"
                >
                  <button
                    onClick={() => onOpenProduct(product.id)}
                    className="w-20 h-20 rounded-2xl overflow-hidden bg-bg-light shrink-0 border border-border-subtle cursor-pointer"
                  >
                    <ProductVisual product={product} />
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => onOpenProduct(product.id)}
                        className="font-heading font-bold text-sm text-text-primary hover:text-fresh-green text-left cursor-pointer"
                      >
                        {product.name}
                      </button>
                      {source !== 'standard' && (
                        <span className="px-2 py-0.5 rounded-md bg-soft-mint text-fresh-green text-[10px] font-bold">
                          {source === 'voice-agent'
                            ? 'Voice Added'
                            : source === 'visual-search'
                            ? 'Visual Scan'
                            : source === 'basket-completion'
                            ? 'FP-Growth Pick'
                            : source === 'bundle'
                            ? 'Bundle'
                            : 'AI Pick'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-text-muted mt-0.5">
                      {product.brand} · {product.weight} · ₹{product.price} each
                    </p>
                    <p className="text-[11px] text-text-muted mt-0.5">
                      Stock available: {product.stock}
                    </p>
                  </div>

                  {/* Quantity Controls + Line Total */}
                  <div className="flex items-center justify-between sm:justify-end gap-4">
                    <div className="inline-flex items-center border border-border-subtle rounded-xl bg-bg-light">
                      <button
                        type="button"
                        onClick={() => updateQuantity(product.id, quantity - 1)}
                        aria-label="Decrease quantity"
                        className="p-2 text-text-primary hover:text-fresh-green cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={product.stock}
                        value={quantity}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          if (!Number.isNaN(val)) {
                            updateQuantity(product.id, Math.max(1, Math.min(product.stock, val)));
                          }
                        }}
                        aria-label={`Quantity for ${product.name}`}
                        className="w-10 text-center bg-transparent font-heading font-bold text-xs focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={quantity >= product.stock}
                        onClick={() => updateQuantity(product.id, quantity + 1)}
                        aria-label="Increase quantity"
                        className="p-2 text-text-primary hover:text-fresh-green disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <span className="font-heading font-bold text-sm text-text-primary w-16 text-right">
                      ₹{lineTotal}
                    </span>

                    <button
                      type="button"
                      onClick={() => saveItemForLater(product.id)}
                      title="Save for later"
                      aria-label={`Save ${product.name} for later`}
                      className="p-2 rounded-lg text-text-muted hover:text-fresh-green hover:bg-soft-mint transition-colors cursor-pointer"
                    >
                      <Bookmark className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => removeFromCart(product.id)}
                      aria-label={`Remove ${product.name}`}
                      className="p-2 rounded-lg text-text-muted hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Saved For Later Shelf */}
          {saveForLater.length > 0 && (
            <section className="bg-white border border-border-subtle rounded-3xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-heading font-bold text-base text-text-primary flex items-center gap-2">
                  <Bookmark className="w-4 h-4 text-fresh-green" />
                  Saved for Later ({saveForLater.length})
                </h2>
              </div>
              <div className="divide-y divide-border-subtle">
                {saveForLater.map((saved) => {
                  const prod = PRODUCTS.find((p) => p.id === saved.productId);
                  if (!prod) return null;
                  return (
                    <div
                      key={saved.productId}
                      className="py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-xl overflow-hidden bg-bg-light border border-border-subtle shrink-0">
                          <ProductVisual product={prod} />
                        </div>
                        <div className="min-w-0">
                          <p className="font-heading font-bold text-xs text-text-primary truncate">
                            {prod.name}
                          </p>
                          <p className="text-[11px] text-text-muted">
                            {prod.brand} · {prod.packSize} · ₹{prod.price}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => moveSavedToCart(saved.productId)}
                          className="px-3 py-1.5 rounded-xl bg-soft-mint hover:bg-fresh-green text-fresh-green hover:text-white text-xs font-bold transition-colors cursor-pointer"
                        >
                          Move to Cart
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSavedForLater(saved.productId)}
                          className="p-1.5 rounded-lg text-text-muted hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          aria-label={`Remove ${prod.name} from saved items`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Frequently Bought Together (Previous Orders + FP-Growth Association Rules) */}
          <section className="bg-soft-mint/65 border border-fresh-green/20 rounded-3xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-fresh-green">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {basketSuggestions.some((s) => s.fromPreviousOrder)
                      ? 'Previous Orders · FP-Growth Association Rules'
                      : 'FP-Growth Association Rules'}
                  </span>
                </div>
                <h2 className="font-heading font-bold text-lg text-text-primary mt-0.5">
                  Frequently Bought Together
                </h2>
                <p className="text-xs text-text-muted">
                  Learned automatically from your previous orders and basket co-occurrence rules
                  (excludes items already in cart).
                </p>
              </div>
              {basketSuggestions.length > 0 && (
                <button
                  onClick={() =>
                    addMultipleToCart(
                      basketSuggestions.map((s) => s.product.id),
                      'basket-completion'
                    )
                  }
                  className="shrink-0 px-4 py-2 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white text-xs font-bold cursor-pointer"
                >
                  Add All {basketSuggestions.length}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {basketSuggestions.map((sugg) => (
                <div
                  key={sugg.product.id}
                  className="bg-white border border-border-subtle rounded-2xl p-3.5 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    <button
                      onClick={() => onOpenProduct(sugg.product.id)}
                      className="w-16 h-16 rounded-xl overflow-hidden bg-bg-light shrink-0 cursor-pointer"
                    >
                      <ProductVisual product={sugg.product} />
                    </button>
                    <div className="min-w-0">
                      <button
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
                          ? `Order ${sugg.sourceOrderId} · Conf ${Math.round(sugg.confidence * 100)}%`
                          : `Conf ${Math.round(sugg.confidence * 100)}% · Lift ${sugg.lift.toFixed(1)}×`}
                      </p>
                    </div>
                  </div>
                  <p className="text-[11px] text-text-muted leading-snug">{sugg.reason}</p>
                  <button
                    onClick={() => addToCart(sugg.product.id, 1, 'basket-completion')}
                    className="w-full py-2 rounded-xl bg-soft-mint hover:bg-fresh-green text-fresh-green hover:text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    + Add to Basket
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Advanced Basket Intelligence (Substitutions, Replenishments & Quantity Hints) */}
          {advancedBasketSuggestions.some((s) => s.suggestionType !== 'complementary') && (
            <section className="bg-white border border-border-subtle rounded-3xl p-6 space-y-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-fresh-green">
                  Smart Substitutions · Replenishments · Quantity Hints
                </p>
                <h2 className="font-heading font-bold text-lg text-text-primary mt-0.5">
                  Smart Basket Optimisations
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {advancedBasketSuggestions
                  .filter((s) => s.suggestionType !== 'complementary')
                  .map((s) => (
                    <div
                      key={`${s.suggestionType}_${s.product.id}`}
                      className="p-4 rounded-2xl bg-bg-light border border-border-subtle flex flex-col justify-between gap-3"
                    >
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-fresh-green">
                          {s.suggestionType.replace('_', ' ')}
                        </span>
                        <p className="font-heading font-bold text-sm text-text-primary mt-0.5">
                          {s.product.name} · ₹{s.product.price}
                        </p>
                        <p className="text-xs text-text-muted mt-1">{s.reason}</p>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openExplanationModal(s.product, s.explanationPayload)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-fresh-green hover:underline cursor-pointer"
                        >
                          <Info className="w-3 h-3" />
                          Why recommended?
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            addToCart(s.product.id, s.suggestedQuantity || 1, 'basket-completion')
                          }
                          className="px-3 py-1.5 rounded-xl bg-fresh-green text-white text-xs font-bold cursor-pointer"
                        >
                          + Apply
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Order Summary */}
        <aside className="lg:col-span-4 bg-white border border-border-subtle rounded-3xl p-6 space-y-5 shadow-sm sticky top-28">
          <h2 className="font-heading font-bold text-lg text-text-primary">Order Summary</h2>

          {/* Free Delivery Progress */}
          <div className="p-3.5 rounded-2xl bg-bg-light border border-border-subtle space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-text-primary">
              <Truck className="w-4 h-4 text-fresh-green shrink-0" />
              {amountToFreeDelivery === 0 && cartSummary.subtotal > 0 ? (
                <span className="text-fresh-green">You unlocked FREE express delivery!</span>
              ) : (
                <span>
                  Add <strong>₹{amountToFreeDelivery}</strong> more for FREE delivery
                </span>
              )}
            </div>
            <div className="w-full h-2 rounded-full bg-border-subtle overflow-hidden">
              <div
                className="h-full bg-fresh-green rounded-full transition-all duration-300"
                style={{ width: `${freeDeliveryProgress}%` }}
              />
            </div>
          </div>

          {/* Deterministic Breakdown */}
          <div className="space-y-2.5 text-sm">
            <div className="flex justify-between text-text-muted">
              <span>Subtotal ({cartSummary.itemCount} items)</span>
              <span className="font-semibold text-text-primary">₹{cartSummary.subtotal}</span>
            </div>
            <div className="flex justify-between text-text-muted">
              <span>Smart Basket Discount</span>
              <span className="font-semibold text-fresh-green">−₹{cartSummary.discount}</span>
            </div>
            <div className="flex justify-between text-text-muted">
              <span>Express Delivery</span>
              <span className="font-semibold text-text-primary">
                {cartSummary.deliveryFee === 0 ? 'FREE' : `₹${cartSummary.deliveryFee}`}
              </span>
            </div>
            <div className="pt-3 border-t border-border-subtle flex justify-between items-baseline">
              <span className="font-heading font-bold text-base text-text-primary">Final Total</span>
              <span className="font-heading font-bold text-2xl text-fresh-green">
                ₹{cartSummary.total}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-text-muted">
            Delivering to <strong className="text-text-primary">{customerLocation}</strong>
          </p>

          {/* Explicit Confirmation Step Before Placing Order */}
          {!confirmCheckout ? (
            <button
              type="button"
              disabled={cartSummary.items.length === 0}
              onClick={() => setConfirmCheckout(true)}
              className="w-full py-3.5 rounded-xl bg-fresh-green hover:bg-fresh-green-dark disabled:bg-gray-200 disabled:text-gray-400 text-white font-heading font-bold text-sm transition-colors cursor-pointer"
            >
              Proceed to Place Order · ₹{cartSummary.total}
            </button>
          ) : (
            <div className="p-4 rounded-2xl bg-soft-mint border border-fresh-green/30 space-y-3">
              <p className="text-xs font-semibold text-text-primary">
                Confirm placing your order of {cartSummary.itemCount} item(s) totalling ₹
                {cartSummary.total}?
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => setConfirmCheckout(false)}
                  className="flex-1 py-2 rounded-xl bg-white border border-border-subtle text-xs font-semibold text-text-primary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmOrder}
                  className="flex-1 py-2 rounded-xl bg-fresh-green text-white text-xs font-bold cursor-pointer"
                >
                  Confirm Order
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
