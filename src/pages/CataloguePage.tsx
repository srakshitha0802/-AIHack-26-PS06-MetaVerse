import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Filter, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { GroceryCategory, RagSearchResponse } from '../types';
import { ALL_CATEGORIES, PRODUCTS } from '../data/products';
import { useStore } from '../context/StoreContext';
import { ProductCard } from '../components/ProductCard';

interface CataloguePageProps {
  selectedCategory: GroceryCategory | 'All';
  onSelectCategory: (cat: GroceryCategory | 'All') => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenProduct: (productId: string) => void;
}

const PAGE_SIZE = 12;
const MAX_CATALOGUE_PRICE = 500;

export const CataloguePage: React.FC<CataloguePageProps> = ({
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  onOpenProduct,
}) => {
  const { hybridRecommendations } = useStore();

  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [maxPrice, setMaxPrice] = useState<number>(MAX_CATALOGUE_PRICE);
  const [minRating, setMinRating] = useState<number>(0);
  const [inStockOnly, setInStockOnly] = useState<boolean>(false);
  const [offersOnly, setOffersOnly] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'ai' | 'price-asc' | 'price-desc' | 'rating' | 'popular'>('ai');
  const [page, setPage] = useState<number>(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [ragResponse, setRagResponse] = useState<RagSearchResponse | null>(null);
  const [ragLoading, setRagLoading] = useState(false);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 3) {
      setRagResponse(null);
      setRagLoading(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setRagLoading(true);
      try {
        const res = await fetch('/api/rag/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: q,
            limit: 18,
            maxPrice: maxPrice < MAX_CATALOGUE_PRICE ? maxPrice : undefined,
          }),
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as RagSearchResponse;
          if (data.ok) {
            setRagResponse(data);
          }
        }
      } catch {
        // Fallback smoothly to local catalogue filtering
      } finally {
        if (!controller.signal.aborted) {
          setRagLoading(false);
        }
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, maxPrice]);

  const visibleBrands = useMemo(() => {
    const scope =
      selectedCategory === 'All'
        ? PRODUCTS
        : PRODUCTS.filter((p) => p.category === selectedCategory);
    return Array.from(new Set(scope.map((p) => p.brand))).sort();
  }, [selectedCategory]);

  const recMap = useMemo(() => {
    const map = new Map<string, { reason: string; matchPercent: number; hybridScore: number }>();
    for (const r of hybridRecommendations) {
      map.set(r.product.id, {
        reason: r.reason,
        matchPercent: r.matchPercent,
        hybridScore: r.hybridScore,
      });
    }
    return map;
  }, [hybridRecommendations]);

  const ragMatchMap = useMemo(() => {
    const map = new Map<string, { rank: number; reason: string; semanticScore: number }>();
    if (!ragResponse || ragResponse.query.trim().toLowerCase() !== searchQuery.trim().toLowerCase()) {
      return map;
    }
    ragResponse.results.forEach((hit, idx) => {
      map.set(hit.product.id, {
        rank: idx,
        reason: hit.matchReason,
        semanticScore: hit.semanticScore,
      });
    });
    return map;
  }, [ragResponse, searchQuery]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const useRagSet = q.length >= 3 && ragMatchMap.size > 0;

    const list = PRODUCTS.filter((p) => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (selectedBrands.length > 0 && !selectedBrands.includes(p.brand)) return false;
      if (p.price > maxPrice) return false;
      if (p.rating < minRating) return false;
      if (inStockOnly && p.stock <= 0) return false;
      if (offersOnly && !p.discountLabel) return false;
      if (q) {
        if (useRagSet) {
          if (ragMatchMap.has(p.id)) return true;
        }
        const hay = `${p.name} ${p.brand} ${p.category} ${p.tags.join(' ')} ${p.aliases.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    switch (sortBy) {
      case 'price-asc':
        sorted.sort((a, b) => a.price - b.price);
        break;
      case 'price-desc':
        sorted.sort((a, b) => b.price - a.price);
        break;
      case 'rating':
        sorted.sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount);
        break;
      case 'popular':
        sorted.sort((a, b) => b.popularityScore - a.popularityScore);
        break;
      case 'ai':
      default:
        sorted.sort((a, b) => {
          if (useRagSet) {
            const ra = ragMatchMap.get(a.id)?.rank ?? 999;
            const rb = ragMatchMap.get(b.id)?.rank ?? 999;
            if (ra !== rb) return ra - rb;
          }
          const sa = recMap.get(a.id)?.hybridScore ?? a.popularityScore / 1000;
          const sb = recMap.get(b.id)?.hybridScore ?? b.popularityScore / 1000;
          return sb - sa;
        });
        break;
    }
    return sorted;
  }, [
    selectedCategory,
    selectedBrands,
    maxPrice,
    minRating,
    inStockOnly,
    offersOnly,
    searchQuery,
    sortBy,
    recMap,
    ragMatchMap,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const toggleBrand = (b: string) => {
    setPage(1);
    setSelectedBrands((prev) => (prev.includes(b) ? prev.filter((x) => x !== b) : [...prev, b]));
  };

  const resetFilters = () => {
    onSelectCategory('All');
    onSearchChange('');
    setSelectedBrands([]);
    setMaxPrice(MAX_CATALOGUE_PRICE);
    setMinRating(0);
    setInStockOnly(false);
    setOffersOnly(false);
    setSortBy('ai');
    setPage(1);
  };

  const filterPanel = (
    <div className="bg-white border border-border-subtle rounded-2xl p-5 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-fresh-green" />
          <h2 className="font-heading font-bold text-sm text-text-primary">Filter Aisles</h2>
        </div>
        <button
          onClick={resetFilters}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-fresh-green hover:underline cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          Reset
        </button>
      </div>

      {/* Category Filter */}
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-2.5">
          Category
        </h3>
        <div className="space-y-1">
          <button
            onClick={() => {
              onSelectCategory('All');
              setPage(1);
            }}
            className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              selectedCategory === 'All'
                ? 'bg-soft-mint text-fresh-green'
                : 'text-text-primary hover:bg-bg-light'
            }`}
          >
            <span>All Aisles</span>
            <span className="text-[11px] text-text-muted">{PRODUCTS.length}</span>
          </button>
          {ALL_CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => {
                onSelectCategory(cat);
                setPage(1);
              }}
              className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-soft-mint text-fresh-green font-semibold'
                  : 'text-text-primary hover:bg-bg-light'
              }`}
            >
              <span>{cat}</span>
              <span className="text-[11px] text-text-muted">
                {PRODUCTS.filter((p) => p.category === cat).length}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Max Price Slider */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted">Max Price</h3>
          <span className="text-xs font-bold text-fresh-green">₹{maxPrice}</span>
        </div>
        <input
          type="range"
          min={20}
          max={MAX_CATALOGUE_PRICE}
          step={10}
          value={maxPrice}
          onChange={(e) => {
            setMaxPrice(Number(e.target.value));
            setPage(1);
          }}
          className="w-full accent-fresh-green cursor-pointer"
        />
        <div className="flex justify-between text-[10px] text-text-muted mt-1">
          <span>₹20</span>
          <span>₹250</span>
          <span>₹{MAX_CATALOGUE_PRICE}</span>
        </div>
      </div>

      {/* Brand Filter */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted">Brand</h3>
          <span className="text-[10px] text-text-muted">{visibleBrands.length}</span>
        </div>
        <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
          {visibleBrands.map((brand) => (
            <label key={brand} className="flex items-center gap-2 text-xs text-text-primary cursor-pointer">
              <input
                type="checkbox"
                checked={selectedBrands.includes(brand)}
                onChange={() => toggleBrand(brand)}
                className="rounded accent-fresh-green"
              />
              <span className="truncate">{brand}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Rating & Availability */}
      <div className="space-y-2.5 pt-2 border-t border-border-subtle">
        <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted">
          Quality & Availability
        </h3>
        <div className="flex gap-1.5">
          {[0, 4.7, 4.8].map((r) => (
            <button
              key={r}
              onClick={() => {
                setMinRating(r);
                setPage(1);
              }}
              className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                minRating === r
                  ? 'bg-fresh-green text-white border-fresh-green'
                  : 'bg-bg-light text-text-primary border-border-subtle hover:border-fresh-green'
              }`}
            >
              {r === 0 ? 'Any ★' : `${r}+ ★`}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs text-text-primary cursor-pointer">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => {
              setInStockOnly(e.target.checked);
              setPage(1);
            }}
            className="rounded accent-fresh-green"
          />
          <span>In stock only</span>
        </label>
        <label className="flex items-center gap-2 text-xs text-text-primary cursor-pointer">
          <input
            type="checkbox"
            checked={offersOnly}
            onChange={(e) => {
              setOffersOnly(e.target.checked);
              setPage(1);
            }}
            className="rounded accent-fresh-green"
          />
          <span>Special discounts only</span>
        </label>
      </div>
    </div>
  );

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-fresh-green mb-1">
            FreshCart AI Catalogue
          </p>
          <h1 className="font-heading font-bold text-2xl sm:text-3xl text-text-primary">
            {selectedCategory === 'All' ? 'All Grocery Aisles' : selectedCategory}
          </h1>
          <p className="text-xs text-text-muted mt-1">
            Showing {filtered.length} product{filtered.length === 1 ? '' : 's'} ranked with live
            stock & AI personalisation
            {ragLoading && searchQuery.trim().length >= 3 ? ' · Running Semantic RAG…' : ''}
            {!ragLoading &&
            ragResponse &&
            ragResponse.query.trim().toLowerCase() === searchQuery.trim().toLowerCase() &&
            ragResponse.results.length > 0 ? (
              <>
                {' · '}
                <span className="text-fresh-green font-semibold">
                  {ragResponse.retrievalMode === 'hybrid_gemini_embedding_bm25'
                    ? 'Hybrid Semantic RAG (Gemini Embeddings + BM25+)'
                    : 'NLP + BM25+ Semantic Search'}
                </span>
                {ragResponse.nlp.correctedTokens.length > 0
                  ? ` · Corrected "${ragResponse.nlp.correctedTokens[0].raw}" → "${ragResponse.nlp.correctedTokens[0].corrected}"`
                  : ragResponse.nlp.culinaryContext
                  ? ` · Context: ${ragResponse.nlp.culinaryContext}`
                  : ''}
              </>
            ) : null}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          {/* Responsive Search Input (Desktop + Mobile) */}
          <div className="relative flex-1 md:w-64 lg:w-72 min-w-[200px]">
            <Search className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                onSearchChange(e.target.value);
                setPage(1);
              }}
              placeholder="Search groceries, brands, recipes..."
              aria-label="Search groceries"
              className="w-full bg-white border border-border-subtle focus:border-fresh-green focus:outline-none rounded-xl pl-9 pr-3 py-2 text-xs text-text-primary"
            />
          </div>

          <button
            type="button"
            onClick={() => setMobileFiltersOpen((o) => !o)}
            className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-border-subtle text-xs font-semibold text-text-primary cursor-pointer whitespace-nowrap"
          >
            <Filter className="w-3.5 h-3.5 text-fresh-green" />
            Filters
          </button>

          <select
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as typeof sortBy);
              setPage(1);
            }}
            aria-label="Sort products"
            className="bg-white border border-border-subtle rounded-xl px-3.5 py-2 text-xs font-semibold text-text-primary focus:outline-none focus:border-fresh-green cursor-pointer"
          >
            <option value="ai">Sort: Recommended</option>
            <option value="popular">Sort: Most Popular</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
            <option value="rating">Sort: Highest Rated</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sidebar Filters */}
        <aside className={`lg:col-span-3 ${mobileFiltersOpen ? 'block' : 'hidden lg:block'}`}>
          {filterPanel}
        </aside>

        {/* Product Grid */}
        <div className="lg:col-span-9">
          {paginated.length === 0 ? (
            <div className="bg-white border border-border-subtle rounded-2xl p-10 text-center">
              <p className="font-heading font-bold text-lg text-text-primary">
                No matching groceries found
              </p>
              <p className="text-xs text-text-muted mt-1">
                Try increasing your price range or resetting the active aisle filters.
              </p>
              <button
                onClick={resetFilters}
                className="mt-4 px-4 py-2 rounded-xl bg-fresh-green text-white text-xs font-bold cursor-pointer"
              >
                Reset All Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
              {paginated.map((product) => {
                const rec = recMap.get(product.id);
                const ragHit = ragMatchMap.get(product.id);
                return (
                  <ProductCard
                    key={product.id}
                    product={product}
                    onOpenProduct={onOpenProduct}
                    reason={ragHit?.reason || rec?.reason}
                    matchPercent={
                      ragHit && ragHit.semanticScore > 0
                        ? Math.min(99, Math.max(70, Math.round(ragHit.semanticScore * 100)))
                        : rec?.matchPercent
                    }
                    showReason={Boolean(ragHit || rec)}
                    source={rec || ragHit ? 'ai-pick' : 'standard'}
                  />
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="mt-8 flex flex-wrap items-center justify-center gap-1.5">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}
                className="p-2 rounded-xl bg-white border border-border-subtle disabled:opacity-40 hover:border-fresh-green cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter(
                  (num) =>
                    num === 1 ||
                    num === totalPages ||
                    Math.abs(num - safePage) <= 1
                )
                .map((num, idx, arr) => {
                  const prev = arr[idx - 1];
                  const showGap = prev !== undefined && num - prev > 1;
                  return (
                    <React.Fragment key={num}>
                      {showGap && (
                        <span className="px-1.5 text-xs text-text-muted select-none">…</span>
                      )}
                      <button
                        onClick={() => setPage(num)}
                        className={`w-9 h-9 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                          num === safePage
                            ? 'bg-fresh-green text-white'
                            : 'bg-white border border-border-subtle text-text-primary hover:border-fresh-green'
                        }`}
                      >
                        {num}
                      </button>
                    </React.Fragment>
                  );
                })}
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}
                className="p-2 rounded-xl bg-white border border-border-subtle disabled:opacity-40 hover:border-fresh-green cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
