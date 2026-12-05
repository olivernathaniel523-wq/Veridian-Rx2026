import type {
  DosageForm,
  DrugClassification,
  LoyaltyTier,
  MedicationCategory,
  PaymentMethod,
  RestockUrgency,
} from '../types/pharmacy';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'olivernathaniel523@gmail.com';

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const NDC_PATTERN = /^[a-zA-Z0-9-]+$/;
export const EXPIRY_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const DRUG_CLASSIFICATIONS: DrugClassification[] = [
  'Branded (Rx)',
  'Over-the-Counter (OTC)',
];

export const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'Card', 'Insurance'];

export const MEDICATION_CATEGORIES: MedicationCategory[] = [
  'Antibiotics',
  'Cardiovascular',
  'Endocrine',
  'Analgesics',
  'Vaccines & Cold Chain',
  'Respiratory',
  'Gastrointestinal',
  'Dermatology',
  'Eye & Ear Care',
  'Vitamins & Supplements',
  'First Aid & Medical Supplies',
  'Diagnostics & Devices',
  'Personal Care & Hygiene',
  'Baby & Incontinence Care',
  'Convenience & Front-End',
  'Other',
];

export const DOSAGE_FORMS: DosageForm[] = [
  'Tablet',
  'Capsule',
  'Injectable Vial',
  'Oral Solution',
  'Inhaler',
  'Topical',
  'Prefilled Syringe',
  'Drops / Spray',
  'Medical Supply',
  'Diagnostic Device',
  'Personal Care',
  'Retail Goods',
];

export const RESTOCK_URGENCIES: RestockUrgency[] = ['routine', 'urgent', 'critical'];

export const PHARMACY_DEPARTMENTS = [
  'Outpatient Dispensary',
  'Inpatient Pharmacy',
  'Cold Chain & Biologics',
  'Sterile Compounding Lab',
  'Inventory & Procurement',
];

export function clampText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `item_${Date.now()}`;
}

export function getDaysUntilExpiry(expiryDate: string): number {
  if (!EXPIRY_DATE_PATTERN.test(expiryDate)) return 9999;
  const target = new Date(`${expiryDate}T00:00:00Z`).getTime();
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  return Math.round((target - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function isExpired(expiryDate: string): boolean {
  return getDaysUntilExpiry(expiryDate) < 0;
}

export function isExpiringSoon(expiryDate: string, days = 30): boolean {
  const remaining = getDaysUntilExpiry(expiryDate);
  return remaining >= 0 && remaining <= days;
}

export function isExpiringWithinYear(expiryDate: string): boolean {
  const remaining = getDaysUntilExpiry(expiryDate);
  return remaining >= 0 && remaining <= 365;
}

export function getStockStatus(quantity: number, reorderThreshold: number): {
  label: string;
  tone: 'nominal' | 'warning' | 'critical';
} {
  if (quantity <= 0) {
    return { label: 'Out of Stock', tone: 'critical' };
  }
  if (quantity <= reorderThreshold) {
    return { label: 'Low Stock', tone: 'warning' };
  }
  return { label: 'In Stock', tone: 'nominal' };
}

export function calculateMarginPct(cost: number, retail: number): number {
  if (!retail || retail <= 0) return 0;
  return Math.round(((retail - cost) / retail) * 100);
}

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  return safe < 0 ? `-₱${formatted}` : `₱${formatted}`;
}

export const LOYALTY_TIERS: LoyaltyTier[] = ['Regular', 'Senior / PWD', 'VIP'];

/**
 * Proportional loyalty rewards:
 * Every ₱100.00 = 1.00 pt (₱1.00 value)
 * e.g. ₱50 = 0.50 pts, ₱500 = 5.00 pts, ₱559 = 5.59 pts.
 */
export function calculateLoyaltyPoints(netAmountPhp: number): number {
  const safe = Number.isFinite(netAmountPhp) && netAmountPhp > 0 ? netAmountPhp : 0;
  return Number((safe / 100).toFixed(2));
}

export function formatPoints(points: number): string {
  const safe = Number.isFinite(points) ? points : 0;
  return new Intl.NumberFormat('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatLoyaltyQrPayload(cardNumber: string): string {
  return `VRX-CARD:${cardNumber.trim().toUpperCase()}`;
}

export function extractCardNumberFromScan(rawScan: string): string {
  const trimmed = rawScan.trim().toUpperCase();
  if (trimmed.startsWith('VRX-CARD:')) {
    return trimmed.slice('VRX-CARD:'.length).trim();
  }
  return trimmed;
}

export function formatMedicineQrPayload(med: {
  id: string;
  ndcCode: string;
  batchNumber: string;
}): string {
  return `VRX-MED:${med.id}|${med.ndcCode}|${med.batchNumber}`;
}

export function extractMedicineQrToken(rawScan: string): string {
  const trimmed = rawScan.trim();
  if (trimmed.toUpperCase().startsWith('VRX-MED:')) {
    const body = trimmed.slice('VRX-MED:'.length).trim();
    const parts = body.split('|');
    return (parts[0] || '').trim();
  }
  return trimmed;
}

export function generateRxNumber(): string {
  const now = new Date();
  const yymm = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const suffix = String(Math.floor(10000 + Math.random() * 90000));
  return `RX-${yymm}-${suffix}`;
}

