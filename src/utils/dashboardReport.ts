// =========================================================================
// src/utils/dashboardReport.ts
// Global Date Range Helpers (Asia/Jakarta) + CSV Report Exporter
// =========================================================================

export type DashboardDatePreset = 'today' | '7d' | 'month' | 'custom';

export interface DashboardDateRange {
  preset: DashboardDatePreset;
  startDate: string; // YYYY-MM-DD (Asia/Jakarta)
  endDate: string;   // YYYY-MM-DD (Asia/Jakarta), inclusive
}

export interface DashboardDateBoundaries {
  startDate: string;
  endDate: string;
  startIso: string;
  endExclusiveIso: string;
  prevStartDate: string;
  prevEndDate: string;
  prevStartIso: string;
  spanDays: number;
  isSingleDay: boolean;
  label: string;
  comparisonLabel: string;
}

export interface PaymentMethodBreakdown {
  Cash: { amount: number; count: number; percentage: number };
  QRIS: { amount: number; count: number; percentage: number };
  BankTransfer: { amount: number; count: number; percentage: number };
  totalAmount: number;
  totalCount: number;
}

export interface DashboardReportPayload {
  dateRange: DashboardDateBoundaries;
  kpis: {
    totalRevenue: number;
    previousRevenue: number;
    revenueGrowthPercent: number;
    totalTransactions: number;
    previousTransactions: number;
    averageTicketSize: number;
    totalDiscount: number;
    guestRatioPercent: number;
  };
  paymentBreakdown: PaymentMethodBreakdown;
  topServices: Array<{ name: string; count: number; percentage: number }>;
}

export function getJakartaTodayDateStr(referenceDate: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(referenceDate);
  const y = parts.find((p) => p.type === 'year')!.value;
  const m = parts.find((p) => p.type === 'month')!.value;
  const d = parts.find((p) => p.type === 'day')!.value;
  return `${y}-${m}-${d}`;
}

export function addDaysToDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const yr = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const da = String(dt.getUTCDate()).padStart(2, '0');
  return `${yr}-${mo}-${da}`;
}

export function diffDaysInclusive(startDate: string, endDate: string): number {
  const [sy, sm, sd] = startDate.split('-').map((n) => parseInt(n, 10));
  const [ey, em, ed] = endDate.split('-').map((n) => parseInt(n, 10));
  const sMs = Date.UTC(sy, sm - 1, sd);
  const eMs = Date.UTC(ey, em - 1, ed);
  return Math.max(1, Math.round((eMs - sMs) / 86400000) + 1);
}

export function buildPresetDateRange(
  preset: DashboardDatePreset,
  todayStr: string = getJakartaTodayDateStr()
): DashboardDateRange {
  if (preset === '7d') {
    return {
      preset: '7d',
      startDate: addDaysToDateStr(todayStr, -6),
      endDate: todayStr,
    };
  }
  if (preset === 'month') {
    const [y, m] = todayStr.split('-');
    return {
      preset: 'month',
      startDate: `${y}-${m}-01`,
      endDate: todayStr,
    };
  }
  return {
    preset: preset === 'custom' ? 'custom' : 'today',
    startDate: todayStr,
    endDate: todayStr,
  };
}

