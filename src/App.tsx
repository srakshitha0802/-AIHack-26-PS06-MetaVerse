import React, { Component, ErrorInfo, ReactNode, useEffect, useState } from 'react';
import { AppRoute, GroceryCategory } from './types';
import { StoreProvider, useStore } from './context/StoreContext';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { AuthModal } from './components/AuthModal';
import { VoiceShoppingAgent } from './components/VoiceShoppingAgent';
import { VisualSearchModal } from './components/VisualSearchModal';
import { ExplanationModal } from './components/ExplanationModal';
import { LandingPage } from './pages/LandingPage';
import { VoiceStudioPage } from './pages/VoiceStudioPage';
import { HomePage } from './pages/HomePage';
import { CataloguePage } from './pages/CataloguePage';
import { ProductDetailsPage } from './pages/ProductDetailsPage';
import { CartPage } from './pages/CartPage';
import { ProfilePage } from './pages/ProfilePage';
import { FriendsPage } from './pages/FriendsPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('FreshCart UI Error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-bg-light flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-border-subtle rounded-3xl p-7 text-center space-y-4 shadow-sm">
            <h1 className="font-heading font-bold text-xl text-text-primary">
              Something went wrong
            </h1>
            <p className="text-xs text-text-muted">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-5 py-2.5 rounded-xl bg-fresh-green text-white text-xs font-bold cursor-pointer"
            >
              Reload FreshCart
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function getInitialRoute(): AppRoute {
  if (typeof window !== 'undefined') {
    const path = window.location.pathname.toLowerCase();
    const hash = window.location.hash.toLowerCase();
    if (path === '/admin' || hash === '#admin') {
      return 'admin';
    }
  }
  return 'landing';
}

function FreshCartApp() {
  const { toast } = useStore();
  const [route, setRoute] = useState<AppRoute>(() => getInitialRoute());
  const [previousRoute, setPreviousRoute] = useState<AppRoute>('landing');
  const [selectedProductId, setSelectedProductId] = useState<string>('fresh-tomato');
  const [selectedCategory, setSelectedCategory] = useState<GroceryCategory | 'All'>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [authModalOpen, setAuthModalOpen] = useState(false);

  useEffect(() => {
    const syncFromHash = () => {
      if (window.location.hash.toLowerCase() === '#admin') {
        setRoute('admin');
      }
    };
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  const handleNavigate = (next: AppRoute) => {
    setPreviousRoute(route);
    setRoute(next);
    if (next !== 'admin' && typeof window !== 'undefined') {
      if (window.location.hash === '#admin' || window.location.pathname === '/admin') {
        window.history.replaceState(null, '', '/');
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenProduct = (productId: string) => {
    setPreviousRoute(route);
    setSelectedProductId(productId);
    setRoute('product');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-background text-text-primary font-body">
      {route !== 'admin' && (
        <Header
          currentRoute={route}
          onNavigate={handleNavigate}
          onSelectCategory={setSelectedCategory}
          onOpenAuth={() => setAuthModalOpen(true)}
        />
      )}

      <main className="flex-1">
        {route === 'landing' && (
          <LandingPage
            onNavigate={handleNavigate}
            onSelectCategory={setSelectedCategory}
            onOpenAuth={() => setAuthModalOpen(true)}
          />
        )}
        {route === 'home' && (
          <HomePage
            onOpenProduct={handleOpenProduct}
            onNavigate={handleNavigate}
            onSelectCategory={setSelectedCategory}
          />
        )}
        {route === 'voice' && (
          <VoiceStudioPage
            onNavigate={handleNavigate}
            onOpenProduct={handleOpenProduct}
          />
        )}
        {route === 'catalogue' && (
          <CataloguePage
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onOpenProduct={handleOpenProduct}
          />
        )}
        {route === 'friends' && (
          <FriendsPage
            onOpenProduct={handleOpenProduct}
            onNavigate={handleNavigate}
          />
        )}
        {route === 'product' && (
          <ProductDetailsPage
            productId={selectedProductId}
            onBack={() =>
              handleNavigate(
                previousRoute === 'product' || previousRoute === 'admin' ? 'home' : previousRoute
              )
            }
            onOpenProduct={handleOpenProduct}
          />
        )}
        {route === 'cart' && (
          <CartPage onNavigate={handleNavigate} onOpenProduct={handleOpenProduct} />
        )}
        {route === 'profile' && (
          <ProfilePage
            onOpenProduct={handleOpenProduct}
            onNavigate={handleNavigate}
            onOpenAuth={() => setAuthModalOpen(true)}
          />
        )}
        {route === 'admin' && <AdminDashboardPage onNavigate={handleNavigate} />}
      </main>

      {route !== 'admin' && (
        <>
          {route !== 'voice' && (
            <>
              <Footer currentRoute={route} onNavigate={handleNavigate} />
              <VoiceShoppingAgent
                activeProductId={route === 'product' ? selectedProductId : undefined}
                onNavigate={handleNavigate}
              />
            </>
          )}
          <VisualSearchModal
            onOpenProduct={handleOpenProduct}
            onManualSearch={(query) => {
              setSearchQuery(query);
              setSelectedCategory('All');
              handleNavigate('catalogue');
            }}
          />
          <ExplanationModal />
          <AuthModal
            open={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
          />
        </>
      )}

      {/* Non-intrusive Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-text-primary text-white text-xs font-semibold shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <StoreProvider>
        <FreshCartApp />
      </StoreProvider>
    </AppErrorBoundary>
  );
}
