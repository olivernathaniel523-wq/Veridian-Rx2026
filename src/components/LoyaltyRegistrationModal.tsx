import React, { useState } from 'react';
import { CreditCard, X } from 'lucide-react';
import { LOYALTY_TIERS } from '../lib/validation';
import type { LoyaltyCardInput } from '../lib/pharmacyService';
import type { LoyaltyCard, LoyaltyTier } from '../types/pharmacy';

export function LoyaltyRegistrationModal({
  initial,
  onClose,
  onSubmit,
}: {
  initial?: LoyaltyCard | null;
  onClose: () => void;
  onSubmit: (
    data: LoyaltyCardInput & { status: 'active' | 'inactive' }
  ) => Promise<void>;
}) {
  const [fullName, setFullName] = useState(initial?.fullName ?? '');
  const [mobileNumber, setMobileNumber] = useState(initial?.mobileNumber ?? '');
  const [email, setEmail] = useState(initial?.email ?? '');
  const [address, setAddress] = useState(initial?.address ?? '');
  const [birthdate, setBirthdate] = useState(initial?.birthdate ?? '');
  const [tier, setTier] = useState<LoyaltyTier>(initial?.tier ?? 'Regular');
  const [status, setStatus] = useState<'active' | 'inactive'>(
    initial?.status ?? 'active'
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (fullName.trim().length < 2) {
      setError('Customer full name is required (at least 2 characters).');
      return;
    }
    if (mobileNumber.trim().length < 6) {
      setError('Enter a valid mobile number (at least 6 digits).');
      return;
    }
    if (address.trim().length < 4) {
      setError('Enter the customer residential address before issuing a card.');
      return;
    }

    setBusy(true);
    try {
      await onSubmit({
        fullName: fullName.trim(),
        mobileNumber: mobileNumber.trim(),
        email: email.trim(),
        address: address.trim(),
        birthdate: birthdate.trim(),
        tier,
        status,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save loyalty card.');
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {initial
                  ? 'Edit Loyalty Card Details'
                  : 'Customer Registration & Digital Card'}
              </h2>
              <p className="text-xs text-slate-500">
                {initial
                  ? `Card ${initial.cardNumber}`
                  : 'Complete customer details below to issue a verified QR digital loyalty card.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
            aria-label="Close registration modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-6 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Full Name <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Maria Clara Santos"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Mobile Number <span className="text-red-600">*</span>
              </label>
              <input
                type="tel"
                required
                minLength={6}
                maxLength={24}
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="0917-555-0142"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Customer Tier
              </label>
              <select
                value={tier}
                onChange={(e) => setTier(e.target.value as LoyaltyTier)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              >
                {LOYALTY_TIERS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Home / Barangay Address <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              minLength={4}
              maxLength={200}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Brgy. San Isidro, Makati City"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email Address (Optional)
              </label>
              <input
                type="email"
                maxLength={160}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="customer@email.com"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Birthdate (Optional)
              </label>
              <input
                type="date"
                value={birthdate}
                onChange={(e) => setBirthdate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          {initial && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Card Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              >
                <option value="active">Active (Eligible to earn &amp; redeem points)</option>
                <option value="inactive">Inactive (Suspended)</option>
              </select>
            </div>
          )}

          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
            Once registered, the customer receives an official digital loyalty card with a scannable QR code and earns <strong>1 point per ₱100</strong> on purchases worth <strong>₱500.00+</strong>.
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg border border-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
            >
              {busy
                ? 'Saving...'
                : initial
                  ? 'Save Card Changes'
                  : 'Create Digital Card'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
