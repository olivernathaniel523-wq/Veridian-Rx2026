import React, { useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { generateRxNumber } from '../lib/validation';
import type { Medication, PrescriptionRecord, PrescriptionStatus } from '../types/pharmacy';
import { DrugImagePicker } from './DrugThumbnail';

export function PrescriptionStatusBadge({ status }: { status: PrescriptionStatus }) {
  const styles: Record<PrescriptionStatus, string> = {
    pending: 'bg-amber-50 border-amber-200 text-amber-800',
    verified: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    dispensed: 'bg-slate-100 border-slate-200 text-slate-700',
    rejected: 'bg-red-50 border-red-200 text-red-700',
  };
  const labels: Record<PrescriptionStatus, string> = {
    pending: 'Pending Pharmacist Review',
    verified: 'Verified Rx',
    dispensed: 'Dispensed',
    rejected: 'Rejected',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}

export function PrescriptionFormModal({
  medications,
  isAdmin,
  defaultSummary = '',
  defaultMedicationId = '',
  onClose,
  onSubmit,
}: {
  medications: Medication[];
  isAdmin: boolean;
  defaultSummary?: string;
  defaultMedicationId?: string;
  onClose: () => void;
  onSubmit: (
    data: {
      rxNumber: string;
      patientName: string;
      patientAgeOrDob: string;
      prescriberName: string;
      prcLicenseNo: string;
      clinicOrHospital: string;
      prescribedDate: string;
      medicationSummary: string;
      linkedMedicationId: string;
      rxImageUrl?: string;
      notes: string;
    },
    autoVerify: boolean
  ) => Promise<void>;
}) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [rxNumber, setRxNumber] = useState(() => generateRxNumber());
  const [patientName, setPatientName] = useState('');
  const [patientAgeOrDob, setPatientAgeOrDob] = useState('');
  const [prescriberName, setPrescriberName] = useState('');
  const [prcLicenseNo, setPrcLicenseNo] = useState('');
  const [clinicOrHospital, setClinicOrHospital] = useState('');
  const [prescribedDate, setPrescribedDate] = useState(todayIso);
  const [linkedMedicationId, setLinkedMedicationId] = useState(defaultMedicationId);
  const [medicationSummary, setMedicationSummary] = useState(defaultSummary);
  const [rxImageUrl, setRxImageUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [autoVerify, setAutoVerify] = useState(isAdmin);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rxMedsFirst = [...medications].sort((a, b) => {
    const aRx = a.classification === 'Branded (Rx)' ? 0 : 1;
    const bRx = b.classification === 'Branded (Rx)' ? 0 : 1;
    if (aRx !== bRx) return aRx - bRx;
    return a.name.localeCompare(b.name);
  });

  function handleSelectMedication(medId: string) {
    setLinkedMedicationId(medId);
    const med = medications.find((m) => m.id === medId);
    if (med && !medicationSummary.trim()) {
      setMedicationSummary(`${med.name} (${med.genericName})`);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit(
        {
          rxNumber,
          patientName,
          patientAgeOrDob,
          prescriberName,
          prcLicenseNo,
          clinicOrHospital,
          prescribedDate,
          medicationSummary,
          linkedMedicationId,
          rxImageUrl,
          notes,
        },
        isAdmin ? autoVerify : false
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save prescription record.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Log Prescription (Rx) for Verification
              </h2>
              <p className="text-xs text-slate-500">
                {isAdmin
                  ? 'Record and verify patient Rx credentials before dispensing Rx items.'
                  : 'Submit patient Rx details & photo for Pharmacist verification before POS checkout.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
            aria-label="Close prescription form"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Rx Reference Number *
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={40}
                value={rxNumber}
                onChange={(e) => setRxNumber(e.target.value)}
                placeholder="RX-2612-10492"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Prescribed Date *
              </label>
              <input
                type="date"
                required
                value={prescribedDate}
                onChange={(e) => setPrescribedDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Patient Full Name *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="e.g. Juan Dela Cruz"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Patient Age / Birthdate (Optional)
              </label>
              <input
                type="text"
                maxLength={30}
                value={patientAgeOrDob}
                onChange={(e) => setPatientAgeOrDob(e.target.value)}
                placeholder="e.g. 42 yrs / 1984-05-12"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Prescribing Doctor *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={prescriberName}
                onChange={(e) => setPrescriberName(e.target.value)}
                placeholder="Dr. Maria Santos, MD"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                PRC / PTR License No. *
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={40}
                value={prcLicenseNo}
                onChange={(e) => setPrcLicenseNo(e.target.value)}
                placeholder="PRC-0148921"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Clinic / Hospital
              </label>
              <input
                type="text"
                maxLength={120}
                value={clinicOrHospital}
                onChange={(e) => setClinicOrHospital(e.target.value)}
                placeholder="St. Luke's Medical Clinic"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Link Inventory Batch (Optional)
              </label>
              <select
                value={linkedMedicationId}
                onChange={(e) => handleSelectMedication(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              >
                <option value="">General / Multiple Medications</option>
                {rxMedsFirst.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.ndcCode}) · {m.classification}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Prescribed Medication &amp; Dosage (Sig) *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={240}
                value={medicationSummary}
                onChange={(e) => setMedicationSummary(e.target.value)}
                placeholder="e.g. Amoxicillin 500mg Cap × 21, 1 cap TID × 7d"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <DrugImagePicker
            imageUrl={rxImageUrl}
            onChange={setRxImageUrl}
            label="Prescription (Rx) Pad Photo / Scan (Optional)"
          />

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Verification Notes / Instructions
            </label>
            <textarea
              rows={2}
              maxLength={240}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Check patient ID, confirm dosage strength, or note partial fill..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
            />
          </div>

          {isAdmin ? (
            <label className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900 cursor-pointer">
              <input
                type="checkbox"
                checked={autoVerify}
                onChange={(e) => setAutoVerify(e.target.checked)}
                className="rounded border-emerald-400 text-emerald-700 focus:ring-emerald-700"
              />
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="font-medium">
                Verify &amp; Approve immediately (ready for Seller POS dispensing)
              </span>
            </label>
          ) : (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
              Submitting from Seller Counter enters the <strong>Pending Pharmacist Verification</strong> queue until an Administrator approves it.
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg border border-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
            >
              {submitting
                ? 'Saving Rx...'
                : isAdmin && autoVerify
                  ? 'Save & Verify Rx'
                  : 'Submit Rx for Verification'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function PrescriptionDetailModal({
  prescription,
  isAdmin,
  onClose,
  onReview,
}: {
  prescription: PrescriptionRecord;
  isAdmin: boolean;
  onClose: () => void;
  onReview: (status: PrescriptionStatus, notes: string) => Promise<void>;
}) {
  const [notes, setNotes] = useState(prescription.notes || '');
  const [busy, setBusy] = useState(false);

  async function handleAction(status: PrescriptionStatus) {
    setBusy(true);
    try {
      await onReview(status, notes);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900 font-mono">
                  {prescription.rxNumber}
                </h2>
                <PrescriptionStatusBadge status={prescription.status} />
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Prescribed {prescription.prescribedDate} · Submitted by {prescription.submittedByName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
            aria-label="Close prescription details"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-slate-500 block">Patient Name</span>
              <span className="font-semibold text-slate-900 text-sm">
                {prescription.patientName}
              </span>
              {prescription.patientAgeOrDob && (
                <span className="block text-slate-500 mt-0.5">
                  Age / DOB: {prescription.patientAgeOrDob}
                </span>
              )}
            </div>
            <div>
              <span className="text-slate-500 block">Prescribing Physician</span>
              <span className="font-semibold text-slate-900 text-sm">
                {prescription.prescriberName}
              </span>
              <span className="block font-mono text-slate-600 mt-0.5">
                PRC/PTR: {prescription.prcLicenseNo}
              </span>
              {prescription.clinicOrHospital && (
                <span className="block text-slate-500 mt-0.5">
                  {prescription.clinicOrHospital}
                </span>
              )}
            </div>
            <div className="sm:col-span-2 pt-2 border-t border-slate-200">
              <span className="text-slate-500 block">Prescribed Medication &amp; Sig</span>
              <span className="font-medium text-slate-900 text-sm">
                {prescription.medicationSummary}
              </span>
            </div>
            {prescription.verifiedByName && (
              <div className="sm:col-span-2 pt-2 border-t border-slate-200">
                <span className="text-slate-500 block">Pharmacist Reviewer</span>
                <span className="font-medium text-emerald-800">
                  {prescription.verifiedByName}
                </span>
              </div>
            )}
          </div>

          {prescription.rxImageUrl && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-600 mb-2">
                Attached Prescription (Rx) Image
              </p>
              <img
                src={prescription.rxImageUrl}
                alt={`Prescription ${prescription.rxNumber}`}
                className="w-full max-h-64 object-contain rounded-lg border border-slate-200 bg-white"
              />
            </div>
          )}

          {isAdmin ? (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Pharmacist Review Notes
              </label>
              <textarea
                rows={2}
                maxLength={240}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add clinical verification remarks or reason for rejection..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
          ) : (
            prescription.notes && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                <strong className="block text-slate-900 mb-0.5">Pharmacist Notes</strong>
                {prescription.notes}
              </div>
            )
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg border border-slate-200"
            >
              Close
            </button>
            {isAdmin && prescription.status !== 'rejected' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAction('rejected')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg disabled:opacity-60"
              >
                <XCircle className="w-4 h-4" />
                <span>Reject Rx</span>
              </button>
            )}
            {isAdmin && prescription.status !== 'verified' && prescription.status !== 'dispensed' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAction('verified')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Verify &amp; Approve Rx</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
