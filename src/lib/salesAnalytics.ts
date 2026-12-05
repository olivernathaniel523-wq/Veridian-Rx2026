import {
  formatReceiptDateTime,
  parseSaleLineItems,
} from '../components/DigitalReceiptModal';
import type { DrugReferenceItem } from './drugReference';
import type { Medication, SaleReceipt } from '../types/pharmacy';

export type SalesPeriodScope = 'daily' | 'weekly' | 'monthly' | 'all';

export interface ProductSalesRollup {
  name: string;
  ndcCode: string;
  qty: number;
  unitPrice: number;
  revenue: number;
  imageUrl?: string;
}

export interface SalesBucketSummary {
  key: string;
  label: string;
  subLabel: string;
  drillDateKey: string; // YYYY-MM-DD inside this bucket
  receiptCount: number;
  totalUnits: number;
  totalRevenue: number;
  totalCost: number;
  grossProfit: number;
}

export interface PeriodSalesReport {
  scope: SalesPeriodScope;
  periodTitle: string;
  periodSubtitle: string;
  fileSlug: string;
  receiptCount: number;
  totalUnits: number;
  totalRevenue: number;
  totalCost: number;
  grossProfit: number;
  receipts: SaleReceipt[];
  productsSold: ProductSalesRollup[];
  childBuckets: SalesBucketSummary[];
}

export function getTodayDateKey(): string {
  const now = new Date();
  return toLocalDateKey(now);
}

export function getCurrentMonthKey(): string {
  return getTodayDateKey().slice(0, 7);
}

export function toLocalDateKey(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function parseLocalDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map((n) => Number(n));
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d, 12, 0, 0);
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const d = parseLocalDateKey(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateKey(d);
}

/** Returns Monday..Sunday bounds for the week containing `dateKey` */
export function getWeekBounds(dateKey: string): {
  startKey: string;
  endKey: string;
  label: string;
} {
  const d = parseLocalDateKey(dateKey);
  const dayOfWeek = d.getDay(); // 0=Sun, 1=Mon...
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const start = new Date(d);
  start.setDate(d.getDate() + diffToMonday);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);

  const fmtShort = (dt: Date) =>
    dt.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
  const fmtYear = end.getFullYear();

  return {
    startKey: toLocalDateKey(start),
    endKey: toLocalDateKey(end),
    label: `${fmtShort(start)} – ${fmtShort(end)}, ${fmtYear}`,
  };
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map((n) => Number(n));
  if (!y || !m) return monthKey;
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });
}

