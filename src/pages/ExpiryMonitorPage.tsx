import { useState } from 'react';
import { AppShell } from '../components/AppShell';
import { DrugThumbnail } from '../components/DrugThumbnail';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { recordStockMovement } from '../lib/pharmacyService';
import { getDaysUntilExpiry } from '../lib/validation';
import type { Medication } from '../types/pharmacy';

export function ExpiryMonitorPage() {
  const { firebaseUser } = useAuth();
  const { expiredMeds, expiring30Meds, lowStockMeds, loading } = useInventory();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const uid = firebaseUser?.uid;

  async function handleWriteOffExpired(med: Medication) {
    if (!uid || med.quantity <= 0) return;
    setBusyId(med.id);
    try {
      await recordStockMovement({
        medication: med,
        type: 'write_off',
        quantityChange: med.quantity,
        referenceNote: `Expired Batch Write-off (${med.batchNumber})`,
        actorUid: uid,
        actorName: firebaseUser?.displayName || 'Administrator',
        actorRole: 'admin',
      });
      setFeedback(`Wrote off ${med.quantity} expired ${med.unit} from ${med.name}.`);
    } finally {
      setBusyId(null);
    }
  }

  async function handleQuickRestock(med: Medication) {
    if (!uid) return;
    setBusyId(med.id);
    try {
      await recordStockMovement({
        medication: med,
        type: 'restock',
        quantityChange: 25,
        referenceNote: 'Alert Queue Restock (+25)',
        actorUid: uid,
        actorName: firebaseUser?.displayName || 'Administrator',
        actorRole: 'admin',
      });
      setFeedback(`Added +25 ${med.unit} to ${med.name}.`);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppShell breadcrumb="Admin Panel / Expiry Monitor" hideAlertBanner>
      <div className="mb-5">
        <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
          Expiry & Stock Alert Monitor
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Audit expired batches, review 30-day expiring stock, and replenish depleted shelves.
        </p>
      </div>

      {feedback && (
        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-700"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Expired & Expiring <=30d */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Batch Expiration Warnings ({expiredMeds.length + expiring30Meds.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Expired stock should be written off from active dispensing shelves.
                </p>
              </div>
            </div>

            {expiredMeds.length + expiring30Meds.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No expired or ≤30-day expiring batches.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Medication</th>
                      <th className="py-3 px-4">Batch & Shelf</th>
                      <th className="py-3 px-4">Expiration</th>
                      <th className="py-3 px-4 text-right">On Hand</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {[...expiredMeds, ...expiring30Meds].map((med) => {
                      const days = getDaysUntilExpiry(med.expiryDate);
                      const expired = days < 0;
                      return (
                        <tr key={med.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <DrugThumbnail imageUrl={med.imageUrl} alt={med.name} size="sm" />
                              <div className="min-w-0">
                                <div className="font-medium text-slate-900">{med.name}</div>
                                <div className="text-xs text-slate-500">{med.ndcCode}</div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 font-mono">
                            {med.batchNumber} · {med.storageLocation}
                          </td>
                          <td className="py-3 px-4 text-xs font-mono">
                            <div className="text-slate-900">{med.expiryDate}</div>
                            <div className={expired ? 'text-red-700 font-medium' : 'text-amber-700 font-medium'}>
                              {expired
                                ? `Expired ${Math.abs(days)}d ago`
                                : `Expires in ${days}d`}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">
                            {med.quantity} {med.unit}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {expired && med.quantity > 0 ? (
                              <button
                                type="button"
                                disabled={busyId === med.id}
                                onClick={() => void handleWriteOffExpired(med)}
                                className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg disabled:opacity-50"
                              >
                                Write off expired
                              </button>
                            ) : (
                              <span className="text-xs text-slate-500">
                                Monitor shelf
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Low & Out of Stock */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Low & Out-of-Stock Threshold Alerts ({lowStockMeds.length})
              </h2>
              <p className="text-xs text-slate-500">
                Items currently at or below minimum reorder thresholds.
              </p>
            </div>
            {lowStockMeds.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                All active medications are above reorder thresholds.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Medication</th>
                      <th className="py-3 px-4">Supplier</th>
                      <th className="py-3 px-4 text-right">Stock / Min</th>
                      <th className="py-3 px-4 text-right">Quick Restock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {lowStockMeds.map((med) => (
                      <tr key={med.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <DrugThumbnail imageUrl={med.imageUrl} alt={med.name} size="sm" />
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900">{med.name}</div>
                              <div className="text-xs font-mono text-slate-500">{med.ndcCode}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {med.supplierName}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-amber-700">
                          {med.quantity} / {med.reorderThreshold} {med.unit}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            disabled={busyId === med.id}
                            onClick={() => void handleQuickRestock(med)}
                            className="px-3 py-1.5 text-xs font-mono font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg disabled:opacity-50"
                          >
                            + 25 {med.unit}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}
