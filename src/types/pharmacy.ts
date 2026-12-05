import { Timestamp } from 'firebase/firestore';

export type UserRole = 'staff' | 'admin';
export type UserStatus = 'active' | 'suspended';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  department: string;
  licenseNumber: string;
  role: UserRole;
  requestedRole: UserRole;
  status: UserStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type DrugClassification = 'Branded (Rx)' | 'Over-the-Counter (OTC)';

export type MedicationCategory =
  | 'Antibiotics'
  | 'Cardiovascular'
  | 'Endocrine'
  | 'Analgesics'
  | 'Vaccines & Cold Chain'
  | 'Respiratory'
  | 'Gastrointestinal'
  | 'Dermatology'
  | 'Other';

export type DosageForm =
  | 'Tablet'
  | 'Capsule'
  | 'Injectable Vial'
  | 'Oral Solution'
  | 'Inhaler'
  | 'Topical'
  | 'Prefilled Syringe';

export interface Medication {
  id: string;
  name: string;
  genericName: string;
  ndcCode: string;
  classification: DrugClassification;
  category: MedicationCategory;
  dosageForm: DosageForm;
  manufacturer: string;
  batchNumber: string;
  expiryDate: string; // YYYY-MM-DD
  quantity: number;
  reorderThreshold: number;
  unit: string;
  unitCost: number;
  retailPrice: number;
  storageLocation: string;
  coldChain: boolean;
  supplierName: string;
  updatedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type MovementType = 'dispense' | 'restock' | 'write_off' | 'adjustment';

export interface StockMovement {
  id: string;
  medicationId: string;
  medicationName: string;
  ndcCode: string;
  type: MovementType;
  quantityDelta: number;
  previousQuantity: number;
  newQuantity: number;
  referenceNote: string;
  performedByUid: string;
  performedByName: string;
  performedByRole: UserRole;
  createdAt?: Timestamp;
}

export type PaymentMethod = 'Cash' | 'Card' | 'Insurance';

export interface SaleReceipt {
  id: string;
  receiptNumber: string;
  customerRef: string;
  paymentMethod: PaymentMethod;
  totalUnits: number;
  totalAmount: number;
  totalCost: number;
  itemSummary: string;
  status: 'Completed';
  sellerUid: string;
  sellerName: string;
  sellerRole: UserRole;
  createdAt?: Timestamp;
}

export type RestockUrgency = 'routine' | 'urgent' | 'critical';
export type RestockStatus = 'pending' | 'approved' | 'fulfilled' | 'declined';

export interface RestockRequest {
  id: string;
  medicationId: string;
  medicationName: string;
  ndcCode: string;
  requestedQuantity: number;
  urgency: RestockUrgency;
  notes: string;
  status: RestockStatus;
  requestedByUid: string;
  requestedByName: string;
  reviewedByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Supplier {
  id: string;
  name: string;
  licenseId: string;
  contactEmail: string;
  leadTimeDays: number;
  coldChainCertified: boolean;
  status: 'active' | 'inactive';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}
