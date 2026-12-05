import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const HERO_IMAGE = '/src/assets/images/pharmacy_dispensary_hero_1796449644143.jpg';

export function LoginPage() {
  const { firebaseUser, profile, authReady, profileLoading, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    if (!authReady || profileLoading) return;
    if (firebaseUser && profile) {
      navigate('/', { replace: true });
    } else if (firebaseUser && !profile) {
      navigate('/signup', { replace: true });
    }
  }, [authReady, profileLoading, firebaseUser, profile, navigate]);

  async function handleGoogleLogin() {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      if (msg.includes('popup-closed-by-user')) {
        setErrorMsg('Sign-in window was closed before completing authentication.');
      } else if (msg.includes('popup-blocked')) {
        setErrorMsg('Browser blocked the sign-in popup. Allow popups for this site and try again.');
      } else {
        setErrorMsg(msg);
      }
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-white grid grid-cols-1 lg:grid-cols-2 items-stretch">
      <div className="flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-16 xl:px-24">
        <header className="flex items-center justify-between gap-8">
          <Link
            to="/login"
            className="text-xl font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0"
          >
            Veridian Rx
          </Link>
          <div className="flex items-center gap-6">
            <Link
              to="/signup"
              className="text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Create account
            </Link>
          </div>
        </header>

        <main className="my-auto py-12 max-w-md w-full mx-auto lg:mx-0">
          <p className="text-xs font-medium text-teal-700 tracking-wide mb-3">
            Pharmacy Operations Portal
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 text-balance mb-3">
            Sign in to inventory workspace
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed mb-8">
            Access live formulary stock counts, batch expiration monitoring, and role-verified dispensing records.
          </p>

          {errorMsg && (
            <div
              role="alert"
              className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={submitting || !authReady}
            onClick={handleGoogleLogin}
            className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            <span>{submitting ? 'Authenticating...' : 'Sign in with Google'}</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>

          <div className="mt-8 pt-8 border-t border-slate-200 space-y-4">
            <p className="text-xs font-medium text-slate-500">
              Role-based access permissions
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-center gap-2 text-sm font-medium text-slate-900 mb-1">
                  <UserCheck className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>Pharmacy Staff</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Dispense medications, check batch expiry dates, and submit restock requests.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-center gap-2 text-sm font-medium text-slate-900 mb-1">
                  <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>Administrator</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Manage drug catalog, receive shipments, audit logs, and approve staff roles.
                </p>
              </div>
            </div>
          </div>

          <p className="mt-8 text-sm text-slate-600">
            New to the dispensary team?{' '}
            <Link
              to="/signup"
              className="font-medium text-teal-700 hover:text-teal-800 underline underline-offset-4"
            >
              Register an account
            </Link>
          </p>
        </main>

        <footer className="text-xs text-slate-500 flex items-center justify-between gap-4">
          <span>Veridian Rx Clinical Inventory</span>
          <span>Encrypted session · Verified identity</span>
        </footer>
      </div>

      <div className="hidden lg:block relative bg-slate-900 overflow-hidden">
        {!imgFailed ? (
          <img
            src={HERO_IMAGE}
            alt="Clinical hospital pharmacy dispensary counter and organized medication shelving"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-slate-800 via-teal-950 to-slate-900" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />
        <div className="absolute bottom-0 inset-x-0 p-12 text-white">
          <p className="text-xs font-medium text-teal-300 mb-2">
            Lot Traceability & Compliance
          </p>
          <p className="text-2xl font-semibold font-display leading-snug max-w-lg text-balance">
            Every dispensing event, cold-chain check, and stock replenishment recorded in one verified ledger.
          </p>
        </div>
      </div>
    </div>
  );
}
