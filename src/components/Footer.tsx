import React from 'react';
import { Home, Leaf, Mic, ShoppingCart, Store, Users } from 'lucide-react';
import { AppRoute } from '../types';
import { useStore } from '../context/StoreContext';

interface FooterProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

export const Footer: React.FC<FooterProps> = ({ currentRoute, onNavigate }) => {
  const { cartCount } = useStore();

  return (
    <>
      <footer className="bg-white border-t border-border-subtle mt-16 pb-20 md:pb-10">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-5 space-y-3">
            <button
              type="button"
              onClick={() => onNavigate('landing')}
              className="flex items-center gap-2 cursor-pointer"
            >
              <div className="w-8 h-8 rounded-xl bg-fresh-green text-white flex items-center justify-center">
                <Leaf className="w-4 h-4" />
              </div>
              <span className="font-heading font-bold text-lg text-text-primary">
                FreshCart <span className="text-fresh-green">AI</span>
              </span>
            </button>
            <p className="text-sm text-text-muted leading-relaxed max-w-md">
              Thoughtful everyday grocery shopping with clear, personalised recommendations,
              multilingual voice ordering, and privacy-first shared baskets for friends.
            </p>
          </div>

          <div className="md:col-span-3 space-y-2.5 text-sm">
            <h3 className="font-heading font-semibold text-text-primary">Shop</h3>
            <ul className="space-y-2 text-text-muted">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('landing')}
                  className="hover:text-fresh-green transition-colors cursor-pointer"
                >
                  Overview
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('home')}
                  className="hover:text-fresh-green transition-colors cursor-pointer"
                >
                  Personalised For You
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('catalogue')}
                  className="hover:text-fresh-green transition-colors cursor-pointer"
                >
                  All 12 Grocery Aisles
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('friends')}
                  className="hover:text-fresh-green transition-colors cursor-pointer"
                >
                  Friends &amp; Shared Cart
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4 space-y-2.5 text-sm">
            <h3 className="font-heading font-semibold text-text-primary">Your Account</h3>
            <ul className="space-y-2 text-text-muted">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('voice')}
                  className="hover:text-fresh-green transition-colors cursor-pointer"
                >
                  Voice Shopping Studio
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('cart')}
                  className="hover:text-fresh-green transition-colors cursor-pointer"
                >
                  Shopping Cart &amp; Basket Picks
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('profile')}
                  className="hover:text-fresh-green transition-colors cursor-pointer"
                >
                  Profile, Orders &amp; Privacy Controls
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-5 border-t border-border-subtle flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-text-muted">
          <p>© {new Date().getFullYear()} FreshCart AI. All rights reserved.</p>
          <p>Free delivery over ₹499 · Private personal carts · DPDP privacy ready</p>
        </div>
      </footer>

      {/* Compact Mobile Bottom Navigation Bar (Customer-Only — Zero Admin Links) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-border-subtle px-2 py-1.5 flex items-center justify-around"
      >
        {[
          { route: 'home' as const, label: 'For You', icon: Home },
          { route: 'catalogue' as const, label: 'Catalogue', icon: Store },
          { route: 'voice' as const, label: 'Voice', icon: Mic },
          { route: 'friends' as const, label: 'Friends', icon: Users },
          { route: 'cart' as const, label: 'Cart', icon: ShoppingCart },
        ].map((item) => {
          const Icon = item.icon;
          const active = currentRoute === item.route;
          return (
            <button
              key={item.route}
              type="button"
              onClick={() => onNavigate(item.route)}
              className={`relative flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[11px] font-medium cursor-pointer ${
                active ? 'text-fresh-green font-semibold' : 'text-text-muted'
              }`}
            >
              <Icon className="w-4.5 h-4.5" />
              <span>{item.label}</span>
              {item.route === 'cart' && cartCount > 0 && (
                <span className="absolute -top-0.5 right-1 bg-fresh-green text-white text-[9px] font-bold w-4 h-4 rounded-full flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </>
  );
};
