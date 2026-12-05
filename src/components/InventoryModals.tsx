import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  Check,
  ExternalLink,
  Loader2,
  Lock,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  buildGooglePriceSearchUrl,
  calculateMarginPct,
  DOSAGE_FORMS,
  DRUG_CLASSIFICATIONS,
  formatCurrency,
  getProductUnitLabel,
  MEDICATION_CATEGORIES,
  RESTOCK_URGENCIES,
} from '../lib/validation';
import {
  PHARMA_MANUFACTURERS,
  type DrugReferenceItem,
} from '../lib/drugReference';
import { compareOwnerVsMemoSrp, getPhMemoSrp } from '../lib/phMemoSrp';
import { useDrugReferences } from '../context/DrugReferenceContext';
import { DrugThumbnail } from './DrugThumbnail';
import { AiPhotoScannerModal } from './AiPhotoScannerModal';
import {
  scanProductImageWithAi,
  type ScannedProductResult,
} from '../lib/aiScannerService';
import type {
  DosageForm,
  DrugClassification,
  Medication,
  MedicationCategory,
  MovementType,
  RestockUrgency,
} from '../types/pharmacy';
import type { MedicationInput } from '../lib/pharmacyService';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  onClose: () => void;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

function ModalShell({
  title,
  subtitle,
  maxWidthClass = 'max-w-xl',
  onClose,
  headerActions,
  children,
}: ModalShellProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`bg-white border border-slate-200 rounded-xl ${maxWidthClass} w-full max-h-[90vh] overflow-y-auto shadow-xl`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
            {subtitle && (
              <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
            )}
          </div>
          <div className="flex items-center gap-3">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md shrink-0"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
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
  const [qty, setQty] = useState(25);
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
      await onSubmit(
        type,
        qty,
        note.trim() || (type === 'restock' ? 'PO Restock Shipment' : 'Inventory write-off')
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to adjust stock.');
      setBusy(false);
    }
  }

  return (
    <ModalShell
      title="Restock or adjust batch"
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
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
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
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono tabular-nums focus:border-emerald-700 focus:outline-none"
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
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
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
            className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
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
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono tabular-nums focus:border-emerald-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-800 mb-1.5">
              Urgency
            </label>
            <select
              value={urgency}
              onChange={(e) => setUrgency(e.target.value as RestockUrgency)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm capitalize focus:border-emerald-700 focus:outline-none"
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
            placeholder="Counter stock running low; needed for upcoming shift."
            className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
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
            className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
          >
            {busy ? 'Submitting...' : 'Send restock request'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function splitGenericAndStrength(raw: string): { generic: string; strength: string } {
  const match = raw.match(/^(.*?)\s+(\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|mL|U\/mL|IU|%|mg\/\d*mL).*)$/i);
  if (match) {
    return { generic: match[1].trim(), strength: match[2].trim() };
  }
  return { generic: raw.trim(), strength: '' };
}

export function MedicationFormModal({
  initial,
  prefillReference,
  prefillScannedData,
  onClose,
  onSubmit,
}: {
  initial?: Medication | null;
  prefillReference?: DrugReferenceItem | null;
  prefillScannedData?: ScannedProductResult | null;
  onClose: () => void;
  onSubmit: (data: MedicationInput) => Promise<void>;
}) {
  const { references } = useDrugReferences();
  const initialSplit = splitGenericAndStrength(initial?.genericName ?? '');
  const initialQty = initial?.quantity ?? (prefillReference ? prefillReference.boxes * prefillReference.banigPerBox * prefillReference.pcsPerBanig : 500);
  const initialBoxes = initial
    ? Math.max(1, Math.floor(initialQty / 100))
    : prefillReference?.boxes ?? 5;
  const initialBanigPerBox = initial
    ? initialQty % 100 === 0
      ? 10
      : Math.max(1, Math.floor(initialQty / 10))
    : prefillReference?.banigPerBox ?? 10;
  const initialPcsPerBanig = initial
    ? initialQty % 10 === 0
      ? 10
      : 1
    : prefillReference?.pcsPerBanig ?? 10;

  const initialMfgRaw = initial?.manufacturer ?? prefillReference?.manufacturer ?? '';
  const initialMfgInList = initialMfgRaw
    ? PHARMA_MANUFACTURERS.includes(initialMfgRaw)
    : false;

  const [showAiScannerModal, setShowAiScannerModal] = useState(false);
  const [aiScanningDirect, setAiScanningDirect] = useState(false);
  const [aiScanFeedback, setAiScanFeedback] = useState<string | null>(null);
  const directFileInputRef = useRef<HTMLInputElement | null>(null);

  const [refQuery, setRefQuery] = useState('');
  const [showRefResults, setShowRefResults] = useState(false);
  const [vitaminsOnly, setVitaminsOnly] = useState(false);
  const [autoFilledLabel, setAutoFilledLabel] = useState<string | null>(
    prefillReference ? `${prefillReference.brandName} (${prefillReference.strength})` : null
  );

  const [name, setName] = useState(initial?.name ?? prefillReference?.brandName ?? '');
  const [genericBase, setGenericBase] = useState(
    initial ? initialSplit.generic : prefillReference?.genericName ?? ''
  );
  const [strength, setStrength] = useState(
    initial ? initialSplit.strength : prefillReference?.strength ?? '500 mg'
  );
  const [ndcCode, setNdcCode] = useState(
    initial?.ndcCode ?? prefillReference?.skuCode ?? ''
  );
  const [batchNumber, setBatchNumber] = useState(() => {
    if (initial?.batchNumber) return initial.batchNumber;
    if (prefillReference) {
      const part = prefillReference.skuCode.split('-')[1] || 'RX';
      return `B26-${part}-${Math.floor(10 + Math.random() * 89)}`;
    }
    return '';
  });
  const [category, setCategory] = useState<MedicationCategory>(
    initial?.category ?? prefillReference?.category ?? 'Antibiotics'
  );
  const [classification, setClassification] = useState<DrugClassification>(
    initial?.classification ?? prefillReference?.classification ?? 'Branded (Rx)'
  );
  const [dosageForm, setDosageForm] = useState<DosageForm>(
    initial?.dosageForm ?? prefillReference?.dosageForm ?? 'Tablet'
  );
  const [storageLocation, setStorageLocation] = useState(
    initial?.storageLocation ?? prefillReference?.shelfLocation ?? 'Bay A-01'
  );

  const [manufacturerChoice, setManufacturerChoice] = useState<string>(
    initialMfgRaw
      ? initialMfgInList
        ? initialMfgRaw
        : '__custom__'
      : ''
  );
  const [customManufacturer, setCustomManufacturer] = useState(
    initialMfgRaw && !initialMfgInList ? initialMfgRaw : ''
  );

  const [boxes, setBoxes] = useState(initialBoxes);
  const [banigPerBox, setBanigPerBox] = useState(initialBanigPerBox);
  const [pcsPerBanig, setPcsPerBanig] = useState(initialPcsPerBanig);
  const [quantity, setQuantity] = useState(initialQty);

  const [reorderThreshold, setReorderThreshold] = useState(
    initial?.reorderThreshold ?? prefillReference?.reorderThreshold ?? 50
  );
  const [unit, setUnit] = useState(initial?.unit ?? prefillReference?.unit ?? 'pcs');
  const [unitCost, setUnitCost] = useState(
    initial?.unitCost ?? prefillReference?.unitCost ?? 4.2
  );
  const [retailPrice, setRetailPrice] = useState(
    initial?.retailPrice ?? prefillReference?.retailPrice ?? 12.5
  );
  const [expiryDate, setExpiryDate] = useState(initial?.expiryDate ?? '2027-12-31');
  const [coldChain, setColdChain] = useState(
    initial?.coldChain ?? prefillReference?.coldChain ?? false
  );
  const [supplierName, setSupplierName] = useState(
    initial?.supplierName ?? 'McKesson Pharmaceutical'
  );
  const [imageUrl, setImageUrl] = useState(
    initial?.imageUrl ?? prefillReference?.imageUrl ?? ''
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matchedReference = useMemo(() => {
    const skuKey = ndcCode.trim().toLowerCase();
    const nameKey = name.trim().toLowerCase();
    if (!skuKey && !nameKey) return prefillReference ?? null;
    return (
      references.find(
        (r) =>
          (skuKey && r.skuCode.trim().toLowerCase() === skuKey) ||
          (nameKey && r.brandName.trim().toLowerCase() === nameKey)
      ) ?? null
    );
  }, [references, ndcCode, name, prefillReference]);

  const resolvedImageUrl = matchedReference
    ? matchedReference.isCustom
      ? matchedReference.imageUrl || ''
      : matchedReference.imageUrl || imageUrl || ''
    : imageUrl || '';

  const referenceMatches = useMemo(() => {
    const q = refQuery.trim().toLowerCase();
    return references.filter((item) => {
      if (vitaminsOnly && !item.isVitamin) return false;
      if (!q) return vitaminsOnly || showRefResults;
      return (
        item.brandName.toLowerCase().includes(q) ||
        item.genericName.toLowerCase().includes(q) ||
        item.strength.toLowerCase().includes(q) ||
        item.skuCode.toLowerCase().includes(q) ||
        item.manufacturer.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [references, refQuery, vitaminsOnly, showRefResults]);

  function applyDrugReference(item: DrugReferenceItem) {
    setName(item.brandName);
    setGenericBase(item.genericName);
    setStrength(item.strength);
    setNdcCode(item.skuCode);
    if (!batchNumber.trim()) {
      const codePart = item.skuCode.split('-')[1] || 'RX';
      setBatchNumber(`B26-${codePart}-${Math.floor(10 + Math.random() * 89)}`);
    }
    setCategory(item.category);
    setClassification(item.classification);
    setDosageForm(item.dosageForm);
    setStorageLocation(item.shelfLocation);
    if (PHARMA_MANUFACTURERS.includes(item.manufacturer)) {
      setManufacturerChoice(item.manufacturer);
      setCustomManufacturer('');
    } else {
      setManufacturerChoice('__custom__');
      setCustomManufacturer(item.manufacturer);
    }
    setBoxes(item.boxes);
    setBanigPerBox(item.banigPerBox);
    setPcsPerBanig(item.pcsPerBanig);
    setQuantity(item.boxes * item.banigPerBox * item.pcsPerBanig);
    setUnit(item.unit);
    setUnitCost(item.unitCost);
    setRetailPrice(item.retailPrice);
    setReorderThreshold(item.reorderThreshold);
    setColdChain(item.coldChain);
    setImageUrl(item.imageUrl ?? '');
    setAutoFilledLabel(`${item.brandName} (${item.strength})`);
    setShowRefResults(false);
    setVitaminsOnly(false);
    setError(null);
  }

  function applyAiScannedData(scanned: ScannedProductResult) {
    setName(scanned.brandName);
    setGenericBase(scanned.genericName);
    setStrength(scanned.strength);
    setNdcCode(scanned.skuCode);
    setBatchNumber(scanned.batchNumber);
    setCategory(scanned.category);
    setClassification(scanned.classification);
    setDosageForm(scanned.dosageForm);
    setStorageLocation(scanned.shelfLocation);
    if (PHARMA_MANUFACTURERS.includes(scanned.manufacturer)) {
      setManufacturerChoice(scanned.manufacturer);
      setCustomManufacturer('');
    } else {
      setManufacturerChoice('__custom__');
      setCustomManufacturer(scanned.manufacturer);
    }
    setBoxes(scanned.boxes);
    setBanigPerBox(scanned.banigPerBox);
    setPcsPerBanig(scanned.pcsPerBanig);
    setQuantity(scanned.boxes * scanned.banigPerBox * scanned.pcsPerBanig);
    setUnit(scanned.unit);
    setUnitCost(scanned.unitCost);
    setRetailPrice(scanned.retailPrice);
    setReorderThreshold(scanned.reorderThreshold);
    setExpiryDate(scanned.expiryDate);
    setColdChain(scanned.coldChain);
    if (scanned.imagePreviewUrl) {
      setImageUrl(scanned.imagePreviewUrl);
    }
    setAiScanFeedback(
      `AI successfully scanned "${scanned.brandName}" (${scanned.genericName || 'Formula'} ${scanned.strength})! Form details auto-filled.`
    );
    setError(null);
  }

  async function handleDirectFileScan(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAiScanningDirect(true);
    setError(null);
    try {
      const scanned = await scanProductImageWithAi(file);
      applyAiScannedData(scanned);
    } catch (err: any) {
      setError(err.message || 'Failed to scan product image with AI.');
    } finally {
      setAiScanningDirect(false);
      if (directFileInputRef.current) {
        directFileInputRef.current.value = '';
      }
    }
  }

  React.useEffect(() => {
    if (prefillScannedData) {
      applyAiScannedData(prefillScannedData);
    }
  }, [prefillScannedData]);

  function handleBoxesChange(nextBoxes: number) {
    const safe = Math.max(0, Math.round(nextBoxes));
    setBoxes(safe);
    setQuantity(safe * Math.max(1, banigPerBox) * Math.max(1, pcsPerBanig));
  }

  function handleBanigChange(nextBanig: number) {
    const safe = Math.max(1, Math.round(nextBanig));
    setBanigPerBox(safe);
    setQuantity(Math.max(0, boxes) * safe * Math.max(1, pcsPerBanig));
  }

  function handlePcsPerBanigChange(nextPcs: number) {
    const safe = Math.max(1, Math.round(nextPcs));
    setPcsPerBanig(safe);
    setQuantity(Math.max(0, boxes) * Math.max(1, banigPerBox) * safe);
  }

  const resolvedManufacturer =
    manufacturerChoice === '__custom__'
      ? customManufacturer.trim()
      : manufacturerChoice.trim();

  const totalBanigCount = Math.max(0, boxes) * Math.max(1, banigPerBox);
  const calcMatchesTotal =
    Math.max(0, boxes) * Math.max(1, banigPerBox) * Math.max(1, pcsPerBanig) === quantity;
  const marginPct = calculateMarginPct(unitCost, retailPrice);
  const unitInfo = useMemo(
    () => getProductUnitLabel(dosageForm, unit),
    [dosageForm, unit]
  );
  const safePcsPerBanig = Math.max(1, pcsPerBanig);
  const safePcsPerBox = Math.max(1, banigPerBox) * safePcsPerBanig;

  const memoInfo = useMemo(
    () =>
      getPhMemoSrp({
        skuCode: ndcCode,
        genericName: genericBase,
        category,
        classification,
        unitCost,
        retailPrice,
      }),
    [ndcCode, genericBase, category, classification, unitCost, retailPrice]
  );
  const srpComparison = useMemo(
    () => compareOwnerVsMemoSrp(retailPrice, memoInfo),
    [retailPrice, memoInfo]
  );

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^[a-zA-Z0-9-]+$/.test(ndcCode.trim()) || ndcCode.trim().length < 3) {
      setError('SKU Code must contain only letters, digits, and hyphens (min 3 chars).');
      return;
    }
    if (!resolvedManufacturer || resolvedManufacturer.length < 2) {
      setError('Please select or enter a drug manufacturer.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate.trim())) {
      setError('Expiry date must use YYYY-MM-DD format.');
      return;
    }

    const cleanGeneric = genericBase.trim();
    const cleanStrength = strength.trim();
    const combinedGeneric =
      cleanStrength && !cleanGeneric.toLowerCase().includes(cleanStrength.toLowerCase())
        ? `${cleanGeneric} ${cleanStrength}`
        : cleanGeneric;

    setBusy(true);
    try {
      await onSubmit({
        name: name.trim(),
        genericName: combinedGeneric,
        ndcCode: ndcCode.trim(),
        classification,
        category,
        dosageForm,
        manufacturer: resolvedManufacturer,
        batchNumber: batchNumber.trim(),
        expiryDate: expiryDate.trim(),
        quantity,
        reorderThreshold,
        unit: unit.trim() || 'pcs',
        unitCost,
        retailPrice,
        storageLocation: storageLocation.trim(),
        coldChain,
        supplierName: supplierName.trim() || resolvedManufacturer,
        imageUrl: resolvedImageUrl,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save medication.');
      setBusy(false);
    }
  }

  const showDropdownList =
    showRefResults || vitaminsOnly || refQuery.trim().length > 0;

  return (
    <ModalShell
      title={initial ? 'Edit Medication Batch' : 'Add New Medication Batch'}
      subtitle="Admin-only catalog entry with real-time stock and expiration tracking."
      maxWidthClass="max-w-2xl"
      onClose={onClose}
      headerActions={
        <div className="flex items-center gap-2">
          <span className="hidden md:inline text-xs font-mono text-emerald-700 tabular-nums">
            Margin: {marginPct}% ({formatCurrency(Math.max(0, retailPrice - unitCost))}/{unit || 'pc'})
          </span>
          <button
            type="button"
            onClick={() => setShowAiScannerModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors shadow-xs"
            title="Scan product picture or label with Gemini AI"
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
            <span>AI Scan Pic</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 rounded-lg border border-slate-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="medication-form-element"
            disabled={busy}
            className="px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60 shadow-sm"
          >
            {busy ? 'Saving...' : initial ? 'Save Changes' : 'Add Medication Batch'}
          </button>
        </div>
      }
    >
      <form id="medication-form-element" onSubmit={handleFormSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            {error}
          </div>
        )}

        {/* AI Camera & Photo Product Auto-Fill Card */}
        <div className="rounded-xl border border-emerald-300 bg-linear-to-r from-emerald-50/90 via-teal-50/50 to-white p-4 space-y-3 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="p-2 bg-emerald-700 text-white rounded-xl shadow-xs shrink-0 mt-0.5 sm:mt-0">
                <Sparkles className="w-4 h-4 text-emerald-200" />
              </div>
              <div>
                <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                  <span>AI Product Picture Auto-Fill</span>
                  <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-200 px-1.5 py-0.2 rounded uppercase tracking-wider">
                    Gemini 4 AI
                  </span>
                </h3>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                  Take a picture or upload any drug box, bottle, or blister packaging to auto-fill brand, generic, dosage strength, SRP price, and packaging.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
              <input
                ref={directFileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleDirectFileScan}
                className="hidden"
              />
              <button
                type="button"
                disabled={aiScanningDirect}
                onClick={() => directFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg shadow-xs transition-colors disabled:opacity-60"
                title="Choose image from photos or files"
              >
                <Upload className="w-3.5 h-3.5 text-emerald-700" />
                <span>Upload Pic</span>
              </button>
              <button
                type="button"
                disabled={aiScanningDirect}
                onClick={() => setShowAiScannerModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg shadow-xs transition-colors disabled:opacity-60"
                title="Open live camera scanner"
              >
                <Camera className="w-3.5 h-3.5 text-emerald-200" />
                <span>Take Photo</span>
              </button>
            </div>
          </div>

          {aiScanningDirect && (
            <div className="flex items-center gap-2.5 rounded-lg border border-emerald-300 bg-emerald-100/70 px-3.5 py-2.5 text-xs text-emerald-950 font-medium">
              <Loader2 className="w-4 h-4 text-emerald-700 animate-spin shrink-0" />
              <span>Analyzing product picture with Gemini 4 AI... Extracting ingredients, dosage, and pricing...</span>
            </div>
          )}

          {aiScanFeedback && !aiScanningDirect && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-100/80 px-3.5 py-2 text-xs text-emerald-950">
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="font-medium truncate">{aiScanFeedback}</span>
              </span>
              <button
                type="button"
                onClick={() => setAiScanFeedback(null)}
                className="text-emerald-800 hover:text-emerald-950 text-[11px] font-semibold underline underline-offset-2 shrink-0 ml-2"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>

        {/* Search Drug Reference to Auto-Fill Card */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <Search className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>Search Drug Reference to Auto-Fill</span>
            </div>
            {showDropdownList && (
              <button
                type="button"
                onClick={() => {
                  setShowRefResults(false);
                  setVitaminsOnly(false);
                  setRefQuery('');
                }}
                className="text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                Close results
              </button>
            )}
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            Search any medication, strength, or vitamin (e.g. &quot;Biogesic&quot;, &quot;Solmux Advance&quot;, &quot;Vitamins&quot;, &quot;Enervon-C&quot;) to view product details, brand info, and auto-fill packaging.
          </p>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={refQuery}
                onChange={(e) => {
                  setRefQuery(e.target.value);
                  setVitaminsOnly(false);
                  setShowRefResults(true);
                }}
                placeholder="Type any letter or drug name (e.g. A, B, P, Sol...)"
                className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setVitaminsOnly(false);
                setShowRefResults(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0B1220] hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search Drug</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRefQuery('');
                setVitaminsOnly(true);
                setShowRefResults(true);
              }}
              className="inline-flex items-center justify-center px-3.5 py-2 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              All Vitamins
            </button>
          </div>

          {autoFilledLabel && !showDropdownList && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-900">
              <span className="inline-flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                Auto-filled packaging and Peso pricing for <strong>{autoFilledLabel}</strong>
              </span>
              <button
                type="button"
                onClick={() => setAutoFilledLabel(null)}
                className="text-emerald-700 hover:underline font-medium"
              >
                Dismiss
              </button>
            </div>
          )}

          {showDropdownList && (
            <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 max-h-52 overflow-y-auto">
              {referenceMatches.length === 0 ? (
                <p className="p-3 text-xs text-slate-500 text-center">
                  No reference match for &quot;{refQuery}&quot;. Enter details manually below.
                </p>
              ) : (
                referenceMatches.map((item) => {
                  const itemMemo = getPhMemoSrp(item);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => applyDrugReference(item)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50/60 transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <DrugThumbnail imageUrl={item.imageUrl} alt={item.brandName} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate flex items-center gap-1.5">
                            <span>{item.brandName}</span>
                            {item.isCustom && (
                              <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded">
                                Custom
                              </span>
                            )}
                            <span className="font-normal text-slate-500">
                              · {item.genericName} {item.strength}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                            {item.manufacturer} · {item.classification} · {item.boxes} box × {item.banigPerBox} banig × {item.pcsPerBanig} {item.unit}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-mono font-semibold text-emerald-700 tabular-nums">
                          Owner {formatCurrency(item.retailPrice)}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                          Memo {formatCurrency(itemMemo.srp)}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Read-Only Drug Image Preview (Editable Only in Drug Reference) */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <DrugThumbnail
              imageUrl={resolvedImageUrl}
              alt={name || 'Drug reference image'}
              size="lg"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Drug Product Image (Synced from Drug Reference)</span>
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                {resolvedImageUrl
                  ? 'Photo auto-linked from Drug Reference. Updating it there updates all inventory & POS selling screens.'
                  : 'No photo set in Drug Reference yet. Images can only be added or edited in the Drug Reference page.'}
              </p>
            </div>
          </div>
          <Link
            to="/drug-reference"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            Edit in Drug Reference
          </Link>
        </div>

        {/* Brand / Generic */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Brand / Product Name
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Amoxicillin Trihydrate"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Generic Name
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={genericBase}
              onChange={(e) => setGenericBase(e.target.value)}
              placeholder="e.g. Amoxicillin"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>
        </div>

        {/* SKU / Batch */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              SKU Code
            </label>
            <input
              type="text"
              required
              maxLength={32}
              value={ndcCode}
              onChange={(e) => setNdcCode(e.target.value)}
              placeholder="e.g. RX-AMX-500"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Batch Number
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={40}
              value={batchNumber}
              onChange={(e) => setBatchNumber(e.target.value)}
              placeholder="e.g. B26-AMX-09"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>
        </div>

        {/* Category / Classification */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Therapeutic Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MedicationCategory)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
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
              Product Classification
            </label>
            <select
              value={classification}
              onChange={(e) => setClassification(e.target.value as DrugClassification)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            >
              {DRUG_CLASSIFICATIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Dosage Form / Strength / Shelf Location */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Dosage Form
            </label>
            <select
              value={dosageForm}
              onChange={(e) => setDosageForm(e.target.value as DosageForm)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            >
              {DOSAGE_FORMS.map((form) => (
                <option key={form} value={form}>
                  {form}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Strength
            </label>
            <input
              type="text"
              maxLength={32}
              value={strength}
              onChange={(e) => setStrength(e.target.value)}
              placeholder="500 mg"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-6">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Shelf / Bin Location
            </label>
            <input
              type="text"
              required
              maxLength={60}
              value={storageLocation}
              onChange={(e) => setStorageLocation(e.target.value)}
              placeholder="Bay A-01"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>
        </div>

        {/* Drug Manufacturer & Supplier */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Drug Manufacturer
            </label>
            <select
              value={manufacturerChoice}
              onChange={(e) => setManufacturerChoice(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            >
              <option value="" disabled>
                Select pharmaceutical manufacturer...
              </option>
              {PHARMA_MANUFACTURERS.map((mfg) => (
                <option key={mfg} value={mfg}>
                  {mfg}
                </option>
              ))}
              <option value="__custom__">Other / Custom Manufacturer...</option>
            </select>
            {manufacturerChoice === '__custom__' && (
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={customManufacturer}
                onChange={(e) => setCustomManufacturer(e.target.value)}
                placeholder="Enter manufacturer name"
                className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Distributor / Supplier
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              placeholder="McKesson Pharmaceutical"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>
        </div>

        {/* Box & Banig Stock Calculator */}
        <div className="border-t border-slate-200 pt-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900">
              Box &amp; Banig Stock Calculator
            </span>
            <span className="text-xs font-mono text-emerald-700 font-medium tabular-nums">
              {boxes} box × {banigPerBox} banig/box × {pcsPerBanig} {unit || 'pcs'}/banig ={' '}
              {quantity} total {unit || 'pcs'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Boxes
              </label>
              <input
                type="number"
                min={0}
                max={10000}
                value={boxes}
                onChange={(e) => handleBoxesChange(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Banig / Box
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={banigPerBox}
                onChange={(e) => handleBanigChange(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Pcs / Banig
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={pcsPerBanig}
                onChange={(e) => handlePcsPerBanigChange(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Total Pcs (Live Stock)
              </label>
              <input
                type="number"
                min={0}
                max={1000000}
                required
                value={quantity}
                onChange={(e) => setQuantity(Math.max(0, Math.round(Number(e.target.value))))}
                className="w-full rounded-lg border border-emerald-300 bg-emerald-50/70 px-3 py-2 text-sm font-mono font-semibold text-emerald-700 tabular-nums focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-600 tabular-nums">
            Current batch equivalence:{' '}
            {calcMatchesTotal ? (
              <>
                <strong className="font-semibold text-slate-900">{boxes} box</strong> (
                {totalBanigCount} full banig · {quantity} {unit || 'pcs'} total)
              </>
            ) : (
              <>
                <strong className="font-semibold text-slate-900">
                  {quantity} {unit || 'pcs'} total
                </strong>{' '}
                (custom live count)
              </>
            )}
          </div>
        </div>

        {/* Peso Pricing, Threshold, Unit & Expiration */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Cost / {unitInfo.singular} (₱)
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500">
                ₱
              </span>
              <input
                type="number"
                min={0}
                max={100000}
                step="0.01"
                required
                value={unitCost}
                onChange={(e) => setUnitCost(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 pl-7 pr-2.5 py-2 text-sm font-mono tabular-nums focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Price / {unitInfo.singular} (₱)
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500">
                ₱
              </span>
              <input
                type="number"
                min={0}
                max={100000}
                step="0.01"
                required
                value={retailPrice}
                onChange={(e) => setRetailPrice(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 pl-7 pr-2.5 py-2 text-sm font-mono tabular-nums focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Min Stock
            </label>
            <input
              type="number"
              min={0}
              max={100000}
              required
              value={reorderThreshold}
              onChange={(e) => setReorderThreshold(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums focus:border-emerald-700 focus:outline-none"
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
              placeholder="pcs"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="col-span-2 sm:col-span-1">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Expiry Date
            </label>
            <input
              type="date"
              required
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-mono focus:border-emerald-700 focus:outline-none"
            />
          </div>
        </div>

        {(safePcsPerBanig > 1 || safePcsPerBox > 1) && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div>
              <span className="text-slate-500">Per {unitInfo.singular}:</span>{' '}
              <strong className="font-mono text-slate-900">
                {formatCurrency(retailPrice)}
              </strong>
              <span className="text-slate-400 font-mono ml-1">
                (C {formatCurrency(unitCost)})
              </span>
            </div>
            {safePcsPerBanig > 1 && (
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 whitespace-nowrap">
                  Banig ({safePcsPerBanig}s):
                </span>
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  step="0.01"
                  value={Number((retailPrice * safePcsPerBanig).toFixed(2))}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val >= 0) {
                      setRetailPrice(Number((val / safePcsPerBanig).toFixed(2)));
                    }
                  }}
                  aria-label={`Selling price per banig (${safePcsPerBanig} ${unitInfo.plural})`}
                  className="w-24 rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-mono font-semibold text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none"
                />
              </div>
            )}
            {safePcsPerBox > 1 && (
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 whitespace-nowrap">
                  Box ({safePcsPerBox}s):
                </span>
                <input
                  type="number"
                  min={0}
                  max={10000000}
                  step="0.01"
                  value={Number((retailPrice * safePcsPerBox).toFixed(2))}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val >= 0) {
                      setRetailPrice(Number((val / safePcsPerBox).toFixed(2)));
                    }
                  }}
                  aria-label={`Selling price per box (${safePcsPerBox} ${unitInfo.plural})`}
                  className="w-28 rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-mono font-semibold text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none"
                />
              </div>
            )}
          </div>
        )}

        <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="font-semibold text-slate-800">
              PH Memo SRP / {unitInfo.singular}: {formatCurrency(memoInfo.srp)}
            </span>
            <span className="text-slate-500 ml-2">({memoInfo.referenceLabel})</span>
            <span
              className={`ml-2 font-mono font-semibold ${
                srpComparison.status === 'over_cap'
                  ? 'text-red-700'
                  : srpComparison.status === 'above'
                    ? 'text-amber-700'
                    : srpComparison.status === 'below'
                      ? 'text-blue-700'
                      : 'text-emerald-700'
              }`}
            >
              · {srpComparison.status === 'match'
                ? 'Matches Memo SRP'
                : `${srpComparison.diff > 0 ? '+' : ''}${formatCurrency(
                    srpComparison.diff
                  )} (${srpComparison.shortLabel})`}
            </span>
          </div>
          {srpComparison.status !== 'match' && (
            <button
              type="button"
              onClick={() => setRetailPrice(memoInfo.srp)}
              className="px-2.5 py-1 text-[11px] font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md whitespace-nowrap"
            >
              Set to PH Memo SRP
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={coldChain}
              onChange={(e) => setColdChain(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
            />
            <span>Requires refrigerated cold-chain storage (2–8°C)</span>
          </label>
          <span className="text-xs font-mono text-emerald-700 tabular-nums">
            Profit margin: {marginPct}% ({formatCurrency(Math.max(0, retailPrice - unitCost))}/{unit || 'pc'})
          </span>
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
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
            className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
          >
            {busy ? 'Saving...' : initial ? 'Save Changes' : 'Add Medication Batch'}
          </button>
        </div>
      </form>

      <AiPhotoScannerModal
        isOpen={showAiScannerModal}
        onClose={() => setShowAiScannerModal(false)}
        onScanComplete={applyAiScannedData}
      />
    </ModalShell>
  );
}

export function QuickPriceModal({
  medication,
  onClose,
  onSubmit,
}: {
  medication: Medication;
  onClose: () => void;
  onSubmit: (params: {
    newPrice: number;
    reason: string;
    syncDrugReference: boolean;
  }) => Promise<void>;
}) {
  const currentRetail = Number(
    (medication.retailPrice ?? medication.unitCost * 1.5).toFixed(2)
  );
  const [newPrice, setNewPrice] = useState<number>(currentRetail);
  const [reason, setReason] = useState('');
  const [syncDrugReference, setSyncDrugReference] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const safeNewPrice = Number.isFinite(newPrice) ? Math.max(0, newPrice) : 0;
  const diff = Number((safeNewPrice - currentRetail).toFixed(2));
  const unitProfit = safeNewPrice - medication.unitCost;
  const marginPct = calculateMarginPct(medication.unitCost, safeNewPrice);
  const isLoss = safeNewPrice < medication.unitCost;

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!Number.isFinite(newPrice) || newPrice < 0 || newPrice > 100000) {
      setError('Enter a valid selling price between ₱0.00 and ₱100,000.00.');
      return;
    }
    setBusy(true);
    try {
      await onSubmit({
        newPrice: Number(newPrice.toFixed(2)),
        reason: reason.trim() || `Updated selling price for ${medication.name}`,
        syncDrugReference,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update selling price.');
      setBusy(false);
    }
  }

  return (
    <ModalShell
      title="Change Selling Price"
      subtitle={`${medication.name} (${medication.ndcCode} · ${medication.batchNumber})`}
      maxWidthClass="max-w-lg"
      onClose={onClose}
    >
      <form onSubmit={handleFormSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
          <div>
            <span className="text-slate-500 block">Unit Acquisition Cost</span>
            <span className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
              {formatCurrency(medication.unitCost)}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Current Selling Price</span>
            <span className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
              {formatCurrency(currentRetail)} ({calculateMarginPct(medication.unitCost, currentRetail)}%)
            </span>
          </div>
          <div className="col-span-2 pt-1 border-t border-slate-200 flex items-center justify-between">
            <span className="text-slate-500">Market Price Research</span>
            <a
              href={
                buildGooglePriceSearchUrl({
                  name: medication.name,
                  genericName: medication.genericName,
                  dosageForm: medication.dosageForm,
                }).url
              }
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 font-medium transition-colors"
            >
              <ExternalLink className="w-3 h-3 shrink-0" />
              <span>Search Google Price</span>
            </a>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-800 mb-1.5">
            New Selling Price (₱ per {medication.unit})
          </label>
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-mono text-slate-500">
              ₱
            </span>
            <input
              type="number"
              min={0}
              max={100000}
              step="0.01"
              required
              autoFocus
              value={newPrice}
              onChange={(e) => setNewPrice(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 pl-8 pr-3.5 py-2.5 text-base font-mono font-semibold text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 mt-2">
            <span className="text-[11px] text-slate-500 mr-1">Quick markup:</span>
            {[20, 30, 40, 50].map((markup) => (
              <button
                key={markup}
                type="button"
                onClick={() =>
                  setNewPrice(Number((medication.unitCost * (1 + markup / 100)).toFixed(2)))
                }
                className="px-2 py-1 text-[11px] font-mono text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded"
              >
                Cost +{markup}%
              </button>
            ))}
          </div>
        </div>

        <div
          className={`rounded-lg border px-3.5 py-2.5 flex items-center justify-between text-xs ${
            isLoss
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
          }`}
        >
          <div>
            <span className="font-medium block">
              {isLoss ? 'Warning: Selling below cost' : 'Projected Profit & Margin'}
            </span>
            <span className="text-[11px] opacity-80">
              {diff === 0
                ? 'Unchanged from current price'
                : `Price change: ${diff > 0 ? '+' : ''}${formatCurrency(diff)}`}
            </span>
          </div>
          <span className="font-mono font-bold text-sm tabular-nums">
            {unitProfit >= 0 ? '+' : ''}
            {formatCurrency(unitProfit)} ({marginPct}%)
          </span>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Reason / Price Note (Optional)
          </label>
          <input
            type="text"
            maxLength={160}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Supplier cost update, retail promo, or markup adjustment"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={syncDrugReference}
            onChange={(e) => setSyncDrugReference(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
          />
          <span>Also update Drug Reference auto-fill default selling price</span>
        </label>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200">
          <Link
            to="/pricing"
            onClick={onClose}
            className="text-xs font-medium text-emerald-700 hover:underline"
          >
            Open Bulk Price Manager →
          </Link>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg border border-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || diff === 0}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
            >
              {busy ? 'Updating...' : 'Save Selling Price'}
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}
