import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
  Minus,
  PackagePlus,
  Plus,
  QrCode,
  Receipt,
  Search,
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
import { QrScannerModal } from '../components/QrScannerModal';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { db } from '../lib/firebase';
import {
  completePosCheckout,
  createLoyaltyCard,
  createRestockRequest,
  type PosCheckoutResult,
} from '../lib/pharmacyService';
import {
  calculateLoyaltyPoints,
  DRUG_CLASSIFICATIONS,
  formatCurrency,
  formatPoints,
  getDaysUntilExpiry,
  isExpired,
  PAYMENT_METHODS,
} from '../lib/validation';
import type { LoyaltyCard, Medication, PaymentMethod } from '../types/pharmacy';

interface CartLine {
  medication: Medication;
  qty: number;
}

export function PosCheckoutPage() {
  const { authReady, firebaseUser, profile, effectiveRole, isAdmin } = useAuth();
  const { medications, loading } = useInventory();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [clsFilter, setClsFilter] = useState('All');
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [customerRef, setCustomerRef] = useState('Walk-in Customer');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [mySalesCount, setMySalesCount] = useState(0);
  const [loyaltyCards, setLoyaltyCards] = useState<LoyaltyCard[]>([]);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [calcAmountInput, setCalcAmountInput] = useState('');
  const [redeemPointsInput, setRedeemPointsInput] = useState(0);

  const [showScannerModal, setShowScannerModal] = useState(false);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [previewNewCard, setPreviewNewCard] = useState<LoyaltyCard | null>(null);

  const [submitting, setSubmitting] = useState(false);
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

  const selectedCard = useMemo(
    () => loyaltyCards.find((c) => c.id === selectedCardId) ?? null,
    [loyaltyCards, selectedCardId]
  );

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return medications.filter((m) => {
      const cls = m.classification || 'Branded (Rx)';
      if (clsFilter !== 'All' && cls !== clsFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.genericName.toLowerCase().includes(q) ||
        m.ndcCode.toLowerCase().includes(q) ||
        m.batchNumber.toLowerCase().includes(q)
      );
    });
  }, [medications, search, clsFilter]);

  const cartItems = useMemo(() => Object.values(cart), [cart]);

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

  function addToCart(med: Medication) {
    setErrorMsg(null);
    setLastCheckout(null);
    if (med.quantity <= 0 || isExpired(med.expiryDate)) return;
    setCart((prev) => {
      const existing = prev[med.id];
      const nextQty = existing ? Math.min(med.quantity, existing.qty + 1) : 1;
      return {
        ...prev,
        [med.id]: { medication: med, qty: nextQty },
      };
    });
  }

  function updateCartQty(medId: string, qty: number) {
    setCart((prev) => {
      const line = prev[medId];
      if (!line) return prev;
      if (qty <= 0) {
        const copy = { ...prev };
        delete copy[medId];
        return copy;
      }
      return {
        ...prev,
        [medId]: {
          ...line,
          qty: Math.min(line.medication.quantity, qty),
        },
      };
    });
  }

  async function handleCheckout() {
    if (!uid || cartItems.length === 0) return;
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
      });
      setCart({});
      setCustomerRef('Walk-in Customer');
      setSelectedCardId(null);
      setMemberSearch('');
      setRedeemPointsInput(0);
      setLastCheckout(result);
      setViewReceiptModal(result);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to complete checkout.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell breadcrumb="Seller Panel / POS Checkout">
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

      {errorMsg && (
        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Catalog Browser */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search medicine, generic, SKU, or batch..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <select
              value={clsFilter}
              onChange={(e) => setClsFilter(e.target.value)}
              aria-label="Filter by product classification"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
            >
              <option value="All">All Classifications</option>
              {DRUG_CLASSIFICATIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-14 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : filteredCatalog.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              {medications.length === 0
                ? 'No formulary items available yet. Ask an Administrator to add stock.'
                : 'No medications match your search.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[640px] overflow-y-auto">
              {filteredCatalog.map((med) => {
                const expired = isExpired(med.expiryDate);
                const days = getDaysUntilExpiry(med.expiryDate);
                const retail = med.retailPrice ?? med.unitCost * 1.5;
                const low = med.quantity <= med.reorderThreshold;

                return (
                  <div
                    key={med.id}
                    className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <DrugThumbnail imageUrl={med.imageUrl} alt={med.name} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm text-slate-900 truncate">
                            {med.name}
                          </span>
                          <span className="text-xs text-slate-500 font-mono">
                            {med.ndcCode}
                          </span>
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
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-sm font-semibold text-slate-900">
                          {formatCurrency(retail)}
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
                        disabled={med.quantity <= 0 || expired}
                        onClick={() => addToCart(med)}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:bg-slate-200 disabled:text-slate-400 transition-colors whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{expired ? 'Expired' : med.quantity <= 0 ? 'Out' : 'Add'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* POS Checkout Basket */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-emerald-700" />
              <h2 className="text-sm font-semibold text-slate-900">Counter Basket</h2>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {cartTotals.units} unit(s)
            </span>
          </div>

          {cartItems.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              Select medications from the catalog to build a dispensing receipt.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
              {cartItems.map(({ medication, qty }) => {
                const retail = medication.retailPrice ?? medication.unitCost * 1.5;
                return (
                  <div
                    key={medication.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <DrugThumbnail
                        imageUrl={medication.imageUrl}
                        alt={medication.name}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {medication.name}
                        </p>
                        <p className="text-xs font-mono text-slate-500 tabular-nums">
                          {formatCurrency(retail)} × {qty}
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
                        max={medication.quantity}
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

            <button
              type="button"
              disabled={cartItems.length === 0 || submitting}
              onClick={() => void handleCheckout()}
              className="w-full py-2.5 px-4 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50 transition-colors"
            >
              {submitting ? 'Processing Checkout...' : 'Complete Checkout & Dispense'}
            </button>
          </div>
        </section>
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
    </AppShell>
  );
}
