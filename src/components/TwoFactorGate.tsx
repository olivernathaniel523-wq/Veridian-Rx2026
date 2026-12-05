import React, { useState } from 'react';
import { ArrowRight, KeyRound, LogOut, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBranding } from '../context/BrandingContext';
import { TwoFactorConfirmModal } from './TwoFactorConfirmModal';

export function TwoFactorGate() {
  const {
    firebaseUser,
    profile,
    isAdmin,
    sendTwoFactorCode,
    verifyTwoFactorCode,
    signOut,
  } = useAuth();
  const { pharmacyName } = useBranding();

  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const userEmail = firebaseUser?.email || '';

  async function handleConfirmSend() {
    setErrorMsg(null);
    setInfoMsg(null);
    setSending(true);
    try {
      await sendTwoFactorCode('login', pharmacyName);
      setCodeSent(true);
      setConfirmSendOpen(false);
      setInfoMsg(
        `A 6-digit verification code was sent to ${userEmail}. Check your Gmail inbox (and Spam/Promotions if needed).`
      );
    } catch (err) {
      setConfirmSendOpen(false);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to send Gmail verification code.'
      );
    } finally {
      setSending(false);
    }
  }

  async function handleVerifySubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setVerifying(true);
    try {
      await verifyTwoFactorCode(code, 'login');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Invalid verification code.'
      );
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between px-4 py-8">
      <div className="max-w-md w-full mx-auto my-auto">
        <div className="mb-6 text-center">
          <p className="text-lg font-bold tracking-tight text-slate-900 font-display">
            {pharmacyName}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {isAdmin ? 'Admin Console' : 'Seller POS Counter'} · Two-Factor Protection
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
                Verify with Gmail Code
              </h1>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Two-factor authentication is turned on for{' '}
                <span className="font-medium text-slate-800">{userEmail}</span>.
                Verify a 6-digit code sent to your Gmail to open{' '}
                {profile?.displayName ? `${profile.displayName}'s` : 'your'} workspace.
              </p>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 leading-relaxed"
            >
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 leading-relaxed">
              {infoMsg}
            </div>
          )}

          {!codeSent ? (
            <div className="space-y-3 pt-1">
              <button
                type="button"
                disabled={sending}
                onClick={() => setConfirmSendOpen(true)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60 transition-colors"
              >
                <Mail className="w-4 h-4 shrink-0" />
                <span>Send 6-Digit Code to Gmail</span>
              </button>
              <p className="text-xs text-slate-500 text-center">
                If prompted by Google, grant Gmail send permission to deliver the code to your inbox.
              </p>
            </div>
          ) : (
            <form onSubmit={handleVerifySubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="gate-otp"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  6-Digit Gmail Verification Code
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="gate-otp"
                    type="text"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    required
                    autoFocus
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full rounded-lg border border-slate-300 pl-10 pr-4 py-2.5 text-base font-mono tracking-[0.35em] text-slate-900 placeholder:text-slate-300 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={verifying || code.length !== 6}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60 transition-colors"
              >
                <span>{verifying ? 'Verifying...' : 'Verify & Open Workspace'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => setConfirmSendOpen(true)}
                  className="font-medium text-emerald-700 hover:text-emerald-900 underline underline-offset-4"
                >
                  Resend code to Gmail
                </button>
                <span className="text-slate-400">Expires in 10 min</span>
              </div>
            </form>
          )}

          <div className="pt-4 border-t border-slate-200 flex items-center justify-between text-xs">
            <span className="text-slate-500">Wrong account?</span>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-red-700"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </div>

      {confirmSendOpen && (
        <TwoFactorConfirmModal
          title="Send Gmail Login Code?"
          description={`Send a 6-digit verification code via Gmail to ${userEmail} to unlock your ${pharmacyName} session?`}
          confirmLabel="Confirm & Send Code"
          busy={sending}
          onCancel={() => setConfirmSendOpen(false)}
          onConfirm={() => void handleConfirmSend()}
        />
      )}
    </div>
  );
}
