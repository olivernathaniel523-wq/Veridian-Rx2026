import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { Calendar, Check, Clock, Download, Receipt, X } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import {
  DigitalReceiptModal,
  formatReceiptDateTime,
  parseSaleLineItems,
} from '../components/DigitalReceiptModal';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { updateRestockRequestStatus } from '../lib/pharmacyService';
import { formatCurrency } from '../lib/validation';
import type { RestockRequest, SaleReceipt, StockMovement } from '../types/pharmacy';

type ViewTab = 'sales' | 'movements' | 'requests';
type DateScope = 'today' | 'all' | 'custom';

function getTodayDateString(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function MovementsPage() {
  const { authReady, firebaseUser, isAdmin, effectiveRole } = useAuth();
  const [activeTab, setActiveTab] = useState<ViewTab>('sales');
  const [dateScope, setDateScope] = useState<DateScope>('today');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayDateString);
  const [selectedReceipt, setSelectedReceipt] = useState<SaleReceipt | null>(null);

  const [sales, setSales] = useState<SaleReceipt[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [requests, setRequests] = useState<RestockRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const uid = firebaseUser?.uid;
  const adminScope = isAdmin && effectiveRole === 'admin';
  const todayStr = getTodayDateString();

  useEffect(() => {
    if (!authReady || !uid) return;
    setLoading(true);

    const salesQuery = adminScope
      ? query(collection(db, 'sales'), orderBy('createdAt', 'desc'), limit(200))
      : query(collection(db, 'sales'), where('sellerUid', '==', uid), limit(150));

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

  const targetDateKey = dateScope === 'today' ? todayStr : selectedDate;

  const filteredSales = useMemo(() => {
    if (dateScope === 'all') return sales;
    return sales.filter((s) => {
      const { localDateKey } = formatReceiptDateTime(s);
      return localDateKey === targetDateKey;
    });
  }, [sales, dateScope, targetDateKey]);

  const dailySummary = useMemo(() => {
    let totalRevenue = 0;
    let totalUnits = 0;
    const productMap = new Map<
      string,
      { name: string; qty: number; unitPrice: number; revenue: number; lastTime: string }
    >();

    for (const s of filteredSales) {
      totalRevenue += s.totalAmount;
      totalUnits += s.totalUnits;
      const lines = parseSaleLineItems(s);
      const { timeLabel } = formatReceiptDateTime(s);
      for (const line of lines) {
        const key = `${line.name}::${line.unitPrice}`;
        const prev = productMap.get(key);
        if (prev) {
          prev.qty += line.qty;
          prev.revenue += line.lineTotal;
        } else {
          productMap.set(key, {
            name: line.name,
            qty: line.qty,
            unitPrice: line.unitPrice,
            revenue: line.lineTotal,
            lastTime: timeLabel,
          });
        }
      }
    }

    const productsSold = Array.from(productMap.values()).sort((a, b) => b.qty - a.qty);
    return {
      receiptCount: filteredSales.length,
      totalRevenue,
      totalUnits,
      productsSold,
    };
  }, [filteredSales]);

  function exportSalesCsv() {
    const headers = [
      'Receipt',
      'Date',
      'Checkout Time',
      'Seller',
      'Customer / Ref',
      'Payment',
      'Units',
      'Total (PHP)',
      'Items & Prices',
    ];
    const rows = filteredSales.map((s) => {
      const dt = formatReceiptDateTime(s);
      const lines = parseSaleLineItems(s)
        .map((l) =>
          l.unitPrice > 0
            ? `${l.name} x${l.qty} @ ${formatCurrency(l.unitPrice)} = ${formatCurrency(l.lineTotal)}`
            : `${l.name} x${l.qty}`
        )
        .join('; ');
      return [
        s.receiptNumber,
        dt.dateLabel,
        dt.timeLabel,
        s.sellerName,
        s.customerRef,
        s.paymentMethod,
        String(s.totalUnits),
        String(s.totalAmount),
        lines || s.itemSummary,
      ];
    });
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `veridian-rx-sales-${dateScope === 'all' ? 'all' : targetDateKey}.csv`;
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
        filteredSales.length > 0 ? (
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
            All Sales &amp; Digital Receipts
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track daily products sold, unit prices, exact checkout timestamps, and open itemized digital receipts.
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
        <div className="space-y-5">
          {/* Date Filter & Daily Totals */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setDateScope('today');
                      setSelectedDate(todayStr);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      dateScope === 'today'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Today&apos;s Sales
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
                    All Dates ({sales.length})
                  </button>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                  <Calendar className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Day:</span>
                  <input
                    type="date"
                    value={dateScope === 'all' ? todayStr : targetDateKey}
                    onChange={(e) => {
                      setSelectedDate(e.target.value || todayStr);
                      setDateScope('custom');
                    }}
                    className="bg-transparent font-mono text-xs text-slate-900 focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-5 text-xs tabular-nums">
                <div>
                  <span className="text-slate-500 block">Receipts</span>
                  <span className="text-base font-semibold font-mono text-slate-900">
                    {dailySummary.receiptCount}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Units Sold</span>
                  <span className="text-base font-semibold font-mono text-slate-900">
                    {dailySummary.totalUnits}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">
                    {dateScope === 'all' ? 'Total Revenue' : 'Daily Sales Total'}
                  </span>
                  <span className="text-base font-semibold font-mono text-emerald-700">
                    {formatCurrency(dailySummary.totalRevenue)}
                  </span>
                </div>
              </div>
            </div>

            {/* Products Sold Summary on Selected Day */}
            {dailySummary.productsSold.length > 0 && (
              <div className="pt-3 border-t border-slate-200">
                <p className="text-xs font-semibold text-slate-700 mb-2">
                  Products Sold {dateScope === 'today' ? 'Today' : dateScope === 'custom' ? `on ${targetDateKey}` : '(All Dates)'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {dailySummary.productsSold.slice(0, 9).map((prod, idx) => (
                    <div
                      key={`${prod.name}-${idx}`}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{prod.name}</p>
                        <p className="text-[11px] font-mono text-slate-500">
                          {prod.qty} sold
                          {prod.unitPrice > 0 ? ` · ${formatCurrency(prod.unitPrice)}/unit` : ''}
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-emerald-700 tabular-nums shrink-0">
                        {prod.revenue > 0 ? formatCurrency(prod.revenue) : `${prod.qty}×`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-10 bg-slate-100 rounded-lg animate-pulse" />
                ))}
              </div>
            ) : filteredSales.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-500">
                {dateScope === 'all'
                  ? 'No POS sales recorded yet.'
                  : `No POS sales recorded for ${targetDateKey}. Switch to All Dates to inspect previous days.`}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Receipt</th>
                      <th className="py-3 px-4">Checkout Time</th>
                      <th className="py-3 px-4">Cashier / Customer</th>
                      <th className="py-3 px-4">Products Sold &amp; Price</th>
                      <th className="py-3 px-4">Payment</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      <th className="py-3 px-4 text-right">Digital Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {filteredSales.map((s) => {
                      const dt = formatReceiptDateTime(s);
                      const lines = parseSaleLineItems(s);
                      return (
                        <tr key={s.id} className="hover:bg-slate-50/70 align-top">
                          <td className="py-3.5 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                            {s.receiptNumber}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                            <div className="font-medium text-slate-900">{dt.dateLabel}</div>
                            <div className="inline-flex items-center gap-1 text-emerald-700 mt-0.5">
                              <Clock className="w-3 h-3" />
                              <span>{dt.timeLabel}</span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            <div className="font-medium text-slate-900">{s.customerRef}</div>
                            <div className="text-slate-500 mt-0.5">Cashier: {s.sellerName}</div>
                            <div className="flex items-center gap-1.5 flex-wrap mt-1">
                              {(s.pointsEarned ?? 0) > 0 && (
                                <span className="text-[11px] font-mono font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                                  +{s.pointsEarned} pts
                                </span>
                              )}
                              {(s.pointsRedeemed ?? 0) > 0 && (
                                <span className="text-[11px] font-mono font-medium text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                                  -{s.pointsRedeemed} pts
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs space-y-1 max-w-sm">
                            {lines.map((line, i) => (
                              <div
                                key={`${line.name}-${i}`}
                                className="flex items-center justify-between gap-3 text-slate-700"
                              >
                                <span className="truncate font-medium text-slate-800">
                                  {line.name}
                                </span>
                                <span className="font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                                  {line.unitPrice > 0
                                    ? `${line.qty} × ${formatCurrency(line.unitPrice)} = ${formatCurrency(line.lineTotal)}`
                                    : `×${line.qty}`}
                                </span>
                              </div>
                            ))}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                            <div>{s.paymentMethod}</div>
                            <div className="text-slate-400 font-mono mt-0.5">
                              {s.totalUnits} unit(s)
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                            {formatCurrency(s.totalAmount)}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedReceipt(s)}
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
        </div>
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

      {selectedReceipt && (
        <DigitalReceiptModal
          receipt={selectedReceipt}
          onClose={() => setSelectedReceipt(null)}
        />
      )}
    </AppShell>
  );
}
