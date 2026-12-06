import { compressImageElementToDataUrl } from './imageUtils';
import {
  DOSAGE_FORMS,
  DRUG_CLASSIFICATIONS,
  MEDICATION_CATEGORIES,
} from './validation';
import type {
  DosageForm,
  DrugClassification,
  MedicationCategory,
} from '../types/pharmacy';

export interface ScannedProductResult {
  brandName: string;
  genericName: string;
  strength: string;
  skuCode: string;
  batchNumber: string;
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
  expiryDate: string;
  coldChain: boolean;
  description: string;
  imagePreviewUrl: string;
}

/**
 * Resizes and compresses an image in browser canvas to max 1280px for AI scanning
 * and generates a Firestore-safe 800px preview image.
 */
export async function fileToOptimizedBase64(file: File): Promise<{
  base64: string;
  mimeType: string;
  dataUrl: string;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Failed to decode image data.'));
      img.onload = () => {
        const maxDim = 1280;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Unable to create canvas context.'));
          return;
        }

        ctx.drawImage(img, 0, 0, w, h);
        const aiDataUrl = canvas.toDataURL('image/jpeg', 0.88);
        const base64 = aiDataUrl.split(',')[1];
        let previewDataUrl = '';
        try {
          previewDataUrl = compressImageElementToDataUrl(img);
        } catch {
          previewDataUrl = '';
        }
        resolve({
          base64,
          mimeType: 'image/jpeg',
          dataUrl: previewDataUrl,
        });
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Sends image data to server-side Gemini 4 Hydrogen model to extract medicine labeling details.
 */
export async function scanProductImageWithAi(
  imageFile: File
): Promise<ScannedProductResult> {
  const { base64, mimeType, dataUrl } = await fileToOptimizedBase64(imageFile);

  const res = await fetch('/api/ai/scan-product', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64: base64, mimeType }),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || `Failed to analyze image (HTTP ${res.status})`);
  }

  const json = await res.json();
  if (!json.success || !json.data) {
    throw new Error('AI analysis did not return recognized product data.');
  }

  const d = json.data;

  // Validate and map category
  let category: MedicationCategory = 'Other';
  if (
    d.category &&
    MEDICATION_CATEGORIES.includes(d.category as MedicationCategory)
  ) {
    category = d.category as MedicationCategory;
  } else if (
    d.category &&
    d.category.toLowerCase().includes('vitamin')
  ) {
    category = 'Vitamins & Supplements';
  } else if (
    d.category &&
    (d.category.toLowerCase().includes('device') ||
      d.category.toLowerCase().includes('test') ||
      d.category.toLowerCase().includes('kit'))
  ) {
    category = 'Diagnostics & Devices';
  } else if (
    d.category &&
    (d.category.toLowerCase().includes('supply') ||
      d.category.toLowerCase().includes('aid') ||
      d.category.toLowerCase().includes('bandage'))
  ) {
    category = 'First Aid & Medical Supplies';
  } else if (
    d.category &&
    (d.category.toLowerCase().includes('contra') ||
      d.category.toLowerCase().includes('condom') ||
      d.category.toLowerCase().includes('personal') ||
      d.category.toLowerCase().includes('hygiene'))
  ) {
    category = 'Personal Care & Hygiene';
  }

  // Validate classification
  let classification: DrugClassification = 'Over-the-Counter (OTC)';
  if (
    d.classification &&
    DRUG_CLASSIFICATIONS.includes(d.classification as DrugClassification)
  ) {
    classification = d.classification as DrugClassification;
  }

  // Validate dosageForm
  let dosageForm: DosageForm = 'Tablet';
  if (d.dosageForm && DOSAGE_FORMS.includes(d.dosageForm as DosageForm)) {
    dosageForm = d.dosageForm as DosageForm;
  } else if (
    d.dosageForm &&
    (d.dosageForm.toLowerCase().includes('device') ||
      d.dosageForm.toLowerCase().includes('kit') ||
      d.dosageForm.toLowerCase().includes('test'))
  ) {
    dosageForm = 'Diagnostic Device';
  } else if (
    d.dosageForm &&
    (d.dosageForm.toLowerCase().includes('syrup') ||
      d.dosageForm.toLowerCase().includes('solution') ||
      d.dosageForm.toLowerCase().includes('suspension'))
  ) {
    dosageForm = 'Oral Solution';
  } else if (
    d.dosageForm &&
    (d.dosageForm.toLowerCase().includes('cream') ||
      d.dosageForm.toLowerCase().includes('ointment') ||
      d.dosageForm.toLowerCase().includes('gel'))
  ) {
    dosageForm = 'Topical';
  } else if (
    d.dosageForm &&
    (d.dosageForm.toLowerCase().includes('supply') ||
      d.dosageForm.toLowerCase().includes('gauze'))
  ) {
    dosageForm = 'Medical Supply';
  }

  const boxes = Number.isFinite(d.boxes) && d.boxes > 0 ? Math.round(d.boxes) : 2;
  const banigPerBox =
    Number.isFinite(d.banigPerBox) && d.banigPerBox > 0
      ? Math.round(d.banigPerBox)
      : 10;
  const pcsPerBanig =
    Number.isFinite(d.pcsPerBanig) && d.pcsPerBanig > 0
      ? Math.round(d.pcsPerBanig)
      : 10;
  const unitCost =
    Number.isFinite(d.unitCost) && d.unitCost >= 0
      ? Number(Number(d.unitCost).toFixed(2))
      : 5.0;
  const retailPrice =
    Number.isFinite(d.retailPrice) && d.retailPrice >= 0
      ? Number(Number(d.retailPrice).toFixed(2))
      : Number((unitCost * 1.5).toFixed(2));
  const reorderThreshold =
    Number.isFinite(d.reorderThreshold) && d.reorderThreshold > 0
      ? Math.round(d.reorderThreshold)
      : 50;

  // Clean SKU code
  const cleanSku = (d.skuCode || '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .trim();
  const safeSku =
    cleanSku.length >= 3
      ? cleanSku
      : `${classification === 'Branded (Rx)' ? 'RX' : 'OTC'}-${(d.brandName || 'MED')
          .slice(0, 3)
          .toUpperCase()}-100`;

  // Expiry date format check YYYY-MM-DD
  let expiry = (d.expiryDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiry)) {
    const nextYear = new Date().getFullYear() + 2;
    expiry = `${nextYear}-12-31`;
  }

  return {
    brandName: (d.brandName || 'Scanned Pharmaceutical Product').trim(),
    genericName: (d.genericName || '').trim(),
    strength: (d.strength || '').trim(),
    skuCode: safeSku,
    batchNumber: (
      d.batchNumber ||
      `B26-${safeSku.split('-')[1] || 'LOT'}-${Math.floor(10 + Math.random() * 89)}`
    ).trim(),
    category,
    classification,
    dosageForm,
    manufacturer: (d.manufacturer || 'Unilab (United Laboratories)').trim(),
    shelfLocation: (d.shelfLocation || 'OTC A-01').trim(),
    boxes,
    banigPerBox,
    pcsPerBanig,
    unit: (d.unit || 'pcs').trim(),
    unitCost,
    retailPrice,
    reorderThreshold,
    expiryDate: expiry,
    coldChain: Boolean(d.coldChain),
    description: (d.description || 'AI extracted details from product packaging.').trim(),
    imagePreviewUrl: dataUrl,
  };
}
