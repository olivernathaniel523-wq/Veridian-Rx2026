import { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  Award,
  CheckCircle2,
  CreditCard,
  Pencil,
  Plus,
  QrCode,
  Search,
  UserCheck,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DigitalLoyaltyCardModal } from '../components/LoyaltyCardVisual';
import { LoyaltyRegistrationModal } from '../components/LoyaltyRegistrationModal';
import { QrScannerModal } from '../components/QrScannerModal';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  createLoyaltyCard,
  toggleLoyaltyCardStatus,
  updateLoyaltyCardDetails,
} from '../lib/pharmacyService';
import { formatCurrency, formatPoints } from '../lib/validation';
import type { LoyaltyCard } from '../types/pharmacy';

export function LoyaltyCardsPage() {
  const { authReady, firebaseUser, profile, isAdmin, effectiveRole } = useAuth();
  const [cards, setCards] = useState<LoyaltyCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [showScannerModal, setShowScannerModal] = useState(false);
  const [editTarget, setEditTarget] = useState<LoyaltyCard | null>(null);
  const [viewCard, setViewCard] = useState<LoyaltyCard | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const uid = firebaseUser?.uid;
  const actorName =
    profile?.displayName || firebaseUser?.displayName || firebaseUser?.email || 'Pharmacy Staff';
  const adminAuthorized = isAdmin && effectiveRole === 'admin';

  useEffect(() => {
    if (!authReady || !uid) return;
    setLoading(true);
    const q = query(
      collection(db, 'loyaltyCards'),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setCards(snap.docs.map((d) => d.data() as LoyaltyCard));
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'loyaltyCards');
      }
    );
    return unsub;
  }, [authReady, uid]);

  function notify(msg: string) {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4500);
  }

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.cardNumber.toLowerCase().includes(q) ||
        c.mobileNumber.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
    );
  }, [cards, search]);

  const metrics = useMemo(() => {
    let activeCount = 0;
    let totalPoints = 0;
    let totalSpend = 0;
    for (const c of cards) {
      if (c.status === 'active') activeCount += 1;
      totalPoints += c.pointsBalance;
      totalSpend += c.lifetimeSpend;
    }
    return { activeCount, totalPoints, totalSpend };
  }, [cards]);

  return (
    <AppShell
      breadcrumb={adminAuthorized ? 'Admin Panel / Loyalty Cards' : 'Seller Panel / Loyalty Cards'}
      primaryAction={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowScannerModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
          >
            <QrCode className="w-3.5 h-3.5 text-emerald-700" />
            <span>Scan Card QR</span>
          </button>
          <button
            type="button"
            onClick={() => setShowRegisterModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Register Digital Card</span>
          </button>
        </div>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Customer Loyalty &amp; QR Digital Cards
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Register valued customers with verified details to issue official QR digital cards. Every{' '}
            <span className="font-mono font-medium text-slate-700">₱100.00</span> earns{' '}
            <span className="font-mono font-medium text-emerald-700">1.00 pt</span> (₱50 = 0.50 pts · ₱500 = 5.00 pts / ₱5.00).
          </p>
        </div>
      </div>

      {feedback && (
        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Registered Loyalty Cards</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-2">
            {cards.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {metrics.activeCount} active verified card(s)
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Customer Points Balance</p>
          <p className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums mt-2">
            {formatPoints(metrics.totalPoints)} pts
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Redeemable at ₱1.00 / pt during POS checkout
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Member Spend</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-2">
            {formatCurrency(metrics.totalSpend)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            ₱50 = 0.50 pts · ₱100 = 1.00 pt · ₱500 = ₱5.00
          </p>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search cardholder name, VRX-MEM number, or mobile..."
              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowScannerModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg whitespace-nowrap"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Scan QR to Open Card</span>
          </button>
        </div>

        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filteredCards.length === 0 ? (
          <div className="p-12 text-center">
            <CreditCard className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <p className="text-base font-medium text-slate-900 mb-1">
              {cards.length === 0
                ? 'No registered customer digital cards yet'
                : 'No loyalty card matched your search'}
            </p>
            <p className="text-sm text-slate-500 max-w-md mx-auto mb-5">
              Fill out a customer&apos;s personal details to create their official QR Digital Card so they earn 1.00 pt per ₱100 spent (₱50 = 0.50 pts, ₱500 = ₱5.00).
            </p>
            <button
              type="button"
              onClick={() => setShowRegisterModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>Register First Customer Card</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Cardholder &amp; Contact</th>
                  <th className="py-3 px-4">Card Number &amp; Tier</th>
                  <th className="py-3 px-4 text-right">Points Balance</th>
                  <th className="py-3 px-4 text-right">Lifetime Spend</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredCards.map((card) => (
                  <tr key={card.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span>{card.fullName}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {card.mobileNumber} · {card.address}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-mono text-xs font-semibold text-slate-900">
                        {card.cardNumber}
                      </div>
                      <div className="text-xs text-emerald-700 font-medium mt-0.5">
                        {card.tier}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      <div className="text-sm font-semibold text-emerald-700">
                        {formatPoints(card.pointsBalance)} pts
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {formatPoints(card.lifetimePointsEarned)} earned total
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-sm font-medium text-slate-900 tabular-nums">
                      {formatCurrency(card.lifetimeSpend)}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded border ${
                          card.status === 'active'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {card.status === 'active' ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewCard(card)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md whitespace-nowrap"
                        >
                          <Award className="w-3.5 h-3.5" />
                          <span>Digital Card &amp; QR</span>
                        </button>
                        {adminAuthorized && (
                          <>
                            <button
                              type="button"
                              onClick={() => setEditTarget(card)}
                              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
                              title="Edit customer details"
                              aria-label={`Edit ${card.fullName}`}
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void toggleLoyaltyCardStatus(card).then(() =>
                                  notify(
                                    `${card.fullName}'s card is now ${
                                      card.status === 'active' ? 'inactive' : 'active'
                                    }.`
                                  )
                                )
                              }
                              className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                            >
                              {card.status === 'active' ? 'Deactivate' : 'Activate'}
                            </button>
                          </>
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

      {showRegisterModal && uid && (
        <LoyaltyRegistrationModal
          onClose={() => setShowRegisterModal(false)}
          onSubmit={async (data) => {
            const created = await createLoyaltyCard(data, uid, actorName);
            notify(`Issued digital loyalty card ${created.cardNumber} for ${created.fullName}.`);
            setViewCard(created);
          }}
        />
      )}

      {editTarget && (
        <LoyaltyRegistrationModal
          initial={editTarget}
          onClose={() => setEditTarget(null)}
          onSubmit={async (data) => {
            await updateLoyaltyCardDetails(editTarget.id, data);
            notify(`Updated loyalty card details for ${data.fullName}.`);
          }}
        />
      )}

      {viewCard && (
        <DigitalLoyaltyCardModal
          card={viewCard}
          onClose={() => setViewCard(null)}
        />
      )}

      {showScannerModal && (
        <QrScannerModal
          cards={cards}
          onSelectCard={(card) => setViewCard(card)}
          onClose={() => setShowScannerModal(false)}
        />
      )}
    </AppShell>
  );
}
