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
  | 'Eye & Ear Care'
  | 'Vitamins & Supplements'
  | 'First Aid & Medical Supplies'
  | 'Diagnostics & Devices'
  | 'Personal Care & Hygiene'
  | 'Baby & Incontinence Care'
  | 'Convenience & Front-End'
  | 'Other';

export type DosageForm =
  | 'Tablet'
  | 'Capsule'
  | 'Injectable Vial'
  | 'Oral Solution'
  | 'Inhaler'
  | 'Topical'
  | 'Prefilled Syringe'
  | 'Drops / Spray'
  | 'Medical Supply'
  | 'Diagnostic Device'
  | 'Personal Care'
  | 'Retail Goods';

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
  imageUrl?: string;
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

export interface SaleLineItem {
  name: string;
  ndcCode: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface SaleReceipt {
  id: string;
  receiptNumber: string;
  customerRef: string;
  paymentMethod: PaymentMethod;
  totalUnits: number;
  totalAmount: number;
  totalCost: number;
  subtotalAmount?: number;
  lineItemsJson?: string;
  itemSummary: string;
  status: 'Completed';
  sellerUid: string;
  sellerName: string;
  sellerRole: UserRole;
  loyaltyCardId?: string;
  loyaltyCardNumber?: string;
  pointsEarned?: number;
  pointsRedeemed?: number;
  prescriptionId?: string;
  rxNumber?: string;
  createdAt?: Timestamp;
}

export type LoyaltyTier = 'Regular' | 'Senior / PWD' | 'VIP';

export interface LoyaltyCard {
  id: string;
  cardNumber: string;
  fullName: string;
  mobileNumber: string;
  email: string;
  address: string;
  birthdate: string;
  tier: LoyaltyTier;
  pointsBalance: number;
  lifetimeSpend: number;
  lifetimePointsEarned: number;
  status: 'active' | 'inactive';
  issuedByUid: string;
  issuedByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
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

export type PrescriptionStatus = 'pending' | 'verified' | 'dispensed' | 'rejected';

export interface PrescriptionRecord {
  id: string;
  rxNumber: string;
  patientName: string;
  patientAgeOrDob: string;
  prescriberName: string;
  prcLicenseNo: string;
  clinicOrHospital: string;
  prescribedDate: string; // YYYY-MM-DD
  medicationSummary: string;
  linkedMedicationId: string;
  rxImageUrl?: string;
  notes: string;
  status: PrescriptionStatus;
  submittedByUid: string;
  submittedByName: string;
  submittedByRole: UserRole;
  verifiedByUid: string;
  verifiedByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PriceChangeLog {
  id: string;
  medicationId: string;
  medicationName: string;
  ndcCode: string;
  batchNumber: string;
  unitCost: number;
  previousPrice: number;
  newPrice: number;
  reason: string;
  syncedReference: boolean;
  changedByUid: string;
  changedByName: string;
  createdAt?: Timestamp;
}
