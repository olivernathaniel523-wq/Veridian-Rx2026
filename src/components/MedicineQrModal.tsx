import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Camera,
  Download,
  ExternalLink,
  FileCheck2,
  QrCode,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useBranding } from '../context/BrandingContext';
import {
  buildGooglePriceSearchUrl,
  extractMedicineQrToken,
  formatCurrency,
  formatMedicineQrPayload,
  isExpired,
} from '../lib/validation';
import type { Medication } from '../types/pharmacy';
import { DrugThumbnail } from './DrugThumbnail';

interface BarcodeResultLike {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<BarcodeResultLike[]>;
}

export function MedicineQrModal({
  medication,
  onClose,
}: {
  medication: Medication;
  onClose: () => void;
}) {
  const { pharmacyName } = useBranding();
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [downloading, setDownloading] = useState(false);

  const qrPayload = formatMedicineQrPayload(medication);
  const retail = medication.retailPrice ?? Number((medication.unitCost * 1.5).toFixed(2));
  const expired = isExpired(medication.expiryDate);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrPayload, {
      width: 240,
      margin: 1,
      color: { dark: '#0B1220', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [qrPayload]);

  async function handleDownloadLabel() {
    setDownloading(true);
    try {
      const codeUrl = await QRCode.toDataURL(qrPayload, {
        width: 260,
        margin: 1,
        color: { dark: '#0B1220', light: '#FFFFFF' },
      });
      const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = codeUrl;
      });

      const canvas = document.createElement('canvas');
      canvas.width = 760;
      canvas.height = 400;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = '#0B1220';
      ctx.fillRect(0, 0, canvas.width, 76);

      ctx.fillStyle = '#34D399';
      ctx.font = '600 14px system-ui, sans-serif';
      ctx.fillText('VERIFIED MEDICINE BATCH QR LABEL', 32, 30);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 22px system-ui, sans-serif';
      ctx.fillText(pharmacyName, 32, 58);

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);

      // Left info
      ctx.fillStyle = '#0F172A';
      ctx.font = '700 24px system-ui, sans-serif';
      ctx.fillText(medication.name.slice(0, 32), 32, 124);

      ctx.fillStyle = '#475569';
      ctx.font = '500 16px system-ui, sans-serif';
      ctx.fillText(`${medication.genericName} · ${medication.dosageForm}`, 32, 154);

      ctx.fillStyle = '#047857';
      ctx.font = '600 15px system-ui, sans-serif';
      ctx.fillText(medication.classification || 'Branded (Rx)', 32, 184);

      ctx.fillStyle = '#0F172A';
      ctx.font = '600 15px monospace';
      ctx.fillText(`SKU: ${medication.ndcCode}`, 32, 226);
      ctx.fillText(`Batch: ${medication.batchNumber}`, 32, 252);
      ctx.fillText(`Expiry: ${medication.expiryDate}`, 32, 278);
      ctx.fillText(`Shelf: ${medication.storageLocation}`, 32, 304);

      ctx.fillStyle = '#047857';
      ctx.font = '700 26px monospace';
      ctx.fillText(formatCurrency(retail), 32, 354);

      // Right QR box
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(486, 100, 242, 272);
      ctx.strokeStyle = '#CBD5E1';
      ctx.strokeRect(486, 100, 242, 272);
      ctx.drawImage(qrImg, 502, 114, 210, 210);

      ctx.fillStyle = '#0F172A';
      ctx.font = '700 13px monospace';
      ctx.fillText('SCAN FOR POS / STOCK', 524, 352);

      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${medication.ndcCode}-${medication.batchNumber}-qr.png`;
      a.click();
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl">
        <div className="bg-[#0B1220] text-white px-6 py-4 flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-700/30 border border-emerald-500/40 flex items-center justify-center text-emerald-300 shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-white truncate">
                Medicine Batch QR Code
              </h2>
              <p className="text-xs text-slate-400 truncate">
                Scan at Inventory or Seller POS for instant batch lookup
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-md"
            aria-label="Close medicine QR modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex flex-col sm:flex-row items-center gap-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="bg-white border border-slate-200 rounded-xl p-2.5 shrink-0 flex flex-col items-center shadow-xs">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${medication.name}`}
                  className="w-36 h-36"
                />
              ) : (
                <div className="w-36 h-36 bg-slate-100 rounded flex items-center justify-center text-xs text-slate-500">
                  Generating QR...
                </div>
              )}
              <span className="text-[10px] font-mono text-slate-600 mt-1.5">
                {medication.ndcCode}
              </span>
            </div>

            <div className="flex-1 min-w-0 space-y-2 w-full">
              <div className="flex items-start gap-2.5">
                <DrugThumbnail
                  imageUrl={medication.imageUrl}
                  alt={medication.name}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 leading-snug">
                    {medication.name}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {medication.genericName} · {medication.dosageForm}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 text-xs">
                <div>
                  <span className="text-slate-500 block text-[11px]">Batch Number</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {medication.batchNumber}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Retail Price</span>
                  <span className="font-mono font-semibold text-emerald-700">
                    {formatCurrency(retail)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Expiry Date</span>
                  <span
                    className={`font-mono font-medium ${
                      expired ? 'text-red-700' : 'text-slate-900'
                    }`}
                  >
                    {medication.expiryDate}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Live Stock / Shelf</span>
                  <span className="font-mono font-medium text-slate-900">
                    {medication.quantity} {medication.unit} · {medication.storageLocation}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div
            className={`rounded-lg border px-3.5 py-2.5 flex items-center gap-2 text-xs ${
              (medication.classification || 'Branded (Rx)') === 'Branded (Rx)'
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : 'border-emerald-200 bg-emerald-50/60 text-emerald-900'
            }`}
          >
            {(medication.classification || 'Branded (Rx)') === 'Branded (Rx)' ? (
              <FileCheck2 className="w-4 h-4 text-amber-700 shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            )}
            <span>
              {(medication.classification || 'Branded (Rx)') === 'Branded (Rx)'
                ? 'Notice: This product needs a verified Prescription (Rx) before dispensing.'
                : `${medication.classification} — Over-the-Counter (OTC) instant scan-to-cart.`}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <a
              href={
                buildGooglePriceSearchUrl({
                  name: medication.name,
                  genericName: medication.genericName,
                  dosageForm: medication.dosageForm,
                }).url
              }
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Search Google Price</span>
            </a>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg border border-slate-200"
              >
                Close
              </button>
              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDownloadLabel()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                <span>{downloading ? 'Generating...' : 'Download QR Label PNG'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function MedicineQrScannerModal({
  medications,
  title = 'Scan Medicine QR Code',
  subtitle = 'Scan medicine batch QR via camera or handheld scanner, or search SKU/batch.',
  actionLabel = 'Select Batch',
  requireSellable = false,
  onSelectMedication,
  onClose,
}: {
  medications: Medication[];
  title?: string;
  subtitle?: string;
  actionLabel?: string;
  requireSellable?: boolean;
  onSelectMedication: (medication: Medication) => void;
  onClose: () => void;
}) {
  const [scanInput, setScanInput] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const matchingMeds = useMemo(() => {
    const token = extractMedicineQrToken(scanInput).toLowerCase();
    const rawQ = scanInput.trim().toLowerCase();
    if (!rawQ) return medications.slice(0, 8);
    return medications.filter(
      (m) =>
        m.id.toLowerCase() === token ||
        m.ndcCode.toLowerCase().includes(token) ||
        m.batchNumber.toLowerCase().includes(token) ||
        m.name.toLowerCase().includes(rawQ) ||
        m.genericName.toLowerCase().includes(rawQ)
    );
  }, [medications, scanInput]);

  function stopCamera() {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  }

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  function pickMedication(med: Medication): boolean {
    if (requireSellable && isExpired(med.expiryDate)) {
      setScanError(`${med.name} (Batch ${med.batchNumber}) expired on ${med.expiryDate} and cannot be sold.`);
      return false;
    }
    if (requireSellable && med.quantity <= 0) {
      setScanError(`${med.name} (Batch ${med.batchNumber}) is out of stock.`);
      return false;
    }
    stopCamera();
    onSelectMedication(med);
    onClose();
    return true;
  }

  function resolveRawScan(rawValue: string): boolean {
    const token = extractMedicineQrToken(rawValue).toLowerCase();
    if (!token) return false;
    const found = medications.find(
      (m) =>
        m.id.toLowerCase() === token ||
        m.ndcCode.toLowerCase() === token ||
        m.batchNumber.toLowerCase() === token
    );
    if (!found) {
      setScanError(`No medication batch found matching QR "${token}".`);
      return false;
    }
    return pickMedication(found);
  }

  async function startCameraScanner() {
    setScanError(null);
    setCameraStatus(null);

    const win = window as unknown as {
      BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
    };

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('Camera API unavailable in this browser. Use a USB QR scanner or search by SKU/name below.');
      return;
    }
    if (!win.BarcodeDetector) {
      setCameraStatus('Live browser QR decoding is unsupported here. Point a USB barcode/QR scanner at the box below or select the medicine.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const detector = new win.BarcodeDetector({ formats: ['qr_code'] });

      const tick = async () => {
        if (!videoRef.current || !streamRef.current) return;
        try {
          if (videoRef.current.readyState >= 2) {
            const barcodes = await detector.detect(videoRef.current);
            for (const code of barcodes) {
              if (code.rawValue && resolveRawScan(code.rawValue)) {
                return;
              }
            }
          }
        } catch {
          // Continue scanning
        }
        rafRef.current = requestAnimationFrame(() => {
          void tick();
        });
      };

      rafRef.current = requestAnimationFrame(() => {
        void tick();
      });
    } catch {
      stopCamera();
      setCameraStatus('Camera permission denied or no webcam found. Use the scanner input or search below.');
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setScanError(null);
    if (matchingMeds.length === 1) {
      pickMedication(matchingMeds[0]);
      return;
    }
    resolveRawScan(scanInput);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">{title}</h2>
              <p className="text-xs text-slate-500">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
            aria-label="Close scanner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {scanError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {scanError}
            </div>
          )}

          {cameraStatus && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              {cameraStatus}
            </div>
          )}

          {cameraActive ? (
            <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-950 relative">
              <video
                ref={videoRef}
                muted
                playsInline
                className="w-full h-56 object-cover"
              />
              <div className="p-2.5 bg-slate-900/90 text-xs text-slate-200 flex items-center justify-between">
                <span>Point Medicine Batch QR label at camera...</span>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="text-emerald-400 hover:underline font-medium"
                >
                  Stop Camera
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void startCameraScanner()}
              className="w-full py-2.5 px-4 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/70 hover:bg-emerald-50 text-emerald-800 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Camera className="w-4 h-4" />
              <span>Start Camera Medicine QR Scanner</span>
            </button>
          )}

          <form onSubmit={handleFormSubmit} className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              QR Payload / SKU Code / Batch / Medicine Name
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  autoFocus
                  value={scanInput}
                  onChange={(e) => {
                    setScanError(null);
                    setScanInput(e.target.value);
                  }}
                  placeholder="VRX-MED:... or SKU / Batch # / Medicine..."
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
              >
                Match
              </button>
            </div>
          </form>

          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-500">
              Matching Formulary Batches ({matchingMeds.length})
            </p>
            {matchingMeds.length === 0 ? (
              <div className="rounded-lg border border-slate-200 p-4 text-center text-xs text-slate-500">
                No medication batch matches &quot;{scanInput}&quot;.
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {matchingMeds.map((med) => {
                  const expired = isExpired(med.expiryDate);
                  const retail = med.retailPrice ?? med.unitCost * 1.5;
                  return (
                    <button
                      key={med.id}
                      type="button"
                      onClick={() => pickMedication(med)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50/70 transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <DrugThumbnail imageUrl={med.imageUrl} alt={med.name} size="sm" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {med.name}
                            </p>
                            {(med.classification || 'Branded (Rx)') === 'Branded (Rx)' && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-[10px] font-semibold text-amber-900">
                                Needs Prescription (Rx)
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-mono text-slate-500 truncate">
                            {med.ndcCode} · {med.batchNumber} · Exp {med.expiryDate}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-xs font-mono font-semibold text-emerald-700 tabular-nums">
                          {formatCurrency(retail)}
                        </span>
                        <span
                          className={`block text-[10px] font-mono ${
                            expired || med.quantity <= 0 ? 'text-red-600' : 'text-slate-500'
                          }`}
                        >
                          {expired
                            ? 'Expired'
                            : med.quantity <= 0
                              ? 'Out of stock'
                              : `${med.quantity} ${med.unit} · ${actionLabel}`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
