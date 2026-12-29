import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Search,
  RefreshCw,
  Download,
  Printer,
  Calendar,
  Receipt,
  Scissors,
  X,
  Ban,
  Phone,
  Instagram,
  MapPin,
  Filter,
  KeyRound,
  AlertCircle,
  MessageCircle,
  Copy,
  Check
} from 'lucide-react';
import { CashShift, Customer, Therapist, Treatment } from '../../types';
import {
  buildWhatsAppShareUrl,
  copyReceiptText,
  formatWhatsAppReceiptText,
  isDummyGuestPhone
} from '../../utils/whatsappReceipt';

type PaperSize = '58mm' | '80mm';
type HistoryPreset = 'today' | 'shift' | '7days' | 'month' | 'all' | 'custom';

const PAPER_SIZE_STORAGE_KEY = 'fsrms_receipt_paper_size';

interface HistoryTxItem {
  service_id: string;
  nama_layanan: string;
  price_at_sale: number;
  quantity: number;
  item_type: 'service' | 'retail';
}

interface HistoryTransaction {
  id: string;
  created_at: string;
  customer_name: string;
  customer_phone?: string | null;
  therapist_name: string;
  shift_id: string | null;
  cashier_name: string;
  payment_method: string;
  status: string;
  total_amount: number;
  discount_amount: number;
  void_reason?: string | null;
  void_approved_by_name?: string | null;
  items: HistoryTxItem[];
  isOffline?: boolean;
}

interface TransactionHistoryTabProps {
  isOnline: boolean;
  userRole: string;
  activeShift: CashShift | null;
  currentUser?: {
    id: string;
    email: string;
    nama_lengkap: string;
  };
  offlineQueue?: any[];
  treatments: Treatment[];
  therapists: Therapist[];
  customers: Customer[];
  onVoidCashInActiveShift?: (amount: number) => Promise<void> | void;
}