export function formatDayLabel(dateKey: string): string {
  const d = parseLocalDateKey(dateKey);
  return d.toLocaleDateString('en-PH', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function buildDrugImageLookup(
  medications: Medication[],
  references: DrugReferenceItem[]
): { byNdc: Map<string, string>; byName: Map<string, string> } {
  const byNdc = new Map<string, string>();
  const byName = new Map<string, string>();

  for (const m of medications) {
    if (m.imageUrl) {
      if (m.ndcCode) byNdc.set(m.ndcCode.trim().toLowerCase(), m.imageUrl);
      if (m.name) byName.set(m.name.trim().toLowerCase(), m.imageUrl);
    }
  }
  for (const r of references) {
    if (r.isCustom) {
      if (r.skuCode) byNdc.set(r.skuCode.trim().toLowerCase(), r.imageUrl || '');
      if (r.brandName) byName.set(r.brandName.trim().toLowerCase(), r.imageUrl || '');
    } else if (r.imageUrl) {
      if (r.skuCode) byNdc.set(r.skuCode.trim().toLowerCase(), r.imageUrl);
      if (r.brandName) byName.set(r.brandName.trim().toLowerCase(), r.imageUrl);
    }
  }

  return { byNdc, byName };
}

export function findDrugImageUrl(
  lookup: { byNdc: Map<string, string>; byName: Map<string, string> },
  name: string,
  ndcCode?: string
): string | undefined {
  const cleanNdc = ndcCode?.trim().toLowerCase();
  if (cleanNdc && lookup.byNdc.has(cleanNdc)) {
    return lookup.byNdc.get(cleanNdc);
  }
  const cleanName = name.trim().toLowerCase();
  if (lookup.byName.has(cleanName)) {
    return lookup.byName.get(cleanName);
  }
  return undefined;
}

export function buildPeriodSalesReport(params: {
  sales: SaleReceipt[];
  scope: SalesPeriodScope;
  selectedDate: string; // YYYY-MM-DD
  selectedMonth: string; // YYYY-MM
  imageLookup?: { byNdc: Map<string, string>; byName: Map<string, string> };
}): PeriodSalesReport {
  const { sales, scope, selectedDate, selectedMonth, imageLookup } = params;

  const weekBounds = getWeekBounds(selectedDate);

  const matchingSales = sales.filter((s) => {
    if (scope === 'all') return true;
    const { localDateKey } = formatReceiptDateTime(s);
    if (!localDateKey) return false;
    if (scope === 'daily') return localDateKey === selectedDate;
    if (scope === 'weekly') {
      return localDateKey >= weekBounds.startKey && localDateKey <= weekBounds.endKey;
    }
    return localDateKey.startsWith(selectedMonth);
  });

  let totalRevenue = 0;
  let totalCost = 0;
  let totalUnits = 0;

  const productMap = new Map<string, ProductSalesRollup>();
  const bucketMap = new Map<string, SalesBucketSummary>();

  // Pre-seed buckets for Monthly (weeks in month) or Weekly (7 days Mon-Sun)
  if (scope === 'monthly') {
    const [y, m] = selectedMonth.split('-').map((n) => Number(n));
    if (y && m) {
      const daysInMonth = new Date(y, m, 0).getDate();
      let weekIndex = 1;
      for (let startDay = 1; startDay <= daysInMonth; startDay += 7) {
        const endDay = Math.min(daysInMonth, startDay + 6);
        const startDateKey = `${selectedMonth}-${String(startDay).padStart(2, '0')}`;
        const endDateKey = `${selectedMonth}-${String(endDay).padStart(2, '0')}`;
        const monthShort = new Date(y, m - 1, 1).toLocaleDateString('en-PH', {
          month: 'short',
        });
        const key = `W${weekIndex}`;
        bucketMap.set(key, {
          key,
          label: `Week ${weekIndex}`,
          subLabel: `${monthShort} ${startDay} – ${monthShort} ${endDay}, ${y}`,
          drillDateKey: startDateKey,
          receiptCount: 0,
          totalUnits: 0,
          totalRevenue: 0,
          totalCost: 0,
          grossProfit: 0,
        });
        void endDateKey;
        weekIndex += 1;
      }
    }
  } else if (scope === 'weekly') {
    for (let i = 0; i < 7; i += 1) {
      const dayKey = addDaysToDateKey(weekBounds.startKey, i);
      const dObj = parseLocalDateKey(dayKey);
      bucketMap.set(dayKey, {
        key: dayKey,
        label: dObj.toLocaleDateString('en-PH', { weekday: 'short' }),
        subLabel: dObj.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }),
        drillDateKey: dayKey,
        receiptCount: 0,
        totalUnits: 0,
        totalRevenue: 0,
        totalCost: 0,
        grossProfit: 0,
      });
    }
  }

  for (const s of matchingSales) {
    totalRevenue += s.totalAmount;
    totalCost += s.totalCost;
    totalUnits += s.totalUnits;

    const { localDateKey } = formatReceiptDateTime(s);
    if (scope === 'monthly' && localDateKey) {
      const dayNum = Number(localDateKey.slice(8, 10)) || 1;
      const weekNum = Math.floor((dayNum - 1) / 7) + 1;
      const bucket = bucketMap.get(`W${weekNum}`);
      if (bucket) {
        bucket.receiptCount += 1;
        bucket.totalUnits += s.totalUnits;
        bucket.totalRevenue += s.totalAmount;
        bucket.totalCost += s.totalCost;
        bucket.grossProfit += s.totalAmount - s.totalCost;
      }
    } else if (scope === 'weekly' && localDateKey) {
      const bucket = bucketMap.get(localDateKey);
      if (bucket) {
        bucket.receiptCount += 1;
        bucket.totalUnits += s.totalUnits;
        bucket.totalRevenue += s.totalAmount;
        bucket.totalCost += s.totalCost;
        bucket.grossProfit += s.totalAmount - s.totalCost;
      }
    } else if (scope === 'all' && localDateKey) {
      const mKey = localDateKey.slice(0, 7);
      const prev = bucketMap.get(mKey);
      if (prev) {
        prev.receiptCount += 1;
        prev.totalUnits += s.totalUnits;
        prev.totalRevenue += s.totalAmount;
        prev.totalCost += s.totalCost;
        prev.grossProfit += s.totalAmount - s.totalCost;
      } else {
        bucketMap.set(mKey, {
          key: mKey,
          label: formatMonthLabel(mKey),
          subLabel: mKey,
          drillDateKey: `${mKey}-01`,
          receiptCount: 1,
          totalUnits: s.totalUnits,
          totalRevenue: s.totalAmount,
          totalCost: s.totalCost,
          grossProfit: s.totalAmount - s.totalCost,
        });
      }
    }

    const lines = parseSaleLineItems(s);
    for (const line of lines) {
      const mapKey = `${line.name}::${line.unitPrice}`;
      const prev = productMap.get(mapKey);
      const img = imageLookup
        ? findDrugImageUrl(imageLookup, line.name, line.ndcCode)
        : undefined;
      if (prev) {
        prev.qty += line.qty;
        prev.revenue += line.lineTotal;
        if (!prev.imageUrl && img) prev.imageUrl = img;
      } else {
        productMap.set(mapKey, {
          name: line.name,
          ndcCode: line.ndcCode,
          qty: line.qty,
          unitPrice: line.unitPrice,
          revenue: line.lineTotal,
          imageUrl: img,
        });
      }
    }
  }

  const productsSold = Array.from(productMap.values()).sort((a, b) => b.qty - a.qty);
  const childBuckets = Array.from(bucketMap.values());

  const periodTitle =
    scope === 'monthly'
      ? `Monthly Sales · ${formatMonthLabel(selectedMonth)}`
      : scope === 'weekly'
        ? `Weekly Sales · ${weekBounds.label}`
        : scope === 'daily'
          ? `Daily Sales · ${formatDayLabel(selectedDate)}`
          : 'All Recorded Sales';

  const periodSubtitle =
    scope === 'monthly'
      ? 'Weekly breakdown & products dispensed this month'
      : scope === 'weekly'
        ? 'Day-by-day sales breakdown for this week'
        : scope === 'daily'
          ? 'Itemized daily checkout & product sales summary'
          : 'Complete pharmacy sales summary across all dates';

  const fileSlug =
    scope === 'monthly'
      ? `monthly-${selectedMonth}`
      : scope === 'weekly'
        ? `weekly-${weekBounds.startKey}`
        : scope === 'daily'
          ? `daily-${selectedDate}`
          : 'all-sales';

  return {
    scope,
    periodTitle,
    periodSubtitle,
    fileSlug,
    receiptCount: matchingSales.length,
    totalUnits,
    totalRevenue,
    totalCost,
    grossProfit: totalRevenue - totalCost,
    receipts: matchingSales,
    productsSold,
    childBuckets,
  };
}
