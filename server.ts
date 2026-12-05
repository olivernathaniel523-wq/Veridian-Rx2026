import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '25mb' }));

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// API route for AI product scan & label extraction
app.post('/api/ai/scan-product', async (req, res) => {
  try {
    const { imageBase64, mimeType } = req.body;
    if (!imageBase64) {
      return res.status(400).json({ error: 'Image data is required.' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is not configured on the server. Please check the Secrets panel.',
      });
    }

    const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType || 'image/jpeg',
              data: cleanBase64,
            },
          },
          {
            text: `You are an expert pharmaceutical analyst and OCR specialist. Analyze this uploaded picture or scan of a medicine box, blister pack, bottle, or health product.
Extract all discernible pharmaceutical details and return a strict JSON object with these exact fields:
{
  "brandName": "Brand or product trade name (e.g. Biogesic, Alaxan FR, Solmux Advance, Enervon-C, Dolfenal, Partner's Pregnancy Test, Durex Invisible, Centrum Advance)",
  "genericName": "Active generic pharmaceutical ingredient(s) (e.g. Paracetamol, Ibuprofen, Carbocisteine, Multivitamins + Minerals, Mefenamic Acid)",
  "strength": "Dosage strength (e.g. 500 mg, 10 mg / 5 mL, 200 mg / 325 mg, 600 mg / 400 IU, or empty string)",
  "skuCode": "Suggested clean uppercase SKU code (e.g. OTC-BIO-500, RX-DLF-500, VIT-ENR-100)",
  "batchNumber": "Batch or Lot number if visible on the stamp/packaging, or empty string",
  "category": "One of: Analgesics, Antibiotics, Cardiovascular, Endocrine, Vaccines & Cold Chain, Respiratory, Gastrointestinal, Dermatology, Eye & Ear Care, Vitamins & Supplements, First Aid & Medical Supplies, Diagnostics & Devices, Personal Care & Hygiene, Baby & Incontinence Care, Convenience & Front-End, Other",
  "classification": "One of: Branded (Rx), Over-the-Counter (OTC)",
  "dosageForm": "One of: Tablet, Capsule, Oral Solution, Inhaler, Topical, Drops / Spray, Medical Supply, Diagnostic Device, Injectable Vial, Prefilled Syringe, Personal Care, Retail Goods",
  "manufacturer": "Pharmaceutical manufacturer name (e.g. Unilab (United Laboratories), Pfizer Clinical, Haleon Consumer, Bayer HealthCare, Pascual Laboratories, RiteMED Philippines, Sandoz Pharmaceuticals, etc.)",
  "shelfLocation": "Suggested shelf or bin location (e.g. OTC A-01, Bay A-02, Vit V-05, Sup S-01)",
  "boxes": 2,
  "banigPerBox": 10,
  "pcsPerBanig": 10,
  "unit": "pcs",
  "unitCost": 4.5,
  "retailPrice": 7.5,
  "reorderThreshold": 50,
  "expiryDate": "YYYY-MM-DD if expiration date is visible or empty string",
  "coldChain": false,
  "description": "Short 1-sentence detection summary of what is seen on the product label"
}

Ensure all numerical fields (boxes, banigPerBox, pcsPerBanig, unitCost, retailPrice, reorderThreshold) are valid numbers. If certain details are not printed on the packaging, provide standard pharmacy estimates for the product type.`,
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
      },
    });

    const rawText = response.text || '{}';
    let parsedData;
    try {
      parsedData = JSON.parse(rawText);
    } catch {
      const cleanJson = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
      parsedData = JSON.parse(cleanJson);
    }

    return res.json({ success: true, data: parsedData });
  } catch (error: any) {
    console.error('Gemini product scan error:', error);
    return res.status(500).json({
      error: error.message || 'Failed to scan and analyze product image.',
    });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || 3000;

  if (isProd) {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Veridian Rx Server running at http://0.0.0.0:${port}`);
  });
}

startServer();
