import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  ExternalLink,
  PackagePlus,
  Pencil,
  Plus,
  QrCode,
  Search,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DrugThumbnail } from '../components/DrugThumbnail';
import {
  MedicationFormModal,
  QuickPriceModal,
  StockAdjustModal,
} from '../components/InventoryModals';
import { AiPhotoScannerModal } from '../components/AiPhotoScannerModal';
import type { ScannedProductResult } from '../lib/aiScannerService';
import {
  MedicineQrModal,
  MedicineQrScannerModal,
} from '../components/MedicineQrModal';
import { useAuth } from '../context/AuthContext';
import { useDrugReferences } from '../context/DrugReferenceContext';
import { useInventory } from '../context/InventoryContext';
import {
  createMedication,
  deleteMedication,
  getUnstockedReferences,
  recordStockMovement,
  seedSampleFormulary,
  stockCatalogFromReferences,
  updateMedication,
  updateRetailPrices,
} from '../lib/pharmacyService';
import {
  buildGooglePriceSearchUrl,
  calculateMarginPct,
  DRUG_CLASSIFICATIONS,
  formatCurrency,
  getDaysUntilExpiry,
  getStockStatus,
  isExpired,
  isExpiringSoon,
  isExpiringWithinYear,
  MEDICATION_CATEGORIES,
} from '../lib/validation';
import type { Medication } from '../types/pharmacy';

type ViewMode = 'batches' | 'manufacturer';
type StatusFilter = 'all' | 'expired' | 'exp30' | 'exp12m' | 'low' | 'healthy';

