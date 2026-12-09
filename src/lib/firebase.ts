import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  CartItem,
  ColdStartAisle,
  InteractionEventType,
  Order,
  PersonalisationPrefs,
} from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup connectivity validation per Firebase skill
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export interface GoogleSignInOutcome {
  user: User | null;
  redirected: boolean;
}

export class FirebaseAuthUiError extends Error {
  code: string;
  isCancellation: boolean;

  constructor(message: string, code: string, isCancellation = false) {
    super(message);
    this.name = 'FirebaseAuthUiError';
    this.code = code;
    this.isCancellation = isCancellation;
  }
}

export function formatFirebaseAuthError(error: unknown): FirebaseAuthUiError {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error || '');
  const hostname = typeof window !== 'undefined' ? window.location.hostname : 'this domain';

  switch (code) {
    case 'auth/unauthorized-domain':
      return new FirebaseAuthUiError(
        `Domain "${hostname}" is not authorized in Firebase Authentication. Add "${hostname}" under Firebase Console → Authentication → Settings → Authorized domains (project: ${firebaseConfig.projectId}).`,
        code
      );
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return new FirebaseAuthUiError('Google sign-in popup was closed before completing.', code, true);
    case 'auth/popup-blocked':
      return new FirebaseAuthUiError(
        'Sign-in popup was blocked by your browser. Please allow popups or retry to continue.',
        code
      );
    case 'auth/operation-not-allowed':
      return new FirebaseAuthUiError(
        'Google Sign-In provider is not enabled in Firebase Authentication.',
        code
      );
    case 'auth/network-request-failed':
      return new FirebaseAuthUiError(
        'Network error connecting to Firebase/Google Auth. Please check your connection or disable tracker blockers.',
        code
      );
    case 'auth/invalid-api-key':
      return new FirebaseAuthUiError('Firebase API key configuration is invalid.', code);
    default:
      return new FirebaseAuthUiError(
        rawMessage || 'Google sign-in could not be completed. Please try again.',
        code || 'auth/unknown'
      );
  }
}

export async function signInWithGoogle(): Promise<GoogleSignInOutcome> {
  try {
    await setPersistence(auth, browserLocalPersistence).catch(() => {});
    const cred = await signInWithPopup(auth, googleProvider);
    return { user: cred.user, redirected: false };
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';

    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      try {
        await signInWithRedirect(auth, googleProvider);
        return { user: null, redirected: true };
      } catch (redirectError) {
        throw formatFirebaseAuthError(redirectError);
      }
    }

    throw formatFirebaseAuthError(error);
  }
}

export async function consumeGoogleRedirectResult(): Promise<User | null> {
  try {
    const cred = await getRedirectResult(auth);
    return cred?.user || null;
  } catch (error) {
    throw formatFirebaseAuthError(error);
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function syncUserProfileToFirestore(
  user: User,
  profile: {
    deliveryLocation: string;
    prefs: PersonalisationPrefs;
    coldStartAisles: ColdStartAisle[];
  }
) {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const baseData = {
      uid: user.uid,
      displayName: (user.displayName || 'FreshCart Shopper').slice(0, 100),
      email: (user.email || '').slice(0, 200),
      deliveryLocation: profile.deliveryLocation.slice(0, 120),
      preferredLanguage: profile.prefs.preferredLanguage,
      collaborativeFiltering: profile.prefs.collaborativeFiltering,
      prioritiseOrganic: profile.prefs.prioritiseOrganic,
      showAiExplanations: profile.prefs.showAiExplanations,
      hybridCfWeight: Math.max(0, Math.min(100, profile.prefs.hybridCfWeight)),
      favouriteCategories: profile.prefs.favouriteCategories.slice(0, 12),
      coldStartAisles: profile.coldStartAisles.slice(0, 12),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        ...baseData,
        createdAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, baseData, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncCartItemToFirestore(userId: string, item: CartItem) {
  const path = `users/${userId}/cart/${item.productId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'cart', item.productId), {
      userId,
      productId: item.productId,
      quantity: Math.max(1, Math.min(50, Math.floor(item.quantity))),
      source: item.source || 'standard',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCartItemFromFirestore(userId: string, productId: string) {
  const path = `users/${userId}/cart/${productId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'cart', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadUserCartFromFirestore(userId: string): Promise<CartItem[]> {
  const path = `users/${userId}/cart`;
  try {
    const q = query(
      collection(db, 'users', userId, 'cart'),
      where('userId', '==', userId),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        productId: String(data.productId),
        quantity: Number(data.quantity) || 1,
        source: data.source || 'standard',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveOrderToFirestore(userId: string, order: Order) {
  const safeId = order.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const path = `users/${userId}/orders/${safeId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'orders', safeId), {
      orderCode: order.id.slice(0, 32),
      userId,
      status: 'Confirmed',
      subtotal: order.subtotal,
      discount: order.discount,
      deliveryFee: order.deliveryFee,
      total: order.total,
      itemCount: Math.max(1, order.items.reduce((s, i) => s + i.quantity, 0)),
      summaryText: order.items
        .map((i) => `${i.quantity}x ${i.name}`)
        .join(', ')
        .slice(0, 400),
      deliveryLocation: (order.deliveryLocation || 'Bengaluru, 560038').slice(0, 120),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function logInteractionToFirestore(
  userId: string,
  eventType: InteractionEventType,
  productId?: string,
  category?: string,
  detail?: string
) {
  const id = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${userId}/interactions/${id}`;
  try {
    const payload: Record<string, unknown> = {
      userId,
      eventType,
      createdAt: serverTimestamp(),
    };
    if (productId) payload.productId = productId.slice(0, 64);
    if (category) payload.category = category.slice(0, 64);
    if (detail) payload.detail = detail.slice(0, 240);
    await setDoc(doc(db, 'users', userId, 'interactions', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function logVoiceSessionToFirestore(
  userId: string,
  entry: {
    language: string;
    transcript: string;
    reply: string;
    toolsCalled: string[];
  }
) {
  const id = `vs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${userId}/voiceSessions/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'voiceSessions', id), {
      userId,
      language: entry.language.slice(0, 16),
      transcript: entry.transcript.slice(0, 500),
      reply: entry.reply.slice(0, 1000),
      toolsCalled: entry.toolsCalled.slice(0, 12),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveRecommendationFeedbackToFirestore(
  userId: string,
  productId: string,
  feedbackType: string,
  reversed = false
) {
  const safeId = `fb_${productId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const path = `users/${userId}/feedback/${safeId}`;
  try {
    const ref = doc(db, 'users', userId, 'feedback', safeId);
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        userId,
        productId,
        feedbackType,
        reversed,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          feedbackType,
          reversed,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
