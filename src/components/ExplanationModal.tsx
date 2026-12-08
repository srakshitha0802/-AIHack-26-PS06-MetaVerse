import React, { useEffect } from 'react';
import { BarChart3, CheckCircle2, Info, Plus, Sparkles, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { ProductVisual } from './ProductVisual';

const SIGNAL_LABELS: Record<string, string> = {
  collaborative_filtering: 'Collaborative Filtering',
  implicit_als: 'Implicit ALS Matrix Factorisation',
  content_based: 'Content & Attribute Similarity',
  category_preference: 'Dynamic Category Preference',
  basket_context: 'Current Basket Co-occurrence',
  group_category_preference: 'Group Category Consensus',
  shared_member_affinity: 'Consenting Member Affinity',
  popularity: 'Catalogue Popularity',
  content_similarity: 'New-Product Content Match',
  discovery_boost: 'Under-Exposure Discovery Boost',
  confidence: 'Association Rule Confidence',
  lift: 'Association Rule Lift',
  support: 'Basket Co-occurrence Support',
  regularity: 'Purchase Cycle Regularity',
  purchase_history: 'Past Purchase Frequency',
};

export const ExplanationModal: React.FC = () => {
  const { explanationModalItem, closeExplanationModal, addToCart } = useStore();

  useEffect(() => {
    if (!explanationModalItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeExplanationModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [explanationModalItem, closeExplanationModal]);

  if (!explanationModalItem) return null;

  const { product, payload } = explanationModalItem;
  const signalEntries = Object.entries(payload.contributing_signals).filter(
    ([, val]) => typeof val === 'number' && !Number.isNaN(val) && val > 0
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="explain-modal-title"
      onClick={closeExplanationModal}
    >
      <div
        className="w-full max-w-lg bg-white border border-border-subtle rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-border-subtle flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-fresh-green">
            <Sparkles className="w-4 h-4" />
            <h2 id="explain-modal-title" className="font-heading font-bold text-base text-text-primary">
              Why this was recommended
            </h2>
          </div>
          <button
            type="button"
            onClick={closeExplanationModal}
            aria-label="Close explanation modal"
            className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-light transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* Product Summary */}
          <div className="flex items-center gap-3.5 p-3 rounded-xl bg-bg-light border border-border-subtle">
            <div className="w-16 h-16 rounded-xl overflow-hidden bg-white border border-border-subtle shrink-0">
              <ProductVisual product={product} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-heading font-bold text-sm text-text-primary truncate">
                {product.name}
              </p>
              <p className="text-xs text-text-muted mt-0.5">
                {product.brand} · {product.weight} · {product.category}
              </p>
              <div className="flex items-center gap-3 mt-1 text-xs">
                <span className="font-heading font-bold text-fresh-green tabular-nums">
                  ₹{product.price}
                </span>
                <span className="text-text-muted tabular-nums">
                  Composite score {(payload.score * 100).toFixed(1)}%
                </span>
              </div>
            </div>
          </div>

          {/* Grounded Reasons */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-fresh-green" />
              Traceable Evidence
            </h3>
            <ul className="space-y-2">
              {payload.reasons.map((r, idx) => (
                <li
                  key={`${r.type}_${idx}`}
                  className="flex items-start gap-2.5 p-3 rounded-xl bg-soft-mint/55 border border-fresh-green/15 text-xs text-text-primary leading-relaxed"
                >
                  <CheckCircle2 className="w-4 h-4 text-fresh-green shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium">{r.message}</p>
                    <p className="text-[11px] text-text-muted mt-0.5 capitalize">
                      Signal: {r.type.replace(/_/g, ' ')}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {/* Contributing Signal Weights */}
          {signalEntries.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5 text-fresh-green" />
                Contributing Model Signals
              </h3>
              <div className="space-y-2">
                {signalEntries.map(([key, val]) => {
                  const pct = val <= 1 ? Math.round(val * 100) : Math.min(100, Math.round(val));
                  return (
                    <div key={key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-text-primary font-medium">
                          {SIGNAL_LABELS[key] || key.replace(/_/g, ' ')}
                        </span>
                        <span className="font-mono text-text-muted tabular-nums">
                          {val <= 1 ? `${pct}%` : val}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-bg-light overflow-hidden">
                        <div
                          className="h-full bg-fresh-green rounded-full"
                          style={{ width: `${Math.max(4, Math.min(100, pct))}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Model Version & Context Footer */}
          <div className="pt-3 border-t border-border-subtle flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-muted">
            <span>
              Model: <strong className="font-mono text-text-primary">{payload.model_version}</strong>
            </span>
            <span>
              Context: <strong className="font-mono text-text-primary">{payload.context}</strong>
            </span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-bg-light border-t border-border-subtle flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={closeExplanationModal}
            className="px-4 py-2 rounded-xl border border-border-subtle bg-white text-xs font-semibold text-text-primary hover:border-fresh-green transition-colors cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            disabled={product.stock <= 0}
            onClick={() => {
              addToCart(product.id, 1, 'ai-pick');
              closeExplanationModal();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-fresh-green hover:bg-fresh-green-dark disabled:bg-gray-200 disabled:text-gray-400 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add to Cart · ₹{product.price}
          </button>
        </div>
      </div>
    </div>
  );
};
