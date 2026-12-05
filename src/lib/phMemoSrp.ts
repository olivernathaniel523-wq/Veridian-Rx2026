export type PhMemoAuthority =
  | 'DOH EO 104 / EO 155 MRP'
  | 'DOH DPRI Retail Guide'
  | 'DTI BNPC SRP Bulletin'
  | 'DOH / FDA OTC Guide'
  | 'PH Medical & Device SRP';

export interface PhMemoSrpInfo {
  srp: number;
  authority: PhMemoAuthority;
  isCeilingCapped: boolean;
  referenceLabel: string;
  notes: string;
}

export type SrpComparisonStatus = 'below' | 'match' | 'above' | 'over_cap';

export interface SrpComparisonResult {
  diff: number;
  diffPct: number;
  status: SrpComparisonStatus;
  shortLabel: string;
}

interface MemoEntry {
  srp: number;
  authority: PhMemoAuthority;
  isCeilingCapped?: boolean;
  notes?: string;
}

const AUTHORITY_SHORT_LABELS: Record<PhMemoAuthority, string> = {
  'DOH EO 104 / EO 155 MRP': 'DOH EO 104/155 Cap',
  'DOH DPRI Retail Guide': 'DOH DPRI Guide',
  'DTI BNPC SRP Bulletin': 'DTI BNPC SRP',
  'DOH / FDA OTC Guide': 'DOH/FDA OTC SRP',
  'PH Medical & Device SRP': 'PH Device/Care SRP',
};

/**
 * Authoritative Philippine Memorandum Suggested Retail Price (SRP / MRP)
 * reference table mapped by SKU code for all 206 catalog products.
 */
