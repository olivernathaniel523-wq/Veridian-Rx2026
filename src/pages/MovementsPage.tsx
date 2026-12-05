import { useEffect, useMemo, useState } from 'react';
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
import type { RestockRequest, StockMovement } from '../types/pharmacy';

type ViewTab = 'movements' | 'requests';

export function MovementsPage() {
  const { authReady, firebaseUser, isAdmin, effectiveRole } = useAuth();
  const [activeTab, setActiveTab] = useState<ViewTab>('movements');
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [requests, setRequests] = useState<RestockRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const uid = firebaseUser?.uid;
  const adminScope = isAdmin && effectiveRole === 'admin';

  useEffect(() => {
    if (!authReady || !uid) return;
    setLoading(true);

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

    const unsubMov = onSnapshot(
      movQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as StockMovement);
        list.sort(
          (a, b) =>
            (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0)
        );
        setMovements(list);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'stockMovements');
      }
    );

    const unsubReq = onSnapshot(
      reqQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as RestockRequest);
        list.sort(
          (a, b) =>
            (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0)
        );
        setRequests(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'restockRequests');
      }
    );

    return () => {
      unsubMov();
      unsubReq();
    };
  }, [authReady, uid, adminScope]);

  const filteredMovements = useMemo(() => {
    if (typeFilter === 'all') return movements;
    return movements.filter((m) => m.type === typeFilter);
  }, [movements, typeFilter]);

  function exportAuditCsv() {
    const headers = [
      'Timestamp',
      'Type',
      'Medication',
      'NDC',
      'Delta',
      'Previous Qty',
      'New Qty',
      'Performed By',
      'Role',
      'Reference',
    ];
    const rows = filteredMovements.map((m) => [
      m.createdAt ? m.createdAt.toDate().toISOString() : '',
      m.type,
      m.medicationName,
      m.ndcCode,
      String(m.quantityDelta),
      String(m.previousQuantity),
      String(m.newQuantity),
      m.performedByName,
      m.performedByRole,
      m.referenceNote,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `veridian-rx-audit-${new Date().toISOString().slice(0, 10)}.csv`;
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
      title="Movements & Restock Queue"
      breadcrumb="Veridian Rx / Movements & Restocks"
      primaryAction={
        activeTab === 'movements' && filteredMovements.length > 0 ? (
          <button
            type="button"
            onClick={exportAuditCsv}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Export audit CSV</span>
          </button>
        ) : undefined
      }
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('movements')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'movements'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Stock Movement Ledger ({movements.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'requests'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Restock Requests ({requests.length})
          </button>
        </div>

        {activeTab === 'movements' && (
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'All events' },
                { id: 'dispense', label: 'Dispense' },
                { id: 'restock', label: 'Restock' },
                { id: 'write_off', label: 'Write-off' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTypeFilter(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  typeFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {activeTab === 'movements' ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-10 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : filteredMovements.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-base font-medium text-slate-900 mb-1">
                No stock movements recorded yet
              </p>
              <p className="text-sm text-slate-500">
                {adminScope
                  ? 'Dispensing, restocking, and write-off events will appear here automatically.'
                  : 'Your personal dispensing transactions will appear here once recorded.'}
              </p>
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
                    <th className="py-3 px-4">Performed by</th>
                    <th className="py-3 px-4">Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredMovements.map((m) => (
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
                          NDC {m.ndcCode}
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
                        <span className="font-medium text-slate-900">
                          {m.performedByName}
                        </span>{' '}
                        · {m.performedByRole === 'admin' ? 'Admin' : 'Staff'}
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
            <div className="p-12 text-center">
              <p className="text-base font-medium text-slate-900 mb-1">
                No restock requests submitted
              </p>
              <p className="text-sm text-slate-500">
                Staff can submit replenishment requests from any medication row in the Inventory view.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Medication</th>
                    <th className="py-3 px-4 text-right">Qty Requested</th>
                    <th className="py-3 px-4">Urgency</th>
                    <th className="py-3 px-4">Requested by</th>
                    <th className="py-3 px-4">Notes</th>
                    <th className="py-3 px-4">Status</th>
                    {adminScope && <th className="py-3 px-4 text-right">Review</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {requests.map((req) => (
                    <tr key={req.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {req.medicationName}
                        </div>
                        <div className="font-mono text-xs text-slate-500">
                          NDC {req.ndcCode}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                        {req.requestedQuantity}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium capitalize">
                        <span
                          className={
                            req.urgency === 'critical'
                              ? 'text-red-700'
                              : req.urgency === 'urgent'
                                ? 'text-amber-700'
                                : 'text-slate-600'
                          }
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
                      <td className="py-3 px-4 text-xs font-medium capitalize">
                        <span
                          className={
                            req.status === 'fulfilled' || req.status === 'approved'
                              ? 'text-emerald-700'
                              : req.status === 'declined'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }
                        >
                          {req.status}
                        </span>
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
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-md"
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
