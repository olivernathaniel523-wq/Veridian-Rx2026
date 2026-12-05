import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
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
  } = params;
  if (items.length === 0) {
    throw new Error('Add at least one medication to complete checkout.');
  }
  if (loyaltyCard && loyaltyCard.status !== 'active') {
    throw new Error('Selected loyalty card is inactive and cannot earn or redeem points.');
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

  const resolvedCustomerRef = loyaltyCard
    ? clampText(`${loyaltyCard.fullName} (${loyaltyCard.cardNumber})`, 120)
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

export async function updateRestockRequestStatus(params: {
  request: RestockRequest;
  status: RestockStatus;
  reviewerUid: string;
  notes?: string;
}): Promise<void> {
  const cleanId = sanitizeId(params.request.id);
  try {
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
