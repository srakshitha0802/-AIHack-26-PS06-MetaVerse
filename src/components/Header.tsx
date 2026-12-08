import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Leaf,
  LogIn,
  LogOut,
  Menu,
  Shield,
  ShoppingCart,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AppRoute, GroceryCategory } from '../types';
import { useStore } from '../context/StoreContext';
import { isAuthorizedAdminEmail } from '../lib/adminAuth';

interface HeaderProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onSelectCategory: (cat: GroceryCategory | 'All') => void;
  onOpenAuth: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentRoute,
  onNavigate,
  onSelectCategory,
  onOpenAuth,
}) => {
  const {
    customerName,
    firebaseUser,
    handleSignOut,
    cartCount,
    cartSummary,
  } = useStore();

  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const isVerifiedAdmin = Boolean(
    firebaseUser && isAuthorizedAdminEmail(firebaseUser.email)
  );

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const navItems: Array<{ route: AppRoute; label: string; resetCat?: boolean }> = [
    { route: 'landing', label: 'Overview' },
    { route: 'home', label: 'For You' },
    { route: 'catalogue', label: 'Catalogue', resetCat: true },
    { route: 'friends', label: 'Friends' },
    { route: 'voice', label: 'Voice' },
  ];

  const handleNavClick = (item: { route: AppRoute; resetCat?: boolean }) => {
    if (item.resetCat) {
      onSelectCategory('All');
    }
    onNavigate(item.route);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-border-subtle">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Zone 1: Clean Single-Line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="flex items-center gap-2.5 shrink-0 cursor-pointer group"
        >
          <span className="w-8 h-8 rounded-xl bg-fresh-green text-white flex items-center justify-center group-hover:bg-fresh-green-dark transition-colors">
            <Leaf className="w-4.5 h-4.5" />
          </span>
          <span className="font-heading font-bold text-lg tracking-tight text-text-primary whitespace-nowrap">
            FreshCart <span className="text-fresh-green">AI</span>
          </span>
        </button>

        {/* Zone 2: Clean Desktop Navigation Links */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1">
          {navItems.map((item) => {
            const active = currentRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNavClick(item)}
                className={`px-3.5 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-soft-mint text-fresh-green font-semibold'
                    : 'text-text-muted hover:text-text-primary hover:bg-bg-light'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Account / Sign In + Cart + Mobile Drawer Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          {firebaseUser ? (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((o) => !o)}
                className="flex items-center gap-2 px-3 py-2 rounded-xl border border-border-subtle hover:border-fresh-green bg-white text-xs font-semibold text-text-primary transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                aria-expanded={accountMenuOpen}
              >
                {firebaseUser.photoURL ? (
                  <img
                    src={firebaseUser.photoURL}
                    alt={customerName}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <UserIcon className="w-3.5 h-3.5 text-fresh-green" />
                )}
                <span className="hidden sm:inline max-w-[96px] truncate">
                  {customerName.split(' ')[0]}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-text-muted" />
              </button>

              {accountMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 bg-white border border-border-subtle rounded-2xl shadow-xl p-2 z-50">
                  <div className="px-3 py-2 border-b border-border-subtle mb-1">
                    <p className="text-xs font-bold text-text-primary truncate">{customerName}</p>
                    <p className="text-[11px] text-text-muted truncate">{firebaseUser.email}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('profile');
                      setAccountMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-text-primary hover:bg-bg-light cursor-pointer"
                  >
                    My Profile &amp; Orders
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      onOpenAuth();
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-text-primary hover:bg-bg-light cursor-pointer"
                  >
                    Account Settings
                  </button>

                  {/* Strictly visible ONLY to verified authenticated Admin account */}
                  {isVerifiedAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('admin');
                        setAccountMenuOpen(false);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-fresh-green hover:bg-soft-mint flex items-center gap-2 cursor-pointer"
                    >
                      <Shield className="w-3.5 h-3.5" />
                      Admin Console
                    </button>
                  )}

                  <div className="my-1.5 border-t border-border-subtle" />

                  <button
                    type="button"
                    onClick={() => {
                      void handleSignOut();
                      setAccountMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-text-muted hover:text-text-primary hover:bg-bg-light transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="View shopper profile & orders"
              >
                <UserIcon className="w-3.5 h-3.5" />
                <span>{customerName.split(' ')[0]}</span>
              </button>
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border-subtle hover:border-fresh-green bg-white text-xs font-semibold text-text-primary hover:text-fresh-green transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => onNavigate('cart')}
            className="flex items-center gap-2 bg-fresh-green hover:bg-fresh-green-dark text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer tabular-nums whitespace-nowrap shrink-0"
            aria-label={`Shopping cart with ${cartCount} items`}
          >
            <ShoppingCart className="w-4 h-4" />
            <span>{cartCount}</span>
            <span className="hidden sm:inline border-l border-white/25 pl-2">
              ₹{cartSummary.total}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((o) => !o)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden p-2 rounded-xl border border-border-subtle text-text-primary hover:bg-bg-light cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-4.5 h-4.5" /> : <Menu className="w-4.5 h-4.5" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-border-subtle bg-white px-4 py-3 space-y-1">
          {navItems.map((item) => {
            const active = currentRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNavClick(item)}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-soft-mint text-fresh-green font-semibold'
                    : 'text-text-primary hover:bg-bg-light'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              onNavigate('profile');
              setMobileMenuOpen(false);
            }}
            className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
              currentRoute === 'profile'
                ? 'bg-soft-mint text-fresh-green font-semibold'
                : 'text-text-primary hover:bg-bg-light'
            }`}
          >
            My Profile &amp; Orders
          </button>
        </div>
      )}
    </header>
  );
};
