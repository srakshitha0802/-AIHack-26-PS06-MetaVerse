import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  LogIn,
  LogOut,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ open, onClose, onSuccess }) => {
  const {
    firebaseUser,
    authLoading,
    handleGoogleSignIn,
    handleSignOut,
    personas,
    activePersonaId,
    switchPersona,
    customerName,
    customerEmail,
  } = useStore();

  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setAuthError(null);
    }
  }, [open]);

  if (!open) return null;

  const onGoogleClick = async () => {
    setSubmitting(true);
    setAuthError(null);
    try {
      const result = await handleGoogleSignIn();
      if (result.redirected) {
        return;
      }
      if (result.ok) {
        onSuccess?.();
        onClose();
      } else if (!result.cancelled) {
        setAuthError(result.error || 'Google sign-in could not be completed.');
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in could not be completed.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const onSignOutClick = async () => {
    setSubmitting(true);
    try {
      await handleSignOut();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white border border-border-subtle rounded-3xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b border-border-subtle flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-fresh-green">FreshCart Account</p>
            <h2
              id="auth-modal-title"
              className="font-heading font-bold text-xl text-text-primary mt-0.5"
            >
              {firebaseUser ? 'Your Signed-In Account' : 'Sign in to FreshCart AI'}
            </h2>
            <p className="text-xs text-text-muted mt-1 leading-relaxed">
              {firebaseUser
                ? 'Your cart, saved preferences, and orders sync securely to your cloud profile.'
                : 'Sign in with Google to save your personal basket, order history, and tailored picks across sessions.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="p-1.5 rounded-xl text-text-muted hover:text-text-primary hover:bg-bg-light transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {firebaseUser ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-soft-mint/60 border border-fresh-green/20 flex items-center gap-3.5">
                {firebaseUser.photoURL ? (
                  <img
                    src={firebaseUser.photoURL}
                    alt={customerName}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border border-white shadow-xs shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-fresh-green text-white flex items-center justify-center font-heading font-bold text-base shrink-0">
                    {customerName.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-heading font-bold text-sm text-text-primary truncate flex items-center gap-1.5">
                    {customerName}
                    <CheckCircle2 className="w-3.5 h-3.5 text-fresh-green shrink-0" />
                  </p>
                  <p className="text-xs text-text-muted truncate">{customerEmail}</p>
                  <p className="text-[11px] text-fresh-green font-medium mt-0.5">
                    Verified Google Account · Cloud Sync Active
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting || authLoading}
                onClick={() => void onSignOutClick()}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 font-heading font-bold text-sm transition-colors disabled:opacity-50 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                {submitting ? 'Signing out...' : 'Sign Out'}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <button
                type="button"
                disabled={submitting || authLoading}
                onClick={() => void onGoogleClick()}
                className="w-full flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl bg-fresh-green hover:bg-fresh-green-dark text-white font-heading font-bold text-sm shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                {submitting ? 'Opening Google Sign-In...' : 'Continue with Google'}
              </button>

              {authError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{authError}</span>
                </div>
              )}

              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-bg-light border border-border-subtle text-xs text-text-muted">
                <ShieldCheck className="w-4 h-4 text-fresh-green shrink-0 mt-0.5" />
                <span>
                  Secured with Firebase Authentication. Your personal cart and order history remain
                  strictly private unless you explicitly opt in to a Friends group.
                </span>
              </div>

              {/* Clearly separated Guest / Demo Preview Profiles */}
              <div className="pt-3 border-t border-border-subtle space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-text-primary flex items-center gap-1.5">
                    <UserIcon className="w-3.5 h-3.5 text-fresh-green" />
                    Or preview as a sample shopper
                  </p>
                  <span className="text-[11px] text-text-muted">Guest mode</span>
                </div>
                <div className="space-y-1.5">
                  {personas.map((persona) => {
                    const selected = activePersonaId === persona.id;
                    return (
                      <button
                        key={persona.id}
                        type="button"
                        onClick={() => {
                          switchPersona(persona.id);
                          onSuccess?.();
                          onClose();
                        }}
                        className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          selected
                            ? 'bg-soft-mint/70 border-fresh-green/40 text-text-primary'
                            : 'bg-white border-border-subtle hover:border-fresh-green/40 text-text-primary'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{persona.name}</p>
                          <p className="text-[11px] text-text-muted truncate">{persona.badge}</p>
                        </div>
                        {selected && (
                          <span className="text-[11px] font-semibold text-fresh-green shrink-0">
                            Active
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <p className="text-[11px] text-text-muted flex items-center justify-center gap-1.5 pt-1">
            <Lock className="w-3 h-3 text-fresh-green" />
            End-to-end encrypted sign-in · DPDP privacy controls included
          </p>
        </div>
      </div>
    </div>
  );
};
