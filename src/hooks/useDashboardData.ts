import { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getStorageAdapter, loadActiveShift, detectClockDrift } from '../utils/storageEngine';
import { getSystemStateSnapshot } from '../utils/observability';
import { runIntegrityCheck } from '../utils/integrityChecker';
import {
  buildPresetDateRange,
  resolveDashboardDateBoundaries,
  type DashboardDateRange,
} from '../utils/dashboardReport';

export function useDashboardData(
  isOnline: boolean,
  userRole: string,
  dateRange?: DashboardDateRange
) {
  const effectiveRange = useMemo(
    () => dateRange || buildPresetDateRange('today'),
    [dateRange]
  );
  const boundaries = useMemo(
    () => resolveDashboardDateBoundaries(effectiveRange),
    [effectiveRange]
  );

  const [offlineQueue, setOfflineQueue] = useState<any[]>([]);
  const [quarantinedCount, setQuarantinedCount] = useState<number>(0);
  const [activeShift, setActiveShift] = useState<any | null>(null);
  const [systemSnapshot, setSystemSnapshot] = useState<any | null>(null);
  const [clockDrift, setClockDrift] = useState<any | null>(null);
  const [integrityReport, setIntegrityReport] = useState<any | null>(null);
  const [isLoadingOffline, setIsLoadingOffline] = useState(true);

  const loadOfflineData = async () => {
    setIsLoadingOffline(true);
    try {
      const db = await getStorageAdapter();
      const isOwner = userRole === 'Owner/Manager';

      // 1. Basic cashier data (always loaded, lightweight envelopes only)
      const [queueItems, quarantinedItems, shiftData] = await Promise.all([
        db.getAll('OFFLINE_MUTATION_QUEUE').catch(() => []),
        db.getAll('QUARANTINED_MUTATIONS').catch(() => []),
        loadActiveShift().catch(() => null),
      ]);

      setOfflineQueue(queueItems || []);
      setQuarantinedCount(quarantinedItems?.length || 0);
      setActiveShift(shiftData);

      // 2. Role-Gated Telemetry Queries (Skipped for Cashiers)
      if (isOwner) {
        const [snapshot, drift] = await Promise.all([
          getSystemStateSnapshot().catch(() => null),
          detectClockDrift().catch(() => null),
        ]);

        let integrity = null;
        if (isOnline) {
          const { supabase } = await import('../lib/supabaseClient');
          integrity = await runIntegrityCheck(supabase, { runDbChecks: true, silent: true }).catch(() => null);
        } else {
          integrity = await runIntegrityCheck(null, { runDbChecks: false, silent: true }).catch(() => null);
        }

        setSystemSnapshot(snapshot);
        setClockDrift(drift);
        setIntegrityReport(integrity);
      } else {
        setSystemSnapshot(null);
        setClockDrift(null);
        setIntegrityReport(null);
      }
    } catch (err) {
      console.warn('Failed to load offline data for dashboard hook:', err);
    } finally {
      setIsLoadingOffline(false);
    }
  };

  useEffect(() => {
    loadOfflineData();

    const handleQueueUpdated = () => loadOfflineData();
    const handleSyncComplete = () => loadOfflineData();
    const handleShiftUpdated = () => loadOfflineData();
    const handleRevalidate = () => loadOfflineData();

    window.addEventListener('pos-queue-updated', handleQueueUpdated);
    window.addEventListener('global-sync-complete', handleSyncComplete);
    window.addEventListener('shift-updated', handleShiftUpdated);
    window.addEventListener('focus', handleRevalidate);
    window.addEventListener('visibilitychange', handleRevalidate);

    return () => {
      window.removeEventListener('pos-queue-updated', handleQueueUpdated);
      window.removeEventListener('global-sync-complete', handleSyncComplete);
      window.removeEventListener('shift-updated', handleShiftUpdated);
      window.removeEventListener('focus', handleRevalidate);
      window.removeEventListener('visibilitychange', handleRevalidate);
    };
  }, [userRole, isOnline]);

  // Dedicated lightweight query for the LIVE active shift's cash transactions
  // so active shift expectedCash remains 100% accurate even when Owner browses historical dates.
  const { data: activeShiftTxs, refetch: refetchActiveShiftTxs } = useQuery({
    queryKey: ['dashboard-active-shift-txs', activeShift?.id || null],
    queryFn: async () => {
      if (!activeShift?.id) return [];
      const { supabase, isSupabaseReady } = await import('../lib/supabaseClient');
      if (!isSupabaseReady) return [];

      const { data, error } = await supabase
        .from('transactions')
        .select('id, total_amount, created_at, customer_id, payment_method, shift_id')
        .eq('status', 'Done')
        .eq('shift_id', activeShift.id);

      if (error) {
        console.warn('Failed to fetch active shift transactions:', error);
        return [];
      }
      return data || [];
    },
    enabled: isOnline && Boolean(activeShift?.id),
  });

  const {
    data: onlineSalesData,
    isLoading: isLoadingOnline,
    refetch: refetchOnline,
  } = useQuery({
    queryKey: ['dashboard-sales', boundaries.startDate, boundaries.endDate, userRole],
    queryFn: async () => {
      const { supabase, isSupabaseReady } = await import('../lib/supabaseClient');
      if (!isSupabaseReady) throw new Error('Supabase credentials not ready');

      const { startIso, endExclusiveIso, prevStartIso } = boundaries;

      // Query 1: Transactions across [previous period .. selected end]
      const { data: allTxs, error: txsError } = await supabase
        .from('transactions')
        .select(`
          id,
          total_amount,
          discount_amount,
          created_at,
          customer_id,
          payment_method,
          shift_id,
          transaction_items (
            service_id,
            quantity
          )
        `)
        .eq('status', 'Done')
        .gte('created_at', prevStartIso)
        .lt('created_at', endExclusiveIso);

      if (txsError) throw txsError;

      const startMs = new Date(startIso).getTime();
      const endMs = new Date(endExclusiveIso).getTime();
      const prevStartMs = new Date(prevStartIso).getTime();

      const periodTxs = (allTxs || []).filter((tx: any) => {
        if (!tx.created_at) return false;
        const t = new Date(tx.created_at).getTime();
        return t >= startMs && t < endMs;
      });

      const previousPeriodTxs = (allTxs || []).filter((tx: any) => {
        if (!tx.created_at) return false;
        const t = new Date(tx.created_at).getTime();
        return t >= prevStartMs && t < startMs;
      });

      // Query 2: Historical daily revenue aggregates (for macro chart views)
      let serverRevenue: Array<{ date: string; total: number }> = [];
      try {
        const { data: viewData, error: viewError } = await supabase
          .from('v_daily_revenue')
          .select('date, total')
          .order('date', { ascending: true });

        if (viewError) throw viewError;

        serverRevenue =
          viewData?.map((item: any) => ({
            date: item.date,
            total: Number(item.total) || 0,
          })) || [];
      } catch (err) {
        console.warn('v_daily_revenue view not available, falling back to direct aggregation:', err);
        const { data: fallbackTxs, error: fallbackError } = await supabase
          .from('transactions')
          .select('total_amount, created_at')
          .eq('status', 'Done');

        if (fallbackError) throw fallbackError;

        const dateMap: Record<string, number> = {};
        fallbackTxs?.forEach((tx: any) => {
          if (tx.created_at) {
            const d = new Date(tx.created_at);
            const dateStr = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
            dateMap[dateStr] = (dateMap[dateStr] || 0) + (Number(tx.total_amount) || 0);
          }
        });

        serverRevenue = Object.entries(dateMap)
          .map(([date, total]) => ({ date, total }))
          .sort((a, b) => a.date.localeCompare(b.date));
      }

      const count = periodTxs.length;
      const sum = periodTxs.reduce((acc: number, curr: any) => acc + (Number(curr.total_amount) || 0), 0);
      const totalDiscount = periodTxs.reduce((acc: number, curr: any) => acc + (Number(curr.discount_amount) || 0), 0);
      const yesterdayCount = previousPeriodTxs.length;
      const yesterdaySum = previousPeriodTxs.reduce((acc: number, curr: any) => acc + (Number(curr.total_amount) || 0), 0);

      const serviceCounts: Record<string, number> = {};
      const hourlyActivity: Record<string, { value: number; amount: number }> = {};

      periodTxs.forEach((tx: any) => {
        tx.transaction_items?.forEach((item: any) => {
          if (item.service_id) {
            const qty = Math.max(1, Number(item.quantity) || 1);
            serviceCounts[item.service_id] = (serviceCounts[item.service_id] || 0) + qty;
          }
        });

        if (tx.created_at) {
          const hourStr = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Jakarta',
            hour: '2-digit',
            hour12: false,
          }).format(new Date(tx.created_at));
          const label = `${hourStr.padStart(2, '0')}:00`;
          if (!hourlyActivity[label]) hourlyActivity[label] = { value: 0, amount: 0 };
          hourlyActivity[label].value += 1;
          hourlyActivity[label].amount += Number(tx.total_amount) || 0;
        }
      });

      return {
        rawTxs: periodTxs,
        recentTxs: allTxs || [],
        serverRevenue,
        count,
        sum,
        totalDiscount,
        yesterdayCount,
        yesterdaySum,
        serviceCounts,
        hourlyActivity,
      };
    },
    enabled: isOnline,
  });

  return {
    offlineQueue,
    quarantinedCount,
    activeShift,
    activeShiftTxs: activeShiftTxs || [],
    systemSnapshot,
    clockDrift,
    integrityReport,
    dateBoundaries: boundaries,
    onlineSalesData: onlineSalesData || {
      rawTxs: [],
      recentTxs: [],
      serverRevenue: [],
      count: 0,
      sum: 0,
      totalDiscount: 0,
      yesterdayCount: 0,
      yesterdaySum: 0,
      serviceCounts: {},
      hourlyActivity: {},
    },
    isLoading: (isOnline && isLoadingOnline) || isLoadingOffline,
    refetch: () => {
      loadOfflineData();
      if (isOnline) {
        refetchOnline();
        if (activeShift?.id) refetchActiveShiftTxs();
      }
    },
  };
}
export default useDashboardData;
