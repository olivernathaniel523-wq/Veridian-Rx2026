import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DrugImagePicker, DrugThumbnail } from '../components/DrugThumbnail';
import { MedicationFormModal } from '../components/InventoryModals';
import { AiPhotoScannerModal } from '../components/AiPhotoScannerModal';
import {
  scanProductImageWithAi,
  type ScannedProductResult,
} from '../lib/aiScannerService';
import { useAuth } from '../context/AuthContext';
import {
  useDrugReferences,
  type DrugReferenceInput,
} from '../context/DrugReferenceContext';
import { useInventory } from '../context/InventoryContext';
import { PHARMA_MANUFACTURERS, type DrugReferenceItem } from '../lib/drugReference';
import { compareOwnerVsMemoSrp, getPhMemoSrp } from '../lib/phMemoSrp';
import {
  createMedication,
  deleteMedication,
  getUnstockedReferences,
  stockCatalogFromReferences,
  type MedicationInput,
} from '../lib/pharmacyService';
import {
  calculateMarginPct,
  DOSAGE_FORMS,
  DRUG_CLASSIFICATIONS,
  formatCurrency,
  getProductUnitLabel,
  MEDICATION_CATEGORIES,
} from '../lib/validation';
import type {
  DosageForm,
  DrugClassification,
  MedicationCategory,
} from '../types/pharmacy';

type FilterTab = 'all' | 'custom' | 'vitamins' | 'no_photo' | 'otc' | 'rx';
const PAGE_SIZE = 50;

