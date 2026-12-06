import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from './AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { DRUG_REFERENCE_CATALOG, type DrugReferenceItem } from '../lib/drugReference';
import { sanitizeDrugImageUrl } from '../lib/imageUtils';
import { clampText, sanitizeId } from '../lib/validation';
import type {
  DosageForm,
  DrugClassification,
  MedicationCategory,
} from '../types/pharmacy';

export interface DrugReferenceInput {
  brandName: string;
  genericName: string;
  strength: string;
  skuCode: string;
  category: MedicationCategory;
  classification: DrugClassification;
  dosageForm: DosageForm;
  manufacturer: string;
  shelfLocation: string;
  boxes: number;
  banigPerBox: number;
  pcsPerBanig: number;
  unit: string;
  unitCost: number;
  retailPrice: number;
  reorderThreshold: number;
  coldChain: boolean;
  isVitamin: boolean;
  tagsText: string;
  imageUrl?: string;
}

interface DrugReferenceContextValue {
  references: DrugReferenceItem[];
  customReferences: DrugReferenceItem[];
  loading: boolean;
  addReference: (input: DrugReferenceInput, customId?: string) => Promise<void>;
  updateReference: (id: string, input: DrugReferenceInput) => Promise<void>;
  removeReference: (id: string) => Promise<void>;
}

const DrugReferenceContext = createContext<DrugReferenceContextValue | null>(null);

