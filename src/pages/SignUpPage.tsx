import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BOOTSTRAPPED_ADMIN_EMAIL, PHARMACY_DEPARTMENTS } from '../lib/validation';
import type { UserRole } from '../types/pharmacy';

const VIALS_IMAGE = '/src/assets/images/cold_chain_vials_1796449644063.jpg';

export function SignUpPage() {
  const {
    firebaseUser,
    profile,
    authReady,
    profileLoading,
    signInWithGoogle,
    completeRegistration,
    signOut,
  } = useAuth();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [department, setDepartment] = useState(PHARMACY_DEPARTMENTS[0]);
  const [requestedRole, setRequestedRole] = useState<UserRole>('staff');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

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
    if (firebaseUser && profile) {
      navigate('/', { replace: true });
    }
  }, [authReady, profileLoading, firebaseUser, profile, navigate]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (displayName.trim().length < 2) {
      setErrorMsg('Please enter your full name (at least 2 characters).');
      return;
    }
    if (licenseNumber.trim().length < 2) {
      setErrorMsg('Please enter your pharmacist or technician license/staff ID.');
      return;
    }

    setSubmitting(true);
    try {
      let currentUser = firebaseUser;
      if (!currentUser) {
        currentUser = await signInWithGoogle();
      }
      await completeRegistration(
        {
          displayName: displayName.trim(),
          licenseNumber: licenseNumber.trim(),
          department,
          requestedRole,
        },
        currentUser
      );
      navigate('/', { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete registration.';
      if (msg.includes('popup-closed-by-user')) {
        setErrorMsg('Google sign-in window was closed before finishing registration.');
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
            {firebaseUser ? (
              <button
                type="button"
                onClick={() => void signOut()}
                className="text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Switch account
              </button>
            ) : (
              <Link
                to="/login"
                className="text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Sign in
              </Link>
            )}
          </div>
        </header>

        <main className="my-auto py-10 max-w-md w-full mx-auto lg:mx-0">
          <p className="text-xs font-medium text-teal-700 tracking-wide mb-3">
            Personnel Onboarding
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 text-balance mb-3">
            {firebaseUser ? 'Complete your pharmacy profile' : 'Register pharmacy account'}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed mb-6">
            {firebaseUser
              ? `Signed in as ${firebaseUser.email}. Confirm your dispensary credentials to activate access.`
              : 'Create a staff or administrator request profile verified with your Google account.'}
          </p>

          {errorMsg && (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label
                htmlFor="signup-name"
                className="block text-sm font-medium text-slate-800 mb-1.5"
              >
                Full name
              </label>
              <input
                id="signup-name"
                type="text"
                required
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Dr. Elena Vance"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="signup-license"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
                >
                  License / Staff ID
                </label>
                <input
                  id="signup-license"
                  type="text"
                  required
                  maxLength={40}
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  placeholder="RPH-40928"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                />
              </div>
              <div>
                <label
                  htmlFor="signup-dept"
                  className="block text-sm font-medium text-slate-800 mb-1.5"
                >
                  Department
                </label>
                <select
                  id="signup-dept"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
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
              <span className="block text-sm font-medium text-slate-800 mb-2">
                Requested access role
              </span>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setRequestedRole('staff')}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-lg border text-sm font-medium transition-colors ${
                    requestedRole === 'staff'
                      ? 'border-teal-700 bg-teal-50 text-teal-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <span>Pharmacy Staff</span>
                  {requestedRole === 'staff' && <Check className="w-4 h-4 text-teal-700" />}
                </button>
                <button
                  type="button"
                  onClick={() => setRequestedRole('admin')}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-lg border text-sm font-medium transition-colors ${
                    requestedRole === 'admin'
                      ? 'border-teal-700 bg-teal-50 text-teal-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <span>Administrator</span>
                  {requestedRole === 'admin' && <Check className="w-4 h-4 text-teal-700" />}
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-500 leading-relaxed">
                New accounts activate immediately with Pharmacy Staff dispensing access. Administrator elevation is granted by an existing Administrator.
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting || !authReady}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              <span>
                {submitting
                  ? 'Saving profile...'
                  : firebaseUser
                    ? 'Complete registration'
                    : 'Sign up with Google'}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </form>

          {!firebaseUser && (
            <p className="mt-6 text-sm text-slate-600">
              Already have an account?{' '}
              <Link
                to="/login"
                className="font-medium text-teal-700 hover:text-teal-800 underline underline-offset-4"
              >
                Sign in here
              </Link>
            </p>
          )}
        </main>

        <footer className="text-xs text-slate-500 flex items-center justify-between gap-4">
          <span>Veridian Rx Clinical Inventory</span>
          <span>Audit-compliant onboarding</span>
        </footer>
      </div>

      <div className="hidden lg:block relative bg-slate-900 overflow-hidden">
        {!imgFailed ? (
          <img
            src={VIALS_IMAGE}
            alt="Sterile pharmaceutical vials and sealed medication packaging on stainless surface"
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
            Role-Segmented Governance
          </p>
          <p className="text-2xl font-semibold font-display leading-snug max-w-lg text-balance">
            Separating frontline dispensing workflows from master formulary and procurement approvals.
          </p>
        </div>
      </div>
    </div>
  );
}
