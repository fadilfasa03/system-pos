import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Coins,
  Scissors,
  Receipt,
  Calendar,
  Search,
  RefreshCw,
  Download,
  ChevronRight,
  X,
  Info,
  Users,
  Wallet
} from 'lucide-react';
import { Therapist } from '../types';
import { downloadExcelSheets } from '../utils/exportExcel';

interface KapsterCommissionViewProps {
  therapists: Therapist[];
  isOnline: boolean;
  offlineQueue?: any[];
}

interface CommissionTxRow {
  id: string;
  therapist_id: string | null;
  total_amount: number;
  discount_amount: number;
  tip_amount: number;
  subtotal_before_discount: number; // Strictly service items before discount
  retail_subtotal: number;          // Retail items excluded from kapster commission
  payment_method: string;
  customer_name: string;
  created_at: string;
  isOffline?: boolean;
}

type DatePreset = 'today' | '7days' | 'month' | 'all' | 'custom';

function getJakartaDateStr(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

function getDateRange(preset: DatePreset, customStart: string, customEnd: string): { startIso: string | null; endIso: string | null } {
  const now = new Date();
  const todayStr = getJakartaDateStr(now);

  if (preset === 'today') {
    return {
      startIso: `${todayStr}T00:00:00+07:00`,
      endIso: `${todayStr}T23:59:59.999+07:00`
    };
  }

  if (preset === '7days') {
    const startDate = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
    const startStr = getJakartaDateStr(startDate);
    return {
      startIso: `${startStr}T00:00:00+07:00`,
      endIso: `${todayStr}T23:59:59.999+07:00`
    };
  }

  if (preset === 'month') {
    const [year, month] = todayStr.split('-');
    return {
      startIso: `${year}-${month}-01T00:00:00+07:00`,
      endIso: `${todayStr}T23:59:59.999+07:00`
    };
  }

  if (preset === 'custom') {
    return {
      startIso: customStart ? `${customStart}T00:00:00+07:00` : null,
      endIso: customEnd ? `${customEnd}T23:59:59.999+07:00` : null
    };
  }

  return { startIso: null, endIso: null };
}

export default function KapsterCommissionView({
  therapists = [],
  isOnline,
  offlineQueue = []
}: KapsterCommissionViewProps) {
  const todayStr = useMemo(() => getJakartaDateStr(new Date()), []);

  const [preset, setPreset] = useState<DatePreset>('month');
  const [customStart, setCustomStart] = useState<string>(todayStr);
  const [customEnd, setCustomEnd] = useState<string>(todayStr);
  const [searchTerm, setSearchTerm] = useState<string>('');

  const [onlineTxs, setOnlineTxs] = useState<CommissionTxRow[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [selectedKapsterId, setSelectedKapsterId] = useState<string | null>(null);

  const dateRange = useMemo(
    () => getDateRange(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const fetchCommissionTransactions = useCallback(async () => {
    if (!isOnline) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setFetchError(null);
    try {
      const { supabase } = await import('../lib/supabaseClient');
      let query = supabase
        .from('transactions')
        .select(`
          id,
          therapist_id,
          total_amount,
          discount_amount,
          tip_amount,
          payment_method,
          customer_name,
          created_at,
          customers ( nama_lengkap ),
          transaction_items (
            price_at_sale,
            quantity,
            services ( item_type )
          )
        `)
        .eq('status', 'Done')
        .order('created_at', { ascending: false });

      if (dateRange.startIso) {
        query = query.gte('created_at', dateRange.startIso);
      }
      if (dateRange.endIso) {
        query = query.lte('created_at', dateRange.endIso);
      }

      const { data, error } = await query;
      if (error) throw error;

      const mapped: CommissionTxRow[] = (data || []).map((row: any) => {
        const totalAmount = Number(row.total_amount) || 0;
        const discountAmount = Number(row.discount_amount) || 0;
        const customerJoin = Array.isArray(row.customers) ? row.customers[0] : row.customers;
        const rawItems = Array.isArray(row.transaction_items) ? row.transaction_items : [];

        let serviceSubtotal = 0;
        let retailSubtotal = 0;

        if (rawItems.length > 0) {
          for (const item of rawItems) {
            const svcJoin = Array.isArray(item.services) ? item.services[0] : item.services;
            const lineTotal = (Number(item.price_at_sale) || 0) * (Number(item.quantity) || 1);
            if (svcJoin?.item_type === 'retail') {
              retailSubtotal += lineTotal;
            } else {
              serviceSubtotal += lineTotal;
            }
          }
        } else {
          // Legacy fallback for historical transactions without transaction_items rows
          serviceSubtotal = totalAmount + discountAmount;
        }

        return {
          id: row.id,
          therapist_id: row.therapist_id || null,
          total_amount: totalAmount,
          discount_amount: discountAmount,
          tip_amount: Math.max(0, Number(row.tip_amount) || 0),
          subtotal_before_discount: serviceSubtotal,
          retail_subtotal: retailSubtotal,
          payment_method: row.payment_method || 'Cash',
          customer_name: row.customer_name || customerJoin?.nama_lengkap || 'Walk-in Customer/Guest',
          created_at: row.created_at
        };
      });

      setOnlineTxs(mapped);
    } catch (err: any) {
      console.error('[KapsterCommission] Failed to fetch transactions:', err);
      setFetchError(err?.message || 'Gagal memuat data transaksi komisi dari server.');
    } finally {
      setIsLoading(false);
    }
  }, [isOnline, dateRange.startIso, dateRange.endIso]);

  useEffect(() => {
    fetchCommissionTransactions();
  }, [fetchCommissionTransactions]);

  useEffect(() => {
    const handleRefresh = () => fetchCommissionTransactions();
    window.addEventListener('global-sync-complete', handleRefresh);
    return () => window.removeEventListener('global-sync-complete', handleRefresh);
  }, [fetchCommissionTransactions]);

  // Combine online transactions + deduplicated offline queue transactions inside the selected date range
  const combinedTxs = useMemo<CommissionTxRow[]>(() => {
    const seenIds = new Set<string>(onlineTxs.map((t) => t.id));
    const startMs = dateRange.startIso ? new Date(dateRange.startIso).getTime() : null;
    const endMs = dateRange.endIso ? new Date(dateRange.endIso).getTime() : null;

    const offlineTxs: CommissionTxRow[] = (Array.isArray(offlineQueue) ? offlineQueue : [])
      .filter((item) => {
        if (item.type !== 'CREATE_TRANSACTION' || !item.metadata) return false;
        if (item.id && seenIds.has(item.id)) return false;
        const createdMs = item.created_at ? new Date(item.created_at).getTime() : Date.now();
        if (startMs !== null && createdMs < startMs) return false;
        if (endMs !== null && createdMs > endMs) return false;
        return true;
      })
      .map((item) => {
        const totalAmount = Number(item.metadata?.total_amount) || 0;
        const discountAmount = Number(item.metadata?.discount_amount) || 0;
        const cartItems = Array.isArray(item.metadata?.cart)
          ? item.metadata.cart
          : (Array.isArray(item.payload?.cart) ? item.payload.cart : []);

        let serviceSubtotal = totalAmount + discountAmount;
        let retailSubtotal = 0;

        if (cartItems.length > 0) {
          serviceSubtotal = 0;
          for (const c of cartItems) {
            const lineTotal = (Number(c.harga_jual) || 0) * (Number(c.quantity) || 1);
            if (c.item_type === 'retail') {
              retailSubtotal += lineTotal;
            } else {
              serviceSubtotal += lineTotal;
            }
          }
        }

        return {
          id: item.id,
          therapist_id: item.metadata?.therapist_id || null,
          total_amount: totalAmount,
          discount_amount: discountAmount,
          tip_amount: Math.max(0, Number(item.metadata?.tip_amount) || 0),
          subtotal_before_discount: serviceSubtotal,
          retail_subtotal: retailSubtotal,
          payment_method: item.metadata?.payment_method || 'Cash',
          customer_name: 'Antrean Offline',
          created_at: item.created_at || new Date().toISOString(),
          isOffline: true
        };
      });

    return [...offlineTxs, ...onlineTxs];
  }, [onlineTxs, offlineQueue, dateRange.startIso, dateRange.endIso]);

  // Per-kapster commission & tip aggregation (percentage of SERVICE subtotal BEFORE discount; tip 100% for kapster)
  const kapsterSummaries = useMemo(() => {
    const txByKapster: Record<string, CommissionTxRow[]> = {};
    combinedTxs.forEach((tx) => {
      if (!tx.therapist_id || (tx.subtotal_before_discount <= 0 && tx.tip_amount <= 0)) return;
      if (!txByKapster[tx.therapist_id]) txByKapster[tx.therapist_id] = [];
      txByKapster[tx.therapist_id].push(tx);
    });

    return therapists
      .map((t) => {
        const rate = Math.min(100, Math.max(0, Number(t.commission_rate) || 0));
        const txs = txByKapster[t.id] || [];
        const totalJobs = txs.filter((tx) => tx.subtotal_before_discount > 0).length;
        const totalSubtotal = txs.reduce((sum, tx) => sum + tx.subtotal_before_discount, 0);
        const totalNetRevenue = txs.reduce((sum, tx) => sum + tx.total_amount, 0);
        const totalCommission = txs.reduce(
          (sum, tx) => sum + Math.round(tx.subtotal_before_discount * (rate / 100)),
          0
        );
        const totalTip = txs.reduce((sum, tx) => sum + tx.tip_amount, 0);
        const totalPayout = totalCommission + totalTip;

        return {
          therapist: t,
          rate,
          totalJobs,
          totalSubtotal,
          totalNetRevenue,
          totalCommission,
          totalTip,
          totalPayout,
          txs
        };
      })
      .sort((a, b) => b.totalPayout - a.totalPayout || b.totalJobs - a.totalJobs || a.therapist.nama.localeCompare(b.therapist.nama));
  }, [therapists, combinedTxs]);

  const filteredSummaries = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return kapsterSummaries;
    return kapsterSummaries.filter((row) =>
      row.therapist.nama.toLowerCase().includes(term)
    );
  }, [kapsterSummaries, searchTerm]);

  const unassignedTxsCount = useMemo(
    () => combinedTxs.filter((tx) => !tx.therapist_id && tx.subtotal_before_discount > 0).length,
    [combinedTxs]
  );

  const totals = useMemo(() => {
    const totalCommission = kapsterSummaries.reduce((s, r) => s + r.totalCommission, 0);
    const totalJobs = kapsterSummaries.reduce((s, r) => s + r.totalJobs, 0);
    const totalSubtotal = kapsterSummaries.reduce((s, r) => s + r.totalSubtotal, 0);
    const contributingKapsters = kapsterSummaries.filter((r) => r.totalJobs > 0).length;
    return { totalCommission, totalJobs, totalSubtotal, contributingKapsters };
  }, [kapsterSummaries]);

  const selectedDetail = useMemo(
    () => kapsterSummaries.find((s) => s.therapist.id === selectedKapsterId) || null,
    [kapsterSummaries, selectedKapsterId]
  );

  const handleExportExcel = () => {
    void downloadExcelSheets(`komisi-kapster-${preset}-${todayStr}.xlsx`, [
      {
        name: 'Komisi & Tip Kapster',
        headers: ['Nama Kapster', 'Status', 'Komisi (%)', 'Jumlah Kerja', 'Subtotal Jasa Sebelum Diskon (IDR)', 'Komisi (IDR)', 'Tip (IDR)', 'Total Terima (IDR)'],
        rows: filteredSummaries.map((r) => [
          r.therapist.nama,
          r.therapist.is_active ? 'Aktif' : 'Nonaktif',
          r.rate,
          r.totalJobs,
          Math.round(r.totalSubtotal),
          Math.round(r.totalCommission),
          Math.round(r.totalTip),
          Math.round(r.totalPayout),
        ]),
      },
    ]);
  };

  const presetLabels: { id: DatePreset; label: string }[] = [
    { id: 'today', label: 'Hari Ini' },
    { id: '7days', label: '7 Hari' },
    { id: 'month', label: 'Bulan Ini' },
    { id: 'all', label: 'Semua' },
    { id: 'custom', label: 'Pilih Tanggal' }
  ];

  return (
    <div className="space-y-6 font-sans" id="kapster-commission-view">
      {/* Header Panel */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-[#FCF9F4] rounded-2xl p-5 shadow-premium-sm border border-[#DFCEB8]">
        <div>
          <h2 className="text-xl font-bold text-[#141414] tracking-tight font-display">Laporan Komisi Kapster</h2>
          <p className="text-base text-[#6E5A4B] font-normal mt-0.5">
            Rekap komisi otomatis berdasarkan persentase masing-masing kapster khusus dari subtotal biaya jasa layanan (sebelum diskon, tidak termasuk produk ritel).
          </p>
        </div>

        <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end flex-shrink-0">
          <button
            type="button"
            onClick={fetchCommissionTransactions}
            disabled={isLoading || !isOnline}
            className="min-h-[44px] px-4 py-2 bg-[#F5EDE2] text-[#4A3323] border border-[#DFCEB8] hover:bg-[#E8D8C3] disabled:opacity-50 transition-all font-bold rounded-xl flex items-center gap-2 text-sm cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filteredSummaries.length === 0}
            className="min-h-[44px] px-4 py-2 bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] disabled:opacity-50 hover:shadow-premium-md transition-all font-bold rounded-xl flex items-center gap-2 shadow-premium-sm text-sm cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export Excel
          </button>
        </div>
      </div>

      {/* Period Filter Bar */}
      <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl p-4 shadow-premium-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#6E5A4B] mr-1">
            <Calendar className="w-4 h-4 text-[#6F4E37]" />
            <span>Periode:</span>
          </div>
          <div className="flex flex-wrap gap-1 bg-[#EFE3D3] p-1 rounded-xl border border-[#DFCEB8]">
            {presetLabels.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPreset(item.id)}
                className={`min-h-[44px] px-3.5 py-1.5 rounded-lg text-sm font-bold transition-all cursor-pointer ${
                  preset === item.id
                    ? 'bg-[#6F4E37] text-[#FCF9F4] shadow-sm'
                    : 'text-[#6E5A4B] hover:text-[#141414] hover:bg-[#FCF9F4]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 text-base">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="min-h-[44px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-3 py-1.5 text-base font-medium text-[#141414] focus:outline-none focus:border-[#6F4E37]"
            />
            <span className="text-[#6E5A4B] font-bold">s/d</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="min-h-[44px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-3 py-1.5 text-base font-medium text-[#141414] focus:outline-none focus:border-[#6F4E37]"
            />
          </div>
        )}
      </div>

      {/* Error Alert */}
      {fetchError && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-base font-bold text-red-700">
          {fetchError}
        </div>
      )}

      {/* Main Commission Table Card */}
      <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl shadow-premium-sm overflow-hidden">
        <div className="p-4 border-b border-[#DFCEB8] bg-[#FAF5EE] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative w-full max-w-md">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E5A4B]">
              <Search className="w-4 h-4" />
            </span>
            <input
              type="text"
              placeholder="Cari nama kapster..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full min-h-[46px] bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl py-2.5 pl-10 pr-4 text-base font-medium text-[#141414] focus:outline-none focus:border-[#6F4E37] placeholder:text-[#9C8B7A]"
            />
          </div>
          <span className="text-xs font-bold text-[#4A3323] font-mono bg-[#F5EDE2] px-3.5 py-2 rounded-xl border border-[#DFCEB8] flex-shrink-0 self-start sm:self-auto">
            Basis: Khusus Jasa (Sebelum Diskon)
          </span>
        </div>

        <div className="overflow-x-auto">
          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center text-[#6E5A4B] gap-3">
              <RefreshCw className="w-6 h-6 text-[#6F4E37] animate-spin" />
              <span className="text-base font-bold">Menghitung rekap komisi kapster...</span>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FAF5EE] border-b border-[#DFCEB8] text-[#6E5A4B]">
                  <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider">Kapster</th>
                  <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider">Komisi (%)</th>
                  <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider">Kerja</th>
                  <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider">Subtotal Jasa</th>
                  <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider">Komisi</th>
                  <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider">Tip</th>
                  <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider">Total Terima</th>
                  <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider text-right">Rincian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFCEB8]/60">
                {filteredSummaries.length > 0 ? (
                  filteredSummaries.map((row) => (
                    <tr key={row.therapist.id} className="hover:bg-[#FAF5EE] transition-colors">
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-[#6F4E37] text-[#FCF9F4] flex items-center justify-center text-sm font-bold shadow-premium-sm flex-shrink-0">
                            {row.therapist.nama.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="text-base font-bold text-[#141414]">{row.therapist.nama}</p>
                            <span className={`inline-block text-xs font-bold uppercase mt-0.5 ${row.therapist.is_active ? 'text-emerald-700' : 'text-red-600'}`}>
                              {row.therapist.is_active ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-md text-sm font-bold font-mono bg-[#F5EDE2] text-[#4A3323] border border-[#DFCEB8]">
                          {row.rate}%
                        </span>
                      </td>
                      <td className="py-4 px-4 text-base font-bold text-[#141414] font-mono whitespace-nowrap">
                        {row.totalJobs}x
                      </td>
                      <td className="py-4 px-4 text-base font-medium text-[#4A3B31] font-mono whitespace-nowrap">
                        Rp {row.totalSubtotal.toLocaleString('id-ID')}
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap">
                        <span className="text-base font-bold text-[#4A3323] font-mono">
                          Rp {row.totalCommission.toLocaleString('id-ID')}
                        </span>
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap">
                        <span className={`text-base font-bold font-mono ${row.totalTip > 0 ? 'text-emerald-700' : 'text-[#9C8B7A]'}`}>
                          Rp {row.totalTip.toLocaleString('id-ID')}
                        </span>
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap">
                        <span className="text-base font-extrabold text-[#6F4E37] font-mono">
                          Rp {row.totalPayout.toLocaleString('id-ID')}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedKapsterId(row.therapist.id)}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl text-sm font-bold text-[#4A3323] bg-[#F5EDE2] border border-[#DFCEB8] hover:bg-[#6F4E37] hover:text-[#FCF9F4] hover:border-[#6F4E37] transition-all cursor-pointer"
                        >
                          Detail
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-base text-[#6E5A4B] font-semibold">
                      Belum ada kapster yang terdaftar. Tambahkan kapster di menu Manajemen Staf &amp; Kapster.
                    </td>
                  </tr>
                )}
              </tbody>
              {filteredSummaries.length > 0 && (
                <tfoot>
                  <tr className="bg-[#FAF5EE] border-t-2 border-[#DFCEB8] font-bold">
                    <td colSpan={2} className="py-4 px-4 text-sm text-[#141414] uppercase tracking-wider">
                      Total Keseluruhan
                    </td>
                    <td className="py-4 px-4 text-base text-[#141414] font-mono whitespace-nowrap">
                      {filteredSummaries.reduce((s, r) => s + r.totalJobs, 0)}x
                    </td>
                    <td className="py-4 px-4 text-base text-[#141414] font-mono whitespace-nowrap">
                      Rp {filteredSummaries.reduce((s, r) => s + r.totalSubtotal, 0).toLocaleString('id-ID')}
                    </td>
                    <td className="py-4 px-4 text-base font-bold text-[#4A3323] font-mono whitespace-nowrap">
                      Rp {filteredSummaries.reduce((s, r) => s + r.totalCommission, 0).toLocaleString('id-ID')}
                    </td>
                    <td className="py-4 px-4 text-base font-bold text-emerald-700 font-mono whitespace-nowrap">
                      Rp {filteredSummaries.reduce((s, r) => s + r.totalTip, 0).toLocaleString('id-ID')}
                    </td>
                    <td colSpan={2} className="py-4 px-4 text-base font-extrabold text-[#6F4E37] font-mono whitespace-nowrap">
                      Rp {filteredSummaries.reduce((s, r) => s + r.totalPayout, 0).toLocaleString('id-ID')}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          )}
        </div>
      </div>

      {/* Info Notice for Legacy Transactions Without Kapster */}
      {unassignedTxsCount > 0 && (
        <div className="bg-[#FCF9F4] p-4 rounded-2xl border border-[#DFCEB8] flex items-center gap-3 text-base text-[#6E5A4B] font-normal">
          <Info className="w-5 h-5 text-[#6F4E37] shrink-0" />
          <span>
            Terdapat <strong className="text-[#141414]">{unassignedTxsCount} transaksi</strong> pada periode ini yang belum memiliki kapster (transaksi lama sebelum fitur pilih kapster aktif), sehingga tidak masuk ke komisi kapster mana pun.
          </span>
        </div>
      )}

      {/* Detail Slide-over Drawer */}
      {selectedDetail && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
            onClick={() => setSelectedKapsterId(null)}
          />
          <div className="relative w-full md:max-w-[540px] h-full bg-[#FCF9F4] shadow-premium-lg flex flex-col border-l border-[#DFCEB8] rounded-t-3xl md:rounded-t-none md:rounded-l-3xl overflow-hidden">
            {/* Drawer Header */}
            <div className="px-6 py-5 border-b border-[#DFCEB8] bg-[#FAF5EE] flex justify-between items-center gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-[#6F4E37] text-[#FCF9F4] flex items-center justify-center font-bold text-base flex-shrink-0">
                  {selectedDetail.therapist.nama.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-[#141414] font-display truncate">{selectedDetail.therapist.nama}</h3>
                  <p className="text-sm font-medium text-[#6E5A4B]">
                    Tarif Komisi: <strong className="text-[#6F4E37]">{selectedDetail.rate}%</strong> dari subtotal jasa sebelum diskon
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup rincian komisi"
                onClick={() => setSelectedKapsterId(null)}
                className="text-[#6E5A4B] hover:text-[#141414] min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-[#E8D8C3] transition-colors cursor-pointer flex-shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-6 py-4 border-b border-[#DFCEB8] bg-[#F5EDE2]/60 text-center">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B] block">Kerja</span>
                <span className="text-base font-extrabold text-[#141414] font-mono">{selectedDetail.totalJobs}x</span>
              </div>
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B] block">Komisi</span>
                <span className="text-sm font-bold text-[#4A3323] font-mono">
                  Rp {selectedDetail.totalCommission.toLocaleString('id-ID')}
                </span>
              </div>
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B] block">Tip</span>
                <span className="text-sm font-bold text-emerald-700 font-mono">
                  Rp {selectedDetail.totalTip.toLocaleString('id-ID')}
                </span>
              </div>
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B] block">Total Terima</span>
                <span className="text-sm font-extrabold text-[#6F4E37] font-mono">
                  Rp {selectedDetail.totalPayout.toLocaleString('id-ID')}
                </span>
              </div>
            </div>

            {/* Transaction List */}
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
              {selectedDetail.txs.length > 0 ? (
                selectedDetail.txs.map((tx) => {
                  const txCommission = Math.round(tx.subtotal_before_discount * (selectedDetail.rate / 100));
                  const dateLabel = new Date(tx.created_at).toLocaleString('id-ID', {
                    timeZone: 'Asia/Jakarta',
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                  });
                  return (
                    <div
                      key={tx.id}
                      className="p-4 rounded-xl bg-[#FAF5EE] border border-[#DFCEB8] flex justify-between items-start gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Receipt className="w-4 h-4 text-[#6F4E37] shrink-0" />
                          <span className="text-base font-bold text-[#141414] truncate">{tx.customer_name}</span>
                          {tx.isOffline && (
                            <span className="text-xs font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                              Offline
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-medium text-[#6E5A4B] font-mono">
                          {dateLabel} WIB · {tx.payment_method}
                        </p>
                        <p className="text-sm font-medium text-[#7A6758] font-mono">
                          Subtotal Jasa: Rp {tx.subtotal_before_discount.toLocaleString('id-ID')}
                          {tx.discount_amount > 0 && ` (Diskon Rp ${tx.discount_amount.toLocaleString('id-ID')})`}
                        </p>
                        {tx.retail_subtotal > 0 && (
                          <p className="text-xs font-medium text-[#9C8B7A] font-mono">
                            Produk Ritel: Rp {tx.retail_subtotal.toLocaleString('id-ID')} (tidak masuk komisi)
                          </p>
                        )}
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B] block">Komisi</span>
                          <span className="text-base font-extrabold text-[#6F4E37] font-mono">
                            + Rp {txCommission.toLocaleString('id-ID')}
                          </span>
                        </div>
                        {tx.tip_amount > 0 && (
                          <div>
                            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 block">Tip</span>
                            <span className="text-sm font-extrabold text-emerald-700 font-mono">
                              + Rp {tx.tip_amount.toLocaleString('id-ID')}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-12 text-center text-base text-[#6E5A4B] font-semibold">
                  Belum ada transaksi yang diselesaikan kapster ini pada periode terpilih.
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-[#DFCEB8] bg-[#FAF5EE] flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedKapsterId(null)}
                className="min-h-[48px] px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-sm text-[#FCF9F4] bg-[#6F4E37] hover:bg-[#583C29] transition-all cursor-pointer"
              >
                Tutup Rincian
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
