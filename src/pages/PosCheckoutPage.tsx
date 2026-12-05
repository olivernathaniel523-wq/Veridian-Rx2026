import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  Award,
  Calculator,
  CheckCircle2,
  FileCheck2,
  LayoutGrid,
  List,
  Maximize2,
  Minimize2,
  Minus,
  PackagePlus,
  Plus,
  QrCode,
  Receipt,
  Search,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DigitalReceiptModal } from '../components/DigitalReceiptModal';
import { DrugThumbnail } from '../components/DrugThumbnail';
import { RestockRequestModal } from '../components/InventoryModals';
import { DigitalLoyaltyCardModal } from '../components/LoyaltyCardVisual';
import { LoyaltyRegistrationModal } from '../components/LoyaltyRegistrationModal';
import {
  MedicineQrModal,
  MedicineQrScannerModal,
} from '../components/MedicineQrModal';
import { PrescriptionFormModal } from '../components/PrescriptionModals';
import { QrScannerModal } from '../components/QrScannerModal';
import { useAuth } from '../context/AuthContext';
import { useDrugReferences } from '../context/DrugReferenceContext';
import { useInventory } from '../context/InventoryContext';
import { db } from '../lib/firebase';
import {
  completePosCheckout,
  createLoyaltyCard,
  createPrescription,
  createRestockRequest,
  getUnstockedReferences,
  stockCatalogFromReferences,
  type PosCheckoutResult,
} from '../lib/pharmacyService';
import {
  calculateLoyaltyPoints,
  DRUG_CLASSIFICATIONS,
  formatCurrency,
  formatPoints,
  getDaysUntilExpiry,
  getProductUnitLabel,
  isExpired,
  MEDICATION_CATEGORIES,
  PAYMENT_METHODS,
} from '../lib/validation';
import type {
  LoyaltyCard,
  Medication,
  PaymentMethod,
  PrescriptionRecord,
} from '../types/pharmacy';

interface CartLine {
  medication: Medication;
  qty: number;
}

