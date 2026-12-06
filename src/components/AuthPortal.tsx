import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  MailCheck,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBranding } from '../context/BrandingContext';
import { BOOTSTRAPPED_ADMIN_EMAIL, PHARMACY_DEPARTMENTS } from '../lib/validation';
import type { UserRole } from '../types/pharmacy';

const HERO_IMAGE = '/src/assets/images/pharmacy_dispensary_hero_1796449644143.jpg';
const VIALS_IMAGE = '/src/assets/images/cold_chain_vials_1796449644063.jpg';

interface AuthPortalProps {
  initialMode: 'login' | 'signup';
}

function mapFirebaseAuthError(err: unknown): { message: string; isProviderDisabled: boolean } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('auth/operation-not-allowed')) {
    return {
      isProviderDisabled: true,
      message:
        'Email & Password authentication is not enabled yet in Firebase Console. Enable it under Authentication -> Sign-in method, or use Continue with Google below.',
    };
  }
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password')) {
    return { isProviderDisabled: false, message: 'Invalid email or password. Please check your credentials.' };
  }
  if (raw.includes('auth/user-not-found')) {
    return { isProviderDisabled: false, message: 'No account found with that email. Switch to Sign Up to register.' };
  }
  if (raw.includes('auth/email-already-in-use')) {
    return { isProviderDisabled: false, message: 'An account with this email already exists. Switch to Log In to sign in.' };
  }
  if (raw.includes('auth/weak-password')) {
    return { isProviderDisabled: false, message: 'Password must be at least 6 characters long.' };
  }
  if (raw.includes('auth/too-many-requests')) {
    return { isProviderDisabled: false, message: 'Too many attempts. Please wait a moment before trying again.' };
  }
  if (raw.includes('popup-closed-by-user')) {
    return { isProviderDisabled: false, message: 'Google sign-in window was closed before completing authentication.' };
  }
  if (raw.includes('popup-blocked')) {
    return { isProviderDisabled: false, message: 'Browser blocked the sign-in popup. Allow popups for this site and try again.' };
  }
  return { isProviderDisabled: false, message: raw };
}

