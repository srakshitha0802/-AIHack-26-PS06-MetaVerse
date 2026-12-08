import React, { useState } from 'react';
import {
  BarChart3,
  Check,
  Heart,
  LogIn,
  LogOut,
  MapPin,
  Package,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { AppRoute, GroceryCategory, VoiceLanguage } from '../types';
import { ALL_CATEGORIES, PRODUCTS } from '../data/products';
import { useStore } from '../context/StoreContext';
import { ProductCard } from '../components/ProductCard';

interface ProfilePageProps {
  onOpenProduct: (productId: string) => void;
  onNavigate: (route: AppRoute) => void;
  onOpenAuth?: () => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  onOpenProduct,
  onNavigate,
  onOpenAuth,
}) => {
  const {
    personas,
    activePersonaId,
    switchPersona,
    customerName,
    customerEmail,
    customerBadge,
    customerLocation,
    setCustomerLocation,
    firebaseUser,
    handleGoogleSignIn,
    handleSignOut,
    orders,
    reorder,
    wishlist,
    prefs,
    updatePrefs,
    toggleFavouriteCategory,
    resetHiddenProducts,
    privacyConsent,
    updatePrivacyConsent,
    clearPersonalActivityData,
    voiceLanguage,
    setVoiceLanguage,
    behaviourProfile,
    feedbackRecords,
    reverseFeedbackExclusion,
  } = useStore();

  const [activeTab, setActiveTab] = useState<'behaviour' | 'orders' | 'wishlist' | 'ai'>('behaviour');

  const wishlistProducts = PRODUCTS.filter((p) => wishlist.includes(p.id));

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Customer Profile Banner */}
      <section className="bg-white border border-border-subtle rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-xs">
        <div className="flex items-center gap-4">
          {firebaseUser?.photoURL ? (
            <img
              src={firebaseUser.photoURL}
              alt={customerName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-2xl object-cover border border-border-subtle shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-soft-mint text-fresh-green flex items-center justify-center shrink-0">
              <UserIcon className="w-8 h-8" />
            </div>
          )}
          <div>
            <p className="text-xs font-semibold text-fresh-green">{customerBadge}</p>
            <h1 className="font-heading font-bold text-2xl text-text-primary mt-0.5">
              {customerName}
            </h1>
            <p className="text-xs text-text-muted mt-0.5">{customerEmail}</p>
            <div className="mt-2.5 flex items-center gap-2">
              <MapPin className="w-3.5 h-3.5 text-fresh-green shrink-0" />
              <input
                type="text"
                value={customerLocation}
                onChange={(e) => setCustomerLocation(e.target.value)}
                aria-label="Delivery location"
                className="text-xs font-semibold text-text-primary bg-bg-light border border-border-subtle rounded-lg px-2.5 py-1 focus:outline-none focus:border-fresh-green"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {firebaseUser ? (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-50 text-red-700 hover:bg-red-100 text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => (onOpenAuth ? onOpenAuth() : void handleGoogleSignIn())}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white text-xs font-bold shadow-xs cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-4 h-4" />
              Sign In with Google
            </button>
          )}
        </div>
      </section>

      {/* Switch Demo Personas to Test Different Personalised Recommendations */}
      <section className="bg-soft-mint/60 border border-fresh-green/20 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold text-fresh-green flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            Compare Multi-Customer Personalisation
          </p>
          <p className="text-xs text-text-muted mt-0.5">
            Switch shopper profiles to see how FreshCart AI adapts recommendations, baskets, and
            cold-start discovery.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {personas.map((p) => (
            <button
              key={p.id}
              onClick={() => switchPersona(p.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                activePersonaId === p.id && !firebaseUser
                  ? 'bg-fresh-green text-white border-fresh-green'
                  : 'bg-white text-text-primary border-border-subtle hover:border-fresh-green'
              }`}
            >
              {p.name}
            </button>
          ))}
        </div>
      </section>

      {/* Tabs */}
      <div className="inline-flex flex-wrap bg-white border border-border-subtle rounded-xl p-1 gap-1">
        {[
          { id: 'behaviour' as const, label: 'Behaviour Profile', icon: BarChart3 },
          { id: 'orders' as const, label: `Purchase History (${orders.length})`, icon: Package },
          { id: 'wishlist' as const, label: `Saved Wishlist (${wishlist.length})`, icon: Heart },
          { id: 'ai' as const, label: 'AI & Privacy', icon: Sliders },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === t.id
                  ? 'bg-fresh-green text-white'
                  : 'text-text-muted hover:text-text-primary'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === 'behaviour' && (
        <div className="space-y-6">
          {/* Behaviour KPIs */}
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
            {[
              { label: 'Completed Orders', value: String(behaviourProfile.totalOrders) },
              { label: 'Total Items Bought', value: String(behaviourProfile.totalProductsPurchased) },
              { label: 'Avg Order Value', value: `₹${Math.round(behaviourProfile.avgOrderValue)}` },
              {
                label: 'Avg Reorder Cycle',
                value:
                  behaviourProfile.avgDaysBetweenPurchases > 0
                    ? `${behaviourProfile.avgDaysBetweenPurchases}d`
                    : '—',
              },
              {
                label: 'Price Range',
                value:
                  behaviourProfile.priceStats.max > 0
                    ? `₹${Math.round(behaviourProfile.priceStats.min)}–₹${Math.round(behaviourProfile.priceStats.max)}`
                    : '—',
              },
              {
                label: 'Profile Confidence',
                value: `${Math.round(behaviourProfile.personalizationConfidence * 100)}%`,
              },
            ].map((stat) => (
              <div
                key={stat.label}
                className="bg-white border border-border-subtle rounded-2xl p-4 space-y-1"
              >
                <p className="text-[11px] text-text-muted font-medium">{stat.label}</p>
                <p className="font-heading font-bold text-lg text-text-primary tabular-nums">
                  {stat.value}
                </p>
              </div>
            ))}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Dynamic Category Preferences Table */}
            <section className="lg:col-span-8 bg-white border border-border-subtle rounded-2xl p-5 space-y-3">
              <div>
                <h2 className="font-heading font-bold text-base text-text-primary">
                  Dynamic Category Preference Scores
                </h2>
                <p className="text-xs text-text-muted mt-0.5">
                  Formula: 0.45 × Order Frequency (non-exclusive) + 0.25 × Quantity Share + 0.30 × Recency
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border-subtle text-text-muted uppercase text-[10px]">
                      <th className="py-2 pr-3">Category</th>
                      <th className="py-2 px-2">Score</th>
                      <th className="py-2 px-2">Order Freq.</th>
                      <th className="py-2 px-2">Qty Share</th>
                      <th className="py-2 px-2">Recency</th>
                      <th className="py-2 pl-2 text-right">Orders</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle tabular-nums">
                    {behaviourProfile.categoryPreferences.slice(0, 8).map((c) => (
                      <tr key={c.category}>
                        <td className="py-2.5 pr-3 font-semibold text-text-primary">
                          {c.category}
                        </td>
                        <td className="py-2.5 px-2 font-bold text-fresh-green">
                          {Math.round(c.score * 100)}%
                        </td>
                        <td className="py-2.5 px-2 text-text-muted">
                          {Math.round(c.orderFrequency * 100)}%
                        </td>
                        <td className="py-2.5 px-2 text-text-muted">
                          {Math.round(c.quantityShare * 100)}%
                        </td>
                        <td className="py-2.5 px-2 text-text-muted">
                          {Math.round(c.recencyScore * 100)}%
                        </td>
                        <td className="py-2.5 pl-2 text-right font-semibold">
                          {c.ordersContainingCategory}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Preferred Brands & Pack Sizes */}
            <section className="lg:col-span-4 bg-white border border-border-subtle rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="font-heading font-bold text-base text-text-primary">
                  Cold-Start Stage &amp; Taste Signals
                </h2>
                <p className="text-xs text-fresh-green font-semibold mt-1">
                  {behaviourProfile.coldStartStageLabel}
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                  Preferred Brands
                </p>
                {behaviourProfile.preferredBrands.length === 0 ? (
                  <p className="text-xs text-text-muted">Place orders to build brand affinities.</p>
                ) : (
                  <div className="space-y-1.5 text-xs">
                    {behaviourProfile.preferredBrands.map((b) => (
                      <div key={b.brand} className="flex justify-between">
                        <span className="font-medium text-text-primary">{b.brand}</span>
                        <span className="text-text-muted tabular-nums">{b.count} units</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-border-subtle space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                  Typical Pack Sizes
                </p>
                {behaviourProfile.typicalPackSizes.length === 0 ? (
                  <p className="text-xs text-text-muted">No pack size history yet.</p>
                ) : (
                  <div className="space-y-1.5 text-xs">
                    {behaviourProfile.typicalPackSizes.map((ps) => (
                      <div key={ps.packSize} className="flex justify-between">
                        <span className="font-medium text-text-primary">{ps.packSize}</span>
                        <span className="text-text-muted tabular-nums">{ps.count}×</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* 7-Type Feedback & Reversible Exclusions */}
          <section className="bg-white border border-border-subtle rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-heading font-bold text-base text-text-primary">
                  Recommendation Feedback &amp; Exclusions ({feedbackRecords.length})
                </h2>
                <p className="text-xs text-text-muted">
                  Exclusions from &ldquo;Don&apos;t recommend again&rdquo; or &ldquo;Not interested&rdquo; are always reversible.
                </p>
              </div>
            </div>

            {feedbackRecords.length === 0 ? (
              <p className="text-xs text-text-muted py-3">
                No recommendation feedback submitted yet. Use the &bull;&bull;&bull; menu on any
                product card to fine-tune your shelves.
              </p>
            ) : (
              <div className="divide-y divide-border-subtle">
                {feedbackRecords.map((fb) => (
                  <div
                    key={fb.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-bold text-text-primary">{fb.productName}</span>
                      <span className="text-text-muted">
                        {' '}
                        · {fb.category} · {fb.feedbackType.replace(/_/g, ' ')}
                        {fb.reversed ? ' (Restored)' : ''}
                      </span>
                    </div>
                    {!fb.reversed && fb.feedbackType !== 'like' && (
                      <button
                        type="button"
                        onClick={() => reverseFeedbackExclusion(fb.productId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-soft-mint text-fresh-green hover:bg-fresh-green hover:text-white font-bold transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Undo Exclusion
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'orders' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="bg-white border border-border-subtle rounded-3xl p-8 text-center">
              <p className="font-heading font-bold text-base text-text-primary">
                No past orders yet (Cold-Start Profile)
              </p>
              <p className="text-xs text-text-muted mt-1">
                Place your first grocery order to build collaborative filtering preferences.
              </p>
              <button
                onClick={() => onNavigate('catalogue')}
                className="mt-4 px-4 py-2 rounded-xl bg-fresh-green text-white text-xs font-bold cursor-pointer"
              >
                Start Shopping
              </button>
            </div>
          ) : (
            orders.map((order) => (
              <div
                key={order.id}
                className="bg-white border border-border-subtle rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-heading font-bold text-base text-text-primary">
                      {order.id}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-soft-mint text-fresh-green text-[11px] font-bold">
                      {order.status}
                    </span>
                    <span className="text-xs text-text-muted">{order.date}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {order.items.map((item) => (
                      <button
                        key={item.productId}
                        onClick={() => onOpenProduct(item.productId)}
                        className="px-2.5 py-1 rounded-lg bg-bg-light border border-border-subtle text-xs text-text-primary hover:border-fresh-green cursor-pointer"
                      >
                        {item.quantity}× {item.name} (₹{item.price})
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right">
                    <p className="text-[11px] text-text-muted">Order Total</p>
                    <p className="font-heading font-bold text-lg text-text-primary">
                      ₹{order.total}
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      reorder(order.id);
                      onNavigate('cart');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-soft-mint hover:bg-fresh-green text-fresh-green hover:text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Reorder
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'wishlist' && (
        <div>
          {wishlistProducts.length === 0 ? (
            <div className="bg-white border border-border-subtle rounded-3xl p-8 text-center">
              <p className="font-heading font-bold text-base text-text-primary">
                Your wishlist is empty
              </p>
              <p className="text-xs text-text-muted mt-1">
                Tap the heart icon on any product card to save staples for quick restocking.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {wishlistProducts.map((p) => (
                <ProductCard key={p.id} product={p} onOpenProduct={onOpenProduct} />
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'ai' && (
        <div className="bg-white border border-border-subtle rounded-3xl p-6 sm:p-7 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <h2 className="font-heading font-bold text-base text-text-primary">
                Hybrid Engine Controls
              </h2>

              <label className="flex items-center justify-between p-3.5 rounded-2xl bg-bg-light border border-border-subtle cursor-pointer">
                <div>
                  <p className="text-xs font-bold text-text-primary">Enable AI Personalisation</p>
                  <p className="text-[11px] text-text-muted">
                    Turn off to browse neutral popularity-based recommendations
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.personalizationEnabled !== false}
                  onChange={(e) => {
                    updatePrefs({ personalizationEnabled: e.target.checked });
                    updatePrivacyConsent({ personalizationConsent: e.target.checked });
                  }}
                  className="w-4 h-4 accent-fresh-green"
                />
              </label>

              <label className="flex items-center justify-between p-3.5 rounded-2xl bg-bg-light border border-border-subtle cursor-pointer">
                <div>
                  <p className="text-xs font-bold text-text-primary">Collaborative Filtering</p>
                  <p className="text-[11px] text-text-muted">
                    Use similar shoppers’ purchase patterns in recommendations
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.collaborativeFiltering}
                  onChange={(e) => updatePrefs({ collaborativeFiltering: e.target.checked })}
                  className="w-4 h-4 accent-fresh-green"
                />
              </label>

              <label className="flex items-center justify-between p-3.5 rounded-2xl bg-bg-light border border-border-subtle cursor-pointer">
                <div>
                  <p className="text-xs font-bold text-text-primary">Prioritise Organic Produce</p>
                  <p className="text-[11px] text-text-muted">
                    Boost certified organic products in your top picks
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.prioritiseOrganic}
                  onChange={(e) => updatePrefs({ prioritiseOrganic: e.target.checked })}
                  className="w-4 h-4 accent-fresh-green"
                />
              </label>

              <label className="flex items-center justify-between p-3.5 rounded-2xl bg-bg-light border border-border-subtle cursor-pointer">
                <div>
                  <p className="text-xs font-bold text-text-primary">Explainable AI Reasons</p>
                  <p className="text-[11px] text-text-muted">
                    Show transparent match explanations on product cards
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.showAiExplanations}
                  onChange={(e) => updatePrefs({ showAiExplanations: e.target.checked })}
                  className="w-4 h-4 accent-fresh-green"
                />
              </label>

              {/* Budget-Aware Recommendation Cap */}
              <div className="p-3.5 rounded-2xl bg-bg-light border border-border-subtle space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-text-primary">
                      Per-Item Budget Preference
                    </p>
                    <p className="text-[11px] text-text-muted">
                      Prioritise recommendations within your budget cap
                    </p>
                  </div>
                  <span className="text-xs font-bold text-fresh-green">
                    {prefs.maxBudget ? `Up to ₹${prefs.maxBudget}` : 'No Cap'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[null, 100, 150, 250, 500].map((cap) => (
                    <button
                      key={cap === null ? 'none' : cap}
                      type="button"
                      onClick={() => updatePrefs({ maxBudget: cap })}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                        (prefs.maxBudget ?? null) === cap
                          ? 'bg-fresh-green text-white border-fresh-green'
                          : 'bg-white text-text-primary border-border-subtle hover:border-fresh-green'
                      }`}
                    >
                      {cap === null ? 'No Limit' : `≤ ₹${cap}`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Hidden / Dismissed Recommendations Reset */}
              {((prefs.dismissedProductIds?.length || 0) + (prefs.hiddenProductIds?.length || 0)) >
                0 && (
                <div className="p-3.5 rounded-2xl bg-soft-mint/60 border border-fresh-green/20 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-text-primary">
                      {(prefs.dismissedProductIds?.length || 0) +
                        (prefs.hiddenProductIds?.length || 0)}{' '}
                      dismissed / hidden item(s)
                    </p>
                    <p className="text-[11px] text-text-muted">
                      Excluded from your personalised recommendation shelves
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={resetHiddenProducts}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-fresh-green/30 text-fresh-green text-xs font-bold hover:bg-fresh-green hover:text-white transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restore
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-5">
              <div>
                <div className="flex justify-between text-xs font-bold text-text-primary mb-2">
                  <span>Hybrid Blend (CF vs Content TF-IDF)</span>
                  <span className="text-fresh-green">
                    {prefs.hybridCfWeight}% CF / {100 - prefs.hybridCfWeight}% CB
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={prefs.hybridCfWeight}
                  onChange={(e) => updatePrefs({ hybridCfWeight: Number(e.target.value) })}
                  className="w-full accent-fresh-green cursor-pointer"
                />
              </div>

              <div>
                <p className="text-xs font-bold text-text-primary mb-2">
                  Preferred Voice Assistant Language
                </p>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { code: 'en-IN', label: 'English (IN)' },
                      { code: 'hi-IN', label: 'हिन्दी (Hindi)' },
                      { code: 'te-IN', label: 'తెలుగు (Telugu)' },
                      { code: 'ta-IN', label: 'தமிழ் (Tamil)' },
                      { code: 'kn-IN', label: 'ಕನ್ನಡ (Kannada)' },
                    ] as Array<{ code: VoiceLanguage; label: string }>
                  ).map((lang) => (
                    <button
                      key={lang.code}
                      onClick={() => setVoiceLanguage(lang.code)}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        voiceLanguage === lang.code
                          ? 'bg-fresh-green text-white border-fresh-green'
                          : 'bg-bg-light text-text-primary border-border-subtle hover:border-fresh-green'
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-bold text-text-primary mb-2">Favourite Aisles</p>
                <div className="flex flex-wrap gap-2">
                  {ALL_CATEGORIES.map((cat: GroceryCategory) => {
                    const active = prefs.favouriteCategories.includes(cat);
                    return (
                      <button
                        key={cat}
                        onClick={() => toggleFavouriteCategory(cat)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                          active
                            ? 'bg-soft-mint text-fresh-green border-fresh-green/30'
                            : 'bg-bg-light text-text-muted border-border-subtle'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* DPDP Privacy, Consent & Data Controls */}
          <div className="pt-6 border-t border-border-subtle space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4.5 h-4.5 text-fresh-green" />
                <div>
                  <h2 className="font-heading font-bold text-base text-text-primary">
                    Privacy &amp; Data Controls (DPDP Ready)
                  </h2>
                  <p className="text-[11px] text-text-muted">
                    Manage consent for voice history, personalisation, and activity deletion.
                  </p>
                </div>
              </div>
              <span className="text-[10px] text-text-muted">
                Consent updated {new Date(privacyConsent.updatedAt).toLocaleDateString('en-IN')}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="flex items-center justify-between p-3.5 rounded-2xl bg-bg-light border border-border-subtle cursor-pointer">
                <div>
                  <p className="text-xs font-bold text-text-primary">Voice History Retention</p>
                  <p className="text-[11px] text-text-muted">Keep voice chat context for session</p>
                </div>
                <input
                  type="checkbox"
                  checked={privacyConsent.voiceHistoryRetention}
                  onChange={(e) =>
                    updatePrivacyConsent({ voiceHistoryRetention: e.target.checked })
                  }
                  className="w-4 h-4 accent-fresh-green"
                />
              </label>

              <label className="flex items-center justify-between p-3.5 rounded-2xl bg-bg-light border border-border-subtle cursor-pointer">
                <div>
                  <p className="text-xs font-bold text-text-primary">Analytics Participation</p>
                  <p className="text-[11px] text-text-muted">Help improve aisle rankings</p>
                </div>
                <input
                  type="checkbox"
                  checked={privacyConsent.analyticsConsent}
                  onChange={(e) => updatePrivacyConsent({ analyticsConsent: e.target.checked })}
                  className="w-4 h-4 accent-fresh-green"
                />
              </label>

              <div className="p-3.5 rounded-2xl bg-red-50/70 border border-red-200 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-red-800">Delete Activity Data</p>
                  <p className="text-[11px] text-red-700/80">Erase voice &amp; view logs</p>
                </div>
                <button
                  type="button"
                  onClick={() => void clearPersonalActivityData()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
