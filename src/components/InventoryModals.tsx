import React, { useState } from 'react';
import { X } from 'lucide-react';
import {
  DOSAGE_FORMS,
  MEDICATION_CATEGORIES,
  RESTOCK_URGENCIES,
} from '../lib/validation';
import type {
  DosageForm,
  Medication,
  MedicationCategory,
  MovementType,
  RestockUrgency,
} from '../types/pharmacy';
import type { MedicationInput } from '../lib/pharmacyService';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}

function ModalShell({ title, subtitle, onClose, children }: ModalShellProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-lg">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
            {subtitle && (
              <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

export function DispenseModal({
  medication,
  onClose,
  onSubmit,
}: {
  medication: Medication;
  onClose: () => void;
  onSubmit: (quantity: number, note: string) => Promise<void>;
}) {
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (qty <= 0 || qty > medication.quantity) {
      setError(`Enter a quantity between 1 and ${medication.quantity}.`);
      return;
    }
    if (!note.trim()) {
      setError('Enter a prescription number or dispensing reference note.');
      return;
    }
    setBusy(true);
    try {
      await onSubmit(qty, note.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to dispense stock.');
      setBusy(false);
    }
  }

  return (
    <ModalShell
      title="Dispense medication"
      subtitle={`${medication.name} · NDC ${medication.ndcCode} · Batch ${medication.batchNumber}`}
      onClose={onClose}
    >
      <form onSubmit={handleFormSubmit} className="space-y-4">
        <div className="flex items-center justify-between py-2.5 px-3.5 rounded-lg bg-slate-50 border border-slate-200 text-sm">
          <span className="text-slate-600">Available on hand</span>
          <span className="font-mono font-medium text-slate-900 tabular-nums">
            {medication.quantity} {medication.unit}
          </span>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            {error}
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-slate-800 mb-1.5">
            Quantity to dispense ({medication.unit})
          </label>
          <input
            type="number"
            min={1}
            max={medication.quantity}
            required
            value={qty}
            onChange={(e) => setQty(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono tabular-nums focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-800 mb-1.5">
            Prescription / Ward reference
          </label>
          <input
            type="text"
            required
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="RX-48219 · Outpatient Window 2"
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg border border-slate-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || medication.quantity <= 0}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
          >
            {busy ? 'Recording...' : 'Confirm dispense'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function StockAdjustModal({
  medication,
  onClose,
  onSubmit,
}: {
  medication: Medication;
  onClose: () => void;
  onSubmit: (type: MovementType, quantity: number, note: string) => Promise<void>;
}) {
  const [type, setType] = useState<MovementType>('restock');
  const [qty, setQty] = useState(50);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (qty <= 0) {
      setError('Enter a positive quantity.');
      return;
    }
    if (type === 'write_off' && qty > medication.quantity) {
      setError(`Cannot write off more than ${medication.quantity} ${medication.unit}.`);
      return;
    }
    setBusy(true);
    try {
      await onSubmit(type, qty, note.trim() || (type === 'restock' ? 'PO Restock Shipment' : 'Inventory write-off'));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to adjust stock.');
      setBusy(false);
    }
  }

  return (
    <ModalShell
      title="Restock or adjust stock"
      subtitle={`${medication.name} · Current: ${medication.quantity} ${medication.unit}`}
      onClose={onClose}
    >
      <form onSubmit={handleFormSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            {error}
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-slate-800 mb-1.5">
            Movement type
          </label>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as MovementType)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
          >
            <option value="restock">Receive shipment (+)</option>
            <option value="write_off">Expired / Damaged write-off (-)</option>
            <option value="adjustment">Audit count correction (+)</option>
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-800 mb-1.5">
            Quantity ({medication.unit})
          </label>
          <input
            type="number"
            min={1}
            max={100000}
            required
            value={qty}
            onChange={(e) => setQty(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono tabular-nums focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-800 mb-1.5">
            Purchase order / Audit note
          </label>
          <input
            type="text"
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="PO-2026-1142 · Lot verified"
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg border border-slate-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
          >
            {busy ? 'Updating...' : 'Apply stock change'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function RestockRequestModal({
  medication,
  onClose,
  onSubmit,
}: {
  medication: Medication;
  onClose: () => void;
  onSubmit: (qty: number, urgency: RestockUrgency, notes: string) => Promise<void>;
}) {
  const suggestedQty = Math.max(20, medication.reorderThreshold * 2 - medication.quantity);
  const [qty, setQty] = useState(suggestedQty);
  const [urgency, setUrgency] = useState<RestockUrgency>(
    medication.quantity <= 0 ? 'critical' : 'urgent'
  );
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (qty <= 0) {
      setError('Requested quantity must be at least 1.');
      return;
    }
    setBusy(true);
    try {
      await onSubmit(qty, urgency, notes.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit request.');
      setBusy(false);
    }
  }

  return (
    <ModalShell
      title="Submit restock request"
      subtitle={`${medication.name} · Current on hand: ${medication.quantity} ${medication.unit}`}
      onClose={onClose}
    >
      <form onSubmit={handleFormSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-800 mb-1.5">
              Requested quantity
            </label>
            <input
              type="number"
              min={1}
              max={100000}
              required
              value={qty}
              onChange={(e) => setQty(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono tabular-nums focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-800 mb-1.5">
              Urgency
            </label>
            <select
              value={urgency}
              onChange={(e) => setUrgency(e.target.value as RestockUrgency)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm capitalize focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
            >
              {RESTOCK_URGENCIES.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-800 mb-1.5">
            Clinical notes for procurement
          </label>
          <textarea
            rows={3}
            maxLength={240}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="High outpatient demand; shelf stock below reorder threshold."
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg border border-slate-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
          >
            {busy ? 'Submitting...' : 'Send restock request'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function MedicationFormModal({
  initial,
  onClose,
  onSubmit,
}: {
  initial?: Medication | null;
  onClose: () => void;
  onSubmit: (data: MedicationInput) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [genericName, setGenericName] = useState(initial?.genericName ?? '');
  const [ndcCode, setNdcCode] = useState(initial?.ndcCode ?? '');
  const [category, setCategory] = useState<MedicationCategory>(
    initial?.category ?? 'Antibiotics'
  );
  const [dosageForm, setDosageForm] = useState<DosageForm>(
    initial?.dosageForm ?? 'Tablet'
  );
  const [batchNumber, setBatchNumber] = useState(initial?.batchNumber ?? '');
  const [expiryDate, setExpiryDate] = useState(initial?.expiryDate ?? '2027-12-31');
  const [quantity, setQuantity] = useState(initial?.quantity ?? 100);
  const [reorderThreshold, setReorderThreshold] = useState(
    initial?.reorderThreshold ?? 25
  );
  const [unit, setUnit] = useState(initial?.unit ?? 'tablets');
  const [unitCost, setUnitCost] = useState(initial?.unitCost ?? 1.25);
  const [storageLocation, setStorageLocation] = useState(
    initial?.storageLocation ?? 'Bay A-01'
  );
  const [coldChain, setColdChain] = useState(initial?.coldChain ?? false);
  const [supplierName, setSupplierName] = useState(
    initial?.supplierName ?? 'McKesson Pharmaceutical'
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^[0-9-]+$/.test(ndcCode.trim()) || ndcCode.trim().length < 4) {
      setError('NDC code must contain only digits and hyphens (minimum 4 characters).');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate.trim())) {
      setError('Expiry date must use YYYY-MM-DD format.');
      return;
    }

    setBusy(true);
    try {
      await onSubmit({
        name,
        genericName,
        ndcCode,
        category,
        dosageForm,
        batchNumber,
        expiryDate,
        quantity,
        reorderThreshold,
        unit,
        unitCost,
        storageLocation,
        coldChain,
        supplierName,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save medication.');
      setBusy(false);
    }
  }

  return (
    <ModalShell
      title={initial ? 'Edit medication record' : 'Add medication to formulary'}
      subtitle="Master catalog fields are restricted to Pharmacy Administrators."
      onClose={onClose}
    >
      <form onSubmit={handleFormSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Brand / Dispense Name
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Amoxicillin Trihydrate 500mg"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Generic Ingredient
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={genericName}
              onChange={(e) => setGenericName(e.target.value)}
              placeholder="Amoxicillin"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              NDC Code
            </label>
            <input
              type="text"
              required
              maxLength={32}
              value={ndcCode}
              onChange={(e) => setNdcCode(e.target.value)}
              placeholder="0093-3109-05"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-teal-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Batch / Lot #
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={40}
              value={batchNumber}
              onChange={(e) => setBatchNumber(e.target.value)}
              placeholder="AMX-2604A"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-teal-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Expiry Date
            </label>
            <input
              type="date"
              required
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-teal-700 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Therapeutic Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MedicationCategory)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
            >
              {MEDICATION_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Dosage Form
            </label>
            <select
              value={dosageForm}
              onChange={(e) => setDosageForm(e.target.value as DosageForm)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
            >
              {DOSAGE_FORMS.map((form) => (
                <option key={form} value={form}>
                  {form}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              On Hand
            </label>
            <input
              type="number"
              min={0}
              max={1000000}
              required
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums focus:border-teal-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Reorder Min
            </label>
            <input
              type="number"
              min={0}
              max={100000}
              required
              value={reorderThreshold}
              onChange={(e) => setReorderThreshold(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums focus:border-teal-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Unit
            </label>
            <input
              type="text"
              required
              maxLength={24}
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="tablets"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Unit Cost ($)
            </label>
            <input
              type="number"
              min={0}
              max={100000}
              step="0.01"
              required
              value={unitCost}
              onChange={(e) => setUnitCost(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums focus:border-teal-700 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Storage Location
            </label>
            <input
              type="text"
              required
              maxLength={60}
              value={storageLocation}
              onChange={(e) => setStorageLocation(e.target.value)}
              placeholder="Bay A-04"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Supplier
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              placeholder="McKesson Pharmaceutical"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={coldChain}
            onChange={(e) => setColdChain(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
          />
          <span>Requires refrigerated cold-chain storage (2–8°C)</span>
        </label>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg border border-slate-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-60"
          >
            {busy ? 'Saving...' : initial ? 'Save changes' : 'Add medication'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