function ReferenceFormModal({
  initial,
  prefillScannedData,
  onClose,
  onSubmit,
}: {
  initial?: DrugReferenceItem | null;
  prefillScannedData?: ScannedProductResult | null;
  onClose: () => void;
  onSubmit: (data: DrugReferenceInput) => Promise<void>;
}) {
  const initialMfg = initial?.manufacturer ?? '';
  const mfgInList = initialMfg ? PHARMA_MANUFACTURERS.includes(initialMfg) : false;

  const [showAiModal, setShowAiModal] = useState(false);
  const [aiDirectScanning, setAiDirectScanning] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [brandName, setBrandName] = useState(initial?.brandName ?? '');
  const [genericName, setGenericName] = useState(initial?.genericName ?? '');
  const [strength, setStrength] = useState(initial?.strength ?? '500 mg');
  const [skuCode, setSkuCode] = useState(initial?.skuCode ?? '');
  const [category, setCategory] = useState<MedicationCategory>(
    initial?.category ?? 'Analgesics'
  );
  const [classification, setClassification] = useState<DrugClassification>(
    initial?.classification ?? 'Over-the-Counter (OTC)'
  );
  const [dosageForm, setDosageForm] = useState<DosageForm>(
    initial?.dosageForm ?? 'Tablet'
  );
  const [shelfLocation, setShelfLocation] = useState(
    initial?.shelfLocation ?? 'OTC A-01'
  );
  const [manufacturerChoice, setManufacturerChoice] = useState<string>(
    initialMfg ? (mfgInList ? initialMfg : '__custom__') : ''
  );
  const [customManufacturer, setCustomManufacturer] = useState(
    initialMfg && !mfgInList ? initialMfg : ''
  );
  const [boxes, setBoxes] = useState(initial?.boxes ?? 5);
  const [banigPerBox, setBanigPerBox] = useState(initial?.banigPerBox ?? 10);
  const [pcsPerBanig, setPcsPerBanig] = useState(initial?.pcsPerBanig ?? 10);
  const [unit, setUnit] = useState(initial?.unit ?? 'pcs');
  const [unitCost, setUnitCost] = useState(initial?.unitCost ?? 4.0);
  const [retailPrice, setRetailPrice] = useState(initial?.retailPrice ?? 7.5);
  const [reorderThreshold, setReorderThreshold] = useState(
    initial?.reorderThreshold ?? 50
  );
  const [coldChain, setColdChain] = useState(initial?.coldChain ?? false);
  const [isVitamin, setIsVitamin] = useState(initial?.isVitamin ?? false);
  const [tagsText, setTagsText] = useState(initial?.tags.join(', ') ?? '');
  const [imageUrl, setImageUrl] = useState(initial?.imageUrl ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resolvedManufacturer =
    manufacturerChoice === '__custom__'
      ? customManufacturer.trim()
      : manufacturerChoice.trim();

  const totalPreview =
    Math.max(0, boxes) * Math.max(1, banigPerBox) * Math.max(1, pcsPerBanig);
  const unitInfo = useMemo(
    () => getProductUnitLabel(dosageForm, unit),
    [dosageForm, unit]
  );
  const safePcsPerBanig = Math.max(1, pcsPerBanig);
  const safePcsPerBox = Math.max(1, banigPerBox) * safePcsPerBanig;
  const banigCost = Number((unitCost * safePcsPerBanig).toFixed(2));
  const banigRetail = Number((retailPrice * safePcsPerBanig).toFixed(2));
  const boxCost = Number((unitCost * safePcsPerBox).toFixed(2));
  const boxRetail = Number((retailPrice * safePcsPerBox).toFixed(2));
  const marginPct = calculateMarginPct(unitCost, retailPrice);

  const memoInfo = useMemo(
    () =>
      getPhMemoSrp({
        skuCode,
        genericName,
        category,
        classification,
        unitCost,
        retailPrice,
      }),
    [skuCode, genericName, category, classification, unitCost, retailPrice]
  );
  const srpComparison = useMemo(
    () => compareOwnerVsMemoSrp(retailPrice, memoInfo),
    [retailPrice, memoInfo]
  );

  function applyScannedData(scanned: ScannedProductResult) {
    setBrandName(scanned.brandName);
    setGenericName(scanned.genericName);
    setStrength(scanned.strength);
    setSkuCode(scanned.skuCode);
    setCategory(scanned.category);
    setClassification(scanned.classification);
    setDosageForm(scanned.dosageForm);
    setShelfLocation(scanned.shelfLocation);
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
    setUnit(scanned.unit);
    setUnitCost(scanned.unitCost);
    setRetailPrice(scanned.retailPrice);
    setReorderThreshold(scanned.reorderThreshold);
    setColdChain(scanned.coldChain);
    setIsVitamin(scanned.category === 'Vitamins & Supplements');
    if (scanned.imagePreviewUrl) {
      setImageUrl(scanned.imagePreviewUrl);
    }
    setAiFeedback(
      `AI scanned "${scanned.brandName}" (${scanned.genericName || 'Formula'} ${scanned.strength})! Details auto-filled.`
    );
    setError(null);
  }

  async function handleDirectFileScan(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAiDirectScanning(true);
    setError(null);
    try {
      const scanned = await scanProductImageWithAi(file);
      applyScannedData(scanned);
    } catch (err: any) {
      setError(err.message || 'Failed to scan product image with AI.');
    } finally {
      setAiDirectScanning(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }

  React.useEffect(() => {
    if (prefillScannedData) {
      applyScannedData(prefillScannedData);
    }
  }, [prefillScannedData]);

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!/^[a-zA-Z0-9-]+$/.test(skuCode.trim()) || skuCode.trim().length < 3) {
      setError('SKU Code must contain only letters, digits, and hyphens (min 3 chars).');
      return;
    }
    if (!resolvedManufacturer || resolvedManufacturer.length < 2) {
      setError('Please select or enter a drug manufacturer.');
      return;
    }

    setBusy(true);
    try {
      await onSubmit({
        brandName,
        genericName,
        strength,
        skuCode,
        category,
        classification,
        dosageForm,
        manufacturer: resolvedManufacturer,
        shelfLocation,
        boxes,
        banigPerBox,
        pcsPerBanig,
        unit,
        unitCost,
        retailPrice,
        reorderThreshold,
        coldChain,
        isVitamin,
        tagsText,
        imageUrl,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save drug reference.');
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {initial ? 'Edit Drug Reference & Photo' : 'Add Drug to Auto-Fill Reference'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Saved templates appear immediately inside Search Drug Reference to Auto-Fill.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowAiModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors shadow-xs"
              title="Scan drug box/bottle photo with Gemini AI"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              <span>AI Scan Pic</span>
            </button>
            <button
              type="submit"
              form="reference-form-element"
              disabled={busy}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60 shadow-xs transition-colors"
            >
              {busy ? 'Saving...' : initial ? 'Save Changes' : 'Save'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <form id="reference-form-element" onSubmit={handleFormSubmit} className="p-6 space-y-4">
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
                    Take a picture or upload any drug box, bottle, or packaging to auto-fill brand, generic, SRP price, and photo.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleDirectFileScan}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={aiDirectScanning}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg shadow-xs transition-colors disabled:opacity-60"
                  title="Choose image from photos or files"
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Upload Pic</span>
                </button>
                <button
                  type="button"
                  disabled={aiDirectScanning}
                  onClick={() => setShowAiModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg shadow-xs transition-colors disabled:opacity-60"
                  title="Open live camera scanner"
                >
                  <Camera className="w-3.5 h-3.5 text-emerald-200" />
                  <span>Take Photo</span>
                </button>
              </div>
            </div>

            {aiDirectScanning && (
              <div className="flex items-center gap-2.5 rounded-lg border border-emerald-300 bg-emerald-100/70 px-3.5 py-2.5 text-xs text-emerald-950 font-medium">
                <Loader2 className="w-4 h-4 text-emerald-700 animate-spin shrink-0" />
                <span>Analyzing product picture with Gemini 4 AI... Extracting details...</span>
              </div>
            )}

            {aiFeedback && !aiDirectScanning && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-100/80 px-3.5 py-2 text-xs text-emerald-950">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="font-medium truncate">{aiFeedback}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setAiFeedback(null)}
                  className="text-emerald-800 hover:text-emerald-950 text-[11px] font-semibold underline underline-offset-2 shrink-0 ml-2"
                >
                  Dismiss
                </button>
              </div>
            )}
          </div>

          <DrugImagePicker
            imageUrl={imageUrl}
            onChange={setImageUrl}
            label="Drug Product Image (Auto-updates across Inventory, POS Selling, QR & Receipts)"
          />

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
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="e.g. Dolfenal 500mg"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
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
                maxLength={120}
                value={genericName}
                onChange={(e) => setGenericName(e.target.value)}
                placeholder="e.g. Mefenamic Acid"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                SKU Code
              </label>
              <input
                type="text"
                required
                maxLength={32}
                value={skuCode}
                onChange={(e) => setSkuCode(e.target.value)}
                placeholder="RX-MEF-500"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Strength
              </label>
              <input
                type="text"
                maxLength={40}
                value={strength}
                onChange={(e) => setStrength(e.target.value)}
                placeholder="500 mg"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Default Shelf / Bin
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={shelfLocation}
                onChange={(e) => setShelfLocation(e.target.value)}
                placeholder="Bay A-03"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Therapeutic Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as MedicationCategory)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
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
                Classification
              </label>
              <select
                value={classification}
                onChange={(e) => setClassification(e.target.value as DrugClassification)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              >
                {DRUG_CLASSIFICATIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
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
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              >
                {DOSAGE_FORMS.map((form) => (
                  <option key={form} value={form}>
                    {form}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Drug Manufacturer
              </label>
              <select
                value={manufacturerChoice}
                onChange={(e) => setManufacturerChoice(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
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
                  className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Search Keywords / Symptoms (comma-separated)
              </label>
              <input
                type="text"
                maxLength={200}
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="pain, toothache, mefenamic, fever"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          {/* Packaging Defaults */}
          <div className="border-t border-slate-200 pt-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">
                Default Box &amp; Banig Packaging
              </span>
              <span className="text-xs font-mono text-emerald-700 font-medium tabular-nums">
                {boxes} box × {banigPerBox} banig × {pcsPerBanig} {unit || 'pcs'} = {totalPreview}{' '}
                {unit || 'pcs'}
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
                  onChange={(e) => setBoxes(Math.max(0, Math.round(Number(e.target.value))))}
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
                  onChange={(e) =>
                    setBanigPerBox(Math.max(1, Math.round(Number(e.target.value))))
                  }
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
                  onChange={(e) =>
                    setPcsPerBanig(Math.max(1, Math.round(Number(e.target.value))))
                  }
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
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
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
                Owner Price / {unitInfo.singular} (₱)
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
                Min Stock Alert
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
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">
                Price per {unitInfo.singular} &amp; Pack Breakdown
              </span>
              <span className="text-[11px] font-mono text-emerald-700 font-medium tabular-nums">
                Margin: {marginPct}% ({formatCurrency(Math.max(0, retailPrice - unitCost))}/
                {unitInfo.singular.toLowerCase()})
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                <p className="text-[11px] font-medium text-slate-500">
                  Per {unitInfo.singular} (1 {unit || 'pc'})
                </p>
                <p className="text-sm font-semibold font-mono text-slate-900 mt-0.5 tabular-nums">
                  {formatCurrency(retailPrice)}
                </p>
                <p className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                  Cost {formatCurrency(unitCost)}
                </p>
              </div>

              {safePcsPerBanig > 1 && (
                <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Per Banig ({safePcsPerBanig} {unitInfo.plural})
                  </label>
                  <div className="relative">
                    <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-mono text-slate-500">
                      ₱
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={1000000}
                      step="0.01"
                      value={banigRetail}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val) && val >= 0) {
                          setRetailPrice(Number((val / safePcsPerBanig).toFixed(2)));
                        }
                      }}
                      className="w-full rounded border border-slate-200 pl-5 pr-2 py-1 text-xs font-semibold font-mono text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                  <p className="text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
                    Banig Cost {formatCurrency(banigCost)}
                  </p>
                </div>
              )}

              {safePcsPerBox > 1 && (
                <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Per Box ({safePcsPerBox} {unitInfo.plural})
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="relative" title="Box Selling Price (auto-calculates unit price)">
                      <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-500">
                        ₱
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={10000000}
                        step="0.01"
                        value={boxRetail}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (Number.isFinite(val) && val >= 0) {
                            setRetailPrice(Number((val / safePcsPerBox).toFixed(2)));
                          }
                        }}
                        aria-label={`Selling price per box (${safePcsPerBox} ${unitInfo.plural})`}
                        className="w-full rounded border border-slate-200 pl-4 pr-1 py-1 text-xs font-semibold font-mono text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none"
                      />
                    </div>
                    <div className="relative" title="Box Wholesale Cost (auto-calculates unit cost)">
                      <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400">
                        C
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={10000000}
                        step="0.01"
                        value={boxCost}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (Number.isFinite(val) && val >= 0) {
                            setUnitCost(Number((val / safePcsPerBox).toFixed(2)));
                          }
                        }}
                        aria-label={`Cost per box (${safePcsPerBox} ${unitInfo.plural})`}
                        className="w-full rounded border border-slate-200 bg-slate-50 pl-4 pr-1 py-1 text-xs font-mono text-slate-700 tabular-nums focus:border-emerald-700 focus:outline-none"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
                    Retail / Cost per Box
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-600 font-mono tabular-nums">
              <span>
                Batch total ({totalPreview} {unitInfo.plural}): Cost{' '}
                {formatCurrency(totalPreview * unitCost)} · Retail{' '}
                {formatCurrency(totalPreview * retailPrice)}
              </span>
              <span>Edit Banig or Box price to auto-calc per {unitInfo.singular.toLowerCase()}</span>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span className="font-semibold text-slate-800">
                PH Memo SRP / {unitInfo.singular}: {formatCurrency(memoInfo.srp)}
              </span>
              <span className="text-slate-500 ml-2">
                ({memoInfo.referenceLabel})
              </span>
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
                Apply PH Memo SRP
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isVitamin}
                onChange={(e) => setIsVitamin(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              <span>Include in &quot;All Vitamins&quot; quick filter</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={coldChain}
                onChange={(e) => setColdChain(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              <span>Cold-chain storage (2–8°C)</span>
            </label>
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
              {busy
                ? 'Saving...'
                : initial
                  ? 'Save Changes'
                  : 'Save to Auto-Fill'}
            </button>
          </div>
        </form>

        <AiPhotoScannerModal
          isOpen={showAiModal}
          onClose={() => setShowAiModal(false)}
          onScanComplete={applyScannedData}
        />
      </div>
    </div>
  );
}

export function DrugReferencePage() {
  const { firebaseUser, isAdmin, effectiveRole } = useAuth();
  const {
    references,
    customReferences,
    loading,
    addReference,
    updateReference,
    removeReference,
  } = useDrugReferences();
  const { medications } = useInventory();

  const [queryText, setQueryText] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [showAddRefModal, setShowAddRefModal] = useState(false);
  const [scannedRefPrefill, setScannedRefPrefill] = useState<ScannedProductResult | null>(null);
  const [showAiScanner, setShowAiScanner] = useState(false);
  const [editRefTarget, setEditRefTarget] = useState<{
    item: DrugReferenceItem;
    overrideBuiltIn: boolean;
  } | null>(null);
  const [prefillBatchItem, setPrefillBatchItem] = useState<DrugReferenceItem | null>(
    null
  );
  const [stockingAll, setStockingAll] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);

  const adminAuthorized = isAdmin && effectiveRole === 'admin';

  const unstockedRefs = useMemo(
    () => getUnstockedReferences(medications, references),
    [medications, references]
  );

  function notify(msg: string) {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  }

  const vitaminCount = useMemo(
    () => references.filter((r) => r.isVitamin).length,
    [references]
  );

  const missingPhotoCount = useMemo(
    () => references.filter((r) => !r.imageUrl?.trim()).length,
    [references]
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [queryText, categoryFilter, filterTab]);

  const filteredReferences = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return references.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      if (filterTab === 'custom' && !item.isCustom) return false;
      if (filterTab === 'vitamins' && !item.isVitamin) return false;
      if (filterTab === 'no_photo' && item.imageUrl?.trim()) return false;
      if (filterTab === 'otc' && item.classification !== 'Over-the-Counter (OTC)') {
        return false;
      }
      if (filterTab === 'rx' && item.classification !== 'Branded (Rx)') {
        return false;
      }
      if (!q) return true;
      return (
        item.brandName.toLowerCase().includes(q) ||
        item.genericName.toLowerCase().includes(q) ||
        item.strength.toLowerCase().includes(q) ||
        item.skuCode.toLowerCase().includes(q) ||
        item.manufacturer.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [references, queryText, categoryFilter, filterTab]);

  const totalPages = Math.max(1, Math.ceil(filteredReferences.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedReferences = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredReferences.slice(start, start + PAGE_SIZE);
  }, [filteredReferences, safePage]);

  async function handleAddToInventory(data: MedicationInput) {
    if (!firebaseUser) return;
    await createMedication(data, firebaseUser.uid);
    notify(`Added ${data.name} (${data.quantity} ${data.unit}) to live inventory.`);
  }

  async function handleStockAllUnlisted() {
    if (!firebaseUser || unstockedRefs.length === 0) return;
    setStockingAll(true);
    try {
      const res = await stockCatalogFromReferences({
        existingMedications: medications,
        references,
        actorUid: firebaseUser.uid,
      });
      if (res.addedCount > 0) {
        notify(`Added ${res.addedCount} catalog items to live POS inventory.`);
      } else {
        notify('All catalog drugs are already stocked in live inventory.');
      }
    } finally {
      setStockingAll(false);
    }
  }

  if (!adminAuthorized) {
    return (
      <AppShell breadcrumb="Admin Panel / Drug Reference" hideAlertBanner>
        <div className="bg-white border border-slate-200 rounded-xl p-10 max-w-lg mx-auto text-center mt-8">
          <ShieldAlert className="w-8 h-8 text-red-700 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-slate-900 mb-2">
            Administrator access required
          </h2>
          <p className="text-sm text-slate-600 mb-6 leading-relaxed">
            Only Pharmacy Administrators can manage the Drug Reference auto-fill catalog.
          </p>
          <Link
            to="/"
            className="inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
          >
            Return to Workspace
          </Link>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      breadcrumb="Admin Panel / Drug Reference"
      primaryAction={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAiScanner(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-xs"
            title="Scan drug packaging photo with Gemini AI"
          >
            <Sparkles className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>AI Scan Pic</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setScannedRefPrefill(null);
              setShowAddRefModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add Drug Reference</span>
          </button>
        </div>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Drug Reference &amp; Auto-Fill Catalog
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Save reusable drug profiles with Peso pricing and Box/Banig packaging so you can auto-fill new inventory batches in one click.
          </p>
        </div>
        {unstockedRefs.length > 0 && (
          <button
            type="button"
            disabled={stockingAll}
            onClick={() => void handleStockAllUnlisted()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <PackagePlus className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              {stockingAll
                ? 'Stocking to POS...'
                : `Stock Unlisted (+${unstockedRefs.length})`}
            </span>
          </button>
        )}
      </div>

      {feedback && (
        <div className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Reference Drugs</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-2">
            {references.length}
          </p>
          <p className="text-xs text-slate-400 mt-1">Available in Auto-Fill search</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Custom Added Drugs</p>
          <p className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums mt-2">
            {customReferences.length}
          </p>
          <p className="text-xs text-slate-400 mt-1">Saved to pharmacy database</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Vitamins &amp; Supplements</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-2">
            {vitaminCount}
          </p>
          <p className="text-xs text-slate-400 mt-1">Tagged for All Vitamins filter</p>
        </div>
      </div>

      {/* Filter & Table Card */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Search product, generic, SKU, manufacturer, or tag..."
                className="w-full rounded-lg border border-slate-200 bg-white pl-10 pr-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by product category"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
            >
              <option value="All">All Categories ({references.length})</option>
              {MEDICATION_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg">
            {(
              [
                ['all', `All (${references.length})`],
                ['vitamins', `Vitamins & Supp (${vitaminCount})`],
                ['no_photo', `Needs Photo (${missingPhotoCount})`],
                ['custom', `Custom (${customReferences.length})`],
                ['otc', 'OTC'],
                ['rx', 'Branded (Rx)'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterTab(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filterTab === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Loading drug reference catalog...
          </div>
        ) : filteredReferences.length === 0 ? (
          <div className="p-12 text-center">
            <BookOpen className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-900">
              No drug reference entries matched your search
            </p>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Add a new drug reference to save its default packaging and Peso pricing for future auto-fill.
            </p>
            <button
              type="button"
              onClick={() => setShowAddRefModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Drug Reference</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Drug &amp; Strength</th>
                  <th className="py-3 px-4">Manufacturer / SKU / Shelf</th>
                  <th className="py-3 px-4">Default Box &amp; Banig</th>
                  <th className="py-3 px-4 text-right">PH Memo SRP vs Owner (₱)</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {paginatedReferences.map((item) => {
                  const totalUnits =
                    item.boxes * item.banigPerBox * item.pcsPerBanig;
                  const margin = calculateMarginPct(item.unitCost, item.retailPrice);
                  const memo = getPhMemoSrp(item);
                  const cmp = compareOwnerVsMemoSrp(item.retailPrice, memo);
                  const rowUnit = getProductUnitLabel(item.dosageForm, item.unit);
                  const perBoxUnits = Math.max(1, item.banigPerBox) * Math.max(1, item.pcsPerBanig);
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              setEditRefTarget({ item, overrideBuiltIn: !item.isCustom })
                            }
                            className="shrink-0 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/40"
                            title="Edit drug & add photo"
                            aria-label={`Edit photo for ${item.brandName}`}
                          >
                            <DrugThumbnail imageUrl={item.imageUrl} alt={item.brandName} size="md" />
                          </button>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-slate-900">
                                {item.brandName}
                              </span>
                              {item.isCustom && (
                                <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                                  Custom
                                </span>
                              )}
                              {item.isVitamin && (
                                <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                                  Vitamin
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {item.genericName} · {item.strength} · {item.dosageForm}
                            </p>
                            <p className="text-xs font-medium text-emerald-700 mt-0.5">
                              {item.classification} · {item.category}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <p className="text-xs font-medium text-slate-800">
                          {item.manufacturer}
                        </p>
                        <p className="text-xs font-mono text-slate-500 mt-0.5">
                          {item.skuCode} · {item.shelfLocation}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 font-mono text-xs text-slate-700 tabular-nums">
                        <p className="font-semibold text-slate-900">
                          {totalUnits} {item.unit}
                        </p>
                        <p className="text-slate-500 mt-0.5">
                          {item.boxes} box × {item.banigPerBox} banig × {item.pcsPerBanig}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        <p className="text-xs font-semibold text-slate-900">
                          {formatCurrency(item.retailPrice)} / {rowUnit.singular.toLowerCase()}{' '}
                          <span className="font-normal text-slate-400">
                            (Cost {formatCurrency(item.unitCost)})
                          </span>
                        </p>
                        {(item.pcsPerBanig > 1 || perBoxUnits > 1) && (
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            {item.pcsPerBanig > 1 &&
                              `Banig (${item.pcsPerBanig}s): ${formatCurrency(
                                item.retailPrice * item.pcsPerBanig
                              )}`}
                            {item.pcsPerBanig > 1 && perBoxUnits > 1 ? ' · ' : ''}
                            {perBoxUnits > 1 &&
                              `Box (${perBoxUnits}s): ${formatCurrency(
                                item.retailPrice * perBoxUnits
                              )}`}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          Memo SRP {formatCurrency(memo.srp)}{' '}
                          <span className="font-sans text-slate-400">
                            ({memo.referenceLabel})
                          </span>
                        </p>
                        <p
                          className={`text-[11px] font-sans font-medium mt-0.5 ${
                            cmp.status === 'over_cap'
                              ? 'text-red-700'
                              : cmp.status === 'above'
                                ? 'text-amber-700'
                                : cmp.status === 'below'
                                  ? 'text-blue-700'
                                  : 'text-emerald-700'
                          }`}
                        >
                          {cmp.status === 'match'
                            ? `Matches Memo · ${margin}% margin`
                            : `${cmp.diff > 0 ? '+' : ''}${formatCurrency(cmp.diff)} (${
                                cmp.shortLabel
                              }) · ${margin}% margin`}
                        </p>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {(() => {
                            const stockedMed = medications.find(
                              (m) =>
                                m.ndcCode.trim().toLowerCase() === item.skuCode.trim().toLowerCase() ||
                                m.name.trim().toLowerCase() === item.brandName.trim().toLowerCase()
                            );
                            return stockedMed ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void deleteMedication(stockedMed.id).then(() =>
                                    notify(`Removed "${item.brandName}" from Seller POS (Turned off).`)
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-red-50 hover:text-red-700 hover:border-red-200 border border-emerald-200 rounded-md whitespace-nowrap transition-colors group"
                                title="Click to remove from Seller POS (Turn Off)"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 group-hover:hidden" />
                                <span className="group-hover:hidden">Stocked in POS</span>
                                <span className="hidden group-hover:inline">Remove from POS</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setPrefillBatchItem(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md whitespace-nowrap"
                                title="Input to put on Seller Part / Inventory"
                              >
                                <Plus className="w-3.5 h-3.5 shrink-0" />
                                <span>Input to Put</span>
                              </button>
                            );
                          })()}

                          <button
                            type="button"
                            onClick={() =>
                              setEditRefTarget({ item, overrideBuiltIn: !item.isCustom })
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap border ${
                              item.imageUrl?.trim()
                                ? 'text-slate-700 bg-white hover:bg-slate-100 border-slate-200'
                                : 'text-amber-800 bg-amber-50 hover:bg-amber-100 border-amber-200'
                            }`}
                            title="Edit drug details & add 800px photo manually"
                            aria-label={`Edit ${item.brandName}`}
                          >
                            <Pencil className="w-3.5 h-3.5 shrink-0" />
                            <span>{item.imageUrl?.trim() ? 'Edit / Pic' : 'Add Pic'}</span>
                          </button>

                          {item.isCustom && (
                            <button
                              type="button"
                              onClick={() =>
                                void removeReference(item.id).then(() =>
                                  notify(`Removed custom entry for "${item.brandName}".`)
                                )
                              }
                              className="p-1.5 text-slate-400 hover:text-red-700 rounded-md"
                              title="Delete custom entry / revert template"
                              aria-label={`Delete ${item.brandName}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {filteredReferences.length > PAGE_SIZE && (
              <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                <span className="font-mono tabular-nums">
                  Showing {(safePage - 1) * PAGE_SIZE + 1}–
                  {Math.min(safePage * PAGE_SIZE, filteredReferences.length)} of{' '}
                  {filteredReferences.length} items
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-medium disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>
                  <span className="px-2.5 font-mono tabular-nums text-slate-800 font-medium">
                    Page {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-medium disabled:opacity-40"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {showAddRefModal && (
        <ReferenceFormModal
          prefillScannedData={scannedRefPrefill}
          onClose={() => {
            setShowAddRefModal(false);
            setScannedRefPrefill(null);
          }}
          onSubmit={async (data) => {
            await addReference(data);
            notify(`Saved "${data.brandName}" to the Auto-Fill Drug Reference catalog.`);
          }}
        />
      )}

      {showAiScanner && (
        <AiPhotoScannerModal
          isOpen={showAiScanner}
          onClose={() => setShowAiScanner(false)}
          onScanComplete={(res) => {
            setScannedRefPrefill(res);
            setShowAddRefModal(true);
            notify(`AI scanned "${res.brandName}"! Auto-filling reference.`);
          }}
        />
      )}

      {editRefTarget && (
        <ReferenceFormModal
          initial={editRefTarget.item}
          onClose={() => setEditRefTarget(null)}
          onSubmit={async (data) => {
            if (editRefTarget.overrideBuiltIn) {
              await addReference(data, editRefTarget.item.id);
              notify(`Saved updates & photo for "${data.brandName}".`);
            } else {
              await updateReference(editRefTarget.item.id, data);
              notify(`Updated "${data.brandName}" reference & photo.`);
            }
          }}
        />
      )}

      {prefillBatchItem && (
        <MedicationFormModal
          prefillReference={prefillBatchItem}
          onClose={() => setPrefillBatchItem(null)}
          onSubmit={handleAddToInventory}
        />
      )}
    </AppShell>
  );
}
