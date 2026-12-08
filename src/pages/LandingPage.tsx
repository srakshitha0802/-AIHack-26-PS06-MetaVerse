import React from 'react';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  LogIn,
  Mic,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
  Users,
} from 'lucide-react';
import { AppRoute, GroceryCategory } from '../types';
import { PRODUCTS } from '../data/products';
import { CATEGORY_PHOTOS, STUDIO_PHOTOS } from '../data/productPhotos';
import { useStore } from '../context/StoreContext';

interface LandingPageProps {
  onNavigate: (route: AppRoute) => void;
  onSelectCategory: (cat: GroceryCategory | 'All') => void;
  onOpenAuth: () => void;
}

const FEATURED_AISLES: Array<{
  category: GroceryCategory;
  subtitle: string;
  photo: string;
}> = [
  {
    category: 'Fruits & Vegetables',
    subtitle: 'Farm-fresh greens, tomatoes, avocados & seasonal fruit',
    photo: CATEGORY_PHOTOS['Fruits & Vegetables'],
  },
  {
    category: 'Dairy & Eggs',
    subtitle: 'Organic eggs, fresh milk, Greek yogurt & cultured butter',
    photo: CATEGORY_PHOTOS['Dairy & Eggs'],
  },
  {
    category: 'Bakery',
    subtitle: 'Crusty sourdough, whole wheat loaves & daily bakes',
    photo: CATEGORY_PHOTOS.Bakery,
  },
  {
    category: 'Staples & Pantry',
    subtitle: 'Basmati rice, golden dals, cold-pressed oils & whole spices',
    photo: CATEGORY_PHOTOS['Staples & Pantry'],
  },
  {
    category: 'Beverages',
    subtitle: 'Single-origin coffee, loose-leaf tea & cold-pressed juices',
    photo: CATEGORY_PHOTOS.Beverages,
  },
  {
    category: 'Household',
    subtitle: 'Plant-based cleaners, dish wash & everyday home essentials',
    photo: CATEGORY_PHOTOS.Household,
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onNavigate,
  onSelectCategory,
  onOpenAuth,
}) => {
  const { firebaseUser, customerName, setVisualSearchOpen } = useStore();
  const firstName = customerName.split(' ')[0];

  return (
    <div className="bg-light-background text-text-primary">
      {/* 1. Clean Editorial Split Hero */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-10 pb-14 sm:pt-14 sm:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-xs font-semibold tracking-wide text-fresh-green">
              FreshCart AI · Everyday Grocery Shopping Made Simple
            </p>

            <h1 className="font-heading font-bold text-4xl sm:text-5xl text-text-primary leading-[1.12] tracking-tight text-balance">
              Fresh groceries, organised around your kitchen.
            </h1>

            <p className="text-base text-text-muted leading-relaxed max-w-xl">
              Shop 270+ everyday essentials with clear, honest recommendations tailored to what your
              household actually buys. Browse aisles, speak your list in 5 languages, or share a
              cart with friends—all in one calm storefront.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white font-heading font-bold text-sm shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                {firebaseUser ? `Continue Shopping, ${firstName}` : 'Start Shopping'}
                <ArrowRight className="w-4 h-4" />
              </button>

              {!firebaseUser ? (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-white border border-border-subtle hover:border-fresh-green text-text-primary hover:text-fresh-green font-heading font-bold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  Sign In with Google
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onSelectCategory('All');
                    onNavigate('catalogue');
                  }}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-white border border-border-subtle hover:border-fresh-green text-text-primary hover:text-fresh-green font-heading font-bold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Browse All {PRODUCTS.length} Products
                </button>
              )}
            </div>

            <div className="pt-4 border-t border-border-subtle grid grid-cols-3 gap-4 max-w-md tabular-nums">
              <div>
                <p className="font-heading font-bold text-xl text-text-primary">{PRODUCTS.length}+</p>
                <p className="text-xs text-text-muted">Verified items</p>
              </div>
              <div>
                <p className="font-heading font-bold text-xl text-text-primary">12 Aisles</p>
                <p className="text-xs text-text-muted">Daily essentials</p>
              </div>
              <div>
                <p className="font-heading font-bold text-xl text-text-primary">5 Languages</p>
                <p className="text-xs text-text-muted">Voice shopping</p>
              </div>
            </div>
          </div>

          {/* Real Studio Photography Showcase */}
          <div className="lg:col-span-6">
            <div className="rounded-3xl overflow-hidden bg-white border border-border-subtle shadow-sm">
              <div className="aspect-[4/3] bg-bg-light overflow-hidden">
                <img
                  src={STUDIO_PHOTOS.heroGroceries}
                  alt="Fresh organic vegetables, fruits, dairy, and pantry groceries"
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 bg-white">
                <div className="flex items-center gap-2.5 text-xs text-text-primary font-medium">
                  <Truck className="w-4 h-4 text-fresh-green shrink-0" />
                  <span>Free express delivery on orders above ₹499</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-text-muted">
                  <ShieldCheck className="w-4 h-4 text-fresh-green shrink-0" />
                  <span>Private carts &amp; transparent picks</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. How FreshCart Works — Clear 01 / 02 / 03 Editorial Steps */}
      <section className="border-t border-border-subtle bg-white">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-14 sm:py-16 space-y-10">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-fresh-green">How It Works</p>
            <h2 className="font-heading font-bold text-2xl sm:text-3xl text-text-primary mt-1 text-balance">
              Designed so anyone can restock in minutes
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="space-y-3 pt-4 border-t border-border-subtle">
              <span className="font-mono text-sm font-semibold text-fresh-green">01</span>
              <h3 className="font-heading font-bold text-lg text-text-primary">
                Browse, speak, or scan
              </h3>
              <p className="text-sm text-text-muted leading-relaxed">
                Search cleanly by aisle and budget, talk naturally in English, Hindi, Telugu, Tamil,
                or Kannada, or snap a photo of a grocery item to find it immediately.
              </p>
            </div>

            <div className="space-y-3 pt-4 border-t border-border-subtle">
              <span className="font-mono text-sm font-semibold text-fresh-green">02</span>
              <h3 className="font-heading font-bold text-lg text-text-primary">
                See why every item is suggested
              </h3>
              <p className="text-sm text-text-muted leading-relaxed">
                No black-box guesswork. Tap “Why recommended?” on any card to see how your past
                orders, aisle habits, and basket pairings shaped your shelf—or hide items anytime.
              </p>
            </div>

            <div className="space-y-3 pt-4 border-t border-border-subtle">
              <span className="font-mono text-sm font-semibold text-fresh-green">03</span>
              <h3 className="font-heading font-bold text-lg text-text-primary">
                Shop solo or share with friends
              </h3>
              <p className="text-sm text-text-muted leading-relaxed">
                Plan a weekend dinner or housemate restock with a dedicated Shared Cart and per-person
                cost split—while keeping your personal orders strictly private.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Explore Real Fresh Aisles (Photographic Grid) */}
      <section className="border-t border-border-subtle">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-14 sm:py-16 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-fresh-green">Explore Aisles</p>
              <h2 className="font-heading font-bold text-2xl sm:text-3xl text-text-primary mt-1">
                Fresh categories ready to shop
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                onSelectCategory('All');
                onNavigate('catalogue');
              }}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-fresh-green hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              View all 12 aisles
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURED_AISLES.map((aisle) => (
              <button
                key={aisle.category}
                type="button"
                onClick={() => {
                  onSelectCategory(aisle.category);
                  onNavigate('catalogue');
                }}
                className="group text-left bg-white border border-border-subtle rounded-2xl overflow-hidden hover:border-fresh-green/50 hover:shadow-md transition-all cursor-pointer flex flex-col"
              >
                <div className="aspect-[4/3] bg-bg-light overflow-hidden">
                  <img
                    src={aisle.photo}
                    alt={aisle.category}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </div>
                <div className="p-5 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-heading font-bold text-base text-text-primary group-hover:text-fresh-green transition-colors">
                      {aisle.category}
                    </h3>
                    <p className="text-xs text-text-muted mt-1 leading-relaxed">
                      {aisle.subtitle}
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-text-muted group-hover:text-fresh-green shrink-0 transition-colors" />
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Asymmetric Bento of Smart Capabilities (Direct Launchers) */}
      <section className="border-t border-border-subtle bg-white">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-14 sm:py-16 space-y-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-fresh-green">Built-In Tools</p>
            <h2 className="font-heading font-bold text-2xl sm:text-3xl text-text-primary mt-1">
              Everything you need for faster weekly groceries
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Primary Feature Card */}
            <div className="lg:col-span-7 bg-bg-light border border-border-subtle rounded-3xl p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-xl bg-soft-mint text-fresh-green flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <h3 className="font-heading font-bold text-xl text-text-primary">
                  Personalised “For You” Storefront &amp; Buy Again
                </h3>
                <p className="text-sm text-text-muted leading-relaxed">
                  See your favourite aisles ranked automatically, reorder regular staples before you
                  run out, and tap Refresh Picks anytime to discover fresh items without losing your
                  preferred categories.
                </p>
                <ul className="space-y-2 pt-2 text-xs text-text-primary">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-fresh-green shrink-0" />
                    Controlled refresh rotates new picks while keeping top aisles stable
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-fresh-green shrink-0" />
                    7 feedback options with instant, reversible “Undo Exclusion” control
                  </li>
                </ul>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => onNavigate('home')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Open For You Dashboard
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Right Stack of Focused Tools */}
            <div className="lg:col-span-5 grid grid-cols-1 gap-6">
              <div className="bg-white border border-border-subtle rounded-3xl p-6 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-soft-mint text-fresh-green flex items-center justify-center">
                      <Mic className="w-4.5 h-4.5" />
                    </div>
                    <h3 className="font-heading font-bold text-base text-text-primary">
                      Multilingual Voice Shopping
                    </h3>
                  </div>
                  <p className="text-xs text-text-muted leading-relaxed">
                    Add items, ask for meal ingredients, or check prices hands-free in English,
                    Hindi, Telugu, Tamil, or Kannada.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('voice')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-soft-mint hover:bg-fresh-green text-fresh-green hover:text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    Open Voice Studio
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisualSearchOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-bg-light border border-border-subtle hover:border-fresh-green text-text-primary text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 text-fresh-green" />
                    Visual Scan
                  </button>
                </div>
              </div>

              <div className="bg-white border border-border-subtle rounded-3xl p-6 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-soft-mint text-fresh-green flex items-center justify-center">
                      <Users className="w-4.5 h-4.5" />
                    </div>
                    <h3 className="font-heading font-bold text-base text-text-primary">
                      Friends Collaboration &amp; Shared Cart
                    </h3>
                  </div>
                  <p className="text-xs text-text-muted leading-relaxed">
                    Plan group shopping lists with consenting housemates, set a shared budget, and
                    keep personal carts completely separate.
                  </p>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => onNavigate('friends')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-soft-mint hover:bg-fresh-green text-fresh-green hover:text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    Plan With Friends
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Calm Final Conversion Band */}
      <section className="border-t border-border-subtle">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-14 sm:py-16">
          <div className="bg-fresh-green text-white rounded-3xl p-8 sm:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="max-w-xl space-y-2">
              <h2 className="font-heading font-bold text-2xl sm:text-3xl text-balance">
                Ready to restock your kitchen the simpler way?
              </h2>
              <p className="text-sm text-white/85 leading-relaxed">
                Jump straight into your personalised storefront or sign in with Google to save your
                cart and preferences across visits.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white text-fresh-green hover:bg-soft-mint font-heading font-bold text-sm transition-colors whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Open Storefront
              </button>
              {!firebaseUser && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 font-heading font-bold text-sm transition-colors whitespace-nowrap cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  Sign In
                </button>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
