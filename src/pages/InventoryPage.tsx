import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  Snowflake,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import {
  DispenseModal,
  MedicationFormModal,
  RestockRequestModal,
  StockAdjustModal,
} from '../components/InventoryModals';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  createMedication,
  createRestockRequest,
  deleteMedication,
  recordStockMovement,
  seedSampleFormulary,
  updateMedication,
} from '../lib/pharmacyService';
import {
  formatCurrency,
  getStockStatus,
  isExpired,
  isExpiringSoon,
  MEDICATION_CATEGORIES,
} from '../lib/validation';
import type { Medication } from '../types/pharmacy';

type FilterTab = 'all' | 'low' | 'expiring' | 'cold';

export function InventoryPage() {
  const { authReady, firebaseUser, profile, effectiveRole } = useAuth();
  const [medications, setMedications] = useState<Medication[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [statusTab, setStatusTab] = useState<FilterTab>('all');

  const [dispenseTarget, setDispenseTarget] = useState<Medication | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<Medication | null>(null);
  const [restockTarget, setRestockTarget] = useState<Medication | null>(null);
  const [editTarget, setEditTarget] = useState<Medication | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const isAdminView = effectiveRole === 'admin';
  const uid = firebaseUser?.uid;

  useEffect(() => {
    if (!authReady || !uid) return;
    const medsQuery = query(
      collection(db, 'medications'),
      orderBy('name', 'asc'),
      limit(150)
    );
    const unsub = onSnapshot(
      medsQuery,
      (snap) => {
        setMedications(snap.docs.map((d) => d.data() as Medication));
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'medications');
      }
    );
    return unsub;
  }, [authReady, uid]);

  const metrics = useMemo(() => {
    let lowOrOut = 0;
    let expiring = 0;
    let totalValue = 0;
    for (const m of medications) {
      if (m.quantity <= m.reorderThreshold) lowOrOut += 1;
      if (isExpired(m.expiryDate) || isExpiringSoon(m.expiryDate)) expiring += 1;
      totalValue += m.quantity * m.unitCost;
    }
    return {
      totalSkus: medications.length,
      lowOrOut,
      expiring,
      totalValue,
    };
  }, [medications]);

  const filteredMedications = useMemo(() => {
    const q = search.trim().toLowerCase();
    return medications.filter((m) => {
      if (categoryFilter !== 'All' && m.category !== categoryFilter) {
        return false;
      }
      if (statusTab === 'low' && m.quantity > m.reorderThreshold) {
        return false;
      }
      if (
        statusTab === 'expiring' &&
        !isExpired(m.expiryDate) &&
        !isExpiringSoon(m.expiryDate)
      ) {
        return false;
      }
      if (statusTab === 'cold' && !m.coldChain) {
        return false;
      }
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.genericName.toLowerCase().includes(q) ||
        m.ndcCode.toLowerCase().includes(q) ||
        m.batchNumber.toLowerCase().includes(q)
      );
    });
  }, [medications, search, categoryFilter, statusTab]);

  function notify(msg: string) {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  }

  function handleExportCsv() {
    const headers = [
      'Name',
      'Generic',
      'NDC',
      'Category',
      'Form',
      'Batch',
      'Expiry',
      'Quantity',
      'Unit',
      'Reorder Threshold',
      'Unit Cost',
      'Location',
      'Supplier',
    ];
    const rows = filteredMedications.map((m) => [
      m.name,
      m.genericName,
      m.ndcCode,
      m.category,
      m.dosageForm,
      m.batchNumber,
      m.expiryDate,
      String(m.quantity),
      m.unit,
      String(m.reorderThreshold),
      String(m.unitCost),
      m.storageLocation,
      m.supplierName,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `veridian-rx-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleSeedSample() {
    if (!uid) return;
    setSeeding(true);
    try {
      await seedSampleFormulary(uid);
      notify('Sample formulary and authorized suppliers loaded.');
    } finally {
      setSeeding(false);
    }
  }

  const actorName =
    profile?.displayName || firebaseUser?.displayName || firebaseUser?.email || 'Pharmacy Staff';

  return (
    <AppShell
      title="Medication Inventory"
      breadcrumb="Veridian Rx / Inventory"
      primaryAction={
        isAdminView ? (
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add medication</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              const target =
                medications.find((m) => m.quantity <= m.reorderThreshold) ||
                medications[0] ||
                null;
              if (target) setRestockTarget(target);
            }}
            disabled={medications.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <PackagePlus className="w-4 h-4 shrink-0" />
            <span>Request restock</span>
          </button>
        )
      }
    >
      {feedback && (
        <div className="mb-5 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900 flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium text-teal-700 hover:text-teal-900"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 4-column KPI strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1">Active formulary SKUs</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {metrics.totalSkus}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1">Low or out of stock</p>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums ${
              metrics.lowOrOut > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {metrics.lowOrOut}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1">Expiring within 90 days</p>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums ${
              metrics.expiring > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {metrics.expiring}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1">Stock valuation</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrency(metrics.totalValue)}
          </p>
        </div>
      </section>

      {/* Main Inventory Table Container */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 sm:w-72 sm:flex-initial">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search drug, NDC, or batch..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by therapeutic category"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-teal-700 focus:outline-none"
            >
              <option value="All">All categories</option>
              {MEDICATION_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'All items' },
                  { id: 'low', label: 'Low stock' },
                  { id: 'expiring', label: 'Expiring' },
                  { id: 'cold', label: 'Cold chain' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    statusTab === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {medications.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="h-11 bg-slate-100 rounded-lg animate-pulse"
              />
            ))}
          </div>
        ) : filteredMedications.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-base font-medium text-slate-900 mb-1">
              {medications.length === 0
                ? 'No medications in the formulary yet'
                : 'No medications match the active filters'}
            </p>
            <p className="text-sm text-slate-500 max-w-md mx-auto mb-6">
              {medications.length === 0
                ? isAdminView
                  ? 'Add your first medication manually or load a sample clinical formulary to get started.'
                  : 'Ask a Pharmacy Administrator to populate the initial medication catalog.'
                : 'Adjust your search query, category filter, or stock status tab.'}
            </p>
            {medications.length === 0 && isAdminView && (
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(true)}
                  className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  Add first medication
                </button>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => void handleSeedSample()}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60"
                >
                  {seeding ? 'Loading sample...' : 'Load sample formulary'}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Medication</th>
                  <th className="py-3 px-4">NDC & Batch</th>
                  <th className="py-3 px-4">Category & Storage</th>
                  <th className="py-3 px-4">Expiry</th>
                  <th className="py-3 px-4 text-right">On hand</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredMedications.map((med) => {
                  const status = getStockStatus(med.quantity, med.reorderThreshold);
                  const expired = isExpired(med.expiryDate);
                  const expiringSoon = !expired && isExpiringSoon(med.expiryDate);

                  return (
                    <tr
                      key={med.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {med.name}
                        </div>
                        <div className="text-xs text-slate-500">
                          {med.genericName} · {med.dosageForm}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono text-xs text-slate-800 tabular-nums">
                          {med.ndcCode}
                        </div>
                        <div className="font-mono text-xs text-slate-500">
                          Lot {med.batchNumber}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-700 text-xs font-medium">
                          {med.category}
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                          {med.coldChain && (
                            <Snowflake className="w-3 h-3 text-sky-600 shrink-0" />
                          )}
                          <span>{med.storageLocation}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums">
                        <span
                          className={
                            expired
                              ? 'text-red-700 font-medium'
                              : expiringSoon
                                ? 'text-amber-700 font-medium'
                                : 'text-slate-700'
                          }
                        >
                          {med.expiryDate}
                        </span>
                        {expired && (
                          <div className="text-xs font-sans text-red-700">
                            Expired
                          </div>
                        )}
                        {expiringSoon && (
                          <div className="text-xs font-sans text-amber-700">
                            Expiring soon
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <div className="font-medium text-slate-900">
                          {med.quantity} {med.unit}
                        </div>
                        <div className="text-xs text-slate-500">
                          Min {med.reorderThreshold}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
                            status.tone === 'critical'
                              ? 'text-red-700'
                              : status.tone === 'warning'
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {status.tone === 'nominal' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{status.label}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={med.quantity <= 0}
                            onClick={() => setDispenseTarget(med)}
                            className="px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-md disabled:opacity-40 whitespace-nowrap"
                          >
                            Dispense
                          </button>
                          {isAdminView ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setAdjustTarget(med)}
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                              >
                                Stock
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditTarget(med)}
                                aria-label={`Edit ${med.name}`}
                                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  void deleteMedication(med.id).then(() =>
                                    notify(`Removed ${med.name} from formulary.`)
                                  );
                                }}
                                aria-label={`Delete ${med.name}`}
                                className="p-1.5 text-slate-400 hover:text-red-700 rounded-md"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setRestockTarget(med)}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                            >
                              Request
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {dispenseTarget && uid && (
        <DispenseModal
          medication={dispenseTarget}
          onClose={() => setDispenseTarget(null)}
          onSubmit={async (qty, note) => {
            await recordStockMovement({
              medication: dispenseTarget,
              type: 'dispense',
              quantityChange: qty,
              referenceNote: note,
              actorUid: uid,
              actorName,
              actorRole: effectiveRole,
            });
            notify(`Dispensed ${qty} ${dispenseTarget.unit} of ${dispenseTarget.name}.`);
          }}
        />
      )}

      {adjustTarget && uid && isAdminView && (
        <StockAdjustModal
          medication={adjustTarget}
          onClose={() => setAdjustTarget(null)}
          onSubmit={async (type, qty, note) => {
            await recordStockMovement({
              medication: adjustTarget,
              type,
              quantityChange: qty,
              referenceNote: note,
              actorUid: uid,
              actorName,
              actorRole: 'admin',
            });
            notify(`Updated stock for ${adjustTarget.name}.`);
          }}
        />
      )}

      {restockTarget && uid && (
        <RestockRequestModal
          medication={restockTarget}
          onClose={() => setRestockTarget(null)}
          onSubmit={async (qty, urgency, notes) => {
            await createRestockRequest({
              medication: restockTarget,
              requestedQuantity: qty,
              urgency,
              notes,
              actorUid: uid,
              actorName,
            });
            notify(`Restock request submitted for ${restockTarget.name}.`);
          }}
        />
      )}

      {(showAddModal || editTarget) && uid && isAdminView && (
        <MedicationFormModal
          initial={editTarget}
          onClose={() => {
            setShowAddModal(false);
            setEditTarget(null);
          }}
          onSubmit={async (data) => {
            if (editTarget) {
              await updateMedication(editTarget.id, data, uid);
              notify(`Updated ${data.name}.`);
            } else {
              await createMedication(data, uid);
              notify(`Added ${data.name} to formulary.`);
            }
          }}
        />
      )}
    </AppShell>
  );
}
