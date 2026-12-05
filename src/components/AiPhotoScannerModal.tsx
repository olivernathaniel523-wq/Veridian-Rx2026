import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileImage,
  Loader2,
  RefreshCw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  scanProductImageWithAi,
  type ScannedProductResult,
} from '../lib/aiScannerService';

interface AiPhotoScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScanComplete: (result: ScannedProductResult) => void;
}

export function AiPhotoScannerModal({
  isOpen,
  onClose,
  onScanComplete,
}: AiPhotoScannerModalProps) {
  const [mode, setMode] = useState<'upload' | 'camera'>('upload');
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Stop camera when closed or switched
  useEffect(() => {
    if (!isOpen || mode !== 'camera') {
      stopCamera();
    }
  }, [isOpen, mode]);

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }

  async function startCamera() {
    setError(null);
    try {
      stopCamera();
      const constraints: MediaStreamConstraints = {
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err: any) {
      setError(
        'Unable to access camera. Please allow camera permissions or upload an image file instead.'
      );
      setCameraActive(false);
    }
  }

  async function captureCameraSnapshot() {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'captured_product.jpg', { type: 'image/jpeg' });
      const dataUrl = canvas.toDataURL('image/jpeg');
      setPreviewImage(dataUrl);
      stopCamera();
      await processImageFile(file);
    }, 'image/jpeg', 0.9);
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPreviewImage(reader.result as string);
    reader.readAsDataURL(file);
    await processImageFile(file);
  }

  async function processImageFile(file: File) {
    setScanning(true);
    setError(null);
    try {
      const result = await scanProductImageWithAi(file);
      onScanComplete(result);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to analyze product image with AI.');
    } finally {
      setScanning(false);
    }
  }

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-linear-to-r from-emerald-50/60 via-teal-50/30 to-white">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-700 text-white rounded-xl shadow-xs">
              <Sparkles className="w-5 h-5 text-emerald-200" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-1.5">
                <span>AI Product Picture Auto-Fill</span>
                <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                  Gemini 4
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Scan or photograph any medicine box, blister pack, or bottle label.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
              <p className="font-semibold mb-0.5">Scan Error</p>
              <p>{error}</p>
            </div>
          )}

          {/* Mode Switcher */}
          <div className="flex p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setMode('upload');
                stopCamera();
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-all ${
                mode === 'upload'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Photo / File</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('camera');
                void startCamera();
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-all ${
                mode === 'camera'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Camera className="w-3.5 h-3.5 text-emerald-700" />
              <span>Live Camera Snap</span>
            </button>
          </div>

          {/* Camera View Mode */}
          {mode === 'camera' && (
            <div className="space-y-3">
              <div className="relative rounded-xl overflow-hidden bg-slate-950 aspect-4/3 flex items-center justify-center border border-slate-300">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />

                {/* Target overlay reticle */}
                <div className="absolute inset-6 border-2 border-dashed border-emerald-400/80 rounded-xl pointer-events-none flex flex-col justify-between p-3">
                  <div className="flex justify-between text-[11px] font-mono text-emerald-300 bg-black/40 px-2 py-0.5 rounded self-start">
                    Align medicine label here
                  </div>
                  <div className="text-[10px] text-white/80 text-center bg-black/40 rounded px-2 py-0.5">
                    Clear lighting gives best generic &amp; strength accuracy
                  </div>
                </div>

                {scanning && (
                  <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-xs flex flex-col items-center justify-center p-4 text-center">
                    <Loader2 className="w-8 h-8 text-emerald-400 animate-spin mb-3" />
                    <p className="text-sm font-semibold text-white">
                      AI is Reading Product Picture...
                    </p>
                    <p className="text-xs text-slate-300 mt-1 max-w-xs">
                      Extracting brand, active ingredients, dosage form, batch, and Philippine pricing...
                    </p>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={startCamera}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Restart Camera</span>
                </button>
                <button
                  type="button"
                  disabled={!cameraActive || scanning}
                  onClick={captureCameraSnapshot}
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-xl shadow transition-colors"
                >
                  <Camera className="w-4 h-4" />
                  <span>Snap &amp; Fill Info</span>
                </button>
              </div>
            </div>
          )}

          {/* File Upload Mode */}
          {mode === 'upload' && (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileSelected}
                className="hidden"
              />

              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-emerald-300 hover:border-emerald-600 rounded-2xl p-6 text-center cursor-pointer bg-emerald-50/30 hover:bg-emerald-50/60 transition-all flex flex-col items-center justify-center group"
              >
                {previewImage ? (
                  <div className="space-y-3 w-full flex flex-col items-center">
                    <img
                      src={previewImage}
                      alt="Product preview"
                      className="max-h-48 rounded-xl object-contain shadow-md border border-slate-200"
                    />
                    <p className="text-xs font-medium text-emerald-800">
                      Click to choose a different photo
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform shadow-xs">
                      <FileImage className="w-7 h-7" />
                    </div>
                    <p className="text-sm font-semibold text-slate-900">
                      Take Photo or Browse Picture
                    </p>
                    <p className="text-xs text-slate-500 mt-1 max-w-xs">
                      Supports phone camera capture, JPG, PNG, WEBP, or blister pack screenshots.
                    </p>
                    <div className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 text-white rounded-lg text-xs font-medium group-hover:bg-emerald-800 transition-colors shadow-xs">
                      <Camera className="w-3.5 h-3.5" />
                      <span>Snap or Upload Picture</span>
                    </div>
                  </>
                )}
              </div>

              {scanning && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex items-center gap-3">
                  <Loader2 className="w-5 h-5 text-emerald-700 animate-spin shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-emerald-950">
                      Gemini AI is reading and extracting product info...
                    </p>
                    <p className="text-[11px] text-emerald-800 mt-0.5 truncate">
                      Reading brand, generic ingredient, strength, manufacturer &amp; packaging.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* AI Features Checklist */}
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
            <p className="text-xs font-semibold text-slate-900 mb-2 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
              <span>What AI reads from the packaging picture:</span>
            </p>
            <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                Brand &amp; Generic Ingredients
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                Dosage Strength &amp; Form
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                Manufacturer &amp; Expiry Date
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                Box, Banig &amp; Unit Pricing
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
