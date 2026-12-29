import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ClipboardList,
  Download,
  AlertTriangle,
  CheckCircle2,
  X,
  Clock,
  Wallet,
  Banknote,
  QrCode,
  Building2,
  FileText,
  Ban,
} from 'lucide-react';
import { CashShift } from '../../types';
import {
  addDaysToDateStr,
  formatRupiah,
  getJakartaTodayDateStr,
} from '../../utils/dashboardReport';

type ShiftRecapPreset = 'today' | '7d' | 'month' | 'all' | 'custom';

export interface ShiftRecapRow {
  id: string;
  operatorName: string;
  startTime: string;
  endTime: string | null;
  startingCash: number;
  expectedCash: number;
  actualCash: number | null;
  variance: number | null;
  closingNotes: string | null;
  status: 'Open' | 'Closed';
  txCount: number;
  voidCount: number;
  cashSales: number;
  qrisSales: number;
  transferSales: number;
  totalSales: number;
  isOfflinePending?: boolean;
}

interface ShiftRecapTabProps {
  isOnline: boolean;
  userRole: string;
  activeShift: CashShift | null;
  offlineQueue?: any[];
}

function formatJakartaDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    const dt = new Date(iso);
    if (isNaN(dt.getTime())) return '—';
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(dt);
  } catch {
    return '—';
  }
}

function formatShiftDuration(startIso: string, endIso: string | null): string {
  const startMs = new Date(startIso).getTime();
  const endMs = endIso ? new Date(endIso).getTime() : Date.now();
  if (isNaN(startMs) || isNaN(endMs)) return '—';
  const diffMin = Math.max(0, Math.floor((endMs - startMs) / 60000));
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hours === 0) return `${mins} mnt`;
  return `${hours}j ${mins}m`;
}

function describeVariance(status: 'Open' | 'Closed', variance: number | null): string {
  if (status !== 'Closed' || variance === null) return 'Masih Aktif';
  if (Math.round(variance) === 0) return 'Sesuai (Rp 0)';
  if (variance > 0) return `Surplus +Rp ${Math.round(variance).toLocaleString('id-ID')}`;
  return `Defisit -Rp ${Math.abs(Math.round(variance)).toLocaleString('id-ID')}`;
}

function getRangeBounds(
  preset: ShiftRecapPreset,
  selectedMonth: string,
  customStart: string,
  customEnd: string,
  todayStr: string
): { startIso: string | null; endExclusiveIso: string | null } {
  if (preset === 'today') {
    return {
      startIso: `${todayStr}T00:00:00+07:00`,
      endExclusiveIso: `${addDaysToDateStr(todayStr, 1)}T00:00:00+07:00`,
    };
  }
  if (preset === '7d') {
    return {
      startIso: `${addDaysToDateStr(todayStr, -6)}T00:00:00+07:00`,
      endExclusiveIso: `${addDaysToDateStr(todayStr, 1)}T00:00:00+07:00`,
    };
  }
  if (preset === 'month') {
    const ym = /^\d{4}-\d{2}$/.test(selectedMonth) ? selectedMonth : todayStr.slice(0, 7);
    const [yStr, mStr] = ym.split('-');
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10);
    const nextY = m === 12 ? y + 1 : y;
    const nextM = m === 12 ? 1 : m + 1;
    return {
      startIso: `${ym}-01T00:00:00+07:00`,
      endExclusiveIso: `${nextY}-${String(nextM).padStart(2, '0')}-01T00:00:00+07:00`,
    };
  }
  if (preset === 'custom') {
    const s = customStart || todayStr;
    const e = customEnd || s;
    const [from, to] = s <= e ? [s, e] : [e, s];
    return {
      startIso: `${from}T00:00:00+07:00`,
      endExclusiveIso: `${addDaysToDateStr(to, 1)}T00:00:00+07:00`,
    };
  }
  return { startIso: null, endExclusiveIso: null };
}

