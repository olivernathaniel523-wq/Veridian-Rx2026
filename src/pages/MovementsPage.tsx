import { useEffect, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { Check, Download, X } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { updateRestockRequestStatus } from '../lib/pharmacyService';
import { formatCurrency } from '../lib/validation';
import type { RestockRequest, SaleReceipt, StockMovement } from '../types/pharmacy';

type ViewTab = 'sales' | 'movements' | 'requests';

export function MovementsPage() {
  const { authReady, firebaseUser, isAdmin, effectiveRole } = useAuth();
  const [activeTab, setActiveTab] = useState<ViewTab>('sales');
  const [sales, setSales] = useState<SaleReceipt[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [requests, setRequests] = useState<RestockRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const uid = firebaseUser?.uid;
  const adminScope = isAdmin && effectiveRole === 'admin';

  useEffect(() => {
    if (!authReady || !uid) return;
    setLoading(true);

    const salesQuery = adminScope
      ? query(collection(db, 'sales'), orderBy('createdAt', 'desc'), limit(100))
      : query(collection(db, 'sales'), where('sellerUid', '==', uid), limit(100));

    const movQuery = adminScope
      ? query(collection(db, 'stockMovements'), orderBy('createdAt', 'desc'), limit(100))
      : query(
          collection(db, 'stockMovements'),
          where('performedByUid', '==', uid),
          limit(100)
        );

    const reqQuery = adminScope
      ? query(collection(db, 'restockRequests'), orderBy('createdAt', 'desc'), limit(100))
      : query(
          collection(db, 'restockRequests'),
          where('requestedByUid', '==', uid),
          limit(100)
        );

    const unsubSales = onSnapshot(
      salesQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as SaleReceipt);
        list.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setSales(list);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'sales');
      }
    );

    const unsubMov = onSnapshot(
      movQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as StockMovement);
        list.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setMovements(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'stockMovements');
      }
    );

    const unsubReq = onSnapshot(
      reqQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as RestockRequest);
        list.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setRequests(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'restockRequests');
      }
    );

    return () => {
      unsubSales();
      unsubMov();
      unsubReq();
    };
  }, [authReady, uid, adminScope]);

  function exportSalesCsv() {
    const headers = [
      'Receipt',
      'Timestamp',
      'Seller',
      'Customer / Ref',
      'Payment',
      'Units',
      'Total',
      'Items',
    ];
    const rows = sales.map((s) => [
      s.receiptNumber,
      s.createdAt ? s.createdAt.toDate().toISOString() : '',
      s.sellerName,
      s.customerRef,
      s.paymentMethod,
      String(s.totalUnits),
      String(s.totalAmount),
      s.itemSummary,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `veridian-rx-sales-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleRequestDecision(
    req: RestockRequest,
    status: 'approved' | 'fulfilled' | 'declined'
  ) {
    if (!uid) return;
    setBusyId(req.id);
    try {
      await updateRestockRequestStatus({
        request: req,
        status,
        reviewerUid: uid,
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppShell
      breadcrumb="Admin Panel / All Sales History"
      primaryAction={
        sales.length > 0 ? (
          <button
            type="button"
            onClick={exportSalesCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Export Sales CSV</span>
          </button>
        ) : undefined
      }
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            All Sales & Audit Ledger
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Pharmacy-wide POS receipts, inventory stock movements, and staff restock requests.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('sales')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'sales'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            POS Receipts ({sales.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('movements')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'movements'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Stock Movements ({movements.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'requests'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Restock Requests ({requests.length})
          </button>
        </div>
      </div>

      {activeTab === 'sales' ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-10 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : sales.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              No POS sales recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Receipt</th>
                    <th className="py-3 px-4">Date & Hour</th>
                    <th className="py-3 px-4">Seller</th>
                    <th className="py-3 px-4">Customer / Ref</th>
                    <th className="py-3 px-4">Payment</th>
                    <th className="py-3 px-4 text-right">Units</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {sales.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-medium text-slate-900">
                        {s.receiptNumber}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums">
                        {s.createdAt
                          ? s.createdAt.toDate().toLocaleString([], {
                              year: 'numeric',
                              month: '2-digit',
                              day: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'Pending'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {s.sellerName}
                      </td>
                      <td className="py-3 px-4 text-sm text-slate-800">
                        <div>{s.customerRef}</div>
                        <div className="text-xs text-slate-400 truncate max-w-xs">
                          {s.itemSummary}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {s.paymentMethod}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {s.totalUnits}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-medium tabular-nums">
                        {formatCurrency(s.totalAmount)}
                      </td>
                      <td className="py-3 px-4 text-right text-xs font-medium text-emerald-700">
                        {s.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : activeTab === 'movements' ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {movements.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              No stock movements recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Medication</th>
                    <th className="py-3 px-4">Event</th>
                    <th className="py-3 px-4 text-right">Delta</th>
                    <th className="py-3 px-4 text-right">Balance</th>
                    <th className="py-3 px-4">Performed By</th>
                    <th className="py-3 px-4">Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {movements.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {m.createdAt
                          ? m.createdAt.toDate().toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'Pending'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {m.medicationName}
                        </div>
                        <div className="font-mono text-xs text-slate-500">
                          {m.ndcCode}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium capitalize text-slate-700">
                        {m.type.replace('_', ' ')}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono text-xs font-medium tabular-nums ${
                          m.quantityDelta > 0 ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {m.previousQuantity} → {m.newQuantity}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {m.performedByName} · {m.performedByRole}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate">
                        {m.referenceNote || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {requests.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              No restock requests submitted yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Medication</th>
                    <th className="py-3 px-4 text-right">Qty</th>
                    <th className="py-3 px-4">Urgency</th>
                    <th className="py-3 px-4">Requested By</th>
                    <th className="py-3 px-4">Notes</th>
                    <th className="py-3 px-4">Status</th>
                    {adminScope && <th className="py-3 px-4 text-right">Review</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {requests.map((req) => (
                    <tr key={req.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {req.medicationName}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {req.requestedQuantity}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium capitalize">
                        {req.urgency}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {req.requestedByName}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate">
                        {req.notes || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium capitalize">
                        {req.status}
                      </td>
                      {adminScope && (
                        <td className="py-3 px-4 text-right">
                          {req.status === 'pending' ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={() =>
                                  void handleRequestDecision(req, 'approved')
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={() =>
                                  void handleRequestDecision(req, 'declined')
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Decline</span>
                              </button>
                            </div>
                          ) : req.status === 'approved' ? (
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() =>
                                void handleRequestDecision(req, 'fulfilled')
                              }
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                            >
                              Mark fulfilled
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
      )}
    </AppShell>
  );
}
