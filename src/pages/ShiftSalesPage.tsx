import { useMemo, useState } from 'react';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { Clock, Receipt } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import {
  DigitalReceiptModal,
  formatReceiptDateTime,
  parseSaleLineItems,
} from '../components/DigitalReceiptModal';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatCurrency } from '../lib/validation';
import type { SaleReceipt } from '../types/pharmacy';

function getTodayDateString(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function ShiftSalesPage() {
  const { authReady, firebaseUser, isAdmin, effectiveRole } = useAuth();
  const navigate = useNavigate();
  const [sales, setSales] = useState<SaleReceipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [dateScope, setDateScope] = useState<'today' | 'all'>('today');
  const [selectedReceipt, setSelectedReceipt] = useState<SaleReceipt | null>(null);

  const uid = firebaseUser?.uid;
  const adminMode = isAdmin && effectiveRole === 'admin';
  const todayStr = getTodayDateString();

  useEffect(() => {
    if (!authReady || !uid) return;
    setLoading(true);
    const q = query(
      collection(db, 'sales'),
      where('sellerUid', '==', uid),
      limit(150)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as SaleReceipt);
        list.sort(
          (a, b) =>
            (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0)
        );
        setSales(list);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'sales');
      }
    );
    return unsub;
  }, [authReady, uid]);

  const visibleSales = useMemo(() => {
    if (dateScope === 'all') return sales;
    return sales.filter((s) => formatReceiptDateTime(s).localDateKey === todayStr);
  }, [sales, dateScope, todayStr]);

  const shiftTotal = useMemo(
    () => visibleSales.reduce((acc, s) => acc + s.totalAmount, 0),
    [visibleSales]
  );

  return (
    <AppShell breadcrumb="Seller Panel / My Shift Sales">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Shift Sales &amp; Digital Receipts
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            View itemized products, unit prices, checkout times, and download digital customer receipts.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/75 rounded-lg">
          <button
            type="button"
            onClick={() => navigate(adminMode ? '/pos' : '/')}
            className="px-3.5 py-1.5 text-xs font-medium rounded-md text-slate-600 hover:text-slate-900 whitespace-nowrap"
          >
            Dispense &amp; Checkout
          </button>
          <button
            type="button"
            onClick={() => navigate('/shift-sales')}
            className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-white text-slate-900 shadow-xs whitespace-nowrap"
          >
            My Sales History ({sales.length})
          </button>
        </div>
      </div>

      <div className="mb-4 bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setDateScope('today')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              dateScope === 'today'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Today ({sales.filter((s) => formatReceiptDateTime(s).localDateKey === todayStr).length})
          </button>
          <button
            type="button"
            onClick={() => setDateScope('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              dateScope === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Shifts ({sales.length})
          </button>
        </div>

        <div className="text-xs text-slate-600 tabular-nums">
          Total ({dateScope === 'today' ? 'Today' : 'All'}):{' '}
          <strong className="font-mono text-sm text-emerald-700">
            {formatCurrency(shiftTotal)}
          </strong>
        </div>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-11 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : visibleSales.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-base font-medium text-slate-900 mb-1">
              {sales.length === 0
                ? 'No shift receipts recorded yet'
                : 'No sales recorded for today yet'}
            </p>
            <p className="text-sm text-slate-500 mb-5">
              Completed prescription and OTC checkouts from your counter will appear here with full digital receipts.
            </p>
            <button
              type="button"
              onClick={() => navigate(adminMode ? '/pos' : '/')}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
            >
              Open POS Checkout
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3.5 px-5">Receipt</th>
                  <th className="py-3.5 px-5">Checkout Time</th>
                  <th className="py-3.5 px-5">Customer &amp; Products Sold</th>
                  <th className="py-3.5 px-5">Payment</th>
                  <th className="py-3.5 px-5 text-right">Total</th>
                  <th className="py-3.5 px-5 text-right">Digital Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {visibleSales.map((sale) => {
                  const dt = formatReceiptDateTime(sale);
                  const lines = parseSaleLineItems(sale);
                  return (
                    <tr key={sale.id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3.5 px-5 font-mono text-sm font-semibold text-slate-900 whitespace-nowrap">
                        {sale.receiptNumber}
                      </td>
                      <td className="py-3.5 px-5 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        <div className="font-medium text-slate-900">{dt.dateLabel}</div>
                        <div className="inline-flex items-center gap-1 text-emerald-700 mt-0.5">
                          <Clock className="w-3 h-3" />
                          <span>{dt.timeLabel}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-xs text-slate-800 max-w-sm">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className="font-semibold text-slate-900">
                            {sale.customerRef}
                          </span>
                          {(sale.pointsEarned ?? 0) > 0 && (
                            <span className="text-[11px] font-mono font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                              +{sale.pointsEarned} pts
                            </span>
                          )}
                          {(sale.pointsRedeemed ?? 0) > 0 && (
                            <span className="text-[11px] font-mono font-medium text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                              -{sale.pointsRedeemed} pts
                            </span>
                          )}
                        </div>
                        <div className="space-y-0.5">
                          {lines.map((line, i) => (
                            <div
                              key={`${line.name}-${i}`}
                              className="flex items-center justify-between gap-3 text-slate-600"
                            >
                              <span className="truncate">{line.name}</span>
                              <span className="font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                                {line.unitPrice > 0
                                  ? `${line.qty} × ${formatCurrency(line.unitPrice)} = ${formatCurrency(line.lineTotal)}`
                                  : `×${line.qty}`}
                              </span>
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-xs text-slate-700 whitespace-nowrap">
                        <div>{sale.paymentMethod}</div>
                        <div className="text-slate-400 font-mono mt-0.5">
                          {sale.totalUnits} unit(s)
                        </div>
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatCurrency(sale.totalAmount)}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedReceipt(sale)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          <span>Digital Receipt</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedReceipt && (
        <DigitalReceiptModal
          receipt={selectedReceipt}
          onClose={() => setSelectedReceipt(null)}
        />
      )}
    </AppShell>
  );
}