export function InventoryPage() {
  const { firebaseUser } = useAuth();
  const { medications, loading, expiredMeds, expiring30Meds, lowStockMeds } =
    useInventory();
  const { references } = useDrugReferences();

  const [viewMode, setViewMode] = useState<ViewMode>('batches');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [classificationFilter, setClassificationFilter] = useState('All');
  const [manufacturerFilter, setManufacturerFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [adjustTarget, setAdjustTarget] = useState<Medication | null>(null);
  const [editTarget, setEditTarget] = useState<Medication | null>(null);
  const [priceTarget, setPriceTarget] = useState<Medication | null>(null);
  const [qrTarget, setQrTarget] = useState<Medication | null>(null);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [scannedBatchPrefill, setScannedBatchPrefill] = useState<ScannedProductResult | null>(null);
  const [showAiPhotoScanner, setShowAiPhotoScanner] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [stockingCatalog, setStockingCatalog] = useState(false);
  const [busyQuickId, setBusyQuickId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const uid = firebaseUser?.uid;

  const unstockedRefs = useMemo(
    () => getUnstockedReferences(medications, references),
    [medications, references]
  );

  const manufacturers = useMemo(() => {
    const set = new Set<string>();
    for (const m of medications) {
      set.add(m.manufacturer || m.supplierName);
    }
    return Array.from(set).sort();
  }, [medications]);

  const metrics = useMemo(() => {
    let totalUnits = 0;
    let totalCostValue = 0;
    for (const m of medications) {
      totalUnits += m.quantity;
      totalCostValue += m.quantity * m.unitCost;
    }
    return {
      skus: medications.length,
      totalUnits,
      totalCostValue,
      expiryAlertsCount: expiredMeds.length + expiring30Meds.length,
      expiredCount: expiredMeds.length,
      expiring30Count: expiring30Meds.length,
      lowOrOutCount: lowStockMeds.length,
    };
  }, [medications, expiredMeds, expiring30Meds, lowStockMeds]);

  const filteredMedications = useMemo(() => {
    const q = search.trim().toLowerCase();
    return medications.filter((m) => {
      const mfg = m.manufacturer || m.supplierName;
      const cls = m.classification || 'Branded (Rx)';
      if (categoryFilter !== 'All' && m.category !== categoryFilter) return false;
      if (classificationFilter !== 'All' && cls !== classificationFilter) return false;
      if (manufacturerFilter !== 'All' && mfg !== manufacturerFilter) return false;

      if (statusFilter === 'expired' && !isExpired(m.expiryDate)) return false;
      if (
        statusFilter === 'exp30' &&
        (isExpired(m.expiryDate) || !isExpiringSoon(m.expiryDate, 30))
      ) {
        return false;
      }
      if (
        statusFilter === 'exp12m' &&
        (isExpired(m.expiryDate) || !isExpiringWithinYear(m.expiryDate))
      ) {
        return false;
      }
      if (statusFilter === 'low' && m.quantity > m.reorderThreshold) return false;
      if (
        statusFilter === 'healthy' &&
        (m.quantity <= m.reorderThreshold ||
          isExpired(m.expiryDate) ||
          isExpiringSoon(m.expiryDate, 30))
      ) {
        return false;
      }

      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.genericName.toLowerCase().includes(q) ||
        m.ndcCode.toLowerCase().includes(q) ||
        m.batchNumber.toLowerCase().includes(q) ||
        cls.toLowerCase().includes(q) ||
        mfg.toLowerCase().includes(q)
      );
    });
  }, [
    medications,
    search,
    categoryFilter,
    classificationFilter,
    manufacturerFilter,
    statusFilter,
  ]);

  const groupedByManufacturer = useMemo(() => {
    const map = new Map<string, Medication[]>();
    for (const m of filteredMedications) {
      const key = m.manufacturer || m.supplierName;
      const list = map.get(key) ?? [];
      list.push(m);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filteredMedications]);

  function notify(msg: string) {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  }

  async function handleQuickRestock(med: Medication) {
    if (!uid) return;
    setBusyQuickId(med.id);
    try {
      await recordStockMovement({
        medication: med,
        type: 'restock',
        quantityChange: 25,
        referenceNote: 'Quick Shelf Restock (+25)',
        actorUid: uid,
        actorName: firebaseUser?.displayName || 'Administrator',
        actorRole: 'admin',
      });
      notify(`Added +25 ${med.unit} to ${med.name}.`);
    } finally {
      setBusyQuickId(null);
    }
  }

  async function handleSeedSample() {
    if (!uid) return;
    setSeeding(true);
    try {
      await seedSampleFormulary(uid);
      notify('Sample formulary batches and suppliers loaded.');
    } finally {
      setSeeding(false);
    }
  }

  async function handleStockFullCatalog() {
    if (!uid || unstockedRefs.length === 0) return;
    setStockingCatalog(true);
    try {
      const res = await stockCatalogFromReferences({
        existingMedications: medications,
        references,
        actorUid: uid,
      });
      if (res.addedCount > 0) {
        notify(`Added ${res.addedCount} pharmacy items ready to sell in POS.`);
      } else {
        notify('All catalog items are already stocked in inventory.');
      }
    } finally {
      setStockingCatalog(false);
    }
  }

  function renderMedicationRow(med: Medication) {
    const status = getStockStatus(med.quantity, med.reorderThreshold);
    const daysLeft = getDaysUntilExpiry(med.expiryDate);
    const retail = med.retailPrice ?? Number((med.unitCost * 1.5).toFixed(2));
    const margin = calculateMarginPct(med.unitCost, retail);
    const cls = med.classification || 'Branded (Rx)';
    const mfg = med.manufacturer || med.supplierName;

    return (
      <tr key={med.id} className="hover:bg-slate-50/80 transition-colors">
        <td className="py-3.5 px-4">
          <div className="flex items-start gap-3">
            <DrugThumbnail imageUrl={med.imageUrl} alt={med.name} size="md" />
            <div className="min-w-0">
              <div className="font-semibold text-slate-900">{med.name}</div>
              <div className="text-xs text-slate-500 mt-0.5">
                {med.genericName} · {med.dosageForm} · {med.category}
              </div>
              <div
                className={`text-xs font-medium mt-0.5 ${
                  cls.includes('Rx') ? 'text-emerald-700' : 'text-teal-700'
                }`}
              >
                {cls}
              </div>
            </div>
          </div>
        </td>
        <td className="py-3.5 px-4">
          <div className="text-sm font-medium text-slate-900">{mfg}</div>
          <div className="font-mono text-xs text-slate-500 mt-0.5">
            {med.ndcCode} · {med.batchNumber}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">{med.storageLocation}</div>
        </td>
        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
          <div
            className={`text-sm font-semibold ${
              status.tone === 'critical'
                ? 'text-red-700'
                : status.tone === 'warning'
                  ? 'text-amber-600'
                  : 'text-slate-900'
            }`}
          >
            {med.quantity} / {med.reorderThreshold} {med.unit}
          </div>
          <div
            className={`text-xs font-sans mt-0.5 ${
              status.tone === 'critical'
                ? 'text-red-700'
                : status.tone === 'warning'
                  ? 'text-amber-600'
                  : 'text-slate-500'
            }`}
          >
            {status.label}
          </div>
        </td>
        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
          <div className="text-sm font-medium text-slate-900 inline-flex items-center justify-end gap-1.5">
            <span>{formatCurrency(med.unitCost)} /</span>
            <button
              type="button"
              onClick={() => setPriceTarget(med)}
              className="text-emerald-700 hover:text-emerald-900 underline decoration-dotted underline-offset-4 font-semibold"
              title="Change selling price"
            >
              {formatCurrency(retail)}
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 mt-0.5">
            <span className="text-xs font-sans font-medium text-emerald-700">
              {margin}% margin
            </span>
            <a
              href={
                buildGooglePriceSearchUrl({
                  name: med.name,
                  genericName: med.genericName,
                  dosageForm: med.dosageForm,
                }).url
              }
              target="_blank"
              rel="noopener noreferrer"
              title={`Search Google price for: ${med.name}`}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-sans font-medium text-blue-700 transition-colors"
            >
              <ExternalLink className="w-3 h-3 shrink-0" />
              <span>Google Price</span>
            </a>
          </div>
        </td>
        <td className="py-3.5 px-4 font-mono text-xs tabular-nums">
          <div className="text-slate-900 font-medium">{med.expiryDate}</div>
          <div
            className={`font-sans mt-0.5 font-medium ${
              daysLeft < 0
                ? 'text-red-700'
                : daysLeft <= 30
                  ? 'text-red-600'
                  : 'text-emerald-700'
            }`}
          >
            {daysLeft < 0
              ? `Expired ${Math.abs(daysLeft)}d ago`
              : daysLeft <= 30
                ? `Expires in ${daysLeft}d`
                : `${daysLeft}d remaining`}
          </div>
        </td>
        <td className="py-3.5 px-4 text-right">
          <div className="inline-flex items-center justify-end gap-1.5">
            <button
              type="button"
              disabled={busyQuickId === med.id}
              onClick={() => void handleQuickRestock(med)}
              className="px-2.5 py-1 text-xs font-mono font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md whitespace-nowrap disabled:opacity-50"
              title="Quick restock +25"
            >
              + 25
            </button>
            <button
              type="button"
              onClick={() => setAdjustTarget(med)}
              className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
              title="Custom restock or write-off"
            >
              Adjust
            </button>
            <button
              type="button"
              onClick={() => setQrTarget(med)}
              aria-label={`QR Code for ${med.name}`}
              title="View & Download Medicine QR Label"
              className="p-1.5 text-emerald-700 hover:text-emerald-900 rounded-md hover:bg-emerald-50"
            >
              <QrCode className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPriceTarget(med)}
              aria-label={`Change selling price for ${med.name}`}
              title="Change Selling Price"
              className="p-1.5 text-emerald-700 hover:text-emerald-900 rounded-md hover:bg-emerald-50"
            >
              <Tag className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setEditTarget(med)}
              aria-label={`Edit ${med.name}`}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                void deleteMedication(med.id).then(() =>
                  notify(`Removed ${med.name} from inventory.`)
                );
              }}
              aria-label={`Delete ${med.name}`}
              className="p-1.5 text-slate-400 hover:text-red-700 rounded-md hover:bg-red-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </td>
      </tr>
    );
  }

  return (
    <AppShell
      breadcrumb="Admin Panel / Inventory & Batches"
      primaryAction={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAiPhotoScanner(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-xs"
            title="Scan product packaging picture with Gemini AI"
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
            <span>AI Scan Pic</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setScannedBatchPrefill(null);
              setShowAddModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>Add Product</span>
          </button>
        </div>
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

      {/* Page Heading Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Inventory & Batch Expiration Control
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Add products, monitor live stock deductions from Seller POS, and manage expiring batches.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {unstockedRefs.length > 0 && (
            <button
              type="button"
              disabled={stockingCatalog}
              onClick={() => void handleStockFullCatalog()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <PackagePlus className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                {stockingCatalog
                  ? 'Stocking Catalog...'
                  : `Stock Catalog (+${unstockedRefs.length} Items)`}
              </span>
            </button>
          )}
          <Link
            to="/pricing"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Tag className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>Manage Retail Prices</span>
          </Link>
          <button
            type="button"
            onClick={() => setShowQrScanner(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <QrCode className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>Scan Medicine QR</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add Medicine</span>
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">Catalog SKUs</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {metrics.skus}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {metrics.totalUnits.toLocaleString()} total units on shelf
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">Inventory Cost Value</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrency(metrics.totalCostValue)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Live stock valuation at cost
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">Expiry Alerts (≤30d)</p>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums ${
              metrics.expiryAlertsCount > 0 ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            {metrics.expiryAlertsCount}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {metrics.expiredCount} expired · {metrics.expiring30Count} expiring soon
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-1.5">Low / Out of Stock</p>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums ${
              metrics.lowOrOutCount > 0 ? 'text-amber-600' : 'text-slate-900'
            }`}
          >
            {metrics.lowOrOutCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Batches at or below min threshold
          </p>
        </div>
      </section>

      {/* Filter & Inventory Grid */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[260px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search medicine, generic, SKU, batch, classification..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setViewMode('batches')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'batches'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Batches
              </button>
              <button
                type="button"
                onClick={() => setViewMode('manufacturer')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'manufacturer'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>By Manufacturer ({manufacturers.length})</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
              >
                <option value="All">All Categories</option>
                {MEDICATION_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <select
                value={classificationFilter}
                onChange={(e) => setClassificationFilter(e.target.value)}
                aria-label="Filter by product classification"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
              >
                <option value="All">All Product Classifications</option>
                {DRUG_CLASSIFICATIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={manufacturerFilter}
                onChange={(e) => setManufacturerFilter(e.target.value)}
                aria-label="Filter by drug manufacturer"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
              >
                <option value="All">All Drug Manufacturers ({manufacturers.length})</option>
                {manufacturers.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'expired', label: 'Expired' },
                  { id: 'exp30', label: 'Expiring ≤30d' },
                  { id: 'exp12m', label: 'Expiring ≤12M' },
                  { id: 'low', label: 'Low Stock' },
                  { id: 'healthy', label: 'Healthy' },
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
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-14 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filteredMedications.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-base font-medium text-slate-900 mb-1">
              {medications.length === 0
                ? 'No medicines in the formulary yet'
                : 'No batches match the active filters'}
            </p>
            <p className="text-sm text-slate-500 max-w-md mx-auto mb-6">
              {medications.length === 0
                ? 'Add your first medicine batch manually or load the sample formulary to inspect expiration & margin tracking.'
                : 'Adjust your search query, classification, or expiration filter tabs.'}
            </p>
            {medications.length === 0 && (
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={stockingCatalog || unstockedRefs.length === 0}
                  onClick={() => void handleStockFullCatalog()}
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
                >
                  {stockingCatalog
                    ? 'Stocking Catalog...'
                    : `Stock Full Catalog (${unstockedRefs.length} Items)`}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddModal(true)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  Add First Medicine
                </button>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => void handleSeedSample()}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60"
                >
                  {seeding ? 'Loading sample...' : 'Load Sample Formulary'}
                </button>
              </div>
            )}
          </div>
        ) : viewMode === 'batches' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Medication & Classification</th>
                  <th className="py-3 px-4">Manufacturer / Batch / Shelf</th>
                  <th className="py-3 px-4 text-right">Stock / Min</th>
                  <th className="py-3 px-4 text-right">Cost / Retail</th>
                  <th className="py-3 px-4">Expiration</th>
                  <th className="py-3 px-4 text-right">Admin Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredMedications.map((med) => renderMedicationRow(med))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {groupedByManufacturer.map(([mfgName, items]) => {
              const groupUnits = items.reduce((acc, m) => acc + m.quantity, 0);
              return (
                <div key={mfgName}>
                  <div className="bg-slate-50 px-4 py-2.5 flex items-center justify-between border-b border-slate-200">
                    <span className="text-xs font-semibold text-slate-800">
                      {mfgName}
                    </span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {items.length} batch(es) · {groupUnits} units
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <tbody className="divide-y divide-slate-200 text-sm">
                        {items.map((med) => renderMedicationRow(med))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {adjustTarget && uid && (
        <StockAdjustModal
          medication={adjustTarget}
          onClose={() => setAdjustTarget(null)}
          onSubmit={async (type, qty, note) => {
            await recordStockMovement({
              medication: adjustTarget,
              type,
              quantityChange: qty,
              referenceNote: note,
              actorUid: uid,
              actorName: firebaseUser?.displayName || 'Administrator',
              actorRole: 'admin',
            });
            notify(`Updated stock for ${adjustTarget.name}.`);
          }}
        />
      )}

      {(showAddModal || editTarget) && uid && (
        <MedicationFormModal
          initial={editTarget}
          prefillScannedData={scannedBatchPrefill}
          onClose={() => {
            setShowAddModal(false);
            setEditTarget(null);
            setScannedBatchPrefill(null);
          }}
          onSubmit={async (data) => {
            if (editTarget) {
              await updateMedication(editTarget.id, data, uid);
              notify(`Updated ${data.name}.`);
            } else {
              await createMedication(data, uid);
              notify(`Added ${data.name} to inventory.`);
            }
          }}
        />
      )}

      {showAiPhotoScanner && (
        <AiPhotoScannerModal
          isOpen={showAiPhotoScanner}
          onClose={() => setShowAiPhotoScanner(false)}
          onScanComplete={(result) => {
            setScannedBatchPrefill(result);
            setShowAddModal(true);
            notify(`AI scanned "${result.brandName}"! Batch form pre-filled.`);
          }}
        />
      )}

      {priceTarget && uid && (
        <QuickPriceModal
          medication={priceTarget}
          onClose={() => setPriceTarget(null)}
          onSubmit={async ({ newPrice, reason, syncDrugReference }) => {
            const res = await updateRetailPrices({
              updates: [{ medication: priceTarget, newPrice }],
              reason,
              syncDrugReference,
              references,
              actorUid: uid,
              actorName: firebaseUser?.displayName || 'Administrator',
            });
            notify(
              `Updated selling price for ${priceTarget.name} to ${formatCurrency(newPrice)}${
                res.syncedRefCount > 0 ? ' and synced Drug Reference.' : '.'
              }`
            );
          }}
        />
      )}

      {qrTarget && (
        <MedicineQrModal
          medication={qrTarget}
          onClose={() => setQrTarget(null)}
        />
      )}

      {showQrScanner && (
        <MedicineQrScannerModal
          medications={medications}
          title="Scan Medicine Batch QR"
          subtitle="Scan a medicine QR code via camera or scanner to adjust stock or inspect its batch."
          actionLabel="Adjust Stock"
          onSelectMedication={(med) => {
            setSearch(med.batchNumber);
            setAdjustTarget(med);
            notify(`Matched ${med.name} (${med.batchNumber}) via Medicine QR.`);
          }}
          onClose={() => setShowQrScanner(false)}
        />
      )}
    </AppShell>
  );
}
