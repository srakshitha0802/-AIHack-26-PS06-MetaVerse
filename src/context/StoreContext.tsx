import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  AdvancedBasketSuggestion,
  AppRoute,
  BasketRuleSuggestion,
  BuyAgainSuggestion,
  CartItem,
  CartSummary,
  CartUndoAction,
  CategoryPreferenceScore,
  ColdStartAisle,
  CustomerBehaviourProfile,
  CustomerPersona,
  ExplainableRecommendationPayload,
  FeedbackType,
  FriendGroup,
  GroceryCategory,
  GroupRecommendationResult,
  InteractionRecord,
  NewProductDiscoveryItem,
  Order,
  PersonalisationPrefs,
  PrivacyConsentState,
  Product,
  RecommendationFeedbackRecord,
  RecommendationItem,
  RefreshSessionState,
  SaveForLaterItem,
  ShoppingMode,
  VoiceLanguage,
  VoiceMessage,
  VoiceState,
} from '../types';
import { CUSTOMER_PERSONAS, PRODUCTS } from '../data/products';
import {
  calculateCartSummary,
  getAdvancedBasketCompletion,
  getBasketCompletionSuggestions,
  getExplanationForProduct,
  getHybridRecommendations,
  getNewProductDiscovery,
  recordOrderForLiveLearning,
} from '../engine/recommender';
import { buildCustomerBehaviourProfile, computeBuyAgainSuggestions } from '../engine/behaviourEngine';
import {
  advanceRefreshSession,
  applyControlledRefreshRotation,
  createRefreshSession,
  rotateCategoryProducts,
} from '../engine/refreshEngine';
import { getGroupRecommendations, MemberSignalSource } from '../engine/groupEngine';
import { modelRegistry } from '../engine/modelRegistry';
import { recordBanditFeedback } from '../engine/advancedMl';
import { validateProductOperation } from '../engine/productValidator';
import {
  auth,
  consumeGoogleRedirectResult,
  deleteCartItemFromFirestore,
  FirebaseAuthUiError,
  loadUserCartFromFirestore,
  logInteractionToFirestore,
  logVoiceSessionToFirestore,
  saveOrderToFirestore,
  saveRecommendationFeedbackToFirestore,
  signInWithGoogle,
  signOutUser,
  syncCartItemToFirestore,
  syncUserProfileToFirestore,
} from '../lib/firebase';

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  time: string;
  unread: boolean;
}

export interface RegularBrandSummary {
  family: string;
  productId: string;
  brand: string;
  productName: string;
  count: number;
}

export interface FavouriteCategoryShelf {
  pref: CategoryPreferenceScore;
  items: RecommendationItem[];
}

interface StoreContextValue {
  // Customer & Auth
  personas: CustomerPersona[];
  activePersonaId: string;
  switchPersona: (personaId: string) => void;
  effectiveUserId: string;
  customerName: string;
  customerEmail: string;
  customerBadge: string;
  customerLocation: string;
  setCustomerLocation: (loc: string) => void;
  firebaseUser: User | null;
  authLoading: boolean;
  handleGoogleSignIn: () => Promise<{
    ok: boolean;
    redirected?: boolean;
    cancelled?: boolean;
    error?: string;
  }>;
  handleSignOut: () => Promise<void>;

  // Shopping Mode
  shoppingMode: ShoppingMode;
  setShoppingMode: (mode: ShoppingMode) => void;

  // Smart Cart, Undo, Save for Later & Orders
  cart: CartItem[];
  cartSummary: CartSummary;
  cartCount: number;
  addToCart: (productId: string, quantity?: number, source?: CartItem['source']) => boolean;
  addMultipleToCart: (productIds: string[], source?: CartItem['source']) => void;
  removeFromCart: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  lastCartUndo: CartUndoAction | null;
  undoLastCartAction: () => void;
  saveForLater: SaveForLaterItem[];
  saveItemForLater: (productId: string) => void;
  moveSavedToCart: (productId: string) => void;
  removeSavedForLater: (productId: string) => void;
  orders: Order[];
  placeOrder: () => Order | null;
  reorder: (orderId: string) => void;

  // Behaviour Profile, Controlled Refresh & Recommendation Modules
  behaviourProfile: CustomerBehaviourProfile;
  refreshSession: RefreshSessionState;
  refreshRecommendations: () => void;
  recommendedForYou: RecommendationItem[];
  favouriteCategoryShelves: FavouriteCategoryShelf[];
  advancedBasketSuggestions: AdvancedBasketSuggestion[];
  buyAgainSuggestions: BuyAgainSuggestion[];
  newProductDiscovery: NewProductDiscoveryItem[];
  onboardingSkipped: boolean;
  skipOnboarding: () => void;

  // 7-Type Feedback & Reversible Exclusions
  feedbackRecords: RecommendationFeedbackRecord[];
  submitFeedback: (productId: string, feedbackType: FeedbackType) => void;
  reverseFeedbackExclusion: (productId: string) => void;

  // Explainable AI Modal
  explanationModalItem: { product: Product; payload: ExplainableRecommendationPayload } | null;
  openExplanationModal: (product: Product, payload?: ExplainableRecommendationPayload) => void;
  closeExplanationModal: () => void;

  // Friends Collaboration & Shared Cart (Strictly Isolated from Personal Cart)
  groups: FriendGroup[];
  activeGroupId: string;
  setActiveGroupId: (groupId: string) => void;
  activeGroup: FriendGroup | null;
  activeGroupRecs: GroupRecommendationResult | null;
  sharedCartSummary: CartSummary;
  createGroup: (input: {
    name: string;
    description: string;
    budgetInr: number | null;
    weightMode: 'equal' | 'custom';
  }) => FriendGroup;
  updateGroupSettings: (
    groupId: string,
    patch: Partial<Pick<FriendGroup, 'name' | 'description' | 'budgetInr' | 'weightMode'>>
  ) => void;
  addGroupMember: (
    groupId: string,
    member: { userId: string; displayName: string; email?: string; consentSharedPreferences?: boolean }
  ) => void;
  toggleMemberConsent: (groupId: string, memberId: string, consent: boolean) => void;
  updateMemberWeight: (groupId: string, memberId: string, weight: number) => void;
  removeGroupMember: (groupId: string, memberId: string) => void;
  mutateSharedCart: (
    groupId: string,
    action: 'add' | 'update' | 'remove' | 'clear',
    productId?: string,
    quantity?: number
  ) => void;

  // Discovery, Wishlist, Context & Personalisation Controls
  wishlist: string[];
  toggleWishlist: (productId: string) => void;
  recentlyViewed: string[];
  recordView: (productId: string) => void;
  recordRecommendationClick: (productId: string, moduleName: string) => void;
  dismissRecommendation: (productId: string) => void;
  hideProduct: (productId: string) => void;
  resetHiddenProducts: () => void;
  prefs: PersonalisationPrefs;
  updatePrefs: (patch: Partial<PersonalisationPrefs>) => void;
  toggleFavouriteCategory: (cat: GroceryCategory) => void;
  coldStartAisles: ColdStartAisle[];
  toggleColdStartAisle: (aisle: ColdStartAisle) => void;
  hybridRecommendations: RecommendationItem[];
  basketSuggestions: BasketRuleSuggestion[];
  interactions: InteractionRecord[];

  // DPDP Privacy Controls
  privacyConsent: PrivacyConsentState;
  updatePrivacyConsent: (patch: Partial<Omit<PrivacyConsentState, 'updatedAt'>>) => void;
  clearPersonalActivityData: () => Promise<void>;

  // Visual Search Modal
  visualSearchOpen: boolean;
  setVisualSearchOpen: (open: boolean) => void;

