import React, { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { Plus, Snowflake, X } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { createSupplier, toggleSupplierStatus } from '../lib/pharmacyService';
import type { Supplier } from '../types/pharmacy';

export function SuppliersPage() {
  const { authReady, firebaseUser, effectiveRole } = useAuth();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);

  const [name, setName] = useState('');
  const [licenseId, setLicenseId] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [leadTimeDays, setLeadTimeDays] = useState(2);
  const [coldChainCertified, setColdChainCertified] = useState(true);
  const [saving, setSaving] = useState(false);

  const isAdminView = effectiveRole === 'admin';
  const uid = firebaseUser?.uid;

  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(
      collection(db, 'suppliers'),
      orderBy('name', 'asc'),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setSuppliers(snap.docs.map((d) => d.data() as Supplier));
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'suppliers');
      }
    );
    return unsub;
  }, [authReady, uid]);

  async function handleCreateSupplier(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await createSupplier({
        name,
        licenseId,
        contactEmail,
        leadTimeDays,
        coldChainCertified,
      });
      setName('');
      setLicenseId('');
      setContactEmail('');
      setLeadTimeDays(2);
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell
      breadcrumb="Admin Panel / Suppliers"
      primaryAction={
        isAdminView ? (
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>Add supplier</span>
          </button>
        ) : undefined
      }
    >
      <div className="mb-5">
        <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
          Authorized Suppliers
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Pharmaceutical distributors, cold-chain certification, and order lead times.
        </p>
      </div>
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : suppliers.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-base font-medium text-slate-900 mb-1">
              No pharmaceutical distributors registered
            </p>
            <p className="text-sm text-slate-500">
              {isAdminView
                ? 'Add an authorized wholesaler or load the sample formulary from the Inventory view.'
                : 'Suppliers are configured by Pharmacy Administrators.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Distributor</th>
                  <th className="py-3 px-4">VAWD / License ID</th>
                  <th className="py-3 px-4">Dispatch Contact</th>
                  <th className="py-3 px-4 text-right">Lead Time</th>
                  <th className="py-3 px-4">Cold Chain</th>
                  <th className="py-3 px-4">Status</th>
                  {isAdminView && <th className="py-3 px-4 text-right">Manage</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {suppliers.map((sup) => (
                  <tr key={sup.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {sup.name}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">
                      {sup.licenseId}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {sup.contactEmail}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {sup.leadTimeDays} days
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">
                      {sup.coldChainCertified ? (
                        <span className="inline-flex items-center gap-1 text-sky-700 font-medium">
                          <Snowflake className="w-3.5 h-3.5" />
                          Certified
                        </span>
                      ) : (
                        <span className="text-slate-500">Ambient only</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium capitalize">
                      <span
                        className={
                          sup.status === 'active'
                            ? 'text-emerald-700'
                            : 'text-slate-500'
                        }
                      >
                        {sup.status}
                      </span>
                    </td>
                    {isAdminView && (
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => void toggleSupplierStatus(sup)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                        >
                          {sup.status === 'active' ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showAdd && isAdminView && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full shadow-lg">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-lg font-semibold text-slate-900">
                Register supplier
              </h2>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSupplier} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Supplier Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="AmerisourceBergen Clinical"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    License / VAWD ID
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={40}
                    value={licenseId}
                    onChange={(e) => setLicenseId(e.target.value)}
                    placeholder="VAWD-90412"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Lead Time (days)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    required
                    value={leadTimeDays}
                    onChange={(e) => setLeadTimeDays(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Order Dispatch Email
                </label>
                <input
                  type="email"
                  required
                  maxLength={160}
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="dispatch@distributor.com"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={coldChainCertified}
                  onChange={(e) => setColdChainCertified(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
                <span>Cold-chain certified logistics (2–8°C)</span>
              </label>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
