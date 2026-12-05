import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, RotateCcw, ShieldAlert, Store } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { useBranding } from '../context/BrandingContext';

export function PharmacySettingsPage() {
  const { isAdmin, effectiveRole } = useAuth();
  const { pharmacyName, tagline, updateBranding } = useBranding();

  const [nameInput, setNameInput] = useState(pharmacyName);
  const [taglineInput, setTaglineInput] = useState(tagline);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setNameInput(pharmacyName);
    setTaglineInput(tagline);
  }, [pharmacyName, tagline]);

  const adminAuthorized = isAdmin && effectiveRole === 'admin';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSavedMsg(null);
    setBusy(true);
    try {
      await updateBranding(nameInput, taglineInput);
      setSavedMsg(`Updated pharmacy branding to "${nameInput.trim()}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save pharmacy settings.');
    } finally {
      setBusy(false);
    }
  }

  async function handleResetDefault() {
    setErrorMsg(null);
    setSavedMsg(null);
    setBusy(true);
    try {
      await updateBranding('Veridian Rx', '');
      setNameInput('Veridian Rx');
      setTaglineInput('');
      setSavedMsg('Restored default pharmacy name "Veridian Rx".');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reset settings.');
    } finally {
      setBusy(false);
    }
  }

  if (!adminAuthorized) {
    return (
      <AppShell breadcrumb="Admin Panel / Pharmacy Settings" hideAlertBanner>
        <div className="bg-white border border-slate-200 rounded-xl p-10 max-w-lg mx-auto text-center mt-8">
          <ShieldAlert className="w-8 h-8 text-red-700 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-slate-900 mb-2">
            Administrator access required
          </h2>
          <p className="text-sm text-slate-600 mb-6 leading-relaxed">
            Only Pharmacy Administrators can rename the dispensary or modify store branding.
          </p>
          <Link
            to="/"
            className="inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
          >
            Return to Workspace
          </Link>
        </div>
      </AppShell>
    );
  }

  const previewTitle = nameInput.trim() || 'Veridian Rx';
  const previewSubtitle = taglineInput.trim() || 'Admin & Counter Access';

  return (
    <AppShell breadcrumb="Admin Panel / Pharmacy Settings" hideAlertBanner>
      <div className="mb-6">
        <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
          Pharmacy Branding & Settings
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Customize the pharmacy name and branch subtitle displayed in the sidebar, login portal, and browser title.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="pb-4 mb-5 border-b border-slate-200 flex items-center gap-2">
            <Store className="w-4 h-4 text-emerald-700" />
            <h2 className="text-base font-semibold text-slate-900">
              Storefront & Dispensary Name
            </h2>
          </div>

          {errorMsg && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {errorMsg}
            </div>
          )}
          {savedMsg && (
            <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{savedMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="pharmacy-name"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Pharmacy Name
              </label>
              <input
                id="pharmacy-name"
                type="text"
                required
                minLength={2}
                maxLength={60}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Botika ng Bayan"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              />
              <p className="text-xs text-slate-500 mt-1.5">
                Example: Botika ng Bayan, St. Luke Pharmacy, or Barangay Health Dispensary.
              </p>
            </div>

            <div>
              <label
                htmlFor="pharmacy-tagline"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Branch / Subtitle (optional)
              </label>
              <input
                id="pharmacy-tagline"
                type="text"
                maxLength={80}
                value={taglineInput}
                onChange={(e) => setTaglineInput(e.target.value)}
                placeholder="Leave blank to show Admin & Counter Access / Seller POS Counter"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              />
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleResetDefault()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset to Veridian Rx</span>
              </button>

              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60 transition-colors"
              >
                {busy ? 'Saving...' : 'Save pharmacy name'}
              </button>
            </div>
          </form>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Live Sidebar Header Preview
          </h2>
          <div className="rounded-xl bg-[#0B1220] px-5 py-4 border border-slate-800">
            <span className="text-lg font-bold tracking-tight text-white font-display block">
              {previewTitle}
            </span>
            <span className="text-xs text-slate-400 block mt-0.5">
              {previewSubtitle}
            </span>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Changes sync immediately across all active Admin Console and Seller POS Counter sessions.
          </p>
        </section>
      </div>
    </AppShell>
  );
}
