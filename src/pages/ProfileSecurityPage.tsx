import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { TwoFactorConfirmModal } from '../components/TwoFactorConfirmModal';
import { useAuth } from '../context/AuthContext';
import { useBranding } from '../context/BrandingContext';
import { PHARMACY_DEPARTMENTS } from '../lib/validation';
import type { UserRole } from '../types/pharmacy';

function mapSecurityError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('auth/wrong-password') || raw.includes('auth/invalid-credential')) {
    return 'Current password is incorrect. Please check and try again.';
  }
  if (raw.includes('auth/weak-password')) {
    return 'New password must be at least 6 characters long.';
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication -> Sign-in method).';
  }
  if (raw.includes('auth/requires-recent-login')) {
    return 'For your security, please sign out and sign back in before updating sensitive credentials.';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return 'That email address is already linked to another account.';
  }
  return raw;
}

export function ProfileSecurityPage() {
  const {
    firebaseUser,
    profile,
    isAdmin,
    effectiveRole,
    twoFactorEnabled,
    updateOwnProfile,
    changePassword,
    linkPasswordCredential,
    sendPasswordReset,
    requestEmailUpdate,
    sendTwoFactorCode,
    verifyTwoFactorCode,
    disableTwoFactor,
    signOut,
  } = useAuth();
  const { pharmacyName } = useBranding();

  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [department, setDepartment] = useState(
    profile?.department ?? PHARMACY_DEPARTMENTS[0]
  );
  const [licenseNumber, setLicenseNumber] = useState(profile?.licenseNumber ?? '');
  const [requestedRole, setRequestedRole] = useState<UserRole>(
    profile?.requestedRole ?? 'staff'
  );
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null);
  const [passwordErr, setPasswordErr] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [emailConfirmPassword, setEmailConfirmPassword] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailMsg, setEmailMsg] = useState<string | null>(null);
  const [emailErr, setEmailErr] = useState<string | null>(null);

  const [resetBusy, setResetBusy] = useState(false);

  const [twoFaConfirmSendOpen, setTwoFaConfirmSendOpen] = useState(false);
  const [twoFaConfirmDisableOpen, setTwoFaConfirmDisableOpen] = useState(false);
  const [twoFaCodeSent, setTwoFaCodeSent] = useState(false);
  const [twoFaCode, setTwoFaCode] = useState('');
  const [twoFaBusy, setTwoFaBusy] = useState(false);
  const [twoFaMsg, setTwoFaMsg] = useState<string | null>(null);
  const [twoFaErr, setTwoFaErr] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setDepartment(profile.department);
      setLicenseNumber(profile.licenseNumber);
      setRequestedRole(profile.requestedRole);
    }
  }, [profile]);

  const providers = firebaseUser?.providerData.map((p) => p.providerId) ?? [];
  const hasPasswordProvider = providers.includes('password');
  const hasGoogleProvider = providers.includes('google.com');
  const adminMode = isAdmin && effectiveRole === 'admin';

  async function handleProfileSave(e: React.FormEvent) {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);

    if (displayName.trim().length < 2) {
      setProfileErr('Full name must be at least 2 characters.');
      return;
    }
    if (licenseNumber.trim().length < 2) {
      setProfileErr('License / Staff ID must be at least 2 characters.');
      return;
    }

    setProfileBusy(true);
    try {
      await updateOwnProfile({
        displayName: displayName.trim(),
        department,
        licenseNumber: licenseNumber.trim(),
        requestedRole,
      });
      setProfileMsg('Pharmacy profile details updated.');
    } catch (err) {
      setProfileErr(mapSecurityError(err));
    } finally {
      setProfileBusy(false);
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPasswordMsg(null);
    setPasswordErr(null);

    if (newPassword.length < 6) {
      setPasswordErr('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordErr('New password and confirmation do not match.');
      return;
    }

    setPasswordBusy(true);
    try {
      if (hasPasswordProvider) {
        if (!currentPassword) {
          setPasswordErr('Enter your current password to verify your identity.');
          setPasswordBusy(false);
          return;
        }
        await changePassword(currentPassword, newPassword);
        setPasswordMsg('Password updated successfully.');
      } else {
        await linkPasswordCredential(newPassword);
        setPasswordMsg('Password set and linked to your account.');
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordErr(mapSecurityError(err));
    } finally {
      setPasswordBusy(false);
    }
  }

  async function handleSendResetEmail() {
    setPasswordMsg(null);
    setPasswordErr(null);
    setResetBusy(true);
    try {
      await sendPasswordReset();
      setPasswordMsg(
        `Password reset link sent to ${firebaseUser?.email}. Check your inbox.`
      );
    } catch (err) {
      setPasswordErr(mapSecurityError(err));
    } finally {
      setResetBusy(false);
    }
  }

  async function handleEmailUpdate(e: React.FormEvent) {
    e.preventDefault();
    setEmailMsg(null);
    setEmailErr(null);

    const trimmed = newEmail.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setEmailErr('Enter a valid email address.');
      return;
    }
    if (trimmed.toLowerCase() === firebaseUser?.email?.toLowerCase()) {
      setEmailErr('New email matches your current email address.');
      return;
    }
    if (hasPasswordProvider && !emailConfirmPassword) {
      setEmailErr('Enter your current password to authorize an email change.');
      return;
    }

    setEmailBusy(true);
    try {
      await requestEmailUpdate(trimmed, emailConfirmPassword);
      setEmailMsg(
        `Verification link sent to ${trimmed}. Click the link in your inbox to complete the email change.`
      );
      setNewEmail('');
      setEmailConfirmPassword('');
    } catch (err) {
      setEmailErr(mapSecurityError(err));
    } finally {
      setEmailBusy(false);
    }
  }

  async function handleConfirmSendTwoFactor() {
    setTwoFaErr(null);
    setTwoFaMsg(null);
    setTwoFaBusy(true);
    try {
      await sendTwoFactorCode('enable', pharmacyName);
      setTwoFaCodeSent(true);
      setTwoFaConfirmSendOpen(false);
      setTwoFaMsg(
        `Verification code sent to ${firebaseUser?.email}. Enter the 6-digit code from your Gmail inbox to turn on Two-Factor Authentication.`
      );
    } catch (err) {
      setTwoFaConfirmSendOpen(false);
      setTwoFaErr(mapSecurityError(err));
    } finally {
      setTwoFaBusy(false);
    }
  }

  async function handleVerifyEnableTwoFactor(e: React.FormEvent) {
    e.preventDefault();
    setTwoFaErr(null);
    setTwoFaMsg(null);
    setTwoFaBusy(true);
    try {
      await verifyTwoFactorCode(twoFaCode, 'enable');
      setTwoFaCodeSent(false);
      setTwoFaCode('');
      setTwoFaMsg(
        'Two-Factor Authentication is now enabled. When you log out and sign back in, a Gmail verification code will be required.'
      );
    } catch (err) {
      setTwoFaErr(mapSecurityError(err));
    } finally {
      setTwoFaBusy(false);
    }
  }

  async function handleConfirmDisableTwoFactor() {
    setTwoFaErr(null);
    setTwoFaMsg(null);
    setTwoFaBusy(true);
    try {
      await disableTwoFactor();
      setTwoFaConfirmDisableOpen(false);
      setTwoFaCodeSent(false);
      setTwoFaCode('');
      setTwoFaMsg('Two-Factor Authentication has been turned off.');
    } catch (err) {
      setTwoFaConfirmDisableOpen(false);
      setTwoFaErr(mapSecurityError(err));
    } finally {
      setTwoFaBusy(false);
    }
  }

  const lastSignIn = firebaseUser?.metadata.lastSignInTime
    ? new Date(firebaseUser.metadata.lastSignInTime).toLocaleString()
    : 'Current session';
  const createdAt = firebaseUser?.metadata.creationTime
    ? new Date(firebaseUser.metadata.creationTime).toLocaleDateString()
    : '—';

  return (
    <AppShell
      breadcrumb={
        adminMode
          ? 'Admin Panel / Profile & Security'
          : 'Seller Panel / Profile & Security'
      }
      hideAlertBanner
    >
      <div className="mb-6">
        <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
          Account Profile & Security
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Manage your pharmacy identity, verified email address, password credentials, and active role permissions.
        </p>
      </div>

      {/* Top Account Summary Strip */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 mb-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div>
          <p className="text-xs font-medium text-slate-500 mb-1">Account Email</p>
          <p className="text-sm font-medium text-slate-900 truncate">
            {firebaseUser?.email}
          </p>
          <p className="text-xs text-emerald-700 font-medium mt-1 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              {firebaseUser?.emailVerified ? 'Verified Email' : 'Unverified'}
            </span>
          </p>
        </div>

        <div>
          <p className="text-xs font-medium text-slate-500 mb-1">Assigned Role</p>
          <p className="text-sm font-medium text-slate-900 flex items-center gap-1.5">
            {isAdmin ? (
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <UserCheck className="w-4 h-4 text-slate-500 shrink-0" />
            )}
            <span>{isAdmin ? 'Administrator' : 'Pharmacy Staff'}</span>
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Status: <span className="capitalize text-emerald-700 font-medium">{profile?.status || 'active'}</span>
          </p>
        </div>

        <div>
          <p className="text-xs font-medium text-slate-500 mb-1">Sign-In &amp; 2FA</p>
          <p className="text-sm font-medium text-slate-900">
            {[
              hasGoogleProvider ? 'Google SSO' : null,
              hasPasswordProvider ? 'Password' : null,
            ]
              .filter(Boolean)
              .join(' + ') || 'Active Session'}
          </p>
          <p
            className={`text-xs font-medium mt-1 ${
              twoFactorEnabled ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            {twoFactorEnabled ? 'Gmail 2FA Enabled' : 'Gmail 2FA Off'}
          </p>
        </div>

        <div>
          <p className="text-xs font-medium text-slate-500 mb-1">Session Activity</p>
          <p className="text-xs font-mono text-slate-800 mt-0.5">{lastSignIn}</p>
          <p className="text-xs text-slate-500 mt-1">
            Member since {createdAt}
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left Column: Pharmacy Profile */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="pb-4 mb-5 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Pharmacy Personnel Profile
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Displayed on dispensing receipts, audit logs, and staff directories.
            </p>
          </div>

          {profileErr && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {profileErr}
            </div>
          )}
          {profileMsg && (
            <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
              {profileMsg}
            </div>
          )}

          <form onSubmit={handleProfileSave} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  License / Staff ID
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={40}
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Department
                </label>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
                >
                  {PHARMACY_DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!isAdmin && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-slate-800">
                    Administrator Elevation Request
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {requestedRole === 'admin'
                      ? 'Pending review by an existing Administrator.'
                      : 'Request elevated formulary and staff management permissions.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setRequestedRole(requestedRole === 'admin' ? 'staff' : 'admin')
                  }
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 whitespace-nowrap"
                >
                  {requestedRole === 'admin' ? 'Cancel request' : 'Request Admin'}
                </button>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={profileBusy}
                className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60 transition-colors"
              >
                {profileBusy ? 'Saving...' : 'Save profile'}
              </button>
            </div>
          </form>
        </section>

        {/* Right Column: 2FA, Password & Email Security */}
        <div className="space-y-6">
          {/* Two-Factor Authentication (Gmail Code) */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="pb-4 mb-5 border-b border-slate-200 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-700" />
                  <span>Two-Factor Authentication (Gmail)</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Protect your {adminMode ? 'Admin Console' : 'Seller POS Counter'} account. When enabled before signing out, your next login requires a 6-digit code sent to your Gmail.
                </p>
              </div>
              <span
                className={`text-xs font-medium px-2.5 py-1 rounded-md border whitespace-nowrap shrink-0 ${
                  twoFactorEnabled
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                {twoFactorEnabled ? 'Enabled' : 'Disabled'}
              </span>
            </div>

            {twoFaErr && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 leading-relaxed">
                {twoFaErr}
              </div>
            )}
            {twoFaMsg && (
              <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 leading-relaxed">
                {twoFaMsg}
              </div>
            )}

            {twoFactorEnabled ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900 leading-relaxed">
                  Gmail 2FA is active for <strong>{firebaseUser?.email}</strong>. After you sign out, logging back in will send a 6-digit verification code to your Gmail inbox before opening the panel.
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={twoFaBusy}
                    onClick={() => setTwoFaConfirmDisableOpen(true)}
                    className="px-4 py-2 text-xs sm:text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
                  >
                    Turn Off 2FA
                  </button>
                </div>
              </div>
            ) : !twoFaCodeSent ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 leading-relaxed">
                  Before enabling Two-Factor Authentication, we will send a 6-digit verification code to <strong>{firebaseUser?.email}</strong> to verify Gmail delivery works.
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={twoFaBusy}
                    onClick={() => setTwoFaConfirmSendOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60 transition-colors"
                  >
                    <Mail className="w-4 h-4 shrink-0" />
                    <span>Verify Gmail &amp; Enable 2FA</span>
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleVerifyEnableTwoFactor} className="space-y-4">
                <div>
                  <label
                    htmlFor="profile-2fa-otp"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Enter 6-Digit Code from Gmail
                  </label>
                  <input
                    id="profile-2fa-otp"
                    type="text"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    required
                    value={twoFaCode}
                    onChange={(e) =>
                      setTwoFaCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="000000"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-base font-mono tracking-[0.35em] text-slate-900 placeholder:text-slate-300 focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={twoFaBusy}
                    onClick={() => setTwoFaConfirmSendOpen(true)}
                    className="text-xs font-medium text-emerald-700 hover:text-emerald-900 underline underline-offset-4"
                  >
                    Resend Gmail code
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTwoFaCodeSent(false);
                        setTwoFaCode('');
                      }}
                      className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={twoFaBusy || twoFaCode.length !== 6}
                      className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60 transition-colors"
                    >
                      {twoFaBusy ? 'Verifying...' : 'Verify & Turn On 2FA'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="pb-4 mb-5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-emerald-700" />
                  <span>
                    {hasPasswordProvider ? 'Change Password' : 'Set Account Password'}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {hasPasswordProvider
                    ? 'Update your sign-in password or send a password recovery link.'
                    : 'Your account uses Google SSO. Optionally link a local password for direct email login.'}
                </p>
              </div>
            </div>

            {passwordErr && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 leading-relaxed">
                {passwordErr}
              </div>
            )}
            {passwordMsg && (
              <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 leading-relaxed">
                {passwordMsg}
              </div>
            )}

            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              {hasPasswordProvider && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Current Password
                  </label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      type={showPasswords ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="w-full rounded-lg border border-slate-300 pl-3.5 pr-9 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasswords((p) => !p)}
                      aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {showPasswords ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Confirm New Password
                  </label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={resetBusy}
                  onClick={() => void handleSendResetEmail()}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4 disabled:opacity-50"
                >
                  {resetBusy ? 'Sending reset email...' : 'Send password reset email'}
                </button>
                <button
                  type="submit"
                  disabled={passwordBusy}
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60 transition-colors"
                >
                  {passwordBusy
                    ? 'Updating...'
                    : hasPasswordProvider
                      ? 'Update password'
                      : 'Set password'}
                </button>
              </div>
            </form>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="pb-4 mb-5 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Mail className="w-4 h-4 text-emerald-700" />
                <span>Update Login Email</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Current email: <span className="font-medium text-slate-800">{firebaseUser?.email}</span>
              </p>
            </div>

            {emailErr && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 leading-relaxed">
                {emailErr}
              </div>
            )}
            {emailMsg && (
              <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 leading-relaxed">
                {emailMsg}
              </div>
            )}

            <form onSubmit={handleEmailUpdate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  New Email Address
                </label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="new.pharmacist@hospital.org"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>

              {hasPasswordProvider && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Confirm Current Password
                  </label>
                  <input
                    type="password"
                    required
                    value={emailConfirmPassword}
                    onChange={(e) => setEmailConfirmPassword(e.target.value)}
                    placeholder="Required to confirm email change"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="text-xs font-medium text-red-700 hover:text-red-900"
                >
                  Sign out of session
                </button>
                <button
                  type="submit"
                  disabled={emailBusy}
                  className="px-4 py-2 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-60 transition-colors"
                >
                  {emailBusy ? 'Sending verification...' : 'Send email change link'}
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>

      {twoFaConfirmSendOpen && (
        <TwoFactorConfirmModal
          title="Send Gmail Verification Code?"
          description={`Send a 6-digit verification code via Gmail to ${firebaseUser?.email} to verify and enable Two-Factor Authentication?`}
          confirmLabel="Confirm & Send Code"
          busy={twoFaBusy}
          onCancel={() => setTwoFaConfirmSendOpen(false)}
          onConfirm={() => void handleConfirmSendTwoFactor()}
        />
      )}

      {twoFaConfirmDisableOpen && (
        <TwoFactorConfirmModal
          title="Turn Off Two-Factor Authentication?"
          description="Turning off Two-Factor Authentication removes the Gmail verification code requirement for future logins after signing out."
          confirmLabel="Yes, Turn Off 2FA"
          busy={twoFaBusy}
          onCancel={() => setTwoFaConfirmDisableOpen(false)}
          onConfirm={() => void handleConfirmDisableTwoFactor()}
        />
      )}
    </AppShell>
  );
}
