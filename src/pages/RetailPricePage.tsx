import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  History,
  PackagePlus,
  Percent,
  RotateCcw,
  Save,
  Scale,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Tag,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DrugThumbnail } from '../components/DrugThumbnail';
import { useAuth } from '../context/AuthContext';
import { useDrugReferences } from '../context/DrugReferenceContext';
import { useInventory } from '../context/InventoryContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  stockCatalogFromReferences,
  updateRetailPrices,
} from '../lib/pharmacyService';
import {
  compareOwnerVsMemoSrp,
  getPhMemoSrp,
} from '../lib/phMemoSrp';
import {
  buildGooglePriceSearchUrl,
  calculateMarginPct,
  DRUG_CLASSIFICATIONS,
  formatCurrency,
  getProductUnitLabel,
  MEDICATION_CATEGORIES,
} from '../lib/validation';
import type { Medication, PriceChangeLog } from '../types/pharmacy';

type PageTab = 'pricing' | 'catalog_compare' | 'history';
type MarginFilter =
  | 'all'
  | 'pending'
  | 'above_srp'
  | 'below_at_srp'
  | 'eo_capped'
  | 'low_margin'
  | 'rx'
  | 'otc';
type BulkMode =
  | 'pct_change'
  | 'fixed_change'
  | 'cost_markup'
  | 'target_margin'
  | 'memo_srp';
type RoundingMode = 'exact' | 'quarter' | 'half' | 'peso';

function applyRounding(value: number, mode: RoundingMode): number {
  const safe = Math.max(0, Math.min(100000, value));
  if (mode === 'quarter') return Number((Math.round(safe * 4) / 4).toFixed(2));
  if (mode === 'half') return Number((Math.round(safe * 2) / 2).toFixed(2));
  if (mode === 'peso') return Number(Math.round(safe).toFixed(2));
  return Number(safe.toFixed(2));
}

function getEffectiveRetail(med: Medication): number {
  return Number((med.retailPrice ?? med.unitCost * 1.5).toFixed(2));
}

