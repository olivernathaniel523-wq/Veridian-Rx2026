import { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { ArrowLeft, ChevronLeft, ChevronRight, Image as ImageIcon } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DrugThumbnail } from '../components/DrugThumbnail';
import { SalesRecordImageModal } from '../components/SalesRecordImageModal';
import { useAuth } from '../context/AuthContext';
import { useDrugReferences } from '../context/DrugReferenceContext';
import { useInventory } from '../context/InventoryContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  addDaysToDateKey,
  buildDrugImageLookup,
  buildPeriodSalesReport,
  getCurrentMonthKey,
  getTodayDateKey,
  getWeekBounds,
  type SalesPeriodScope,
} from '../lib/salesAnalytics';
import { calculateMarginPct, formatCurrency } from '../lib/validation';
import type { SaleReceipt } from '../types/pharmacy';

function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [y, m] = monthKey.split('-').map((n) => Number(n));
  if (!y || !m) return getCurrentMonthKey();
  const d = new Date(y, m - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function ProfitTrendsPage() {
  const { authReady, firebaseUser, isAdmin, effectiveRole } = useAuth();
  const { medications } = useInventory();
  const { references } = useDrugReferences();

  const [sales, setSales] = useState<SaleReceipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [periodScope, setPeriodScope] = useState<SalesPeriodScope>('monthly');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayDateKey);
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKey);
  const [showRecordImageModal, setShowRecordImageModal] = useState(false);

  const uid = firebaseUser?.uid;
  const adminAuthorized = isAdmin && effectiveRole === 'admin';

  useEffect(() => {
    if (!authReady || !uid || !adminAuthorized) {
      setLoading(false);
      return;
    }
    const q = query(
      collection(db, 'sales'),
      orderBy('createdAt', 'desc'),
      limit(500)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setSales(snap.docs.map((d) => d.data() as SaleReceipt));
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'sales');
      }
    );
    return unsub;
  }, [authReady, uid, adminAuthorized]);

  const imageLookup = useMemo(
    () => buildDrugImageLookup(medications, references),
    [medications, references]
  );

  const periodReport = useMemo(
    () =>
      buildPeriodSalesReport({
        sales,
        scope: periodScope,
        selectedDate,
        selectedMonth,
        imageLookup,
      }),
    [sales, periodScope, selectedDate, selectedMonth, imageLookup]
  );

  const weekBounds = useMemo(() => getWeekBounds(selectedDate), [selectedDate]);

  const inventorySummary = useMemo(() => {
    let retailInventoryPotential = 0;
    let costInventoryValue = 0;
    for (const m of medications) {
      const retail = m.retailPrice ?? m.unitCost * 1.5;
      retailInventoryPotential += m.quantity * retail;
      costInventoryValue += m.quantity * m.unitCost;
    }
    return { retailInventoryPotential, costInventoryValue };
  }, [medications]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { skus: number; units: number; costVal: number; retailVal: number }
    >();
    for (const m of medications) {
      const entry = map.get(m.category) ?? {
        skus: 0,
        units: 0,
        costVal: 0,
        retailVal: 0,
      };
      const retail = m.retailPrice ?? m.unitCost * 1.5;
      entry.skus += 1;
      entry.units += m.quantity;
      entry.costVal += m.quantity * m.unitCost;
      entry.retailVal += m.quantity * retail;
      map.set(m.category, entry);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].retailVal - a[1].retailVal);
  }, [medications]);

  const periodMarginPct = calculateMarginPct(
    periodReport.totalCost,
    periodReport.totalRevenue
  );

  return (
    <AppShell
      breadcrumb="Admin Panel / Profit & Trends"
      primaryAction={
        <button
          type="button"
          onClick={() => setShowRecordImageModal(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap shrink-0"
        >
          <ImageIcon className="w-3.5 h-3.5 shrink-0" />
          <span>Record by Image</span>
        </button>
      }
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Sales Trends (Monthly → Weekly → Daily) &amp; Profit
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track monthly, weekly, and daily POS revenue, download sales image records, and inspect category valuation.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/75 rounded-lg">
          {(
            [
              ['monthly', 'Monthly'],
              ['weekly', 'Weekly'],
              ['daily', 'Daily'],
              ['all', 'All Time'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPeriodScope(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                periodScope === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Period Picker Strip */}
      <div className="mb-5 bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {periodScope === 'monthly' && (
            <div className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => shiftMonthKey(m, -1))}
                className="p-1 text-slate-500 hover:text-slate-900 rounded"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value || getCurrentMonthKey())}
                className="bg-transparent font-mono text-xs text-slate-900 focus:outline-none px-1"
              />
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => shiftMonthKey(m, 1))}
                className="p-1 text-slate-500 hover:text-slate-900 rounded"
                aria-label="Next month"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {periodScope === 'weekly' && (
            <>
              <div className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedDate((d) => addDaysToDateKey(d, -7))}
                  className="p-1 text-slate-500 hover:text-slate-900 rounded"
                  aria-label="Previous week"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono text-slate-900 px-1.5">{weekBounds.label}</span>
                <button
                  type="button"
                  onClick={() => setSelectedDate((d) => addDaysToDateKey(d, 7))}
                  className="p-1 text-slate-500 hover:text-slate-900 rounded"
                  aria-label="Next week"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedMonth(selectedDate.slice(0, 7));
                  setPeriodScope('monthly');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>Back to Month</span>
              </button>
            </>
          )}

          {periodScope === 'daily' && (
            <>
              <div className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedDate((d) => addDaysToDateKey(d, -1))}
                  className="p-1 text-slate-500 hover:text-slate-900 rounded"
                  aria-label="Previous day"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value || getTodayDateKey())}
                  className="bg-transparent font-mono text-xs text-slate-900 focus:outline-none px-1"
                />
                <button
                  type="button"
                  onClick={() => setSelectedDate((d) => addDaysToDateKey(d, 1))}
                  className="p-1 text-slate-500 hover:text-slate-900 rounded"
                  aria-label="Next day"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPeriodScope('weekly')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>Back to Week</span>
              </button>
            </>
          )}

          <span className="text-xs font-medium text-slate-600 ml-1">
            {periodReport.periodTitle}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowRecordImageModal(true)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:text-emerald-800"
        >
          <ImageIcon className="w-3.5 h-3.5" />
          <span>Save {periodScope === 'all' ? 'full' : periodScope} report as PNG</span>
        </button>
      </div>

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">
            {periodScope === 'monthly'
              ? 'Monthly POS Sales'
              : periodScope === 'weekly'
                ? 'Weekly POS Sales'
                : periodScope === 'daily'
                  ? 'Daily POS Sales'
                  : 'All-Time POS Sales'}
          </p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrency(periodReport.totalRevenue)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {periodReport.receiptCount} receipts · {periodReport.totalUnits} units dispensed
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">Gross Profit</p>
          <p className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {formatCurrency(periodReport.grossProfit)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {periodMarginPct}% realized POS margin
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">Shelf Retail Potential</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrency(inventorySummary.retailInventoryPotential)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Estimated total retail value on hand
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">Shelf Cost Value</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrency(inventorySummary.costInventoryValue)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Wholesale acquisition cost</p>
        </div>
      </section>

      {/* Drill-down Breakdown Table: Monthly -> Weekly -> Daily */}
      {periodReport.childBuckets.length > 0 && periodScope !== 'daily' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden mb-6">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              {periodScope === 'monthly'
                ? 'Weekly Breakdown in Selected Month (Click a week to view daily breakdown)'
                : periodScope === 'weekly'
                  ? 'Daily Breakdown in Selected Week (Click a day to inspect products sold)'
                  : 'Monthly Sales Breakdown'}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Period</th>
                  <th className="py-3 px-4">Date Range</th>
                  <th className="py-3 px-4 text-right">Receipts</th>
                  <th className="py-3 px-4 text-right">Units Sold</th>
                  <th className="py-3 px-4 text-right">Sales Revenue</th>
                  <th className="py-3 px-4 text-right">Gross Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {periodReport.childBuckets.map((b) => (
                  <tr
                    key={b.key}
                    onClick={() => {
                      if (periodScope === 'monthly') {
                        setSelectedDate(b.drillDateKey);
                        setPeriodScope('weekly');
                      } else if (periodScope === 'weekly') {
                        setSelectedDate(b.drillDateKey);
                        setPeriodScope('daily');
                      } else {
                        setSelectedMonth(b.key);
                        setPeriodScope('monthly');
                      }
                    }}
                    className="hover:bg-emerald-50/40 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-semibold text-slate-900">{b.label}</td>
                    <td className="py-3 px-4 text-xs text-slate-500">{b.subLabel}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {b.receiptCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {b.totalUnits}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {formatCurrency(b.totalRevenue)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {formatCurrency(b.grossProfit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Top Products Sold in Selected Period */}
      {periodReport.productsSold.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 mb-6">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Top Products Sold · {periodReport.periodTitle}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {periodReport.productsSold.slice(0, 9).map((prod, idx) => (
              <div
                key={`${prod.name}-${idx}`}
                className="rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <DrugThumbnail imageUrl={prod.imageUrl} alt={prod.name} size="sm" />
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{prod.name}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {prod.qty} sold
                      {prod.unitPrice > 0 ? ` × ${formatCurrency(prod.unitPrice)}` : ''}
                    </p>
                  </div>
                </div>
                <span className="font-mono font-semibold text-emerald-700 tabular-nums shrink-0">
                  {prod.revenue > 0 ? formatCurrency(prod.revenue) : `${prod.qty}×`}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            Valuation by Therapeutic Category
          </h2>
        </div>
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : categoryBreakdown.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Add formulary items to view category valuation and margins.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">SKUs</th>
                  <th className="py-3 px-4 text-right">Units on Shelf</th>
                  <th className="py-3 px-4 text-right">Cost Value</th>
                  <th className="py-3 px-4 text-right">Retail Value</th>
                  <th className="py-3 px-4 text-right">Avg Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {categoryBreakdown.map(([cat, stats]) => (
                  <tr key={cat} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-slate-900">{cat}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {stats.skus}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {stats.units.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatCurrency(stats.costVal)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatCurrency(stats.retailVal)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 font-medium">
                      {calculateMarginPct(stats.costVal, stats.retailVal)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showRecordImageModal && (
        <SalesRecordImageModal
          report={periodReport}
          showProfit
          onClose={() => setShowRecordImageModal(false)}
        />
      )}
    </AppShell>
  );
}

