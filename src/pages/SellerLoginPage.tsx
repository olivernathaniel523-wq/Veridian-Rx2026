import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, ShoppingBag } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBranding } from '../context/BrandingContext';

function friendlyError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password') || raw.includes('auth/user-not-found')) {
    return 'Invalid email or password. Ask your administrator for your seller account.';
  }
  if (raw.includes('auth/too-many-requests')) {
    return 'Too many attempts. Please wait a moment before trying again.';
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'Email & password sign-in is not enabled for this workspace yet.';
  }
  return raw;
}

export function SellerLoginPage() {
  const { firebaseUser, profile, isAdmin, authReady, profileLoading, signInWithEmail, signOut } =
    useAuth();
  const { pharmacyName } = useBranding();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const adminSignedIn = Boolean(firebaseUser && profile && isAdmin);

  useEffect(() => {
    if (!authReady || profileLoading) return;
    if (firebaseUser && firebaseUser.emailVerified && profile && !isAdmin) {
      navigate('/', { replace: true });
    }
  }, [authReady, profileLoading, firebaseUser, profile, isAdmin, navigate]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg('Enter your seller email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const user = await signInWithEmail(email, password);
      if (!user.emailVerified) {
        // The main login page owns the email verification step.
        navigate('/login', { replace: true });
      }
    } catch (err) {
      setErrorMsg(friendlyError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col px-6 py-6 sm:px-10">
      <header className="flex items-center justify-between gap-6">
        <span className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap">
          {pharmacyName}
        </span>
        <Link
          to="/login"
          className="text-sm font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap"
        >
          Admin login
        </Link>
      </header>

      <main className="my-auto py-8 w-full max-w-[440px] mx-auto">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-5">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
              Seller login
            </h1>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Sign in to the POS counter to dispense and check out. Seller accounts are
              created by your administrator.
            </p>
          </div>

          {adminSignedIn && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 space-y-2">
              <p>You are signed in as an administrator. Sign out to use a seller account.</p>
              <button
                type="button"
                onClick={() => void signOut()}
                className="font-medium underline underline-offset-4"
              >
                Sign out
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {errorMsg}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div>
              <label htmlFor="seller-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Seller email
              </label>
              <input
                id="seller-email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="seller-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="seller-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-10 text-sm focus:border-emerald-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors disabled:opacity-60"
            >
              {submitting ? 'Signing in...' : 'Sign in to POS'}
              {!submitting && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
