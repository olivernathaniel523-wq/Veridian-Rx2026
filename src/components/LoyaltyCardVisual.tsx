import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Award, Download, ShieldCheck, X } from 'lucide-react';
import { useBranding } from '../context/BrandingContext';
import { formatCurrency, formatLoyaltyQrPayload, formatPoints } from '../lib/validation';
import type { LoyaltyCard } from '../types/pharmacy';

export function LoyaltyCardVisual({
  card,
  compact = false,
}: {
  card: LoyaltyCard;
  compact?: boolean;
}) {
  const { pharmacyName } = useBranding();
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const qrValue = formatLoyaltyQrPayload(card.cardNumber);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrValue, {
      width: compact ? 140 : 200,
      margin: 1,
      color: {
        dark: '#0B1220',
        light: '#FFFFFF',
      },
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
  }, [qrValue, compact]);

  return (
    <div
      className={`rounded-2xl bg-[#0B1220] text-white border border-slate-800 shadow-lg overflow-hidden ${
        compact ? 'p-4' : 'p-6'
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-emerald-400 text-xs font-medium">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Verified Digital Loyalty Card</span>
          </div>
          <h3 className="text-lg font-bold tracking-tight text-white mt-1 truncate">
            {pharmacyName}
          </h3>
        </div>
        <span className="px-2.5 py-1 rounded-md bg-emerald-700/30 border border-emerald-600/40 text-emerald-300 text-xs font-medium whitespace-nowrap">
          {card.tier}
        </span>
      </div>

      <div className="mt-5 flex flex-col sm:flex-row sm:items-end justify-between gap-5">
        <div className="space-y-3 min-w-0 flex-1">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-400">
              Cardholder
            </p>
            <p className="text-base font-semibold text-white truncate">
              {card.fullName}
            </p>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              {card.mobileNumber}
              {card.address ? ` · ${card.address}` : ''}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-1">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-400">
                Card Number
              </p>
              <p className="text-xs font-mono font-semibold text-slate-100 tracking-wide mt-0.5">
                {card.cardNumber}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-400">
                Available Points
              </p>
              <p className="text-xl font-bold font-mono text-emerald-400 tabular-nums leading-tight">
                {formatPoints(card.pointsBalance)} pts
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl p-2 shrink-0 self-start sm:self-end flex flex-col items-center">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR Code for ${card.cardNumber}`}
              className={compact ? 'w-24 h-24' : 'w-28 h-28'}
            />
          ) : (
            <div
              className={`${compact ? 'w-24 h-24' : 'w-28 h-28'} bg-slate-100 rounded flex items-center justify-center text-[10px] text-slate-500`}
            >
              QR Loading
            </div>
          )}
          <span className="text-[10px] font-mono text-slate-700 mt-1">
            SCAN AT POS
          </span>
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>₱100 = 1.00 pt · ₱50 = 0.50 pt · ₱500 = ₱5.00</span>
        <span className="font-mono tabular-nums">
          Lifetime Spend: {formatCurrency(card.lifetimeSpend)}
        </span>
      </div>
    </div>
  );
}

export function DigitalLoyaltyCardModal({
  card,
  onClose,
}: {
  card: LoyaltyCard;
  onClose: () => void;
}) {
  const { pharmacyName } = useBranding();
  const [downloading, setDownloading] = useState(false);

  async function handleDownloadPng() {
    setDownloading(true);
    try {
      const qrDataUrl = await QRCode.toDataURL(formatLoyaltyQrPayload(card.cardNumber), {
        width: 240,
        margin: 1,
        color: { dark: '#0B1220', light: '#FFFFFF' },
      });

      const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = qrDataUrl;
      });

      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 520;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#0B1220';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 4;
      ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);

      ctx.fillStyle = '#34D399';
      ctx.font = '600 22px system-ui, sans-serif';
      ctx.fillText('VERIFIED DIGITAL LOYALTY CARD', 48, 64);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 38px system-ui, sans-serif';
      ctx.fillText(pharmacyName, 48, 114);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 20px system-ui, sans-serif';
      ctx.fillText('CARDHOLDER NAME', 48, 190);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 34px system-ui, sans-serif';
      ctx.fillText(card.fullName, 48, 232);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = '500 22px system-ui, sans-serif';
      ctx.fillText(`${card.mobileNumber} · Tier: ${card.tier}`, 48, 270);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 18px system-ui, sans-serif';
      ctx.fillText('CARD NUMBER', 48, 340);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 26px monospace';
      ctx.fillText(card.cardNumber, 48, 376);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 18px system-ui, sans-serif';
      ctx.fillText('POINTS BALANCE', 360, 340);
      ctx.fillStyle = '#34D399';
      ctx.font = '700 32px monospace';
      ctx.fillText(`${formatPoints(card.pointsBalance)} pts`, 360, 378);

      // QR Box
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(620, 145, 226, 256);
      ctx.drawImage(qrImg, 633, 158, 200, 200);
      ctx.fillStyle = '#0F172A';
      ctx.font = '700 16px monospace';
      ctx.fillText('SCAN AT POS', 674, 386);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 18px system-ui, sans-serif';
      ctx.fillText('Earn 1.00 pt per ₱100 spent (₱50 = 0.50 pts · ₱500 = ₱5.00 value).', 48, 466);

      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${card.cardNumber}.png`;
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
      <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Customer Digital Loyalty Card
              </h2>
              <p className="text-xs text-slate-500">
                Scan this QR code at POS Checkout to earn and redeem loyalty points.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
            aria-label="Close card preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <LoyaltyCardVisual card={card} />

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <span className="text-slate-500 block">Registered Address</span>
            <span className="font-medium text-slate-900">{card.address}</span>
          </div>
          <div>
            <span className="text-slate-500 block">Email / Birthdate</span>
            <span className="font-medium text-slate-900">
              {card.email || '—'} {card.birthdate ? `· ${card.birthdate}` : ''}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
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
            onClick={() => void handleDownloadPng()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            <span>{downloading ? 'Preparing...' : 'Download Card PNG'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