function csvCell(val: string | number | null | undefined): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export default function ShiftRecapTab({
  isOnline,
  userRole,
  activeShift,
  offlineQueue = [],
}: ShiftRecapTabProps) {
  const isOwner = userRole === 'Owner/Manager';
  const todayStr = useMemo(() => getJakartaTodayDateStr(), []);

  const [preset, setPreset] = useState<ShiftRecapPreset>('today');
  const [selectedMonth, setSelectedMonth] = useState(todayStr.slice(0, 7));
  const [customStart, setCustomStart] = useState(todayStr);
  const [customEnd, setCustomEnd] = useState(todayStr);
  const [filterMode, setFilterMode] = useState<'all' | 'discrepancy'>('all');

  const [onlineRows, setOnlineRows] = useState<ShiftRecapRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedShift, setSelectedShift] = useState<ShiftRecapRow | null>(null);

  const fetchShiftRecap = useCallback(async () => {
    if (!isOnline) {
      setIsLoading(false);
      setErrorMsg(null);
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    try {
      const { supabase, isSupabaseReady } = await import('../../lib/supabaseClient');
      if (!isSupabaseReady) {
        setIsLoading(false);
        return;
      }

      const { startIso, endExclusiveIso } = getRangeBounds(preset, selectedMonth, customStart, customEnd, todayStr);

      let shiftQuery = supabase
        .from('cash_shifts')
        .select(`
          id,
          cashier_id,
          operator_name,
          start_time,
          end_time,
          starting_cash,
          expected_cash,
          actual_cash,
          closing_notes,
          status,
          users:cashier_id (
            nama_lengkap
          )
        `)
        .order('start_time', { ascending: false })
        .limit(200);

      if (startIso) shiftQuery = shiftQuery.gte('start_time', startIso);
      if (endExclusiveIso) shiftQuery = shiftQuery.lt('start_time', endExclusiveIso);

      const { data: shiftsData, error: shiftErr } = await shiftQuery;
      if (shiftErr) throw shiftErr;

      const shifts = shiftsData || [];
      const shiftIds = shifts.map((s: any) => s.id).filter(Boolean);

      const rollupByShift: Record<
        string,
        { txCount: number; voidCount: number; cashSales: number; qrisSales: number; transferSales: number }
      > = {};

      if (shiftIds.length > 0) {
        const { data: txData, error: txErr } = await supabase
          .from('transactions')
          .select('id, shift_id, payment_method, total_amount, status')
          .in('shift_id', shiftIds);

        if (txErr) {
          console.warn('[ShiftRecap] Failed to fetch shift transactions rollup:', txErr);
        } else {
          (txData || []).forEach((tx: any) => {
            if (!tx.shift_id) return;
            if (!rollupByShift[tx.shift_id]) {
              rollupByShift[tx.shift_id] = {
                txCount: 0,
                voidCount: 0,
                cashSales: 0,
                qrisSales: 0,
                transferSales: 0,
              };
            }
            const bucket = rollupByShift[tx.shift_id];
            if (tx.status === 'Voided') {
              bucket.voidCount += 1;
              return;
            }
            if (tx.status !== 'Done') return;

            const amt = Number(tx.total_amount) || 0;
            bucket.txCount += 1;
            if (tx.payment_method === 'Cash') bucket.cashSales += amt;
            else if (tx.payment_method === 'QRIS') bucket.qrisSales += amt;
            else if (tx.payment_method === 'Bank Transfer') bucket.transferSales += amt;
          });
        }
      }

      const mapped: ShiftRecapRow[] = shifts.map((s: any) => {
        const joinedUser = Array.isArray(s.users) ? s.users[0] : s.users;
        const operatorName = s.operator_name?.trim() || joinedUser?.nama_lengkap?.trim() || 'Kasir';
        const status: 'Open' | 'Closed' = s.status === 'Closed' ? 'Closed' : 'Open';
        const startingCash = Number(s.starting_cash) || 0;
        const expectedCash = Number(s.expected_cash) || 0;
        const actualCash = s.actual_cash !== null && s.actual_cash !== undefined ? Number(s.actual_cash) : null;
        const variance = status === 'Closed' && actualCash !== null ? actualCash - expectedCash : null;
        const r = rollupByShift[s.id] || {
          txCount: 0,
          voidCount: 0,
          cashSales: 0,
          qrisSales: 0,
          transferSales: 0,
        };

        return {
          id: s.id,
          operatorName,
          startTime: s.start_time,
          endTime: s.end_time || null,
          startingCash,
          expectedCash,
          actualCash,
          variance,
          closingNotes: s.closing_notes || null,
          status,
          txCount: r.txCount,
          voidCount: r.voidCount,
          cashSales: r.cashSales,
          qrisSales: r.qrisSales,
          transferSales: r.transferSales,
          totalSales: r.cashSales + r.qrisSales + r.transferSales,
        };
      });

      setOnlineRows(mapped);
    } catch (err: any) {
      console.error('[ShiftRecap] Error loading shifts:', err);
      setErrorMsg(err?.message || 'Gagal memuat rekap shift.');
    } finally {
      setIsLoading(false);
    }
  }, [isOnline, preset, selectedMonth, customStart, customEnd, todayStr]);

  useEffect(() => {
    fetchShiftRecap();
  }, [fetchShiftRecap]);

  useEffect(() => {
    const handleRefresh = () => fetchShiftRecap();
    window.addEventListener('shift-updated', handleRefresh);
    window.addEventListener('global-sync-complete', handleRefresh);
    return () => {
      window.removeEventListener('shift-updated', handleRefresh);
      window.removeEventListener('global-sync-complete', handleRefresh);
    };
  }, [fetchShiftRecap]);

  const mergedRows = useMemo(() => {
    const pendingCloseMap = new Map<string, any>();
    const pendingTxByShift: Record<string, { count: number; cash: number; qris: number; transfer: number }> = {};

    (offlineQueue || []).forEach((item: any) => {
      if (item.type === 'CLOSE_CASH_SHIFT' && item.metadata?.shift_id) {
        pendingCloseMap.set(item.metadata.shift_id, item.metadata);
      } else if (item.type === 'CREATE_TRANSACTION' && item.metadata?.shift_id) {
        const sid = item.metadata.shift_id;
        if (!pendingTxByShift[sid]) pendingTxByShift[sid] = { count: 0, cash: 0, qris: 0, transfer: 0 };
        const amt = Number(item.metadata.total_amount) || 0;
        pendingTxByShift[sid].count += 1;
        if (item.metadata.payment_method === 'Cash') pendingTxByShift[sid].cash += amt;
        else if (item.metadata.payment_method === 'QRIS') pendingTxByShift[sid].qris += amt;
        else if (item.metadata.payment_method === 'Bank Transfer') pendingTxByShift[sid].transfer += amt;
      }
    });

    const rowMap = new Map<string, ShiftRecapRow>();

    onlineRows.forEach((row) => {
      const pendingClose = pendingCloseMap.get(row.id);
      const pendingTx = pendingTxByShift[row.id];
      const extraCash = pendingTx?.cash || 0;
      const extraQris = pendingTx?.qris || 0;
      const extraTransfer = pendingTx?.transfer || 0;

      const status: 'Open' | 'Closed' = pendingClose ? 'Closed' : row.status;
      const expectedCash =
        pendingClose?.expected_cash !== undefined
          ? Number(pendingClose.expected_cash)
          : row.expectedCash + extraCash;
      const actualCash =
        pendingClose?.actual_cash !== undefined ? Number(pendingClose.actual_cash) : row.actualCash;
      const endTime = pendingClose?.end_time || row.endTime;
      const closingNotes =
        pendingClose?.closing_notes !== undefined ? pendingClose.closing_notes : row.closingNotes;
      const variance = status === 'Closed' && actualCash !== null ? actualCash - expectedCash : null;

      rowMap.set(row.id, {
        ...row,
        status,
        expectedCash,
        actualCash,
        endTime,
        closingNotes,
        variance,
        txCount: row.txCount + (pendingTx?.count || 0),
        cashSales: row.cashSales + extraCash,
        qrisSales: row.qrisSales + extraQris,
        transferSales: row.transferSales + extraTransfer,
        totalSales: row.totalSales + extraCash + extraQris + extraTransfer,
        isOfflinePending: Boolean(pendingClose),
      });
    });

    if (activeShift?.id && !rowMap.has(activeShift.id)) {
      const startTime = activeShift.start_time || new Date().toISOString();
      const { startIso, endExclusiveIso } = getRangeBounds(preset, selectedMonth, customStart, customEnd, todayStr);
      const t = new Date(startTime).getTime();
      const inRange =
        (!startIso || t >= new Date(startIso).getTime()) &&
        (!endExclusiveIso || t < new Date(endExclusiveIso).getTime());

      if (inRange) {
        const pendingTx = pendingTxByShift[activeShift.id];
        const cashSales = pendingTx?.cash || 0;
        const qrisSales = pendingTx?.qris || 0;
        const transferSales = pendingTx?.transfer || 0;
        rowMap.set(activeShift.id, {
          id: activeShift.id,
          operatorName: activeShift.operator_name || 'Kasir',
          startTime,
          endTime: activeShift.end_time || null,
          startingCash: Number(activeShift.starting_cash) || 0,
          expectedCash: Number(activeShift.expected_cash) || Number(activeShift.starting_cash) || 0,
          actualCash: activeShift.actual_cash !== undefined ? Number(activeShift.actual_cash) : null,
          variance: null,
          closingNotes: activeShift.closing_notes || null,
          status: activeShift.status || 'Open',
          txCount: pendingTx?.count || 0,
          voidCount: 0,
          cashSales,
          qrisSales,
          transferSales,
          totalSales: cashSales + qrisSales + transferSales,
          isOfflinePending: !isOnline,
        });
      }
    }

    return Array.from(rowMap.values()).sort(
      (a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()
    );
  }, [onlineRows, offlineQueue, activeShift, preset, selectedMonth, customStart, customEnd, todayStr, isOnline]);

  const summary = useMemo(() => {
    let closedShifts = 0;
    let discrepancyCount = 0;
    let netVariance = 0;
    mergedRows.forEach((r) => {
      if (r.status === 'Closed') {
        closedShifts += 1;
        if (r.variance !== null) {
          netVariance += r.variance;
          if (Math.round(r.variance) !== 0) discrepancyCount += 1;
        }
      }
    });
    return {
      totalShifts: mergedRows.length,
      closedShifts,
      discrepancyCount,
      netVariance,
    };
  }, [mergedRows]);

  const filteredRows = useMemo(() => {
    return mergedRows.filter((r) => {
      if (filterMode === 'discrepancy') {
        if (r.status !== 'Closed' || r.variance === null || Math.round(r.variance) === 0) return false;
      }
      return true;
    });
  }, [mergedRows, filterMode]);

  const handleExportCsv = () => {
    const headers = [
      'Waktu Buka (WIB)',
      'Waktu Tutup (WIB)',
      'Operator',
      'Status',
      'Nota Selesai',
      'Nota Void',
      'Penjualan Tunai (IDR)',
      'Penjualan QRIS (IDR)',
      'Penjualan Transfer (IDR)',
      'Total Omset (IDR)',
      'Modal Awal (IDR)',
      'Ekspektasi Kas (IDR)',
      'Kas Fisik (IDR)',
      'Selisih Kas (IDR)',
      'Keterangan Selisih',
      'Catatan Tutup Shift',
    ];

    const rows = filteredRows.map((r) =>
      [
        formatJakartaDateTime(r.startTime),
        r.endTime ? formatJakartaDateTime(r.endTime) : 'Masih Aktif',
        r.operatorName,
        r.status === 'Closed' ? 'Ditutup' : 'Aktif',
        r.txCount,
        r.voidCount,
        Math.round(r.cashSales),
        Math.round(r.qrisSales),
        Math.round(r.transferSales),
        Math.round(r.totalSales),
        Math.round(r.startingCash),
        Math.round(r.expectedCash),
        r.actualCash !== null ? Math.round(r.actualCash) : '',
        r.variance !== null ? Math.round(r.variance) : '',
        describeVariance(r.status, r.variance),
        r.closingNotes || '',
      ]
        .map(csvCell)
        .join(',')
    );

    const csv = `\uFEFF${[headers.map(csvCell).join(','), ...rows].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rekap-shift-${preset}-${todayStr}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const presetOptions: Array<{ key: ShiftRecapPreset; label: string }> = [
    { key: 'today', label: 'Hari Ini' },
    { key: '7d', label: '7 Hari' },
    { key: 'month', label: 'Bulan' },
    { key: 'all', label: 'Semua' },
    { key: 'custom', label: 'Kustom' },
  ];

  return (
    <div className="flex flex-col gap-4 flex-1 min-h-0" id="shift-recap-tab">
      {/* Filter Bar */}
      <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl p-3 sm:p-3.5 shadow-premium-sm flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap bg-[#EFE3D3] p-1 rounded-xl border border-[#DFCEB8] gap-1">
            {presetOptions.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPreset(opt.key)}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold tracking-wide transition-all cursor-pointer ${
                  preset === opt.key
                    ? 'bg-[#6F4E37] text-[#FCF9F4] shadow-sm'
                    : 'text-[#6E5A4B] hover:text-[#141414] hover:bg-[#FCF9F4]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {preset === 'month' && (
            <input
              type="month"
              aria-label="Pilih bulan rekap shift"
              value={selectedMonth}
              max={todayStr.slice(0, 7)}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="min-h-[40px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-2.5 py-1.5 text-base font-semibold text-[#141414] focus:outline-none focus:border-[#6F4E37]"
            />
          )}

          {preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="date"
                aria-label="Tanggal mulai rekap shift"
                value={customStart}
                max={todayStr}
                onChange={(e) => setCustomStart(e.target.value)}
                className="min-h-[40px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-2.5 py-1.5 text-base font-semibold text-[#141414] focus:outline-none focus:border-[#6F4E37]"
              />
              <span className="text-xs font-bold text-[#6E5A4B]">–</span>
              <input
                type="date"
                aria-label="Tanggal akhir rekap shift"
                value={customEnd}
                max={todayStr}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="min-h-[40px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-2.5 py-1.5 text-base font-semibold text-[#141414] focus:outline-none focus:border-[#6F4E37]"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex bg-[#EFE3D3] p-1 rounded-xl border border-[#DFCEB8] gap-1">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                filterMode === 'all'
                  ? 'bg-[#6F4E37] text-[#FCF9F4] shadow-sm'
                  : 'text-[#6E5A4B] hover:text-[#141414]'
              }`}
            >
              Semua ({summary.totalShifts})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('discrepancy')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                filterMode === 'discrepancy'
                  ? 'bg-[#6F4E37] text-[#FCF9F4] shadow-sm'
                  : 'text-[#6E5A4B] hover:text-[#141414]'
              }`}
            >
              Berselisih ({summary.discrepancyCount})
            </button>
          </div>

          {isOwner && (
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredRows.length === 0}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#6F4E37] hover:bg-[#583C29] disabled:opacity-50 text-[#FCF9F4] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl p-4 shadow-premium-sm">
          <span className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B] block">Shift Ditutup</span>
          <span className="text-xl font-extrabold font-mono text-[#141414] mt-1 block">
            {summary.closedShifts}{' '}
            <span className="text-sm font-semibold text-[#7A6758]">/ {summary.totalShifts} shift</span>
          </span>
        </div>

        <div
          className={`border rounded-2xl p-4 shadow-premium-sm ${
            summary.discrepancyCount > 0
              ? 'bg-amber-50 border-amber-200'
              : 'bg-emerald-50/70 border-emerald-200'
          }`}
        >
          <span className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B] flex items-center gap-1.5">
            {summary.discrepancyCount > 0 ? (
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            )}
            Shift Berselisih
          </span>
          <span
            className={`text-xl font-extrabold font-mono mt-1 block ${
              summary.discrepancyCount > 0 ? 'text-amber-800' : 'text-emerald-700'
            }`}
          >
            {summary.discrepancyCount} shift
          </span>
        </div>

        <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl p-4 shadow-premium-sm">
          <span className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B] block">Akumulasi Selisih Kas</span>
          <span
            className={`text-xl font-extrabold font-mono mt-1 block ${
              summary.netVariance < 0
                ? 'text-red-600'
                : summary.netVariance > 0
                  ? 'text-emerald-700'
                  : 'text-[#141414]'
            }`}
          >
            {summary.netVariance === 0
              ? 'Sesuai (Rp 0)'
              : summary.netVariance > 0
                ? `+${formatRupiah(summary.netVariance)}`
                : formatRupiah(summary.netVariance)}
          </span>
        </div>
      </div>

      {/* Table Card */}
      <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl shadow-premium-sm overflow-hidden flex-1 flex flex-col min-h-[260px]">
        {errorMsg ? (
          <div className="p-8 text-center text-red-700 text-sm font-semibold">{errorMsg}</div>
        ) : isLoading && filteredRows.length === 0 ? (
          <div className="p-10 text-center text-[#7A6758] text-sm font-semibold">Memuat rekap shift...</div>
        ) : filteredRows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <ClipboardList className="w-8 h-8 text-[#7A6758]/60 mx-auto" />
            <p className="text-base font-semibold text-[#4A3323]">
              {filterMode === 'discrepancy'
                ? 'Tidak ada shift berselisih pada periode ini.'
                : 'Belum ada riwayat shift pada periode ini.'}
            </p>
            <p className="text-sm text-[#7A6758]">
              {!isOnline
                ? 'Mode offline aktif: hanya menampilkan shift lokal yang belum tersinkron.'
                : 'Setiap sesi buka dan tutup shift kasir akan tercatat otomatis di sini.'}
            </p>
          </div>
        ) : (
          <div className="flex-1">
            {/* Mobile compact cards (< 640px) */}
            <div className="sm:hidden divide-y divide-[#E8D8C3]">
              {filteredRows.map((row) => {
                const isClosed = row.status === 'Closed';
                const varianceClass = !isClosed || row.variance === null
                  ? 'bg-[#F5EDE2] text-[#6E5A4B] border-[#DFCEB8]'
                  : Math.round(row.variance) === 0
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : row.variance > 0
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-red-50 text-red-700 border-red-200';
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => setSelectedShift(row)}
                    className="w-full text-left p-4 bg-[#FCF9F4] hover:bg-[#FAF5EE] space-y-2 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-[#141414] flex items-center gap-1.5">
                          <span>{row.operatorName}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${isClosed ? 'bg-[#EFE3D3] text-[#4A3323]' : 'bg-emerald-100 text-emerald-800'}`}>
                            {isClosed ? 'Tutup' : 'Aktif'}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-[#6E5A4B] mt-0.5">
                          {formatJakartaDateTime(row.startTime)} · {formatShiftDuration(row.startTime, row.endTime)}
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold font-mono border ${varianceClass}`}>
                        {describeVariance(row.status, row.variance)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                      <div><span className="text-[#7A6758] font-sans">Omset:</span> <strong>{formatRupiah(row.totalSales)}</strong></div>
                      <div className="text-right"><span className="text-[#7A6758] font-sans">Fisik:</span> <strong>{row.actualCash !== null ? formatRupiah(row.actualCash) : '—'}</strong></div>
                    </div>
                    {row.closingNotes && <p className="text-xs text-[#4A3B31] line-clamp-2">{row.closingNotes}</p>}
                  </button>
                );
              })}
            </div>

            {/* Tablet & Desktop table (>= 640px) — fits 100% inside card with zero horizontal scroll */}
            <table className="hidden sm:table w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#EFE3D3] text-[#4A3323] text-[11px] font-bold uppercase tracking-wider border-b border-[#DFCEB8]">
                  <th className="py-3 px-3">Shift &amp; Operator</th>
                  <th className="py-3 px-3 text-right">Omset / Nota</th>
                  <th className="py-3 px-3 text-right">Kas Ekspektasi</th>
                  <th className="py-3 px-3 text-right">Kas Fisik</th>
                  <th className="py-3 px-3 text-right">Selisih</th>
                  <th className="py-3 px-3">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8D8C3] text-sm">
                {filteredRows.map((row) => {
                  const isClosed = row.status === 'Closed';
                  const varianceClass = !isClosed || row.variance === null
                    ? 'bg-[#F5EDE2] text-[#6E5A4B] border-[#DFCEB8]'
                    : Math.round(row.variance) === 0
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : row.variance > 0
                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                        : 'bg-red-50 text-red-700 border-red-200';

                  return (
                    <tr
                      key={row.id}
                      onClick={() => setSelectedShift(row)}
                      className="bg-[#FCF9F4] hover:bg-[#FAF5EE] transition-colors cursor-pointer align-top"
                    >
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-[#141414]">{row.operatorName}</span>
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${
                              isClosed ? 'bg-[#EFE3D3] text-[#4A3323]' : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {isClosed ? 'Tutup' : 'Aktif'}
                          </span>
                          {row.isOfflinePending && (
                            <span className="text-[10px] font-bold uppercase bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                              Pending
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-[#6E5A4B] mt-1">
                          {formatJakartaDateTime(row.startTime)}
                        </div>
                        <div className="font-mono text-[11px] text-[#7A6758]">
                          s/d {row.endTime ? formatJakartaDateTime(row.endTime) : 'Sekarang'} ({formatShiftDuration(row.startTime, row.endTime)})
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="font-mono font-bold text-[#141414]">{formatRupiah(row.totalSales)}</div>
                        <div className="text-[11px] text-[#7A6758] mt-0.5">
                          {row.txCount} nota{row.voidCount > 0 ? ` · ${row.voidCount} void` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="font-mono font-semibold text-[#141414]">{formatRupiah(row.expectedCash)}</div>
                        <div className="font-mono text-[11px] text-[#7A6758] mt-0.5">
                          Modal {formatRupiah(row.startingCash)}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-[#141414]">
                        {row.actualCash !== null ? formatRupiah(row.actualCash) : '—'}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <span className={`inline-block px-2 py-1 rounded-full text-[11px] font-bold font-mono border ${varianceClass}`}>
                          {describeVariance(row.status, row.variance)}
                        </span>
                      </td>
                      <td className="py-3 px-3 max-w-[180px] break-words">
                        {row.closingNotes ? (
                          <span className="text-xs text-[#4A3B31] line-clamp-2" title={row.closingNotes}>
                            {row.closingNotes}
                          </span>
                        ) : (
                          <span className="text-xs text-[#9C8B7A]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Shift Detail Modal */}
      {selectedShift && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-[#141414]/60 backdrop-blur-sm"
            onClick={() => setSelectedShift(null)}
          />
          <div className="relative bg-[#FCF9F4] border border-[#DFCEB8] rounded-3xl max-w-lg w-full p-6 shadow-premium-lg max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#DFCEB8]">
              <div>
                <h3 className="text-lg font-bold text-[#141414] font-display flex items-center gap-2">
                  <ClipboardList className="w-5 h-5 text-[#6F4E37]" />
                  Detail Rekap Shift
                </h3>
                <p className="text-sm font-semibold text-[#6E5A4B] mt-0.5">
                  Operator: <strong className="text-[#141414]">{selectedShift.operatorName}</strong>
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup detail shift"
                onClick={() => setSelectedShift(null)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#6E5A4B] hover:text-[#141414] hover:bg-[#E8D8C3] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm bg-[#FAF5EE] border border-[#DFCEB8] rounded-2xl p-4">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#6E5A4B] flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Buka Shift
                </span>
                <span className="font-mono font-semibold text-[#141414] mt-0.5 block">
                  {formatJakartaDateTime(selectedShift.startTime)}
                </span>
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#6E5A4B] flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Tutup Shift
                </span>
                <span className="font-mono font-semibold text-[#141414] mt-0.5 block">
                  {selectedShift.endTime ? formatJakartaDateTime(selectedShift.endTime) : 'Masih Aktif'}
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B] flex items-center gap-1.5">
                <Wallet className="w-4 h-4 text-[#6F4E37]" />
                Rincian Penjualan Shift ({selectedShift.txCount} Nota Selesai)
              </h4>
              <div className="bg-[#FAF5EE] border border-[#DFCEB8] rounded-2xl p-4 space-y-2.5 text-sm">
                <div className="flex justify-between items-center">
                  <span className="text-[#4A3B31] flex items-center gap-2"><Banknote className="w-4 h-4 text-[#6F4E37]" /> Tunai (Cash)</span>
                  <span className="font-mono font-bold text-[#141414]">{formatRupiah(selectedShift.cashSales)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#4A3B31] flex items-center gap-2"><QrCode className="w-4 h-4 text-emerald-700" /> QRIS</span>
                  <span className="font-mono font-bold text-[#141414]">{formatRupiah(selectedShift.qrisSales)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#4A3B31] flex items-center gap-2"><Building2 className="w-4 h-4 text-[#141414]" /> Transfer Bank</span>
                  <span className="font-mono font-bold text-[#141414]">{formatRupiah(selectedShift.transferSales)}</span>
                </div>
                <div className="flex justify-between items-center pt-2.5 border-t border-[#DFCEB8] font-bold">
                  <span className="text-[#141414]">Total Omset Shift</span>
                  <span className="font-mono text-base text-[#6F4E37]">{formatRupiah(selectedShift.totalSales)}</span>
                </div>
                {selectedShift.voidCount > 0 && (
                  <div className="flex justify-between items-center text-xs text-red-700 pt-1">
                    <span className="flex items-center gap-1.5 font-semibold"><Ban className="w-3.5 h-3.5" /> Transaksi Void di Shift Ini</span>
                    <span className="font-mono font-bold">{selectedShift.voidCount} nota</span>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B]">Rekonsiliasi Laci Tunai</h4>
              <div className="bg-[#FAF5EE] border border-[#DFCEB8] rounded-2xl p-4 space-y-2.5 text-sm">
                <div className="flex justify-between items-center">
                  <span className="text-[#4A3B31]">Modal Awal Laci</span>
                  <span className="font-mono font-semibold text-[#141414]">{formatRupiah(selectedShift.startingCash)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#4A3B31]">Ekspektasi Kas Tunai</span>
                  <span className="font-mono font-bold text-[#141414]">{formatRupiah(selectedShift.expectedCash)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#4A3B31]">Kas Fisik Aktual</span>
                  <span className="font-mono font-bold text-[#141414]">
                    {selectedShift.actualCash !== null ? formatRupiah(selectedShift.actualCash) : 'Belum ditutup'}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2.5 border-t border-[#DFCEB8]">
                  <span className="font-bold text-[#141414]">Selisih (Variance)</span>
                  <span
                    className={`font-mono font-bold ${
                      selectedShift.variance === null
                        ? 'text-[#6E5A4B]'
                        : selectedShift.variance < 0
                          ? 'text-red-600'
                          : 'text-emerald-700'
                    }`}
                  >
                    {describeVariance(selectedShift.status, selectedShift.variance)}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B] flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-[#6F4E37]" />
                Catatan Tutup Shift
              </h4>
              <div className="bg-[#FAF5EE] border border-[#DFCEB8] rounded-2xl p-3.5 text-sm text-[#4A3B31]">
                {selectedShift.closingNotes ? (
                  <p className="whitespace-pre-wrap leading-relaxed">{selectedShift.closingNotes}</p>
                ) : (
                  <p className="text-[#9C8B7A] italic">Tidak ada catatan yang ditulis saat tutup shift.</p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedShift(null)}
              className="w-full min-h-[48px] rounded-xl bg-[#6F4E37] hover:bg-[#583C29] text-[#FCF9F4] text-sm font-bold uppercase tracking-wider cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
