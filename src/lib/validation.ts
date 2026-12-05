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

export function getProductUnitLabel(
  dosageForm: string,
  unit: string
): { singular: string; plural: string } {
  const cleanUnit = unit.trim().toLowerCase();

  const unitMap: Record<string, { singular: string; plural: string }> = {
    bottles: { singular: 'Bottle', plural: 'bottles' },
    bottle: { singular: 'Bottle', plural: 'bottles' },
    tubes: { singular: 'Tube', plural: 'tubes' },
    tube: { singular: 'Tube', plural: 'tubes' },
    sachets: { singular: 'Sachet', plural: 'sachets' },
    sachet: { singular: 'Sachet', plural: 'sachets' },
    vials: { singular: 'Vial', plural: 'vials' },
    vial: { singular: 'Vial', plural: 'vials' },
    syringes: { singular: 'Syringe', plural: 'syringes' },
    syringe: { singular: 'Syringe', plural: 'syringes' },
    boxes: { singular: 'Box', plural: 'boxes' },
    box: { singular: 'Box', plural: 'boxes' },
    packs: { singular: 'Pack', plural: 'packs' },
    pack: { singular: 'Pack', plural: 'packs' },
    rolls: { singular: 'Roll', plural: 'rolls' },
    roll: { singular: 'Roll', plural: 'rolls' },
    pairs: { singular: 'Pair', plural: 'pairs' },
    pair: { singular: 'Pair', plural: 'pairs' },
    kits: { singular: 'Kit', plural: 'kits' },
    kit: { singular: 'Kit', plural: 'kits' },
    bars: { singular: 'Bar', plural: 'bars' },
    bar: { singular: 'Bar', plural: 'bars' },
    jars: { singular: 'Jar', plural: 'jars' },
    jar: { singular: 'Jar', plural: 'jars' },
    sets: { singular: 'Set', plural: 'sets' },
    set: { singular: 'Set', plural: 'sets' },
    capsules: { singular: 'Capsule', plural: 'capsules' },
    capsule: { singular: 'Capsule', plural: 'capsules' },
    tablets: { singular: 'Tablet', plural: 'tablets' },
    tablet: { singular: 'Tablet', plural: 'tablets' },
    inhalers: { singular: 'Inhaler', plural: 'inhalers' },
    inhaler: { singular: 'Inhaler', plural: 'inhalers' },
  };

  if (cleanUnit && cleanUnit !== 'pcs' && cleanUnit !== 'pc' && cleanUnit !== 'units' && cleanUnit !== 'unit') {
    if (unitMap[cleanUnit]) return unitMap[cleanUnit];
    const cap = cleanUnit.charAt(0).toUpperCase() + cleanUnit.slice(1);
    const singular = cap.endsWith('s') && cap.length > 2 ? cap.slice(0, -1) : cap;
    return { singular, plural: cleanUnit };
  }

  switch (dosageForm) {
    case 'Capsule':
      return { singular: 'Capsule', plural: 'capsules' };
    case 'Tablet':
      return { singular: 'Tablet', plural: 'tablets' };
    case 'Inhaler':
      return { singular: 'Inhaler', plural: 'inhalers' };
    case 'Oral Solution':
    case 'Drops / Spray':
      return { singular: 'Bottle', plural: 'bottles' };
    case 'Topical':
      return { singular: 'Tube / Pack', plural: 'tubes / packs' };
    case 'Injectable Vial':
      return { singular: 'Vial', plural: 'vials' };
    case 'Prefilled Syringe':
      return { singular: 'Syringe', plural: 'syringes' };
    case 'Diagnostic Device':
      return { singular: 'Device', plural: 'devices' };
    case 'Medical Supply':
      return { singular: 'Piece', plural: 'pieces' };
    case 'Personal Care':
    case 'Retail Goods':
      return { singular: 'Item', plural: 'items' };
    default:
      return { singular: 'Unit', plural: cleanUnit || 'units' };
  }
}

export function buildGooglePriceSearchUrl(params: {
  name: string;
  genericName?: string;
  strength?: string;
  dosageForm?: string;
}): { query: string; url: string } {
  const parts: string[] = [];
  const cleanName = params.name.trim();
  const cleanGeneric = (params.genericName || '').trim();
  const cleanStrength = (params.strength || '').trim();
  const cleanForm = (params.dosageForm || '').trim();

  if (cleanName) parts.push(cleanName);
  if (
    cleanGeneric &&
    cleanGeneric.toLowerCase() !== cleanName.toLowerCase() &&
    !cleanName.toLowerCase().includes(cleanGeneric.toLowerCase())
  ) {
    parts.push(cleanGeneric);
  }
  if (
    cleanStrength &&
    !parts.join(' ').toLowerCase().includes(cleanStrength.toLowerCase())
  ) {
    parts.push(cleanStrength);
  }
  if (
    cleanForm &&
    cleanForm !== 'Retail Goods' &&
    cleanForm !== 'Personal Care' &&
    !parts.join(' ').toLowerCase().includes(cleanForm.toLowerCase())
  ) {
    parts.push(cleanForm);
  }

  parts.push('Philippines price');
  const query = parts.join(' ').replace(/\s+/g, ' ').trim();
  return {
    query,
    url: `https://www.google.com/search?q=${encodeURIComponent(query)}`,
  };
}

