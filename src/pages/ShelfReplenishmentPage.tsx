import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  Boxes,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Minus,
  PackagePlus,
  Plus,
  QrCode,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DrugThumbnail } from '../components/DrugThumbnail';
import { MedicineQrScannerModal } from '../components/MedicineQrModal';
import { useAuth } from '../context/AuthContext';
import { useDrugReferences } from '../context/DrugReferenceContext';
import { useInventory } from '../context/InventoryContext';
import { db } from '../lib/firebase';
import {
  createBulkRestockRequests,
  recordBulkRestock,
  updateRestockRequestStatus,
} from '../lib/pharmacyService';
import {
  DRUG_CLASSIFICATIONS,
  getProductUnitLabel,
  MEDICATION_CATEGORIES,
} from '../lib/validation';
import type {
  Medication,
  RestockRequest,
  RestockUrgency,
} from '../types/pharmacy';

type StockFilter = 'all' | 'low' | 'out' | 'queued';

export function ShelfReplenishmentPage() {
  const { authReady, firebaseUser, profile, isAdmin, effectiveRole } = useAuth();
  const { medications, loading, lowStockMeds } = useInventory();
  const { references } = useDrugReferences();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [clsFilter, setClsFilter] = useState('All');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');

  const [batchQueue, setBatchQueue] = useState<Record<string, number>>({});
  const [urgency, setUrgency] = useState<RestockUrgency>('routine');
  const [referenceNote, setReferenceNote] = useState(
    'Multi-product shelf replenishment'
  );
  const [showQrScanner, setShowQrScanner] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [requests, setRequests] = useState<RestockRequest[]>([]);

  const uid = firebaseUser?.uid;
  const actorName =
    profile?.displayName ||
    firebaseUser?.displayName ||
    firebaseUser?.email ||
    'Pharmacy Staff';

  useEffect(() => {
    if (!authReady || !uid) return;
    const reqQuery = isAdmin
      ? query(
          collection(db, 'restockRequests'),
          orderBy('createdAt', 'desc'),
          limit(60)
        )
      : query(
          collection(db, 'restockRequests'),
          where('requestedByUid', '==', uid),
          limit(60)
        );

    const unsub = onSnapshot(
      reqQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as RestockRequest);
        list.sort(
          (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0)
        );
        setRequests(list);
      },
      () => setRequests([])
    );
    return unsub;
  }, [authReady, uid, isAdmin]);

  const refPackagingLookup = useMemo(() => {
    const bySku = new Map<
      string,
      { pcsPerBanig: number; banigPerBox: number; pcsPerBox: number }
    >();
    const byName = new Map<
      string,
      { pcsPerBanig: number; banigPerBox: number; pcsPerBox: number }
    >();
    for (const r of references) {
      const pcsPerBanig = Math.max(1, r.pcsPerBanig || 1);
      const banigPerBox = Math.max(1, r.banigPerBox || 1);
      const info = {
        pcsPerBanig,
        banigPerBox,
        pcsPerBox: pcsPerBanig * banigPerBox,
      };
      if (r.skuCode) bySku.set(r.skuCode.trim().toLowerCase(), info);
      if (r.brandName) byName.set(r.brandName.trim().toLowerCase(), info);
    }
    return { bySku, byName };
  }, [references]);

  function getMedPackaging(med: Medication) {
    const skuKey = med.ndcCode?.trim().toLowerCase();
    const nameKey = med.name?.trim().toLowerCase();
    return (
      (skuKey ? refPackagingLookup.bySku.get(skuKey) : undefined) ??
      (nameKey ? refPackagingLookup.byName.get(nameKey) : undefined) ?? {
        pcsPerBanig: 1,
        banigPerBox: 1,
        pcsPerBox: 1,
      }
    );
  }

  const filteredMedications = useMemo(() => {
    const q = search.trim().toLowerCase();
    return medications.filter((m) => {
      const cls = m.classification || 'Branded (Rx)';
      if (categoryFilter !== 'All' && m.category !== categoryFilter) return false;
      if (clsFilter !== 'All' && cls !== clsFilter) return false;
      if (stockFilter === 'low' && m.quantity > m.reorderThreshold) return false;
      if (stockFilter === 'out' && m.quantity > 0) return false;
      if (stockFilter === 'queued' && !(batchQueue[m.id] > 0)) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.genericName.toLowerCase().includes(q) ||
        m.ndcCode.toLowerCase().includes(q) ||
        m.batchNumber.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [medications, search, categoryFilter, clsFilter, stockFilter, batchQueue]);

  const queuedItems = useMemo(() => {
    const medMap = new Map(medications.map((m) => [m.id, m]));
    return Object.entries(batchQueue)
      .filter(([, qty]) => qty > 0)
      .map(([id, quantityToAdd]) => {
        const medication = medMap.get(id);
        return medication ? { medication, quantityToAdd } : null;
      })
      .filter(
        (entry): entry is { medication: Medication; quantityToAdd: number } =>
          entry !== null
      );
  }, [batchQueue, medications]);

  const totalQueuedUnits = useMemo(
    () => queuedItems.reduce((sum, item) => sum + item.quantityToAdd, 0),
    [queuedItems]
  );

  function incrementQueue(med: Medication, delta: number) {
    setErrorMsg(null);
    setFeedback(null);
    setBatchQueue((prev) => {
      const next = Math.max(0, Math.min(100000, (prev[med.id] || 0) + delta));
      if (next === 0) {
        const copy = { ...prev };
        delete copy[med.id];
        return copy;
      }
      return { ...prev, [med.id]: next };
    });
  }

  function setQueueQty(medId: string, qty: number) {
    setErrorMsg(null);
    setFeedback(null);
    const clean = Math.max(0, Math.min(100000, Math.round(qty) || 0));
    setBatchQueue((prev) => {
      if (clean <= 0) {
        const copy = { ...prev };
        delete copy[medId];
        return copy;
      }
      return { ...prev, [medId]: clean };
    });
  }

  function loadAllLowStock() {
    setErrorMsg(null);
    setFeedback(null);
    if (lowStockMeds.length === 0) return;
    setBatchQueue((prev) => {
      const next = { ...prev };
      for (const med of lowStockMeds) {
        if (!next[med.id]) {
          const pkg = getMedPackaging(med);
          const suggested =
            pkg.pcsPerBox > 1
              ? pkg.pcsPerBox
              : Math.max(10, med.reorderThreshold * 2);
          next[med.id] = suggested;
        }
      }
      return next;
    });
  }

  async function handleDirectAddStock() {
    if (!uid || !isAdmin || queuedItems.length === 0) return;
    setErrorMsg(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await recordBulkRestock({
        items: queuedItems,
        referenceNote,
        actorUid: uid,
        actorName,
        actorRole: effectiveRole,
      });
      setBatchQueue({});
      setFeedback(
        `Added +${res.totalUnitsAdded.toLocaleString()} total units across ${res.updatedCount} products to live inventory.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to add stocks for selected products.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitRestockRequests() {
    if (!uid || queuedItems.length === 0) return;
    setErrorMsg(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await createBulkRestockRequests({
        items: queuedItems,
        urgency,
        notes: referenceNote,
        actorUid: uid,
        actorName,
      });
      setBatchQueue({});
      setFeedback(
        `Submitted ${res.count} restock ${
          res.count === 1 ? 'request' : 'requests'
        } for administrator fulfillment.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to submit bulk restock requests.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFulfillRequest(req: RestockRequest) {
    if (!uid || !isAdmin) return;
    setBusyRequestId(req.id);
    setErrorMsg(null);
    try {
      await updateRestockRequestStatus({
        request: req,
        status: 'fulfilled',
        reviewerUid: uid,
        reviewerName: actorName,
      });
      setFeedback(
        `Fulfilled ${req.medicationName} (+${req.requestedQuantity} units added to stock).`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to fulfill restock request.'
      );
    } finally {
      setBusyRequestId(null);
    }
  }

  return (
    <AppShell
      breadcrumb="Seller Panel / Shelf Replenishment"
      primaryAction={
        <div className="flex items-center gap-2">
          {lowStockMeds.length > 0 && (
            <button
              type="button"
              onClick={loadAllLowStock}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <PackagePlus className="w-3.5 h-3.5 shrink-0" />
              <span>Select Low Stock ({lowStockMeds.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowQrScanner(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <QrCode className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Scan Box / Item QR</span>
          </button>
        </div>
      }
    >
      <div className="mb-5">
        <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
          Bulk Stock &amp; Shelf Replenishment
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Select multiple pharmacy products to replenish shelves by unit, banig, or box in one batch.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Catalog Products</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {medications.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Low / Out of Stock</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {lowStockMeds.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Products in Batch</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {queuedItems.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total Units to Add</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            +{totalQueuedUnits.toLocaleString()}
          </p>
        </div>
      </div>

      {feedback && (
        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{feedback}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium text-emerald-800 hover:text-emerald-950"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start mb-6">
        {/* Multi-Product Picker */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products by name, generic, SKU, or batch..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  aria-label="Filter by category"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
                >
                  <option value="All">All Categories ({medications.length})</option>
                  {MEDICATION_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <select
                  value={clsFilter}
                  onChange={(e) => setClsFilter(e.target.value)}
                  aria-label="Filter by classification"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
                >
                  <option value="All">All Classifications</option>
                  {DRUG_CLASSIFICATIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg text-xs">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'low', label: `Low (${lowStockMeds.length})` },
                    { id: 'out', label: 'Out' },
                    { id: 'queued', label: `Selected (${queuedItems.length})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStockFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                      stockFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-14 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : filteredMedications.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No products match your current filter.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[600px] overflow-y-auto">
              {filteredMedications.map((med) => {
                const queuedQty = batchQueue[med.id] || 0;
                const isSelected = queuedQty > 0;
                const low = med.quantity <= med.reorderThreshold;
                const pkg = getMedPackaging(med);
                const unitLabel = getProductUnitLabel(med.dosageForm, med.unit);
                const hasBanig = pkg.pcsPerBanig > 1;
                const hasBox = pkg.pcsPerBox > 1 && pkg.pcsPerBox !== pkg.pcsPerBanig;

                return (
                  <div
                    key={med.id}
                    className={`px-4 py-3 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                      isSelected ? 'bg-emerald-50/50' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() =>
                          isSelected
                            ? setQueueQty(med.id, 0)
                            : incrementQueue(
                                med,
                                pkg.pcsPerBox > 1 ? pkg.pcsPerBox : 10
                              )
                        }
                        aria-label={
                          isSelected
                            ? `Remove ${med.name} from replenishment batch`
                            : `Select ${med.name} for replenishment`
                        }
                        className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-emerald-700 border-emerald-700 text-white'
                            : 'bg-white border-slate-300 hover:border-emerald-600'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5" />}
                      </button>

                      <DrugThumbnail imageUrl={med.imageUrl} alt={med.name} size="md" />

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-medium text-sm text-slate-900 truncate">
                            {med.name}
                          </span>
                          <span className="text-xs font-mono text-slate-500">
                            {med.ndcCode}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                          <span className="truncate">{med.genericName}</span>
                          <span>·</span>
                          <span
                            className={`font-mono tabular-nums ${
                              med.quantity <= 0
                                ? 'text-red-700 font-semibold'
                                : low
                                  ? 'text-amber-700 font-medium'
                                  : 'text-slate-600'
                            }`}
                          >
                            Stock: {med.quantity} {unitLabel.plural} (Min{' '}
                            {med.reorderThreshold})
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0 font-mono tabular-nums">
                      {hasBanig ? (
                        <button
                          type="button"
                          onClick={() => incrementQueue(med, pkg.pcsPerBanig)}
                          className="px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap"
                        >
                          +Banig ({pkg.pcsPerBanig})
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => incrementQueue(med, 10)}
                          className="px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap"
                        >
                          +10
                        </button>
                      )}

                      {hasBox ? (
                        <button
                          type="button"
                          onClick={() => incrementQueue(med, pkg.pcsPerBox)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg whitespace-nowrap"
                        >
                          +Box ({pkg.pcsPerBox})
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => incrementQueue(med, 25)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg whitespace-nowrap"
                        >
                          +25
                        </button>
                      )}

                      {isSelected && (
                        <span className="px-2 py-1 text-xs font-semibold rounded bg-emerald-700 text-white">
                          +{queuedQty}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Batch Replenishment Queue */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <Boxes className="w-4 h-4 text-emerald-700" />
              <h2 className="text-sm font-semibold text-slate-900">
                Replenishment Batch ({queuedItems.length})
              </h2>
            </div>
            {queuedItems.length > 0 && (
              <button
                type="button"
                onClick={() => setBatchQueue({})}
                className="text-xs font-medium text-slate-500 hover:text-red-700"
              >
                Clear All
              </button>
            )}
          </div>

          {queuedItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 space-y-2">
              <p>
                Check products or click <strong>+Banig / +Box</strong> on the left to build a multi-product restock batch.
              </p>
              {lowStockMeds.length > 0 && (
                <button
                  type="button"
                  onClick={loadAllLowStock}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg"
                >
                  <PackagePlus className="w-3.5 h-3.5" />
                  <span>Auto-Load {lowStockMeds.length} Low-Stock Products</span>
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {queuedItems.map(({ medication, quantityToAdd }) => {
                const pkg = getMedPackaging(medication);
                const unitLabel = getProductUnitLabel(
                  medication.dosageForm,
                  medication.unit
                );
                return (
                  <div key={medication.id} className="py-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <DrugThumbnail
                          imageUrl={medication.imageUrl}
                          alt={medication.name}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {medication.name}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                            {medication.quantity} →{' '}
                            <strong className="text-emerald-700">
                              {medication.quantity + quantityToAdd}
                            </strong>{' '}
                            {unitLabel.plural}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => incrementQueue(medication, -1)}
                          className="p-1 border border-slate-200 rounded hover:bg-slate-100 text-slate-600"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={100000}
                          value={quantityToAdd}
                          onChange={(e) =>
                            setQueueQty(medication.id, Number(e.target.value))
                          }
                          className="w-16 text-center border border-slate-200 rounded py-1 text-xs font-mono tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => incrementQueue(medication, 1)}
                          className="p-1 border border-slate-200 rounded hover:bg-slate-100 text-slate-600"
                          aria-label="Increase quantity"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setQueueQty(medication.id, 0)}
                          className="p-1 text-slate-400 hover:text-red-700 ml-0.5"
                          aria-label="Remove from batch"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {(pkg.pcsPerBanig > 1 || pkg.pcsPerBox > 1) && (
                      <div className="flex items-center gap-1.5 pl-10 text-[11px] font-mono tabular-nums">
                        {pkg.pcsPerBanig > 1 && (
                          <button
                            type="button"
                            onClick={() => incrementQueue(medication, pkg.pcsPerBanig)}
                            className="px-2 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                          >
                            +Banig ({pkg.pcsPerBanig})
                          </button>
                        )}
                        {pkg.pcsPerBox > 1 && pkg.pcsPerBox !== pkg.pcsPerBanig && (
                          <button
                            type="button"
                            onClick={() => incrementQueue(medication, pkg.pcsPerBox)}
                            className="px-2 py-0.5 rounded border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200"
                          >
                            +Box ({pkg.pcsPerBox})
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-3 pt-3 border-t border-slate-200">
            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                Priority / Urgency
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(['routine', 'urgent', 'critical'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setUrgency(u)}
                    className={`py-1.5 text-xs font-medium rounded-lg border capitalize transition-colors ${
                      urgency === u
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Delivery / Shelf Reference Note
              </label>
              <input
                type="text"
                maxLength={200}
                value={referenceNote}
                onChange={(e) => setReferenceNote(e.target.value)}
                placeholder="e.g. Supplier DR-4092 · Morning counter refill"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-2 space-y-2">
            {isAdmin ? (
              <>
                <button
                  type="button"
                  disabled={queuedItems.length === 0 || submitting}
                  onClick={() => void handleDirectAddStock()}
                  className="w-full py-2.5 px-4 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <PackagePlus className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'Updating Inventory...'
                      : `Add Stocks Now (+${totalQueuedUnits.toLocaleString()} units)`}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={queuedItems.length === 0 || submitting}
                  onClick={() => void handleSubmitRestockRequests()}
                  className="w-full py-2 px-4 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Or Submit as Pending Request ({queuedItems.length})</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={queuedItems.length === 0 || submitting}
                  onClick={() => void handleSubmitRestockRequests()}
                  className="w-full py-2.5 px-4 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'Submitting Requests...'
                      : `Submit Bulk Restock Request (${queuedItems.length} products)`}
                  </span>
                </button>
                <p className="text-[11px] text-slate-500 text-center">
                  Requests appear immediately for Pharmacist / Admin approval and stock-in.
                </p>
              </>
            )}
          </div>
        </section>
      </div>

      {/* Live Replenishment Request Queue */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-emerald-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Recent Shelf Replenishment Requests ({requests.length})
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            {isAdmin ? 'All Staff Requests' : 'Your Submitted Requests'}
          </span>
        </div>

        {requests.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No shelf replenishment requests submitted yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4">Urgency</th>
                  <th className="py-3 px-4">Requested By</th>
                  <th className="py-3 px-4">Notes</th>
                  <th className="py-3 px-4">Status</th>
                  {isAdmin && <th className="py-3 px-4 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {requests.slice(0, 25).map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">
                        {req.medicationName}
                      </div>
                      <div className="text-xs font-mono text-slate-500">
                        {req.ndcCode}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                      +{req.requestedQuantity}
                    </td>
                    <td className="py-3 px-4 text-xs capitalize">
                      <span
                        className={`px-2 py-0.5 rounded font-medium ${
                          req.urgency === 'critical'
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : req.urgency === 'urgent'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {req.urgency}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">
                      {req.requestedByName}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate">
                      {req.notes || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs capitalize">
                      <span
                        className={`px-2 py-0.5 rounded font-medium ${
                          req.status === 'fulfilled'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : req.status === 'approved'
                              ? 'bg-sky-50 text-sky-800 border border-sky-200'
                              : req.status === 'declined'
                                ? 'bg-red-50 text-red-700 border border-red-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {req.status}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {req.status === 'pending' || req.status === 'approved' ? (
                          <button
                            type="button"
                            disabled={busyRequestId === req.id}
                            onClick={() => void handleFulfillRequest(req)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md disabled:opacity-50"
                          >
                            <PackagePlus className="w-3.5 h-3.5" />
                            <span>Fulfill &amp; Add Stock</span>
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Closed</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showQrScanner && (
        <MedicineQrScannerModal
          medications={medications}
          title="Scan Medicine QR to Replenish"
          subtitle="Scan a medicine batch QR label to queue 1 box (or 10 pcs) into your replenishment batch."
          actionLabel="Add to Replenishment"
          onSelectMedication={(med) => {
            const pkg = getMedPackaging(med);
            incrementQueue(med, pkg.pcsPerBox > 1 ? pkg.pcsPerBox : 10);
          }}
          onClose={() => setShowQrScanner(false)}
        />
      )}
    </AppShell>
  );
}
