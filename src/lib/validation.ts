import type { DosageForm, MedicationCategory, RestockUrgency } from '../types/pharmacy';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'olivernathaniel523@gmail.com';

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const NDC_PATTERN = /^[0-9-]+$/;
export const EXPIRY_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const MEDICATION_CATEGORIES: MedicationCategory[] = [
  'Antibiotics',
  'Cardiovascular',
  'Endocrine',
  'Analgesics',
  'Vaccines & Cold Chain',
  'Respiratory',
  'Gastrointestinal',
  'Dermatology',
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

export function isExpiringSoon(expiryDate: string, days = 90): boolean {
  if (!EXPIRY_DATE_PATTERN.test(expiryDate)) return false;
  const target = new Date(`${expiryDate}T00:00:00Z`).getTime();
  const now = Date.now();
  const diffDays = (target - now) / (1000 * 60 * 60 * 24);
  return diffDays >= 0 && diffDays <= days;
}

export function isExpired(expiryDate: string): boolean {
  if (!EXPIRY_DATE_PATTERN.test(expiryDate)) return false;
  const target = new Date(`${expiryDate}T00:00:00Z`).getTime();
  const todayMidnight = new Date();
  todayMidnight.setUTCHours(0, 0, 0, 0);
  return target < todayMidnight.getTime();
}

export function getStockStatus(quantity: number, reorderThreshold: number): {
  label: string;
  tone: 'nominal' | 'warning' | 'critical';
} {
  if (quantity <= 0) {
    return { label: 'Out of stock', tone: 'critical' };
  }
  if (quantity <= reorderThreshold) {
    return { label: 'Low stock', tone: 'warning' };
  }
  return { label: 'In stock', tone: 'nominal' };
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
