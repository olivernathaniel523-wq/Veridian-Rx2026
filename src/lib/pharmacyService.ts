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
import { clampText, sanitizeId } from './validation';
import type {
  DosageForm,
  Medication,
  MedicationCategory,
  MovementType,
  RestockRequest,
  RestockStatus,
  RestockUrgency,
  Supplier,
  UserProfile,
  UserRole,
  UserStatus,
} from '../types/pharmacy';

export interface MedicationInput {
  name: string;
  genericName: string;
  ndcCode: string;
  category: MedicationCategory;
  dosageForm: DosageForm;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  reorderThreshold: number;
  unit: string;
  unitCost: number;
  storageLocation: string;
  coldChain: boolean;
  supplierName: string;
}

export async function createMedication(
  input: MedicationInput,
  actorUid: string
): Promise<string> {
  const medRef = doc(collection(db, 'medications'));
  const medId = sanitizeId(medRef.id);
  const payload = {
    id: medId,
    name: clampText(input.name, 120),
    genericName: clampText(input.genericName, 120),
    ndcCode: clampText(input.ndcCode.replace(/[^0-9-]/g, ''), 32),
    category: input.category,
    dosageForm: input.dosageForm,
    batchNumber: clampText(input.batchNumber, 40),
    expiryDate: clampText(input.expiryDate, 10),
    quantity: Math.max(0, Math.min(1000000, Math.round(input.quantity))),
    reorderThreshold: Math.max(0, Math.min(100000, Math.round(input.reorderThreshold))),
    unit: clampText(input.unit, 24),
    unitCost: Math.max(0, Math.min(100000, Number(input.unitCost.toFixed(2)))),
    storageLocation: clampText(input.storageLocation, 60),
    coldChain: Boolean(input.coldChain),
    supplierName: clampText(input.supplierName, 80),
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
  try {
    await updateDoc(doc(db, 'medications', cleanId), {
      name: clampText(input.name, 120),
      genericName: clampText(input.genericName, 120),
      ndcCode: clampText(input.ndcCode.replace(/[^0-9-]/g, ''), 32),
      category: input.category,
      dosageForm: input.dosageForm,
      batchNumber: clampText(input.batchNumber, 40),
      expiryDate: clampText(input.expiryDate, 10),
      quantity: Math.max(0, Math.min(1000000, Math.round(input.quantity))),
      reorderThreshold: Math.max(0, Math.min(100000, Math.round(input.reorderThreshold))),
      unit: clampText(input.unit, 24),
      unitCost: Math.max(0, Math.min(100000, Number(input.unitCost.toFixed(2)))),
      storageLocation: clampText(input.storageLocation, 60),
      coldChain: Boolean(input.coldChain),
      supplierName: clampText(input.supplierName, 80),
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
      id: 'med_amoxicillin_500',
      name: 'Amoxicillin Trihydrate 500mg',
      genericName: 'Amoxicillin',
      ndcCode: '0093-3109-05',
      category: 'Antibiotics',
      dosageForm: 'Capsule',
      batchNumber: 'AMX-2604A',
      expiryDate: '2027-08-15',
      quantity: 480,
      reorderThreshold: 120,
      unit: 'capsules',
      unitCost: 0.42,
      storageLocation: 'Bay A-04',
      coldChain: false,
      supplierName: 'McKesson Pharmaceutical',
      updatedBy: actorUid,
    },
    {
      id: 'med_insulin_glargine',
      name: 'Insulin Glargine 100 U/mL',
      genericName: 'Insulin Glargine',
      ndcCode: '0088-2220-33',
      category: 'Endocrine',
      dosageForm: 'Injectable Vial',
      batchNumber: 'INS-2611C',
      expiryDate: '2027-02-01',
      quantity: 24,
      reorderThreshold: 30,
      unit: 'vials',
      unitCost: 68.5,
      storageLocation: 'Cold Vault 2-8C',
      coldChain: true,
      supplierName: 'Cardinal Health Logistics',
      updatedBy: actorUid,
    },
    {
      id: 'med_atorvastatin_20',
      name: 'Atorvastatin Calcium 20mg',
      genericName: 'Atorvastatin',
      ndcCode: '0071-0156-23',
      category: 'Cardiovascular',
      dosageForm: 'Tablet',
      batchNumber: 'ATV-2607B',
      expiryDate: '2028-01-30',
      quantity: 920,
      reorderThreshold: 200,
      unit: 'tablets',
      unitCost: 0.28,
      storageLocation: 'Bay B-11',
      coldChain: false,
      supplierName: 'McKesson Pharmaceutical',
      updatedBy: actorUid,
    },
    {
      id: 'med_ceftriaxone_1g',
      name: 'Ceftriaxone Sodium 1g',
      genericName: 'Ceftriaxone',
      ndcCode: '0409-7332-01',
      category: 'Antibiotics',
      dosageForm: 'Injectable Vial',
      batchNumber: 'CEF-2512D',
      expiryDate: '2027-01-20',
      quantity: 65,
      reorderThreshold: 40,
      unit: 'vials',
      unitCost: 11.75,
      storageLocation: 'Sterile Shelf C-02',
      coldChain: false,
      supplierName: 'Cardinal Health Logistics',
      updatedBy: actorUid,
    },
    {
      id: 'med_albuterol_hfa',
      name: 'Albuterol Sulfate HFA 90mcg',
      genericName: 'Albuterol',
      ndcCode: '0173-0682-20',
      category: 'Respiratory',
      dosageForm: 'Inhaler',
      batchNumber: 'ALB-2603K',
      expiryDate: '2027-11-10',
      quantity: 14,
      reorderThreshold: 25,
      unit: 'inhalers',
      unitCost: 28.4,
      storageLocation: 'Bay D-08',
      coldChain: false,
      supplierName: 'Cencora Clinical Supply',
      updatedBy: actorUid,
    },
    {
      id: 'med_enoxaparin_40',
      name: 'Enoxaparin Sodium 40mg/0.4mL',
      genericName: 'Enoxaparin',
      ndcCode: '0955-1004-10',
      category: 'Cardiovascular',
      dosageForm: 'Prefilled Syringe',
      batchNumber: 'ENX-2608F',
      expiryDate: '2027-06-22',
      quantity: 0,
      reorderThreshold: 20,
      unit: 'syringes',
      unitCost: 19.2,
      storageLocation: 'Bay C-09',
      coldChain: false,
      supplierName: 'McKesson Pharmaceutical',
      updatedBy: actorUid,
    },
    {
      id: 'med_shingrix_vac',
      name: 'Recombinant Zoster Vaccine',
      genericName: 'Zoster Vaccine',
      ndcCode: '5816-0823-11',
      category: 'Vaccines & Cold Chain',
      dosageForm: 'Injectable Vial',
      batchNumber: 'ZST-2609V',
      expiryDate: '2027-04-18',
      quantity: 42,
      reorderThreshold: 15,
      unit: 'doses',
      unitCost: 162.0,
      storageLocation: 'Cold Vault 2-8C',
      coldChain: true,
      supplierName: 'Cardinal Health Logistics',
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
