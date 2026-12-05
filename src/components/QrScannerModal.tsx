import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, QrCode, Search, X } from 'lucide-react';
import { extractCardNumberFromScan, formatPoints } from '../lib/validation';
import type { LoyaltyCard } from '../types/pharmacy';

interface BarcodeResultLike {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<BarcodeResultLike[]>;
}

export function QrScannerModal({
  cards,
  onSelectCard,
  onClose,
}: {
  cards: LoyaltyCard[];
  onSelectCard: (card: LoyaltyCard) => void;
  onClose: () => void;
}) {
  const [scanInput, setScanInput] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const activeCards = useMemo(
    () => cards.filter((c) => c.status === 'active'),
    [cards]
  );

  const matchingCards = useMemo(() => {
    const q = extractCardNumberFromScan(scanInput).toLowerCase();
    const rawQ = scanInput.trim().toLowerCase();
    if (!rawQ) return activeCards.slice(0, 6);
    return activeCards.filter(
      (c) =>
        c.cardNumber.toLowerCase().includes(q) ||
        c.fullName.toLowerCase().includes(rawQ) ||
        c.mobileNumber.toLowerCase().includes(rawQ)
    );
  }, [activeCards, scanInput]);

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

  function resolveRawCode(rawValue: string): boolean {
    const normalized = extractCardNumberFromScan(rawValue);
    if (!normalized) return false;
    const found = cards.find(
      (c) => c.cardNumber.toUpperCase() === normalized
    );
    if (!found) {
      setScanError(`No registered loyalty card found for "${normalized}".`);
      return false;
    }
    if (found.status !== 'active') {
      setScanError(`Card ${found.cardNumber} (${found.fullName}) is currently inactive.`);
      return false;
    }
    stopCamera();
    onSelectCard(found);
    onClose();
    return true;
  }

  async function startCameraScanner() {
    setScanError(null);
    setCameraStatus(null);

    const win = window as unknown as {
      BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
    };

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('Camera API unavailable in this browser. Use a handheld QR scanner or search by card number below.');
      return;
    }
    if (!win.BarcodeDetector) {
      setCameraStatus('Live browser QR decoding is not supported on this browser. Point a USB QR scanner at the input box below or select the member.');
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
              if (code.rawValue && resolveRawCode(code.rawValue)) {
                return;
              }
            }
          }
        } catch {
          // Continue scanning frames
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
      setCameraStatus('Camera permission was denied or no webcam was found. Use the QR scanner input or search below.');
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setScanError(null);
    if (matchingCards.length === 1) {
      onSelectCard(matchingCards[0]);
      onClose();
      return;
    }
    resolveRawCode(scanInput);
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
              <h2 className="text-base font-semibold text-slate-900">
                Scan Customer Loyalty QR / Lookup Card
              </h2>
              <p className="text-xs text-slate-500">
                Scan QR code with camera or USB scanner, or search verified members.
              </p>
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
                <span>Point customer digital card QR code at camera...</span>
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
              <span>Start Camera QR Scanner</span>
            </button>
          )}

          <form onSubmit={handleFormSubmit} className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              QR Code / Card Number / Member Name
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
                  placeholder="VRX-CARD:VRX-MEM-123456 or customer name..."
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
              >
                Verify Card
              </button>
            </div>
          </form>

          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-500">
              Verified Registered Members ({matchingCards.length})
            </p>
            {matchingCards.length === 0 ? (
              <div className="rounded-lg border border-slate-200 p-4 text-center text-xs text-slate-500">
                No active loyalty card matches &quot;{scanInput}&quot;. Register the customer first to issue a digital card.
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 divide-y divide-slate-100 max-h-52 overflow-y-auto">
                {matchingCards.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => {
                      stopCamera();
                      onSelectCard(card);
                      onClose();
                    }}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50/70 transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {card.fullName}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                        {card.cardNumber} · {card.mobileNumber} · {card.tier}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-xs font-mono font-semibold text-emerald-700 tabular-nums">
                        {formatPoints(card.pointsBalance)} pts
                      </span>
                      <span className="block text-[10px] text-slate-400">
                        Select
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