function getJakartaDateStr(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

function getDateRange(
  preset: HistoryPreset,
  customStart: string,
  customEnd: string
): { startIso: string | null; endIso: string | null } {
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
    return {
      startIso: `${getJakartaDateStr(startDate)}T00:00:00+07:00`,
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

export default function TransactionHistoryTab({
  isOnline,
  userRole,
  activeShift,
  currentUser,
  offlineQueue = [],
  treatments,
  therapists,
  customers,
  onVoidCashInActiveShift
}: TransactionHistoryTabProps) {
  const isOwner = userRole === 'Owner/Manager';
  const todayStr = useMemo(() => getJakartaDateStr(new Date()), []);

  const [preset, setPreset] = useState<HistoryPreset>('today');
  const [customStart, setCustomStart] = useState(todayStr);
  const [customEnd, setCustomEnd] = useState(todayStr);

  useEffect(() => {
    if (preset === 'shift' && !activeShift?.id) {
      setPreset('today');
    }
  }, [preset, activeShift?.id]);
  const [searchTerm, setSearchTerm] = useState('');
  const [itemTypeFilter, setItemTypeFilter] = useState<'ALL' | 'service' | 'retail'>('ALL');
  const [paymentFilter, setPaymentFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [onlineRows, setOnlineRows] = useState<HistoryTransaction[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Reprint / Detail modal states
  const [selectedTx, setSelectedTx] = useState<HistoryTransaction | null>(null);
  const [paperSize, setPaperSize] = useState<PaperSize>(() => {
    try {
      const saved = localStorage.getItem(PAPER_SIZE_STORAGE_KEY);
      if (saved === '58mm' || saved === '80mm') return saved;
    } catch { /* ignore */ }
    return '58mm';
  });
  const [showVoidBox, setShowVoidBox] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [voidPin, setVoidPin] = useState('');
  const [voidError, setVoidError] = useState<string | null>(null);
  const [isVoiding, setIsVoiding] = useState(false);
  const [waPhoneInput, setWaPhoneInput] = useState('');
  const [waError, setWaError] = useState<string | null>(null);
  const [waCopied, setWaCopied] = useState(false);

  const handlePaperSizeChange = (size: PaperSize) => {
    setPaperSize(size);
    try {
      localStorage.setItem(PAPER_SIZE_STORAGE_KEY, size);
    } catch { /* ignore */ }
  };

  const dateRange = useMemo(
    () => getDateRange(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const fetchHistory = useCallback(async () => {
    if (!isOnline) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    try {
      const { supabase } = await import('../../lib/supabaseClient');
      let query = supabase
        .from('transactions')
        .select(`
          id,
          created_at,
          customer_id,
          customer_name,
          customer_phone,
          therapist_id,
          shift_id,
          payment_method,
          status,
          total_amount,
          discount_amount,
          void_reason,
          void_approved_by,
          approver:users!transactions_void_approved_by_fkey ( nama_lengkap ),
          customers ( nama_lengkap, nomor_telepon ),
          therapists ( nama ),
          cash_shifts ( operator_name ),
          transaction_items (
            service_id,
            price_at_sale,
            quantity,
            services ( nama_layanan, item_type )
          )
        `)
        .order('created_at', { ascending: false })
        .limit(200);

      if (preset === 'shift' && activeShift?.id) {
        query = query.eq('shift_id', activeShift.id);
      } else {
        if (dateRange.startIso) query = query.gte('created_at', dateRange.startIso);
        if (dateRange.endIso) query = query.lte('created_at', dateRange.endIso);
      }

      const { data, error } = await query;
      if (error) throw error;

      const mapped: HistoryTransaction[] = (data || []).map((row: any) => {
        const custJoin = Array.isArray(row.customers) ? row.customers[0] : row.customers;
        const therJoin = Array.isArray(row.therapists) ? row.therapists[0] : row.therapists;
        const shiftJoin = Array.isArray(row.cash_shifts) ? row.cash_shifts[0] : row.cash_shifts;
        const approverJoin = Array.isArray(row.approver) ? row.approver[0] : row.approver;

        const items: HistoryTxItem[] = (row.transaction_items || []).map((it: any) => {
          const svcJoin = Array.isArray(it.services) ? it.services[0] : it.services;
          const fallbackSvc = treatments.find((t) => t.id === it.service_id);
          const resolvedType = (svcJoin?.item_type || fallbackSvc?.item_type) === 'retail' ? 'retail' : 'service';
          return {
            service_id: it.service_id,
            nama_layanan: svcJoin?.nama_layanan || fallbackSvc?.nama_layanan || 'Layanan Barbershop',
            price_at_sale: Number(it.price_at_sale) || 0,
            quantity: Number(it.quantity) || 1,
            item_type: resolvedType
          };
        });

        return {
          id: row.id,
          created_at: row.created_at,
          customer_name: row.customer_name || custJoin?.nama_lengkap || 'Walk-in Customer/Guest',
          customer_phone: row.customer_phone || custJoin?.nomor_telepon || null,
          therapist_name: therJoin?.nama || (row.therapist_id ? therapists.find((t) => t.id === row.therapist_id)?.nama || '-' : '-'),
          shift_id: row.shift_id || null,
          cashier_name: shiftJoin?.operator_name || activeShift?.operator_name || 'Front Desk',
          payment_method: row.payment_method || 'Cash',
          status: row.status || 'Done',
          total_amount: Number(row.total_amount) || 0,
          discount_amount: Number(row.discount_amount) || 0,
          void_reason: row.void_reason || null,
          void_approved_by_name: approverJoin?.nama_lengkap || null,
          items
        };
      });

      setOnlineRows(mapped);
    } catch (err: any) {
      console.error('[TransactionHistory] Failed to load history:', err);
      setErrorMsg(err?.message || 'Gagal memuat riwayat transaksi dari server.');
    } finally {
      setIsLoading(false);
    }
  }, [isOnline, preset, activeShift?.id, activeShift?.operator_name, dateRange.startIso, dateRange.endIso, treatments, therapists]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  useEffect(() => {
    const onSync = () => fetchHistory();
    window.addEventListener('global-sync-complete', onSync);
    return () => window.removeEventListener('global-sync-complete', onSync);
  }, [fetchHistory]);

  // Merge deduplicated un-synced offline transactions from queue metadata
  const combinedRows = useMemo<HistoryTransaction[]>(() => {
    const seenIds = new Set(onlineRows.map((r) => r.id));
    const startMs = dateRange.startIso ? new Date(dateRange.startIso).getTime() : null;
    const endMs = dateRange.endIso ? new Date(dateRange.endIso).getTime() : null;

    const offlineMapped: HistoryTransaction[] = (Array.isArray(offlineQueue) ? offlineQueue : [])
      .filter((item) => {
        if (item.type !== 'CREATE_TRANSACTION' || !item.metadata) return false;
        if (item.id && seenIds.has(item.id)) return false;
        if (preset === 'shift' && activeShift?.id && item.metadata.shift_id !== activeShift.id) {
          return false;
        }
        const createdMs = item.created_at ? new Date(item.created_at).getTime() : Date.now();
        if (preset !== 'shift') {
          if (startMs !== null && createdMs < startMs) return false;
          if (endMs !== null && createdMs > endMs) return false;
        }
        return true;
      })
      .map((item) => {
        const cust = customers.find((c) => c.id === item.metadata?.customer_id);
        const ther = therapists.find((t) => t.id === item.metadata?.therapist_id);
        const serviceIds: string[] = Array.isArray(item.metadata?.service_ids) ? item.metadata.service_ids : [];
        const items: HistoryTxItem[] = serviceIds.map((sid) => {
          const svc = treatments.find((t) => t.id === sid);
          return {
            service_id: sid,
            nama_layanan: svc?.nama_layanan || 'Layanan Barbershop',
            price_at_sale: svc?.harga_jual || 0,
            quantity: 1,
            item_type: svc?.item_type === 'retail' ? 'retail' : 'service'
          };
        });

        return {
          id: item.id,
          created_at: item.created_at || new Date().toISOString(),
          customer_name: cust?.name || 'Walk-in Customer/Guest',
          customer_phone: cust?.phone || null,
          therapist_name: ther?.nama || '-',
          shift_id: item.metadata?.shift_id || null,
          cashier_name: activeShift?.operator_name || 'Front Desk',
          payment_method: item.metadata?.payment_method || 'Cash',
          status: 'Done',
          total_amount: Number(item.metadata?.total_amount) || 0,
          discount_amount: Number(item.metadata?.discount_amount) || 0,
          items,
          isOffline: true
        };
      });

    return [...offlineMapped, ...onlineRows];
  }, [onlineRows, offlineQueue, preset, activeShift?.id, activeShift?.operator_name, dateRange.startIso, dateRange.endIso, customers, therapists, treatments]);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return combinedRows.filter((row) => {
      if (itemTypeFilter === 'service') {
        const hasService = row.items.length === 0 || row.items.some((i) => i.item_type !== 'retail');
        if (!hasService) return false;
      } else if (itemTypeFilter === 'retail') {
        const hasRetail = row.items.some((i) => i.item_type === 'retail');
        if (!hasRetail) return false;
      }
      if (paymentFilter !== 'ALL' && row.payment_method !== paymentFilter) return false;
      if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (!q) return true;
      const itemText = row.items.map((i) => i.nama_layanan).join(' ').toLowerCase();
      return (
        row.customer_name.toLowerCase().includes(q) ||
        row.therapist_name.toLowerCase().includes(q) ||
        row.payment_method.toLowerCase().includes(q) ||
        row.id.toLowerCase().includes(q) ||
        itemText.includes(q)
      );
    });
  }, [combinedRows, searchTerm, itemTypeFilter, paymentFilter, statusFilter]);

  const summary = useMemo(() => {
    const doneRows = filteredRows.filter((r) => r.status === 'Done');
    const voidRows = filteredRows.filter((r) => r.status === 'Voided');
    const totalDoneAmount = doneRows.reduce((s, r) => s + r.total_amount, 0);
    const totalCash = doneRows.filter((r) => r.payment_method === 'Cash').reduce((s, r) => s + r.total_amount, 0);
    const totalNonCash = totalDoneAmount - totalCash;
    const filteredItemSubtotal =
      itemTypeFilter === 'ALL'
        ? null
        : doneRows.reduce((sum, r) => {
            if (r.items.length === 0 && itemTypeFilter === 'service') {
              return sum + r.total_amount + r.discount_amount;
            }
            const matchedSum = r.items
              .filter((it) => (itemTypeFilter === 'retail' ? it.item_type === 'retail' : it.item_type !== 'retail'))
              .reduce((itemAcc, it) => itemAcc + it.price_at_sale * it.quantity, 0);
            return sum + matchedSum;
          }, 0);
    return {
      doneCount: doneRows.length,
      voidCount: voidRows.length,
      totalDoneAmount,
      totalCash,
      totalNonCash,
      filteredItemSubtotal
    };
  }, [filteredRows, itemTypeFilter]);

  const handleVoidSelected = async () => {
    if (!selectedTx || !voidReason.trim() || selectedTx.isOffline) return;
    if (!isOnline) {
      setVoidError('Anda sedang offline. Void transaksi hanya dapat dilakukan saat online.');
      return;
    }

    const cleanPin = voidPin.replace(/\D/g, '');
    if (!isOwner && cleanPin.length !== 6) {
      setVoidError('Masukkan PIN atau Kode Void 6 digit dari Owner.');
      return;
    }

    setVoidError(null);
    setIsVoiding(true);
    try {
      const { supabase } = await import('../../lib/supabaseClient');
      const { data, error } = await supabase.rpc('void_transaction_with_pin', {
        p_tx_id: selectedTx.id,
        p_reason: voidReason.trim(),
        p_pin: isOwner ? null : cleanPin,
        p_actor_id: currentUser?.id || null
      });

      if (error) throw error;
      const res = Array.isArray(data) ? data[0] : data;
      if (!res?.success) {
        setVoidError(res?.message || 'Otorisasi void ditolak.');
        setVoidPin('');
        return;
      }

      // Sync active shift expected_cash if voided tx was Cash in active shift
      if (
        selectedTx.payment_method === 'Cash' &&
        activeShift?.id &&
        selectedTx.shift_id === activeShift.id &&
        onVoidCashInActiveShift
      ) {
        await onVoidCashInActiveShift(selectedTx.total_amount);
      }

      const trimmedReason = voidReason.trim();
      setShowVoidBox(false);
      setVoidReason('');
      setVoidPin('');
      setVoidError(null);
      setSelectedTx((prev) =>
        prev
          ? {
              ...prev,
              status: 'Voided',
              void_reason: trimmedReason,
              void_approved_by_name: res.approved_by_name || prev.void_approved_by_name
            }
          : null
      );

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('shift-updated'));
        window.dispatchEvent(new CustomEvent('global-sync-complete'));
      }
      await fetchHistory();
    } catch (err: any) {
      console.error('[TransactionHistory] Failed to void tx:', err);
      setVoidError(err?.message || 'Gagal melakukan void transaksi.');
    } finally {
      setIsVoiding(false);
    }
  };

  const handleExportCSV = () => {
    const headers = ['Waktu (WIB)', 'No Nota', 'Pelanggan', 'Tipe', 'Kapster', 'Item', 'Metode', 'Subtotal', 'Diskon', 'Total', 'Status'];
    const rows = filteredRows.map((r) => {
      const timeStr = new Date(r.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });
      const itemsStr = r.items.map((i) => `${i.nama_layanan} x${i.quantity}`).join('; ');
      const hasRetail = r.items.some((i) => i.item_type === 'retail');
      const hasService = r.items.length === 0 || r.items.some((i) => i.item_type !== 'retail');
      const tipeLabel = hasRetail && hasService ? 'Jasa & Ritel' : hasRetail ? 'Produk Ritel' : 'Layanan Jasa';
      const subtotal = r.total_amount + r.discount_amount;
      return [
        `"${timeStr}"`,
        `"#${r.id.substring(0, 8).toUpperCase()}"`,
        `"${r.customer_name.replace(/"/g, '""')}"`,
        `"${tipeLabel}"`,
        `"${r.therapist_name.replace(/"/g, '""')}"`,
        `"${itemsStr.replace(/"/g, '""')}"`,
        r.payment_method,
        subtotal,
        r.discount_amount,
        r.total_amount,
        r.status
      ].join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `riwayat-transaksi-${preset}-${todayStr}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const availablePresets: { id: HistoryPreset; label: string }[] = [
    { id: 'today', label: 'Hari Ini' },
    ...(activeShift ? [{ id: 'shift' as HistoryPreset, label: 'Shift Aktif' }] : []),
    ...(isOwner
      ? [
          { id: '7days' as HistoryPreset, label: '7 Hari' },
          { id: 'month' as HistoryPreset, label: 'Bulan Ini' },
          { id: 'all' as HistoryPreset, label: 'Semua' },
          { id: 'custom' as HistoryPreset, label: 'Custom' }
        ]
      : [])
  ];

  const is80mm = paperSize === '80mm';

  return (
    <div className="space-y-4 lg:overflow-y-auto flex-1 lg:pr-0.5 pb-6" id="pos-transaction-history">
      {/* Filter & Actions Bar */}
      <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl p-4 shadow-premium-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#6E5A4B]">
              <Calendar className="w-4 h-4 text-[#6F4E37]" />
              <span>Periode:</span>
            </div>
            <div className="flex flex-wrap gap-1 bg-[#EFE3D3] p-1 rounded-xl border border-[#DFCEB8]">
              {availablePresets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPreset(p.id)}
                  className={`px-3.5 min-h-[44px] py-1.5 rounded-lg text-sm font-bold transition-all cursor-pointer ${
                    preset === p.id
                      ? 'bg-[#6F4E37] text-[#FCF9F4] shadow-sm'
                      : 'text-[#6E5A4B] hover:text-[#141414] hover:bg-[#FCF9F4]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap justify-end">
            {isOwner && preset === 'custom' && (
              <div className="flex flex-wrap items-center gap-2 text-base">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="min-h-[44px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-3 py-1.5 text-base font-medium text-[#141414] focus:outline-none focus:border-[#6F4E37]"
                />
                <span className="text-[#6E5A4B] font-bold">-</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="min-h-[44px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-3 py-1.5 text-base font-medium text-[#141414] focus:outline-none focus:border-[#6F4E37]"
                />
              </div>
            )}
            <button
              type="button"
              onClick={fetchHistory}
              disabled={isLoading || !isOnline}
              className="min-h-[44px] px-4 py-2 bg-[#F5EDE2] text-[#4A3323] border border-[#DFCEB8] hover:bg-[#E8D8C3] disabled:opacity-50 rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {isOwner && (
              <button
                type="button"
                onClick={handleExportCSV}
                disabled={filteredRows.length === 0}
                className="min-h-[44px] px-4 py-2 bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] disabled:opacity-50 rounded-xl text-sm font-bold flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                CSV
              </button>
            )}
          </div>
        </div>

        {/* Search & Dropdown Filters */}
        <div className="flex flex-col md:flex-row gap-3 pt-3 border-t border-[#DFCEB8]/70">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#6E5A4B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari pelanggan, kapster, layanan/produk, atau no. nota..."
              className="w-full min-h-[46px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl py-2.5 pl-10 pr-4 text-base font-medium text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:border-[#6F4E37]"
            />
          </div>
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
            <select
              aria-label="Filter jenis transaksi"
              value={itemTypeFilter}
              onChange={(e) => setItemTypeFilter(e.target.value as 'ALL' | 'service' | 'retail')}
              className="flex-1 sm:flex-initial min-h-[46px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-3.5 py-2 text-base font-semibold text-[#141414] focus:outline-none focus:border-[#6F4E37] cursor-pointer"
            >
              <option value="ALL">Semua Item</option>
              <option value="service">Layanan Jasa</option>
              <option value="retail">Produk Ritel</option>
            </select>
            <div className="relative flex-1 sm:flex-initial">
              <Filter className="w-4 h-4 text-[#6E5A4B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                aria-label="Filter metode pembayaran"
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value)}
                className="w-full min-h-[46px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl pl-9 pr-4 py-2 text-base font-semibold text-[#141414] focus:outline-none focus:border-[#6F4E37] cursor-pointer"
              >
                <option value="ALL">Semua Metode</option>
                <option value="Cash">Tunai (Cash)</option>
                <option value="QRIS">QRIS</option>
                <option value="Bank Transfer">Transfer</option>
              </select>
            </div>
            <select
              aria-label="Filter status transaksi"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="flex-1 sm:flex-initial min-h-[46px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-3.5 py-2 text-base font-semibold text-[#141414] focus:outline-none focus:border-[#6F4E37] cursor-pointer"
            >
              <option value="ALL">Semua Status</option>
              <option value="Done">Lunas (Done)</option>
              <option value="Voided">Dibatalkan (Void)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Summary Strip: 2 cols portrait, 3 cols landscape */}
      <div className="grid grid-cols-1 md:grid-cols-2 @[820px]:grid-cols-3 gap-3.5">
        <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl p-4 flex items-center justify-between gap-3 shadow-premium-sm">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B] block">Transaksi Lunas</span>
            <span className="text-lg font-extrabold text-[#141414] font-mono">
              Rp {summary.totalDoneAmount.toLocaleString('id-ID')}
            </span>
            {summary.filteredItemSubtotal !== null && (
              <span className="text-xs font-semibold text-[#6F4E37] font-mono block mt-0.5">
                Khusus {itemTypeFilter === 'retail' ? 'Ritel' : 'Jasa'}: Rp {summary.filteredItemSubtotal.toLocaleString('id-ID')}
              </span>
            )}
          </div>
          <span className="text-sm font-bold font-mono px-3 py-1 rounded-lg bg-[#F5EDE2] text-[#6F4E37] border border-[#DFCEB8] shrink-0">
            {summary.doneCount} Nota
          </span>
        </div>

        <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl p-4 flex items-center justify-between shadow-premium-sm">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B] block">Tunai vs Non-Tunai</span>
            <span className="text-base font-bold text-[#141414] font-mono block">
              Cash Rp {summary.totalCash.toLocaleString('id-ID')}
            </span>
            <span className="text-sm font-semibold text-[#6E5A4B] block font-mono">
              QRIS/Transfer Rp {summary.totalNonCash.toLocaleString('id-ID')}
            </span>
          </div>
        </div>

        <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl p-4 flex items-center justify-between shadow-premium-sm md:col-span-2 @[820px]:col-span-1">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B] block">Transaksi Void</span>
            <span className="text-lg font-extrabold text-red-600 font-mono">{summary.voidCount} Nota</span>
          </div>
          <span className="text-xs font-semibold text-[#7A6758]">
            {isOwner ? 'Akses Owner' : 'Mode Kasir'}
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-base font-bold text-red-700">
          {errorMsg}
        </div>
      )}

      {/* History Table */}
      <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl shadow-premium-sm overflow-hidden">
        <div className="overflow-x-auto">
          {isLoading ? (
            <div className="py-14 flex flex-col items-center justify-center gap-2 text-[#6E5A4B]">
              <RefreshCw className="w-6 h-6 animate-spin text-[#6F4E37]" />
              <span className="text-base font-bold">Memuat riwayat transaksi...</span>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-base">
              <thead>
                <tr className="bg-[#FAF5EE] border-b border-[#DFCEB8] text-[#6E5A4B]">
                  <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider">Waktu / Nota</th>
                  <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider">Pelanggan &amp; Item</th>
                  <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider">Kapster</th>
                  <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider">Metode</th>
                  <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider">Total</th>
                  <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider">Status</th>
                  <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFCEB8]/60">
                {filteredRows.length > 0 ? (
                  filteredRows.map((row) => {
                    const dt = new Date(row.created_at);
                    const dateStr = dt.toLocaleDateString('id-ID', {
                      timeZone: 'Asia/Jakarta',
                      day: '2-digit',
                      month: 'short'
                    });
                    const timeStr = dt.toLocaleTimeString('id-ID', {
                      timeZone: 'Asia/Jakarta',
                      hour: '2-digit',
                      minute: '2-digit'
                    });

                    return (
                      <tr key={row.id} className="hover:bg-[#FAF5EE] transition-colors">
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="font-bold text-[#141414] font-mono block text-sm">
                            {dateStr}, {timeStr}
                          </span>
                          <span className="text-xs text-[#7A6758] font-mono">
                            #{row.id.substring(0, 8).toUpperCase()}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 max-w-[260px]">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="font-bold text-[#141414] truncate text-base">{row.customer_name}</p>
                            {row.items.some((it) => it.item_type === 'retail') && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#141414] text-[#E8D8C3] flex-shrink-0">
                                {row.items.some((it) => it.item_type !== 'retail') ? 'Jasa + Ritel' : 'Ritel'}
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-[#6E5A4B] truncate mt-0.5">
                            {row.items.length > 0
                              ? row.items.map((it) => `${it.nama_layanan}${it.quantity > 1 ? ` x${it.quantity}` : ''}`).join(', ')
                              : 'Layanan Barbershop'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-[#4A3323] whitespace-nowrap text-base">
                          {row.therapist_name}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-[#F5EDE2] text-[#4A3323] border border-[#DFCEB8]">
                            {row.payment_method === 'Cash'
                              ? 'Tunai'
                              : row.payment_method === 'Bank Transfer'
                              ? 'Transfer'
                              : row.payment_method}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap font-mono">
                          <span className={`font-extrabold text-base ${row.status === 'Voided' ? 'line-through text-[#9C8B7A]' : 'text-[#141414]'}`}>
                            Rp {row.total_amount.toLocaleString('id-ID')}
                          </span>
                          {row.discount_amount > 0 && (
                            <span className="block text-xs text-emerald-700 font-semibold">
                              Diskon Rp {row.discount_amount.toLocaleString('id-ID')}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {row.isOffline ? (
                            <span className="px-2.5 py-1 rounded-md text-xs font-bold uppercase bg-amber-50 text-amber-800 border border-amber-200">
                              Antrean Offline
                            </span>
                          ) : row.status === 'Voided' ? (
                            <span className="px-2.5 py-1 rounded-md text-xs font-bold uppercase bg-red-50 text-red-700 border border-red-200">
                              Voided
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-md text-xs font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Lunas
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTx(row);
                              setShowVoidBox(false);
                              setVoidReason('');
                              setVoidPin('');
                              setVoidError(null);
                              setWaError(null);
                              setWaCopied(false);
                              setWaPhoneInput(
                                row.customer_phone && !isDummyGuestPhone(row.customer_phone)
                                  ? row.customer_phone
                                  : ''
                              );
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] py-2 rounded-xl text-sm font-bold bg-[#F5EDE2] text-[#4A3323] border border-[#DFCEB8] hover:bg-[#6F4E37] hover:text-[#FCF9F4] hover:border-[#6F4E37] transition-all cursor-pointer"
                          >
                            <Receipt className="w-4 h-4" />
                            Struk
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-base font-semibold text-[#6E5A4B]">
                      Belum ada transaksi pada periode atau filter yang dipilih.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Reprint Thermal Receipt & Void Modal */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 font-sans">
          <div
            className="absolute inset-0 bg-[#141414]/60 backdrop-blur-md"
            onClick={() => setSelectedTx(null)}
          />
          <style>{`@media print { @page { size: ${paperSize} auto; margin: 0mm; } }`}</style>

          <div
            className={`relative bg-[#FCF9F4] text-[#141414] ${
              is80mm ? 'max-w-lg' : 'max-w-md'
            } w-full rounded-3xl p-6 shadow-premium-lg border border-[#DFCEB8] max-h-[92vh] overflow-y-auto transition-all duration-200`}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between no-print mb-3">
              <div>
                <h3 className="text-base font-bold text-[#141414] font-display">Detail &amp; Cetak Ulang Struk</h3>
                <p className="text-xs font-semibold text-[#6E5A4B] font-mono">
                  Nota #{selectedTx.id.substring(0, 8).toUpperCase()}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal struk"
                onClick={() => setSelectedTx(null)}
                className="text-[#6E5A4B] hover:text-[#141414] min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-[#E8D8C3] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Paper Size Selector */}
            <div className="mb-4 w-full bg-[#EFE3D3] border border-[#DFCEB8] rounded-2xl p-1.5 flex items-center gap-1.5 no-print">
              <div className="flex items-center gap-1.5 px-2.5 text-xs font-bold text-[#4A3323] uppercase tracking-wider shrink-0">
                <Printer className="w-4 h-4 text-[#6F4E37]" />
                <span>Kertas</span>
              </div>
              {(['58mm', '80mm'] as PaperSize[]).map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => handlePaperSizeChange(size)}
                  className={`flex-1 min-h-[44px] py-2 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                    paperSize === size
                      ? 'bg-[#6F4E37] text-[#FCF9F4] shadow-sm'
                      : 'bg-[#FCF9F4] text-[#6E5A4B] hover:bg-[#F5EDE2] hover:text-[#141414]'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>

            {/* Printable Thermal Receipt */}
            <div className="flex justify-center">
              <div
                id="thermal-receipt-area"
                data-paper-size={paperSize}
                className={`${
                  is80mm ? 'w-[320px] p-4' : 'w-[240px] p-3'
                } bg-white border border-zinc-200 rounded-lg shadow-inner text-zinc-950 select-all relative overflow-hidden transition-all duration-200`}
                style={{
                  boxShadow: 'inset 0 0 0 1px #E4E4E7, 2px 2px 8px rgba(0,0,0,0.08)',
                  fontFamily: 'Georgia, serif'
                }}
              >
                <div className="flex flex-col items-center mb-2">
                  <h1 className="text-[12px] font-bold text-center uppercase tracking-[0.08em] text-zinc-900 font-serif leading-tight mt-1">
                    GENTLEMEN&apos;S BARBERSHOP
                  </h1>
                  <div className="w-full flex items-center justify-center my-1.5 opacity-80">
                    <div className="h-[0.5px] bg-zinc-900 flex-1" />
                    <div className="mx-1 text-[8px] text-zinc-900">✂</div>
                    <div className="h-[0.5px] bg-zinc-900 flex-1" />
                  </div>
                  <div className="w-full text-[7.5px] text-zinc-700 leading-relaxed text-center space-y-0.5">
                    <div className="flex items-center justify-center gap-1">
                      <Phone className="w-2.5 h-2.5 shrink-0 text-zinc-800" />
                      <span>+62 812 8114 7726</span>
                    </div>
                    <div className="flex items-center justify-center gap-1">
                      <Instagram className="w-2.5 h-2.5 shrink-0 text-zinc-800" />
                      <span>@GENTLEMENSBARBERSHOP.ID</span>
                    </div>
                    <div className="flex items-center justify-center gap-0.5 px-1 mt-0.5">
                      <MapPin className="w-2.5 h-2.5 shrink-0 text-zinc-800 mt-0.5 self-start" />
                      <span className="leading-tight text-zinc-600">
                        Jalan Hollywood Boulevard Ruko, Jl. Rodeo Drive No.27 Blok B6, Mekarmukti, Cikarang Utara, Bekasi 17530
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-[0.5px] bg-zinc-900 my-2 opacity-60" />
                  <p className="text-[9px] font-bold tracking-[0.2em] text-zinc-900 font-serif my-0.5">
                    {selectedTx.status === 'Voided' ? 'NOTA VOID (BATAL)' : 'SALINAN NOTA KASIR'}
                  </p>
                </div>

                {/* Metadata */}
                <div className="w-full border-t border-b border-zinc-900 py-1.5 my-2 space-y-0.5 text-[8.5px] font-mono text-zinc-900">
                  <div className="flex w-full">
                    <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>No. Nota</span>
                    <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                    <span className="font-bold">#{selectedTx.id.substring(0, 8).toUpperCase()}</span>
                  </div>
                  <div className="flex w-full">
                    <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Tanggal</span>
                    <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                    <span>
                      {new Date(selectedTx.created_at).toLocaleDateString('id-ID', {
                        timeZone: 'Asia/Jakarta',
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric'
                      })}
                    </span>
                  </div>
                  <div className="flex w-full">
                    <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Jam</span>
                    <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                    <span>
                      {new Date(selectedTx.created_at)
                        .toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' })
                        .replace('.', ':')}
                    </span>
                  </div>
                  <div className="flex w-full">
                    <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Kasir</span>
                    <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                    <span className="font-bold">{selectedTx.cashier_name.toUpperCase()}</span>
                  </div>
                  {selectedTx.therapist_name && selectedTx.therapist_name !== '-' && (
                    <div className="flex w-full">
                      <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Kapster</span>
                      <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                      <span className="font-bold">{selectedTx.therapist_name.toUpperCase()}</span>
                    </div>
                  )}
                  <div className="flex w-full">
                    <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Pelanggan</span>
                    <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                    <span className="font-bold break-all" style={{ maxWidth: '138px' }}>
                      {selectedTx.customer_name}
                    </span>
                  </div>
                  <div className="flex w-full">
                    <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Metode</span>
                    <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                    <span className="font-bold">{selectedTx.payment_method}</span>
                  </div>
                  <div className="flex w-full">
                    <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Status</span>
                    <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                    <span className="font-bold">{selectedTx.status.toUpperCase()}</span>
                  </div>
                </div>

                {/* Items Table */}
                <table className={`w-full border-collapse font-mono ${is80mm ? 'text-[10px]' : 'text-[8px]'} text-zinc-900 mt-2`}>
                  <thead>
                    <tr className="border-t border-b border-zinc-900 font-bold">
                      <th className="text-left py-1 font-bold" style={{ width: is80mm ? '145px' : '105px', paddingLeft: '1px' }}>LAYANAN</th>
                      <th className="border-l border-zinc-300 border-dotted text-center py-1 font-bold" style={{ width: is80mm ? '32px' : '25px' }}>QTY</th>
                      <th className="border-l border-zinc-300 border-dotted text-center py-1 font-bold" style={{ width: is80mm ? '55px' : '40px' }}>HARGA</th>
                      <th className="border-l border-zinc-300 border-dotted text-right py-1 pr-1 font-bold" style={{ width: is80mm ? '68px' : '50px' }}>SUBTOTAL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200">
                    {selectedTx.items.map((item, idx) => (
                      <tr key={`${item.service_id}-${idx}`} className={idx % 2 === 1 ? 'bg-zinc-50' : ''}>
                        <td className="py-1 text-left align-top" style={{ width: is80mm ? '145px' : '105px', paddingLeft: '1px' }}>
                          <div className="flex items-start gap-1 pr-0.5">
                            <Scissors className="w-2 h-2 text-zinc-700 shrink-0 mt-0.5" />
                            <span className="leading-tight break-words font-medium">{item.nama_layanan}</span>
                          </div>
                        </td>
                        <td className="border-l border-zinc-300 border-dotted text-center align-middle font-bold">
                          {item.quantity}
                        </td>
                        <td className="border-l border-zinc-300 border-dotted text-center align-middle text-zinc-700">
                          {item.price_at_sale.toLocaleString('id-ID')}
                        </td>
                        <td className="border-l border-zinc-300 border-dotted text-right pr-1 align-middle font-bold">
                          {(item.price_at_sale * item.quantity).toLocaleString('id-ID')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Totals */}
                <div className="border-t border-zinc-900 mt-1 pt-1.5 space-y-1 text-[8.5px] font-mono">
                  <div className="flex justify-between items-center text-zinc-700">
                    <span>SUBTOTAL</span>
                    <span className="font-medium text-zinc-900">
                      Rp {(selectedTx.total_amount + selectedTx.discount_amount).toLocaleString('id-ID')}
                    </span>
                  </div>
                  {selectedTx.discount_amount > 0 && (
                    <div className="flex justify-between items-center text-zinc-700">
                      <span>DISKON</span>
                      <span className="font-bold text-zinc-950">
                        - Rp {selectedTx.discount_amount.toLocaleString('id-ID')}
                      </span>
                    </div>
                  )}
                  <div className="border-t border-zinc-900 border-double pt-1.5 mt-1 text-[10px] font-bold flex justify-between items-center text-zinc-950 font-serif">
                    <span>TOTAL</span>
                    <span>Rp {selectedTx.total_amount.toLocaleString('id-ID')}</span>
                  </div>
                </div>

                {selectedTx.void_reason && (
                  <div className="border-t border-zinc-900 border-dotted mt-2 pt-1.5 text-[8px] font-mono text-zinc-800 space-y-0.5">
                    <div>Alasan Void: {selectedTx.void_reason}</div>
                    {selectedTx.void_approved_by_name && (
                      <div>Disetujui: {selectedTx.void_approved_by_name}</div>
                    )}
                  </div>
                )}

                <div className="border-t border-zinc-900 border-dotted mt-3 pt-2 text-center text-[7.5px] text-zinc-700 space-y-1">
                  <p className="font-serif italic text-[10px] font-bold text-zinc-900 leading-none">Terima Kasih</p>
                  <p className="text-[8px] font-semibold text-zinc-700 leading-tight">Stay Sharp &amp; Sampai Jumpa Kembali!</p>
                  <div className="flex justify-center text-[10px] text-zinc-900 font-serif pt-1">— ✂ —</div>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="mt-5 flex flex-col gap-2.5 no-print">
              {/* WhatsApp Receipt Share (wa.me text + copy) */}
              <div className="bg-[#FAF5EE] border border-[#DFCEB8] rounded-2xl p-3.5 space-y-2.5 text-left">
                <label htmlFor="history-wa-phone" className="text-xs font-bold uppercase tracking-wider text-[#4A3323] flex items-center gap-1.5">
                  <MessageCircle className="w-4 h-4 text-emerald-700" />
                  Kirim Struk via WhatsApp
                </label>
                <input
                  id="history-wa-phone"
                  type="tel"
                  inputMode="tel"
                  value={waPhoneInput}
                  onChange={(e) => {
                    setWaPhoneInput(e.target.value);
                    if (waError) setWaError(null);
                  }}
                  placeholder="0812xxxx (kosongkan untuk pilih kontak di WA)"
                  className="w-full min-h-[48px] text-base py-2.5 px-3.5 rounded-xl border border-[#DFCEB8] bg-[#FCF9F4] focus:outline-none focus:border-emerald-700 text-[#141414] font-medium placeholder:text-[#9C8B7A]"
                />
                {waError && (
                  <p className="text-xs font-bold text-red-700 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{waError}</span>
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setWaError(null);
                      const dt = new Date(selectedTx.created_at);
                      const message = formatWhatsAppReceiptText({
                        receiptNumber: selectedTx.id.substring(0, 8),
                        dateStr: dt.toLocaleDateString('id-ID', {
                          timeZone: 'Asia/Jakarta',
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric'
                        }),
                        timeStr: dt
                          .toLocaleTimeString('id-ID', {
                            timeZone: 'Asia/Jakarta',
                            hour: '2-digit',
                            minute: '2-digit'
                          })
                          .replace('.', ':'),
                        cashierName: selectedTx.cashier_name,
                        therapistName: selectedTx.therapist_name,
                        customerName: selectedTx.customer_name,
                        items: selectedTx.items.map((it) => ({
                          name: it.nama_layanan,
                          quantity: it.quantity,
                          unitPrice: it.price_at_sale
                        })),
                        subtotal: selectedTx.total_amount + selectedTx.discount_amount,
                        discountAmount: selectedTx.discount_amount,
                        grandTotal: selectedTx.total_amount,
                        paymentMethod: selectedTx.payment_method,
                        status: selectedTx.status,
                        voidReason: selectedTx.void_reason
                      });
                      const { url, invalidPhone } = buildWhatsAppShareUrl(waPhoneInput, message);
                      if (invalidPhone) {
                        setWaError('Format nomor WhatsApp tidak valid (contoh: 081234567890).');
                        return;
                      }
                      window.open(url, '_blank', 'noopener,noreferrer');
                    }}
                    className="flex-1 min-h-[46px] bg-emerald-700 text-white font-bold uppercase tracking-wider text-xs sm:text-sm py-2.5 px-3 rounded-xl hover:bg-emerald-800 shadow-premium-sm cursor-pointer flex justify-center items-center gap-2 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    Kirim Struk WA
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const dt = new Date(selectedTx.created_at);
                      const message = formatWhatsAppReceiptText({
                        receiptNumber: selectedTx.id.substring(0, 8),
                        dateStr: dt.toLocaleDateString('id-ID', {
                          timeZone: 'Asia/Jakarta',
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric'
                        }),
                        timeStr: dt
                          .toLocaleTimeString('id-ID', {
                            timeZone: 'Asia/Jakarta',
                            hour: '2-digit',
                            minute: '2-digit'
                          })
                          .replace('.', ':'),
                        cashierName: selectedTx.cashier_name,
                        therapistName: selectedTx.therapist_name,
                        customerName: selectedTx.customer_name,
                        items: selectedTx.items.map((it) => ({
                          name: it.nama_layanan,
                          quantity: it.quantity,
                          unitPrice: it.price_at_sale
                        })),
                        subtotal: selectedTx.total_amount + selectedTx.discount_amount,
                        discountAmount: selectedTx.discount_amount,
                        grandTotal: selectedTx.total_amount,
                        paymentMethod: selectedTx.payment_method,
                        status: selectedTx.status,
                        voidReason: selectedTx.void_reason
                      });
                      const ok = await copyReceiptText(message);
                      if (ok) {
                        setWaCopied(true);
                        setTimeout(() => setWaCopied(false), 2000);
                      }
                    }}
                    className="min-h-[46px] px-3.5 bg-[#FCF9F4] text-[#4A3323] border border-[#DFCEB8] font-bold uppercase tracking-wider text-xs py-2.5 rounded-xl hover:bg-[#F2E7D8] cursor-pointer flex justify-center items-center gap-1.5 transition-colors shrink-0"
                    title="Salin teks struk ke clipboard"
                  >
                    {waCopied ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
                    {waCopied ? 'Tersalin' : 'Salin'}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => window.print()}
                className="w-full min-h-[48px] bg-[#6F4E37] text-[#FCF9F4] font-bold uppercase tracking-wider text-sm py-3 rounded-xl hover:bg-[#583C29] shadow-premium-sm cursor-pointer flex justify-center items-center gap-2"
              >
                <Printer className="w-4 h-4" />
                Cetak Ulang Struk ({paperSize})
              </button>

              {selectedTx.status === 'Done' && !selectedTx.isOffline && (
                !showVoidBox ? (
                  <button
                    type="button"
                    onClick={() => setShowVoidBox(true)}
                    className="w-full min-h-[46px] bg-red-50 text-red-700 font-bold uppercase tracking-wider text-xs py-2.5 rounded-xl hover:bg-red-100 border border-red-200 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Ban className="w-4 h-4" />
                    Void Transaksi (Pembatalan)
                  </button>
                ) : (
                  <div className="bg-red-50/70 border border-red-200 rounded-2xl p-4 space-y-3">
                    <div className="space-y-1.5">
                      <p className="text-xs font-bold uppercase tracking-wider text-red-700">Alasan Void Transaksi:</p>
                      <input
                        type="text"
                        value={voidReason}
                        onChange={(e) => {
                          setVoidReason(e.target.value);
                          if (voidError) setVoidError(null);
                        }}
                        placeholder="Contoh: Salah input layanan / pelanggan batal..."
                        className="w-full min-h-[48px] text-base p-3 rounded-xl border border-[#DFCEB8] bg-[#FCF9F4] focus:outline-none focus:border-[#6F4E37] text-[#141414] font-medium"
                      />
                    </div>

                    {isOwner ? (
                      <p className="text-xs font-semibold text-[#4A3323] bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl px-3 py-2">
                        Mode Owner/Manager: Void akan langsung disetujui atas nama akun Anda.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold uppercase tracking-wider text-red-700 flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5" />
                          PIN / Kode Persetujuan Owner (6 Digit):
                        </label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={6}
                          value={voidPin}
                          onChange={(e) => {
                            setVoidPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                            if (voidError) setVoidError(null);
                          }}
                          placeholder="••••••"
                          className="w-full min-h-[48px] text-base p-3 rounded-xl border border-[#DFCEB8] bg-[#FCF9F4] focus:outline-none focus:border-[#6F4E37] text-[#141414] font-mono tracking-[0.25em] placeholder:text-[#9C8B7A]"
                        />
                        <p className="text-xs text-[#6E5A4B] leading-snug">
                          Minta Owner mengetik PIN tetap di perangkat ini atau kirim Kode 1× Pakai (5 menit) dari menu Pengaturan Owner.
                        </p>
                      </div>
                    )}

                    {voidError && (
                      <div className="p-2.5 rounded-xl bg-red-100 border border-red-300 text-red-800 text-xs font-bold flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <span>{voidError}</span>
                      </div>
                    )}

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowVoidBox(false);
                          setVoidPin('');
                          setVoidError(null);
                        }}
                        className="flex-1 min-h-[44px] bg-[#FCF9F4] border border-[#DFCEB8] text-[#4A3323] font-bold uppercase text-xs py-2 rounded-xl cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={handleVoidSelected}
                        disabled={
                          isVoiding ||
                          !voidReason.trim() ||
                          (!isOwner && voidPin.replace(/\D/g, '').length !== 6)
                        }
                        className="flex-1 min-h-[44px] bg-red-600 text-white font-bold uppercase text-xs py-2 rounded-xl cursor-pointer hover:bg-red-700 disabled:opacity-50"
                      >
                        {isVoiding ? 'Memproses...' : 'Konfirmasi Void'}
                      </button>
                    </div>
                  </div>
                )
              )}

              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="w-full min-h-[48px] bg-[#F5EDE2] text-[#141414] border border-[#DFCEB8] font-bold uppercase tracking-wider text-sm py-3 rounded-xl hover:bg-[#E8D8C3] cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