export const PH_MEMO_SRP_BY_SKU: Record<string, MemoEntry> = {
  // Analgesics & Pain Relief
  'OTC-BIO-500': { srp: 4.5, authority: 'DOH / FDA OTC Guide', notes: 'Standard Paracetamol 500mg branded tablet retail SRP.' },
  'OTC-ALX-525': { srp: 9.25, authority: 'DOH / FDA OTC Guide', notes: 'OTC Ibuprofen + Paracetamol capsule SRP.' },
  'RX-DLF-500': { srp: 24.5, authority: 'DOH DPRI Retail Guide', notes: 'Branded Mefenamic Acid 500mg retail benchmark.' },
  'OTC-MDC-400': { srp: 13.0, authority: 'DOH / FDA OTC Guide', notes: 'OTC Ibuprofen 400mg softgel SRP.' },
  'OTC-ADV-200': { srp: 11.75, authority: 'DOH / FDA OTC Guide', notes: 'OTC Ibuprofen 200mg liquid-gel SRP.' },
  'OTC-RXD-565': { srp: 6.5, authority: 'DOH / FDA OTC Guide', notes: 'Paracetamol + Caffeine OTC tablet SRP.' },
  'OTC-SAR-450': { srp: 8.25, authority: 'DOH / FDA OTC Guide', notes: 'Triple-action analgesic OTC tablet SRP.' },
  'OTC-FLX-275': { srp: 19.0, authority: 'DOH / FDA OTC Guide', notes: 'Naproxen Sodium 275mg OTC SRP.' },
  'OTC-TMP-100': { srp: 115.0, authority: 'DOH / FDA OTC Guide', notes: 'Pediatric Paracetamol drops 15mL SRP.' },
  'RX-ARC-090': { srp: 72.0, authority: 'DOH DPRI Retail Guide', notes: 'COX-2 inhibitor Etoricoxib 90mg benchmark.' },
  'RX-PON-500': { srp: 35.0, authority: 'DOH DPRI Retail Guide', notes: 'Originator Mefenamic Acid 500mg SRP.' },
  'RX-CEL-200': { srp: 48.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Regulated anti-inflammatory molecule ceiling guide.' },
  'RX-SKL-550': { srp: 21.5, authority: 'DOH DPRI Retail Guide', notes: 'Naproxen Sodium 550mg Rx retail SRP.' },
  'RX-DLC-362': { srp: 32.5, authority: 'DOH DPRI Retail Guide', notes: 'Tramadol + Paracetamol Rx analgesic SRP.' },
  'OTC-RMP-500': { srp: 2.25, authority: 'DOH DPRI Retail Guide', notes: 'Generic Paracetamol 500mg DPRI retail guide.' },
  'OTC-SAL-010': { srp: 78.0, authority: 'DOH / FDA OTC Guide', notes: 'Topical analgesic patch 10s SRP.' },
  'OTC-KTK-010': { srp: 48.0, authority: 'DOH / FDA OTC Guide', notes: 'Mentholated topical balm 10g SRP.' },
  'OTC-EFF-050': { srp: 75.0, authority: 'DOH / FDA OTC Guide', notes: 'Methyl Salicylate liniment 50mL SRP.' },
  'OTC-TGB-019': { srp: 155.0, authority: 'DOH / FDA OTC Guide', notes: 'Herbal camphor ointment 19.4g SRP.' },
  'OTC-OMG-060': { srp: 85.0, authority: 'DOH / FDA OTC Guide', notes: 'Topical liniment 60mL SRP.' },

  // Respiratory, Cough, Cold & Allergy
  'OTC-SLX-500': { srp: 15.5, authority: 'DOH / FDA OTC Guide', notes: 'Carbocisteine + Zinc capsule SRP.' },
  'OTC-NEZ-500': { srp: 7.0, authority: 'DOH / FDA OTC Guide', notes: 'Decongestant + Paracetamol tablet SRP.' },
  'OTC-BFL-500': { srp: 8.75, authority: 'DOH / FDA OTC Guide', notes: 'Non-drowsy flu relief tablet SRP.' },
  'OTC-DEC-500': { srp: 8.0, authority: 'DOH / FDA OTC Guide', notes: 'Nasal decongestant + analgesic SRP.' },
  'OTC-TUS-325': { srp: 11.75, authority: 'DOH / FDA OTC Guide', notes: 'Cough & cold combination capsule SRP.' },
  'OTC-SIN-050': { srp: 28.5, authority: 'DOH / FDA OTC Guide', notes: 'Butamirate Citrate 50mg sustained tablet SRP.' },
  'OTC-ALL-010': { srp: 15.0, authority: 'DOH / FDA OTC Guide', notes: 'Branded Cetirizine 10mg tablet SRP.' },
  'OTC-CLR-010': { srp: 29.0, authority: 'DOH / FDA OTC Guide', notes: 'Loratadine 10mg non-drowsy antihistamine SRP.' },
  'RX-ZYK-015': { srp: 32.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Montelukast + Levocetirizine MRP reference.' },
  'RX-VNT-100': { srp: 385.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Salbutamol 100mcg MDI inhaler EO 104/155 MRP.' },
  'OTC-MUC-030': { srp: 15.75, authority: 'DOH / FDA OTC Guide', notes: 'Ambroxol 30mg mucolytic tablet SRP.' },
  'OTC-ROB-120': { srp: 205.0, authority: 'DOH / FDA OTC Guide', notes: 'Cough suppressant + expectorant syrup 120mL SRP.' },
  'OTC-SYM-500': { srp: 7.0, authority: 'DOH / FDA OTC Guide', notes: 'Multi-symptom cold relief tablet SRP.' },
  'OTC-NAS-015': { srp: 195.0, authority: 'DOH / FDA OTC Guide', notes: 'Oxymetazoline nasal spray 15mL SRP.' },
  'RX-ASM-002': { srp: 5.5, authority: 'DOH DPRI Retail Guide', notes: 'Generic Salbutamol 2mg tablet DPRI guide.' },
  'OTC-BEN-025': { srp: 15.5, authority: 'DOH / FDA OTC Guide', notes: 'Diphenhydramine 25mg capsule SRP.' },
  'OTC-RMC-010': { srp: 5.0, authority: 'DOH DPRI Retail Guide', notes: 'Generic Cetirizine 10mg DPRI retail guide.' },
  'OTC-STP-008': { srp: 70.0, authority: 'DOH / FDA OTC Guide', notes: 'Antiseptic throat lozenges 8s SRP.' },
  'OTC-DIF-015': { srp: 390.0, authority: 'DOH / FDA OTC Guide', notes: 'Benzydamine throat spray 15mL SRP.' },
  'OTC-BAC-250': { srp: 262.0, authority: 'DOH / FDA OTC Guide', notes: 'Hexetidine oral antiseptic 250mL SRP.' },
  'OTC-SLN-015': { srp: 105.0, authority: 'DOH / FDA OTC Guide', notes: 'Isotonic saline nasal drops 15mL SRP.' },
  'OTC-TEL-180': { srp: 47.0, authority: 'DOH / FDA OTC Guide', notes: 'Fexofenadine 180mg antihistamine SRP.' },
  'RX-AVA-027': { srp: 760.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Fluticasone nasal spray EO 155 respiratory MRP.' },
  'RX-SMB-160': { srp: 1475.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Budesonide + Formoterol inhaler EO 104/155 MRP.' },

  // Vitamins & Wellness (Legacy 'Other' category + 'Vitamins & Supplements')
  'VIT-ENV-500': { srp: 10.0, authority: 'DOH / FDA OTC Guide', notes: 'Multivitamins + Vitamin C tablet SRP.' },
  'VIT-PTC-510': { srp: 11.0, authority: 'DOH / FDA OTC Guide', notes: 'Vitamin C + Zinc tablet SRP.' },
  'VIT-CNT-100': { srp: 17.5, authority: 'DOH / FDA OTC Guide', notes: 'Complete adult multivitamin tablet SRP.' },
  'VIT-CEL-120': { srp: 162.0, authority: 'DOH / FDA OTC Guide', notes: 'Pediatric Ascorbic Acid + Zinc syrup 120mL SRP.' },
  'VIT-IMP-510': { srp: 11.25, authority: 'DOH / FDA OTC Guide', notes: 'Sodium Ascorbate + Zinc tablet SRP.' },
  'VIT-CNZ-525': { srp: 15.0, authority: 'DOH / FDA OTC Guide', notes: 'Antioxidant softgel capsule SRP.' },
  'VIT-STR-500': { srp: 13.0, authority: 'DOH / FDA OTC Guide', notes: 'B-Complex + Iron + Vitamin C SRP.' },
  'VIT-NRB-100': { srp: 20.5, authority: 'DOH / FDA OTC Guide', notes: 'Neurotropic B-Complex tablet SRP.' },
  'VIT-MYR-400': { srp: 14.5, authority: 'DOH / FDA OTC Guide', notes: 'Vitamin E 400 IU softgel SRP.' },
  'VIT-SNG-250': { srp: 20.75, authority: 'DOH / FDA OTC Guide', notes: 'Iron + Folic Acid + B12 capsule SRP.' },
  'VIT-CAL-600': { srp: 14.25, authority: 'DOH / FDA OTC Guide', notes: 'Calcium + Vitamin D3 tablet SRP.' },
  'VIT-TIK-120': { srp: 138.0, authority: 'DOH / FDA OTC Guide', notes: 'Pediatric multivitamin syrup 120mL SRP.' },
  'VIT-PRP-120': { srp: 165.0, authority: 'DOH / FDA OTC Guide', notes: 'Appetite & growth pediatric syrup 120mL SRP.' },
  'VIT-FRD-800': { srp: 9.75, authority: 'DOH / FDA OTC Guide', notes: 'Vitamin D3 800 IU softgel SRP.' },
  'VIT-BER-015': { srp: 325.0, authority: 'DOH / FDA OTC Guide', notes: 'Effervescent B-Complex + Minerals 15s SRP.' },
  'VIT-REV-500': { srp: 7.0, authority: 'DOH / FDA OTC Guide', notes: 'Multivitamins + Amino Acids tablet SRP.' },
  'SUP-MAG-400': { srp: 550.0, authority: 'DOH / FDA OTC Guide', notes: 'Magnesium Glycinate 400mg bottle SRP.' },
  'SUP-ZNC-027': { srp: 6.75, authority: 'DOH / FDA OTC Guide', notes: 'Zinc Sulfate 27.5mg tablet SRP.' },
  'SUP-OMG-100': { srp: 640.0, authority: 'DOH / FDA OTC Guide', notes: 'Omega-3 Fish Oil 1000mg bottle SRP.' },
  'SUP-CRD-100': { srp: 385.0, authority: 'DOH / FDA OTC Guide', notes: 'EPA/DHA Fish Oil 100s bottle SRP.' },
  'SUP-PRB-100': { srp: 515.0, authority: 'DOH / FDA OTC Guide', notes: 'Probiotic Acidophilus 100s bottle SRP.' },
  'SUP-SLP-003': { srp: 20.0, authority: 'DOH / FDA OTC Guide', notes: 'Melatonin 3mg sleep supplement capsule SRP.' },
  'SUP-MEL-005': { srp: 480.0, authority: 'DOH / FDA OTC Guide', notes: 'Melatonin 5mg fast-dissolve bottle SRP.' },
  'SUP-ELD-120': { srp: 610.0, authority: 'DOH / FDA OTC Guide', notes: 'Elderberry + Zinc immune syrup 120mL SRP.' },
  'SUP-GMY-050': { srp: 310.0, authority: 'DOH / FDA OTC Guide', notes: 'Kids Vitamin C + Multi gummies 50s SRP.' },
  'SUP-CHG-060': { srp: 350.0, authority: 'DOH / FDA OTC Guide', notes: 'Kids CGF + Zinc gummies 60s SRP.' },
  'SUP-VD3-200': { srp: 325.0, authority: 'DOH / FDA OTC Guide', notes: 'Vitamin D3 2000 IU 60s bottle SRP.' },
  'SUP-FOL-005': { srp: 25.0, authority: 'DOH DPRI Retail Guide', notes: 'Prenatal multivitamin + DHA capsule SRP.' },

  // Antibiotics & Antivirals
  'RX-AMX-500': { srp: 11.0, authority: 'DOH DPRI Retail Guide', notes: 'Amoxicillin 500mg capsule DPRI retail SRP.' },
  'RX-AUG-625': { srp: 70.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Co-Amoxiclav 625mg originator MRP ceiling.' },
  'RX-AZM-500': { srp: 90.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Azithromycin 500mg tablet EO 104/155 MRP.' },
  'RX-CEF-500': { srp: 52.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Cefuroxime Axetil 500mg MRP benchmark.' },
  'RX-CFL-500': { srp: 11.5, authority: 'DOH DPRI Retail Guide', notes: 'Generic Cefalexin 500mg DPRI guide.' },
  'RX-CIP-500': { srp: 25.5, authority: 'DOH DPRI Retail Guide', notes: 'Ciprofloxacin 500mg tablet benchmark.' },
  'RX-CLA-500': { srp: 57.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Clarithromycin 500mg tablet MRP guide.' },
  'RX-CLN-300': { srp: 53.0, authority: 'DOH DPRI Retail Guide', notes: 'Clindamycin 300mg capsule benchmark.' },
  'RX-MTZ-500': { srp: 13.5, authority: 'DOH DPRI Retail Guide', notes: 'Metronidazole 500mg tablet benchmark.' },
  'RX-CTM-960': { srp: 9.25, authority: 'DOH DPRI Retail Guide', notes: 'Cotrimoxazole 960mg tablet DPRI guide.' },
  'RX-ACV-400': { srp: 54.0, authority: 'DOH DPRI Retail Guide', notes: 'Acyclovir 400mg antiviral tablet SRP.' },
  'RX-VAC-500': { srp: 112.0, authority: 'DOH DPRI Retail Guide', notes: 'Valacyclovir 500mg antiviral tablet SRP.' },
  'RX-OSL-075': { srp: 180.0, authority: 'DOH DPRI Retail Guide', notes: 'Oseltamivir 75mg antiviral capsule SRP.' },
  'RX-LVX-500': { srp: 30.0, authority: 'DOH DPRI Retail Guide', notes: 'Generic Levofloxacin 500mg DPRI guide.' },
  'RX-CAM-100': { srp: 45.0, authority: 'DOH DPRI Retail Guide', notes: 'Generic Co-Amoxiclav 1g DPRI retail SRP.' },
  'RX-CFX-200': { srp: 36.0, authority: 'DOH DPRI Retail Guide', notes: 'Generic Cefixime 200mg capsule DPRI guide.' },

  // Cardiovascular & Chronic Maintenance (EO 104 / EO 155 MRP Regulated)
  'RX-LOS-050': { srp: 16.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Losartan 50mg EO 104 / RA 9502 MRP ceiling.' },
  'RX-AML-005': { srp: 22.85, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Amlodipine 5mg EO 104 / RA 9502 MRP ceiling.' },
  'RX-AML-010': { srp: 38.5, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Amlodipine 10mg EO 104 / RA 9502 MRP ceiling.' },
  'RX-ATV-020': { srp: 39.13, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Atorvastatin 20mg EO 104 MRP ceiling.' },
  'RX-RSV-010': { srp: 41.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Rosuvastatin 10mg EO 104 / EO 155 MRP ceiling.' },
  'RX-MTP-050': { srp: 8.5, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Metoprolol 50mg cardiovascular MRP guide.' },
  'RX-CLP-075': { srp: 63.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Clopidogrel 75mg EO 104/155 antiplatelet MRP.' },
  'OTC-ASP-080': { srp: 4.0, authority: 'DOH DPRI Retail Guide', notes: 'Aspirin 80mg cardioprotective tablet SRP.' },
  'RX-TMZ-035': { srp: 32.5, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Trimetazidine MR 35mg anti-anginal MRP.' },
  'RX-TLM-040': { srp: 38.5, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Telmisartan 40mg EO 104/155 ARB ceiling.' },
  'RX-RML-050': { srp: 16.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Losartan 50mg MRP ceiling (Generic sold well below cap).' },
  'RX-VAL-080': { srp: 56.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Valsartan 80mg EO 104/155 hypertension MRP.' },
  'RX-SIM-020': { srp: 14.5, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Simvastatin 20mg MRP ceiling (Generic priced below cap).' },
  'RX-FNF-160': { srp: 46.5, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Fenofibrate 160mg lipid-lowering MRP.' },
  'RX-ENX-040': { srp: 545.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Enoxaparin 40mg prefilled syringe EO 155 MRP.' },
  'RX-TRN-500': { srp: 34.0, authority: 'DOH DPRI Retail Guide', notes: 'Tranexamic Acid 500mg capsule DPRI retail SRP.' },

  // Endocrine, Diabetes & Cold Chain
  'RX-MET-500': { srp: 7.25, authority: 'DOH DPRI Retail Guide', notes: 'Metformin 500mg diabetes maintenance DPRI SRP.' },
  'RX-GLC-060': { srp: 32.5, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Gliclazide MR 60mg EO 104/155 diabetes MRP.' },
  'RX-JNM-550': { srp: 70.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Sitagliptin + Metformin EO 104/155 diabetes MRP.' },
  'RX-DAP-010': { srp: 76.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Dapagliflozin 10mg SGLT2i EO 155 MRP.' },
  'RX-LVT-050': { srp: 12.0, authority: 'DOH DPRI Retail Guide', notes: 'Levothyroxine 50mcg thyroid maintenance SRP.' },
  'RX-HCT-100': { srp: 210.0, authority: 'DOH DPRI Retail Guide', notes: 'Hydrocortisone 100mg sterile vial DPRI SRP.' },
  'RX-GLM-002': { srp: 21.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Glimepiride 2mg EO 104 diabetes MRP.' },
  'RX-MTM-005': { srp: 13.5, authority: 'DOH DPRI Retail Guide', notes: 'Methimazole 5mg antithyroid tablet SRP.' },
  'RX-INS-100': { srp: 715.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Insulin Glargine 100U/mL pen EO 104/155 MRP.' },
  'RX-HUM-100': { srp: 820.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Human 70/30 Insulin vial EO 104/155 MRP.' },
  'RX-VAX-005': { srp: 810.0, authority: 'DOH DPRI Retail Guide', notes: 'Quadrivalent Flu Vaccine cold-chain SRP.' },
  'RX-NOV-100': { srp: 675.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Insulin Aspart FlexPen EO 104/155 MRP.' },

  // Gastrointestinal & Digestive
  'RX-OMP-020': { srp: 19.75, authority: 'DOH DPRI Retail Guide', notes: 'Omeprazole 20mg capsule DPRI retail guide.' },
  'OTC-KRM-178': { srp: 9.5, authority: 'DOH / FDA OTC Guide', notes: 'Antacid + Simeticone chewable tablet SRP.' },
  'OTC-GAV-010': { srp: 40.5, authority: 'DOH / FDA OTC Guide', notes: 'Alginate reflux sachet 10mL SRP.' },
  'OTC-LOP-002': { srp: 9.75, authority: 'DOH / FDA OTC Guide', notes: 'Loperamide 2mg anti-diarrheal capsule SRP.' },
  'OTC-ERC-005': { srp: 49.0, authority: 'DOH / FDA OTC Guide', notes: 'Bacillus Clausii probiotic 5mL vial SRP.' },
  'OTC-BUS-010': { srp: 29.0, authority: 'DOH / FDA OTC Guide', notes: 'Hyoscine-N-butylbromide 10mg tablet SRP.' },
  'RX-DOM-010': { srp: 23.0, authority: 'DOH DPRI Retail Guide', notes: 'Domperidone 10mg prokinetic tablet SRP.' },
  'RX-ESM-040': { srp: 95.0, authority: 'DOH EO 104 / EO 155 MRP', isCeilingCapped: true, notes: 'Esomeprazole 40mg PPI EO 104/155 MRP.' },
  'RX-RMO-020': { srp: 14.0, authority: 'DOH DPRI Retail Guide', notes: 'Generic Omeprazole 20mg DPRI benchmark.' },
  'OTC-HYD-041': { srp: 18.0, authority: 'DOH DPRI Retail Guide', notes: 'Oral Rehydration Salts (ORS) sachet DPRI SRP.' },
  'OTC-DUL-005': { srp: 17.0, authority: 'DOH / FDA OTC Guide', notes: 'Bisacodyl 5mg laxative tablet SRP.' },
  'OTC-FAM-020': { srp: 12.0, authority: 'DOH / FDA OTC Guide', notes: 'Famotidine 20mg H2 blocker tablet SRP.' },
  'OTC-DUP-120': { srp: 310.0, authority: 'DOH / FDA OTC Guide', notes: 'Lactulose oral solution 120mL SRP.' },
  'OTC-BON-025': { srp: 16.5, authority: 'DOH / FDA OTC Guide', notes: 'Meclizine 25mg motion sickness tablet SRP.' },
  'OTC-DRM-050': { srp: 13.5, authority: 'DOH / FDA OTC Guide', notes: 'Dimenhydrinate 50mg motion sickness tablet SRP.' },
  'OTC-SEN-008': { srp: 20.0, authority: 'DOH / FDA OTC Guide', notes: 'Standardized Senna laxative tablet SRP.' },

  // Dermatology & Eye/Ear Care
  'RX-MUP-002': { srp: 275.0, authority: 'DOH DPRI Retail Guide', notes: 'Mupirocin 2% topical ointment 5g SRP.' },
  'OTC-CLM-001': { srp: 240.0, authority: 'DOH / FDA OTC Guide', notes: 'Clotrimazole 1% antifungal cream 10g SRP.' },
  'OTC-CAL-010': { srp: 46.5, authority: 'DOH / FDA OTC Guide', notes: 'Zinc Oxide + Calamine sachet SRP.' },
  'OTC-BET-060': { srp: 132.0, authority: 'DOH / FDA OTC Guide', notes: 'Povidone-Iodine 10% solution 60mL SRP.' },
  'OTC-KAT-015': { srp: 72.0, authority: 'DOH / FDA OTC Guide', notes: 'Antifungal + keratolytic ointment 15g SRP.' },
  'RX-ELC-005': { srp: 330.0, authority: 'DOH DPRI Retail Guide', notes: 'Mometasone Furoate 0.1% cream 5g SRP.' },
  'EYE-SYS-010': { srp: 440.0, authority: 'DOH / FDA OTC Guide', notes: 'Lubricating eye drops 10mL SRP.' },
  'EYE-TNR-015': { srp: 345.0, authority: 'DOH / FDA OTC Guide', notes: 'Artificial tears ophthalmic drops 15mL SRP.' },
  'EYE-EYR-007': { srp: 95.0, authority: 'DOH / FDA OTC Guide', notes: 'Ophthalmic redness relief drops 7.5mL SRP.' },
  'EYE-EYM-007': { srp: 98.0, authority: 'DOH / FDA OTC Guide', notes: 'Moisturizing eye drops 7.5mL SRP.' },
  'EYE-NAP-015': { srp: 360.0, authority: 'DOH / FDA OTC Guide', notes: 'Allergy relief ophthalmic drops 15mL SRP.' },
  'EYE-VIS-015': { srp: 195.0, authority: 'DOH / FDA OTC Guide', notes: 'Tetrahydrozoline 0.05% eye drops 15mL SRP.' },
  'EYE-REN-355': { srp: 370.0, authority: 'PH Medical & Device SRP', notes: 'Contact lens disinfecting solution 355mL SRP.' },
  'EAR-OTI-015': { srp: 185.0, authority: 'DOH / FDA OTC Guide', notes: 'Carbamide Peroxide ear wax drops 15mL SRP.' },

  // First Aid, Wound Care, Supports & Mobility Aids
  'AID-BND-020': { srp: 110.0, authority: 'PH Medical & Device SRP', notes: 'Adhesive fabric wound bandages 20s SRP.' },
  'AID-MPL-100': { srp: 128.0, authority: 'PH Medical & Device SRP', notes: 'Waterproof adhesive strips 100s box SRP.' },
  'AID-GAZ-044': { srp: 68.0, authority: 'PH Medical & Device SRP', notes: 'Sterile gauze pads 4x4 10s SRP.' },
  'AID-RGZ-003': { srp: 34.0, authority: 'PH Medical & Device SRP', notes: 'Rolled cotton gauze bandage 3-inch SRP.' },
  'AID-CTN-100': { srp: 48.0, authority: 'PH Medical & Device SRP', notes: 'Absorbent medical cotton balls 100s SRP.' },
  'AID-ALC-500': { srp: 89.0, authority: 'DTI BNPC SRP Bulletin', notes: 'DTI BNPC 70% Isopropyl Alcohol 500mL SRP.' },
  'AID-HYP-120': { srp: 38.0, authority: 'DOH / FDA OTC Guide', notes: 'Hydrogen Peroxide 3% 120mL antiseptic SRP.' },
  'AID-PAD-100': { srp: 80.0, authority: 'PH Medical & Device SRP', notes: 'Sterile 70% alcohol prep pads 100s SRP.' },
  'AID-NEO-014': { srp: 320.0, authority: 'DOH / FDA OTC Guide', notes: 'Triple antibiotic first-aid ointment 14g SRP.' },
  'AID-TER-003': { srp: 220.0, authority: 'DOH / FDA OTC Guide', notes: 'Oxytetracycline + Polymyxin B ointment 3.5g SRP.' },
  'AID-FLM-020': { srp: 375.0, authority: 'DOH DPRI Retail Guide', notes: 'Silver Sulfadiazine 1% burn cream 20g SRP.' },
  'AID-ZOV-002': { srp: 410.0, authority: 'DOH / FDA OTC Guide', notes: 'Acyclovir 5% cold sore cream 2g SRP.' },
  'AID-MCR-001': { srp: 52.0, authority: 'PH Medical & Device SRP', notes: 'Hypoallergenic surgical paper tape 1-inch SRP.' },
  'AID-SYR-003': { srp: 8.0, authority: 'PH Medical & Device SRP', notes: 'Sterile 3mL luer-lock syringe SRP.' },
  'SUP-ELB-003': { srp: 58.0, authority: 'PH Medical & Device SRP', notes: 'Elastic compression wrap 3-inch SRP.' },
  'SUP-KNB-001': { srp: 340.0, authority: 'PH Medical & Device SRP', notes: 'Neoprene adjustable knee brace SRP.' },
  'SUP-CMS-001': { srp: 435.0, authority: 'PH Medical & Device SRP', notes: 'Graduated compression socks 20-30 mmHg SRP.' },
  'SUP-HCP-001': { srp: 155.0, authority: 'PH Medical & Device SRP', notes: 'Reusable hot & cold gel compress SRP.' },
  'SUP-MSP-001': { srp: 38.0, authority: 'PH Medical & Device SRP', notes: 'Calibrated oral medicine spoon & cup SRP.' },
  'SUP-PIL-007': { srp: 85.0, authority: 'PH Medical & Device SRP', notes: '7-day AM/PM weekly pill organizer SRP.' },
  'SUP-SYR-005': { srp: 9.0, authority: 'PH Medical & Device SRP', notes: 'Sterile 5mL luer-lock syringe SRP.' },
  'MOB-CRT-001': { srp: 1050.0, authority: 'PH Medical & Device SRP', notes: 'Adjustable aluminum underarm crutches SRP.' },
  'MOB-WLK-001': { srp: 1750.0, authority: 'PH Medical & Device SRP', notes: 'Folding aluminum mobility walker SRP.' },
  'MOB-WHC-001': { srp: 5400.0, authority: 'PH Medical & Device SRP', notes: 'Standard folding transport wheelchair SRP.' },

  // Diagnostics & Devices
  'DEV-BPM-712': { srp: 2450.0, authority: 'PH Medical & Device SRP', notes: 'Digital upper-arm blood pressure monitor SRP.' },
  'DEV-THM-001': { srp: 125.0, authority: 'PH Medical & Device SRP', notes: 'Digital clinical fever thermometer SRP.' },
  'DEV-IRT-002': { srp: 1020.0, authority: 'PH Medical & Device SRP', notes: 'Infrared non-contact thermometer SRP.' },
  'DEV-GLM-100': { srp: 1450.0, authority: 'PH Medical & Device SRP', notes: 'Blood glucose meter kit SRP.' },
  'DEV-GTS-050': { srp: 1120.0, authority: 'PH Medical & Device SRP', notes: 'Blood glucose test strips 50s SRP.' },
  'DEV-OXM-001': { srp: 575.0, authority: 'PH Medical & Device SRP', notes: 'Fingertip LED pulse oximeter SRP.' },
  'DEV-PTK-001': { srp: 65.0, authority: 'PH Medical & Device SRP', notes: 'Midstream hCG pregnancy test kit SRP.' },
  'DEV-PTK-002': { srp: 55.0, authority: 'PH Medical & Device SRP', notes: 'Rapid urine hCG cassette kit SRP.' },
  'DEV-RAT-001': { srp: 160.0, authority: 'DOH / FDA OTC Guide', notes: 'DOH FDA-notified self-test antigen kit SRP.' },
  'DEV-DEN-001': { srp: 270.0, authority: 'PH Medical & Device SRP', notes: 'Dengue NS1/IgG-IgM rapid diagnostic cassette SRP.' },

  // Personal Care & Hygiene (DTI BNPC SRP & Retail Guide)
  'HYG-COL-150': { srp: 145.0, authority: 'DTI BNPC SRP Bulletin', notes: 'DTI prime commodity toothpaste 150g SRP.' },
  'HYG-ORB-002': { srp: 125.0, authority: 'DTI BNPC SRP Bulletin', notes: 'Dual-pack soft toothbrush SRP.' },
  'HYG-SAF-135': { srp: 54.0, authority: 'DTI BNPC SRP Bulletin', notes: 'DTI BNPC antibacterial toilet soap 135g SRP.' },
  'HYG-CET-250': { srp: 510.0, authority: 'DOH / FDA OTC Guide', notes: 'Dermatological gentle skin cleanser 250mL SRP.' },
  'HYG-HNS-170': { srp: 185.0, authority: 'DTI BNPC SRP Bulletin', notes: 'Anti-dandruff shampoo 170mL retail SRP.' },
  'HYG-REX-045': { srp: 122.0, authority: 'DTI BNPC SRP Bulletin', notes: 'Roll-on deodorant 45mL retail SRP.' },
  'HYG-GIL-002': { srp: 95.0, authority: 'DTI BNPC SRP Bulletin', notes: 'Disposable twin-blade razors 2s SRP.' },
  'HYG-VAS-007': { srp: 115.0, authority: 'DTI BNPC SRP Bulletin', notes: 'Lip therapy petroleum balm 7g SRP.' },
  'HYG-AVE-354': { srp: 630.0, authority: 'DOH / FDA OTC Guide', notes: 'Colloidal oatmeal moisturizing lotion 354mL SRP.' },
  'HYG-NEU-088': { srp: 580.0, authority: 'DOH / FDA OTC Guide', notes: 'SPF50 broad-spectrum sunscreen 88mL SRP.' },
  'HYG-MOD-008': { srp: 72.0, authority: 'DTI BNPC SRP Bulletin', notes: 'Overnight sanitary pads 8s retail SRP.' },
  'HYG-TMP-018': { srp: 315.0, authority: 'DTI BNPC SRP Bulletin', notes: 'Regular applicator tampons 18s SRP.' },

  // Baby & Incontinence Care
  'BBY-EQD-040': { srp: 385.0, authority: 'DTI BNPC SRP Bulletin', notes: 'Disposable baby diapers Medium 40s SRP.' },
  'BBY-PAM-036': { srp: 440.0, authority: 'DTI BNPC SRP Bulletin', notes: 'Disposable baby diapers Large 36s SRP.' },
  'BBY-WIP-080': { srp: 95.0, authority: 'DTI BNPC SRP Bulletin', notes: 'Unscented baby wipes 80s pack SRP.' },
  'BBY-DES-057': { srp: 340.0, authority: 'DOH / FDA OTC Guide', notes: 'Zinc oxide 13% diaper rash paste 57g SRP.' },
  'BBY-JHN-200': { srp: 195.0, authority: 'DTI BNPC SRP Bulletin', notes: 'Mild baby wash 200mL bottle SRP.' },
  'BBY-BOT-260': { srp: 280.0, authority: 'PH Medical & Device SRP', notes: 'BPA-free anti-colic feeding bottle 260mL SRP.' },
  'INC-CAR-010': { srp: 325.0, authority: 'PH Medical & Device SRP', notes: 'Overnight adult incontinence diapers L 10s SRP.' },
  'INC-TEN-010': { srp: 285.0, authority: 'PH Medical & Device SRP', notes: 'Incontinence bed underpads 10s SRP.' },

  // Convenience & Front-End Goods
  'FEG-WAT-500': { srp: 15.0, authority: 'DTI BNPC SRP Bulletin', notes: 'DTI BNPC bottled distilled drinking water 500mL SRP.' },
  'FEG-POC-500': { srp: 48.0, authority: 'DTI BNPC SRP Bulletin', notes: 'Electrolyte ion drink 500mL retail SRP.' },
  'FEG-HAL-025': { srp: 40.0, authority: 'DTI BNPC SRP Bulletin', notes: 'Menthol throat candies 25s pack SRP.' },
  'FEG-KLN-140': { srp: 80.0, authority: 'DTI BNPC SRP Bulletin', notes: '2-ply facial tissue box 140s SRP.' },
  'FEG-SAN-060': { srp: 45.0, authority: 'DTI BNPC SRP Bulletin', notes: 'DTI hand sanitizer gel 60mL SRP.' },
  'FEG-FLS-050': { srp: 125.0, authority: 'DTI BNPC SRP Bulletin', notes: 'Waxed mint dental floss 50m SRP.' },
};

function roundQuarter(val: number): number {
  return Number((Math.round(val * 4) / 4).toFixed(2));
}

export function getPhMemoSrp(item: {
  skuCode?: string;
  ndcCode?: string;
  genericName?: string;
  category?: string;
  classification?: string;
  unitCost?: number;
  retailPrice?: number;
}): PhMemoSrpInfo {
  const code = (item.skuCode || item.ndcCode || '').trim().toUpperCase();
  if (code && PH_MEMO_SRP_BY_SKU[code]) {
    const entry = PH_MEMO_SRP_BY_SKU[code];
    return {
      srp: Number(entry.srp.toFixed(2)),
      authority: entry.authority,
      isCeilingCapped: Boolean(entry.isCeilingCapped),
      referenceLabel: AUTHORITY_SHORT_LABELS[entry.authority],
      notes: entry.notes || AUTHORITY_SHORT_LABELS[entry.authority],
    };
  }

  // Fallback for custom owner-added items based on category & PH pricing rules
  const cost = Number.isFinite(item.unitCost) && (item.unitCost ?? 0) > 0
    ? Number(item.unitCost)
    : Number(item.retailPrice ?? 10) / 1.35;
  const cat = item.category || '';
  const isRx = item.classification === 'Branded (Rx)';
  const genericLower = (item.genericName || '').toLowerCase();

  if (
    cat === 'Cardiovascular' ||
    genericLower.includes('losartan') ||
    genericLower.includes('amlodipine') ||
    genericLower.includes('atorvastatin') ||
    genericLower.includes('rosuvastatin') ||
    genericLower.includes('insulin') ||
    genericLower.includes('salbutamol')
  ) {
    return {
      srp: roundQuarter(cost * 1.32),
      authority: 'DOH EO 104 / EO 155 MRP',
      isCeilingCapped: true,
      referenceLabel: AUTHORITY_SHORT_LABELS['DOH EO 104 / EO 155 MRP'],
      notes: 'Estimated PH EO 104 / EO 155 essential molecule benchmark.',
    };
  }

  if (cat === 'Convenience & Front-End' || cat === 'Personal Care & Hygiene' || cat === 'Baby & Incontinence Care') {
    return {
      srp: roundQuarter(cost * 1.3),
      authority: 'DTI BNPC SRP Bulletin',
      isCeilingCapped: false,
      referenceLabel: AUTHORITY_SHORT_LABELS['DTI BNPC SRP Bulletin'],
      notes: 'Estimated DTI BNPC consumer commodity retail benchmark.',
    };
  }

  if (cat === 'Diagnostics & Devices' || cat === 'First Aid & Medical Supplies') {
    return {
      srp: roundQuarter(cost * 1.32),
      authority: 'PH Medical & Device SRP',
      isCeilingCapped: false,
      referenceLabel: AUTHORITY_SHORT_LABELS['PH Medical & Device SRP'],
      notes: 'Estimated PH medical supply / home diagnostic retail SRP.',
    };
  }

  if (isRx || cat === 'Antibiotics' || cat === 'Endocrine' || cat === 'Vaccines & Cold Chain') {
    return {
      srp: roundQuarter(cost * 1.35),
      authority: 'DOH DPRI Retail Guide',
      isCeilingCapped: false,
      referenceLabel: AUTHORITY_SHORT_LABELS['DOH DPRI Retail Guide'],
      notes: 'Estimated DOH Drug Price Reference Index retail benchmark.',
    };
  }

  return {
    srp: roundQuarter(cost * 1.35),
    authority: 'DOH / FDA OTC Guide',
    isCeilingCapped: false,
    referenceLabel: AUTHORITY_SHORT_LABELS['DOH / FDA OTC Guide'],
    notes: 'Estimated Philippine OTC retail suggested price.',
  };
}

export function compareOwnerVsMemoSrp(
  ownerPrice: number,
  memo: PhMemoSrpInfo
): SrpComparisonResult {
  const safeOwner = Number.isFinite(ownerPrice) ? Number(ownerPrice.toFixed(2)) : 0;
  const safeSrp = Number.isFinite(memo.srp) ? Number(memo.srp.toFixed(2)) : 0;
  const diff = Number((safeOwner - safeSrp).toFixed(2));
  const diffPct = safeSrp > 0 ? Math.round((diff / safeSrp) * 100) : 0;

  if (Math.abs(diff) < 0.01) {
    return {
      diff: 0,
      diffPct: 0,
      status: 'match',
      shortLabel: 'Matches Memo SRP',
    };
  }

  if (diff < 0) {
    return {
      diff,
      diffPct,
      status: 'below',
      shortLabel: 'Below Memo SRP',
    };
  }

  if (memo.isCeilingCapped) {
    return {
      diff,
      diffPct,
      status: 'over_cap',
      shortLabel: 'Exceeds EO Cap',
    };
  }

  return {
    diff,
    diffPct,
    status: 'above',
    shortLabel: 'Above Memo SRP',
  };
}
