import { useState, useMemo } from 'react';
import { 
  TrendingUp, 
  TrendingDown,
  Wallet, 
  Receipt, 
  MoreHorizontal, 
  Info, 
  Activity,
  Award,
  CalendarDays,
  Users,
  ShieldAlert,
  ShieldCheck,
  Shield,
  Clock,
  Lock,
  Unlock,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Database,
  RefreshCw,
  UserCheck,
  CheckCircle2
} from 'lucide-react';
import { safeAddToQueue, clearActiveShift } from '../utils/storageEngine';

interface DashboardViewProps {
  userRole: 'Owner/Manager' | 'Kasir/Front Desk' | 'Terapis';
  syncStatus?: 'HEALTHY' | 'WARNING' | 'CRITICAL';
  queueCount?: number;
  totalSalesToday?: number;
  successTransactionsCount?: number;
  yesterdaySales?: number;
  yesterdayTransactionsCount?: number;
  guestRatio?: number;
  topServices?: Array<{
    name: string;
    percentage: number;
    count: number;
    color: string;
    textClass: string;
  }>;
  activityData?: Array<{
    label: string;
    value: number;
    raw: string;
    peak?: boolean;
  }>;
  averageTicketSize?: number;
  paymentMethodSplits?: { Cash: number; QRIS: number; BankTransfer: number };
  membershipTierCounts?: { Platinum: number; Gold: number; Silver: number };
  shiftSummary?: {
    id?: string;
    operatorName: string;
    shiftStatus: 'Open' | 'Closed';
    startingCash: number;
    expectedCash: number;
    shiftDuration: string;
  };
  bookingStats?: {
    total: number;
    done: number;
    inProgress: number;
    scheduled: number;
  };
  systemDiagnostics?: any | null;
  safeModeViewModel?: {
    isSafeModeActive: boolean;
    degradedBannerMessage: string;
  };
  isOnline?: boolean;
  hybridRevenue?: {
    finalRevenueSeries: Array<{ date: string; total: number }>;
    serverRevenueSeries: Array<{ date: string; total: number }>;
    offlineDeltaSeries: Array<{ date: string; total: number }>;
    conflictResolutionLog: Array<{ type: string; message: string; timestamp: string }>;
  };
}

function getISOWeekString(dateStr: string): string {
  const parts = dateStr.split('-');
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  
  const target = new Date(year, month, day);
  const dayNum = (target.getDay() + 6) % 7;
  target.setDate(target.getDate() - dayNum + 3);
  const firstThursday = target.getTime();
  target.setMonth(0, 1);
  if (target.getDay() !== 4) {
    target.setMonth(0, 1 + ((4 - target.getDay()) + 7) % 7);
  }
  const weekNum = 1 + Math.ceil((firstThursday - target.getTime()) / 604800000);
  const weekYear = new Date(firstThursday).getFullYear();
  return `${weekYear}-W${weekNum.toString().padStart(2, '0')}`;
}

