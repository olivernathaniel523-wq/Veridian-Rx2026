import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { DrugReferenceItem } from './drugReference';
import { sanitizeDrugImageUrl } from './imageUtils';
import {
  calculateLoyaltyPoints,
  clampText,
  EXPIRY_DATE_PATTERN,
  sanitizeId,
} from './validation';
import type {
  DosageForm,
  DrugClassification,
  LoyaltyCard,
  LoyaltyTier,
  Medication,
  MedicationCategory,
  MovementType,
  PaymentMethod,
  PrescriptionRecord,
  PrescriptionStatus,
  RestockRequest,
  RestockStatus,
  RestockUrgency,
  SaleLineItem,
  SaleReceipt,
  Supplier,
  UserProfile,
  UserRole,
  UserStatus,
} from '../types/pharmacy';

export interface MedicationInput {
  name: string;
  genericName: string;
  ndcCode: string;
  classification: DrugClassification;
  category: MedicationCategory;
  dosageForm: DosageForm;
  manufacturer: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  reorderThreshold: number;
  unit: string;
  unitCost: number;
  retailPrice: number;
  storageLocation: string;
  coldChain: boolean;
  supplierName: string;
  imageUrl?: string;
}

export async function createMedication(
  input: MedicationInput,
  actorUid: string
): Promise<string> {
  const medRef = doc(collection(db, 'medications'));
  const medId = sanitizeId(medRef.id);
  const cleanImageUrl = sanitizeDrugImageUrl(input.imageUrl);
  const payload = {
    id: medId,
    name: clampText(input.name, 120),
    genericName: clampText(input.genericName, 120),
    ndcCode: clampText(input.ndcCode.replace(/[^a-zA-Z0-9-]/g, ''), 32),
    classification: input.classification,
    category: input.category,
    dosageForm: input.dosageForm,
    manufacturer: clampText(input.manufacturer, 80),
    batchNumber: clampText(input.batchNumber, 40),
    expiryDate: clampText(input.expiryDate, 10),
    quantity: Math.max(0, Math.min(1000000, Math.round(input.quantity))),
    reorderThreshold: Math.max(0, Math.min(100000, Math.round(input.reorderThreshold))),
    unit: clampText(input.unit, 24),
    unitCost: Math.max(0, Math.min(100000, Number(input.unitCost.toFixed(2)))),
    retailPrice: Math.max(0, Math.min(100000, Number(input.retailPrice.toFixed(2)))),
    storageLocation: clampText(input.storageLocation, 60),
    coldChain: Boolean(input.coldChain),
    supplierName: clampText(input.supplierName, 80),
    ...(cleanImageUrl ? { imageUrl: cleanImageUrl } : {}),
    updatedBy: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'medications', medId), payload);
    return medId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `medications/${medId}`);
  }
}

