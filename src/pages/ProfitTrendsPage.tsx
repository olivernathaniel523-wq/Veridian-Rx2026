import { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { calculateMarginPct, formatCurrency } from '../lib/validation';
import type { SaleReceipt } from '../types/pharmacy';

export function ProfitTrendsPage() {
  const { authReady, firebaseUser, isAdmin, effectiveRole } = useAuth();
  const { medications } = useInventory();
  const [sales, setSales] = useState<SaleReceipt[]>([]);
  const [loading, setLoading] = useState(true);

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
      limit(150)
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

  const summary = useMemo(() => {
    let totalRevenue = 0;
    let totalCogs = 0;
    let totalUnitsSold = 0;
    for (const s of sales) {
      totalRevenue += s.totalAmount;
      totalCogs += s.totalCost;
      totalUnitsSold += s.totalUnits;
    }
    const grossProfit = totalRevenue - totalCogs;
    const marginPct = calculateMarginPct(totalCogs, totalRevenue);

    let retailInventoryPotential = 0;
    let costInventoryValue = 0;
    for (const m of medications) {
      const retail = m.retailPrice ?? m.unitCost * 1.5;
      retailInventoryPotential += m.quantity * retail;
      costInventoryValue += m.quantity * m.unitCost;
    }

    return {
      totalRevenue,
      totalCogs,
      grossProfit,
      marginPct,
      totalUnitsSold,
      retailInventoryPotential,
      costInventoryValue,
    };
  }, [sales, medications]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { skus: number; units: number; costVal: number; retailVal: number }>();
    for (const m of medications) {
      const entry = map.get(m.category) ?? { skus: 0, units: 0, costVal: 0, retailVal: 0 };
      const retail = m.retailPrice ?? m.unitCost * 1.5;
      entry.skus += 1;
      entry.units += m.quantity;
      entry.costVal += m.quantity * m.unitCost;
      entry.retailVal += m.quantity * retail;
      map.set(m.category, entry);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].retailVal - a[1].retailVal);
  }, [medications]);

  return (
    <AppShell breadcrumb="Admin Panel / Profit & Trends">
      <div className="mb-5">
        <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
          Profitability & Category Valuation
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Real-time POS gross margin, shelf valuation at retail vs. cost, and category distribution.
        </p>
      </div>

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">POS Gross Sales</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrency(summary.totalRevenue)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {sales.length} receipts · {summary.totalUnitsSold} units dispensed
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">Gross Profit</p>
          <p className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {formatCurrency(summary.grossProfit)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {summary.marginPct}% realized POS margin
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">Shelf Retail Potential</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrency(summary.retailInventoryPotential)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Estimated total retail value on hand
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">Shelf Cost Value</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrency(summary.costInventoryValue)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Wholesale acquisition cost
          </p>
        </div>
      </section>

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
    </AppShell>
  );
}
