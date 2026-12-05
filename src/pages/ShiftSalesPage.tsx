import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatCurrency } from '../lib/validation';
import type { SaleReceipt } from '../types/pharmacy';

export function ShiftSalesPage() {
  const { authReady, firebaseUser, isAdmin, effectiveRole } = useAuth();
  const navigate = useNavigate();
  const [sales, setSales] = useState<SaleReceipt[]>([]);
  const [loading, setLoading] = useState(true);

  const uid = firebaseUser?.uid;
  const adminMode = isAdmin && effectiveRole === 'admin';

  useEffect(() => {
    if (!authReady || !uid) return;
    setLoading(true);
    const q = query(
      collection(db, 'sales'),
      where('sellerUid', '==', uid),
      limit(100)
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

  function formatDateAndHour(receipt: SaleReceipt): string {
    if (!receipt.createdAt) return 'Pending';
    const d = receipt.createdAt.toDate();
    const datePart = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    const timePart = `${String(d.getHours()).padStart(2, '0')}:${String(
      d.getMinutes()
    ).padStart(2, '0')}`;
    return `${datePart} · ${timePart}`;
  }

  return (
    <AppShell breadcrumb="Seller Panel / My Shift Sales">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Shift Sales History
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time log of completed prescriptions and OTC sales recorded by your account.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/75 rounded-lg">
          <button
            type="button"
            onClick={() => navigate(adminMode ? '/pos' : '/')}
            className="px-3.5 py-1.5 text-xs font-medium rounded-md text-slate-600 hover:text-slate-900 whitespace-nowrap"
          >
            Dispense & Checkout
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

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-11 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : sales.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-base font-medium text-slate-900 mb-1">
              No shift receipts recorded yet
            </p>
            <p className="text-sm text-slate-500 mb-5">
              Completed prescription and OTC checkouts from your counter will appear here immediately.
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
                  <th className="py-3.5 px-5">Date & Hour</th>
                  <th className="py-3.5 px-5">Customer / Ref</th>
                  <th className="py-3.5 px-5">Payment</th>
                  <th className="py-3.5 px-5 text-right">Units</th>
                  <th className="py-3.5 px-5 text-right">Total</th>
                  <th className="py-3.5 px-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {sales.map((sale) => (
                  <tr key={sale.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-5 font-mono text-sm font-medium text-slate-900 whitespace-nowrap">
                      {sale.receiptNumber}
                    </td>
                    <td className="py-3.5 px-5 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatDateAndHour(sale)}
                    </td>
                    <td className="py-3.5 px-5 text-sm text-slate-800">
                      <div>{sale.customerRef}</div>
                      <div className="text-xs text-slate-400 truncate max-w-xs">
                        {sale.itemSummary}
                      </div>
                    </td>
                    <td className="py-3.5 px-5 text-sm text-slate-700">
                      {sale.paymentMethod}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums text-slate-800">
                      {sale.totalUnits}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {formatCurrency(sale.totalAmount)}
                    </td>
                    <td className="py-3.5 px-5 text-right text-xs font-medium text-emerald-700 whitespace-nowrap">
                      {sale.status}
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