export async function updateMedication(
  medId: string,
  input: MedicationInput,
  actorUid: string
): Promise<void> {
  const cleanId = sanitizeId(medId);
  const cleanImageUrl = sanitizeDrugImageUrl(input.imageUrl);
  try {
    await updateDoc(doc(db, 'medications', cleanId), {
      name: clampText(input.name, 120),
      genericName: clampText(input.genericName, 120),
      ndcCode: clampText(input.ndcCode.replace(/[^a-zA-Z0-9-]/g, ''), 32),
      classification: input.classification,
      category: input.category,
      dosageForm: input.dosageForm,
      manufacturer: clampText(input.manufacturer, 80),
      batchNumber: clampText(input.batchNumber, 40),
      expiryDate: clampText(input.expiryDate, 10),
      quantity: Math.max(0, Math.min(1000000, Math.round(input.quantity))),
      reorderThreshold: Math.max(0, Math.min(100000, Math.round(input.reorderThreshold))),
      unit: clampText(input.unit, 24),
      unitCost: Math.max(0, Math.min(100000, Number(input.unitCost.toFixed(2)))),
      retailPrice: Math.max(0, Math.min(100000, Number(input.retailPrice.toFixed(2)))),
      storageLocation: clampText(input.storageLocation, 60),
      coldChain: Boolean(input.coldChain),
      supplierName: clampText(input.supplierName, 80),
      imageUrl: cleanImageUrl,
      updatedBy: actorUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `medications/${cleanId}`);
  }
}

export async function deleteMedication(medId: string): Promise<void> {
  const cleanId = sanitizeId(medId);
  try {
    await deleteDoc(doc(db, 'medications', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `medications/${cleanId}`);
  }
}

export function getUnstockedReferences(
  existingMedications: Medication[],
  references: DrugReferenceItem[]
): DrugReferenceItem[] {
  const existingSkus = new Set(
    existingMedications.map((m) => m.ndcCode.trim().toLowerCase()).filter(Boolean)
  );
  const existingNames = new Set(
    existingMedications.map((m) => m.name.trim().toLowerCase()).filter(Boolean)
  );
  const seenSkus = new Set<string>();
  const seenNames = new Set<string>();

  return references.filter((item) => {
    const skuKey = item.skuCode.trim().toLowerCase();
    const nameKey = item.brandName.trim().toLowerCase();
    if (!skuKey || !nameKey) return false;
    if (existingSkus.has(skuKey) || existingNames.has(nameKey)) return false;
    if (seenSkus.has(skuKey) || seenNames.has(nameKey)) return false;
    seenSkus.add(skuKey);
    seenNames.add(nameKey);
    return true;
  });
}

export async function stockCatalogFromReferences(params: {
  existingMedications: Medication[];
  references: DrugReferenceItem[];
  actorUid: string;
}): Promise<{ addedCount: number }> {
  const { existingMedications, references, actorUid } = params;
  const toAdd = getUnstockedReferences(existingMedications, references);
  if (toAdd.length === 0) {
    return { addedCount: 0 };
  }

  const usedIds = new Set(existingMedications.map((m) => m.id));
  const chunkSize = 200;

  try {
    for (let i = 0; i < toAdd.length; i += chunkSize) {
      const chunk = toAdd.slice(i, i + chunkSize);
      const batch = writeBatch(db);

      chunk.forEach((item, offset) => {
        const idx = i + offset;
        const cleanSku = clampText(item.skuCode.replace(/[^a-zA-Z0-9-]/g, ''), 32);
        let medId = sanitizeId(`med_${cleanSku.toLowerCase()}`);
        if (usedIds.has(medId)) {
          medId = sanitizeId(`med_${cleanSku.toLowerCase()}_${idx}`);
        }
        usedIds.add(medId);

        const strengthText = item.strength.trim();
        const fullGeneric =
          strengthText &&
          !item.genericName.toLowerCase().includes(strengthText.toLowerCase())
            ? `${item.genericName} ${strengthText}`
            : item.genericName;

        const skuSegment = cleanSku.split('-')[1] || 'RX';
        const batchNumber = clampText(
          `B27-${skuSegment}-${String(10 + (idx % 89))}`,
          40
        );

        const totalMonths = 2027 * 12 + 5 + ((idx * 2) % 17);
        const expYear = Math.floor(totalMonths / 12);
        const expMonth = String((totalMonths % 12) + 1).padStart(2, '0');
        const expDay = String(10 + ((idx * 3) % 18)).padStart(2, '0');
        const expiryDate = `${expYear}-${expMonth}-${expDay}`;

        const rawQty =
          Math.max(1, Math.round(item.boxes || 1)) *
          Math.max(1, Math.round(item.banigPerBox || 1)) *
          Math.max(1, Math.round(item.pcsPerBanig || 1));
        const quantity = Math.max(1, Math.min(1000000, rawQty));
        const manufacturer = clampText(
          item.manufacturer && item.manufacturer.trim().length >= 2
            ? item.manufacturer
            : 'McKesson Pharmaceutical',
          80
        );
        const storageLocation = clampText(
          item.shelfLocation && item.shelfLocation.trim().length >= 2
            ? item.shelfLocation
            : 'Bay A-01',
          60
        );
        const cleanImg = sanitizeDrugImageUrl(item.imageUrl);

        batch.set(doc(db, 'medications', medId), {
          id: medId,
          name: clampText(item.brandName, 120),
          genericName: clampText(fullGeneric, 120),
          ndcCode: cleanSku,
          classification: item.classification,
          category: item.category,
          dosageForm: item.dosageForm,
          manufacturer,
          batchNumber,
          expiryDate,
          quantity,
          reorderThreshold: Math.max(
            0,
            Math.min(100000, Math.round(item.reorderThreshold))
          ),
          unit: clampText(item.unit || 'pcs', 24),
          unitCost: Math.max(0, Math.min(100000, Number(item.unitCost.toFixed(2)))),
          retailPrice: Math.max(
            0,
            Math.min(100000, Number(item.retailPrice.toFixed(2)))
          ),
          storageLocation,
          coldChain: Boolean(item.coldChain),
          supplierName: manufacturer,
          ...(cleanImg ? { imageUrl: cleanImg } : {}),
          updatedBy: actorUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      await batch.commit();
    }

    return { addedCount: toAdd.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'medications/catalog-batch');
  }
}

export interface RetailPriceUpdateItem {
  medication: Medication;
  newPrice: number;
}

export async function updateRetailPrices(params: {
  updates: RetailPriceUpdateItem[];
  reason: string;
  syncDrugReference: boolean;
  references: DrugReferenceItem[];
  actorUid: string;
  actorName: string;
}): Promise<{ updatedCount: number; syncedRefCount: number }> {
  const { updates, reason, syncDrugReference, references, actorUid, actorName } = params;
  const cleanActorName = clampText(actorName || 'Administrator', 80);
  const cleanReason = clampText(reason || 'Retail selling price update', 160);

  const validChanges = updates
    .map((entry) => {
      const prevPrice = Number(
        (entry.medication.retailPrice ?? entry.medication.unitCost * 1.5).toFixed(2)
      );
      const nextPrice = Math.max(0, Math.min(100000, Number(entry.newPrice.toFixed(2))));
      return {
        medication: entry.medication,
        previousPrice: prevPrice,
        newPrice: nextPrice,
      };
    })
    .filter((entry) => Number.isFinite(entry.newPrice) && entry.newPrice !== entry.previousPrice);

  if (validChanges.length === 0) {
    return { updatedCount: 0, syncedRefCount: 0 };
  }

  const refBySku = new Map<string, DrugReferenceItem>();
  const refByName = new Map<string, DrugReferenceItem>();
  for (const r of references) {
    if (r.skuCode) refBySku.set(r.skuCode.trim().toLowerCase(), r);
    if (r.brandName) refByName.set(r.brandName.trim().toLowerCase(), r);
  }

  const syncedRefIds = new Set<string>();
  const chunkSize = 110;

  try {
    for (let i = 0; i < validChanges.length; i += chunkSize) {
      const chunk = validChanges.slice(i, i + chunkSize);
      const batch = writeBatch(db);

      for (const item of chunk) {
        const med = item.medication;
        batch.update(doc(db, 'medications', med.id), {
          retailPrice: item.newPrice,
          updatedBy: actorUid,
          updatedAt: serverTimestamp(),
        });

        const pcRef = doc(collection(db, 'priceChanges'));
        const pcId = sanitizeId(pcRef.id);

        let syncedThisItem = false;
        if (syncDrugReference) {
          const matchedRef =
            refBySku.get(med.ndcCode.trim().toLowerCase()) ||
            refByName.get(med.name.trim().toLowerCase());
          if (matchedRef) {
            syncedThisItem = true;
            const refId = sanitizeId(matchedRef.id);
            if (!syncedRefIds.has(refId)) {
              syncedRefIds.add(refId);
              if (matchedRef.isCustom) {
                batch.update(doc(db, 'drugReferences', refId), {
                  retailPrice: item.newPrice,
                  createdBy: actorUid,
                  updatedAt: serverTimestamp(),
                });
              } else {
                const cleanImg = sanitizeDrugImageUrl(matchedRef.imageUrl);
                batch.set(doc(db, 'drugReferences', refId), {
                  id: refId,
                  brandName: clampText(matchedRef.brandName, 120),
                  genericName: clampText(matchedRef.genericName, 120),
                  strength: clampText(matchedRef.strength, 40),
                  skuCode: clampText(matchedRef.skuCode.replace(/[^a-zA-Z0-9-]/g, ''), 32),
                  category: matchedRef.category,
                  classification: matchedRef.classification,
                  dosageForm: matchedRef.dosageForm,
                  manufacturer: clampText(matchedRef.manufacturer, 80),
                  shelfLocation: clampText(matchedRef.shelfLocation || 'Bay A-01', 60),
                  boxes: Math.max(0, Math.min(10000, Math.round(matchedRef.boxes))),
                  banigPerBox: Math.max(1, Math.min(500, Math.round(matchedRef.banigPerBox))),
                  pcsPerBanig: Math.max(1, Math.min(500, Math.round(matchedRef.pcsPerBanig))),
                  unit: clampText(matchedRef.unit || 'pcs', 24),
                  unitCost: Math.max(0, Math.min(100000, Number(matchedRef.unitCost.toFixed(2)))),
                  retailPrice: item.newPrice,
                  reorderThreshold: Math.max(
                    0,
                    Math.min(100000, Math.round(matchedRef.reorderThreshold))
                  ),
                  coldChain: Boolean(matchedRef.coldChain),
                  isVitamin: Boolean(matchedRef.isVitamin),
                  tagsText: clampText(matchedRef.tags.join(', '), 200),
                  ...(cleanImg ? { imageUrl: cleanImg } : {}),
                  createdBy: actorUid,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }
        }

        batch.set(pcRef, {
          id: pcId,
          medicationId: med.id,
          medicationName: clampText(med.name, 120),
          ndcCode: clampText(med.ndcCode, 32),
          batchNumber: clampText(med.batchNumber, 40),
          unitCost: Math.max(0, Math.min(100000, Number(med.unitCost.toFixed(2)))),
          previousPrice: item.previousPrice,
          newPrice: item.newPrice,
          reason: cleanReason,
          syncedReference: syncedThisItem,
          changedByUid: actorUid,
          changedByName: cleanActorName,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
    }

    return {
      updatedCount: validChanges.length,
      syncedRefCount: syncedRefIds.size,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'medications/retail-pricing');
  }
}

export async function recordStockMovement(params: {
  medication: Medication;
  type: MovementType;
  quantityChange: number;
  referenceNote: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
}): Promise<void> {
  const {
    medication,
    type,
    quantityChange,
    referenceNote,
    actorUid,
    actorName,
    actorRole,
  } = params;

  const delta =
    type === 'dispense' || type === 'write_off'
      ? -Math.abs(Math.round(quantityChange))
      : type === 'restock'
        ? Math.abs(Math.round(quantityChange))
        : Math.round(quantityChange);

  if (delta === 0) {
    throw new Error('Quantity change must be non-zero.');
  }

  const nextQty = medication.quantity + delta;
  if (nextQty < 0) {
    throw new Error(`Insufficient stock. Only ${medication.quantity} ${medication.unit} available.`);
  }

  const movementRef = doc(collection(db, 'stockMovements'));
  const movementId = sanitizeId(movementRef.id);
  const medRef = doc(db, 'medications', medication.id);

  const batch = writeBatch(db);
  batch.update(medRef, {
    quantity: nextQty,
    updatedBy: actorUid,
    updatedAt: serverTimestamp(),
  });
  batch.set(movementRef, {
    id: movementId,
    medicationId: medication.id,
    medicationName: clampText(medication.name, 120),
    ndcCode: clampText(medication.ndcCode, 32),
    type,
    quantityDelta: delta,
    previousQuantity: medication.quantity,
    newQuantity: nextQty,
    referenceNote: clampText(referenceNote, 200),
    performedByUid: actorUid,
    performedByName: clampText(actorName, 80),
    performedByRole: actorRole,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `medications/${medication.id}`);
  }
}

export interface PosCheckoutResult {
  receiptNumber: string;
  netAmount: number;
  pointsEarned: number;
  pointsRedeemed: number;
  receipt: SaleReceipt;
  checkedOutAtIso: string;
}

export async function completePosCheckout(params: {
  items: Array<{ medication: Medication; qty: number }>;
  customerRef: string;
  paymentMethod: PaymentMethod;
  sellerUid: string;
  sellerName: string;
  sellerRole: UserRole;
  loyaltyCard?: LoyaltyCard | null;
  redeemPoints?: number;
  prescription?: PrescriptionRecord | null;
}): Promise<PosCheckoutResult> {
  const {
    items,
    customerRef,
    paymentMethod,
    sellerUid,
    sellerName,
    sellerRole,
    loyaltyCard,
    redeemPoints = 0,
    prescription,
  } = params;
  if (items.length === 0) {
    throw new Error('Add at least one medication to complete checkout.');
  }
  if (loyaltyCard && loyaltyCard.status !== 'active') {
    throw new Error('Selected loyalty card is inactive and cannot earn or redeem points.');
  }
  if (prescription && prescription.status !== 'verified') {
    throw new Error(`Prescription ${prescription.rxNumber} must be verified by an Administrator before dispensing.`);
  }

  const now = new Date();
  const mmdd = `${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const randomSuffix = String(Math.floor(10000 + Math.random() * 90000));
  const receiptNumber = `VRX-${mmdd}-${randomSuffix}`;

  const saleRef = doc(collection(db, 'sales'));
  const saleId = sanitizeId(saleRef.id);

  let totalUnits = 0;
  let grossAmount = 0;
  let totalCost = 0;
  const summaryParts: string[] = [];
  const lineItems: SaleLineItem[] = [];

  const batch = writeBatch(db);

  for (const item of items) {
    const qty = Math.max(1, Math.round(item.qty));
    if (qty > item.medication.quantity) {
      throw new Error(
        `Insufficient stock for ${item.medication.name} (${item.medication.quantity} left).`
      );
    }

    const nextQty = item.medication.quantity - qty;
    const retail = Number((item.medication.retailPrice ?? item.medication.unitCost * 1.4).toFixed(2));
    const lineTotal = Number((qty * retail).toFixed(2));
    totalUnits += qty;
    grossAmount += lineTotal;
    totalCost += qty * item.medication.unitCost;
    summaryParts.push(`${item.medication.name} x${qty}`);
    lineItems.push({
      name: clampText(item.medication.name, 80),
      ndcCode: clampText(item.medication.ndcCode, 32),
      qty,
      unitPrice: retail,
      lineTotal,
    });

    batch.update(doc(db, 'medications', item.medication.id), {
      quantity: nextQty,
      updatedBy: sellerUid,
      updatedAt: serverTimestamp(),
    });

    const movRef = doc(collection(db, 'stockMovements'));
    const movId = sanitizeId(movRef.id);
    batch.set(movRef, {
      id: movId,
      medicationId: item.medication.id,
      medicationName: clampText(item.medication.name, 120),
      ndcCode: clampText(item.medication.ndcCode, 32),
      type: 'dispense',
      quantityDelta: -qty,
      previousQuantity: item.medication.quantity,
      newQuantity: nextQty,
      referenceNote: clampText(
        `${receiptNumber} · ${loyaltyCard ? loyaltyCard.fullName : customerRef}`,
        200
      ),
      performedByUid: sellerUid,
      performedByName: clampText(sellerName, 80),
      performedByRole: sellerRole,
      createdAt: serverTimestamp(),
    });
  }

  const subtotalAmount = Number(grossAmount.toFixed(2));
  const maxRedeemable = loyaltyCard
    ? Number(Math.min(loyaltyCard.pointsBalance, subtotalAmount).toFixed(2))
    : 0;
  const safePointsRedeemed = loyaltyCard
    ? Number(Math.max(0, Math.min(Number(redeemPoints) || 0, maxRedeemable)).toFixed(2))
    : 0;
  const netAmount = Number(Math.max(0, subtotalAmount - safePointsRedeemed).toFixed(2));
  const pointsEarned = loyaltyCard ? calculateLoyaltyPoints(netAmount) : 0;

  if (loyaltyCard) {
    const nextBalance = Number(
      Math.max(
        0,
        Math.min(1_000_000, loyaltyCard.pointsBalance - safePointsRedeemed + pointsEarned)
      ).toFixed(2)
    );
    batch.update(doc(db, 'loyaltyCards', loyaltyCard.id), {
      pointsBalance: nextBalance,
      lifetimeSpend: Number((loyaltyCard.lifetimeSpend + netAmount).toFixed(2)),
      lifetimePointsEarned: Number((loyaltyCard.lifetimePointsEarned + pointsEarned).toFixed(2)),
      updatedAt: serverTimestamp(),
    });
  }

  if (prescription) {
    batch.update(doc(db, 'prescriptions', prescription.id), {
      status: 'dispensed',
      updatedAt: serverTimestamp(),
    });
  }

  const resolvedCustomerRef = loyaltyCard
    ? clampText(`${loyaltyCard.fullName} (${loyaltyCard.cardNumber})`, 120)
    : prescription && (!customerRef || customerRef.trim() === 'Walk-in Customer')
      ? clampText(`${prescription.patientName} (${prescription.rxNumber})`, 120)
      : clampText(customerRef || 'Walk-in Customer', 120);

  let serializedLines = JSON.stringify(lineItems);
  if (serializedLines.length > 8000) {
    serializedLines = JSON.stringify(lineItems.slice(0, 40));
  }

  const saleBase = {
    id: saleId,
    receiptNumber,
    customerRef: resolvedCustomerRef,
    paymentMethod,
    totalUnits,
    totalAmount: netAmount,
    totalCost: Number(totalCost.toFixed(2)),
    subtotalAmount,
    lineItemsJson: serializedLines,
    itemSummary: clampText(summaryParts.join(', '), 240),
    status: 'Completed' as const,
    sellerUid,
    sellerName: clampText(sellerName, 80),
    sellerRole,
    ...(loyaltyCard
      ? {
          loyaltyCardId: loyaltyCard.id,
          loyaltyCardNumber: loyaltyCard.cardNumber,
          pointsEarned,
          pointsRedeemed: safePointsRedeemed,
        }
      : {}),
    ...(prescription
      ? {
          prescriptionId: prescription.id,
          rxNumber: prescription.rxNumber,
        }
      : {}),
  };

  batch.set(saleRef, {
    ...saleBase,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      receiptNumber,
      netAmount,
      pointsEarned,
      pointsRedeemed: safePointsRedeemed,
      receipt: saleBase,
      checkedOutAtIso: now.toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `sales/${saleId}`);
  }
}

export interface LoyaltyCardInput {
  fullName: string;
  mobileNumber: string;
  email: string;
  address: string;
  birthdate: string;
  tier: LoyaltyTier;
}

export async function createLoyaltyCard(
  input: LoyaltyCardInput,
  actorUid: string,
  actorName: string
): Promise<LoyaltyCard> {
  const fullName = clampText(input.fullName, 100);
  const mobileNumber = clampText(input.mobileNumber, 24);
  const address = clampText(input.address, 200);
  const email = clampText(input.email, 160);
  const birthdate = input.birthdate.trim();

  if (fullName.length < 2) {
    throw new Error('Customer full name must be at least 2 characters.');
  }
  if (mobileNumber.length < 6) {
    throw new Error('Enter a valid customer mobile number (at least 6 digits).');
  }
  if (address.length < 4) {
    throw new Error('Enter the customer residential address (at least 4 characters).');
  }
  if (birthdate && !EXPIRY_DATE_PATTERN.test(birthdate)) {
    throw new Error('Birthdate must use YYYY-MM-DD format.');
  }

  const cardRef = doc(collection(db, 'loyaltyCards'));
  const cardId = sanitizeId(cardRef.id);
  const suffix = String(Math.floor(100000 + Math.random() * 900000));
  const cardNumber = `VRX-MEM-${suffix}`;

  const payload = {
    id: cardId,
    cardNumber,
    fullName,
    mobileNumber,
    email,
    address,
    birthdate,
    tier: input.tier,
    pointsBalance: 0,
    lifetimeSpend: 0,
    lifetimePointsEarned: 0,
    status: 'active' as const,
    issuedByUid: actorUid,
    issuedByName: clampText(actorName || 'Pharmacy Staff', 80),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(cardRef, payload);
    return {
      ...payload,
      createdAt: undefined,
      updatedAt: undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `loyaltyCards/${cardId}`);
  }
}

export async function updateLoyaltyCardDetails(
  cardId: string,
  input: LoyaltyCardInput & { status: 'active' | 'inactive' }
): Promise<void> {
  const cleanId = sanitizeId(cardId);
  const birthdate = input.birthdate.trim();
  if (birthdate && !EXPIRY_DATE_PATTERN.test(birthdate)) {
    throw new Error('Birthdate must use YYYY-MM-DD format.');
  }
  try {
    await updateDoc(doc(db, 'loyaltyCards', cleanId), {
      fullName: clampText(input.fullName, 100),
      mobileNumber: clampText(input.mobileNumber, 24),
      email: clampText(input.email, 160),
      address: clampText(input.address, 200),
      birthdate,
      tier: input.tier,
      status: input.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `loyaltyCards/${cleanId}`);
  }
}

export async function toggleLoyaltyCardStatus(card: LoyaltyCard): Promise<void> {
  const nextStatus = card.status === 'active' ? 'inactive' : 'active';
  try {
    await updateDoc(doc(db, 'loyaltyCards', card.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `loyaltyCards/${card.id}`);
  }
}

export interface PrescriptionInput {
  rxNumber: string;
  patientName: string;
  patientAgeOrDob: string;
  prescriberName: string;
  prcLicenseNo: string;
  clinicOrHospital: string;
  prescribedDate: string;
  medicationSummary: string;
  linkedMedicationId: string;
  rxImageUrl?: string;
  notes: string;
}

export async function createPrescription(params: {
  input: PrescriptionInput;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  autoVerify?: boolean;
}): Promise<PrescriptionRecord> {
  const { input, actorUid, actorName, actorRole, autoVerify = false } = params;
  const rxNumber = clampText(input.rxNumber, 40);
  const patientName = clampText(input.patientName, 100);
  const patientAgeOrDob = clampText(input.patientAgeOrDob, 30);
  const prescriberName = clampText(input.prescriberName, 100);
  const prcLicenseNo = clampText(input.prcLicenseNo, 40);
  const clinicOrHospital = clampText(input.clinicOrHospital, 120);
  const prescribedDate = clampText(input.prescribedDate, 10);
  const medicationSummary = clampText(input.medicationSummary, 240);
  const linkedMedicationId = input.linkedMedicationId
    ? sanitizeId(input.linkedMedicationId)
    : '';
  const notes = clampText(input.notes, 240);
  const cleanImageUrl = sanitizeDrugImageUrl(input.rxImageUrl);

  if (rxNumber.length < 3) {
    throw new Error('Rx Number must be at least 3 characters.');
  }
  if (patientName.length < 2) {
    throw new Error('Patient name must be at least 2 characters.');
  }
  if (prescriberName.length < 2) {
    throw new Error('Prescriber (Doctor) name must be at least 2 characters.');
  }
  if (prcLicenseNo.length < 3) {
    throw new Error('PRC / PTR License number must be at least 3 characters.');
  }
  if (!EXPIRY_DATE_PATTERN.test(prescribedDate)) {
    throw new Error('Prescribed date must use YYYY-MM-DD format.');
  }
  if (medicationSummary.length < 2) {
    throw new Error('Prescribed medication & dosage summary is required.');
  }

  const rxRef = doc(collection(db, 'prescriptions'));
  const rxId = sanitizeId(rxRef.id);
  const isVerifiedNow = actorRole === 'admin' && autoVerify;
  const cleanActorName = clampText(actorName || 'Pharmacy Staff', 80);

  const payload = {
    id: rxId,
    rxNumber,
    patientName,
    patientAgeOrDob,
    prescriberName,
    prcLicenseNo,
    clinicOrHospital,
    prescribedDate,
    medicationSummary,
    linkedMedicationId,
    ...(cleanImageUrl ? { rxImageUrl: cleanImageUrl } : {}),
    notes,
    status: (isVerifiedNow ? 'verified' : 'pending') as PrescriptionStatus,
    submittedByUid: actorUid,
    submittedByName: cleanActorName,
    submittedByRole: actorRole,
    verifiedByUid: isVerifiedNow ? actorUid : '',
    verifiedByName: isVerifiedNow ? cleanActorName : '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(rxRef, payload);
    return {
      ...payload,
      createdAt: undefined,
      updatedAt: undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `prescriptions/${rxId}`);
  }
}

export async function reviewPrescription(params: {
  prescription: PrescriptionRecord;
  status: PrescriptionStatus;
  reviewerUid: string;
  reviewerName: string;
  notes?: string;
}): Promise<void> {
  const cleanId = sanitizeId(params.prescription.id);
  try {
    await updateDoc(doc(db, 'prescriptions', cleanId), {
      status: params.status,
      verifiedByUid: params.status === 'pending' ? '' : params.reviewerUid,
      verifiedByName:
        params.status === 'pending'
          ? ''
          : clampText(params.reviewerName || 'Lead Pharmacist', 80),
      notes: clampText(params.notes ?? params.prescription.notes, 240),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `prescriptions/${cleanId}`);
  }
}

export async function deletePrescription(rxId: string): Promise<void> {
  const cleanId = sanitizeId(rxId);
  try {
    await deleteDoc(doc(db, 'prescriptions', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `prescriptions/${cleanId}`);
  }
}

export async function createRestockRequest(params: {
  medication: Medication;
  requestedQuantity: number;
  urgency: RestockUrgency;
  notes: string;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const reqRef = doc(collection(db, 'restockRequests'));
  const reqId = sanitizeId(reqRef.id);
  try {
    await setDoc(reqRef, {
      id: reqId,
      medicationId: params.medication.id,
      medicationName: clampText(params.medication.name, 120),
      ndcCode: clampText(params.medication.ndcCode, 32),
      requestedQuantity: Math.max(1, Math.min(100000, Math.round(params.requestedQuantity))),
      urgency: params.urgency,
      notes: clampText(params.notes, 240),
      status: 'pending',
      requestedByUid: params.actorUid,
      requestedByName: clampText(params.actorName, 80),
      reviewedByUid: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `restockRequests/${reqId}`);
  }
}

export interface BulkRestockItem {
  medication: Medication;
  quantityToAdd: number;
}

export async function createBulkRestockRequests(params: {
  items: BulkRestockItem[];
  urgency: RestockUrgency;
  notes: string;
  actorUid: string;
  actorName: string;
}): Promise<{ count: number }> {
  const { items, urgency, notes, actorUid, actorName } = params;
  const valid = items.filter((item) => Math.round(item.quantityToAdd) > 0);
  if (valid.length === 0) {
    throw new Error('Select at least one product with a quantity greater than 0.');
  }

  const cleanActorName = clampText(actorName || 'Pharmacy Staff', 80);
  const cleanNotes = clampText(notes || 'Multi-product shelf replenishment request', 240);
  const chunkSize = 250;

  try {
    for (let i = 0; i < valid.length; i += chunkSize) {
      const chunk = valid.slice(i, i + chunkSize);
      const batch = writeBatch(db);

      for (const entry of chunk) {
        const reqRef = doc(collection(db, 'restockRequests'));
        const reqId = sanitizeId(reqRef.id);
        const qty = Math.max(1, Math.min(100000, Math.round(entry.quantityToAdd)));
        batch.set(reqRef, {
          id: reqId,
          medicationId: entry.medication.id,
          medicationName: clampText(entry.medication.name, 120),
          ndcCode: clampText(entry.medication.ndcCode, 32),
          requestedQuantity: qty,
          urgency,
          notes: cleanNotes,
          status: 'pending',
          requestedByUid: actorUid,
          requestedByName: cleanActorName,
          reviewedByUid: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
    }

    return { count: valid.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'restockRequests/bulk');
  }
}

export async function recordBulkRestock(params: {
  items: BulkRestockItem[];
  referenceNote: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
}): Promise<{ updatedCount: number; totalUnitsAdded: number }> {
  const { items, referenceNote, actorUid, actorName, actorRole } = params;
  const valid = items.filter((item) => Math.round(item.quantityToAdd) > 0);
  if (valid.length === 0) {
    throw new Error('Select at least one product with a quantity greater than 0.');
  }

  const cleanActorName = clampText(actorName || 'Administrator', 80);
  const cleanNote = clampText(
    referenceNote || 'Bulk shelf stock replenishment',
    200
  );
  const chunkSize = 150;
  let totalUnitsAdded = 0;

  try {
    for (let i = 0; i < valid.length; i += chunkSize) {
      const chunk = valid.slice(i, i + chunkSize);
      const batch = writeBatch(db);

      for (const entry of chunk) {
        const delta = Math.max(1, Math.min(100000, Math.round(entry.quantityToAdd)));
        const nextQty = Math.min(1000000, entry.medication.quantity + delta);
        const appliedDelta = nextQty - entry.medication.quantity;
        if (appliedDelta <= 0) continue;

        totalUnitsAdded += appliedDelta;
        const medRef = doc(db, 'medications', entry.medication.id);
        batch.update(medRef, {
          quantity: nextQty,
          updatedBy: actorUid,
          updatedAt: serverTimestamp(),
        });

        const movementRef = doc(collection(db, 'stockMovements'));
        const movementId = sanitizeId(movementRef.id);
        batch.set(movementRef, {
          id: movementId,
          medicationId: entry.medication.id,
          medicationName: clampText(entry.medication.name, 120),
          ndcCode: clampText(entry.medication.ndcCode, 32),
          type: 'restock',
          quantityDelta: appliedDelta,
          previousQuantity: entry.medication.quantity,
          newQuantity: nextQty,
          referenceNote: cleanNote,
          performedByUid: actorUid,
          performedByName: cleanActorName,
          performedByRole: actorRole,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
    }

    return { updatedCount: valid.length, totalUnitsAdded };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'medications/bulk-restock');
  }
}

export async function updateRestockRequestStatus(params: {
  request: RestockRequest;
  status: RestockStatus;
  reviewerUid: string;
  reviewerName?: string;
  notes?: string;
}): Promise<void> {
  const cleanId = sanitizeId(params.request.id);
  try {
    if (params.status === 'fulfilled') {
      const medRef = doc(db, 'medications', params.request.medicationId);
      const medSnap = await getDoc(medRef);
      const batch = writeBatch(db);

      batch.update(doc(db, 'restockRequests', cleanId), {
        status: 'fulfilled',
        reviewedByUid: params.reviewerUid,
        notes: clampText(params.notes ?? params.request.notes, 240),
        updatedAt: serverTimestamp(),
      });

      if (medSnap.exists()) {
        const med = medSnap.data() as Medication;
        const delta = Math.max(
          1,
          Math.min(100000, Math.round(params.request.requestedQuantity))
        );
        const nextQty = Math.min(1000000, med.quantity + delta);
        const appliedDelta = nextQty - med.quantity;

        if (appliedDelta > 0) {
          batch.update(medRef, {
            quantity: nextQty,
            updatedBy: params.reviewerUid,
            updatedAt: serverTimestamp(),
          });

          const movRef = doc(collection(db, 'stockMovements'));
          const movId = sanitizeId(movRef.id);
          batch.set(movRef, {
            id: movId,
            medicationId: med.id,
            medicationName: clampText(med.name, 120),
            ndcCode: clampText(med.ndcCode, 32),
            type: 'restock',
            quantityDelta: appliedDelta,
            previousQuantity: med.quantity,
            newQuantity: nextQty,
            referenceNote: clampText(
              `Fulfilled restock request (${params.request.requestedByName})`,
              200
            ),
            performedByUid: params.reviewerUid,
            performedByName: clampText(params.reviewerName || 'Administrator', 80),
            performedByRole: 'admin',
            createdAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
      return;
    }

    await updateDoc(doc(db, 'restockRequests', cleanId), {
      status: params.status,
      reviewedByUid: params.reviewerUid,
      notes: clampText(params.notes ?? params.request.notes, 240),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `restockRequests/${cleanId}`);
  }
}

export async function createSupplier(input: {
  name: string;
  licenseId: string;
  contactEmail: string;
  leadTimeDays: number;
  coldChainCertified: boolean;
}): Promise<void> {
  const ref = doc(collection(db, 'suppliers'));
  const id = sanitizeId(ref.id);
  try {
    await setDoc(ref, {
      id,
      name: clampText(input.name, 80),
      licenseId: clampText(input.licenseId, 40),
      contactEmail: clampText(input.contactEmail, 160),
      leadTimeDays: Math.max(0, Math.min(90, Math.round(input.leadTimeDays))),
      coldChainCertified: Boolean(input.coldChainCertified),
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `suppliers/${id}`);
  }
}

export async function toggleSupplierStatus(supplier: Supplier): Promise<void> {
  const nextStatus = supplier.status === 'active' ? 'inactive' : 'active';
  try {
    await updateDoc(doc(db, 'suppliers', supplier.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `suppliers/${supplier.id}`);
  }
}

export async function updateUserAccess(params: {
  targetUser: UserProfile;
  role: UserRole;
  status: UserStatus;
  adminUid: string;
}): Promise<void> {
  const { targetUser, role, status, adminUid } = params;
  const userRef = doc(db, 'users', targetUser.uid);
  const adminGrantRef = doc(db, 'admins', targetUser.uid);

  const batch = writeBatch(db);
  batch.update(userRef, {
    role,
    status,
    updatedAt: serverTimestamp(),
  });

  if (role === 'admin' && status === 'active') {
    batch.set(adminGrantRef, {
      uid: targetUser.uid,
      email: targetUser.email,
      grantedBy: adminUid,
      createdAt: serverTimestamp(),
    });
  } else if (targetUser.uid !== adminUid) {
    batch.delete(adminGrantRef);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function seedSampleFormulary(actorUid: string): Promise<void> {
  const batch = writeBatch(db);

  const sampleSuppliers = [
    {
      id: 'sup_mckesson_rx',
      name: 'McKesson Pharmaceutical',
      licenseId: 'VAWD-88412',
      contactEmail: 'orders@mckesson-clinical.example',
      leadTimeDays: 2,
      coldChainCertified: true,
      status: 'active',
    },
    {
      id: 'sup_cardinal_health',
      name: 'Cardinal Health Logistics',
      licenseId: 'VAWD-54901',
      contactEmail: 'supply@cardinal-rx.example',
      leadTimeDays: 3,
      coldChainCertified: true,
      status: 'active',
    },
    {
      id: 'sup_amerisource_gen',
      name: 'Cencora Clinical Supply',
      licenseId: 'VAWD-71209',
      contactEmail: 'dispatch@cencora-supply.example',
      leadTimeDays: 4,
      coldChainCertified: false,
      status: 'active',
    },
  ];

  for (const sup of sampleSuppliers) {
    batch.set(doc(db, 'suppliers', sup.id), {
      ...sup,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const sampleMeds: Array<Omit<Medication, 'createdAt' | 'updatedAt'>> = [
    {
      id: 'med_advil_relief',
      name: 'Advil Relief 400mg',
      genericName: 'Ibuprofen 400 mg',
      ndcCode: 'OTC-IBU-400',
      classification: 'Over-the-Counter (OTC)',
      category: 'Analgesics',
      dosageForm: 'Tablet',
      manufacturer: 'Haleon Consumer',
      batchNumber: 'B26-IBU-81',
      expiryDate: '2027-10-20',
      quantity: 329,
      reorderThreshold: 60,
      unit: 'pcs',
      unitCost: 2.1,
      retailPrice: 7.4,
      storageLocation: 'OTC C-01',
      coldChain: false,
      supplierName: 'McKesson Pharmaceutical',
      updatedBy: actorUid,
    },
    {
      id: 'med_amoxicillin_500',
      name: 'Amoxicillin Trihydrate 500mg',
      genericName: 'Amoxicillin 500 mg',
      ndcCode: 'RX-AMX-500',
      classification: 'Branded (Rx)',
      category: 'Antibiotics',
      dosageForm: 'Capsule',
      manufacturer: 'Sandoz Pharmaceuticals',
      batchNumber: 'B26-AMX-09',
      expiryDate: '2026-12-15',
      quantity: 147,
      reorderThreshold: 40,
      unit: 'pcs',
      unitCost: 4.2,
      retailPrice: 12.5,
      storageLocation: 'Bay A-02',
      coldChain: false,
      supplierName: 'McKesson Pharmaceutical',
      updatedBy: actorUid,
    },
    {
      id: 'med_calpol_susp',
      name: 'Calpol Pediatric Suspension',
      genericName: 'Acetaminophen 120 mg/5mL',
      ndcCode: 'OTC-PAR-120',
      classification: 'Over-the-Counter (OTC)',
      category: 'Analgesics',
      dosageForm: 'Oral Solution',
      manufacturer: 'GSK Consumer',
      batchNumber: 'B26-CAL-55',
      expiryDate: '2027-01-01',
      quantity: 63,
      reorderThreshold: 20,
      unit: 'pcs',
      unitCost: 3.4,
      retailPrice: 9.2,
      storageLocation: 'OTC D-04',
      coldChain: false,
      supplierName: 'Cardinal Health Logistics',
      updatedBy: actorUid,
    },
    {
      id: 'med_cortaid_cream',
      name: 'Cortaid Topical Cream',
      genericName: 'Hydrocortisone 1% w/w',
      ndcCode: 'OTC-HYD-001',
      classification: 'Over-the-Counter (OTC)',
      category: 'Dermatology',
      dosageForm: 'Topical',
      manufacturer: 'Bayer HealthCare',
      batchNumber: 'B26-HYD-11',
      expiryDate: '2027-06-12',
      quantity: 6,
      reorderThreshold: 15,
      unit: 'pcs',
      unitCost: 3.0,
      retailPrice: 8.75,
      storageLocation: 'OTC E-02',
      coldChain: false,
      supplierName: 'Cencora Clinical Supply',
      updatedBy: actorUid,
    },
    {
      id: 'med_zithromax_zpak',
      name: 'Zithromax Z-Pak 250mg',
      genericName: 'Azithromycin 250 mg',
      ndcCode: 'RX-AZM-250',
      classification: 'Branded (Rx)',
      category: 'Antibiotics',
      dosageForm: 'Tablet',
      manufacturer: 'Pfizer Clinical',
      batchNumber: 'B25-AZM-04',
      expiryDate: '2026-11-28',
      quantity: 12,
      reorderThreshold: 25,
      unit: 'pcs',
      unitCost: 6.5,
      retailPrice: 18.0,
      storageLocation: 'Bay A-07',
      coldChain: false,
      supplierName: 'McKesson Pharmaceutical',
      updatedBy: actorUid,
    },
    {
      id: 'med_insulin_glargine',
      name: 'Insulin Glargine 100 U/mL',
      genericName: 'Insulin Glargine',
      ndcCode: 'RX-INS-100',
      classification: 'Branded (Rx)',
      category: 'Endocrine',
      dosageForm: 'Injectable Vial',
      manufacturer: 'Sanofi Aventis',
      batchNumber: 'B26-INS-19',
      expiryDate: '2027-03-14',
      quantity: 24,
      reorderThreshold: 30,
      unit: 'vials',
      unitCost: 38.5,
      retailPrice: 74.0,
      storageLocation: 'Cold Vault 2-8C',
      coldChain: true,
      supplierName: 'Cardinal Health Logistics',
      updatedBy: actorUid,
    },
    {
      id: 'med_atorvastatin_20',
      name: 'Atorvastatin Calcium 20mg',
      genericName: 'Atorvastatin 20 mg',
      ndcCode: 'RX-ATV-020',
      classification: 'Branded (Rx)',
      category: 'Cardiovascular',
      dosageForm: 'Tablet',
      manufacturer: 'Viatris Inc.',
      batchNumber: 'B26-ATV-32',
      expiryDate: '2028-02-20',
      quantity: 480,
      reorderThreshold: 120,
      unit: 'pcs',
      unitCost: 1.8,
      retailPrice: 6.5,
      storageLocation: 'Bay B-11',
      coldChain: false,
      supplierName: 'McKesson Pharmaceutical',
      updatedBy: actorUid,
    },
    {
      id: 'med_albuterol_hfa',
      name: 'Albuterol Sulfate HFA 90mcg',
      genericName: 'Albuterol Sulfate',
      ndcCode: 'RX-ALB-090',
      classification: 'Branded (Rx)',
      category: 'Respiratory',
      dosageForm: 'Inhaler',
      manufacturer: 'GSK Consumer',
      batchNumber: 'B26-ALB-08',
      expiryDate: '2027-11-10',
      quantity: 14,
      reorderThreshold: 25,
      unit: 'pcs',
      unitCost: 14.4,
      retailPrice: 36.0,
      storageLocation: 'Bay D-08',
      coldChain: false,
      supplierName: 'Cencora Clinical Supply',
      updatedBy: actorUid,
    },
  ];

  for (const med of sampleMeds) {
    batch.set(doc(db, 'medications', med.id), {
      ...med,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'medications/seed');
  }
}