  // Notifications
  notifications: NotificationItem[];
  unreadCount: number;
  markAllNotificationsRead: () => void;

  // Voice Shopping Agent
  voiceOpen: boolean;
  setVoiceOpen: (open: boolean) => void;
  voiceLanguage: VoiceLanguage;
  setVoiceLanguage: (lang: VoiceLanguage) => void;
  voiceState: VoiceState;
  setVoiceState: React.Dispatch<React.SetStateAction<VoiceState>>;
  voiceError: string | null;
  setVoiceError: (err: string | null) => void;
  voiceMessages: VoiceMessage[];
  regularBrands: RegularBrandSummary[];
  sendVoiceCommand: (
    text: string,
    opts?: { activeProductId?: string; onNavigate?: (route: AppRoute) => void }
  ) => Promise<VoiceMessage | null>;
  appendVoiceMessage: (msg: VoiceMessage) => void;
  applyLiveCartSync: (payload: {
    cart: CartItem[];
    orders?: Order[];
    orderPlacedId?: string;
    regularBrands?: RegularBrandSummary[];
    actionLabel?: string;
  }) => void;
  clearVoiceHistory: () => void;

  // Toast
  toast: string | null;
  showToast: (msg: string) => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'n1',
    title: 'Weekly Restock Ready',
    body: 'Your Organic Greek Yogurt & Hass Avocados are 15–18% off today.',
    time: '12m ago',
    unread: true,
  },
  {
    id: 'n2',
    title: 'Friends Group Ready',
    body: 'Weekend Housemates shared preferences are active with privacy controls enabled.',
    time: '35m ago',
    unread: true,
  },
  {
    id: 'n3',
    title: 'Order #FC-8492 Delivered',
    body: 'Delivered fresh to your doorstep. Tap Profile to reorder in one click.',
    time: '2d ago',
    unread: false,
  },
];

