import React, { useState } from 'react';
import {
  Check,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Sliders,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { AppRoute } from '../types';
import { CUSTOMER_PERSONAS } from '../data/products';
import { useStore } from '../context/StoreContext';
import { ProductCard } from '../components/ProductCard';
import { ProductVisual } from '../components/ProductVisual';

interface FriendsPageProps {
  onOpenProduct: (productId: string) => void;
  onNavigate: (route: AppRoute) => void;
}

export const FriendsPage: React.FC<FriendsPageProps> = ({ onOpenProduct, onNavigate }) => {
  const {
    shoppingMode,
    setShoppingMode,
    groups,
    activeGroupId,
    setActiveGroupId,
    activeGroup,
    activeGroupRecs,
    sharedCartSummary,
    cartCount,
    createGroup,
    updateGroupSettings,
    addGroupMember,
    toggleMemberConsent,
    updateMemberWeight,
    removeGroupMember,
    mutateSharedCart,
    addToCart,
    openExplanationModal,
  } = useStore();

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newBudget, setNewBudget] = useState<string>('1500');
  const [newWeightMode, setNewWeightMode] = useState<'equal' | 'custom'>('equal');

  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const parsedBudget = Number(newBudget);
    createGroup({
      name: newName,
      description: newDesc,
      budgetInr: Number.isFinite(parsedBudget) && parsedBudget > 0 ? parsedBudget : null,
      weightMode: newWeightMode,
    });
    setNewName('');
    setNewDesc('');
    setShowCreateForm(false);
  };

  const handleInviteCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !inviteName.trim()) return;
    addGroupMember(activeGroup.id, {
      userId: `friend_${Date.now().toString(36)}`,
      displayName: inviteName.trim(),
      email: inviteEmail.trim() || undefined,
      consentSharedPreferences: true,
    });
    setInviteName('');
    setInviteEmail('');
  };

  const availablePersonasToAdd = activeGroup
    ? CUSTOMER_PERSONAS.filter(
        (p) => !activeGroup.members.some((m) => m.userId === p.id)
      )
    : [];

  const budgetUsedPct =
    activeGroup?.budgetInr && activeGroup.budgetInr > 0
      ? Math.min(100, Math.round((sharedCartSummary.subtotal / activeGroup.budgetInr) * 100))
      : 0;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
      {/* Page Header + Shopping Mode Selector */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-fresh-green">
            Privacy-Preserving Social Grocery Planning
          </p>
          <h1 className="font-heading font-bold text-2xl sm:text-3xl text-text-primary mt-0.5">
            Friends Collaboration &amp; Shared Cart
          </h1>
          <p className="text-xs text-text-muted mt-1 max-w-2xl">
            Combine normalized category preferences across consenting friends to plan group meals
            and housemate restocks while keeping personal carts and private order histories separate.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-white border border-border-subtle rounded-xl p-1 gap-1">
            {(
              [
                { id: 'personal', label: 'Personal' },
                { id: 'friends', label: 'Friends Mode' },
                { id: 'shared_cart', label: 'Shared Cart' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setShoppingMode(m.id);
                  if (m.id === 'personal') onNavigate('home');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  shoppingMode === m.id
                    ? 'bg-fresh-green text-white'
                    : 'text-text-muted hover:text-text-primary'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Group
          </button>
        </div>
      </section>

      {/* Create Group Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateGroup}
          className="bg-white border border-border-subtle rounded-2xl p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end shadow-sm"
        >
          <div className="md:col-span-3">
            <label className="block text-[11px] font-bold text-text-primary mb-1">
              Group Name
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Sunday Brunch Crew"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-border-subtle bg-bg-light text-xs focus:outline-none focus:border-fresh-green"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-[11px] font-bold text-text-primary mb-1">
              Description
            </label>
            <input
              type="text"
              placeholder="Weekly pantry & snack run"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-border-subtle bg-bg-light text-xs focus:outline-none focus:border-fresh-green"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-text-primary mb-1">
              Group Budget (₹)
            </label>
            <input
              type="number"
              min={0}
              value={newBudget}
              onChange={(e) => setNewBudget(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-border-subtle bg-bg-light text-xs tabular-nums focus:outline-none focus:border-fresh-green"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-text-primary mb-1">
              Weighting
            </label>
            <select
              value={newWeightMode}
              onChange={(e) => setNewWeightMode(e.target.value as 'equal' | 'custom')}
              className="w-full px-3 py-2 rounded-xl border border-border-subtle bg-bg-light text-xs focus:outline-none focus:border-fresh-green"
            >
              <option value="equal">Equal Weights</option>
              <option value="custom">Custom Weights</option>
            </select>
          </div>
          <div className="md:col-span-1 flex gap-2">
            <button
              type="submit"
              className="w-full py-2 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white text-xs font-bold cursor-pointer"
            >
              Create
            </button>
          </div>
        </form>
      )}

      {/* Group Selector Strip */}
      <div className="flex flex-wrap items-center gap-2">
        {groups.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => setActiveGroupId(g.id)}
            className={`px-4 py-2 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeGroup?.id === g.id
                ? 'bg-soft-mint border-fresh-green text-fresh-green'
                : 'bg-white border-border-subtle text-text-primary hover:border-fresh-green'
            }`}
          >
            {g.name} ({g.members.length} members)
          </button>
        ))}
      </div>

      {activeGroup && activeGroupRecs && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 Columns: Group Settings, Members, Category Consensus & Recommendations */}
          <div className="lg:col-span-8 space-y-6">
            {/* Privacy Guarantee Banner */}
            <div className="bg-soft-mint/65 border border-fresh-green/20 rounded-2xl p-4 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-fresh-green shrink-0 mt-0.5" />
              <div className="text-xs text-text-primary space-y-1">
                <p className="font-bold">Privacy-First Preference Aggregation Active</p>
                <p className="text-text-muted leading-relaxed">
                  {activeGroupRecs.privacyNotice} Currently combining{' '}
                  <strong className="text-text-primary tabular-nums">
                    {activeGroupRecs.includedMemberCount} consenting member(s)
                  </strong>
                  {activeGroupRecs.excludedForPrivacyCount > 0 && (
                    <>
                      {' '}
                      ·{' '}
                      <strong className="text-amber-700 tabular-nums">
                        {activeGroupRecs.excludedForPrivacyCount} excluded (no consent)
                      </strong>
                    </>
                  )}
                  .
                </p>
              </div>
            </div>

            {/* Members & Consent Management */}
            <section className="bg-white border border-border-subtle rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-heading font-bold text-base text-text-primary flex items-center gap-2">
                    <Users className="w-4 h-4 text-fresh-green" />
                    {activeGroup.name} · Members &amp; Consent
                  </h2>
                  <p className="text-xs text-text-muted mt-0.5">{activeGroup.description}</p>
                </div>

                {/* Equal vs Custom Weighting & Budget Quick Controls */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateGroupSettings(activeGroup.id, {
                        weightMode: activeGroup.weightMode === 'equal' ? 'custom' : 'equal',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bg-light border border-border-subtle hover:border-fresh-green text-xs font-semibold text-text-primary cursor-pointer whitespace-nowrap"
                  >
                    <Sliders className="w-3.5 h-3.5 text-fresh-green" />
                    Mode: {activeGroup.weightMode === 'equal' ? 'Equal Weights' : 'Custom Weights'}
                  </button>
                </div>
              </div>

              <div className="divide-y divide-border-subtle">
                {activeGroup.members.map((m) => (
                  <div
                    key={m.userId}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-xs font-bold text-text-primary">
                        {m.displayName}{' '}
                        <span className="font-normal text-text-muted">· {m.role}</span>
                      </p>
                      <p className="text-[11px] text-text-muted">
                        {m.consentSharedPreferences
                          ? 'Contributing normalized category preferences'
                          : 'Private mode — excluded from group recommendations'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      {activeGroup.weightMode === 'custom' && m.consentSharedPreferences && (
                        <label className="flex items-center gap-2 text-[11px] text-text-muted">
                          <span>Weight {m.weight.toFixed(1)}×</span>
                          <input
                            type="range"
                            min={0.5}
                            max={2.5}
                            step={0.5}
                            value={m.weight}
                            onChange={(e) =>
                              updateMemberWeight(activeGroup.id, m.userId, Number(e.target.value))
                            }
                            className="w-20 accent-fresh-green cursor-pointer"
                          />
                        </label>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          toggleMemberConsent(
                            activeGroup.id,
                            m.userId,
                            !m.consentSharedPreferences
                          )
                        }
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                          m.consentSharedPreferences
                            ? 'bg-soft-mint text-fresh-green border-fresh-green/30'
                            : 'bg-bg-light text-text-muted border-border-subtle'
                        }`}
                      >
                        {m.consentSharedPreferences && <Check className="w-3 h-3" />}
                        {m.consentSharedPreferences ? 'Sharing Consent ON' : 'Consent Revoked'}
                      </button>

                      {m.role !== 'owner' && (
                        <button
                          type="button"
                          onClick={() => removeGroupMember(activeGroup.id, m.userId)}
                          aria-label={`Remove ${m.displayName}`}
                          className="p-1.5 rounded-lg text-text-muted hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Add Member Controls */}
              <div className="pt-3 border-t border-border-subtle space-y-3">
                {availablePersonasToAdd.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold text-text-muted">
                      Quick-add demo friends:
                    </span>
                    {availablePersonasToAdd.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          addGroupMember(activeGroup.id, {
                            userId: p.id,
                            displayName: p.name,
                            email: p.email,
                            consentSharedPreferences: true,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-bg-light hover:bg-soft-mint border border-border-subtle hover:border-fresh-green text-[11px] font-semibold text-text-primary cursor-pointer"
                      >
                        <UserPlus className="w-3 h-3 text-fresh-green" />
                        {p.name}
                      </button>
                    ))}
                  </div>
                )}

                <form onSubmit={handleInviteCustom} className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    placeholder="Friend name"
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    className="flex-1 min-w-[140px] px-3 py-1.5 rounded-xl border border-border-subtle bg-bg-light text-xs focus:outline-none focus:border-fresh-green"
                  />
                  <input
                    type="email"
                    placeholder="Email (optional)"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    className="flex-1 min-w-[160px] px-3 py-1.5 rounded-xl border border-border-subtle bg-bg-light text-xs focus:outline-none focus:border-fresh-green"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    Invite Friend
                  </button>
                </form>
              </div>
            </section>

            {/* Group Category Preferences Consensus */}
            <section className="bg-white border border-border-subtle rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-heading font-bold text-base text-text-primary">
                  Group Category Consensus (Normalized)
                </h2>
                <span className="text-[11px] text-text-muted">
                  Top shared aisles across consenting members
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeGroupRecs.categoryScores.slice(0, 6).map((cat) => (
                  <div key={cat.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-text-primary">{cat.category}</span>
                      <span className="font-mono text-text-muted tabular-nums">
                        {Math.round(cat.score * 100)}% · {cat.contributingMembersCount} member(s)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-bg-light overflow-hidden">
                      <div
                        className="h-full bg-fresh-green rounded-full transition-all"
                        style={{ width: `${Math.max(4, Math.round(cat.score * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Group Recommendations Grid */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="font-heading font-bold text-xl text-text-primary flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-fresh-green" />
                    Recommended for {activeGroup.name}
                  </h2>
                  <p className="text-xs text-text-muted">
                    Adding items below adds to your group’s Shared Cart without modifying your personal cart.
                  </p>
                </div>
              </div>

              {activeGroupRecs.includedMemberCount === 0 ? (
                <div className="bg-white border border-border-subtle rounded-2xl p-8 text-center space-y-2">
                  <p className="font-heading font-bold text-base text-text-primary">
                    No members currently sharing preferences
                  </p>
                  <p className="text-xs text-text-muted">
                    Enable preference sharing consent for at least one member above to compute group recommendations.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  {activeGroupRecs.recommendations.map((rec) => {
                    const sharedQty =
                      activeGroup.sharedCart.find((i) => i.productId === rec.product.id)
                        ?.quantity || 0;
                    return (
                      <ProductCard
                        key={rec.product.id}
                        product={rec.product}
                        onOpenProduct={onOpenProduct}
                        reason={rec.reason}
                        matchPercent={rec.matchPercent}
                        showReason
                        explanationPayload={rec.explanationPayload}
                        cartQtyOverride={sharedQty}
                        addLabelOverride="Add Shared"
                        onAddOverride={(pid) => mutateSharedCart(activeGroup.id, 'add', pid, 1)}
                        onQtyOverride={(pid, nextQty) =>
                          mutateSharedCart(activeGroup.id, 'update', pid, nextQty)
                        }
                      />
                    );
                  })}
                </div>
              )}
            </section>

            {/* Group Basket Completion */}
            {activeGroupRecs.basketCompletion.length > 0 && (
              <section className="bg-soft-mint/55 border border-fresh-green/20 rounded-2xl p-5 space-y-3">
                <h2 className="font-heading font-bold text-base text-text-primary">
                  Complete {activeGroup.name}’s Shared Basket
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeGroupRecs.basketCompletion.map((item) => (
                    <div
                      key={item.product.id}
                      className="bg-white border border-border-subtle rounded-xl p-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-lg overflow-hidden bg-bg-light shrink-0">
                          <ProductVisual product={item.product} />
                        </div>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onOpenProduct(item.product.id)}
                            className="font-heading font-bold text-xs text-text-primary hover:text-fresh-green truncate block cursor-pointer"
                          >
                            {item.product.shortName}
                          </button>
                          <p className="text-[11px] text-text-muted line-clamp-1">{item.reason}</p>
                          <p className="text-xs font-bold text-fresh-green tabular-nums">
                            ₹{item.product.price}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => mutateSharedCart(activeGroup.id, 'add', item.product.id, 1)}
                        className="px-3 py-1.5 rounded-lg bg-soft-mint hover:bg-fresh-green text-fresh-green hover:text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        + Shared
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Right 4 Columns: Isolated Shared Cart Sidebar */}
          <aside className="lg:col-span-4 bg-white border border-border-subtle rounded-2xl p-5 space-y-4 shadow-sm sticky top-24">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-fresh-green" />
                <h2 className="font-heading font-bold text-base text-text-primary">
                  Shared Group Cart ({sharedCartSummary.itemCount})
                </h2>
              </div>
              {sharedCartSummary.items.length > 0 && (
                <button
                  type="button"
                  onClick={() => mutateSharedCart(activeGroup.id, 'clear')}
                  className="text-[11px] font-semibold text-red-600 hover:underline cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            <p className="text-[11px] text-text-muted">
              Strictly isolated from your Personal Cart ({cartCount} personal items untouched).
            </p>

            {/* Group Budget Progress */}
            {activeGroup.budgetInr && activeGroup.budgetInr > 0 && (
              <div className="p-3 rounded-xl bg-bg-light border border-border-subtle space-y-1.5">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-semibold text-text-primary">Group Budget</span>
                  <span className="font-bold text-fresh-green">
                    ₹{sharedCartSummary.subtotal} / ₹{activeGroup.budgetInr}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-border-subtle overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      sharedCartSummary.subtotal > activeGroup.budgetInr
                        ? 'bg-red-500'
                        : 'bg-fresh-green'
                    }`}
                    style={{ width: `${budgetUsedPct}%` }}
                  />
                </div>
              </div>
            )}

            {sharedCartSummary.items.length === 0 ? (
              <div className="py-8 text-center text-xs text-text-muted border border-dashed border-border-subtle rounded-xl">
                No items in {activeGroup.name}’s shared cart yet.
              </div>
            ) : (
              <div className="divide-y divide-border-subtle max-h-[340px] overflow-y-auto">
                {sharedCartSummary.items.map(({ product, quantity, lineTotal }) => (
                  <div key={product.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-text-primary truncate">
                        {product.shortName}
                      </p>
                      <p className="text-[11px] text-text-muted tabular-nums">
                        ₹{product.price} × {quantity} = ₹{lineTotal}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          mutateSharedCart(activeGroup.id, 'update', product.id, quantity - 1)
                        }
                        className="p-1 rounded-md border border-border-subtle hover:border-fresh-green cursor-pointer"
                        aria-label="Decrease shared quantity"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-5 text-center text-xs font-bold tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          mutateSharedCart(activeGroup.id, 'update', product.id, quantity + 1)
                        }
                        className="p-1 rounded-md border border-border-subtle hover:border-fresh-green cursor-pointer"
                        aria-label="Increase shared quantity"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-border-subtle space-y-2 text-xs tabular-nums">
              <div className="flex justify-between text-text-muted">
                <span>Shared Subtotal</span>
                <span className="font-bold text-text-primary">₹{sharedCartSummary.subtotal}</span>
              </div>
              <div className="flex justify-between text-text-muted">
                <span>Per Member Split ({Math.max(1, activeGroup.members.length)})</span>
                <span className="font-bold text-fresh-green">
                  ₹{Math.round(sharedCartSummary.total / Math.max(1, activeGroup.members.length))}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => onNavigate('cart')}
                className="w-full py-2.5 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Review Shared Cart in Checkout
              </button>
              {activeGroupRecs.recommendations[0] && (
                <button
                  type="button"
                  onClick={() =>
                    openExplanationModal(
                      activeGroupRecs.recommendations[0].product,
                      activeGroupRecs.recommendations[0].explanationPayload
                    )
                  }
                  className="w-full py-2 rounded-xl bg-bg-light hover:bg-soft-mint border border-border-subtle text-xs font-semibold text-text-primary cursor-pointer"
                >
                  Inspect Top Group Match Signals
                </button>
              )}
              {sharedCartSummary.items[0] && (
                <button
                  type="button"
                  onClick={() =>
                    addToCart(sharedCartSummary.items[0].product.id, 1, 'standard')
                  }
                  className="w-full py-1.5 text-[11px] font-semibold text-fresh-green hover:underline cursor-pointer"
                >
                  Copy top shared item to Personal Cart
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
