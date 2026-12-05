import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Minus,
  PackagePlus,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { RestockRequestModal } from '../components/InventoryModals';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { db } from '../lib/firebase';
import {
  completePosCheckout,
  createRestockRequest,
} from '../lib/pharmacyService';
import {
  DRUG_CLASSIFICATIONS,
  formatCurrency,
  getDaysUntilExpiry,
  isExpired,
  PAYMENT_METHODS,
} from '../lib/validation';
import type { Medication, PaymentMethod } from '../types/pharmacy';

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
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<string | null>(null);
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
    return { units, amount };
  }, [cartItems]);

  function addToCart(med: Medication) {
    setErrorMsg(null);
    setLastReceipt(null);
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
      const receipt = await completePosCheckout({
        items: cartItems,
        customerRef: customerRef.trim() || 'Walk-in Customer',
        paymentMethod,
        sellerUid: uid,
        sellerName: actorName,
        sellerRole: effectiveRole,
      });
      setCart({});
      setCustomerRef('Walk-in Customer');
      setLastReceipt(receipt);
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
            Dispense & POS Checkout
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Verify batch expiration, add medications to the counter basket, and issue shift receipts.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/75 rounded-lg">
          <button
            type="button"
            onClick={() => navigate(adminMode ? '/pos' : '/')}
            className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-white text-slate-900 shadow-xs whitespace-nowrap"
          >
            Dispense & Checkout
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

      {lastReceipt && (
        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Checkout completed. Receipt{' '}
              <strong className="font-mono">{lastReceipt}</strong> recorded to your shift log.
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate('/shift-sales')}
            className="text-xs font-medium text-emerald-800 hover:text-emerald-950 underline underline-offset-4"
          >
            View Shift History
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
            <div className="divide-y divide-slate-200 max-h-[620px] overflow-y-auto">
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
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm text-slate-900 truncate">
                          {med.name}
                        </span>
                        <span className="text-xs text-slate-500 font-mono">
                          {med.ndcCode}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {med.genericName} · {med.classification || 'Branded (Rx)'} ·{' '}
                        <span className={expired ? 'text-red-700 font-medium' : days <= 30 ? 'text-amber-700 font-medium' : ''}>
                          Exp {med.expiryDate}
                        </span>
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
              <h2 className="text-sm font-semibold text-slate-900">
                Counter Basket
              </h2>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {cartTotals.units} unit(s)
            </span>
          </div>

          {cartItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Select medications from the catalog to build a dispensing receipt.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {cartItems.map(({ medication, qty }) => {
                const retail = medication.retailPrice ?? medication.unitCost * 1.5;
                return (
                  <div key={medication.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {medication.name}
                      </p>
                      <p className="text-xs font-mono text-slate-500 tabular-nums">
                        {formatCurrency(retail)} × {qty}
                      </p>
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

          <div className="space-y-3 pt-3 border-t border-slate-200">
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

          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600">Total Amount</span>
              <span className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                {formatCurrency(cartTotals.amount)}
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
    </AppShell>
  );
}