const INITIAL_GROUPS: FriendGroup[] = [
  {
    id: 'weekend-housemates',
    name: 'Weekend Housemates',
    description: 'Shared weekend brunch, produce & pantry restock.',
    ownerId: 'maya',
    weightMode: 'equal',
    budgetInr: 1800,
    members: [
      {
        userId: 'maya',
        displayName: 'Maya Patel',
        email: 'maya.patel@freshcart.demo',
        role: 'owner',
        weight: 1,
        consentSharedPreferences: true,
        joinedAt: new Date(Date.now() - 12 * 86_400_000).toISOString(),
      },
      {
        userId: 'arjun',
        displayName: 'Arjun Nair',
        email: 'arjun.nair@freshcart.demo',
        role: 'member',
        weight: 1,
        consentSharedPreferences: true,
        joinedAt: new Date(Date.now() - 10 * 86_400_000).toISOString(),
      },
      {
        userId: 'priya',
        displayName: 'Priya Menon',
        email: 'priya.menon@freshcart.demo',
        role: 'member',
        weight: 1,
        consentSharedPreferences: false,
        joinedAt: new Date(Date.now() - 5 * 86_400_000).toISOString(),
      },
    ],
    sharedCart: [
      { productId: 'artisan-sourdough', quantity: 1, source: 'standard' },
      { productId: 'greek-yogurt', quantity: 1, source: 'standard' },
    ],
    createdAt: new Date(Date.now() - 12 * 86_400_000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

function defaultConsent(): PrivacyConsentState {
  return {
    voiceHistoryRetention: true,
    personalizationConsent: true,
    analyticsConsent: true,
    updatedAt: new Date().toISOString(),
  };
}

const FEEDBACK_LABELS: Record<FeedbackType, string> = {
  like: 'Liked — boosted similar items',
  not_interested: 'Marked not interested',
  dont_recommend_again: 'Excluded from recommendations (undo in Profile)',
  wrong_size: 'Noted pack size preference',
  too_expensive: 'Noted price sensitivity for this aisle',
  already_purchased: 'Snoozed — already have this',
  not_relevant: 'Marked not relevant',
};

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const defaultPersona = CUSTOMER_PERSONAS[0];

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [activePersonaId, setActivePersonaId] = useState<string>(defaultPersona.id);
  const [customerLocation, setCustomerLocation] = useState<string>(defaultPersona.location);
  const [shoppingMode, setShoppingMode] = useState<ShoppingMode>('personal');

  const [cart, setCart] = useState<CartItem[]>(defaultPersona.initialCart);
  const [lastCartUndo, setLastCartUndo] = useState<CartUndoAction | null>(null);
  const [saveForLater, setSaveForLater] = useState<SaveForLaterItem[]>([]);
  const [orders, setOrders] = useState<Order[]>(defaultPersona.initialOrders);
  const [wishlist, setWishlist] = useState<string[]>(defaultPersona.initialWishlist);
  const [recentlyViewed, setRecentlyViewed] = useState<string[]>([
    'greek-yogurt',
    'avocados',
    'oat-milk',
    'toned-milk',
  ]);
  const [coldStartAisles, setColdStartAisles] = useState<ColdStartAisle[]>(
    defaultPersona.initialColdStartAisles
  );
  const [onboardingSkipped, setOnboardingSkipped] = useState(false);
  const [prefs, setPrefs] = useState<PersonalisationPrefs>({
    ...defaultPersona.initialPrefs,
    personalizationEnabled: true,
    maxBudget: null,
    dismissedProductIds: [],
    hiddenProductIds: [],
  });
  const [privacyConsent, setPrivacyConsent] = useState<PrivacyConsentState>(defaultConsent);
  const [interactions, setInteractions] = useState<InteractionRecord[]>([]);
  const [feedbackRecords, setFeedbackRecords] = useState<RecommendationFeedbackRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);

  // Friends Groups & Shared Cart
  const [groups, setGroups] = useState<FriendGroup[]>(INITIAL_GROUPS);
  const [activeGroupId, setActiveGroupId] = useState<string>(INITIAL_GROUPS[0].id);

  // Explainable AI Modal
  const [explanationModalItem, setExplanationModalItem] = useState<{
    product: Product;
    payload: ExplainableRecommendationPayload;
  } | null>(null);

  const [visualSearchOpen, setVisualSearchOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceLanguage, setVoiceLanguageState] = useState<VoiceLanguage>('en-IN');
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [regularBrands, setRegularBrands] = useState<RegularBrandSummary[]>([]);
  const [voiceMessages, setVoiceMessages] = useState<VoiceMessage[]>([
    {
      id: 'welcome-1',
      role: 'assistant',
      text: 'Hi! Tap the orb to start a live voice conversation — just like Gemini. Ask for any grocery item like "I want 2 kgs of tomatoes" and I will analyze its freshness and exact price, then add it straight to your cart whenever you say yes.',
      timestamp: Date.now(),
      language: 'en-IN',
      backendConfirmed: true,
    },
  ]);
  const voiceMessagesRef = useRef<VoiceMessage[]>(voiceMessages);
  useEffect(() => {
    voiceMessagesRef.current = voiceMessages;
  }, [voiceMessages]);

  const [toast, setToast] = useState<string | null>(null);
  const [learningVersion, setLearningVersion] = useState(0);
  const ingestedOrdersRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const activePersona = useMemo(
    () => CUSTOMER_PERSONAS.find((p) => p.id === activePersonaId) || CUSTOMER_PERSONAS[0],
    [activePersonaId]
  );

  const effectiveUserId = firebaseUser ? firebaseUser.uid : activePersona.id;
  const customerName = firebaseUser?.displayName || activePersona.name;
  const customerEmail = firebaseUser?.email || activePersona.email;
  const customerBadge = firebaseUser ? 'Signed-In Cloud Shopper' : activePersona.badge;

  const syncBackend = useCallback(
    (
      userId: string,
      payload: {
        name?: string;
        email?: string;
        location?: string;
        cart?: CartItem[];
        saveForLater?: SaveForLaterItem[];
        wishlist?: string[];
        coldStartAisles?: ColdStartAisle[];
        prefs?: PersonalisationPrefs;
        orders?: Order[];
      }
    ) => {
      void fetch('/api/state/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, ...payload }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data && Array.isArray(data.regularBrands)) {
            setRegularBrands(data.regularBrands);
          }
        })
        .catch(() => {});
    },
    []
  );

  useEffect(() => {
    void consumeGoogleRedirectResult()
      .then((redirectUser) => {
        if (redirectUser) {
          showToast(`Welcome, ${redirectUser.displayName || 'FreshCart Shopper'}! Cloud sync enabled.`);
        }
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : 'Google sign-in could not be completed.';
        showToast(msg);
      });

    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthLoading(false);
      if (user) {
        try {
          const remoteCart = await loadUserCartFromFirestore(user.uid);
          if (remoteCart.length > 0) {
            setCart(remoteCart);
            syncBackend(user.uid, {
              name: user.displayName || 'FreshCart Shopper',
              email: user.email || '',
              cart: remoteCart,
            });
          } else {
            syncBackend(user.uid, {
              name: user.displayName || 'FreshCart Shopper',
              email: user.email || '',
              location: customerLocation,
              cart,
              prefs,
              coldStartAisles,
              orders,
            });
          }
          await syncUserProfileToFirestore(user, {
            deliveryLocation: customerLocation,
            prefs,
            coldStartAisles,
          });
        } catch {
          // Structured error logged inside firebase.ts
        }
      }
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    syncBackend(effectiveUserId, {
      name: customerName,
      email: customerEmail,
      location: customerLocation,
      cart,
      saveForLater,
      wishlist,
      coldStartAisles,
      prefs,
      orders,
    });
  }, [
    effectiveUserId,
    customerName,
    customerEmail,
    customerLocation,
    cart,
    saveForLater,
    wishlist,
    coldStartAisles,
    prefs,
    orders,
    syncBackend,
  ]);

  // Continuously ingest any new orders (initial, checkout, or voice-placed) into live FBT + ALS/Neural CF
  useEffect(() => {
    let addedAny = false;
    for (const ord of orders) {
      const key = `${effectiveUserId}:${ord.id}`;
      if (!ingestedOrdersRef.current.has(key)) {
        ingestedOrdersRef.current.add(key);
        recordOrderForLiveLearning(ord, effectiveUserId);
        addedAny = true;
      }
    }
    if (addedAny) {
      setLearningVersion((v) => v + 1);
    }
  }, [effectiveUserId, orders]);

  // Customer Behaviour Profile
  const behaviourProfile = useMemo(
    () =>
      buildCustomerBehaviourProfile({
        userId: effectiveUserId,
        orders,
        interactions,
        feedback: feedbackRecords,
        coldStartAisles,
        favouriteCategories: prefs.favouriteCategories,
      }),
    [effectiveUserId, orders, interactions, feedbackRecords, coldStartAisles, prefs.favouriteCategories]
  );

  // Controlled Refresh Session State (preserves stable category order across refreshes)
  const [refreshSession, setRefreshSession] = useState<RefreshSessionState>(() =>
    createRefreshSession(defaultPersona.id, behaviourProfile.categoryPreferences)
  );

  // Reset refresh session ONLY when switching user/persona (not on normal refresh!)
  const prevUserRef = useRef<string>(effectiveUserId);
  useEffect(() => {
    if (prevUserRef.current !== effectiveUserId) {
      prevUserRef.current = effectiveUserId;
      setRefreshSession(createRefreshSession(effectiveUserId, behaviourProfile.categoryPreferences));
      setOnboardingSkipped(false);
    }
  }, [effectiveUserId, behaviourProfile.categoryPreferences]);

  const switchPersona = useCallback(
    (personaId: string) => {
      const target = CUSTOMER_PERSONAS.find((p) => p.id === personaId);
      if (!target) return;
      setActivePersonaId(target.id);
      setCustomerLocation(target.location);
      setCart(target.initialCart.map((c) => ({ ...c })));
      setLastCartUndo(null);
      setSaveForLater([]);
      setOrders(target.initialOrders.map((o) => ({ ...o, items: [...o.items] })));
      setWishlist([...target.initialWishlist]);
      setColdStartAisles([...target.initialColdStartAisles]);
      setFeedbackRecords([]);
      setOnboardingSkipped(false);
      setPrefs({
        ...target.initialPrefs,
        personalizationEnabled: true,
        maxBudget: null,
        dismissedProductIds: [],
        hiddenProductIds: [],
        favouriteCategories: [...target.initialPrefs.favouriteCategories],
      });
      setVoiceLanguageState(target.initialPrefs.preferredLanguage);
      showToast(`Switched shopper profile to ${target.name} (${target.badge})`);
    },
    [showToast]
  );

  const handleGoogleSignIn = useCallback(async () => {
    try {
      const outcome = await signInWithGoogle();
      if (outcome.redirected) {
        return { ok: true, redirected: true };
      }
      if (outcome.user) {
        showToast(`Welcome, ${outcome.user.displayName || 'FreshCart Shopper'}! Cloud sync enabled.`);
      }
      return { ok: true };
    } catch (err) {
      const isCancellation =
        err instanceof FirebaseAuthUiError
          ? err.isCancellation
          : String(err instanceof Error ? err.message : '').includes('popup-closed');
      const msg =
        err instanceof Error ? err.message : 'Google sign-in could not be completed.';
      if (!isCancellation) {
        showToast(msg);
      }
      return { ok: false, cancelled: isCancellation, error: msg };
    }
  }, [showToast]);

  const handleSignOut = useCallback(async () => {
    await signOutUser();
    showToast('Signed out. Switched back to demo shopper profile.');
  }, [showToast]);

  const logEvent = useCallback(
    (eventType: InteractionRecord['eventType'], productId?: string, detail?: string) => {
      if (!privacyConsent.analyticsConsent && eventType !== 'cart_added' && eventType !== 'product_purchased') {
        return;
      }
      const prod = productId ? PRODUCTS.find((p) => p.id === productId) : undefined;
      const entry: InteractionRecord = {
        id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: effectiveUserId,
        eventType,
        productId: prod?.id,
        category: prod?.category,
        detail,
        timestamp: Date.now(),
      };
      setInteractions((prev) => [entry, ...prev].slice(0, 120));
      if (prod) {
        if (eventType === 'product_purchased') {
          recordBanditFeedback(prod.id, 1.0);
        } else if (eventType === 'cart_added') {
          recordBanditFeedback(prod.id, 0.72);
        } else if (eventType === 'recommendation_clicked') {
          recordBanditFeedback(prod.id, 0.38);
        } else if (eventType === 'recommendation_dismissed' || eventType === 'product_hidden') {
          recordBanditFeedback(prod.id, 0.0);
        }
      }

      void fetch('/api/interactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: effectiveUserId,
          eventType,
          productId: prod?.id,
          category: prod?.category,
          detail,
        }),
      }).catch(() => {});

      if (firebaseUser) {
        void logInteractionToFirestore(
          firebaseUser.uid,
          eventType,
          prod?.id,
          prod?.category,
          detail
        ).catch(() => {});
      }
    },
    [effectiveUserId, firebaseUser, privacyConsent.analyticsConsent]
  );

  const addToCart = useCallback(
    (productId: string, quantity = 1, source: CartItem['source'] = 'standard'): boolean => {
      const existingQty = cart.find((i) => i.productId === productId)?.quantity || 0;
      const validation = validateProductOperation({
        productId,
        requestedQuantity: quantity,
        existingCartQuantity: existingQty,
        customerId: effectiveUserId,
        source,
      });

      if (!validation.ok || !validation.product || !validation.validatedQuantity) {
        showToast(validation.error || 'Product could not be added to cart.');
        return false;
      }

      const product = validation.product;
      const safeAdd = validation.validatedQuantity;
      const snapshot = cart.map((c) => ({ ...c }));
      let finalItem: CartItem | null = null;

      setLastCartUndo({
        id: `undo_${Date.now()}`,
        label: `Added ${safeAdd}× ${product.shortName}`,
        previousCart: snapshot,
        timestamp: Date.now(),
      });

      setCart((prev) => {
        const existing = prev.find((i) => i.productId === productId);
        if (existing) {
          finalItem = { ...existing, quantity: existing.quantity + safeAdd };
          return prev.map((i) => (i.productId === productId ? finalItem! : i));
        }
        finalItem = { productId, quantity: safeAdd, source };
        return [...prev, finalItem];
      });

      if (firebaseUser && finalItem) {
        void syncCartItemToFirestore(firebaseUser.uid, finalItem).catch(() => {});
      }
      logEvent('cart_added', product.id, `Added ${safeAdd} via ${source}`);
      showToast(`Added ${safeAdd}× ${product.shortName} to your cart`);
      return true;
    },
    [cart, effectiveUserId, firebaseUser, logEvent, showToast]
  );

  const addMultipleToCart = useCallback(
    (productIds: string[], source: CartItem['source'] = 'bundle') => {
      const snapshot = cart.map((c) => ({ ...c }));
      let addedCount = 0;
      setCart((prev) => {
        const next = [...prev];
        for (const id of productIds) {
          const existing = next.find((i) => i.productId === id);
          const check = validateProductOperation({
            productId: id,
            requestedQuantity: 1,
            existingCartQuantity: existing?.quantity || 0,
            customerId: effectiveUserId,
            source,
          });
          if (!check.ok || !check.product) continue;
          const idx = next.findIndex((i) => i.productId === id);
          if (idx >= 0) {
            next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
          } else {
            next.push({ productId: id, quantity: 1, source });
          }
          addedCount += 1;
          if (firebaseUser) {
            const target = next.find((i) => i.productId === id);
            if (target) void syncCartItemToFirestore(firebaseUser.uid, target).catch(() => {});
          }
        }
        return next;
      });
      if (addedCount > 0) {
        setLastCartUndo({
          id: `undo_${Date.now()}`,
          label: `Added ${addedCount} bundle item(s)`,
          previousCart: snapshot,
          timestamp: Date.now(),
        });
        logEvent('cart_added', productIds[0], `Added ${addedCount} bundle items`);
        showToast(`Added ${addedCount} paired item(s) to your cart`);
      }
    },
    [cart, effectiveUserId, firebaseUser, logEvent, showToast]
  );

  const removeFromCart = useCallback(
    (productId: string) => {
      const prod = PRODUCTS.find((p) => p.id === productId);
      const snapshot = cart.map((c) => ({ ...c }));
      setLastCartUndo({
        id: `undo_${Date.now()}`,
        label: `Removed ${prod?.shortName || productId}`,
        previousCart: snapshot,
        timestamp: Date.now(),
      });
      setCart((prev) => prev.filter((i) => i.productId !== productId));
      if (firebaseUser) {
        void deleteCartItemFromFirestore(firebaseUser.uid, productId).catch(() => {});
      }
      logEvent('cart_removed', productId, 'Removed from cart');
      if (prod) showToast(`Removed ${prod.shortName} from cart`);
    },
    [cart, firebaseUser, logEvent, showToast]
  );

  const updateQuantity = useCallback(
    (productId: string, quantity: number) => {
      const safeQty = Math.floor(quantity);
      if (safeQty <= 0) {
        removeFromCart(productId);
        return;
      }
      const check = validateProductOperation({
        productId,
        requestedQuantity: safeQty,
        existingCartQuantity: 0,
        customerId: effectiveUserId,
      });
      if (!check.ok || !check.product) {
        showToast(check.error || 'Could not update quantity.');
        return;
      }
      const snapshot = cart.map((c) => ({ ...c }));
      setLastCartUndo({
        id: `undo_${Date.now()}`,
        label: `Changed ${check.product.shortName} qty to ${safeQty}`,
        previousCart: snapshot,
        timestamp: Date.now(),
      });
      setCart((prev) =>
        prev.map((i) => {
          if (i.productId !== productId) return i;
          const updated = { ...i, quantity: safeQty };
          if (firebaseUser) {
            void syncCartItemToFirestore(firebaseUser.uid, updated).catch(() => {});
          }
          return updated;
        })
      );
    },
    [cart, effectiveUserId, firebaseUser, removeFromCart, showToast]
  );

  const clearCart = useCallback(() => {
    const previousIds = cart.map((c) => c.productId);
    const snapshot = cart.map((c) => ({ ...c }));
    setLastCartUndo({
      id: `undo_${Date.now()}`,
      label: 'Cleared shopping cart',
      previousCart: snapshot,
      timestamp: Date.now(),
    });
    setCart([]);
    if (firebaseUser) {
      for (const pid of previousIds) {
        void deleteCartItemFromFirestore(firebaseUser.uid, pid).catch(() => {});
      }
    }
    showToast('Shopping cart cleared');
  }, [cart, firebaseUser, showToast]);

  const undoLastCartAction = useCallback(() => {
    if (!lastCartUndo) return;
    setCart(lastCartUndo.previousCart.map((c) => ({ ...c })));
    showToast(`Undid: ${lastCartUndo.label}`);
    setLastCartUndo(null);
  }, [lastCartUndo, showToast]);

  const saveItemForLater = useCallback(
    (productId: string) => {
      const existing = cart.find((i) => i.productId === productId);
      if (!existing) return;
      const prod = PRODUCTS.find((p) => p.id === productId);
      setSaveForLater((prev) => [
        { productId, quantity: existing.quantity, savedAt: Date.now() },
        ...prev.filter((s) => s.productId !== productId),
      ]);
      removeFromCart(productId);
      if (prod) showToast(`Saved ${prod.shortName} for later`);
    },
    [cart, removeFromCart, showToast]
  );

  const moveSavedToCart = useCallback(
    (productId: string) => {
      const saved = saveForLater.find((s) => s.productId === productId);
      const ok = addToCart(productId, saved?.quantity || 1, 'standard');
      if (ok) {
        setSaveForLater((prev) => prev.filter((s) => s.productId !== productId));
      }
    },
    [addToCart, saveForLater]
  );

  const removeSavedForLater = useCallback((productId: string) => {
    setSaveForLater((prev) => prev.filter((s) => s.productId !== productId));
  }, []);

  const cartSummary = useMemo(() => calculateCartSummary(cart), [cart]);
  const cartCount = cartSummary.itemCount;

  const placeOrder = useCallback((): Order | null => {
    if (cartSummary.items.length === 0) return null;
    for (const item of cart) {
      const check = validateProductOperation({
        productId: item.productId,
        requestedQuantity: item.quantity,
        existingCartQuantity: 0,
        customerId: effectiveUserId,
      });
      if (!check.ok) {
        showToast(`Pre-checkout check failed: ${check.error}`);
        return null;
      }
    }

    const orderId = `#FC-${Math.floor(8500 + Math.random() * 1400)}`;
    const newOrder: Order = {
      id: orderId,
      date: `Placed ${new Date().toLocaleDateString('en-IN', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })}`,
      status: 'Confirmed',
      items: cartSummary.items.map((i) => ({
        productId: i.product.id,
        name: i.product.shortName,
        quantity: i.quantity,
        price: i.product.price,
      })),
      subtotal: cartSummary.subtotal,
      discount: cartSummary.discount,
      deliveryFee: cartSummary.deliveryFee,
      total: cartSummary.total,
      deliveryLocation: customerLocation,
    };

    ingestedOrdersRef.current.add(`${effectiveUserId}:${newOrder.id}`);
    recordOrderForLiveLearning(newOrder, effectiveUserId);
    setLearningVersion((v) => v + 1);
    setOrders((prev) => [newOrder, ...prev]);
    const previousIds = cart.map((c) => c.productId);
    setCart([]);
    setLastCartUndo(null);

    if (firebaseUser) {
      void saveOrderToFirestore(firebaseUser.uid, newOrder).catch(() => {});
      for (const pid of previousIds) {
        void deleteCartItemFromFirestore(firebaseUser.uid, pid).catch(() => {});
      }
    }
    for (const item of newOrder.items) {
      logEvent('product_purchased', item.productId, `Order ${orderId}`);
    }
    setNotifications((prev) => [
      {
        id: `n_${Date.now()}`,
        title: `Order ${orderId} Confirmed`,
        body: `Your ${newOrder.items.length} item(s) totalling ₹${newOrder.total} are being packed.`,
        time: 'Just now',
        unread: true,
      },
      ...prev,
    ]);
    showToast(`Order ${orderId} confirmed! Total ₹${newOrder.total}`);
    return newOrder;
  }, [cart, cartSummary, customerLocation, effectiveUserId, firebaseUser, logEvent, showToast]);

  const reorder = useCallback(
    (orderId: string) => {
      const target = orders.find((o) => o.id === orderId);
      if (!target) return;
      addMultipleToCart(
        target.items.map((i) => i.productId),
        'standard'
      );
      showToast(`Reordered items from ${orderId}`);
    },
    [orders, addMultipleToCart, showToast]
  );

  const toggleWishlist = useCallback(
    (productId: string) => {
      const prod = PRODUCTS.find((p) => p.id === productId);
      setWishlist((prev) => {
        const exists = prev.includes(productId);
        if (prod) {
          showToast(
            exists
              ? `Removed ${prod.shortName} from wishlist`
              : `Saved ${prod.shortName} to wishlist`
          );
        }
        return exists ? prev.filter((id) => id !== productId) : [...prev, productId];
      });
    },
    [showToast]
  );

  const recordView = useCallback(
    (productId: string) => {
      setRecentlyViewed((prev) => [productId, ...prev.filter((id) => id !== productId)].slice(0, 10));
      logEvent('product_viewed', productId, 'Viewed product page');
    },
    [logEvent]
  );

  const recordRecommendationClick = useCallback(
    (productId: string, moduleName: string) => {
      logEvent('recommendation_clicked', productId, moduleName);
    },
    [logEvent]
  );

  // 7-Type Feedback Submission
  const submitFeedback = useCallback(
    (productId: string, feedbackType: FeedbackType) => {
      const prod = PRODUCTS.find((p) => p.id === productId);
      if (!prod) return;

      const record: RecommendationFeedbackRecord = {
        id: `fb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: effectiveUserId,
        productId: prod.id,
        productName: prod.shortName,
        category: prod.category,
        feedbackType,
        timestamp: new Date().toISOString(),
        reversed: false,
      };

      setFeedbackRecords((prev) => [
        record,
        ...prev.filter((r) => !(r.productId === prod.id && !r.reversed)),
      ]);

      if (feedbackType === 'like') {
        recordBanditFeedback(prod.id, 0.9);
      } else {
        recordBanditFeedback(prod.id, 0.05);
      }

      if (feedbackType === 'dont_recommend_again') {
        setPrefs((prev) => ({
          ...prev,
          hiddenProductIds: Array.from(new Set([...(prev.hiddenProductIds || []), prod.id])),
        }));
      } else if (feedbackType === 'not_interested' || feedbackType === 'not_relevant') {
        setPrefs((prev) => ({
          ...prev,
          dismissedProductIds: Array.from(new Set([...(prev.dismissedProductIds || []), prod.id])),
        }));
      }

      void fetch('/api/recommendations/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: effectiveUserId,
          productId: prod.id,
          feedbackType,
        }),
      }).catch(() => {});

      if (firebaseUser) {
        void saveRecommendationFeedbackToFirestore(
          firebaseUser.uid,
          prod.id,
          feedbackType,
          false
        ).catch(() => {});
      }

      logEvent(
        feedbackType === 'like' ? 'recommendation_clicked' : 'recommendation_dismissed',
        prod.id,
        `Feedback: ${feedbackType}`
      );
      showToast(`${prod.shortName}: ${FEEDBACK_LABELS[feedbackType]}`);
    },
    [effectiveUserId, firebaseUser, logEvent, showToast]
  );

  const reverseFeedbackExclusion = useCallback(
    (productId: string) => {
      const prod = PRODUCTS.find((p) => p.id === productId);
      setFeedbackRecords((prev) =>
        prev.map((r) => (r.productId === productId ? { ...r, reversed: true } : r))
      );
      setPrefs((prev) => ({
        ...prev,
        dismissedProductIds: (prev.dismissedProductIds || []).filter((id) => id !== productId),
        hiddenProductIds: (prev.hiddenProductIds || []).filter((id) => id !== productId),
      }));
      void fetch(
        `/api/recommendations/feedback/${encodeURIComponent(effectiveUserId)}/${encodeURIComponent(productId)}`,
        { method: 'DELETE' }
      ).catch(() => {});
      showToast(`Restored ${prod?.shortName || 'product'} to recommendations`);
    },
    [effectiveUserId, showToast]
  );

  const dismissRecommendation = useCallback(
    (productId: string) => {
      submitFeedback(productId, 'not_interested');
    },
    [submitFeedback]
  );

  const hideProduct = useCallback(
    (productId: string) => {
      submitFeedback(productId, 'dont_recommend_again');
    },
    [submitFeedback]
  );

  const resetHiddenProducts = useCallback(() => {
    setFeedbackRecords((prev) => prev.map((r) => ({ ...r, reversed: true })));
    setPrefs((prev) => ({
      ...prev,
      dismissedProductIds: [],
      hiddenProductIds: [],
    }));
    showToast('Restored all dismissed & hidden products');
  }, [showToast]);

  const updatePrefs = useCallback(
    (patch: Partial<PersonalisationPrefs>) => {
      setPrefs((prev) => {
        const next = { ...prev, ...patch };
        if (firebaseUser) {
          void syncUserProfileToFirestore(firebaseUser, {
            deliveryLocation: customerLocation,
            prefs: next,
            coldStartAisles,
          }).catch(() => {});
        }
        return next;
      });
    },
    [coldStartAisles, customerLocation, firebaseUser]
  );

  const updatePrivacyConsent = useCallback(
    (patch: Partial<Omit<PrivacyConsentState, 'updatedAt'>>) => {
      setPrivacyConsent((prev) => {
        const next: PrivacyConsentState = { ...prev, ...patch, updatedAt: new Date().toISOString() };
        if (patch.personalizationConsent !== undefined) {
          updatePrefs({ personalizationEnabled: patch.personalizationConsent });
        }
        void fetch(`/api/privacy/${encodeURIComponent(effectiveUserId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        }).catch(() => {});
        return next;
      });
      showToast('Updated your privacy & consent preferences');
    },
    [effectiveUserId, showToast, updatePrefs]
  );

  const clearPersonalActivityData = useCallback(async () => {
    setInteractions([]);
    setFeedbackRecords([]);
    setRegularBrands([]);
    setPrefs((prev) => ({ ...prev, dismissedProductIds: [], hiddenProductIds: [] }));
    setVoiceMessages([
      {
        id: `welcome_${Date.now()}`,
        role: 'assistant',
        text: 'Your voice & activity history has been cleared per your privacy request.',
        timestamp: Date.now(),
        language: voiceLanguage,
        backendConfirmed: true,
      },
    ]);
    try {
      await fetch(`/api/privacy/${encodeURIComponent(effectiveUserId)}/activity`, {
        method: 'DELETE',
      });
    } catch {
      // Non-fatal
    }
    showToast('Cleared stored voice & activity history');
  }, [effectiveUserId, showToast, voiceLanguage]);

  const toggleFavouriteCategory = useCallback((cat: GroceryCategory) => {
    setPrefs((prev) => {
      const exists = prev.favouriteCategories.includes(cat);
      return {
        ...prev,
        favouriteCategories: exists
          ? prev.favouriteCategories.filter((c) => c !== cat)
          : [...prev.favouriteCategories, cat],
      };
    });
  }, []);

  const toggleColdStartAisle = useCallback(
    (aisle: ColdStartAisle) => {
      setColdStartAisles((prev) => {
        const exists = prev.includes(aisle);
        const next = exists ? prev.filter((a) => a !== aisle) : [...prev, aisle];
        showToast(
          exists
            ? `Removed ${aisle} from AI onboarding`
            : `Updated recommendations with ${aisle}`
        );
        return next;
      });
    },
    [showToast]
  );

  const skipOnboarding = useCallback(() => {
    setOnboardingSkipped(true);
    showToast('Skipped onboarding — showing top FreshCart staples');
  }, [showToast]);

  // Base Hybrid Candidates (larger candidate pool so Controlled Refresh can rotate cleanly!)
  const hybridRecommendations = useMemo(
    () =>
      getHybridRecommendations({
        userId: activePersona.id,
        prefs,
        orders,
        feedback: feedbackRecords,
        coldStartAisles,
        interactions,
        cartProductIds: cart.map((c) => c.productId),
        limit: 48,
        context: 'home_dashboard',
      }),
    [activePersona.id, prefs, orders, feedbackRecords, coldStartAisles, interactions, cart, learningVersion]
  );

  // Rotated "Recommended for You" shelf (70% strong / 20% related / 10% discovery)
  const recommendedForYou = useMemo(
    () =>
      applyControlledRefreshRotation({
        candidates: hybridRecommendations,
        session: refreshSession,
        limit: 8,
      }),
    [hybridRecommendations, refreshSession]
  );

  // Stable Preference-Ordered Favourite Category Shelves (products rotate inside each stable category)
  const favouriteCategoryShelves = useMemo<FavouriteCategoryShelf[]>(() => {
    const prefByCat = new Map(behaviourProfile.categoryPreferences.map((p) => [p.category, p]));
    const orderedCats =
      refreshSession.categoryOrder.length > 0
        ? refreshSession.categoryOrder
        : behaviourProfile.categoryPreferences.map((p) => p.category);

    const shelves: FavouriteCategoryShelf[] = [];
    for (const cat of orderedCats) {
      if (shelves.length >= 3) break;
      const pref = prefByCat.get(cat);
      if (!pref) continue;
      const items = rotateCategoryProducts({
        category: cat,
        candidates: hybridRecommendations,
        session: refreshSession,
        perCategoryLimit: 4,
      });
      if (items.length > 0) {
        shelves.push({ pref, items });
      }
    }
    return shelves;
  }, [behaviourProfile.categoryPreferences, hybridRecommendations, refreshSession]);

  const refreshRecommendations = useCallback(() => {
    const displayedIds = [
      ...recommendedForYou.map((r) => r.product.id),
      ...favouriteCategoryShelves.flatMap((s) => s.items.map((i) => i.product.id)),
    ];
    setRefreshSession((prev) =>
      advanceRefreshSession(prev, displayedIds, behaviourProfile.categoryPreferences)
    );
    void fetch('/api/recommendations/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: effectiveUserId, limit: 8 }),
    }).catch(() => {});
    showToast('Refreshed product picks while keeping your favourite categories in order');
  }, [
    recommendedForYou,
    favouriteCategoryShelves,
    behaviourProfile.categoryPreferences,
    effectiveUserId,
    showToast,
  ]);

  const basketSuggestions = useMemo(
    () =>
      getBasketCompletionSuggestions(
        cart.map((c) => c.productId),
        4,
        orders
      ),
    [cart, orders, learningVersion]
  );

  const advancedBasketSuggestions = useMemo(
    () =>
      getAdvancedBasketCompletion({
        cartItems: cart,
        customerOrders: orders,
        maxBudget: prefs.maxBudget ?? null,
        limit: 6,
      }),
    [cart, orders, prefs.maxBudget, learningVersion]
  );

  const buyAgainSuggestions = useMemo(() => {
    const excluded = [
      ...(prefs.dismissedProductIds || []),
      ...(prefs.hiddenProductIds || []),
    ];
    return computeBuyAgainSuggestions({
      orders,
      cartProductIds: cart.map((c) => c.productId),
      excludedProductIds: excluded,
      limit: 6,
    });
  }, [orders, cart, prefs.dismissedProductIds, prefs.hiddenProductIds]);

  const newProductDiscovery = useMemo(
    () =>
      getNewProductDiscovery({
        userId: effectiveUserId,
        orders,
        favouriteCategories: prefs.favouriteCategories,
        excludeProductIds: [
          ...(prefs.dismissedProductIds || []),
          ...(prefs.hiddenProductIds || []),
        ],
        limit: 4,
        recordExposure: false,
      }),
    [effectiveUserId, orders, prefs.favouriteCategories, prefs.dismissedProductIds, prefs.hiddenProductIds]
  );

  // Explainable AI Modal Open/Close
  const openExplanationModal = useCallback(
    (product: Product, payload?: ExplainableRecommendationPayload) => {
      if (payload) {
        setExplanationModalItem({ product, payload });
        return;
      }
      const computed = getExplanationForProduct({
        userId: activePersona.id,
        productId: product.id,
        prefs,
        orders,
        interactions,
        cartProductIds: cart.map((c) => c.productId),
        coldStartAisles,
      });
      if (computed) {
        setExplanationModalItem({ product, payload: computed });
      }
    },
    [activePersona.id, prefs, orders, interactions, cart, coldStartAisles]
  );

  const closeExplanationModal = useCallback(() => {
    setExplanationModalItem(null);
  }, []);

  // Friends Collaboration & Shared Cart Helpers
  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) || groups[0] || null,
    [groups, activeGroupId]
  );

  const activeGroupRecs = useMemo<GroupRecommendationResult | null>(() => {
    if (!activeGroup) return null;
    const memberSources: MemberSignalSource[] = activeGroup.members.map((m) => {
      if (m.userId === effectiveUserId || m.userId === activePersona.id) {
        return {
          userId: m.userId,
          displayName: m.displayName,
          orders,
          favouriteCategories: prefs.favouriteCategories,
          consentSharedPreferences: m.consentSharedPreferences,
          weight: m.weight,
        };
      }
      const persona = CUSTOMER_PERSONAS.find((p) => p.id === m.userId);
      return {
        userId: m.userId,
        displayName: m.displayName,
        orders: persona?.initialOrders || [],
        favouriteCategories: persona?.initialPrefs.favouriteCategories || [],
        consentSharedPreferences: m.consentSharedPreferences,
        weight: m.weight,
      };
    });
    return getGroupRecommendations({
      group: activeGroup,
      memberSources,
      modelVersion: modelRegistry.getActiveVersionId(),
      limit: 8,
    });
  }, [activeGroup, effectiveUserId, activePersona.id, orders, prefs.favouriteCategories]);

  const sharedCartSummary = useMemo(
    () => calculateCartSummary(activeGroup?.sharedCart || []),
    [activeGroup]
  );

  const createGroup = useCallback(
    (input: {
      name: string;
      description: string;
      budgetInr: number | null;
      weightMode: 'equal' | 'custom';
    }): FriendGroup => {
      const id = `grp_${Date.now().toString(36)}`;
      const now = new Date().toISOString();
      const newGroup: FriendGroup = {
        id,
        name: input.name.trim() || 'Grocery Group',
        description: input.description.trim() || 'Shared grocery shopping group',
        ownerId: effectiveUserId,
        weightMode: input.weightMode,
        budgetInr: input.budgetInr,
        members: [
          {
            userId: effectiveUserId,
            displayName: customerName,
            email: customerEmail,
            role: 'owner',
            weight: 1,
            consentSharedPreferences: true,
            joinedAt: now,
          },
        ],
        sharedCart: [],
        createdAt: now,
        updatedAt: now,
      };
      setGroups((prev) => [newGroup, ...prev]);
      setActiveGroupId(id);
      void fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newGroup.name,
          description: newGroup.description,
          ownerId: effectiveUserId,
          ownerName: customerName,
          weightMode: newGroup.weightMode,
          budgetInr: newGroup.budgetInr,
        }),
      }).catch(() => {});
      showToast(`Created friend group "${newGroup.name}"`);
      return newGroup;
    },
    [effectiveUserId, customerName, customerEmail, showToast]
  );

  const updateGroupSettings = useCallback(
    (
      groupId: string,
      patch: Partial<Pick<FriendGroup, 'name' | 'description' | 'budgetInr' | 'weightMode'>>
    ) => {
      setGroups((prev) =>
        prev.map((g) =>
          g.id === groupId ? { ...g, ...patch, updatedAt: new Date().toISOString() } : g
        )
      );
      void fetch(`/api/groups/${encodeURIComponent(groupId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }).catch(() => {});
      showToast('Updated group settings');
    },
    [showToast]
  );

  const addGroupMember = useCallback(
    (
      groupId: string,
      member: { userId: string; displayName: string; email?: string; consentSharedPreferences?: boolean }
    ) => {
      setGroups((prev) =>
        prev.map((g) => {
          if (g.id !== groupId) return g;
          if (g.members.some((m) => m.userId === member.userId)) return g;
          return {
            ...g,
            members: [
              ...g.members,
              {
                userId: member.userId,
                displayName: member.displayName,
                email: member.email,
                role: 'member',
                weight: 1,
                consentSharedPreferences: member.consentSharedPreferences ?? true,
                joinedAt: new Date().toISOString(),
              },
            ],
            updatedAt: new Date().toISOString(),
          };
        })
      );
      void fetch(`/api/groups/${encodeURIComponent(groupId)}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(member),
      }).catch(() => {});
      showToast(`Added ${member.displayName} to the group`);
    },
    [showToast]
  );

  const toggleMemberConsent = useCallback(
    (groupId: string, memberId: string, consent: boolean) => {
      setGroups((prev) =>
        prev.map((g) =>
          g.id === groupId
            ? {
                ...g,
                members: g.members.map((m) =>
                  m.userId === memberId ? { ...m, consentSharedPreferences: consent } : m
                ),
                updatedAt: new Date().toISOString(),
              }
            : g
        )
      );
      void fetch(
        `/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(memberId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ consentSharedPreferences: consent }),
        }
      ).catch(() => {});
      showToast(
        consent
          ? 'Shared preference consent enabled — group picks recalculated'
          : 'Preference sharing revoked — member excluded from group calculations'
      );
    },
    [showToast]
  );

  const updateMemberWeight = useCallback((groupId: string, memberId: string, weight: number) => {
    const safeWeight = Math.max(0.2, Math.min(3, Number(weight.toFixed(1))));
    setGroups((prev) =>
      prev.map((g) =>
        g.id === groupId
          ? {
              ...g,
              members: g.members.map((m) =>
                m.userId === memberId ? { ...m, weight: safeWeight } : m
              ),
              updatedAt: new Date().toISOString(),
            }
          : g
      )
    );
    void fetch(
      `/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(memberId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weight: safeWeight }),
      }
    ).catch(() => {});
  }, []);

  const removeGroupMember = useCallback(
    (groupId: string, memberId: string) => {
      setGroups((prev) =>
        prev.map((g) =>
          g.id === groupId
            ? {
                ...g,
                members: g.members.filter((m) => m.userId !== memberId),
                updatedAt: new Date().toISOString(),
              }
            : g
        )
      );
      void fetch(
        `/api/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(memberId)}`,
        { method: 'DELETE' }
      ).catch(() => {});
      showToast('Member removed from group');
    },
    [showToast]
  );

  const mutateSharedCart = useCallback(
    (
      groupId: string,
      action: 'add' | 'update' | 'remove' | 'clear',
      productId?: string,
      quantity = 1
    ) => {
      const prod = productId ? PRODUCTS.find((p) => p.id === productId) : undefined;
      setGroups((prev) =>
        prev.map((g) => {
          if (g.id !== groupId) return g;
          let nextCart = [...g.sharedCart];
          if (action === 'clear') {
            nextCart = [];
          } else if (action === 'remove' && productId) {
            nextCart = nextCart.filter((i) => i.productId !== productId);
          } else if (action === 'add' && productId) {
            const idx = nextCart.findIndex((i) => i.productId === productId);
            if (idx >= 0) {
              nextCart[idx] = { ...nextCart[idx], quantity: nextCart[idx].quantity + Math.max(1, quantity) };
            } else {
              nextCart.push({ productId, quantity: Math.max(1, quantity), source: 'standard' });
            }
          } else if (action === 'update' && productId) {
            if (quantity <= 0) {
              nextCart = nextCart.filter((i) => i.productId !== productId);
            } else {
              nextCart = nextCart.map((i) =>
                i.productId === productId ? { ...i, quantity: Math.floor(quantity) } : i
              );
            }
          }
          return { ...g, sharedCart: nextCart, updatedAt: new Date().toISOString() };
        })
      );

      void fetch(`/api/groups/${encodeURIComponent(groupId)}/cart`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, productId, quantity }),
      }).catch(() => {});

      if (action === 'add' && prod) {
        showToast(`Added ${prod.shortName} to Shared Cart (personal cart unchanged)`);
      } else if (action === 'clear') {
        showToast('Cleared group shared cart');
      }
    },
    [showToast]
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => n.unread).length,
    [notifications]
  );

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  }, []);

  const setVoiceLanguage = useCallback(
    (lang: VoiceLanguage) => {
      setVoiceLanguageState(lang);
      updatePrefs({ preferredLanguage: lang });
    },
    [updatePrefs]
  );

  const sendVoiceCommand = useCallback(
    async (
      rawText: string,
      opts?: { activeProductId?: string; onNavigate?: (route: AppRoute) => void }
    ): Promise<VoiceMessage | null> => {
      const text = rawText.trim();
      if (!text) return null;

      const userMsg: VoiceMessage = {
        id: `u_${Date.now()}`,
        role: 'user',
        text,
        timestamp: Date.now(),
        language: voiceLanguage,
      };
      setVoiceMessages((prev) => [...prev, userMsg]);
      setVoiceState('processing');
      setVoiceError(null);

      try {
        const historyPayload = voiceMessagesRef.current
          .filter((m) => !m.id.startsWith('welcome') && !m.id.startsWith('e_'))
          .slice(-10)
          .map((m) => ({
            role: m.role,
            text: m.text,
          }));

        const idempotencyKey = `vc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

        const res = await fetch('/api/voice/agent', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify({
            userId: effectiveUserId,
            message: text,
            language: voiceLanguage,
            history: historyPayload,
            activeProductId: opts?.activeProductId,
            sessionSnapshot: {
              name: customerName,
              email: customerEmail,
              location: customerLocation,
              cart,
              saveForLater,
              wishlist,
              coldStartAisles,
              prefs,
              orders,
            },
          }),
        });

        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Voice assistant could not process your request.');
        }

        if (data.cartMutated && Array.isArray(data.cart)) {
          setCart(data.cart);
          if (firebaseUser) {
            for (const item of data.cart as CartItem[]) {
              void syncCartItemToFirestore(firebaseUser.uid, item).catch(() => {});
            }
          }
        }

        if (Array.isArray(data.orders) && data.orderPlacedId) {
          setOrders(data.orders);
          const placed = (data.orders as Order[]).find((o) => o.id === data.orderPlacedId);
          if (placed && firebaseUser) {
            void saveOrderToFirestore(firebaseUser.uid, placed).catch(() => {});
          }
        }

        if (Array.isArray(data.regularBrands)) {
          setRegularBrands(data.regularBrands);
        }

        if (data.navigateTo && opts?.onNavigate) {
          opts.onNavigate(data.navigateTo as AppRoute);
        }

        const assistantMsg: VoiceMessage = {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: String(data.reply || ''),
          timestamp: Date.now(),
          language: voiceLanguage,
          toolsUsed: data.toolsUsed || [],
          suggestedActions: data.suggestedActions || [],
          analysis: data.analysis,
          cartMutated: Boolean(data.cartMutated),
          navigateTo: data.navigateTo,
          confidence: data.confidence,
          requiresConfirmation: Boolean(data.requiresConfirmation),
          backendConfirmed: Boolean(data.backendConfirmed),
        };

        setVoiceMessages((prev) => [...prev, assistantMsg]);
        setVoiceState('idle');

        if (firebaseUser && privacyConsent.voiceHistoryRetention) {
          void logVoiceSessionToFirestore(firebaseUser.uid, {
            language: voiceLanguage,
            transcript: text,
            reply: assistantMsg.text,
            toolsCalled: (assistantMsg.toolsUsed || []).map((t) => t.name),
          }).catch(() => {});
        }

        return assistantMsg;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reach Gemini Voice Agent.';
        setVoiceError(msg);
        setVoiceState('error');
        const errReply: VoiceMessage = {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: msg,
          timestamp: Date.now(),
          language: voiceLanguage,
          backendConfirmed: false,
        };
        setVoiceMessages((prev) => [...prev, errReply]);
        return null;
      }
    },
    [
      cart,
      coldStartAisles,
      customerEmail,
      customerLocation,
      customerName,
      effectiveUserId,
      firebaseUser,
      orders,
      prefs,
      privacyConsent.voiceHistoryRetention,
      saveForLater,
      voiceLanguage,
      wishlist,
    ]
  );

  const appendVoiceMessage = useCallback((msg: VoiceMessage) => {
    setVoiceMessages((prev) => [...prev, msg]);
  }, []);

  const applyLiveCartSync = useCallback(
    (payload: {
      cart: CartItem[];
      orders?: Order[];
      orderPlacedId?: string;
      regularBrands?: RegularBrandSummary[];
      actionLabel?: string;
    }) => {
      if (Array.isArray(payload.cart)) {
        setCart(payload.cart);
        if (firebaseUser) {
          for (const item of payload.cart) {
            void syncCartItemToFirestore(firebaseUser.uid, item).catch(() => {});
          }
        }
      }
      if (Array.isArray(payload.orders) && payload.orderPlacedId) {
        setOrders(payload.orders);
        const placed = payload.orders.find((o) => o.id === payload.orderPlacedId);
        if (placed && firebaseUser) {
          void saveOrderToFirestore(firebaseUser.uid, placed).catch(() => {});
        }
      }
      if (Array.isArray(payload.regularBrands)) {
        setRegularBrands(payload.regularBrands);
      }
      if (payload.actionLabel) {
        showToast(payload.actionLabel);
      }
    },
    [firebaseUser, showToast]
  );

  const clearVoiceHistory = useCallback(() => {
    setVoiceMessages([
      {
        id: `welcome_${Date.now()}`,
        role: 'assistant',
        text: 'Conversation reset. Ask for any item like "2 kgs of tomatoes" to check quality and price, then tell me to add it to your cart.',
        timestamp: Date.now(),
        language: voiceLanguage,
        backendConfirmed: true,
      },
    ]);
    setVoiceError(null);
    setVoiceState('idle');
  }, [voiceLanguage]);

  const value: StoreContextValue = {
    personas: CUSTOMER_PERSONAS,
    activePersonaId,
    switchPersona,
    effectiveUserId,
    customerName,
    customerEmail,
    customerBadge,
    customerLocation,
    setCustomerLocation,
    firebaseUser,
    authLoading,
    handleGoogleSignIn,
    handleSignOut,
    shoppingMode,
    setShoppingMode,
    cart,
    cartSummary,
    cartCount,
    addToCart,
    addMultipleToCart,
    removeFromCart,
    updateQuantity,
    clearCart,
    lastCartUndo,
    undoLastCartAction,
    saveForLater,
    saveItemForLater,
    moveSavedToCart,
    removeSavedForLater,
    orders,
    placeOrder,
    reorder,
    behaviourProfile,
    refreshSession,
    refreshRecommendations,
    recommendedForYou,
    favouriteCategoryShelves,
    advancedBasketSuggestions,
    buyAgainSuggestions,
    newProductDiscovery,
    onboardingSkipped,
    skipOnboarding,
    feedbackRecords,
    submitFeedback,
    reverseFeedbackExclusion,
    explanationModalItem,
    openExplanationModal,
    closeExplanationModal,
    groups,
    activeGroupId,
    setActiveGroupId,
    activeGroup,
    activeGroupRecs,
    sharedCartSummary,
    createGroup,
    updateGroupSettings,
    addGroupMember,
    toggleMemberConsent,
    updateMemberWeight,
    removeGroupMember,
    mutateSharedCart,
    wishlist,
    toggleWishlist,
    recentlyViewed,
    recordView,
    recordRecommendationClick,
    dismissRecommendation,
    hideProduct,
    resetHiddenProducts,
    prefs,
    updatePrefs,
    toggleFavouriteCategory,
    coldStartAisles,
    toggleColdStartAisle,
    hybridRecommendations,
    basketSuggestions,
    interactions,
    privacyConsent,
    updatePrivacyConsent,
    clearPersonalActivityData,
    visualSearchOpen,
    setVisualSearchOpen,
    notifications,
    unreadCount,
    markAllNotificationsRead,
    voiceOpen,
    setVoiceOpen,
    voiceLanguage,
    setVoiceLanguage,
    voiceState,
    setVoiceState,
    voiceError,
    setVoiceError,
    voiceMessages,
    regularBrands,
    sendVoiceCommand,
    appendVoiceMessage,
    applyLiveCartSync,
    clearVoiceHistory,
    toast,
    showToast,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
};

export const useStore = () => {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within StoreProvider');
  return ctx;
};
