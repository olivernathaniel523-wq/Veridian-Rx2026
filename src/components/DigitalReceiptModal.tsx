import { useMemo, useState } from 'react';
import { Award, CheckCircle2, Clock, Download, Receipt, ShieldCheck, X } from 'lucide-react';
import { useBranding } from '../context/BrandingContext';
import { useDrugReferences } from '../context/DrugReferenceContext';
import { useInventory } from '../context/InventoryContext';
import { buildDrugImageLookup, findDrugImageUrl } from '../lib/salesAnalytics';
import { formatCurrency, formatPoints } from '../lib/validation';
import type { SaleLineItem, SaleReceipt } from '../types/pharmacy';
import { DrugThumbnail } from './DrugThumbnail';

export function parseSaleLineItems(receipt: SaleReceipt): SaleLineItem[] {
  if (receipt.lineItemsJson) {
    try {
      const parsed = JSON.parse(receipt.lineItemsJson) as unknown;
      if (Array.isArray(parsed)) {
        return parsed
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item) => ({
            name: String(item.name ?? 'Medication'),
            ndcCode: String(item.ndcCode ?? ''),
            qty: Number(item.qty ?? 1),
            unitPrice: Number(item.unitPrice ?? 0),
            lineTotal: Number(item.lineTotal ?? 0),
          }));
      }
    } catch {
      // Fallback to itemSummary parsing below
    }
  }

  return receipt.itemSummary
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const match = part.match(/^(.*?)\s+x(\d+)$/i);
      if (match) {
        return {
          name: match[1].trim(),
          ndcCode: '',
          qty: Number(match[2]),
          unitPrice: 0,
          lineTotal: 0,
        };
      }
      return {
        name: part,
        ndcCode: '',
        qty: 1,
        unitPrice: 0,
        lineTotal: 0,
      };
    });
}

