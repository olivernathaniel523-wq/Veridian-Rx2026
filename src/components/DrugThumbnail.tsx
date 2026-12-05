import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Pill, Trash2 } from 'lucide-react';
import { compressDrugImageFile } from '../lib/imageUtils';

export function DrugThumbnail({
  imageUrl,
  alt,
  size = 'md',
}: {
  imageUrl?: string;
  alt: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [imageUrl]);

  const dims =
    size === 'sm'
      ? 'w-9 h-9 rounded-lg'
      : size === 'lg'
        ? 'w-14 h-14 rounded-xl'
        : 'w-11 h-11 rounded-lg';

  const iconSize = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';

  if (imageUrl && !imgError) {
    return (
      <div
        className={`${dims} shrink-0 border border-slate-200 bg-white overflow-hidden flex items-center justify-center`}
      >
        <img
          src={imageUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dims} shrink-0 border border-slate-200 bg-slate-100/80 text-slate-400 flex items-center justify-center`}
      aria-hidden="true"
    >
      <Pill className={iconSize} />
    </div>
  );
}

export function DrugImagePicker({
  imageUrl,
  onChange,
  label = 'Drug Product Photo',
}: {
  imageUrl: string;
  onChange: (nextUrl: string) => void;
  label?: string;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setProcessing(true);
    try {
      const compressed = await compressDrugImageFile(file);
      onChange(compressed);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to process image.');
    } finally {
      setProcessing(false);
      e.target.value = '';
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-700">{label}</span>
        {imageUrl && (
          <button
            type="button"
            onClick={() => {
              setUploadError(null);
              onChange('');
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:text-red-800"
          >
            <Trash2 className="w-3 h-3" />
            <span>Remove Photo</span>
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <DrugThumbnail imageUrl={imageUrl} alt="Drug preview" size="lg" />

        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleFileSelect(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={processing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <ImagePlus className="w-3.5 h-3.5 text-emerald-700" />
              <span>{processing ? 'Processing...' : imageUrl ? 'Change Photo' : 'Upload Photo'}</span>
            </button>
            <span className="text-[11px] text-slate-500">
              Auto-compressed &amp; saved with drug record
            </span>
          </div>

          <input
            type="text"
            value={imageUrl.startsWith('data:image/') ? '' : imageUrl}
            onChange={(e) => {
              setUploadError(null);
              onChange(e.target.value);
            }}
            placeholder={
              imageUrl.startsWith('data:image/')
                ? 'Uploaded image saved (or paste an https:// image URL to replace)'
                : 'Or paste image URL (https://...)'
            }
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
          />
        </div>
      </div>

      {uploadError && (
        <p className="text-xs text-red-700">{uploadError}</p>
      )}
    </div>
  );
}