export function AuthPortal({ initialMode }: AuthPortalProps) {
  const {
    firebaseUser,
    profile,
    authReady,
    profileLoading,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    resendVerificationEmail,
    sendPasswordResetToEmail,
    refreshVerificationStatus,
    completeRegistration,
    signOut,
  } = useAuth();
  const { pharmacyName } = useBranding();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [department, setDepartment] = useState(PHARMACY_DEPARTMENTS[0]);
  const [requestedRole, setRequestedRole] = useState<UserRole>('staff');

  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [recovery, setRecovery] = useState<null | 'password' | 'email'>(null);
  const [resetBusy, setResetBusy] = useState(false);

  async function handlePasswordReset(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim()) {
      setErrorMsg('Enter the work email for your account.');
      return;
    }
    setResetBusy(true);
    try {
      await sendPasswordResetToEmail(email);
      setInfoMsg('If an account exists for that email, a password reset link is on its way. Check your inbox and spam folder.');
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.includes('auth/user-not-found')) {
        setInfoMsg('If an account exists for that email, a password reset link is on its way. Check your inbox and spam folder.');
      } else if (raw.includes('auth/invalid-email')) {
        setErrorMsg('That email address looks invalid.');
      } else {
        setErrorMsg(mapFirebaseAuthError(err).message);
      }
    } finally {
      setResetBusy(false);
    }
  }

  function openRecovery(next: null | 'password' | 'email') {
    setRecovery(next);
    setErrorMsg(null);
    setInfoMsg(null);
  }

  useEffect(() => {
    setMode(initialMode);
    setErrorMsg(null);
    setInfoMsg(null);
  }, [initialMode]);

  useEffect(() => {
    if (firebaseUser?.displayName && !displayName) {
      setDisplayName(firebaseUser.displayName);
    }
    if (
      firebaseUser?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
    ) {
      setRequestedRole('admin');
    }
  }, [firebaseUser, displayName]);

  useEffect(() => {
    if (!authReady || profileLoading) return;
    if (firebaseUser && firebaseUser.emailVerified && profile) {
      navigate('/', { replace: true });
    } else if (firebaseUser && firebaseUser.emailVerified && !profile && mode === 'login') {
      setMode('signup');
    }
  }, [authReady, profileLoading, firebaseUser, profile, mode, navigate]);

  function switchMode(next: 'login' | 'signup') {
    setMode(next);
    setErrorMsg(null);
    setInfoMsg(null);
    navigate(next === 'login' ? '/login' : '/signup', { replace: true });
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    // Case 1: User already authenticated via Google and just finishing their profile
    if (firebaseUser && firebaseUser.emailVerified && !profile) {
      if (displayName.trim().length < 2) {
        setErrorMsg('Please enter your full name (at least 2 characters).');
        return;
      }
      if (licenseNumber.trim().length < 2) {
        setErrorMsg('Please enter your pharmacist or staff ID.');
        return;
      }
      setSubmitting(true);
      try {
        await completeRegistration({
          displayName: displayName.trim(),
          department,
          licenseNumber: licenseNumber.trim(),
          requestedRole,
        });
        navigate('/', { replace: true });
      } catch (err) {
        setErrorMsg(mapFirebaseAuthError(err).message);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Case 2: Standard Email & Password Log In or Sign Up
    if (!email.trim() || !password) {
      setErrorMsg('Please enter both your email address and password.');
      return;
    }

    if (mode === 'signup') {
      if (displayName.trim().length < 2) {
        setErrorMsg('Please enter your full name (at least 2 characters).');
        return;
      }
      if (licenseNumber.trim().length < 2) {
        setErrorMsg('Please enter your pharmacist or staff license ID.');
        return;
      }
      if (password.length < 6) {
        setErrorMsg('Password must be at least 6 characters long.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const user = await signInWithEmail(email, password);
        if (!user.emailVerified) {
          setInfoMsg('Please verify your email address before entering the workspace.');
        }
      } else {
        await signUpWithEmail(email, password, {
          displayName: displayName.trim(),
          department,
          licenseNumber: licenseNumber.trim(),
          requestedRole,
        });
        setInfoMsg('Verification link sent. Confirm your email to activate your account.');
      }
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleAuth() {
    setErrorMsg(null);
    setInfoMsg(null);
    setGoogleBusy(true);
    try {
      const user = await signInWithGoogle();
      if (mode === 'signup' && displayName.trim().length >= 2 && licenseNumber.trim().length >= 2) {
        await completeRegistration(
          {
            displayName: displayName.trim(),
            department,
            licenseNumber: licenseNumber.trim(),
            requestedRole,
          },
          user
        );
        navigate('/', { replace: true });
      }
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err).message);
    } finally {
      setGoogleBusy(false);
    }
  }

  async function handleVerifyCheck() {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const verified = await refreshVerificationStatus();
      if (!verified) {
        setErrorMsg('Email is not verified yet. Check your inbox and click the verification link.');
      }
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    setErrorMsg(null);
    setResendBusy(true);
    try {
      await resendVerificationEmail();
      setInfoMsg('A fresh verification link has been sent to your email.');
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err).message);
    } finally {
      setResendBusy(false);
    }
  }

  const awaitingEmailVerification = Boolean(firebaseUser && !firebaseUser.emailVerified);
  const finishingProfile = Boolean(firebaseUser && firebaseUser.emailVerified && !profile);
  const activeVisual = mode === 'login' ? HERO_IMAGE : VIALS_IMAGE;

  return (
    <div className="min-h-screen lg:h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-12 items-stretch overflow-x-hidden">
      {/* Left Auth Column */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-between px-6 py-6 sm:px-10 lg:px-12 xl:px-14 bg-slate-50 overflow-y-auto">
        <header className="flex items-center justify-between gap-6">
          <Link
            to="/login"
            className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0"
          >
            {pharmacyName}
          </Link>
          <nav className="flex items-center gap-5 text-sm font-medium">
            <Link
              to="/login"
              onClick={() => switchMode('login')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                mode === 'login'
                  ? 'text-teal-700'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Log in
            </Link>
            <Link
              to="/signup"
              onClick={() => switchMode('signup')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                mode === 'signup'
                  ? 'text-teal-700'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Sign up
            </Link>
            <Link
              to="/seller-login"
              className="whitespace-nowrap shrink-0 text-slate-500 hover:text-slate-900 transition-colors"
            >
              Seller login
            </Link>
          </nav>
        </header>

        <main className="my-auto py-8 w-full max-w-[440px] mx-auto">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs">
            {awaitingEmailVerification ? (
              <div className="space-y-5">
                <div className="w-10 h-10 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center">
                  <MailCheck className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
                    Verify your email
                  </h1>
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                    We sent a confirmation link to{' '}
                    <span className="font-medium text-slate-900">
                      {firebaseUser?.email}
                    </span>
                    . Verify your email to activate role-based inventory access.
                  </p>
                </div>

                {errorMsg && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                    {errorMsg}
                  </div>
                )}
                {infoMsg && (
                  <div className="rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900">
                    {infoMsg}
                  </div>
                )}

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleVerifyCheck()}
                    className="w-full py-2.5 px-4 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60"
                  >
                    {submitting ? 'Checking status...' : "I've verified my email"}
                  </button>
                  <button
                    type="button"
                    disabled={resendBusy}
                    onClick={() => void handleResend()}
                    className="w-full py-2.5 px-4 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-60"
                  >
                    {resendBusy ? 'Sending...' : 'Resend verification email'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="w-full py-2 text-xs font-medium text-slate-500 hover:text-slate-900"
                  >
                    Sign out and use another account
                  </button>
                </div>
              </div>
            ) : recovery && !finishingProfile ? (
              <div className="space-y-5">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                    {recovery === 'password' ? 'Reset your password' : 'Find your email'}
                  </h1>
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                    {recovery === 'password'
                      ? 'Enter your work email and we will send a link to choose a new password.'
                      : 'Try these options to work out which email your account uses.'}
                  </p>
                </div>

                {errorMsg && (
                  <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                    {errorMsg}
                  </div>
                )}
                {infoMsg && (
                  <div className="rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900">
                    {infoMsg}
                  </div>
                )}

                {recovery === 'password' ? (
                  <form onSubmit={handlePasswordReset} className="space-y-4">
                    <div>
                      <label htmlFor="recover-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Work email
                      </label>
                      <input
                        id="recover-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="pharmacist@hospital.org"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={resetBusy}
                      className="w-full py-2.5 px-4 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
                    >
                      {resetBusy ? 'Sending...' : 'Send reset link'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openRecovery('email')}
                      className="w-full text-center text-xs font-medium text-slate-500 hover:text-slate-900"
                    >
                      I don't remember my email
                    </button>
                  </form>
                ) : (
                  <ul className="space-y-3 text-sm text-slate-700 leading-relaxed list-disc pl-5">
                    <li>Use Sign in with Google if you registered with a Google account.</li>
                    <li>Search your inbox for the verification email sent when you signed up.</li>
                    <li>Ask a pharmacy administrator to look up the email on your staff profile.</li>
                    <li>
                      Once you recall it,{' '}
                      <button
                        type="button"
                        onClick={() => openRecovery('password')}
                        className="font-medium text-teal-700 hover:underline"
                      >
                        reset your password
                      </button>
                      .
                    </li>
                  </ul>
                )}

                <button
                  type="button"
                  onClick={() => openRecovery(null)}
                  className="w-full py-2 text-xs font-medium text-slate-500 hover:text-slate-900"
                >
                  Back to sign in
                </button>
              </div>
            ) : (
              <>
                {!finishingProfile && (
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-6">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className={`py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        mode === 'login'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Log In
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className={`py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        mode === 'signup'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Sign Up
                    </button>
                  </div>
                )}

                <div className="mb-6">
                  <h1 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance">
                    {finishingProfile
                      ? 'Complete pharmacy onboarding'
                      : mode === 'login'
                        ? 'Sign in to workspace'
                        : 'Create pharmacy account'}
                  </h1>
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                    {finishingProfile
                      ? `Authenticated as ${firebaseUser?.email}. Add your license details to enter.`
                      : mode === 'login'
                        ? 'Access live formulary stock, batch expirations, and dispensing logs.'
                        : 'Register your credentials for staff dispensing or administrator access.'}
                  </p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 leading-relaxed"
                  >
                    {errorMsg}
                  </div>
                )}

                {infoMsg && (
                  <div className="mb-4 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900 leading-relaxed">
                    {infoMsg}
                  </div>
                )}

                <form onSubmit={handleEmailSubmit} className="space-y-4">
                  {(mode === 'signup' || finishingProfile) && (
                    <>
                      <div>
                        <label
                          htmlFor="auth-name"
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Full name
                        </label>
                        <input
                          id="auth-name"
                          type="text"
                          required
                          maxLength={80}
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Dr. Elena Vance"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="auth-license"
                            className="block text-xs font-medium text-slate-700 mb-1.5"
                          >
                            License / Staff ID
                          </label>
                          <input
                            id="auth-license"
                            type="text"
                            required
                            maxLength={40}
                            value={licenseNumber}
                            onChange={(e) => setLicenseNumber(e.target.value)}
                            placeholder="RPH-40928"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="auth-dept"
                            className="block text-xs font-medium text-slate-700 mb-1.5"
                          >
                            Department
                          </label>
                          <select
                            id="auth-dept"
                            value={department}
                            onChange={(e) => setDepartment(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                          >
                            {PHARMACY_DEPARTMENTS.map((dept) => (
                              <option key={dept} value={dept}>
                                {dept}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <span className="block text-xs font-medium text-slate-700 mb-1.5">
                          Role request
                        </span>
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => setRequestedRole('staff')}
                            className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                              requestedRole === 'staff'
                                ? 'border-teal-700 bg-teal-50 text-teal-900'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                            }`}
                          >
                            <span>Pharmacy Staff</span>
                            {requestedRole === 'staff' && (
                              <Check className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setRequestedRole('admin')}
                            className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                              requestedRole === 'admin'
                                ? 'border-teal-700 bg-teal-50 text-teal-900'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                            }`}
                          >
                            <span>Administrator</span>
                            {requestedRole === 'admin' && (
                              <Check className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                            )}
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  {!finishingProfile && (
                    <>
                      <div>
                        <label
                          htmlFor="auth-email"
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Work email
                        </label>
                        <input
                          id="auth-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="pharmacist@hospital.org"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="auth-password"
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Password
                        </label>
                        <div className="relative">
                          <input
                            id="auth-password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={6}
                            autoComplete={
                              mode === 'login' ? 'current-password' : 'new-password'
                            }
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••"
                            className="w-full rounded-lg border border-slate-300 bg-white pl-3.5 pr-10 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                          >
                            {showPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        {mode === 'login' && (
                          <div className="mt-2 flex items-center justify-between text-xs">
                            <button
                              type="button"
                              onClick={() => openRecovery('email')}
                              className="font-medium text-slate-500 hover:text-teal-700"
                            >
                              Forgot email?
                            </button>
                            <button
                              type="button"
                              onClick={() => openRecovery('password')}
                              className="font-medium text-teal-700 hover:underline"
                            >
                              Forgot password?
                            </button>
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || !authReady}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                  >
                    <span>
                      {submitting
                        ? 'Processing...'
                        : finishingProfile
                          ? 'Complete registration'
                          : mode === 'login'
                            ? 'Sign in'
                            : 'Create account'}
                    </span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                </form>

                {!finishingProfile ? (
                  <>
                    <div className="relative my-5">
                      <div className="absolute inset-0 flex items-center">
                        <div className="w-full border-t border-slate-200" />
                      </div>
                      <div className="relative flex justify-center text-xs">
                        <span className="bg-white px-3 text-slate-400">
                          or continue with SSO
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={googleBusy || !authReady}
                      onClick={() => void handleGoogleAuth()}
                      className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60 transition-colors"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                        />
                      </svg>
                      <span>
                        {googleBusy
                          ? 'Connecting...'
                          : mode === 'login'
                            ? 'Sign in with Google'
                            : 'Sign up with Google'}
                      </span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="mt-4 w-full text-center text-xs font-medium text-slate-500 hover:text-slate-900"
                  >
                    Switch Google account
                  </button>
                )}

                <div className="mt-6 pt-5 border-t border-slate-200 space-y-2 text-xs text-slate-600">
                  <div className="flex items-start gap-2">
                    <UserCheck className="w-3.5 h-3.5 text-teal-700 mt-0.5 shrink-0" />
                    <span>
                      <strong className="font-medium text-slate-800">Staff:</strong>{' '}
                      Dispense medications, monitor batch expirations, and submit restock requests.
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-700 mt-0.5 shrink-0" />
                    <span>
                      <strong className="font-medium text-slate-800">Administrator:</strong>{' '}
                      Full formulary control, shipment receiving, audit export, and role approvals.
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>
        </main>

        <footer className="text-xs text-slate-500 flex items-center justify-between gap-4">
          <span>{pharmacyName} Pharmacy Management</span>
          <span>Encrypted clinical session</span>
        </footer>
      </div>

      {/* Right Editorial Visual Column */}
      <div className="hidden lg:block lg:col-span-6 xl:col-span-7 relative bg-slate-900 overflow-hidden">
        {!imgFailed ? (
          <img
            src={activeVisual}
            alt="Modern clinical hospital pharmacy dispensary and sterile medication storage"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-slate-800 via-teal-950 to-slate-900" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-slate-950/15" />

        <div className="absolute inset-x-0 bottom-0 p-10 xl:p-14 text-white">
          <p className="text-xs font-medium text-teal-300 mb-2">
            Hospital Dispensary & Cold-Chain Control
          </p>
          <h2 className="text-2xl xl:text-3xl font-semibold font-display leading-snug max-w-xl text-balance mb-8">
            Precision inventory tracking built for regulated clinical pharmacy teams.
          </h2>

          <div className="grid grid-cols-3 gap-6 pt-6 border-t border-white/20 max-w-2xl">
            <div>
              <p className="text-sm font-medium text-white">NDC & Lot Tracking</p>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                90-day expiry warnings and cold-vault monitoring.
              </p>
            </div>
            <div>
              <p className="text-sm font-medium text-white">Role Governance</p>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Dedicated Staff dispensing and Admin catalog rules.
              </p>
            </div>
            <div>
              <p className="text-sm font-medium text-white">Immutable Audit</p>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Every stock movement signed and exportable to CSV.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