export default function DashboardView({ 
  userRole,
  syncStatus = 'HEALTHY',
  queueCount = 0,
  totalSalesToday = 0,
  successTransactionsCount = 0,
  yesterdaySales = 0,
  yesterdayTransactionsCount = 0,
  guestRatio = 0,
  topServices = [],
  activityData = [],
  averageTicketSize = 0,
  paymentMethodSplits = { Cash: 0, QRIS: 0, BankTransfer: 0 },
  membershipTierCounts = { Platinum: 0, Gold: 0, Silver: 0 },
  shiftSummary = {
    id: undefined,
    operatorName: '',
    shiftStatus: 'Closed',
    startingCash: 0,
    expectedCash: 0,
    shiftDuration: '00:00'
  },
  bookingStats = {
    total: 0,
    done: 0,
    inProgress: 0,
    scheduled: 0
  },
  systemDiagnostics = null,
  safeModeViewModel = {
    isSafeModeActive: false,
    degradedBannerMessage: ''
  },
  isOnline = true,
  hybridRevenue = {
    finalRevenueSeries: [],
    serverRevenueSeries: [],
    offlineDeltaSeries: [],
    conflictResolutionLog: []
  }
}: DashboardViewProps) {
  const {
    finalRevenueSeries = [],
    serverRevenueSeries = [],
    offlineDeltaSeries = [],
    conflictResolutionLog = []
  } = hybridRevenue;

  // Dynamic Growth Calculations
  const revenueGrowthPercentage = useMemo(() => {
    if (yesterdaySales === 0) {
      return totalSalesToday > 0 ? 100.0 : 0.0;
    }
    return ((totalSalesToday - yesterdaySales) / yesterdaySales) * 100;
  }, [totalSalesToday, yesterdaySales]);

  const transactionGrowthDiff = useMemo(() => {
    return successTransactionsCount - yesterdayTransactionsCount;
  }, [successTransactionsCount, yesterdayTransactionsCount]);


  const [hoveredSlice, setHoveredSlice] = useState<number | null>(null);
  const [isCloseShiftModalOpen, setIsCloseShiftModalOpen] = useState(false);
  const [actualCashInput, setActualCashInput] = useState('');
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [isSystemDiagnosticsOpen, setIsSystemDiagnosticsOpen] = useState(false);
  const [timeScale, setTimeScale] = useState<'keseluruhan' | 'harian' | 'mingguan' | 'bulanan' | 'tahunan'>('keseluruhan');

  // 1. Generate scale dataset dynamically based on selected timeScale using actual transaction data
  const activeScaleData = useMemo(() => {
    if (timeScale === 'harian') {
      // Daily: Use hourly activityData representing time of day
      return activityData.map(item => ({
        label: item.label,
        value: item.value,
        raw: item.value >= 1000000 
          ? `Rp ${(item.value / 1000000).toFixed(1).replace('.0', '')} jt`
          : item.value >= 1000 
            ? `Rp ${(item.value / 1000).toFixed(0)}K` 
            : `Rp ${item.value}`
      }));
    }

    if (timeScale === 'mingguan') {
      // Weekly: Group the current week's dates (Monday to Sunday) in Asia/Jakarta timezone
      const weekDates = (() => {
        const formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' });
        const parts = formatter.formatToParts(new Date());
        const m = parts.find(p => p.type === 'month')!.value;
        const d = parts.find(p => p.type === 'day')!.value;
        const y = parts.find(p => p.type === 'year')!.value;
        
        const today = new Date(`${y}-${m}-${d}T00:00:00`);
        const day = today.getDay(); // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
        const diff = today.getDate() - day + (day === 0 ? -6 : 1);
        const monday = new Date(today);
        monday.setDate(diff);
        
        const dates: string[] = [];
        for (let i = 0; i < 7; i++) {
          const current = new Date(monday);
          current.setDate(monday.getDate() + i);
          const yr = current.getFullYear();
          const mo = (current.getMonth() + 1).toString().padStart(2, '0');
          const da = current.getDate().toString().padStart(2, '0');
          dates.push(`${yr}-${mo}-${da}`);
        }
        return dates;
      })();

      const revenueMap: Record<string, number> = {};
      finalRevenueSeries.forEach(item => {
        revenueMap[item.date] = item.total;
      });

      const DAY_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
      return weekDates.map((dateStr, idx) => {
        const total = revenueMap[dateStr] || 0;
        return {
          label: DAY_LABELS[idx],
          value: total,
          raw: total >= 1000000 
            ? `Rp ${(total / 1000000).toFixed(1).replace('.0', '')} jt`
            : total >= 1000 
              ? `Rp ${(total / 1000).toFixed(0)}K` 
              : `Rp ${total}`
        };
      });
    }

    if (timeScale === 'bulanan') {
      // Monthly: YYYY-MM
      const monthMap: Record<string, number> = {};
      finalRevenueSeries.forEach(item => {
        const monthStr = item.date.slice(0, 7); // YYYY-MM
        monthMap[monthStr] = (monthMap[monthStr] || 0) + item.total;
      });

      const sortedMonths = Object.entries(monthMap).sort((a, b) => a[0].localeCompare(b[0]));
      const last6Months = sortedMonths.slice(-6);

      const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];
      return last6Months.map(([month, total]) => {
        const [yr, mo] = month.split('-');
        const monthLabel = `${MONTH_LABELS[parseInt(mo, 10) - 1]} '${yr.slice(2)}`;
        return {
          label: monthLabel,
          value: total,
          raw: total >= 1000000 
            ? `Rp ${(total / 1000000).toFixed(1).replace('.0', '')} jt`
            : total >= 1000 
              ? `Rp ${(total / 1000).toFixed(0)}K` 
              : `Rp ${total}`
        };
      });
    }

    if (timeScale === 'tahunan') {
      // Yearly: YYYY
      const yearMap: Record<string, number> = {};
      finalRevenueSeries.forEach(item => {
        const yearStr = item.date.slice(0, 4); // YYYY
        yearMap[yearStr] = (yearMap[yearStr] || 0) + item.total;
      });

      const sortedYears = Object.entries(yearMap).sort((a, b) => a[0].localeCompare(b[0]));

      return sortedYears.map(([yr, total]) => ({
        label: yr,
        value: total,
        raw: total >= 1000000 
          ? `Rp ${(total / 1000000).toFixed(1).replace('.0', '')} jt`
          : total >= 1000 
            ? `Rp ${(total / 1000).toFixed(0)}K` 
            : `Rp ${total}`
      }));
    }

    // timeScale === 'keseluruhan' (default)
    const yearMap: Record<string, number> = {};
    finalRevenueSeries.forEach(item => {
      const yearStr = item.date.slice(0, 4);
      yearMap[yearStr] = (yearMap[yearStr] || 0) + item.total;
    });

    const currentYear = new Date().getFullYear();
    const years = [
      (currentYear - 3).toString(),
      (currentYear - 2).toString(),
      (currentYear - 1).toString(),
      currentYear.toString()
    ];

    return years.map(yr => {
      const total = yearMap[yr] || 0;
      return {
        label: yr,
        value: total,
        raw: total >= 1000000 
          ? `Rp ${(total / 1000000).toFixed(1).replace('.0', '')} jt`
          : total >= 1000 
            ? `Rp ${(total / 1000).toFixed(0)}K` 
            : `Rp ${total}`
      };
    });
  }, [timeScale, finalRevenueSeries, activityData]);

  // 2. Check if there is data
  const hasRevenueData = useMemo(() => {
    return Array.isArray(activeScaleData) && activeScaleData.some(d => d.value > 0);
  }, [activeScaleData]);

  // 3. Calculate coordinates for line chart
  const lineChartPoints = useMemo(() => {
    if (!hasRevenueData || !activeScaleData || activeScaleData.length === 0) return { path: '', area: '', points: [] };
    
    const maxVal = Math.max(...activeScaleData.map(d => d.value), 1);
    const svgWidth = 500;
    const svgHeight = 130;
    const paddingLeft = 50;
    const paddingRight = 15;
    const paddingTop = 15;
    const paddingBottom = 20;

    const chartWidth = svgWidth - paddingLeft - paddingRight;
    const chartHeight = svgHeight - paddingTop - paddingBottom;
    const len = activeScaleData.length;

    const points = activeScaleData.map((bar, i) => {
      const x = len > 1 ? paddingLeft + (i / (len - 1)) * chartWidth : paddingLeft + chartWidth / 2;
      const y = paddingTop + chartHeight - (bar.value / maxVal) * chartHeight;
      return { x, y, raw: bar.raw, label: bar.label, value: bar.value };
    });

    // Generate SVG path d string
    const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    
    // Generate SVG area path string
    const areaD = `${pathD} L ${points[len - 1].x.toFixed(1)} ${(paddingTop + chartHeight).toFixed(1)} L ${points[0].x.toFixed(1)} ${(paddingTop + chartHeight).toFixed(1)} Z`;

    return { path: pathD, area: areaD, points };
  }, [activeScaleData, hasRevenueData]);

  // 4. Trend Direction calculation
  const revenueTrend = useMemo(() => {
    if (!hasRevenueData || !activeScaleData || activeScaleData.length < 2) return 'Stable';
    const values = activeScaleData.map(d => d.value);
    const half = Math.floor(values.length / 2);
    const firstHalf = values.slice(0, half);
    const secondHalf = values.slice(half);
    
    const avgFirst = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
    const avgSecond = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length;
    
    if (avgSecond > avgFirst * 1.05) return 'Up';
    if (avgSecond < avgFirst * 0.95) return 'Down';
    return 'Stable';
  }, [activeScaleData, hasRevenueData]);

  const maxRevenueValue = useMemo(() => {
    if (!activeScaleData || activeScaleData.length === 0) return 0;
    return Math.max(...activeScaleData.map(d => d.value), 0);
  }, [activeScaleData]);

  const formatYLabel = (val: number) => {
    if (val >= 1000000) return `Rp ${(val / 1000000).toFixed(1).replace('.0', '')} jt`;
    if (val >= 1000) return `Rp ${(val / 1000).toFixed(0)}K`;
    return `Rp ${val}`;
  };

  const trendBadge = useMemo(() => {
    if (revenueTrend === 'Up') {
      return (
        <span className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-0.5 font-mono uppercase tracking-wide">
          ▲ Tren: Meningkat
        </span>
      );
    }
    if (revenueTrend === 'Down') {
      return (
        <span className="bg-red-50 border border-red-200 text-red-700 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-0.5 font-mono uppercase tracking-wide">
          ▼ Tren: Menurun
        </span>
      );
    }
    return (
      <span className="bg-[#FAF5EE] border border-[#DFCEB8] text-[#6E5A4B] text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-0.5 font-mono uppercase tracking-wide">
        ■ Tren: Stabil
      </span>
    );
  }, [revenueTrend]);

  // SVG Chart Dimensions & Computations
  const size = 160;
  const strokeWidth = 16;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  // Compute offset for donut slices
  let accumulatedPercentage = 0;

  // Variance calculation for shift closure
  const calculatedVariance = useMemo(() => {
    const actual = parseFloat(actualCashInput) || 0;
    const expected = shiftSummary?.expectedCash || 0;
    return actual - expected;
  }, [actualCashInput, shiftSummary]);

  const handleConfirmCloseShift = async () => {
    if (!shiftSummary?.id) return;
    const actualCash = parseFloat(actualCashInput);
    if (isNaN(actualCash)) return;

    const payload = {
      id: shiftSummary.id,
      end_time: new Date().toISOString(),
      actual_cash: actualCash,
      expected_cash: shiftSummary.expectedCash,
      status: 'Closed'
    };

    try {
      // 1. Update directly in Supabase when online; fallback to offline queue if offline/failed
      if (isOnline) {
        try {
          const { supabase } = await import('../lib/supabaseClient');
          const { error } = await supabase
            .from('cash_shifts')
            .update({
              end_time: payload.end_time,
              actual_cash: payload.actual_cash,
              expected_cash: payload.expected_cash,
              status: 'Closed'
            })
            .eq('id', payload.id);

          if (error) throw error;
        } catch (onlineErr) {
          console.warn('Online shift close failed from dashboard, queuing offline:', onlineErr);
          await safeAddToQueue({ type: 'CLOSE_CASH_SHIFT', payload });
        }
      } else {
        await safeAddToQueue({ type: 'CLOSE_CASH_SHIFT', payload });
      }
      
      // 2. Clear local active shift cache
      await clearActiveShift();

      // 3. Close modal and clean up inputs
      setIsCloseShiftModalOpen(false);
      setActualCashInput('');
      setConfirmChecked(false);

      // 4. Dispatch shift update signals for hooks revalidation
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('shift-updated'));
        window.dispatchEvent(new CustomEvent('pos-queue-updated'));
        if (isOnline) {
          window.dispatchEvent(new CustomEvent('global-sync-complete'));
        }
      }
    } catch (err) {
      console.error('Failed to close shift from dashboard:', err);
      alert('Gagal menutup shift. Silakan coba lagi.');
    }
  };

  // Sync status configuration mapping
  const syncStatusConfig = {
    HEALTHY: {
      bg: 'bg-emerald-50 border-emerald-200 border-l-emerald-600 text-emerald-900',
      icon: <ShieldCheck className="w-5 h-5 text-emerald-600" />,
      title: 'Sistem Sinkronisasi Sehat',
      desc: 'Semua transaksi offline berhasil terunggah. Cloud database terintegrasi sempurna.'
    },
    WARNING: {
      bg: 'bg-amber-50 border-amber-200 border-l-amber-600 text-amber-900',
      icon: <Shield className="w-5 h-5 text-amber-600 animate-pulse" />,
      title: 'Menunggu Sinkronisasi',
      desc: `Sistem sedang offline atau terdapat ${queueCount} transaksi antrean lokal menunggu konektivitas pulih.`
    },
    CRITICAL: {
      bg: 'bg-red-50 border-red-200 border-l-red-600 text-red-900',
      icon: <ShieldAlert className="w-5 h-5 text-red-600 animate-bounce" />,
      title: 'Butuh Tindakan SRE',
      desc: 'Terdapat transaksi gagal (Quarantined / DLQ) yang membutuhkan perhatian Administrator sistem.'
    }
  }[syncStatus] || {
    bg: 'bg-[#FCF9F4] border-[#DFCEB8] border-l-[#6F4E37] text-[#141414]',
    icon: <Info className="w-5 h-5 text-[#6F4E37] font-semibold" />,
    title: 'Status Sinkronisasi',
    desc: 'Memuat status sinkronisasi sistem...'
  };

  return (
    <div className="space-y-6 font-sans bg-[#F2E7D8]" id="dashboard-view">
      
      {/* ── Page Header ── */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-xl font-extrabold text-[#141414] tracking-tight font-display">Dashboard</h2>
          <p className="text-[11px] font-bold text-[#6F4E37] uppercase tracking-widest mt-0.5">Gentlemen&apos;s Barbershop</p>
        </div>
        <div className="flex items-center gap-2 bg-[#FCF9F4] border border-[#DFCEB8] rounded-full px-3 py-1.5 shadow-premium-sm">
          <span className={`w-2 h-2 rounded-full flex-shrink-0 ${isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#141414]">
            {isOnline ? 'Supabase Terhubung' : 'Mode Offline'}
          </span>
        </div>
      </div>
      
      {/* ── Safe Mode Banner ── */}
      {safeModeViewModel.isSafeModeActive && (
        <div className="bg-red-700 text-white font-semibold text-xs px-6 py-4 rounded-2xl flex items-center gap-3 shadow-[0_4px_16px_rgba(220,38,38,0.30)] select-none animate-pulse">
          <ShieldAlert className="w-5 h-5 text-white flex-shrink-0" />
          <div className="flex-1">
            <span className="uppercase tracking-widest block font-bold text-[10px]">SAFE MODE ACTIVE</span>
            <p className="font-normal text-xs mt-0.5">{safeModeViewModel.degradedBannerMessage}</p>
          </div>
        </div>
      )}

      {/* ────────────────── 1. KPI ROW ────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        
        {/* KPI 1: Daily Revenue */}
        <div className="bg-[#FCF9F4] rounded-2xl p-5 border border-[#DFCEB8] shadow-premium-sm flex flex-col gap-3 hover:-translate-y-0.5 hover:border-[#6F4E37] hover:shadow-premium-md transition-all duration-200">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-[#6E5A4B] uppercase tracking-widest">Pendapatan Hari Ini</span>
            <div className="w-7 h-7 rounded-lg bg-[#F5EDE2] border border-[#DFCEB8] flex items-center justify-center">
              <TrendingUp className="w-3.5 h-3.5 text-[#6F4E37]" />
            </div>
          </div>
          <div className="text-xl font-extrabold text-[#141414] tracking-tight leading-none">
            Rp {totalSalesToday.toLocaleString('id-ID')}
          </div>
          {revenueGrowthPercentage > 0 ? (
            <span className="text-[10px] font-semibold text-emerald-700 flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" /> +{revenueGrowthPercentage.toFixed(1)}% dari kemarin
            </span>
          ) : revenueGrowthPercentage < 0 ? (
            <span className="text-[10px] font-semibold text-red-600 flex items-center gap-1">
              <TrendingDown className="w-3.5 h-3.5 text-red-600" /> {revenueGrowthPercentage.toFixed(1)}% dari kemarin
            </span>
          ) : (
            <span className="text-[10px] font-semibold text-[#7A6758] flex items-center gap-1">
              <Activity className="w-3.5 h-3.5 text-[#7A6758]" /> +0% dari kemarin
            </span>
          )}
        </div>

        {/* KPI 2: Transaction Count */}
        <div className="bg-[#FCF9F4] rounded-2xl p-5 border border-[#DFCEB8] shadow-premium-sm flex flex-col gap-3 hover:-translate-y-0.5 hover:border-[#6F4E37] hover:shadow-premium-md transition-all duration-200">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-[#6E5A4B] uppercase tracking-widest">Total Transaksi</span>
            <div className="w-7 h-7 rounded-lg bg-[#F5EDE2] border border-[#DFCEB8] flex items-center justify-center">
              <Receipt className="w-3.5 h-3.5 text-[#6F4E37]" />
            </div>
          </div>
          <div className="text-xl font-extrabold text-[#141414] tracking-tight leading-none">
            {successTransactionsCount}
          </div>
          {transactionGrowthDiff > 0 ? (
            <span className="text-[10px] font-semibold text-emerald-700 flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" /> +{transactionGrowthDiff} kemarin
            </span>
          ) : transactionGrowthDiff < 0 ? (
            <span className="text-[10px] font-semibold text-red-600 flex items-center gap-1">
              <TrendingDown className="w-3.5 h-3.5 text-red-600" /> {transactionGrowthDiff} kemarin
            </span>
          ) : (
            <span className="text-[10px] font-semibold text-[#7A6758] flex items-center gap-1">
              <Activity className="w-3.5 h-3.5 text-[#7A6758]" /> +0 kemarin
            </span>
          )}
        </div>

        {/* KPI 3: Average Ticket */}
        <div className="bg-[#FCF9F4] rounded-2xl p-5 border border-[#DFCEB8] shadow-premium-sm flex flex-col gap-3 hover:-translate-y-0.5 hover:border-[#6F4E37] hover:shadow-premium-md transition-all duration-200">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-[#6E5A4B] uppercase tracking-widest">Rata-rata Kunjungan</span>
            <div className="w-7 h-7 rounded-lg bg-[#F5EDE2] border border-[#DFCEB8] flex items-center justify-center">
              <Wallet className="w-3.5 h-3.5 text-[#6F4E37]" />
            </div>
          </div>
          <div className="text-xl font-extrabold text-[#141414] tracking-tight leading-none">
            Rp {averageTicketSize.toLocaleString('id-ID')}
          </div>
          <span className="text-[10px] font-semibold text-[#7A6758]">
            Per sesi checkout
          </span>
        </div>

        {/* KPI 4: Queue Health */}
        <div className="bg-[#FCF9F4] rounded-2xl p-5 border border-[#DFCEB8] shadow-premium-sm flex flex-col gap-3 hover:-translate-y-0.5 hover:border-[#6F4E37] hover:shadow-premium-md transition-all duration-200">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-[#6E5A4B] uppercase tracking-widest">Antrean Mutasi</span>
            <div className="w-7 h-7 rounded-lg bg-[#F5EDE2] border border-[#DFCEB8] flex items-center justify-center">
              <Database className="w-3.5 h-3.5 text-[#6F4E37]" />
            </div>
          </div>
          <div className="text-xl font-extrabold text-[#141414] tracking-tight leading-none">
            {queueCount > 0 ? `${queueCount}` : '0'}
          </div>
          <span className={`text-[10px] font-bold flex items-center gap-1 ${
            syncStatus === 'HEALTHY' ? 'text-emerald-700' :
            syncStatus === 'WARNING' ? 'text-amber-700' : 'text-red-600'
          }`}>
            {syncStatus === 'HEALTHY' ? '● Sync Sehat' :
             syncStatus === 'WARNING' ? '▲ Menunggu Sync' : '■ Perlu Tindakan'}
          </span>
        </div>

        {/* KPI 5: Active Shift */}
        <div className="bg-[#FCF9F4] rounded-2xl p-5 border border-[#DFCEB8] shadow-premium-sm flex flex-col gap-3 hover:-translate-y-0.5 hover:border-[#6F4E37] hover:shadow-premium-md transition-all duration-200">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-[#6E5A4B] uppercase tracking-widest">Shift Aktif</span>
            <div className="w-7 h-7 rounded-lg bg-[#F5EDE2] border border-[#DFCEB8] flex items-center justify-center">
              <Clock className="w-3.5 h-3.5 text-[#6F4E37]" />
            </div>
          </div>
          <div className="text-base font-extrabold text-[#141414] truncate leading-none">
            {shiftSummary.shiftStatus === 'Open' ? shiftSummary.operatorName : 'Tutup'}
          </div>
          <span className="text-[10px] font-bold text-[#6F4E37] font-mono">
            {shiftSummary.shiftStatus === 'Open' ? `⏱ ${shiftSummary.shiftDuration}` : 'Tidak ada shift'}
          </span>
        </div>

      </div>

      {/* ────────────────── 2. REVENUE & PERFORMANCE ANALYTICS ────────────────── */}
      {userRole === 'Owner/Manager' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          
          {/* Revenue Trend Line Chart */}
          <div className="lg:col-span-2 bg-[#FCF9F4] rounded-2xl p-6 border border-[#DFCEB8] shadow-premium-sm flex flex-col justify-between min-h-[350px]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 border-b border-[#DFCEB8] pb-3">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-[#6F4E37]" />
                <h3 className="text-sm font-bold text-[#141414]">
                  {timeScale === 'keseluruhan' ? 'Grafik Pendapatan' :
                   timeScale === 'harian' ? 'Grafik Pendapatan Hari Ini' :
                   timeScale === 'mingguan' ? 'Grafik Pendapatan Minggu Ini' :
                   timeScale === 'bulanan' ? 'Grafik Pendapatan Bulanan' :
                   'Grafik Pendapatan Tahunan'}
                </h3>
              </div>
              
              <div className="flex items-center gap-2 flex-wrap">
                {trendBadge}
                <div className="flex bg-[#EFE3D3] p-0.5 rounded-lg border border-[#DFCEB8]">
                  {(['keseluruhan', 'harian', 'mingguan', 'bulanan', 'tahunan'] as const).map((scale) => (
                    <button
                      key={scale}
                      onClick={() => setTimeScale(scale)}
                      className={`text-[9px] font-bold px-2.5 py-1 rounded-md transition-all uppercase tracking-wider cursor-pointer ${
                        timeScale === scale
                          ? 'bg-[#6F4E37] text-[#FCF9F4] shadow-sm'
                          : 'text-[#6E5A4B] hover:text-[#141414] hover:bg-[#FCF9F4]'
                      }`}
                    >
                      {scale === 'keseluruhan' ? 'Semua' : scale === 'harian' ? 'Hari' : scale === 'mingguan' ? 'Minggu' : scale === 'bulanan' ? 'Bulan' : 'Tahun'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex-1 w-full h-44 pt-2 flex flex-col justify-between relative">
              {hasRevenueData ? (
                <div className="w-full h-full">
                  <svg viewBox="0 0 500 130" className="w-full h-full overflow-visible">
                    <defs>
                      <linearGradient id="revenueAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#6F4E37" stopOpacity="0.28" />
                        <stop offset="100%" stopColor="#6F4E37" stopOpacity="0.0" />
                      </linearGradient>
                    </defs>

                    {/* Gridlines */}
                    {[0, 0.5, 1].map((ratio, idx) => {
                      const y = 15 + ratio * 95;
                      return (
                        <g key={idx}>
                          <line 
                            x1="50" 
                            y1={y} 
                            x2="485" 
                            y2={y} 
                            stroke="#DFCEB8" 
                            strokeWidth="1" 
                            strokeDasharray="4,4" 
                            opacity="1"
                          />
                          <text 
                            x="45" 
                            y={y + 3} 
                            textAnchor="end" 
                            fill="#6E5A4B" 
                            className="text-[9px] font-mono font-bold opacity-85"
                          >
                            {formatYLabel(maxRevenueValue * (1 - ratio))}
                          </text>
                        </g>
                      );
                    })}

                    {/* Shaded Area under path */}
                    <path d={lineChartPoints.area} fill="url(#revenueAreaGrad)" />

                    {/* Smooth trendline */}
                    <path 
                      d={lineChartPoints.path} 
                      fill="none" 
                      stroke="#6F4E37" 
                      strokeWidth="2.5" 
                      strokeLinecap="round" 
                      strokeLinejoin="round" 
                    />

                    {/* Vertex point circles with interactive tooltips */}
                    {lineChartPoints.points.map((p, idx) => (
                      <g key={idx} className="group/dot cursor-pointer">
                        <circle 
                          cx={p.x} 
                          cy={p.y} 
                          r="3" 
                          fill="#FCF9F4" 
                          stroke="#6F4E37" 
                          strokeWidth="2"
                          className="transition-all duration-150 group-hover/dot:fill-[#6F4E37]"
                        />
                        
                        <foreignObject 
                          x={p.x - 45} 
                          y={p.y - 32} 
                          width="90" 
                          height="28" 
                          className="pointer-events-none opacity-0 group-hover/dot:opacity-100 transition-opacity duration-150 z-50 overflow-visible"
                        >
                          <div className="bg-[#141414] text-[#E8D8C3] text-[9px] px-1.5 py-0.5 rounded-lg shadow-md text-center leading-none font-bold border border-[#6F4E37]/40">
                            <span className="block opacity-85">{p.label}</span>
                            <span className="block mt-0.5 text-white">{p.raw}</span>
                          </div>
                        </foreignObject>
                      </g>
                    ))}

                    {/* X Axis Labels */}
                    {lineChartPoints.points.filter((_, idx) => lineChartPoints.points.length <= 8 || idx % 2 === 0).map((p, idx) => (
                      <text 
                        key={idx} 
                        x={p.x} 
                        y="125" 
                        textAnchor="middle" 
                        fill="#6E5A4B" 
                        className="text-[9px] font-bold opacity-85"
                      >
                        {p.label}
                      </text>
                    ))}
                  </svg>
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-[#7A6758] text-sm space-y-2 py-10">
                  <TrendingUp className="w-8 h-8 text-[#6F4E37]/60 animate-pulse" />
                  <span className="text-xs font-medium">
                    {timeScale === 'keseluruhan' ? 'Belum ada data pendapatan keseluruhan' :
                     timeScale === 'harian' ? 'Belum ada data pendapatan hari ini' :
                     timeScale === 'mingguan' ? 'Belum ada data pendapatan minggu ini' :
                     timeScale === 'bulanan' ? 'Belum ada data pendapatan bulan ini' :
                     'Belum ada data pendapatan tahun ini'}
                  </span>
                </div>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-[#DFCEB8] flex items-center justify-between text-[10px] text-[#6E5A4B] font-medium">
              <span>
                {timeScale === 'keseluruhan' ? 'Ikhtisar tren pendapatan tahunan keseluruhan.' :
                 timeScale === 'harian' ? 'Ikhtisar tren pendapatan kumulatif per jam.' :
                 timeScale === 'mingguan' ? 'Ikhtisar tren pendapatan harian minggu ini.' :
                 timeScale === 'bulanan' ? 'Ikhtisar tren pendapatan mingguan bulan ini.' :
                 'Ikhtisar tren pendapatan bulanan tahun ini.'}
              </span>
              <span className="text-[#4A3323] font-bold flex items-center gap-1 uppercase">
                <Info className="w-3.5 h-3.5 text-[#6F4E37]" /> Sync Engine Connected
              </span>
            </div>
          </div>

          {/* Donut Chart: Top Services */}
          <div className="bg-[#FCF9F4] rounded-2xl p-6 border border-[#DFCEB8] shadow-premium-sm flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-center mb-4 border-b border-[#DFCEB8] pb-3">
                <h3 className="text-sm font-bold text-[#141414] flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-[#6F4E37]" />
                  Layanan Terfavorit
                </h3>
              </div>

              <div className="flex flex-col items-center justify-center">
                <div className="relative w-36 h-36 mb-4">
                  <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="transform -rotate-90 w-full h-full">
                    <circle
                      cx={size / 2}
                      cy={size / 2}
                      r={radius}
                      fill="transparent"
                      stroke="#EAE0D2"
                      strokeWidth={strokeWidth}
                    />
                    {/* Reset accumulated percentage */}
                    {(() => { accumulatedPercentage = 0; return null; })()}
                    {topServices.map((item, idx) => {
                      const dashArray = (item.percentage / 100) * circumference;
                      const dashOffset = circumference - (accumulatedPercentage / 100) * circumference;
                      accumulatedPercentage += item.percentage;
                      
                      const isHovered = hoveredSlice === idx;

                      return (
                        <circle
                          key={idx}
                          cx={size / 2}
                          cy={size / 2}
                          r={radius}
                          fill="transparent"
                          stroke={item.color}
                          strokeWidth={isHovered ? strokeWidth + 3 : strokeWidth}
                          strokeDasharray={`${dashArray} ${circumference}`}
                          strokeDashoffset={dashOffset}
                          strokeLinecap="round"
                          className="transition-all duration-200 cursor-pointer"
                          onMouseEnter={() => setHoveredSlice(idx)}
                          onMouseLeave={() => setHoveredSlice(null)}
                          style={{
                            transformOrigin: 'center',
                            transform: isHovered ? 'scale(1.01)' : 'scale(1)',
                          }}
                        />
                      );
                    })}
                  </svg>

                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-[9px] font-bold text-[#6E5A4B] uppercase tracking-widest leading-none">Total</span>
                    <span className="text-2xl font-bold text-[#141414] mt-0.5 font-mono">{successTransactionsCount}</span>
                  </div>
                </div>

                <div className="w-full space-y-1.5">
                  {topServices.slice(0, 3).map((item, idx) => (
                    <div 
                      key={idx} 
                      className={`flex items-center justify-between p-1.5 rounded-xl transition-all duration-200 cursor-pointer ${
                        hoveredSlice === idx ? 'bg-[#F5EDE2]' : 'hover:bg-[#FAF5EE]'
                      }`}
                      onMouseEnter={() => setHoveredSlice(idx)}
                      onMouseLeave={() => setHoveredSlice(null)}
                    >
                      <div className="flex items-center gap-2">
                        <div 
                          className="w-2.5 h-2.5 rounded-full" 
                          style={{ backgroundColor: item.color }} 
                        />
                        <span className="text-xs font-semibold text-[#4A3B31] truncate max-w-[120px]">{item.name}</span>
                      </div>
                      <div className="text-right text-xs">
                        <span className="font-bold text-[#141414] font-mono">{item.percentage}%</span>
                        <span className="text-[10px] text-[#7A6758] ml-1 font-normal">({item.count} Sesi)</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

        </div>
      ) : (
        <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl p-8 text-center space-y-4 max-w-lg mx-auto shadow-premium-sm">
          <Lock className="w-12 h-12 text-[#6F4E37] mx-auto" />
          <h3 className="text-base font-semibold text-[#141414]">Akses Analitik Dibatasi</h3>
          <p className="text-sm text-[#6E5A4B] leading-relaxed font-normal">
            Hanya pengguna dengan peran <strong className="text-[#141414]">Owner/Manager</strong> yang diizinkan untuk melihat data analitik dan finansial.
          </p>
        </div>
      )}

      {/* ────────────────── 3. APPOINTMENTS + QUEUE HEALTH + SHIFT OPERATION ────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Active Shift Controls */}
        <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl p-6 shadow-premium-sm flex flex-col justify-between min-h-[220px]">
          <div>
            <h3 className="text-sm font-semibold text-[#141414] mb-4 uppercase tracking-wider flex items-center gap-1.5">
              <Unlock className="w-4 h-4 text-[#6F4E37]" />
              Shift Kasir Aktif
            </h3>
            {shiftSummary.shiftStatus === 'Open' ? (
              <div className="space-y-4 text-xs font-semibold text-[#141414]">
                <div className="grid grid-cols-2 gap-3 border-y border-[#DFCEB8] py-3">
                  <div>
                    <span className="text-[10px] font-bold text-[#6E5A4B] uppercase tracking-wider block">Operator</span>
                    <span className="font-bold">{shiftSummary.operatorName}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-[#6E5A4B] uppercase tracking-wider block">Modal Awal</span>
                    <span className="font-bold font-mono">Rp {shiftSummary.startingCash.toLocaleString('id-ID')}</span>
                  </div>
                </div>

                <div className="flex justify-between items-center bg-[#FAF5EE] p-3.5 rounded-xl border border-[#DFCEB8]">
                  <div>
                    <span className="text-[9px] font-bold text-[#6E5A4B] uppercase tracking-wider block">Laci Kas Ekspektasi</span>
                    <span className="text-sm font-bold text-[#141414] font-mono">Rp {shiftSummary.expectedCash.toLocaleString('id-ID')}</span>
                  </div>
                  <button 
                    onClick={() => {
                      setActualCashInput('');
                      setConfirmChecked(false);
                      setIsCloseShiftModalOpen(true);
                    }}
                    className="bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] text-[10px] font-bold uppercase tracking-wider px-3.5 py-2 rounded-xl transition-all shadow-premium-sm cursor-pointer"
                  >
                    Tutup Shift
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-[#FAF5EE] border border-dashed border-[#DFCEB8] p-6 rounded-xl text-center flex flex-col items-center justify-center gap-2">
                <Lock className="w-6 h-6 text-[#7A6758]" />
                <p className="text-xs text-[#4A3323] font-normal">Shift kasir saat ini ditutup.</p>
                <p className="text-[10px] text-[#7A6758]">Silakan buka shift kasir di menu Terminal POS untuk melayani transaksi.</p>
              </div>
            )}
          </div>
        </div>

        {/* Sync Status & Queue Health */}
        <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl p-6 shadow-premium-sm flex flex-col justify-between min-h-[220px]">
          <div>
            <h3 className="text-sm font-semibold text-[#141414] mb-4 uppercase tracking-wider flex items-center gap-1.5">
              <Database className="w-4 h-4 text-[#6F4E37]" />
              Queue Sync Health
            </h3>
            <div className="space-y-4">
              <div className="bg-[#FAF5EE] p-3.5 rounded-xl border border-[#DFCEB8] flex justify-between items-center">
                <div>
                  <span className="text-[9px] font-bold text-[#6E5A4B] uppercase tracking-wider block">Antrean Lokal</span>
                  <span className="text-lg font-bold text-[#141414] font-mono">{queueCount} Records</span>
                </div>
                {queueCount > 0 && isOnline && (
                  <button 
                    onClick={() => {
                      if (typeof window !== 'undefined') {
                        window.dispatchEvent(new CustomEvent('pos-queue-updated'));
                      }
                    }}
                    className="bg-[#6F4E37] border border-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] text-[10px] font-bold uppercase tracking-wider px-3.5 py-2 rounded-xl transition-all cursor-pointer"
                  >
                    Sync Queue
                  </button>
                )}
              </div>

              {queueCount > 0 ? (
                <div className="text-[10px] font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3 leading-relaxed">
                  ⚠️ Ada {queueCount} data menunggu diunggah. Sinkronisasi otomatis berjalan di latar belakang.
                </div>
              ) : (
                <div className="text-[10px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Semua transaksi tersinkronisasi 100% dengan cloud.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Appointments Booking Stats */}
        <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl p-6 shadow-premium-sm flex flex-col justify-between min-h-[220px]">
          <div>
            <h3 className="text-sm font-semibold text-[#141414] mb-4 uppercase tracking-wider flex items-center gap-1.5">
              <CalendarDays className="w-4 h-4 text-[#6F4E37]" />
              Reservasi Hari Ini
            </h3>
            <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-[#141414]">
              <div className="bg-[#FAF5EE] p-3 rounded-xl border border-[#DFCEB8] flex flex-col justify-between">
                <span className="text-[9px] font-bold text-[#6E5A4B] uppercase tracking-wider">Total Booking</span>
                <span className="text-lg font-bold font-mono mt-1">{bookingStats.total}</span>
              </div>
              <div className="bg-[#FAF5EE] p-3 rounded-xl border border-[#DFCEB8] flex flex-col justify-between">
                <span className="text-[9px] font-bold text-[#6E5A4B] uppercase tracking-wider">Telah Selesai</span>
                <span className="text-lg font-bold font-mono mt-1 text-emerald-700">{bookingStats.done}</span>
              </div>
              <div className="bg-[#FAF5EE] p-3 rounded-xl border border-[#DFCEB8] flex flex-col justify-between col-span-2 flex-row items-center justify-between">
                <div className="flex flex-col">
                  <span className="text-[9px] font-bold text-[#6E5A4B] uppercase tracking-wider">Sedang Cukur / Terjadwal</span>
                  <span className="text-sm font-bold font-mono mt-0.5 text-[#141414]">
                    {bookingStats.inProgress} Layanan · {bookingStats.scheduled} Terjadwal
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* ────────────────── SRE TELEMETRY COLLAPSIBLE PANEL ────────────────── */}
      {userRole === 'Owner/Manager' && systemDiagnostics !== null && (
        <section className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl p-4 shadow-premium-sm">
          <button 
            onClick={() => setIsSystemDiagnosticsOpen(!isSystemDiagnosticsOpen)}
            className="w-full flex justify-between items-center text-xs font-bold text-[#141414] uppercase tracking-wider cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4.5 h-4.5 text-[#6F4E37]" />
              <span>SRE Diagnostics &amp; Telemetry Panel</span>
            </div>
            <div className="flex items-center gap-2 bg-[#FAF5EE] border border-[#DFCEB8] px-2.5 py-1 rounded-xl text-[9px] text-[#4A3323]">
              OWNER MODE
              {isSystemDiagnosticsOpen ? <ChevronUp className="w-3.5 h-3.5 text-[#6F4E37]" /> : <ChevronDown className="w-3.5 h-3.5 text-[#6F4E37]" />}
            </div>
          </button>

          {isSystemDiagnosticsOpen && (
            <div className="mt-4 pt-4 border-t border-[#DFCEB8] grid grid-cols-1 md:grid-cols-2 gap-6 text-xs font-semibold text-[#4A3B31]">
              <div className="space-y-4">
                <h4 className="text-[10px] font-bold text-[#4A3323] uppercase tracking-widest border-b border-[#DFCEB8] pb-1">Circuit Breaker &amp; Clock Sync</h4>
                
                <div className="grid grid-cols-2 gap-3 font-mono">
                  <div className="bg-[#FAF5EE] p-3 rounded-xl border border-[#DFCEB8]">
                    <span className="text-[9px] font-bold text-[#6E5A4B] uppercase block mb-1">Breaker Status</span>
                    <span className={`text-xs font-bold ${systemDiagnostics.circuitBreakerStatus === 'CLOSED' ? 'text-emerald-700' : 'text-red-600'}`}>
                      {systemDiagnostics.circuitBreakerStatus}
                    </span>
                  </div>
                  <div className="bg-[#FAF5EE] p-3 rounded-xl border border-[#DFCEB8]">
                    <span className="text-[9px] font-bold text-[#6E5A4B] uppercase block mb-1">Sync Failures</span>
                    <span className="text-xs font-bold text-red-600">{systemDiagnostics.circuitBreakerFailures}</span>
                  </div>
                  <div className="bg-[#FAF5EE] p-3 rounded-xl border border-[#DFCEB8] col-span-2 flex justify-between items-center">
                    <div>
                      <span className="text-[9px] font-bold text-[#6E5A4B] uppercase block mb-1">Clock Drift</span>
                      <span className="text-xs font-bold text-[#141414]">{systemDiagnostics.clockDriftMs} ms</span>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${Math.abs(systemDiagnostics.clockDriftMs) < 5000 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'}`}>
                      {Math.abs(systemDiagnostics.clockDriftMs) < 5000 ? 'NORMAL' : 'DRIFTED'}
                    </span>
                  </div>
                </div>

                <div className="bg-[#FAF5EE] p-3 rounded-xl border border-[#DFCEB8] flex justify-between items-center font-mono">
                  <span className="text-xs text-[#4A3B31]">Integrity Checker Status</span>
                  <span className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full ${systemDiagnostics.integrityStatus === 'CLEAN' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
                    {systemDiagnostics.integrityStatus}
                  </span>
                </div>
              </div>

              <div className="space-y-4">
                <h4 className="text-[10px] font-bold text-[#4A3323] uppercase tracking-widest border-b border-[#DFCEB8] pb-1">Dead Letter Queue (Quarantined)</h4>
                {systemDiagnostics.localIssues && systemDiagnostics.localIssues.length > 0 ? (
                  <div className="max-h-40 overflow-y-auto space-y-2 border border-red-200 p-2 rounded-xl bg-red-50/70">
                    {systemDiagnostics.localIssues.map((issue: any, index: number) => (
                      <div key={index} className="p-2.5 bg-[#FCF9F4] rounded-lg border border-red-200 font-mono text-xs leading-tight space-y-1">
                        <div className="flex justify-between items-center text-red-700">
                          <span className="font-bold">{issue.type}</span>
                          <span className="text-[#7A6758] text-[10px]">{issue.quarantinedAt?.split('T')[1]?.substring(0,8)}</span>
                        </div>
                        <p className="text-[#4A3B31] truncate">Err: {issue.errorLog}</p>
                        <span className="text-[#7A6758] text-[10px] block select-all">Correlation: {issue.correlationId}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-4 rounded-xl text-center flex flex-col items-center justify-center gap-1 min-h-[120px]">
                    <Database className="w-6 h-6 text-emerald-600 mb-1" />
                    <p className="text-xs font-bold">Dead Letter Queue Clean</p>
                    <p className="text-[10px] text-emerald-700">No quarantined sync mutations detected.</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ────────────────── SHIFT CLOSE DOUBLE CONFIRMATION MODAL ────────────────── */}
      {isCloseShiftModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[#141414]/60 backdrop-blur-md" onClick={() => setIsCloseShiftModalOpen(false)} />
          
          <div className="relative bg-[#FCF9F4] border border-[#DFCEB8] max-w-md w-full rounded-3xl p-6 shadow-premium-lg overflow-hidden">
            <div className="flex justify-between items-center pb-3 border-b border-[#DFCEB8]">
              <h3 className="text-base font-bold text-[#141414] flex items-center gap-1.5 font-display">
                <Lock className="w-4 h-4 text-[#6F4E37]" />
                Konfirmasi Tutup Shift
              </h3>
              <button onClick={() => setIsCloseShiftModalOpen(false)} className="text-[#6E5A4B] hover:text-[#141414] font-bold cursor-pointer">
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="bg-[#FAF5EE] p-4 rounded-2xl border border-[#DFCEB8] space-y-3 text-xs font-semibold text-[#141414]">
                <div className="flex justify-between items-center">
                  <span className="text-[#6E5A4B] font-normal">Operator Sesi:</span>
                  <span className="font-bold">{shiftSummary.operatorName}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#6E5A4B] font-normal">Modal Awal:</span>
                  <span className="font-bold font-mono">Rp {shiftSummary.startingCash.toLocaleString('id-ID')}</span>
                </div>
                <div className="flex justify-between items-center border-t border-[#DFCEB8] pt-2">
                  <span className="text-[#6E5A4B] font-normal font-bold">Ekspektasi Uang di Laci:</span>
                  <span className="font-bold text-[#141414] font-mono text-sm">Rp {shiftSummary.expectedCash.toLocaleString('id-ID')}</span>
                </div>
              </div>

              {/* Input Actual Cash */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-[#4A3323]">
                  Uang Tunai Fisik Aktual di Laci (Rupiah)
                </label>
                <div className="relative rounded-xl shadow-premium-sm">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                    <span className="text-[#6E5A4B] text-sm font-bold">Rp</span>
                  </div>
                  <input
                    type="number"
                    value={actualCashInput}
                    onChange={(e) => setActualCashInput(e.target.value)}
                    className="w-full bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl pl-9 pr-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:border-[#6F4E37] font-mono text-[#141414] placeholder:text-[#9C8B7A]"
                    placeholder="Masukkan jumlah fisik kas laci..."
                  />
                </div>
              </div>

              {/* Variance display */}
              {actualCashInput.trim() !== '' && (
                <div className="flex justify-between items-center p-3 rounded-xl border text-xs font-bold font-mono bg-[#FAF5EE] border-[#DFCEB8] text-[#141414]">
                  <span>Selisih (Variance):</span>
                  <span className={`${
                    calculatedVariance === 0 ? 'text-emerald-700' :
                    calculatedVariance > 0 ? 'text-emerald-700' : 'text-red-600'
                  }`}>
                    {calculatedVariance === 0 ? 'Sesuai (Rp 0)' :
                     calculatedVariance > 0 ? `Surplus +Rp ${calculatedVariance.toLocaleString('id-ID')}` :
                     `Defisit -Rp ${Math.abs(calculatedVariance).toLocaleString('id-ID')}`}
                  </span>
                </div>
              )}

              {/* Checkbox Gate */}
              <div className="flex items-start gap-2.5 pt-2 select-none">
                <input
                  type="checkbox"
                  id="confirm-close-check"
                  checked={confirmChecked}
                  onChange={(e) => setConfirmChecked(e.target.checked)}
                  className="mt-0.5 rounded accent-[#6F4E37] w-3.5 h-3.5 cursor-pointer"
                />
                <label htmlFor="confirm-close-check" className="text-xs font-semibold text-[#4A3B31] leading-tight cursor-pointer">
                  Saya mengonfirmasi bahwa penghitungan uang kas fisik aktual di laci kasir telah sesuai dengan isian di atas.
                </label>
              </div>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                onClick={() => setIsCloseShiftModalOpen(false)}
                className="flex-1 bg-[#F5EDE2] border border-[#DFCEB8] text-[#4A3323] hover:bg-[#E8D8C3] text-xs font-bold uppercase tracking-wider py-3 rounded-xl transition-all cursor-pointer text-center"
              >
                Batalkan
              </button>
              <button
                onClick={handleConfirmCloseShift}
                disabled={!confirmChecked || actualCashInput.trim() === ''}
                className={`flex-1 text-xs font-bold uppercase tracking-wider py-3 rounded-xl transition-all text-center flex items-center justify-center gap-1.5 cursor-pointer ${
                  confirmChecked && actualCashInput.trim() !== ''
                    ? 'bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] shadow-premium-sm'
                    : 'bg-[#E5D7C6] border border-[#DFCEB8] text-[#9C8B7A] cursor-not-allowed'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                Tutup Shift
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