export function formatReceiptDateTime(
  receipt: SaleReceipt,
  fallbackIso?: string
): { dateLabel: string; timeLabel: string; fullLabel: string; localDateKey: string } {
  const dateObj = receipt.createdAt
    ? receipt.createdAt.toDate()
    : fallbackIso
      ? new Date(fallbackIso)
      : null;

  if (!dateObj || Number.isNaN(dateObj.getTime())) {
    return {
      dateLabel: 'Pending sync',
      timeLabel: '—',
      fullLabel: 'Pending sync',
      localDateKey: '',
    };
  }

  const yyyy = dateObj.getFullYear();
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const dateLabel = dateObj.toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const timeLabel = dateObj.toLocaleTimeString('en-PH', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  return {
    dateLabel,
    timeLabel,
    fullLabel: `${dateLabel} · ${timeLabel}`,
    localDateKey: `${yyyy}-${mm}-${dd}`,
  };
}

async function loadCanvasImage(src?: string): Promise<HTMLImageElement | null> {
  if (!src || !src.startsWith('data:image/')) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function DigitalReceiptModal({
  receipt,
  fallbackIso,
  onClose,
}: {
  receipt: SaleReceipt;
  fallbackIso?: string;
  onClose: () => void;
}) {
  const { pharmacyName, tagline } = useBranding();
  const { medications } = useInventory();
  const { references } = useDrugReferences();
  const [downloading, setDownloading] = useState(false);

  const imageLookup = useMemo(
    () => buildDrugImageLookup(medications, references),
    [medications, references]
  );

  const lineItems = useMemo(
    () =>
      parseSaleLineItems(receipt).map((item) => ({
        ...item,
        imageUrl: findDrugImageUrl(imageLookup, item.name, item.ndcCode),
      })),
    [receipt, imageLookup]
  );
  const timestamp = useMemo(
    () => formatReceiptDateTime(receipt, fallbackIso),
    [receipt, fallbackIso]
  );

  const subtotal = receipt.subtotalAmount ?? receipt.totalAmount + (receipt.pointsRedeemed ?? 0);
  const pointsRedeemed = receipt.pointsRedeemed ?? 0;
  const pointsEarned = receipt.pointsEarned ?? 0;

  async function handleDownloadPng() {
    setDownloading(true);
    try {
      const loadedThumbs = await Promise.all(
        lineItems.map((item) => loadCanvasImage(item.imageUrl))
      );
      const width = 680;
      const rowHeight = 52;
      const headerHeight = 230;
      const footerHeight = 200;
      const height = headerHeight + Math.max(1, lineItems.length) * rowHeight + footerHeight;

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);

      ctx.fillStyle = '#0B1220';
      ctx.fillRect(0, 0, width, 112);

      ctx.fillStyle = '#34D399';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillText('OFFICIAL DIGITAL PHARMACY RECEIPT', 36, 36);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 26px system-ui, sans-serif';
      ctx.fillText(pharmacyName, 36, 72);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 13px system-ui, sans-serif';
      ctx.fillText(tagline || 'Pharmacy Operations & Dispensary', 36, 94);

      ctx.fillStyle = '#0F172A';
      ctx.font = '700 16px monospace';
      ctx.fillText(`Receipt: ${receipt.receiptNumber}`, 36, 146);

      ctx.fillStyle = '#475569';
      ctx.font = '500 13px system-ui, sans-serif';
      ctx.fillText(`Checkout Date & Time: ${timestamp.fullLabel}`, 36, 170);
      ctx.fillText(`Cashier: ${receipt.sellerName}   ·   Payment: ${receipt.paymentMethod}`, 36, 192);
      ctx.fillText(
        receipt.rxNumber
          ? `Customer: ${receipt.customerRef}   ·   Verified Rx: ${receipt.rxNumber}`
          : `Customer: ${receipt.customerRef}`,
        36,
        214
      );

      ctx.strokeStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.moveTo(36, 228);
      ctx.lineTo(width - 36, 228);
      ctx.stroke();

      let y = 256;
      lineItems.forEach((item, idx) => {
        const thumb = loadedThumbs[idx];
        const textX = thumb ? 78 : 36;
        if (thumb) {
          ctx.drawImage(thumb, 36, y - 14, 32, 32);
          ctx.strokeStyle = '#E2E8F0';
          ctx.strokeRect(36, y - 14, 32, 32);
        }

        ctx.fillStyle = '#0F172A';
        ctx.font = '600 14px system-ui, sans-serif';
        ctx.fillText(item.name.slice(0, 38), textX, y);

        ctx.fillStyle = '#64748B';
        ctx.font = '500 12px monospace';
        const priceDesc =
          item.unitPrice > 0
            ? `${item.qty} x ${formatCurrency(item.unitPrice)}`
            : `${item.qty} unit(s)`;
        ctx.fillText(priceDesc, textX, y + 18);

        ctx.fillStyle = '#0F172A';
        ctx.font = '700 14px monospace';
        const lineStr = item.lineTotal > 0 ? formatCurrency(item.lineTotal) : '—';
        const textWidth = ctx.measureText(lineStr).width;
        ctx.fillText(lineStr, width - 36 - textWidth, y + 8);

        y += rowHeight;
      });

      ctx.strokeStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.moveTo(36, y);
      ctx.lineTo(width - 36, y);
      ctx.stroke();

      y += 28;
      ctx.fillStyle = '#475569';
      ctx.font = '500 14px system-ui, sans-serif';
      ctx.fillText('Subtotal', 36, y);
      const subStr = formatCurrency(subtotal);
      ctx.fillText(subStr, width - 36 - ctx.measureText(subStr).width, y);

      if (pointsRedeemed > 0) {
        y += 24;
        ctx.fillStyle = '#047857';
        ctx.fillText(`Loyalty Points Redeemed (${formatPoints(pointsRedeemed)} pts)`, 36, y);
        const redStr = `-${formatCurrency(pointsRedeemed)}`;
        ctx.fillText(redStr, width - 36 - ctx.measureText(redStr).width, y);
      }

      y += 32;
      ctx.fillStyle = '#0F172A';
      ctx.font = '700 20px system-ui, sans-serif';
      ctx.fillText('Total Paid', 36, y);
      const totStr = formatCurrency(receipt.totalAmount);
      ctx.font = '700 20px monospace';
      ctx.fillText(totStr, width - 36 - ctx.measureText(totStr).width, y);

      if (pointsEarned > 0) {
        y += 28;
        ctx.fillStyle = '#047857';
        ctx.font = '600 13px system-ui, sans-serif';
        ctx.fillText(`Loyalty Points Earned: +${formatPoints(pointsEarned)} pts`, 36, y);
      }

      y += 34;
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 12px system-ui, sans-serif';
      ctx.fillText('Thank you for trusting us with your pharmacy care.', 36, y);

      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${receipt.receiptNumber}-digital-receipt.png`;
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
      <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        {/* Receipt Dark Header */}
        <div className="bg-[#0B1220] text-white px-6 py-5 rounded-t-2xl flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
              <Receipt className="w-3.5 h-3.5" />
              <span>Digital Pharmacy Receipt</span>
            </div>
            <h2 className="text-xl font-bold tracking-tight text-white mt-1 truncate">
              {pharmacyName}
            </h2>
            {tagline && (
              <p className="text-xs text-slate-400 mt-0.5 truncate">{tagline}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-md"
            aria-label="Close digital receipt"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Receipt Metadata */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-slate-500 block">Receipt Number</span>
              <span className="font-mono font-semibold text-slate-900 text-sm">
                {receipt.receiptNumber}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Checkout Date &amp; Time</span>
              <span className="font-mono font-medium text-slate-900 inline-flex items-center gap-1 mt-0.5">
                <Clock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>{timestamp.fullLabel}</span>
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Customer / Member</span>
              <span className="font-medium text-slate-900">{receipt.customerRef}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Cashier &amp; Payment</span>
              <span className="font-medium text-slate-900">
                {receipt.sellerName} · {receipt.paymentMethod}
              </span>
            </div>
            {receipt.rxNumber && (
              <div className="sm:col-span-2 pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                <span className="text-slate-500 inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Verified Prescription (Rx)</span>
                </span>
                <span className="font-mono font-semibold text-emerald-800">
                  {receipt.rxNumber}
                </span>
              </div>
            )}
          </div>

          {/* Itemized Products Sold */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Products Sold ({receipt.totalUnits} unit{receipt.totalUnits === 1 ? '' : 's'})
              </h3>
              <span className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{receipt.status}</span>
              </span>
            </div>

            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                    <th className="py-2.5 px-3.5">Product</th>
                    <th className="py-2.5 px-3 text-right">Qty × Price</th>
                    <th className="py-2.5 px-3.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {lineItems.map((item, idx) => (
                    <tr key={`${item.name}-${idx}`}>
                      <td className="py-2.5 px-3.5">
                        <div className="flex items-center gap-2.5">
                          <DrugThumbnail imageUrl={item.imageUrl} alt={item.name} size="sm" />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900">{item.name}</p>
                            {item.ndcCode && (
                              <p className="font-mono text-[11px] text-slate-400">
                                {item.ndcCode}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {item.unitPrice > 0
                          ? `${item.qty} × ${formatCurrency(item.unitPrice)}`
                          : `×${item.qty}`}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {item.lineTotal > 0 ? formatCurrency(item.lineTotal) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Totals & Loyalty Summary */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2 text-sm">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">{formatCurrency(subtotal)}</span>
            </div>

            {pointsRedeemed > 0 && (
              <div className="flex items-center justify-between text-xs text-emerald-700 font-medium">
                <span>Loyalty Points Redeemed ({formatPoints(pointsRedeemed)} pts)</span>
                <span className="font-mono tabular-nums">
                  -{formatCurrency(pointsRedeemed)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-200">
              <span className="font-semibold text-slate-900">Total Amount Paid</span>
              <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                {formatCurrency(receipt.totalAmount)}
              </span>
            </div>

            {(receipt.loyaltyCardNumber || pointsEarned > 0) && (
              <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-emerald-800 font-medium">
                  <Award className="w-3.5 h-3.5 text-emerald-700" />
                  <span>
                    Card {receipt.loyaltyCardNumber || 'Linked'}
                  </span>
                </span>
                <span className="font-mono font-semibold text-emerald-700">
                  +{formatPoints(pointsEarned)} pt(s) earned
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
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
              <span>{downloading ? 'Saving...' : 'Download Receipt PNG'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
