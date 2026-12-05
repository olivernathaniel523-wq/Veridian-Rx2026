import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useAuth } from './AuthContext';
import { useDrugReferences } from './DrugReferenceContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { isExpired, isExpiringSoon } from '../lib/validation';
import type { DrugReferenceItem } from '../lib/drugReference';
import type { Medication } from '../types/pharmacy';

interface InventoryContextValue {
  medications: Medication[];
  loading: boolean;
  expiredMeds: Medication[];
  expiring30Meds: Medication[];
  lowStockMeds: Medication[];
  alertMeds: Medication[];
  alertSummaryText: string;
}

const InventoryContext = createContext<InventoryContextValue | null>(null);

export function InventoryProvider({ children }: { children: React.ReactNode }) {
  const { authReady, firebaseUser, profile, isAdmin } = useAuth();
  const { references } = useDrugReferences();
  const [rawMedications, setRawMedications] = useState<Medication[]>([]);
  const [loading, setLoading] = useState(true);

  const canSubscribe = Boolean(
    authReady &&
      firebaseUser?.emailVerified &&
      profile &&
      (profile.status === 'active' || isAdmin)
  );

  useEffect(() => {
    if (!canSubscribe) {
      setRawMedications([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const medsQuery = query(
      collection(db, 'medications'),
      orderBy('name', 'asc'),
      limit(500)
    );
    const unsub = onSnapshot(
      medsQuery,
      (snap) => {
        setRawMedications(snap.docs.map((d) => d.data() as Medication));
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'medications');
      }
    );
    return unsub;
  }, [canSubscribe]);

  const medications = useMemo(() => {
    const bySku = new Map<string, DrugReferenceItem>();
    const byName = new Map<string, DrugReferenceItem>();
    for (const refItem of references) {
      if (refItem.skuCode) bySku.set(refItem.skuCode.trim().toLowerCase(), refItem);
      if (refItem.brandName) byName.set(refItem.brandName.trim().toLowerCase(), refItem);
    }

    return rawMedications.map((med) => {
      const refMatch =
        bySku.get(med.ndcCode.trim().toLowerCase()) ||
        byName.get(med.name.trim().toLowerCase());
      if (!refMatch) return med;
      const resolvedImage = refMatch.isCustom
        ? refMatch.imageUrl || ''
        : refMatch.imageUrl || med.imageUrl || '';
      if (resolvedImage === (med.imageUrl || '')) return med;
      return {
        ...med,
        imageUrl: resolvedImage,
      };
    });
  }, [rawMedications, references]);

  const value = useMemo<InventoryContextValue>(() => {
    const expiredMeds = medications.filter((m) => isExpired(m.expiryDate));
    const expiring30Meds = medications.filter(
      (m) => !isExpired(m.expiryDate) && isExpiringSoon(m.expiryDate, 30)
    );
    const lowStockMeds = medications.filter((m) => m.quantity <= m.reorderThreshold);

    const seen = new Set<string>();
    const alertMeds: Medication[] = [];
    for (const m of [...expiredMeds, ...expiring30Meds, ...lowStockMeds]) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        alertMeds.push(m);
      }
    }

    let alertSummaryText = '';
    if (alertMeds.length > 0) {
      const lead = expiredMeds[0] || expiring30Meds[0] || lowStockMeds[0];
      const leadStatus = expiredMeds.includes(lead)
        ? 'has expired'
        : expiring30Meds.includes(lead)
          ? 'is expiring within 30 days'
          : 'is below minimum stock';
      const restCount = alertMeds.length - 1;
      alertSummaryText = `${alertMeds.length} unacknowledged inventory alert(s): ${lead.name} (${lead.batchNumber}) ${leadStatus}${
        restCount > 0 ? ` and ${restCount} more batch warning(s).` : '.'
      }`;
    }

    return {
      medications,
      loading,
      expiredMeds,
      expiring30Meds,
      lowStockMeds,
      alertMeds,
      alertSummaryText,
    };
  }, [medications, loading]);

  return (
    <InventoryContext.Provider value={value}>
      {children}
    </InventoryContext.Provider>
  );
}

export function useInventory() {
  const ctx = useContext(InventoryContext);
  if (!ctx) {
    throw new Error('useInventory must be used inside InventoryProvider');
  }
  return ctx;
}