export function DrugReferenceProvider({ children }: { children: React.ReactNode }) {
  const { authReady, firebaseUser, profile, isAdmin } = useAuth();
  const [customReferences, setCustomReferences] = useState<DrugReferenceItem[]>([]);
  const [loading, setLoading] = useState(true);

  const canRead = Boolean(
    authReady &&
      firebaseUser?.emailVerified &&
      profile &&
      (profile.status === 'active' || isAdmin)
  );

  useEffect(() => {
    if (!canRead) {
      setCustomReferences([]);
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, 'drugReferences'),
      orderBy('brandName', 'asc'),
      limit(1500)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const tagsText = String(data.tagsText ?? '');
          return {
            id: String(data.id ?? d.id),
            brandName: String(data.brandName ?? ''),
            genericName: String(data.genericName ?? ''),
            strength: String(data.strength ?? ''),
            skuCode: String(data.skuCode ?? ''),
            category: data.category as MedicationCategory,
            classification: data.classification as DrugClassification,
            dosageForm: data.dosageForm as DosageForm,
            manufacturer: String(data.manufacturer ?? ''),
            shelfLocation: String(data.shelfLocation ?? 'Bay A-01'),
            boxes: Number(data.boxes ?? 1),
            banigPerBox: Number(data.banigPerBox ?? 10),
            pcsPerBanig: Number(data.pcsPerBanig ?? 10),
            unit: String(data.unit ?? 'pcs'),
            unitCost: Number(data.unitCost ?? 0),
            retailPrice: Number(data.retailPrice ?? 0),
            reorderThreshold: Number(data.reorderThreshold ?? 20),
            coldChain: Boolean(data.coldChain),
            isVitamin: Boolean(data.isVitamin),
            isCustom: true,
            imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : '',
            tags: tagsText
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean),
          } satisfies DrugReferenceItem;
        });
        setCustomReferences(list);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'drugReferences');
      }
    );

    return unsub;
  }, [canRead]);

  const references = useMemo(() => {
    const customIds = new Set(customReferences.map((c) => c.id));
    const customSkus = new Set(customReferences.map((c) => c.skuCode.toLowerCase()));
    const builtIns = DRUG_REFERENCE_CATALOG.filter(
      (item) => !customIds.has(item.id) && !customSkus.has(item.skuCode.toLowerCase())
    );
    return [...customReferences, ...builtIns];
  }, [customReferences]);

  async function syncMedicationImages(
    batch: ReturnType<typeof writeBatch>,
    uid: string,
    skuCode: string,
    brandName: string,
    cleanImageUrl: string
  ) {
    const skuKey = skuCode.trim().toLowerCase();
    const brandKey = brandName.trim().toLowerCase();
    const medsSnap = await getDocs(query(collection(db, 'medications'), limit(1500)));
    for (const medDoc of medsSnap.docs) {
      const data = medDoc.data() as Record<string, unknown>;
      const medSku = String(data.ndcCode ?? '').trim().toLowerCase();
      const medName = String(data.name ?? '').trim().toLowerCase();
      if ((skuKey && medSku === skuKey) || (brandKey && medName === brandKey)) {
        batch.update(medDoc.ref, {
          imageUrl: cleanImageUrl,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      }
    }
  }

  async function addReference(input: DrugReferenceInput, customId?: string) {
    const uid = firebaseUser?.uid;
    if (!uid) throw new Error('Authentication required.');

    const ref = doc(collection(db, 'drugReferences'));
    const refId = sanitizeId(customId || ref.id);
    const cleanImageUrl = sanitizeDrugImageUrl(input.imageUrl);
    const cleanSku = clampText(input.skuCode.replace(/[^a-zA-Z0-9-]/g, ''), 32);
    const cleanBrand = clampText(input.brandName, 120);
    const payload = {
      id: refId,
      brandName: cleanBrand,
      genericName: clampText(input.genericName, 120),
      strength: clampText(input.strength, 40),
      skuCode: cleanSku,
      category: input.category,
      classification: input.classification,
      dosageForm: input.dosageForm,
      manufacturer: clampText(input.manufacturer, 80),
      shelfLocation: clampText(input.shelfLocation, 60),
      boxes: Math.max(0, Math.min(10000, Math.round(input.boxes))),
      banigPerBox: Math.max(1, Math.min(500, Math.round(input.banigPerBox))),
      pcsPerBanig: Math.max(1, Math.min(500, Math.round(input.pcsPerBanig))),
      unit: clampText(input.unit || 'pcs', 24),
      unitCost: Math.max(0, Math.min(100000, Number(input.unitCost.toFixed(2)))),
      retailPrice: Math.max(0, Math.min(100000, Number(input.retailPrice.toFixed(2)))),
      reorderThreshold: Math.max(0, Math.min(100000, Math.round(input.reorderThreshold))),
      coldChain: Boolean(input.coldChain),
      isVitamin: Boolean(input.isVitamin),
      tagsText: clampText(input.tagsText, 200),
      ...(cleanImageUrl ? { imageUrl: cleanImageUrl } : {}),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'drugReferences', refId), payload);
      await syncMedicationImages(batch, uid, cleanSku, cleanBrand, cleanImageUrl);
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `drugReferences/${refId}`);
    }
  }

  async function updateReference(id: string, input: DrugReferenceInput) {
    const uid = firebaseUser?.uid;
    if (!uid) throw new Error('Authentication required.');
    const cleanId = sanitizeId(id);
    const cleanImageUrl = sanitizeDrugImageUrl(input.imageUrl);
    const cleanSku = clampText(input.skuCode.replace(/[^a-zA-Z0-9-]/g, ''), 32);
    const cleanBrand = clampText(input.brandName, 120);

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'drugReferences', cleanId), {
        brandName: cleanBrand,
        genericName: clampText(input.genericName, 120),
        strength: clampText(input.strength, 40),
        skuCode: cleanSku,
        category: input.category,
        classification: input.classification,
        dosageForm: input.dosageForm,
        manufacturer: clampText(input.manufacturer, 80),
        shelfLocation: clampText(input.shelfLocation, 60),
        boxes: Math.max(0, Math.min(10000, Math.round(input.boxes))),
        banigPerBox: Math.max(1, Math.min(500, Math.round(input.banigPerBox))),
        pcsPerBanig: Math.max(1, Math.min(500, Math.round(input.pcsPerBanig))),
        unit: clampText(input.unit || 'pcs', 24),
        unitCost: Math.max(0, Math.min(100000, Number(input.unitCost.toFixed(2)))),
        retailPrice: Math.max(0, Math.min(100000, Number(input.retailPrice.toFixed(2)))),
        reorderThreshold: Math.max(0, Math.min(100000, Math.round(input.reorderThreshold))),
        coldChain: Boolean(input.coldChain),
        isVitamin: Boolean(input.isVitamin),
        tagsText: clampText(input.tagsText, 200),
        imageUrl: cleanImageUrl,
        createdBy: uid,
        updatedAt: serverTimestamp(),
      });
      await syncMedicationImages(batch, uid, cleanSku, cleanBrand, cleanImageUrl);
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `drugReferences/${cleanId}`);
    }
  }

  async function removeReference(id: string) {
    const cleanId = sanitizeId(id);
    try {
      await deleteDoc(doc(db, 'drugReferences', cleanId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `drugReferences/${cleanId}`);
    }
  }

  return (
    <DrugReferenceContext.Provider
      value={{
        references,
        customReferences,
        loading,
        addReference,
        updateReference,
        removeReference,
      }}
    >
      {children}
    </DrugReferenceContext.Provider>
  );
}

export function useDrugReferences() {
  const ctx = useContext(DrugReferenceContext);
  if (!ctx) {
    throw new Error('useDrugReferences must be used inside DrugReferenceProvider');
  }
  return ctx;
}
