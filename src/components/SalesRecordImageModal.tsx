import { useState } from 'react';
import { Calendar, Clock, Download, Image as ImageIcon, X } from 'lucide-react';
import { useBranding } from '../context/BrandingContext';
import type { PeriodSalesReport } from '../lib/salesAnalytics';
import { calculateMarginPct, formatCurrency } from '../lib/validation';
import { formatReceiptDateTime } from './DigitalReceiptModal';
import { DrugThumbnail } from './DrugThumbnail';

async function loadCanvasImage(src?: string): Promise<HTMLImageElement | null> {
  if (!src || !src.startsWith('data:image/')) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function SalesRecordImageModal({
  report,
  showProfit = true,
  onClose,
}: {
  report: PeriodSalesReport;
  showProfit?: boolean;
  onClose: () => void;
}) {
  const { pharmacyName, tagline } = useBranding();
  const [downloading, setDownloading] = useState(false);

  const visibleProducts = report.productsSold.slice(0, 14);
  const visibleReceipts = report.receipts.slice(0, 10);
  const hasBuckets = report.childBuckets.length > 0 && report.scope !== 'daily';
  const marginPct = calculateMarginPct(report.totalCost, report.totalRevenue);

  async function handleDownloadReportPng() {
    setDownloading(true);
    try {
      const loadedThumbs = await Promise.all(
        visibleProducts.map((p) => loadCanvasImage(p.imageUrl))
      );
      const width = 760;
      const bucketRows = hasBuckets ? report.childBuckets.length : 0;
      const prodRows = Math.max(1, visibleProducts.length);
      const receiptRows = report.scope === 'daily' ? visibleReceipts.length : 0;

      const headerHeight = 238;
      const bucketSectionHeight = hasBuckets ? 54 + bucketRows * 34 : 0;
      const prodSectionHeight = 62 + prodRows * 42;
      const receiptSectionHeight =
        receiptRows > 0 ? 60 + receiptRows * 34 : 0;
      const footerHeight = 76;

      const height =
        headerHeight +
        bucketSectionHeight +
        prodSectionHeight +
        receiptSectionHeight +
        footerHeight;

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);

      // Dark header band
      ctx.fillStyle = '#0B1220';
      ctx.fillRect(0, 0, width, 118);

      ctx.fillStyle = '#34D399';
      ctx.font = '700 12px system-ui, sans-serif';
      const badgeLabel =
        report.scope === 'monthly'
          ? 'MONTHLY SALES RECORD'
          : report.scope === 'weekly'
            ? 'WEEKLY SALES RECORD'
            : report.scope === 'daily'
              ? 'DAILY SALES RECORD'
              : 'PHARMACY SALES RECORD';
      ctx.fillText(badgeLabel, 36, 36);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 26px system-ui, sans-serif';
      ctx.fillText(pharmacyName, 36, 72);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 13px system-ui, sans-serif';
      ctx.fillText(
        `${report.periodTitle}  ·  ${tagline || 'Pharmacy Operations'}`,
        36,
        98
      );

      // KPI Summary box
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.fillRect(36, 138, width - 72, 82);
      ctx.strokeRect(36, 138, width - 72, 82);

      const cols = showProfit ? 4 : 3;
      const colW = (width - 72) / cols;
      const kpis: Array<{ label: string; value: string; accent?: string }> = [
        {
          label: 'Total Sales',
          value: formatCurrency(report.totalRevenue),
          accent: '#047857',
        },
        ...(showProfit
          ? [
              {
                label: `Gross Profit (${marginPct}%)`,
                value: formatCurrency(report.grossProfit),
                accent: '#0F172A',
              },
            ]
          : []),
        { label: 'Receipts', value: String(report.receiptCount) },
        { label: 'Units Sold', value: String(report.totalUnits) },
      ];

      kpis.forEach((k, idx) => {
        const x = 52 + idx * colW;
        ctx.fillStyle = '#64748B';
        ctx.font = '500 11px system-ui, sans-serif';
        ctx.fillText(k.label, x, 164);

        ctx.fillStyle = k.accent || '#0F172A';
        ctx.font = '700 18px monospace';
        ctx.fillText(k.value, x, 194);
      });

      let y = 246;

      // Period breakdown (Weeks in month OR Days in week)
      if (hasBuckets) {
        ctx.fillStyle = '#475569';
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.fillText(
          report.scope === 'monthly'
            ? 'WEEKLY BREAKDOWN'
            : report.scope === 'weekly'
              ? 'DAILY BREAKDOWN'
              : 'MONTHLY BREAKDOWN',
          36,
          y
        );
        y += 14;

        ctx.strokeStyle = '#E2E8F0';
        ctx.beginPath();
        ctx.moveTo(36, y);
        ctx.lineTo(width - 36, y);
        ctx.stroke();
        y += 22;

        for (const b of report.childBuckets) {
          ctx.fillStyle = '#0F172A';
          ctx.font = '600 13px system-ui, sans-serif';
          ctx.fillText(`${b.label} (${b.subLabel})`, 36, y);

          ctx.fillStyle = '#64748B';
          ctx.font = '500 12px monospace';
          const metaStr = `${b.receiptCount} receipts · ${b.totalUnits} units`;
          ctx.fillText(metaStr, 360, y);

          ctx.fillStyle = b.totalRevenue > 0 ? '#047857' : '#94A3B8';
          ctx.font = '700 13px monospace';
          const revStr = formatCurrency(b.totalRevenue);
          ctx.fillText(revStr, width - 36 - ctx.measureText(revStr).width, y);

          y += 34;
        }
        y += 12;
      }

      // Products sold breakdown
      ctx.fillStyle = '#475569';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText(
        `PRODUCTS SOLD (${report.productsSold.length} ITEM${report.productsSold.length === 1 ? '' : 'S'})`,
        36,
        y
      );
      y += 14;

      ctx.strokeStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.moveTo(36, y);
      ctx.lineTo(width - 36, y);
      ctx.stroke();
      y += 24;

      if (visibleProducts.length === 0) {
        ctx.fillStyle = '#64748B';
        ctx.font = '500 13px system-ui, sans-serif';
        ctx.fillText('No sales recorded for this period.', 36, y);
        y += 32;
      } else {
        visibleProducts.forEach((prod, idx) => {
          const thumb = loadedThumbs[idx];
          const textX = thumb ? 74 : 36;
          if (thumb) {
            ctx.drawImage(thumb, 36, y - 12, 28, 28);
            ctx.strokeStyle = '#E2E8F0';
            ctx.strokeRect(36, y - 12, 28, 28);
          }

          ctx.fillStyle = '#0F172A';
          ctx.font = '600 13px system-ui, sans-serif';
          ctx.fillText(prod.name.slice(0, 40), textX, y);

          ctx.fillStyle = '#64748B';
          ctx.font = '500 11px monospace';
          const detail =
            prod.unitPrice > 0
              ? `${prod.qty} sold × ${formatCurrency(prod.unitPrice)}`
              : `${prod.qty} sold`;
          ctx.fillText(detail, textX, y + 16);

          ctx.fillStyle = '#0F172A';
          ctx.font = '700 13px monospace';
          const amtStr =
            prod.revenue > 0 ? formatCurrency(prod.revenue) : `${prod.qty}×`;
          ctx.fillText(amtStr, width - 36 - ctx.measureText(amtStr).width, y + 6);

          y += 42;
        });
      }

      // Daily individual checkout timestamps
      if (receiptRows > 0) {
        y += 10;
        ctx.fillStyle = '#475569';
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.fillText('DAILY CHECKOUT TIMESTAMPS', 36, y);
        y += 14;

        ctx.strokeStyle = '#E2E8F0';
        ctx.beginPath();
        ctx.moveTo(36, y);
        ctx.lineTo(width - 36, y);
        ctx.stroke();
        y += 22;

        for (const rec of visibleReceipts) {
          const dt = formatReceiptDateTime(rec);
          ctx.fillStyle = '#0F172A';
          ctx.font = '600 12px monospace';
          ctx.fillText(rec.receiptNumber, 36, y);

          ctx.fillStyle = '#047857';
          ctx.font = '500 12px monospace';
          ctx.fillText(dt.timeLabel, 200, y);

          ctx.fillStyle = '#475569';
          ctx.font = '500 12px system-ui, sans-serif';
          ctx.fillText(`${rec.customerRef.slice(0, 22)} · ${rec.paymentMethod}`, 340, y);

          ctx.fillStyle = '#0F172A';
          ctx.font = '700 12px monospace';
          const totStr = formatCurrency(rec.totalAmount);
          ctx.fillText(totStr, width - 36 - ctx.measureText(totStr).width, y);

          y += 34;
        }
      }

      y += 16;
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 11px system-ui, sans-serif';
      const generatedAt = new Date().toLocaleString('en-PH');
      ctx.fillText(
        `Generated ${generatedAt} · ${pharmacyName} Sales Record`,
        36,
        y
      );

      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${pharmacyName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${report.fileSlug}-sales.png`;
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
      <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        {/* Dark Clinical Header */}
        <div className="bg-[#0B1220] text-white px-6 py-5 rounded-t-2xl flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 uppercase tracking-wider">
              <ImageIcon className="w-3.5 h-3.5" />
              <span>
                {report.scope === 'monthly'
                  ? 'Monthly Sales Record Image'
                  : report.scope === 'weekly'
                    ? 'Weekly Sales Record Image'
                    : report.scope === 'daily'
                      ? 'Daily Sales Record Image'
                      : 'Sales Record Image'}
              </span>
            </div>
            <h2 className="text-xl font-bold tracking-tight text-white mt-1 truncate">
              {pharmacyName}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>{report.periodTitle}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-md"
            aria-label="Close sales record image modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* KPI Summary Card */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs tabular-nums">
            <div>
              <span className="text-slate-500 block">Total Sales</span>
              <span className="text-base font-bold font-mono text-emerald-700 mt-0.5 block">
                {formatCurrency(report.totalRevenue)}
              </span>
            </div>
            {showProfit && (
              <div>
                <span className="text-slate-500 block">Gross Profit ({marginPct}%)</span>
                <span className="text-base font-bold font-mono text-slate-900 mt-0.5 block">
                  {formatCurrency(report.grossProfit)}
                </span>
              </div>
            )}
            <div>
              <span className="text-slate-500 block">Receipts</span>
              <span className="text-base font-bold font-mono text-slate-900 mt-0.5 block">
                {report.receiptCount}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Units Sold</span>
              <span className="text-base font-bold font-mono text-slate-900 mt-0.5 block">
                {report.totalUnits}
              </span>
            </div>
          </div>

          {/* Weekly or Daily Breakdown */}
          {hasBuckets && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                {report.scope === 'monthly'
                  ? 'Weekly Breakdown'
                  : report.scope === 'weekly'
                    ? 'Daily Breakdown'
                    : 'Monthly Breakdown'}
              </h3>
              <div className="rounded-xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
                {report.childBuckets.map((bucket) => (
                  <div
                    key={bucket.key}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900">{bucket.label}</span>
                      <span className="text-slate-500 ml-2">{bucket.subLabel}</span>
                    </div>
                    <div className="flex items-center gap-4 font-mono tabular-nums">
                      <span className="text-slate-500 hidden sm:inline">
                        {bucket.receiptCount} receipts · {bucket.totalUnits} units
                      </span>
                      <span
                        className={`font-semibold ${
                          bucket.totalRevenue > 0 ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {formatCurrency(bucket.totalRevenue)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Products Sold with Product Photos */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Products Sold ({report.productsSold.length})
            </h3>
            {visibleProducts.length === 0 ? (
              <div className="rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                No product sales recorded in this period.
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
                {visibleProducts.map((prod, idx) => (
                  <div
                    key={`${prod.name}-${idx}`}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <DrugThumbnail imageUrl={prod.imageUrl} alt={prod.name} size="sm" />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{prod.name}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {prod.qty} sold
                          {prod.unitPrice > 0 ? ` × ${formatCurrency(prod.unitPrice)}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                      {prod.revenue > 0 ? formatCurrency(prod.revenue) : `${prod.qty}×`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Daily Receipts Timestamps Preview */}
          {report.scope === 'daily' && visibleReceipts.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Checkout Timestamps
              </h3>
              <div className="rounded-xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
                {visibleReceipts.map((rec) => {
                  const dt = formatReceiptDateTime(rec);
                  return (
                    <div
                      key={rec.id}
                      className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono font-semibold text-slate-900 shrink-0">
                          {rec.receiptNumber}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono text-emerald-700 shrink-0">
                          <Clock className="w-3 h-3" />
                          <span>{dt.timeLabel}</span>
                        </span>
                        <span className="text-slate-500 truncate hidden sm:inline">
                          {rec.customerRef} · {rec.paymentMethod}
                        </span>
                      </div>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                        {formatCurrency(rec.totalAmount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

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
              onClick={() => void handleDownloadReportPng()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              <span>{downloading ? 'Generating PNG...' : 'Download Sales Image PNG'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