export function PosCheckoutPage() {
  const { authReady, firebaseUser, profile, effectiveRole, isAdmin } = useAuth();
  const { medications, loading } = useInventory();
  const { references } = useDrugReferences();
  const navigate = useNavigate();
  const location = useLocation();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [clsFilter, setClsFilter] = useState('All');
  const [catalogLayout, setCatalogLayout] = useState<'list' | 'grid'>(() => {
    try {
      return localStorage.getItem('vrx_pos_catalog_layout') === 'grid' ? 'grid' : 'list';
    } catch {
      return 'list';
    }
  });
  const [wideCatalog, setWideCatalog] = useState(false);
  const [basketOpen, setBasketOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('vrx_pos_basket_open') !== 'false';
    } catch {
      return true;
    }
  });
  const [cart, setCart] = useState<Record<string, CartLine>>({});

  function toggleBasketOpen() {
    setBasketOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('vrx_pos_basket_open', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }
  const [customerRef, setCustomerRef] = useState('Walk-in Customer');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [mySalesCount, setMySalesCount] = useState(0);
  const [loyaltyCards, setLoyaltyCards] = useState<LoyaltyCard[]>([]);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [calcAmountInput, setCalcAmountInput] = useState('');
  const [redeemPointsInput, setRedeemPointsInput] = useState(0);

  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [selectedRxId, setSelectedRxId] = useState<string | null>(null);
  const [rxSearch, setRxSearch] = useState('');
  const [showRxModal, setShowRxModal] = useState(false);

  const [showScannerModal, setShowScannerModal] = useState(false);
  const [showMedQrScanner, setShowMedQrScanner] = useState(false);
  const [qrTargetMed, setQrTargetMed] = useState<Medication | null>(null);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [previewNewCard, setPreviewNewCard] = useState<LoyaltyCard | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [stockingCatalog, setStockingCatalog] = useState(false);
  const [stockFeedback, setStockFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastCheckout, setLastCheckout] = useState<PosCheckoutResult | null>(null);
  const [viewReceiptModal, setViewReceiptModal] = useState<PosCheckoutResult | null>(null);
  const [restockTarget, setRestockTarget] = useState<Medication | null>(null);

  const uid = firebaseUser?.uid;
  const adminMode = isAdmin && effectiveRole === 'admin';
  const actorName =
    profile?.displayName || firebaseUser?.displayName || firebaseUser?.email || 'Pharmacy Staff';

  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(
      collection(db, 'sales'),
      where('sellerUid', '==', uid),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => setMySalesCount(snap.size),
      () => setMySalesCount(0)
    );
    return unsub;
  }, [authReady, uid]);

  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(
      collection(db, 'loyaltyCards'),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    const unsub = onSnapshot(
      q,
      (snap) => setLoyaltyCards(snap.docs.map((d) => d.data() as LoyaltyCard)),
      () => setLoyaltyCards([])
    );
    return unsub;
  }, [authReady, uid]);

  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(
      collection(db, 'prescriptions'),
      orderBy('createdAt', 'desc'),
      limit(150)
    );
    const unsub = onSnapshot(
      q,
      (snap) => setPrescriptions(snap.docs.map((d) => d.data() as PrescriptionRecord)),
      () => setPrescriptions([])
    );
    return unsub;
  }, [authReady, uid]);

  useEffect(() => {
    const state = location.state as { prefillRxId?: string } | null;
    if (state?.prefillRxId) {
      setSelectedRxId(state.prefillRxId);
    }
  }, [location.state]);

  const selectedCard = useMemo(
    () => loyaltyCards.find((c) => c.id === selectedCardId) ?? null,
    [loyaltyCards, selectedCardId]
  );

  const verifiedPrescriptions = useMemo(
    () => prescriptions.filter((rx) => rx.status === 'verified'),
    [prescriptions]
  );

  const pendingRxCount = useMemo(
    () => prescriptions.filter((rx) => rx.status === 'pending').length,
    [prescriptions]
  );

  const selectedRx = useMemo(
    () => verifiedPrescriptions.find((rx) => rx.id === selectedRxId) ?? null,
    [verifiedPrescriptions, selectedRxId]
  );

  const matchingVerifiedRx = useMemo(() => {
    const q = rxSearch.trim().toLowerCase();
    if (!q) return verifiedPrescriptions.slice(0, 4);
    return verifiedPrescriptions
      .filter(
        (rx) =>
          rx.rxNumber.toLowerCase().includes(q) ||
          rx.patientName.toLowerCase().includes(q) ||
          rx.prescriberName.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [verifiedPrescriptions, rxSearch]);

  const unstockedRefsCount = useMemo(
    () => getUnstockedReferences(medications, references).length,
    [medications, references]
  );

  const refPackagingLookup = useMemo(() => {
    const bySku = new Map<
      string,
      { pcsPerBanig: number; banigPerBox: number; pcsPerBox: number }
    >();
    const byName = new Map<
      string,
      { pcsPerBanig: number; banigPerBox: number; pcsPerBox: number }
    >();
    for (const r of references) {
      const pcsPerBanig = Math.max(1, r.pcsPerBanig || 1);
      const banigPerBox = Math.max(1, r.banigPerBox || 1);
      const info = {
        pcsPerBanig,
        banigPerBox,
        pcsPerBox: pcsPerBanig * banigPerBox,
      };
      if (r.skuCode) bySku.set(r.skuCode.trim().toLowerCase(), info);
      if (r.brandName) byName.set(r.brandName.trim().toLowerCase(), info);
    }
    return { bySku, byName };
  }, [references]);

  function getMedPackaging(med: Medication) {
    const skuKey = med.ndcCode?.trim().toLowerCase();
    const nameKey = med.name?.trim().toLowerCase();
    return (
      (skuKey ? refPackagingLookup.bySku.get(skuKey) : undefined) ??
      (nameKey ? refPackagingLookup.byName.get(nameKey) : undefined) ?? {
        pcsPerBanig: 1,
        banigPerBox: 1,
        pcsPerBox: 1,
      }
    );
  }

  function formatPackSummary(
    qty: number,
    pcsPerBanig: number,
    pcsPerBox: number,
    unitPlural: string
  ): string | null {
    if (qty <= 0 || (pcsPerBanig <= 1 && pcsPerBox <= 1)) return null;
    let rem = qty;
    const parts: string[] = [];
    if (pcsPerBox > 1 && rem >= pcsPerBox) {
      const boxes = Math.floor(rem / pcsPerBox);
      rem %= pcsPerBox;
      parts.push(`${boxes} ${boxes === 1 ? 'box' : 'boxes'}`);
    }
    if (pcsPerBanig > 1 && rem >= pcsPerBanig) {
      const banigs = Math.floor(rem / pcsPerBanig);
      rem %= pcsPerBanig;
      parts.push(`${banigs} banig`);
    }
    if (rem > 0) {
      parts.push(`${rem} ${unitPlural}`);
    }
    return parts.join(' + ');
  }

  function handleChangeCatalogLayout(next: 'list' | 'grid') {
    setCatalogLayout(next);
    try {
      localStorage.setItem('vrx_pos_catalog_layout', next);
    } catch {
      // Ignore storage errors
    }
  }

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return medications.filter((m) => {
      const cls = m.classification || 'Branded (Rx)';
      if (categoryFilter !== 'All' && m.category !== categoryFilter) return false;
      if (clsFilter !== 'All' && cls !== clsFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.genericName.toLowerCase().includes(q) ||
        m.ndcCode.toLowerCase().includes(q) ||
        m.batchNumber.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [medications, search, categoryFilter, clsFilter]);

  const cartItems = useMemo(() => {
    const medMap = new Map(medications.map((m) => [m.id, m]));
    return Object.values(cart).map((line) => ({
      medication: medMap.get(line.medication.id) ?? line.medication,
      qty: line.qty,
    }));
  }, [cart, medications]);

  const hasRxItems = useMemo(
    () =>
      cartItems.some(
        (line) => (line.medication.classification || 'Branded (Rx)') === 'Branded (Rx)'
      ),
    [cartItems]
  );

  const firstRxItem = useMemo(
    () =>
      cartItems.find(
        (line) => (line.medication.classification || 'Branded (Rx)') === 'Branded (Rx)'
      )?.medication ?? null,
    [cartItems]
  );

  const cartTotals = useMemo(() => {
    let units = 0;
    let amount = 0;
    for (const line of cartItems) {
      const price = line.medication.retailPrice ?? line.medication.unitCost * 1.5;
      units += line.qty;
      amount += line.qty * price;
    }
    return { units, amount: Number(amount.toFixed(2)) };
  }, [cartItems]);

  const maxRedeemable = selectedCard
    ? Number(Math.max(0, Math.min(selectedCard.pointsBalance, cartTotals.amount)).toFixed(2))
    : 0;
  const appliedRedeemPoints = selectedCard
    ? Number(Math.max(0, Math.min(Number(redeemPointsInput) || 0, maxRedeemable)).toFixed(2))
    : 0;
  const netPayable = Number(Math.max(0, cartTotals.amount - appliedRedeemPoints).toFixed(2));
  const projectedEarnedPoints = calculateLoyaltyPoints(netPayable);

  const calcNumericAmount =
    calcAmountInput.trim() === '' ? netPayable : Math.max(0, Number(calcAmountInput) || 0);
  const calcPreviewPoints = calculateLoyaltyPoints(calcNumericAmount);

  const matchingMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    const active = loyaltyCards.filter((c) => c.status === 'active');
    if (!q) return [];
    return active
      .filter(
        (c) =>
          c.fullName.toLowerCase().includes(q) ||
          c.cardNumber.toLowerCase().includes(q) ||
          c.mobileNumber.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [loyaltyCards, memberSearch]);

  function addToCart(med: Medication, addQty = 1) {
    setErrorMsg(null);
    setLastCheckout(null);
    if (med.quantity <= 0 || isExpired(med.expiryDate)) return;
    const increment = Math.max(1, Math.floor(addQty));
    setCart((prev) => {
      const existing = prev[med.id];
      const currentQty = existing ? existing.qty : 0;
      const nextQty = Math.min(med.quantity, currentQty + increment);
      if (nextQty <= 0) return prev;
      return {
        ...prev,
        [med.id]: { medication: med, qty: nextQty },
      };
    });
  }

  function updateCartQty(medId: string, qty: number) {
    const liveMed = medications.find((m) => m.id === medId);
    setCart((prev) => {
      const line = prev[medId];
      if (!line) return prev;
      if (qty <= 0) {
        const copy = { ...prev };
        delete copy[medId];
        return copy;
      }
      const maxStock = liveMed ? liveMed.quantity : line.medication.quantity;
      return {
        ...prev,
        [medId]: {
          medication: liveMed ?? line.medication,
          qty: Math.min(maxStock, qty),
        },
      };
    });
  }

  async function handleCheckout() {
    if (!uid || cartItems.length === 0) return;
    if (hasRxItems && !selectedRx) {
      setErrorMsg(
        'Prescription verification required: attach a verified Rx before dispensing Branded (Rx) medications.'
      );
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const result = await completePosCheckout({
        items: cartItems,
        customerRef: customerRef.trim() || 'Walk-in Customer',
        paymentMethod,
        sellerUid: uid,
        sellerName: actorName,
        sellerRole: effectiveRole,
        loyaltyCard: selectedCard,
        redeemPoints: appliedRedeemPoints,
        prescription: selectedRx,
      });
      setCart({});
      setCustomerRef('Walk-in Customer');
      setSelectedCardId(null);
      setMemberSearch('');
      setRedeemPointsInput(0);
      setSelectedRxId(null);
      setRxSearch('');
      setLastCheckout(result);
      setViewReceiptModal(result);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to complete checkout.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStockPosCatalog() {
    if (!uid || !adminMode || unstockedRefsCount === 0) return;
    setErrorMsg(null);
    setStockingCatalog(true);
    try {
      const res = await stockCatalogFromReferences({
        existingMedications: medications,
        references,
        actorUid: uid,
      });
      if (res.addedCount > 0) {
        setStockFeedback(`Added ${res.addedCount} sellable pharmacy items to the POS catalog.`);
        setTimeout(() => setStockFeedback(null), 4000);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to stock catalog items.');
    } finally {
      setStockingCatalog(false);
    }
  }

  const topBasketButton = (
    <button
      type="button"
      onClick={toggleBasketOpen}
      title={basketOpen ? 'Close Counter Basket' : 'Open Counter Basket'}
      aria-label={basketOpen ? 'Close Counter Basket' : 'Open Counter Basket'}
      className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
        basketOpen
          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
          : 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
      }`}
    >
      <ShoppingBag className="w-4 h-4 shrink-0" />
      <span className="hidden sm:inline">
        {basketOpen ? 'Basket' : 'Open Basket'}
      </span>
      <span
        className={`px-1.5 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold ${
          basketOpen
            ? 'bg-emerald-700 text-white'
            : 'bg-white text-emerald-800'
        }`}
      >
        {cartTotals.units}
      </span>
      {cartTotals.units > 0 && (
        <span
          className={`hidden md:inline font-mono tabular-nums text-[11px] ${
            basketOpen ? 'text-emerald-900' : 'text-emerald-100'
          }`}
        >
          {formatCurrency(netPayable)}
        </span>
      )}
    </button>
  );

  return (
    <AppShell breadcrumb="Seller Panel / POS Checkout" primaryAction={topBasketButton}>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Dispense &amp; POS Checkout
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Verify batch expiration, scan customer loyalty QR cards, and issue shift receipts.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/75 rounded-lg">
          <button
            type="button"
            onClick={() => navigate(adminMode ? '/pos' : '/')}
            className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-white text-slate-900 shadow-xs whitespace-nowrap"
          >
            Dispense &amp; Checkout
          </button>
          <button
            type="button"
            onClick={() => navigate('/shift-sales')}
            className="px-3.5 py-1.5 text-xs font-medium rounded-md text-slate-600 hover:text-slate-900 whitespace-nowrap"
          >
            My Sales History ({mySalesCount})
          </button>
        </div>
      </div>

      {lastCheckout && (
        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Checkout completed ({formatCurrency(lastCheckout.netAmount)}). Receipt{' '}
              <strong className="font-mono">{lastCheckout.receiptNumber}</strong> recorded.
              {lastCheckout.pointsEarned > 0 && (
                <span className="ml-1.5 font-semibold text-emerald-800">
                  +{formatPoints(lastCheckout.pointsEarned)} loyalty pt(s) credited!
                </span>
              )}
              {lastCheckout.pointsRedeemed > 0 && (
                <span className="ml-1.5 text-emerald-700">
                  ({formatPoints(lastCheckout.pointsRedeemed)} pt(s) redeemed)
                </span>
              )}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setViewReceiptModal(lastCheckout)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>View Digital Receipt</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/shift-sales')}
              className="text-xs font-medium text-emerald-800 hover:text-emerald-950 underline underline-offset-4 whitespace-nowrap"
            >
              View Shift History
            </button>
          </div>
        </div>
      )}

      {stockFeedback && (
        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{stockFeedback}</span>
          </span>
          <button
            type="button"
            onClick={() => setStockFeedback(null)}
            className="text-xs font-medium text-emerald-800 hover:text-emerald-950"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Catalog Browser */}
        <section
          className={`${
            !basketOpen
              ? 'lg:col-span-12'
              : wideCatalog
                ? 'lg:col-span-8'
                : 'lg:col-span-7'
          } bg-white border border-slate-200 rounded-xl overflow-hidden transition-all`}
        >
          <div className="p-4 border-b border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search product, medicine, generic, SKU, or batch..."
                  className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowMedQrScanner(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <QrCode className="w-3.5 h-3.5 text-emerald-400" />
                <span>Scan Medicine QR</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  aria-label="Filter by therapeutic category"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
                >
                  <option value="All">All Categories ({medications.length})</option>
                  {MEDICATION_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <select
                  value={clsFilter}
                  onChange={(e) => setClsFilter(e.target.value)}
                  aria-label="Filter by product classification"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
                >
                  <option value="All">All Classifications</option>
                  {DRUG_CLASSIFICATIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {adminMode && unstockedRefsCount > 0 && (
                  <button
                    type="button"
                    disabled={stockingCatalog}
                    onClick={() => void handleStockPosCatalog()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    <PackagePlus className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>
                      {stockingCatalog
                        ? 'Stocking...'
                        : `Stock +${unstockedRefsCount} Items`}
                    </span>
                  </button>
                )}

                <div
                  className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
                  role="group"
                  aria-label="Catalog layout view"
                >
                  <button
                    type="button"
                    onClick={() => handleChangeCatalogLayout('list')}
                    title="List row layout"
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      catalogLayout === 'list'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>List</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeCatalogLayout('grid')}
                    title="Box card grid layout"
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      catalogLayout === 'grid'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Boxes</span>
                  </button>
                </div>

                {basketOpen && (
                  <button
                    type="button"
                    onClick={() => setWideCatalog((w) => !w)}
                    title={wideCatalog ? 'Reset catalog width' : 'Widen catalog panel'}
                    className={`hidden lg:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      wideCatalog
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    {wideCatalog ? (
                      <>
                        <Minimize2 className="w-3.5 h-3.5" />
                        <span>Compact</span>
                      </>
                    ) : (
                      <>
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>Widen</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-14 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : filteredCatalog.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 space-y-3">
              <p>
                {medications.length === 0
                  ? 'No formulary items available yet. Ask an Administrator to add stock.'
                  : 'No medications match your search or selected category.'}
              </p>
              {adminMode && unstockedRefsCount > 0 && medications.length === 0 && (
                <button
                  type="button"
                  disabled={stockingCatalog}
                  onClick={() => void handleStockPosCatalog()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
                >
                  <PackagePlus className="w-3.5 h-3.5" />
                  <span>
                    {stockingCatalog
                      ? 'Stocking Catalog...'
                      : `Stock ${unstockedRefsCount} Pharmacy Items Now`}
                  </span>
                </button>
              )}
            </div>
          ) : catalogLayout === 'grid' ? (
            <div
              className={`p-4 grid gap-3.5 max-h-[680px] overflow-y-auto bg-slate-50/40 ${
                !basketOpen
                  ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4'
                  : 'grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3'
              }`}
            >
              {filteredCatalog.map((med) => {
                const expired = isExpired(med.expiryDate);
                const days = getDaysUntilExpiry(med.expiryDate);
                const retail = med.retailPrice ?? med.unitCost * 1.5;
                const low = med.quantity <= med.reorderThreshold;
                const unitLabel = getProductUnitLabel(med.dosageForm, med.unit);
                const pkg = getMedPackaging(med);
                const hasBanig = pkg.pcsPerBanig > 1;
                const hasBox = pkg.pcsPerBox > 1 && pkg.pcsPerBox !== pkg.pcsPerBanig;
                const inCartQty = cart[med.id]?.qty ?? 0;
                const remaining = Math.max(0, med.quantity - inCartQty);
                const needsRx = (med.classification || 'Branded (Rx)') === 'Branded (Rx)';

                return (
                  <div
                    key={med.id}
                    className={`rounded-xl border bg-white p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                      needsRx
                        ? 'border-amber-200 hover:border-amber-300'
                        : 'border-slate-200 hover:border-emerald-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <DrugThumbnail imageUrl={med.imageUrl} alt={med.name} size="md" />
                        <div className="min-w-0 flex-1">
                          <h3 className="font-semibold text-sm text-slate-900 leading-snug line-clamp-1">
                            {med.name}
                          </h3>
                          <p className="text-[11px] font-mono text-slate-500 truncate">
                            {med.ndcCode}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {med.genericName}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {low && (
                          <button
                            type="button"
                            onClick={() => setRestockTarget(med)}
                            title="Request Restock"
                            className="p-1.5 text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-md border border-amber-200"
                          >
                            <PackagePlus className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setQrTargetMed(med)}
                          title="View Medicine Batch QR Code"
                          aria-label={`View QR code for ${med.name}`}
                          className="p-1.5 text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100 rounded-md border border-emerald-200"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-2 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                          {formatCurrency(retail)}
                          <span className="text-[11px] font-normal text-slate-500">
                            {' '}
                            / {unitLabel.singular.toLowerCase()}
                          </span>
                        </span>
                        <span
                          className={`text-[11px] font-mono tabular-nums ${
                            med.quantity <= 0
                              ? 'text-red-700 font-semibold'
                              : low
                                ? 'text-amber-600 font-medium'
                                : 'text-slate-500'
                          }`}
                        >
                          {med.quantity} {unitLabel.plural} left
                        </span>
                      </div>

                      {(hasBanig || hasBox) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-600">
                          {hasBanig && (
                            <span>
                              Banig ({pkg.pcsPerBanig}):{' '}
                              <strong className="text-slate-800">
                                {formatCurrency(retail * pkg.pcsPerBanig)}
                              </strong>
                            </span>
                          )}
                          {hasBox && (
                            <span>
                              Box ({pkg.pcsPerBox}):{' '}
                              <strong className="text-slate-800">
                                {formatCurrency(retail * pkg.pcsPerBox)}
                              </strong>
                            </span>
                          )}
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                        <span
                          className={
                            expired
                              ? 'text-red-700 font-medium'
                              : days <= 30
                                ? 'text-amber-700 font-medium'
                                : ''
                          }
                        >
                          Exp {med.expiryDate}
                        </span>
                        {inCartQty > 0 && (
                          <span className="font-mono font-semibold text-emerald-700">
                            In Basket: {inCartQty}
                          </span>
                        )}
                      </div>
                    </div>

                    {needsRx && (
                      <div className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 flex items-center gap-1.5">
                        <FileCheck2 className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span>Notice: This product needs a Prescription (Rx)</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={remaining <= 0 || expired}
                        onClick={() => addToCart(med, 1)}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:bg-slate-200 disabled:text-slate-400 transition-colors whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>
                          {expired
                            ? 'Expired'
                            : med.quantity <= 0
                              ? 'Out'
                              : `+1 ${unitLabel.singular}`}
                        </span>
                      </button>

                      {hasBanig && (
                        <button
                          type="button"
                          disabled={remaining < pkg.pcsPerBanig || expired}
                          onClick={() => addToCart(med, pkg.pcsPerBanig)}
                          title={`Add 1 Banig (${pkg.pcsPerBanig} ${unitLabel.plural}) · ${formatCurrency(
                            retail * pkg.pcsPerBanig
                          )}`}
                          className="px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg disabled:opacity-45 disabled:hover:bg-emerald-50 transition-colors whitespace-nowrap font-mono tabular-nums"
                        >
                          +Banig ({pkg.pcsPerBanig})
                        </button>
                      )}

                      {hasBox && (
                        <button
                          type="button"
                          disabled={remaining < pkg.pcsPerBox || expired}
                          onClick={() => addToCart(med, pkg.pcsPerBox)}
                          title={`Add 1 Box (${pkg.pcsPerBox} ${unitLabel.plural}) · ${formatCurrency(
                            retail * pkg.pcsPerBox
                          )}`}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg disabled:opacity-45 disabled:hover:bg-slate-100 transition-colors whitespace-nowrap font-mono tabular-nums"
                        >
                          +Box ({pkg.pcsPerBox})
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[680px] overflow-y-auto">
              {filteredCatalog.map((med) => {
                const expired = isExpired(med.expiryDate);
                const days = getDaysUntilExpiry(med.expiryDate);
                const retail = med.retailPrice ?? med.unitCost * 1.5;
                const low = med.quantity <= med.reorderThreshold;
                const unitLabel = getProductUnitLabel(med.dosageForm, med.unit);
                const pkg = getMedPackaging(med);
                const hasBanig = pkg.pcsPerBanig > 1;
                const hasBox = pkg.pcsPerBox > 1 && pkg.pcsPerBox !== pkg.pcsPerBanig;
                const inCartQty = cart[med.id]?.qty ?? 0;
                const remaining = Math.max(0, med.quantity - inCartQty);
                const needsRx = (med.classification || 'Branded (Rx)') === 'Branded (Rx)';

                return (
                  <div
                    key={med.id}
                    className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <DrugThumbnail imageUrl={med.imageUrl} alt={med.name} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-medium text-sm text-slate-900 truncate">
                            {med.name}
                          </span>
                          <span className="text-xs text-slate-500 font-mono">
                            {med.ndcCode}
                          </span>
                          {needsRx && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-[10px] font-semibold text-amber-900">
                              <FileCheck2 className="w-3 h-3 text-amber-700" />
                              <span>Needs Prescription (Rx)</span>
                            </span>
                          )}
                          {inCartQty > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-mono font-semibold text-emerald-700">
                              In Basket: {inCartQty}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 truncate">
                          {med.genericName} · {med.classification || 'Branded (Rx)'} ·{' '}
                          <span
                            className={
                              expired
                                ? 'text-red-700 font-medium'
                                : days <= 30
                                  ? 'text-amber-700 font-medium'
                                  : ''
                            }
                          >
                            Exp {med.expiryDate}
                          </span>
                          {(hasBanig || hasBox) && (
                            <span className="ml-1.5 font-mono text-[11px] text-slate-600">
                              · {hasBanig ? `${pkg.pcsPerBanig}/banig` : ''}
                              {hasBanig && hasBox ? ' · ' : ''}
                              {hasBox ? `${pkg.pcsPerBox}/box` : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <div className="text-right font-mono tabular-nums mr-1">
                        <div className="text-sm font-semibold text-slate-900">
                          {formatCurrency(retail)}
                          <span className="text-[11px] font-normal text-slate-500">
                            /{unitLabel.singular.toLowerCase()}
                          </span>
                        </div>
                        <div
                          className={`text-xs ${
                            med.quantity <= 0
                              ? 'text-red-700'
                              : low
                                ? 'text-amber-600'
                                : 'text-slate-500'
                          }`}
                        >
                          {med.quantity} {med.unit} left
                        </div>
                      </div>

                      {med.quantity <= med.reorderThreshold && (
                        <button
                          type="button"
                          onClick={() => setRestockTarget(med)}
                          title="Request Restock"
                          className="p-2 text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-lg border border-amber-200"
                        >
                          <PackagePlus className="w-4 h-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setQrTargetMed(med)}
                        title="View Medicine Batch QR Code"
                        aria-label={`View QR code for ${med.name}`}
                        className="p-2 text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100 rounded-lg border border-emerald-200"
                      >
                        <QrCode className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        disabled={remaining <= 0 || expired}
                        onClick={() => addToCart(med, 1)}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:bg-slate-200 disabled:text-slate-400 transition-colors whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>
                          {expired
                            ? 'Expired'
                            : med.quantity <= 0
                              ? 'Out'
                              : hasBanig || hasBox
                                ? `+1 ${unitLabel.singular}`
                                : 'Add'}
                        </span>
                      </button>

                      {hasBanig && (
                        <button
                          type="button"
                          disabled={remaining < pkg.pcsPerBanig || expired}
                          onClick={() => addToCart(med, pkg.pcsPerBanig)}
                          title={`Add 1 Banig (${pkg.pcsPerBanig} ${unitLabel.plural}) · ${formatCurrency(
                            retail * pkg.pcsPerBanig
                          )}`}
                          className="px-2.5 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg disabled:opacity-45 disabled:hover:bg-emerald-50 transition-colors whitespace-nowrap font-mono tabular-nums"
                        >
                          +Banig ({pkg.pcsPerBanig})
                        </button>
                      )}

                      {hasBox && (
                        <button
                          type="button"
                          disabled={remaining < pkg.pcsPerBox || expired}
                          onClick={() => addToCart(med, pkg.pcsPerBox)}
                          title={`Add 1 Box (${pkg.pcsPerBox} ${unitLabel.plural}) · ${formatCurrency(
                            retail * pkg.pcsPerBox
                          )}`}
                          className="px-2.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg disabled:opacity-45 disabled:hover:bg-slate-100 transition-colors whitespace-nowrap font-mono tabular-nums"
                        >
                          +Box ({pkg.pcsPerBox})
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* POS Checkout Basket */}
        {basketOpen && (
        <section
          className={`${
            wideCatalog ? 'lg:col-span-4' : 'lg:col-span-5'
          } bg-white border border-slate-200 rounded-xl p-5 space-y-5 transition-all`}
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-emerald-700" />
              <h2 className="text-sm font-semibold text-slate-900">Counter Basket</h2>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {cartTotals.units} unit(s)
              </span>
              <button
                type="button"
                onClick={toggleBasketOpen}
                title="Close Counter Basket"
                aria-label="Close Counter Basket"
                className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {cartItems.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              Select medications from the catalog to build a dispensing receipt.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {cartItems.map(({ medication, qty }) => {
                const liveMed = medications.find((m) => m.id === medication.id) ?? medication;
                const retail = liveMed.retailPrice ?? liveMed.unitCost * 1.5;
                const unitLabel = getProductUnitLabel(liveMed.dosageForm, liveMed.unit);
                const pkg = getMedPackaging(liveMed);
                const hasBanig = pkg.pcsPerBanig > 1;
                const hasBox = pkg.pcsPerBox > 1 && pkg.pcsPerBox !== pkg.pcsPerBanig;
                const packSummary = formatPackSummary(
                  qty,
                  pkg.pcsPerBanig,
                  pkg.pcsPerBox,
                  unitLabel.plural
                );
                const remaining = Math.max(0, liveMed.quantity - qty);

                return (
                  <div key={liveMed.id} className="py-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <DrugThumbnail
                          imageUrl={liveMed.imageUrl}
                          alt={liveMed.name}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {liveMed.name}
                            </p>
                            {(liveMed.classification || 'Branded (Rx)') === 'Branded (Rx)' && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-[10px] font-semibold text-amber-900">
                                Rx Required
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-mono text-slate-500 tabular-nums">
                            {formatCurrency(retail)}/{unitLabel.singular.toLowerCase()} × {qty} ={' '}
                            <strong className="text-slate-700">
                              {formatCurrency(retail * qty)}
                            </strong>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateCartQty(medication.id, qty - 1)}
                          className="p-1 border border-slate-200 rounded hover:bg-slate-100 text-slate-600"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={liveMed.quantity}
                          value={qty}
                          onChange={(e) =>
                            updateCartQty(medication.id, Number(e.target.value))
                          }
                          className="w-12 text-center border border-slate-200 rounded py-1 text-xs font-mono tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => updateCartQty(medication.id, qty + 1)}
                          className="p-1 border border-slate-200 rounded hover:bg-slate-100 text-slate-600"
                          aria-label="Increase quantity"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateCartQty(medication.id, 0)}
                          className="p-1 text-slate-400 hover:text-red-700 ml-1"
                          aria-label="Remove item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {(packSummary || hasBanig || hasBox) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pl-11 text-[11px]">
                        <span className="font-mono text-emerald-700">
                          {packSummary ? `= ${packSummary}` : ''}
                        </span>
                        {(hasBanig || hasBox) && (
                          <div className="flex items-center gap-1.5 font-mono tabular-nums">
                            {hasBanig && (
                              <button
                                type="button"
                                disabled={remaining < pkg.pcsPerBanig}
                                onClick={() =>
                                  updateCartQty(medication.id, qty + pkg.pcsPerBanig)
                                }
                                className="px-2 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 disabled:opacity-40"
                              >
                                +Banig ({pkg.pcsPerBanig})
                              </button>
                            )}
                            {hasBox && (
                              <button
                                type="button"
                                disabled={remaining < pkg.pcsPerBox}
                                onClick={() =>
                                  updateCartQty(medication.id, qty + pkg.pcsPerBox)
                                }
                                className="px-2 py-0.5 rounded border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-40"
                              >
                                +Box ({pkg.pcsPerBox})
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Customer Loyalty Card, Member Search & Auto-Calculated Points */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Award className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Member Loyalty &amp; Points (₱100 = 1 pt)</span>
              </div>
              {selectedCard && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCardId(null);
                    setRedeemPointsInput(0);
                  }}
                  className="text-xs text-slate-500 hover:text-red-700 inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            {selectedCard ? (
              <div className="rounded-lg border border-emerald-200 bg-white p-3 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {selectedCard.fullName}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                      {selectedCard.cardNumber} · {selectedCard.tier}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-xs font-mono font-semibold text-emerald-700 tabular-nums shrink-0">
                    {formatPoints(selectedCard.pointsBalance)} pts
                  </span>
                </div>

                {selectedCard.pointsBalance > 0 && cartTotals.amount > 0 && (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <label className="text-[11px] font-medium text-slate-700">
                      Redeem Points (₱1.00/pt):
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={maxRedeemable}
                        step="0.01"
                        value={appliedRedeemPoints}
                        onChange={(e) =>
                          setRedeemPointsInput(
                            Number(
                              Math.max(0, Math.min(maxRedeemable, Number(e.target.value) || 0)).toFixed(2)
                            )
                          )
                        }
                        className="w-20 text-right rounded border border-slate-300 px-2 py-1 text-xs font-mono tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => setRedeemPointsInput(maxRedeemable)}
                        className="px-2 py-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded"
                      >
                        Max
                      </button>
                    </div>
                  </div>
                )}

                <div className="rounded-md bg-emerald-50/70 border border-emerald-200/80 px-2.5 py-2 flex items-center justify-between gap-2 text-xs">
                  <span className="text-emerald-900 font-medium">
                    Auto-Calculated Earned Points:
                  </span>
                  <span className="font-mono font-bold text-emerald-700 tabular-nums">
                    +{formatPoints(projectedEarnedPoints)} pts ({formatCurrency(projectedEarnedPoints)})
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {/* Search Member by Name or Card Number */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Search member by name, VRX-MEM card #, or mobile..."
                    className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                {memberSearch.trim() && (
                  <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 max-h-40 overflow-y-auto">
                    {matchingMembers.length === 0 ? (
                      <div className="px-3 py-2.5 text-[11px] text-slate-500 text-center">
                        No registered member matched &quot;{memberSearch}&quot;.
                      </div>
                    ) : (
                      matchingMembers.map((card) => (
                        <button
                          key={card.id}
                          type="button"
                          onClick={() => {
                            setSelectedCardId(card.id);
                            setMemberSearch('');
                            setRedeemPointsInput(0);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-emerald-50/70 transition-colors flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {card.fullName}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500 truncate">
                              {card.cardNumber} · {card.tier}
                            </p>
                          </div>
                          <span className="text-[11px] font-mono font-semibold text-emerald-700 shrink-0 tabular-nums">
                            {formatPoints(card.pointsBalance)} pts
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setShowScannerModal(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Scan Card QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRegisterModal(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Register Card</span>
                  </button>
                </div>
              </div>
            )}

            {/* Auto-Calculated Points Breakdown & Calculator */}
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                  <Calculator className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Auto Points Calculator</span>
                </span>
                <span className="text-[11px] text-slate-500 font-mono">
                  ₱50=0.50 · ₱100=1 · ₱500=5
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400">
                    ₱
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={calcAmountInput}
                    onChange={(e) => setCalcAmountInput(e.target.value)}
                    placeholder={netPayable > 0 ? netPayable.toFixed(2) : '559.00'}
                    aria-label="Purchase amount for points calculation"
                    className="w-full rounded-md border border-slate-200 pl-6 pr-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <span className="text-xs font-bold text-emerald-700">
                    = {formatPoints(calcPreviewPoints)} pts
                  </span>
                  <span className="block text-[10px] text-slate-500">
                    ({formatCurrency(calcPreviewPoints)} value)
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Prescription (Rx) Verification Card */}
          <div
            className={`rounded-xl border p-3.5 space-y-2.5 ${
              selectedRx
                ? 'border-emerald-300 bg-emerald-50/50'
                : hasRxItems
                  ? 'border-amber-300 bg-amber-50/60'
                  : 'border-slate-200 bg-slate-50/70'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                {selectedRx ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                ) : (
                  <FileCheck2
                    className={`w-4 h-4 shrink-0 ${
                      hasRxItems ? 'text-amber-700' : 'text-slate-600'
                    }`}
                  />
                )}
                <span>
                  Prescription (Rx) Verification
                  {hasRxItems && !selectedRx ? ' · Required' : ''}
                </span>
              </div>
              {selectedRx ? (
                <button
                  type="button"
                  onClick={() => setSelectedRxId(null)}
                  className="text-xs text-slate-500 hover:text-red-700 inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Detach</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowRxModal(true)}
                  className="text-xs font-medium text-emerald-800 hover:text-emerald-950 underline underline-offset-4 whitespace-nowrap"
                >
                  + Log New Rx
                </button>
              )}
            </div>

            {selectedRx ? (
              <div className="rounded-lg border border-emerald-200 bg-white p-3 space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-emerald-800">
                    {selectedRx.rxNumber}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[11px] font-medium text-emerald-800">
                    Verified Rx
                  </span>
                </div>
                <p className="font-medium text-slate-900">
                  Patient: {selectedRx.patientName}
                </p>
                <p className="text-[11px] text-slate-600">
                  {selectedRx.prescriberName} · PRC {selectedRx.prcLicenseNo}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {hasRxItems && (
                  <p className="text-[11px] text-amber-900 leading-relaxed">
                    Basket contains <strong>Branded (Rx)</strong> medicine. Attach a verified prescription below or log one for pharmacist approval.
                  </p>
                )}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={rxSearch}
                    onChange={(e) => setRxSearch(e.target.value)}
                    placeholder="Search verified Rx #, patient, or doctor..."
                    className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                {matchingVerifiedRx.length > 0 ? (
                  <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 max-h-32 overflow-y-auto">
                    {matchingVerifiedRx.map((rx) => (
                      <button
                        key={rx.id}
                        type="button"
                        onClick={() => {
                          setSelectedRxId(rx.id);
                          setRxSearch('');
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-emerald-50/70 transition-colors flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-mono font-semibold text-slate-900 truncate">
                            {rx.rxNumber} · {rx.patientName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {rx.medicationSummary}
                          </p>
                        </div>
                        <span className="text-[11px] font-medium text-emerald-700 shrink-0">
                          Attach
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-500 flex items-center justify-between gap-2">
                    <span>
                      {pendingRxCount > 0
                        ? `${pendingRxCount} Rx pending pharmacist review.`
                        : 'No verified Rx available yet.'}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate('/rx-verification')}
                      className="text-emerald-700 font-medium hover:underline whitespace-nowrap"
                    >
                      Open Rx Queue
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-3 pt-3 border-t border-slate-200">
            {!selectedCard && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Customer / Rx Reference
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={customerRef}
                  onChange={(e) => setCustomerRef(e.target.value)}
                  placeholder="Walk-in Customer or RX-84920"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
            )}

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                Payment Method
              </span>
              <div className="grid grid-cols-3 gap-2">
                {PAYMENT_METHODS.map((pm) => (
                  <button
                    key={pm}
                    type="button"
                    onClick={() => setPaymentMethod(pm)}
                    className={`py-2 text-xs font-medium rounded-lg border transition-colors ${
                      paymentMethod === pm
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {pm}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            {appliedRedeemPoints > 0 && (
              <>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(cartTotals.amount)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-emerald-700 font-medium">
                  <span>Loyalty Points Redeemed ({formatPoints(appliedRedeemPoints)} pts)</span>
                  <span className="font-mono tabular-nums">
                    -{formatCurrency(appliedRedeemPoints)}
                  </span>
                </div>
              </>
            )}

            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600">Total Amount Due</span>
              <span className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                {formatCurrency(netPayable)}
              </span>
            </div>

            {hasRxItems && !selectedRx && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Attach a verified Prescription (Rx) above before dispensing Rx medications.
              </p>
            )}

            <button
              type="button"
              disabled={cartItems.length === 0 || submitting || (hasRxItems && !selectedRx)}
              onClick={() => void handleCheckout()}
              className="w-full py-2.5 px-4 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50 transition-colors"
            >
              {submitting ? 'Processing Checkout...' : 'Complete Checkout & Dispense'}
            </button>
          </div>
        </section>
        )}
      </div>

      {restockTarget && uid && (
        <RestockRequestModal
          medication={restockTarget}
          onClose={() => setRestockTarget(null)}
          onSubmit={async (qty, urgency, notes) => {
            await createRestockRequest({
              medication: restockTarget,
              requestedQuantity: qty,
              urgency,
              notes,
              actorUid: uid,
              actorName,
            });
          }}
        />
      )}

      {showScannerModal && (
        <QrScannerModal
          cards={loyaltyCards}
          onSelectCard={(card) => {
            setSelectedCardId(card.id);
            setRedeemPointsInput(0);
          }}
          onClose={() => setShowScannerModal(false)}
        />
      )}

      {showRegisterModal && uid && (
        <LoyaltyRegistrationModal
          onClose={() => setShowRegisterModal(false)}
          onSubmit={async (data) => {
            const created = await createLoyaltyCard(data, uid, actorName);
            setSelectedCardId(created.id);
            setRedeemPointsInput(0);
            setPreviewNewCard(created);
          }}
        />
      )}

      {previewNewCard && (
        <DigitalLoyaltyCardModal
          card={previewNewCard}
          onClose={() => setPreviewNewCard(null)}
        />
      )}

      {viewReceiptModal && (
        <DigitalReceiptModal
          receipt={viewReceiptModal.receipt}
          fallbackIso={viewReceiptModal.checkedOutAtIso}
          onClose={() => setViewReceiptModal(null)}
        />
      )}

      {qrTargetMed && (
        <MedicineQrModal
          medication={qrTargetMed}
          onClose={() => setQrTargetMed(null)}
        />
      )}

      {showMedQrScanner && (
        <MedicineQrScannerModal
          medications={medications}
          title="Scan Medicine QR to Add to Cart"
          subtitle="Scan a medicine batch QR label with camera or handheld scanner to add 1 unit to the basket."
          actionLabel="Add to Cart"
          requireSellable
          onSelectMedication={(med) => addToCart(med)}
          onClose={() => setShowMedQrScanner(false)}
        />
      )}

      {showRxModal && uid && (
        <PrescriptionFormModal
          medications={medications}
          isAdmin={adminMode}
          defaultMedicationId={firstRxItem?.id || ''}
          defaultSummary={
            firstRxItem
              ? cartItems
                  .map((line) => `${line.medication.name} x${line.qty}`)
                  .join(', ')
              : ''
          }
          onClose={() => setShowRxModal(false)}
          onSubmit={async (data, autoVerify) => {
            const created = await createPrescription({
              input: data,
              actorUid: uid,
              actorName,
              actorRole: effectiveRole,
              autoVerify,
            });
            if (created.status === 'verified') {
              setSelectedRxId(created.id);
            }
          }}
        />
      )}

      {/* Mobile Sticky Cart Bar for Phone & Tablet */}
      {cartItems.length > 0 && !basketOpen && (
        <div className="fixed bottom-4 left-4 right-4 z-40 lg:hidden flex items-center justify-between gap-3 bg-[#0B1220] text-white px-4 py-3 rounded-xl shadow-2xl border border-slate-700">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShoppingBag className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-300">
                {cartTotals.units} item(s) in basket
              </p>
              <p className="text-sm font-mono font-bold text-white tabular-nums">
                {formatCurrency(netPayable)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={toggleBasketOpen}
            className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow whitespace-nowrap shrink-0 transition-colors"
          >
            Open Basket &amp; Checkout →
          </button>
        </div>
      )}
    </AppShell>
  );
}