function formatPriceTimestamp(log: PriceChangeLog): string {
  const ts = log.createdAt;
  if (!ts) return 'Just now';
  const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date();
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function BulkAdjustModal({
  targetMedications,
  onClose,
  onLoadDrafts,
  onSaveDirectly,
}: {
  targetMedications: Medication[];
  onClose: () => void;
  onLoadDrafts: (nextPrices: Record<string, string>, reason: string) => void;
  onSaveDirectly: (
    updates: Array<{ medication: Medication; newPrice: number }>,
    reason: string,
    syncRef: boolean
  ) => Promise<void>;
}) {
  const [mode, setMode] = useState<BulkMode>('pct_change');
  const [amountValue, setAmountValue] = useState<number>(10);
  const [rounding, setRounding] = useState<RoundingMode>('exact');
  const [reason, setReason] = useState('Scheduled retail price adjustment');
  const [syncRef, setSyncRef] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previews = useMemo(() => {
    return targetMedications.map((med) => {
      const current = getEffectiveRetail(med);
      const memo = getPhMemoSrp(med);
      let rawNext = current;
      if (mode === 'pct_change') {
        rawNext = current * (1 + amountValue / 100);
      } else if (mode === 'fixed_change') {
        rawNext = current + amountValue;
      } else if (mode === 'cost_markup') {
        rawNext = med.unitCost * (1 + amountValue / 100);
      } else if (mode === 'target_margin') {
        const clampedMargin = Math.min(95, Math.max(0, amountValue));
        rawNext = med.unitCost / (1 - clampedMargin / 100);
      } else if (mode === 'memo_srp') {
        rawNext = memo.srp * (1 + amountValue / 100);
      }
      const nextPrice = applyRounding(rawNext, rounding);
      return {
        medication: med,
        currentPrice: current,
        memoSrp: memo.srp,
        newPrice: nextPrice,
        changed: nextPrice !== current,
      };
    });
  }, [targetMedications, mode, amountValue, rounding]);

  const changedItems = useMemo(
    () => previews.filter((p) => p.changed),
    [previews]
  );

  async function handleSaveNow(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (changedItems.length === 0) {
      setError('No prices changed under the current adjustment formula.');
      return;
    }
    setBusy(true);
    try {
      await onSaveDirectly(
        changedItems.map((p) => ({
          medication: p.medication,
          newPrice: p.newPrice,
        })),
        reason.trim() || 'Bulk retail price adjustment',
        syncRef
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to apply bulk price update.');
      setBusy(false);
    }
  }

  function handleLoadIntoTable() {
    const nextDrafts: Record<string, string> = {};
    for (const p of changedItems) {
      nextDrafts[p.medication.id] = p.newPrice.toFixed(2);
    }
    onLoadDrafts(nextDrafts, reason.trim());
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Bulk Adjust Selling Prices
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Applies to {targetMedications.length} targeted medication(s) in current selection.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
            aria-label="Close bulk pricing modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSaveNow} className="p-6 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Pricing Formula
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {(
                [
                  ['memo_srp', 'PH Memo SRP'],
                  ['pct_change', '% Change (+/-)'],
                  ['fixed_change', 'Fixed ₱ (+/-)'],
                  ['cost_markup', 'Cost + Markup %'],
                  ['target_margin', 'Target Margin %'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setMode(id);
                    if (id === 'memo_srp') {
                      setAmountValue(0);
                      setReason('Aligned owner selling price with Philippine Memo SRP');
                    } else if (id === 'pct_change') setAmountValue(10);
                    else if (id === 'fixed_change') setAmountValue(1);
                    else if (id === 'cost_markup') setAmountValue(35);
                    else setAmountValue(30);
                  }}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    mode === id
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {mode === 'memo_srp'
                  ? 'Offset from PH Memo SRP (%)'
                  : mode === 'pct_change'
                    ? 'Percentage Change (%)'
                    : mode === 'fixed_change'
                      ? 'Peso Adjustment (₱)'
                      : mode === 'cost_markup'
                        ? 'Markup Over Unit Cost (%)'
                        : 'Desired Profit Margin (%)'}
              </label>
              <input
                type="number"
                step="0.01"
                min={mode === 'target_margin' ? 0 : mode === 'cost_markup' ? 0 : -90}
                max={mode === 'target_margin' ? 95 : 10000}
                required
                value={amountValue}
                onChange={(e) => setAmountValue(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:border-emerald-700 focus:outline-none"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                {mode === 'memo_srp' && 'Use 0% to match exact PH Memo SRP, or e.g. -5% to price below Memo SRP.'}
                {mode === 'pct_change' && 'Use negative numbers (e.g. -10) to discount prices.'}
                {mode === 'fixed_change' && 'Use negative numbers (e.g. -0.50) to lower prices.'}
                {mode === 'cost_markup' && 'Calculates Unit Cost × (1 + Markup%).'}
                {mode === 'target_margin' && 'Calculates Unit Cost ÷ (1 - Margin%).'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Price Rounding Rule
              </label>
              <select
                value={rounding}
                onChange={(e) => setRounding(e.target.value as RoundingMode)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              >
                <option value="exact">Exact Centavos (₱0.01)</option>
                <option value="quarter">Nearest ₱0.25</option>
                <option value="half">Nearest ₱0.50</option>
                <option value="peso">Nearest Whole Peso (₱1.00)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Price Change Reason / Audit Note
            </label>
            <input
              type="text"
              maxLength={160}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Updated wholesale supplier cost or seasonal discount"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={syncRef}
              onChange={(e) => setSyncRef(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
            />
            <span>Also update Drug Reference auto-fill default selling price</span>
          </label>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden">
            <div className="px-3.5 py-2 border-b border-slate-200 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">
                Live Preview ({changedItems.length} of {targetMedications.length} will change)
              </span>
              <span className="text-slate-500">Showing up to 6 items</span>
            </div>
            {changedItems.length === 0 ? (
              <p className="p-4 text-xs text-slate-500 text-center">
                No retail prices differ from current values.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 bg-white text-xs">
                {changedItems.slice(0, 6).map((item) => (
                  <div
                    key={item.medication.id}
                    className="px-3.5 py-2 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">
                        {item.medication.name}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        Cost {formatCurrency(item.medication.unitCost)} · New Margin{' '}
                        {calculateMarginPct(item.medication.unitCost, item.newPrice)}%
                      </p>
                    </div>
                    <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                      <span className="text-slate-400 line-through">
                        {formatCurrency(item.currentPrice)}
                      </span>
                      <ArrowRight className="w-3 h-3 text-slate-400" />
                      <span className="font-semibold text-emerald-700">
                        {formatCurrency(item.newPrice)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg border border-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={changedItems.length === 0}
              onClick={handleLoadIntoTable}
              className="px-4 py-2 text-sm font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg disabled:opacity-50"
            >
              Preview in Table
            </button>
            <button
              type="submit"
              disabled={busy || changedItems.length === 0}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
            >
              {busy ? 'Applying...' : `Apply & Save (${changedItems.length})`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function RetailPricePage() {
  const { authReady, firebaseUser, profile, isAdmin, effectiveRole } = useAuth();
  const { medications, loading } = useInventory();
  const { references } = useDrugReferences();

  const [activeTab, setActiveTab] = useState<PageTab>('pricing');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [classificationFilter, setClassificationFilter] = useState('All');
  const [marginFilter, setMarginFilter] = useState<MarginFilter>('all');

  const [draftPrices, setDraftPrices] = useState<Record<string, string>>({});
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [changeReason, setChangeReason] = useState('');
  const [syncDrugReference, setSyncDrugReference] = useState(true);

  const [priceLogs, setPriceLogs] = useState<PriceChangeLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [stockingCatalog, setStockingCatalog] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const uid = firebaseUser?.uid;
  const adminAuthorized = isAdmin && effectiveRole === 'admin';
  const actorName =
    profile?.displayName || firebaseUser?.displayName || firebaseUser?.email || 'Administrator';

  useEffect(() => {
    if (!authReady || !uid || !adminAuthorized) {
      setLogsLoading(false);
      return;
    }

    const q = query(
      collection(db, 'priceChanges'),
      orderBy('createdAt', 'desc'),
      limit(150)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setPriceLogs(snap.docs.map((d) => d.data() as PriceChangeLog));
        setLogsLoading(false);
      },
      (error) => {
        setLogsLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'priceChanges');
      }
    );
    return unsub;
  }, [authReady, uid, adminAuthorized]);

  function notify(msg: string) {
    setErrorMsg(null);
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 5000);
  }

  function getDraftValue(med: Medication): string {
    if (Object.prototype.hasOwnProperty.call(draftPrices, med.id)) {
      return draftPrices[med.id];
    }
    return getEffectiveRetail(med).toFixed(2);
  }

  function getParsedDraftPrice(med: Medication): number | null {
    const raw = getDraftValue(med).trim();
    if (raw === '') return null;
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0 || num > 100000) return null;
    return Number(num.toFixed(2));
  }

  const pendingChanges = useMemo(() => {
    const items: Array<{ medication: Medication; newPrice: number }> = [];
    for (const med of medications) {
      if (!Object.prototype.hasOwnProperty.call(draftPrices, med.id)) continue;
      const parsed = getParsedDraftPrice(med);
      if (parsed === null) continue;
      if (parsed !== getEffectiveRetail(med)) {
        items.push({ medication: med, newPrice: parsed });
      }
    }
    return items;
  }, [medications, draftPrices]);

  const pendingMap = useMemo(
    () => new Set(pendingChanges.map((p) => p.medication.id)),
    [pendingChanges]
  );

  // Unified comparison across ALL 206+ catalog products (using live Inventory Owner Price when stocked)
  const medBySku = useMemo(() => {
    const map = new Map<string, Medication>();
    for (const m of medications) {
      if (m.ndcCode) map.set(m.ndcCode.trim().toLowerCase(), m);
    }
    return map;
  }, [medications]);

  const medByName = useMemo(() => {
    const map = new Map<string, Medication>();
    for (const m of medications) {
      if (m.name) map.set(m.name.trim().toLowerCase(), m);
    }
    return map;
  }, [medications]);

  const allProductComparisons = useMemo(() => {
    return references.map((ref) => {
      const stockedMed =
        medBySku.get(ref.skuCode.trim().toLowerCase()) ||
        medByName.get(ref.brandName.trim().toLowerCase()) ||
        null;
      const ownerPrice = stockedMed
        ? getEffectiveRetail(stockedMed)
        : Number(ref.retailPrice.toFixed(2));
      const unitCost = stockedMed ? stockedMed.unitCost : ref.unitCost;
      const memo = getPhMemoSrp({
        skuCode: ref.skuCode,
        genericName: ref.genericName,
        category: ref.category,
        classification: ref.classification,
        unitCost,
        retailPrice: ownerPrice,
      });
      const comparison = compareOwnerVsMemoSrp(ownerPrice, memo);
      const packQty = stockedMed
        ? stockedMed.quantity
        : Math.max(
            1,
            Math.round(ref.boxes || 1) *
              Math.round(ref.banigPerBox || 1) *
              Math.round(ref.pcsPerBanig || 1)
          );
      const unitProfit = Number((ownerPrice - unitCost).toFixed(2));
      const itemTotalProfit = Number((unitProfit * packQty).toFixed(2));
      return {
        ref,
        stockedMed,
        ownerPrice,
        unitCost,
        packQty,
        unitProfit,
        itemTotalProfit,
        memo,
        comparison,
        marginPct: calculateMarginPct(unitCost, ownerPrice),
      };
    });
  }, [references, medBySku, medByName]);

  const metrics = useMemo(() => {
    let sumRetail = 0;
    let sumMargin = 0;
    let lowMarginCount = 0;
    let totalStockCost = 0;
    let totalStockRetail = 0;
    for (const m of medications) {
      const retail = getEffectiveRetail(m);
      const margin = calculateMarginPct(m.unitCost, retail);
      sumRetail += retail;
      sumMargin += margin;
      totalStockCost += m.unitCost * m.quantity;
      totalStockRetail += retail * m.quantity;
      if (margin < 15 || retail < m.unitCost) {
        lowMarginCount += 1;
      }
    }

    let compliantCatalogCount = 0;
    let overCapCatalogCount = 0;
    let aboveCatalogCount = 0;
    let totalCatalogProfit = 0;
    for (const row of allProductComparisons) {
      totalCatalogProfit += row.itemTotalProfit;
      if (row.comparison.status === 'below' || row.comparison.status === 'match') {
        compliantCatalogCount += 1;
      } else if (row.comparison.status === 'over_cap') {
        overCapCatalogCount += 1;
      } else {
        aboveCatalogCount += 1;
      }
    }

    const totalCatalog = allProductComparisons.length;
    return {
      avgRetail: medications.length > 0 ? sumRetail / medications.length : 0,
      avgMargin: medications.length > 0 ? Math.round(sumMargin / medications.length) : 0,
      lowMarginCount,
      totalStockCost: Number(totalStockCost.toFixed(2)),
      totalStockRetail: Number(totalStockRetail.toFixed(2)),
      totalStockProfit: Number((totalStockRetail - totalStockCost).toFixed(2)),
      totalCatalogProfit: Number(totalCatalogProfit.toFixed(2)),
      compliantCatalogCount,
      compliantCatalogPct:
        totalCatalog > 0 ? Math.round((compliantCatalogCount / totalCatalog) * 100) : 100,
      overCapCatalogCount,
      aboveCatalogCount,
      totalCatalog,
    };
  }, [medications, allProductComparisons]);

  const filteredMedications = useMemo(() => {
    const q = search.trim().toLowerCase();
    return medications.filter((m) => {
      const cls = m.classification || 'Branded (Rx)';
      if (categoryFilter !== 'All' && m.category !== categoryFilter) return false;
      if (classificationFilter !== 'All' && cls !== classificationFilter) return false;

      const retail = getEffectiveRetail(m);
      const margin = calculateMarginPct(m.unitCost, retail);
      const memo = getPhMemoSrp(m);
      const cmp = compareOwnerVsMemoSrp(retail, memo);

      if (marginFilter === 'pending' && !pendingMap.has(m.id)) return false;
      if (marginFilter === 'above_srp' && cmp.status !== 'above' && cmp.status !== 'over_cap') {
        return false;
      }
      if (marginFilter === 'below_at_srp' && cmp.status !== 'below' && cmp.status !== 'match') {
        return false;
      }
      if (marginFilter === 'eo_capped' && !memo.isCeilingCapped) return false;
      if (marginFilter === 'low_margin' && margin >= 15 && retail >= m.unitCost) {
        return false;
      }
      if (marginFilter === 'rx' && cls !== 'Branded (Rx)') return false;
      if (marginFilter === 'otc' && cls !== 'Over-the-Counter (OTC)') return false;

      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.genericName.toLowerCase().includes(q) ||
        m.ndcCode.toLowerCase().includes(q) ||
        m.batchNumber.toLowerCase().includes(q) ||
        (m.manufacturer || m.supplierName).toLowerCase().includes(q) ||
        memo.authority.toLowerCase().includes(q)
      );
    });
  }, [
    medications,
    search,
    categoryFilter,
    classificationFilter,
    marginFilter,
    pendingMap,
  ]);

  const filteredCatalogComparisons = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allProductComparisons.filter((row) => {
      const cls = row.ref.classification || 'Branded (Rx)';
      if (categoryFilter !== 'All' && row.ref.category !== categoryFilter) return false;
      if (classificationFilter !== 'All' && cls !== classificationFilter) return false;

      if (
        marginFilter === 'above_srp' &&
        row.comparison.status !== 'above' &&
        row.comparison.status !== 'over_cap'
      ) {
        return false;
      }
      if (
        marginFilter === 'below_at_srp' &&
        row.comparison.status !== 'below' &&
        row.comparison.status !== 'match'
      ) {
        return false;
      }
      if (marginFilter === 'eo_capped' && !row.memo.isCeilingCapped) return false;
      if (
        marginFilter === 'low_margin' &&
        row.marginPct >= 15 &&
        row.ownerPrice >= row.unitCost
      ) {
        return false;
      }
      if (marginFilter === 'rx' && cls !== 'Branded (Rx)') return false;
      if (marginFilter === 'otc' && cls !== 'Over-the-Counter (OTC)') return false;

      if (!q) return true;
      return (
        row.ref.brandName.toLowerCase().includes(q) ||
        row.ref.genericName.toLowerCase().includes(q) ||
        row.ref.skuCode.toLowerCase().includes(q) ||
        row.ref.manufacturer.toLowerCase().includes(q) ||
        row.memo.authority.toLowerCase().includes(q) ||
        row.ref.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [
    allProductComparisons,
    search,
    categoryFilter,
    classificationFilter,
    marginFilter,
  ]);

  const filteredInventorySummary = useMemo(() => {
    let totalUnits = 0;
    let totalCost = 0;
    let totalSelling = 0;
    for (const med of filteredMedications) {
      const raw = Object.prototype.hasOwnProperty.call(draftPrices, med.id)
        ? Number(draftPrices[med.id])
        : getEffectiveRetail(med);
      const effectivePrice =
        Number.isFinite(raw) && raw >= 0 && raw <= 100000
          ? Number(raw.toFixed(2))
          : getEffectiveRetail(med);
      totalUnits += med.quantity;
      totalCost += med.unitCost * med.quantity;
      totalSelling += effectivePrice * med.quantity;
    }
    const totalProfit = totalSelling - totalCost;
    return {
      totalUnits,
      totalCost: Number(totalCost.toFixed(2)),
      totalSelling: Number(totalSelling.toFixed(2)),
      totalProfit: Number(totalProfit.toFixed(2)),
      marginPct: calculateMarginPct(totalCost, totalSelling),
    };
  }, [filteredMedications, draftPrices]);

  const filteredCatalogSummary = useMemo(() => {
    let totalUnits = 0;
    let totalCost = 0;
    let totalSelling = 0;
    for (const row of filteredCatalogComparisons) {
      totalUnits += row.packQty;
      totalCost += row.unitCost * row.packQty;
      totalSelling += row.ownerPrice * row.packQty;
    }
    const totalProfit = totalSelling - totalCost;
    return {
      totalUnits,
      totalCost: Number(totalCost.toFixed(2)),
      totalSelling: Number(totalSelling.toFixed(2)),
      totalProfit: Number(totalProfit.toFixed(2)),
      marginPct: calculateMarginPct(totalCost, totalSelling),
    };
  }, [filteredCatalogComparisons]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return priceLogs;
    return priceLogs.filter(
      (log) =>
        log.medicationName.toLowerCase().includes(q) ||
        log.ndcCode.toLowerCase().includes(q) ||
        log.batchNumber.toLowerCase().includes(q) ||
        log.reason.toLowerCase().includes(q) ||
        log.changedByName.toLowerCase().includes(q)
    );
  }, [priceLogs, search]);

  const allFilteredSelected =
    filteredMedications.length > 0 &&
    filteredMedications.every((m) => selectedIds.has(m.id));

  function toggleSelectAllFiltered() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const m of filteredMedications) next.delete(m.id);
      } else {
        for (const m of filteredMedications) next.add(m.id);
      }
      return next;
    });
  }

  function toggleSelectOne(medId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(medId)) next.delete(medId);
      else next.add(medId);
      return next;
    });
  }

  function updateRowDraft(medId: string, value: string) {
    setDraftPrices((prev) => ({
      ...prev,
      [medId]: value,
    }));
  }

  function clearRowDraft(medId: string) {
    setDraftPrices((prev) => {
      const copy = { ...prev };
      delete copy[medId];
      return copy;
    });
  }

  async function handleSaveSingleRow(med: Medication) {
    if (!uid) return;
    const parsed = getParsedDraftPrice(med);
    if (parsed === null) {
      setErrorMsg(`Enter a valid Peso selling price between ₱0 and ₱100,000 for ${med.name}.`);
      return;
    }
    if (parsed === getEffectiveRetail(med)) {
      clearRowDraft(med.id);
      return;
    }

    setSavingId(med.id);
    setErrorMsg(null);
    try {
      const res = await updateRetailPrices({
        updates: [{ medication: med, newPrice: parsed }],
        reason: changeReason.trim() || `Updated selling price for ${med.name}`,
        syncDrugReference,
        references,
        actorUid: uid,
        actorName,
      });
      clearRowDraft(med.id);
      notify(
        `Updated selling price for ${med.name} to ${formatCurrency(parsed)}${
          res.syncedRefCount > 0 ? ' and synced Drug Reference.' : '.'
        }`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save selling price.');
    } finally {
      setSavingId(null);
    }
  }

  async function handleSaveAllPending() {
    if (!uid || pendingChanges.length === 0) return;
    setSavingAll(true);
    setErrorMsg(null);
    try {
      const res = await updateRetailPrices({
        updates: pendingChanges,
        reason: changeReason.trim() || 'Batch retail price update',
        syncDrugReference,
        references,
        actorUid: uid,
        actorName,
      });
      setDraftPrices({});
      notify(
        `Saved ${res.updatedCount} selling price update(s)${
          res.syncedRefCount > 0
            ? ` and updated ${res.syncedRefCount} Drug Reference template(s).`
            : '.'
        }`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save price updates.');
    } finally {
      setSavingAll(false);
    }
  }

  async function handleSnapToMemoSrp(med: Medication) {
    if (!uid) return;
    const memo = getPhMemoSrp(med);
    setSavingId(med.id);
    setErrorMsg(null);
    try {
      const res = await updateRetailPrices({
        updates: [{ medication: med, newPrice: memo.srp }],
        reason: `Matched ${memo.referenceLabel} (${formatCurrency(memo.srp)})`,
        syncDrugReference,
        references,
        actorUid: uid,
        actorName,
      });
      clearRowDraft(med.id);
      notify(
        `Aligned ${med.name} owner price to PH Memo SRP (${formatCurrency(memo.srp)})${
          res.syncedRefCount > 0 ? ' and synced Drug Reference.' : '.'
        }`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to apply PH Memo SRP.');
    } finally {
      setSavingId(null);
    }
  }

  async function handleStockAllUnlisted() {
    if (!uid) return;
    setStockingCatalog(true);
    setErrorMsg(null);
    try {
      const res = await stockCatalogFromReferences({
        existingMedications: medications,
        references,
        actorUid: uid,
      });
      if (res.addedCount === 0) {
        notify('All catalog products are already stocked in Inventory & POS.');
      } else {
        notify(`Stocked ${res.addedCount} unlisted pharmacy product(s) into Inventory & POS.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to stock unlisted products.');
    } finally {
      setStockingCatalog(false);
    }
  }

  const bulkTargetMeds = useMemo(() => {
    if (selectedIds.size > 0) {
      return medications.filter((m) => selectedIds.has(m.id));
    }
    return filteredMedications;
  }, [medications, filteredMedications, selectedIds]);

  if (!adminAuthorized) {
    return (
      <AppShell breadcrumb="Admin Panel / Retail Price Management" hideAlertBanner>
        <div className="bg-white border border-slate-200 rounded-xl p-10 max-w-lg mx-auto text-center mt-8">
          <ShieldAlert className="w-8 h-8 text-red-700 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-slate-900 mb-2">
            Administrator access required
          </h2>
          <p className="text-sm text-slate-600 mb-6 leading-relaxed">
            Only Pharmacy Administrators can modify retail selling prices and profit margins.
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

  return (
    <AppShell
      breadcrumb="Admin Panel / Retail Price Management"
      primaryAction={
        <button
          type="button"
          disabled={bulkTargetMeds.length === 0}
          onClick={() => setShowBulkModal(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
          <span>
            Bulk Adjust Prices
            {selectedIds.size > 0 ? ` (${selectedIds.size})` : ''}
          </span>
        </button>
      }
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Retail Price Management &amp; PH Memo SRP
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Compare Philippine DOH / EO 104-155 / DTI Suggested Retail Prices against Owner selling prices across all {references.length} products.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/75 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('pricing')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'pricing'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            <span>Owner Inventory ({medications.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('catalog_compare')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'catalog_compare'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>All Products vs PH Memo ({references.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'history'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Price History ({priceLogs.length})</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{feedback}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-700 hover:text-emerald-900"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800 flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-700 hover:text-red-900"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">Stocked vs Full Catalog</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {medications.length}{' '}
            <span className="text-sm font-normal text-slate-400">/ {metrics.totalCatalog}</span>
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {pendingChanges.length > 0
              ? `${pendingChanges.length} unsaved price draft(s)`
              : `${metrics.totalCatalog} products have PH Memo SRP`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">PH Memo SRP Alignment</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {metrics.compliantCatalogPct}%{' '}
            <span className="text-xs font-sans font-medium text-emerald-700">
              ({metrics.compliantCatalogCount}/{metrics.totalCatalog})
            </span>
          </p>
          <p
            className={`text-xs mt-1 tabular-nums ${
              metrics.overCapCatalogCount > 0 ? 'text-red-700 font-medium' : 'text-slate-500'
            }`}
          >
            {metrics.overCapCatalogCount > 0
              ? `${metrics.overCapCatalogCount} above EO 104/155 cap · ${metrics.aboveCatalogCount} above SRP`
              : `${metrics.aboveCatalogCount} item(s) priced above Memo SRP`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">
            Total Inventory Profit &amp; Margin
          </p>
          <p className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {metrics.totalStockProfit >= 0 ? '+' : ''}
            {formatCurrency(metrics.totalStockProfit)}
          </p>
          <p
            className={`text-xs mt-1 tabular-nums ${
              metrics.lowMarginCount > 0 ? 'text-amber-700 font-medium' : 'text-slate-500'
            }`}
          >
            Avg Margin {metrics.avgMargin}% (Avg {formatCurrency(metrics.avgRetail)})
            {metrics.lowMarginCount > 0
              ? ` · ${metrics.lowMarginCount} low margin`
              : ''}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">Price Updates Logged</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {priceLogs.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">Immutable admin audit trail</p>
        </div>
      </section>

      {activeTab === 'pricing' ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Search & Filters */}
          <div className="p-4 sm:p-5 border-b border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[240px] max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search medicine, generic, SKU, batch, manufacturer..."
                  className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  aria-label="Filter by therapeutic category"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
                >
                  <option value="All">All Categories</option>
                  {MEDICATION_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  value={classificationFilter}
                  onChange={(e) => setClassificationFilter(e.target.value)}
                  aria-label="Filter by product classification"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
                >
                  <option value="All">All Classifications</option>
                  {DRUG_CLASSIFICATIONS.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={bulkTargetMeds.length === 0}
                  onClick={() => setShowBulkModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <Percent className="w-3.5 h-3.5 text-emerald-700" />
                  <span>
                    Bulk Formula{selectedIds.size > 0 ? ` (${selectedIds.size})` : ''}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    ['all', 'All Items'],
                    ['pending', `Pending (${pendingChanges.length})`],
                    ['above_srp', 'Above Memo SRP'],
                    ['below_at_srp', 'At / Below SRP'],
                    ['eo_capped', 'EO 104/155 Cap'],
                    ['low_margin', 'Low Margin'],
                    ['rx', 'Branded (Rx)'],
                    ['otc', 'OTC'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMarginFilter(key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      marginFilter === key
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncDrugReference}
                    onChange={(e) => setSyncDrugReference(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                  />
                  <span>Sync updated selling price to Drug Reference</span>
                </label>

                <input
                  type="text"
                  maxLength={160}
                  value={changeReason}
                  onChange={(e) => setChangeReason(e.target.value)}
                  placeholder="Optional reason for audit log..."
                  className="w-56 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            {pendingChanges.length > 0 && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-medium text-emerald-900">
                  <strong>{pendingChanges.length}</strong> selling price change(s) ready to save and push live to POS Checkout.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDraftPrices({})}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Discard Drafts</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingAll}
                    onClick={() => void handleSaveAllPending()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingAll ? 'Saving All...' : `Save All (${pendingChanges.length})`}</span>
                  </button>
                </div>
              </div>
            )}

            {filteredMedications.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-slate-600 font-medium">
                  All Listed Products ({filteredMedications.length} items ·{' '}
                  <span className="font-mono tabular-nums">
                    {filteredInventorySummary.totalUnits.toLocaleString()}
                  </span>{' '}
                  units)
                </span>
                <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                  <span className="text-slate-600">
                    Total Cost:{' '}
                    <strong className="text-slate-900">
                      {formatCurrency(filteredInventorySummary.totalCost)}
                    </strong>
                  </span>
                  <span className="text-slate-600">
                    Total Selling:{' '}
                    <strong className="text-slate-900">
                      {formatCurrency(filteredInventorySummary.totalSelling)}
                    </strong>
                  </span>
                  <span
                    className={
                      filteredInventorySummary.totalProfit >= 0
                        ? 'text-emerald-700 font-semibold'
                        : 'text-red-700 font-semibold'
                    }
                  >
                    Total Profit (All Items):{' '}
                    {filteredInventorySummary.totalProfit >= 0 ? '+' : ''}
                    {formatCurrency(filteredInventorySummary.totalProfit)} (
                    {filteredInventorySummary.marginPct}%)
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Pricing Table */}
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-14 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : filteredMedications.length === 0 ? (
            <div className="p-12 text-center">
              <Tag className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-base font-medium text-slate-900 mb-1">
                {medications.length === 0
                  ? 'No medications in inventory to price yet'
                  : 'No medications match the active filters'}
              </p>
              <p className="text-sm text-slate-500 max-w-md mx-auto mb-5">
                {medications.length === 0
                  ? 'Add medication batches in Inventory & Stock first, then manage selling prices here.'
                  : 'Try clearing your search or switching filter tabs.'}
              </p>
              {medications.length === 0 && (
                <Link
                  to="/"
                  className="inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  Go to Inventory &amp; Stock
                </Link>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 pl-4 pr-2 w-9">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        aria-label="Select all filtered medications"
                        className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                      />
                    </th>
                    <th className="py-3 px-3">Product &amp; SKU</th>
                    <th className="py-3 px-3 text-right">Unit Cost</th>
                    <th className="py-3 px-3 text-right">PH Memo SRP</th>
                    <th className="py-3 px-4">Owner Price (₱)</th>
                    <th className="py-3 px-3 text-right">Owner vs Memo &amp; Profit</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredMedications.map((med) => {
                    const currentRetail = getEffectiveRetail(med);
                    const draftStr = getDraftValue(med);
                    const parsedDraft = getParsedDraftPrice(med);
                    const effectivePreview = parsedDraft ?? currentRetail;
                    const isDirty = parsedDraft !== null && parsedDraft !== currentRetail;
                    const isInvalid =
                      Object.prototype.hasOwnProperty.call(draftPrices, med.id) &&
                      parsedDraft === null;

                    const memo = getPhMemoSrp(med);
                    const srpComparison = compareOwnerVsMemoSrp(effectivePreview, memo);
                    const unitProfit = effectivePreview - med.unitCost;
                    const itemTotalProfit = Number((unitProfit * med.quantity).toFixed(2));
                    const unitLabel = getProductUnitLabel(med.dosageForm, med.unit);
                    const marginPct = calculateMarginPct(med.unitCost, effectivePreview);
                    const isLoss = effectivePreview < med.unitCost;
                    const isThinMargin = !isLoss && marginPct < 15;
                    const needsRx = (med.classification || 'Branded (Rx)') === 'Branded (Rx)';
                    const googleSearch = buildGooglePriceSearchUrl({
                      name: med.name,
                      genericName: med.genericName,
                      dosageForm: med.dosageForm,
                    });

                    return (
                      <tr
                        key={med.id}
                        className={`transition-colors ${
                          isDirty ? 'bg-emerald-50/40' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-3.5 pl-4 pr-2 align-middle">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(med.id)}
                            onChange={() => toggleSelectOne(med.id)}
                            aria-label={`Select ${med.name}`}
                            className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                          />
                        </td>

                        <td className="py-3.5 px-3">
                          <div className="flex items-start gap-3">
                            <DrugThumbnail imageUrl={med.imageUrl} alt={med.name} size="md" />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="font-semibold text-slate-900">{med.name}</p>
                                {needsRx && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-[10px] font-semibold text-amber-900">
                                    <FileCheck2 className="w-3 h-3 text-amber-700" />
                                    <span>Needs Prescription (Rx)</span>
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {med.genericName} · {med.dosageForm} · {med.classification || 'Branded (Rx)'}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 mt-1">
                                <span className="text-xs font-mono text-slate-500 tabular-nums">
                                  {med.ndcCode} · {med.batchNumber} · {med.quantity} {med.unit}
                                </span>
                                <a
                                  href={googleSearch.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={`Search Google price for: ${googleSearch.query}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-medium text-blue-700 transition-colors"
                                >
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                  <span>Google Price</span>
                                </a>
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {formatCurrency(med.unitCost)}
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono tabular-nums">
                          <div className="font-semibold text-slate-900">
                            {formatCurrency(memo.srp)}
                          </div>
                          <div
                            className={`text-[11px] font-sans mt-0.5 ${
                              memo.isCeilingCapped
                                ? 'text-blue-700 font-medium'
                                : 'text-slate-500'
                            }`}
                            title={memo.notes}
                          >
                            {memo.referenceLabel}
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-1.5">
                            <div className="relative w-28">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500">
                                ₱
                              </span>
                              <input
                                type="number"
                                min={0}
                                max={100000}
                                step="0.01"
                                value={draftStr}
                                aria-label={`New selling price for ${med.name}`}
                                onChange={(e) => updateRowDraft(med.id, e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && isDirty) {
                                    e.preventDefault();
                                    void handleSaveSingleRow(med);
                                  }
                                }}
                                className={`w-full rounded-lg border pl-6 pr-2 py-1.5 text-sm font-mono tabular-nums focus:outline-none ${
                                  isInvalid
                                    ? 'border-red-400 bg-red-50 text-red-900'
                                    : isDirty
                                      ? 'border-emerald-600 bg-white font-semibold text-emerald-900 ring-2 ring-emerald-700/15'
                                      : 'border-slate-300 bg-white text-slate-900 focus:border-emerald-700'
                                }`}
                              />
                            </div>

                            <div className="hidden xl:flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  updateRowDraft(med.id, memo.srp.toFixed(2))
                                }
                                className="px-2 py-1 text-[11px] font-mono text-blue-800 bg-blue-50 hover:bg-blue-100 rounded border border-blue-200 whitespace-nowrap"
                                title={`Set Owner Price to PH Memo SRP (${formatCurrency(memo.srp)})`}
                              >
                                = Memo
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateRowDraft(
                                    med.id,
                                    Math.max(0, effectivePreview - 0.5).toFixed(2)
                                  )
                                }
                                className="px-2 py-1 text-[11px] font-mono text-slate-600 bg-slate-100 hover:bg-slate-200 rounded border border-slate-200 whitespace-nowrap"
                                title="Decrease by ₱0.50"
                              >
                                -₱0.50
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateRowDraft(med.id, (effectivePreview + 0.5).toFixed(2))
                                }
                                className="px-2 py-1 text-[11px] font-mono text-slate-600 bg-slate-100 hover:bg-slate-200 rounded border border-slate-200 whitespace-nowrap"
                                title="Increase by ₱0.50"
                              >
                                +₱0.50
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateRowDraft(med.id, (med.unitCost * 1.35).toFixed(2))
                                }
                                className="px-2 py-1 text-[11px] font-mono text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded border border-emerald-200 whitespace-nowrap"
                                title="Set selling price to Cost + 35%"
                              >
                                +35%
                              </button>
                            </div>
                          </div>
                          {isInvalid && (
                            <p className="text-[11px] text-red-700 mt-1">
                              Enter ₱0.00 – ₱100,000.00
                            </p>
                          )}
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono tabular-nums">
                          <div
                            className={`text-xs font-semibold ${
                              srpComparison.status === 'over_cap'
                                ? 'text-red-700'
                                : srpComparison.status === 'above'
                                  ? 'text-amber-700'
                                  : srpComparison.status === 'below'
                                    ? 'text-blue-700'
                                    : 'text-emerald-700'
                            }`}
                          >
                            {srpComparison.status === 'match'
                              ? 'Matches Memo SRP'
                              : `${srpComparison.diff > 0 ? '+' : ''}${formatCurrency(
                                  srpComparison.diff
                                )} (${srpComparison.diffPct > 0 ? '+' : ''}${
                                  srpComparison.diffPct
                                }%) · ${srpComparison.shortLabel}`}
                          </div>
                          <div
                            className={`text-xs font-medium mt-0.5 ${
                              isLoss
                                ? 'text-red-700'
                                : isThinMargin
                                  ? 'text-amber-700'
                                  : 'text-slate-700'
                            }`}
                          >
                            Profit/{unitLabel.singular.toLowerCase()}:{' '}
                            {unitProfit >= 0 ? '+' : ''}
                            {formatCurrency(unitProfit)} ({marginPct}%)
                          </div>
                          <div
                            className={`text-xs font-semibold mt-0.5 ${
                              itemTotalProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            Item Profit ({med.quantity} {unitLabel.plural}):{' '}
                            {itemTotalProfit >= 0 ? '+' : ''}
                            {formatCurrency(itemTotalProfit)}
                          </div>
                          {isLoss && (
                            <div className="text-[11px] font-sans text-red-700 font-medium inline-flex items-center justify-end gap-1 mt-0.5">
                              <AlertTriangle className="w-3 h-3" />
                              Below Cost Loss
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {isDirty && (
                              <button
                                type="button"
                                onClick={() => clearRowDraft(med.id)}
                                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100"
                                title="Reset price change"
                                aria-label={`Reset price for ${med.name}`}
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={!isDirty || savingId === med.id}
                              onClick={() => void handleSaveSingleRow(med)}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                                isDirty
                                  ? 'text-white bg-emerald-700 hover:bg-emerald-800'
                                  : 'text-slate-400 bg-slate-100 cursor-not-allowed'
                              }`}
                            >
                              <Save className="w-3.5 h-3.5" />
                              <span>{savingId === med.id ? 'Saving...' : 'Save'}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50/90 text-xs font-semibold">
                    <td colSpan={2} className="py-3 px-4 text-slate-700">
                      All Listed Products Total ({filteredMedications.length} items ·{' '}
                      <span className="font-mono tabular-nums">
                        {filteredInventorySummary.totalUnits.toLocaleString()}
                      </span>{' '}
                      units)
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatCurrency(filteredInventorySummary.totalCost)}
                    </td>
                    <td className="py-3 px-3 text-right text-slate-500">—</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-900">
                      Selling Total: {formatCurrency(filteredInventorySummary.totalSelling)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700">
                      {filteredInventorySummary.totalProfit >= 0 ? '+' : ''}
                      {formatCurrency(filteredInventorySummary.totalProfit)} (
                      {filteredInventorySummary.marginPct}%)
                    </td>
                    <td className="py-3 px-4" />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      ) : activeTab === 'catalog_compare' ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[240px] max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search all 206 products, generic, SKU, or PH memo authority..."
                  className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  aria-label="Filter all products by category"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
                >
                  <option value="All">All Categories</option>
                  {MEDICATION_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  value={classificationFilter}
                  onChange={(e) => setClassificationFilter(e.target.value)}
                  aria-label="Filter all products by classification"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
                >
                  <option value="All">All Classifications</option>
                  {DRUG_CLASSIFICATIONS.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={stockingCatalog}
                  onClick={() => void handleStockAllUnlisted()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <PackagePlus className="w-3.5 h-3.5 shrink-0" />
                  <span>{stockingCatalog ? 'Stocking...' : 'Stock Unlisted to POS'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    ['all', `All Products (${allProductComparisons.length})`],
                    ['above_srp', `Above Memo SRP (${metrics.aboveCatalogCount + metrics.overCapCatalogCount})`],
                    ['below_at_srp', `At / Below SRP (${metrics.compliantCatalogCount})`],
                    ['eo_capped', 'EO 104/155 Capped'],
                    ['rx', 'Branded (Rx)'],
                    ['otc', 'OTC & Front-End'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMarginFilter(key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      marginFilter === key
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <span className="text-xs text-slate-500">
                Showing {filteredCatalogComparisons.length} of {allProductComparisons.length} products
              </span>
            </div>

            {filteredCatalogComparisons.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-slate-600 font-medium">
                  All {filteredCatalogComparisons.length} Products Profit Overview (
                  <span className="font-mono tabular-nums">
                    {filteredCatalogSummary.totalUnits.toLocaleString()}
                  </span>{' '}
                  stock/pack units)
                </span>
                <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                  <span className="text-slate-600">
                    Total Cost:{' '}
                    <strong className="text-slate-900">
                      {formatCurrency(filteredCatalogSummary.totalCost)}
                    </strong>
                  </span>
                  <span className="text-slate-600">
                    Total Selling:{' '}
                    <strong className="text-slate-900">
                      {formatCurrency(filteredCatalogSummary.totalSelling)}
                    </strong>
                  </span>
                  <span className="text-emerald-700 font-semibold">
                    Total Profit (All Products):{' '}
                    {filteredCatalogSummary.totalProfit >= 0 ? '+' : ''}
                    {formatCurrency(filteredCatalogSummary.totalProfit)} (
                    {filteredCatalogSummary.marginPct}%)
                  </span>
                </div>
              </div>
            )}
          </div>

          {filteredCatalogComparisons.length === 0 ? (
            <div className="p-12 text-center">
              <BookOpen className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-base font-medium text-slate-900 mb-1">
                No products match your PH Memo comparison filters
              </p>
              <p className="text-sm text-slate-500">
                Try clearing your search or switching category filters.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Product &amp; Category</th>
                    <th className="py-3 px-3 text-right">Unit Cost</th>
                    <th className="py-3 px-3 text-right">PH Memo SRP (₱)</th>
                    <th className="py-3 px-3 text-right">Owner Price &amp; Profit</th>
                    <th className="py-3 px-3 text-right">Variance (Owner vs Memo)</th>
                    <th className="py-3 px-4 text-right">Quick Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredCatalogComparisons.map((row) => {
                    const {
                      ref,
                      stockedMed,
                      ownerPrice,
                      unitCost,
                      packQty,
                      unitProfit,
                      itemTotalProfit,
                      memo,
                      comparison,
                      marginPct,
                    } = row;
                    const needsRx = ref.classification === 'Branded (Rx)';
                    const unitLabel = getProductUnitLabel(ref.dosageForm, ref.unit);
                    const googleSearch = buildGooglePriceSearchUrl({
                      name: ref.brandName,
                      genericName: ref.genericName,
                      strength: ref.strength,
                      dosageForm: ref.dosageForm,
                    });

                    return (
                      <tr key={ref.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-start gap-3">
                            <DrugThumbnail
                              imageUrl={stockedMed?.imageUrl || ref.imageUrl}
                              alt={ref.brandName}
                              size="md"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="font-semibold text-slate-900">{ref.brandName}</p>
                                {stockedMed ? (
                                  <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                                    Stocked in POS
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-medium text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">
                                    Catalog Only
                                  </span>
                                )}
                                {needsRx && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-[10px] font-semibold text-amber-900">
                                    <FileCheck2 className="w-3 h-3 text-amber-700" />
                                    <span>Needs Prescription (Rx)</span>
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {ref.genericName} {ref.strength} · {ref.dosageForm} · {ref.category}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 mt-1">
                                <span className="text-xs font-mono text-slate-500">
                                  {ref.skuCode} · {ref.manufacturer}
                                </span>
                                <a
                                  href={googleSearch.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={`Search Google price for: ${googleSearch.query}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-medium text-blue-700 transition-colors"
                                >
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                  <span>Google Price</span>
                                </a>
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {formatCurrency(unitCost)}
                        </td>

                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          <p className="font-semibold text-slate-900">{formatCurrency(memo.srp)}</p>
                          <p
                            className={`text-[11px] font-sans mt-0.5 ${
                              memo.isCeilingCapped
                                ? 'text-blue-700 font-medium'
                                : 'text-slate-500'
                            }`}
                            title={memo.notes}
                          >
                            {memo.referenceLabel}
                          </p>
                        </td>

                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          <p className="font-semibold text-slate-900">
                            {formatCurrency(ownerPrice)}
                          </p>
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            {unitProfit >= 0 ? '+' : ''}
                            {formatCurrency(unitProfit)}/{unitLabel.singular.toLowerCase()} ({marginPct}%)
                          </p>
                          <p className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                            Profit ({packQty} {unitLabel.plural}):{' '}
                            {itemTotalProfit >= 0 ? '+' : ''}
                            {formatCurrency(itemTotalProfit)}
                          </p>
                        </td>

                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          <p
                            className={`text-xs font-semibold ${
                              comparison.status === 'over_cap'
                                ? 'text-red-700'
                                : comparison.status === 'above'
                                  ? 'text-amber-700'
                                  : comparison.status === 'below'
                                    ? 'text-blue-700'
                                    : 'text-emerald-700'
                            }`}
                          >
                            {comparison.status === 'match'
                              ? '₱0.00 (0%)'
                              : `${comparison.diff > 0 ? '+' : ''}${formatCurrency(
                                  comparison.diff
                                )} (${comparison.diffPct > 0 ? '+' : ''}${comparison.diffPct}%)`}
                          </p>
                          <p className="text-[11px] font-sans text-slate-500 mt-0.5">
                            {comparison.shortLabel}
                          </p>
                        </td>

                        <td className="py-3 px-4 text-right">
                          {stockedMed ? (
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {comparison.status !== 'match' && (
                                <button
                                  type="button"
                                  disabled={savingId === stockedMed.id}
                                  onClick={() => void handleSnapToMemoSrp(stockedMed)}
                                  className="px-2.5 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md whitespace-nowrap disabled:opacity-50"
                                >
                                  {savingId === stockedMed.id ? 'Saving...' : 'Match Memo SRP'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setSearch(stockedMed.ndcCode);
                                  setActiveTab('pricing');
                                }}
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap"
                              >
                                Edit Price
                              </button>
                            </div>
                          ) : (
                            <Link
                              to="/drug-reference"
                              className="inline-flex items-center px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md whitespace-nowrap"
                            >
                              Open in Reference
                            </Link>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50/90 text-xs font-semibold">
                    <td className="py-3 px-4 text-slate-700">
                      All Listed Products Total ({filteredCatalogComparisons.length} items ·{' '}
                      <span className="font-mono tabular-nums">
                        {filteredCatalogSummary.totalUnits.toLocaleString()}
                      </span>{' '}
                      units)
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatCurrency(filteredCatalogSummary.totalCost)}
                    </td>
                    <td className="py-3 px-3 text-right text-slate-500">—</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700">
                      {formatCurrency(filteredCatalogSummary.totalSelling)} · Profit{' '}
                      {filteredCatalogSummary.totalProfit >= 0 ? '+' : ''}
                      {formatCurrency(filteredCatalogSummary.totalProfit)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                      {filteredCatalogSummary.marginPct}% avg margin
                    </td>
                    <td className="py-3 px-4" />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search price history by medication, SKU, reason, or admin..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <span className="text-xs text-slate-500">
              Showing {filteredLogs.length} selling price update(s)
            </span>
          </div>

          {logsLoading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="p-12 text-center">
              <History className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-base font-medium text-slate-900 mb-1">
                No selling price changes recorded yet
              </p>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Every single or bulk selling price adjustment made in Retail Price Management is logged here with before/after prices and operator details.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Date &amp; Time</th>
                    <th className="py-3 px-4">Medication &amp; Batch</th>
                    <th className="py-3 px-4 text-right">Previous → New Price</th>
                    <th className="py-3 px-4 text-right">Difference</th>
                    <th className="py-3 px-4">Reason &amp; Scope</th>
                    <th className="py-3 px-4">Updated By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredLogs.map((log) => {
                    const diff = Number((log.newPrice - log.previousPrice).toFixed(2));
                    const isIncrease = diff > 0;
                    return (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 text-xs font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {formatPriceTimestamp(log)}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{log.medicationName}</p>
                          <p className="text-xs font-mono text-slate-500">
                            {log.ndcCode} · {log.batchNumber}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="text-slate-400 line-through mr-2">
                            {formatCurrency(log.previousPrice)}
                          </span>
                          <span className="font-semibold text-slate-900">
                            {formatCurrency(log.newPrice)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              isIncrease ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {isIncrease ? '+' : ''}
                            {formatCurrency(diff)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          <p className="text-slate-800">{log.reason || 'Retail price adjustment'}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {log.syncedReference ? 'Inventory + Drug Reference' : 'Inventory Batch Only'}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-slate-700">
                          {log.changedByName}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {showBulkModal && (
        <BulkAdjustModal
          targetMedications={bulkTargetMeds}
          onClose={() => setShowBulkModal(false)}
          onLoadDrafts={(nextDrafts, reason) => {
            setDraftPrices((prev) => ({ ...prev, ...nextDrafts }));
            if (reason) setChangeReason(reason);
            setActiveTab('pricing');
            notify(
              `Loaded ${Object.keys(nextDrafts).length} calculated price(s) into the draft table for review.`
            );
          }}
          onSaveDirectly={async (updates, reason, syncRef) => {
            if (!uid) return;
            const res = await updateRetailPrices({
              updates,
              reason,
              syncDrugReference: syncRef,
              references,
              actorUid: uid,
              actorName,
            });
            setDraftPrices({});
            setSelectedIds(new Set());
            notify(
              `Updated selling prices for ${res.updatedCount} medication(s)${
                res.syncedRefCount > 0
                  ? ` and synced ${res.syncedRefCount} Drug Reference template(s).`
                  : '.'
              }`
            );
          }}
        />
      )}
    </AppShell>
  );
}
