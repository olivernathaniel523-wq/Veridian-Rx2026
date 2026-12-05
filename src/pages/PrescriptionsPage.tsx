import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Eye,
  FileCheck2,
  Image as ImageIcon,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  Trash2,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { MedicineQrScannerModal } from '../components/MedicineQrModal';
import {
  PrescriptionDetailModal,
  PrescriptionFormModal,
  PrescriptionStatusBadge,
} from '../components/PrescriptionModals';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { db } from '../lib/firebase';
import {
  createPrescription,
  deletePrescription,
  reviewPrescription,
} from '../lib/pharmacyService';
import type {
  Medication,
  PrescriptionRecord,
  PrescriptionStatus,
} from '../types/pharmacy';

export function PrescriptionsPage({
  panelMode,
}: {
  panelMode: 'admin' | 'seller';
}) {
  const { authReady, firebaseUser, profile, isAdmin, effectiveRole } = useAuth();
  const { medications } = useInventory();
  const navigate = useNavigate();

  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PrescriptionStatus>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [prefillMed, setPrefillMed] = useState<Medication | null>(null);
  const [selectedRx, setSelectedRx] = useState<PrescriptionRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const uid = firebaseUser?.uid;
  const adminCanVerify = isAdmin && effectiveRole === 'admin';
  const actorName =
    profile?.displayName || firebaseUser?.displayName || firebaseUser?.email || 'Pharmacy Staff';

  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(
      collection(db, 'prescriptions'),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setPrescriptions(snap.docs.map((d) => d.data() as PrescriptionRecord));
        setLoading(false);
      },
      () => {
        setPrescriptions([]);
        setLoading(false);
      }
    );
    return unsub;
  }, [authReady, uid]);

  const metrics = useMemo(() => {
    let pending = 0;
    let verified = 0;
    let dispensed = 0;
    for (const rx of prescriptions) {
      if (rx.status === 'pending') pending += 1;
      else if (rx.status === 'verified') verified += 1;
      else if (rx.status === 'dispensed') dispensed += 1;
    }
    return {
      total: prescriptions.length,
      pending,
      verified,
      dispensed,
    };
  }, [prescriptions]);

  const filteredPrescriptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return prescriptions.filter((rx) => {
      if (statusFilter !== 'all' && rx.status !== statusFilter) return false;
      if (!q) return true;
      return (
        rx.rxNumber.toLowerCase().includes(q) ||
        rx.patientName.toLowerCase().includes(q) ||
        rx.prescriberName.toLowerCase().includes(q) ||
        rx.prcLicenseNo.toLowerCase().includes(q) ||
        rx.medicationSummary.toLowerCase().includes(q)
      );
    });
  }, [prescriptions, search, statusFilter]);

  function notify(msg: string) {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  }

  async function handleQuickReview(rx: PrescriptionRecord, status: 'verified' | 'rejected') {
    if (!uid || !adminCanVerify) return;
    setBusyId(rx.id);
    try {
      await reviewPrescription({
        prescription: rx,
        status,
        reviewerUid: uid,
        reviewerName: actorName,
      });
      notify(
        status === 'verified'
          ? `Prescription ${rx.rxNumber} verified for dispensing.`
          : `Prescription ${rx.rxNumber} marked as rejected.`
      );
    } finally {
      setBusyId(null);
    }
  }

  const posRoute = isAdmin && effectiveRole === 'admin' ? '/pos' : '/';

  return (
    <AppShell
      breadcrumb={
        panelMode === 'admin'
          ? 'Admin Panel / Prescription Verification'
          : 'Seller Panel / Prescription Verification'
      }
      primaryAction={
        <button
          type="button"
          onClick={() => {
            setPrefillMed(null);
            setShowAddModal(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>Log New Rx</span>
        </button>
      }
    >
      {feedback && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-700 hover:text-emerald-900"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Prescription (Rx) Verification
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {adminCanVerify
              ? 'Review counter Rx submissions, verify doctor PRC licenses, and approve Rx dispensing.'
              : 'Submit patient prescriptions for Pharmacist verification and dispense approved Rx orders in POS.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowQrScanner(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <QrCode className="w-4 h-4 text-emerald-700" />
            <span>Scan Medicine QR</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPrefillMed(null);
              setShowAddModal(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <FileCheck2 className="w-4 h-4" />
            <span>Log Rx Record</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">Pending Review</p>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums ${
              metrics.pending > 0 ? 'text-amber-600' : 'text-slate-900'
            }`}
          >
            {metrics.pending}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Awaiting pharmacist verification
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">Verified &amp; Ready</p>
          <p className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {metrics.verified}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Cleared for POS dispensing
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">Dispensed Rx</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {metrics.dispensed}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Completed at POS counter
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">Total Rx Logged</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {metrics.total}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Synced across Admin &amp; Seller panels
          </p>
        </div>
      </section>

      {/* Filter & Queue Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Rx #, patient, doctor, PRC license, or medicine..."
              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'pending', label: `Pending (${metrics.pending})` },
                { id: 'verified', label: 'Verified' },
                { id: 'dispensed', label: 'Dispensed' },
                { id: 'rejected', label: 'Rejected' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-14 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filteredPrescriptions.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-base font-medium text-slate-900 mb-1">
              {prescriptions.length === 0
                ? 'No prescriptions logged yet'
                : 'No prescriptions match the current filter'}
            </p>
            <p className="text-sm text-slate-500 max-w-md mx-auto mb-5">
              {prescriptions.length === 0
                ? 'Log a patient prescription with PRC license details or scan a Medicine QR to start verifying Rx orders.'
                : 'Try clearing the search query or switching status tabs.'}
            </p>
            {prescriptions.length === 0 && (
              <button
                type="button"
                onClick={() => {
                  setPrefillMed(null);
                  setShowAddModal(true);
                }}
                className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
              >
                Log First Prescription
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Rx Reference</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Prescriber &amp; PRC</th>
                  <th className="py-3 px-4">Prescribed Medication</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredPrescriptions.map((rx) => (
                  <tr key={rx.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900">
                          {rx.rxNumber}
                        </span>
                        {rx.rxImageUrl && (
                          <span
                            title="Prescription pad photo attached"
                            className="inline-flex items-center text-emerald-700"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 font-mono">
                        {rx.prescribedDate}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-900">{rx.patientName}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {rx.patientAgeOrDob || `Logged by ${rx.submittedByName}`}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="text-slate-900 font-medium">{rx.prescriberName}</div>
                      <div className="font-mono text-xs text-slate-500 mt-0.5">
                        {rx.prcLicenseNo}
                        {rx.clinicOrHospital ? ` · ${rx.clinicOrHospital}` : ''}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 max-w-xs">
                      <p className="text-xs text-slate-800 line-clamp-2">
                        {rx.medicationSummary}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <PrescriptionStatusBadge status={rx.status} />
                      {rx.verifiedByName && (
                        <div className="text-[11px] text-slate-500 mt-1">
                          By {rx.verifiedByName}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {rx.status === 'verified' && (
                          <button
                            type="button"
                            onClick={() =>
                              navigate(posRoute, { state: { prefillRxId: rx.id } })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
                          >
                            <ShoppingBag className="w-3 h-3" />
                            <span>Dispense</span>
                          </button>
                        )}
                        {adminCanVerify && rx.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === rx.id}
                              onClick={() => void handleQuickReview(rx, 'verified')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md whitespace-nowrap disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Verify</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === rx.id}
                              onClick={() => void handleQuickReview(rx, 'rejected')}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-md whitespace-nowrap disabled:opacity-50"
                            >
                              <XCircle className="w-3 h-3" />
                              <span>Reject</span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedRx(rx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-md border border-slate-200 whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Inspect</span>
                        </button>
                        {adminCanVerify && (
                          <button
                            type="button"
                            onClick={() => {
                              void deletePrescription(rx.id).then(() =>
                                notify(`Deleted Rx ${rx.rxNumber}.`)
                              );
                            }}
                            aria-label={`Delete ${rx.rxNumber}`}
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded-md hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showAddModal && uid && (
        <PrescriptionFormModal
          medications={medications}
          isAdmin={adminCanVerify}
          defaultMedicationId={prefillMed?.id || ''}
          defaultSummary={
            prefillMed ? `${prefillMed.name} (${prefillMed.genericName})` : ''
          }
          onClose={() => {
            setShowAddModal(false);
            setPrefillMed(null);
          }}
          onSubmit={async (data, autoVerify) => {
            const created = await createPrescription({
              input: data,
              actorUid: uid,
              actorName,
              actorRole: effectiveRole,
              autoVerify,
            });
            notify(
              created.status === 'verified'
                ? `Rx ${created.rxNumber} saved and verified.`
                : `Rx ${created.rxNumber} submitted for pharmacist verification.`
            );
          }}
        />
      )}

      {selectedRx && uid && (
        <PrescriptionDetailModal
          prescription={selectedRx}
          isAdmin={adminCanVerify}
          onClose={() => setSelectedRx(null)}
          onReview={async (status, notes) => {
            await reviewPrescription({
              prescription: selectedRx,
              status,
              reviewerUid: uid,
              reviewerName: actorName,
              notes,
            });
            notify(`Rx ${selectedRx.rxNumber} updated to ${status}.`);
          }}
        />
      )}

      {showQrScanner && (
        <MedicineQrScannerModal
          medications={medications}
          title="Scan Medicine QR for Prescription"
          subtitle="Scan a medicine QR label to pre-fill a prescription verification entry."
          actionLabel="Pre-fill Rx"
          onSelectMedication={(med) => {
            setPrefillMed(med);
            setShowAddModal(true);
          }}
          onClose={() => setShowQrScanner(false)}
        />
      )}
    </AppShell>
  );
}