export function formatShortIndonesianDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${String(d).padStart(2, '0')} ${months[(m - 1) % 12]} ${y}`;
}

export function resolveDashboardDateBoundaries(
  range: DashboardDateRange,
  todayStr: string = getJakartaTodayDateStr()
): DashboardDateBoundaries {
  const rawStart = range.startDate || todayStr;
  const rawEnd = range.endDate || rawStart;
  const [startDate, endDate] = rawStart <= rawEnd ? [rawStart, rawEnd] : [rawEnd, rawStart];

  const spanDays = diffDaysInclusive(startDate, endDate);
  const isSingleDay = startDate === endDate;
  const endNextDate = addDaysToDateStr(endDate, 1);
  const prevEndDate = addDaysToDateStr(startDate, -1);
  const prevStartDate = addDaysToDateStr(startDate, -spanDays);

  const label = isSingleDay
    ? startDate === todayStr
      ? `Hari Ini (${formatShortIndonesianDate(startDate)})`
      : formatShortIndonesianDate(startDate)
    : `${formatShortIndonesianDate(startDate)} – ${formatShortIndonesianDate(endDate)}`;

  const comparisonLabel =
    isSingleDay && startDate === todayStr
      ? 'dari kemarin'
      : isSingleDay
        ? 'dari hari sebelumnya'
        : `dari ${spanDays} hari sebelumnya`;

  return {
    startDate,
    endDate,
    startIso: `${startDate}T00:00:00+07:00`,
    endExclusiveIso: `${endNextDate}T00:00:00+07:00`,
    prevStartDate,
    prevEndDate,
    prevStartIso: `${prevStartDate}T00:00:00+07:00`,
    spanDays,
    isSingleDay,
    label,
    comparisonLabel,
  };
}

export function enumerateDateRange(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const total = Math.min(diffDaysInclusive(startDate, endDate), 366);
  for (let i = 0; i < total; i++) {
    dates.push(addDaysToDateStr(startDate, i));
  }
  return dates;
}

export function formatRupiah(amount: number): string {
  const rounded = Math.round(Number(amount) || 0);
  const prefix = rounded < 0 ? '-Rp ' : 'Rp ';
  return `${prefix}${Math.abs(rounded).toLocaleString('id-ID')}`;
}

function csvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function csvRow(values: Array<string | number | null | undefined>): string {
  return values.map(csvCell).join(',');
}

export function buildReportFilename(dateRange: DashboardDateBoundaries): string {
  const suffix =
    dateRange.startDate === dateRange.endDate
      ? dateRange.startDate
      : `${dateRange.startDate}_sd_${dateRange.endDate}`;
  return `laporan-dashboard-${suffix}.csv`;
}

export function buildDashboardCsv(report: DashboardReportPayload): string {
  const lines: string[] = [
    csvRow(['RINGKASAN DASHBOARD BARBERDESK', report.dateRange.label]),
    csvRow(['Metrik', 'Nilai']),
    csvRow(['Total Pendapatan (IDR)', Math.round(report.kpis.totalRevenue)]),
    csvRow(['Total Transaksi Selesai', report.kpis.totalTransactions]),
    csvRow(['Rata-rata Nilai Nota (IDR)', Math.round(report.kpis.averageTicketSize)]),
    csvRow(['Total Diskon Member (IDR)', Math.round(report.kpis.totalDiscount)]),
    csvRow(['Rasio Tamu Walk-in (%)', report.kpis.guestRatioPercent]),
    '',
    csvRow(['METODE PEMBAYARAN', 'Jumlah Nota', 'Nominal (IDR)', 'Porsi (%)']),
    csvRow(['Tunai (Cash)', report.paymentBreakdown.Cash.count, Math.round(report.paymentBreakdown.Cash.amount), report.paymentBreakdown.Cash.percentage]),
    csvRow(['QRIS', report.paymentBreakdown.QRIS.count, Math.round(report.paymentBreakdown.QRIS.amount), report.paymentBreakdown.QRIS.percentage]),
    csvRow(['Transfer Bank', report.paymentBreakdown.BankTransfer.count, Math.round(report.paymentBreakdown.BankTransfer.amount), report.paymentBreakdown.BankTransfer.percentage]),
    '',
    csvRow(['LAYANAN & PRODUK TERFAVORIT', 'Qty Terjual', 'Porsi (%)']),
    ...report.topServices.map((s) => csvRow([s.name, s.count, s.percentage])),
  ];

  return `\uFEFF${lines.join('\n')}`;
}

export function downloadDashboardCsv(report: DashboardReportPayload): void {
  const csv = buildDashboardCsv(report);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = buildReportFilename(report.dateRange);
  link.click();
  URL.revokeObjectURL(url);
}
