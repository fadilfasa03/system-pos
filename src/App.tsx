import { useState, useEffect, useMemo } from 'react';
import { 
  CloudOff, 
  RefreshCw, 
  Bell, 
  User, 
  Info, 
  HelpCircle,
  Database,
  Trash2,
  Lock,
  ChevronRight,
  Sparkles,
  Wifi,
  Sliders,
  AlertCircle,
  CheckCircle,
  Users,
  ShoppingBag,
  Calendar,
  Menu,
  LayoutDashboard,
  Bookmark,
  LogOut,
  Settings,
  Download,
  Smartphone,
  Coins,
  ClipboardList,
  PanelLeftClose,
  PanelLeftOpen
} from 'lucide-react';

import Sidebar from './components/Sidebar';
import POSTerminalView from './components/POSTerminalView';
import LoginView from './components/LoginView';
import UpdateNotificationBanner from './components/UpdateNotificationBanner';

import { lazy, Suspense } from 'react';
import { DashboardSkeleton, CustomerDBSkeleton } from './components/Skeletons';

const DashboardView = lazy(() => import('./components/DashboardView'));
const CustomerDBView = lazy(() => import('./components/CustomerDBView'));
const ServiceCatalogView = lazy(() => import('./components/ServiceCatalogView'));
const AppointmentsView = lazy(() => import('./components/AppointmentsView'));
const UserManagementView = lazy(() => import('./components/UserManagementView'));
const KapsterCommissionView = lazy(() => import('./components/KapsterCommissionView'));
const WalkinQueueView = lazy(() => import('./components/WalkinQueueView'));
const QueueInspector = lazy(() => import('./components/QueueInspector'));
const VoidAuthCard = lazy(() => import('./components/VoidAuthCard'));

import { useAuth } from './hooks/useAuth';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDashboardData } from './hooks/useDashboardData';
import {
  selectRevenue,
  selectTransactionCount,
  selectYesterdayRevenue,
  selectYesterdayTransactionCount,
  selectGuestRatio,
  selectSyncStatus,
  selectTopServices,
  selectAverageTicketSize,
  selectPaymentMethodSplits,
  selectPaymentMethodBreakdown,
  selectMembershipTierCounts,
  selectShiftSummary,
  selectBookingStatistics,
  selectSystemDiagnostics,
  selectHybridRevenueSeries,
  HybridRevenueResult
} from './utils/dashboardSelectors';
import {
  buildPresetDateRange,
  type DashboardDateRange
} from './utils/dashboardReport';

import { Treatment, Customer, Appointment, Discount, SystemUser, Therapist, WalkinQueueItem } from './types';
import { getQueueCount, safeAddToQueue, getOfflineSalesAggregate, bootstrapPublicCredentials, openSecureDB } from './utils/storageEngine';
import { runCustomerIdRecovery, hasInvalidCustomerIds } from './utils/recoveryMigration';
import { runIntegrityCheck } from './utils/integrityChecker';
import { runAllAnomalyChecks, startOfflineTracking } from './utils/anomalyDetector';

// Strict Transformer: Mencegah undefined/null dari tabel services DB ke UI
const mapServiceToTreatment = (service: any): Treatment => {
  const isRetail = service?.item_type === 'retail';
  return {
    id: service?.id || '',
    nama_layanan: service?.nama_layanan || 'Unknown Service',
    kategori: service?.kategori || (isRetail ? 'Produk Ritel' : 'Uncategorized'),
    harga_jual: Number(service?.harga_jual) || 0,
    duration: isRetail ? 0 : (Number(service?.duration_minutes) || 30),
    item_type: isRetail ? 'retail' : 'service',
    stock_qty: isRetail
      ? (service?.stock_qty !== null && service?.stock_qty !== undefined ? Number(service.stock_qty) : 0)
      : null,
    min_stock_alert: service?.min_stock_alert !== null && service?.min_stock_alert !== undefined
      ? Number(service.min_stock_alert)
      : 5,
    sku: service?.sku || null,
    description: service?.description || '',
    availableOffline: Boolean(service?.available_offline ?? true),
    is_active: Boolean(service?.is_active ?? true),
    icon: isRetail ? 'inventory_2' :
          service?.kategori?.toLowerCase().includes('hair') ? 'content_cut' :
          service?.kategori?.toLowerCase().includes('reflexology') ? 'spa' : 'face'
  };
};

const getAsiaJakartaStartOfDay = () => {
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' });
  const parts = formatter.formatToParts(new Date());
  const m = parts.find(p => p.type === 'month')!.value;
  const d = parts.find(p => p.type === 'day')!.value;
  const y = parts.find(p => p.type === 'year')!.value;
  return `${y}-${m}-${d}T00:00:00+07:00`;
};

const getAsiaJakartaYesterdayStart = (todayStartStr: string) => {
  const todayDate = new Date(todayStartStr);
  const yesterdayDate = new Date(todayDate.getTime() - 24 * 60 * 60 * 1000);
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' });
  const parts = formatter.formatToParts(yesterdayDate);
  const m = parts.find(p => p.type === 'month')!.value;
  const d = parts.find(p => p.type === 'day')!.value;
  const y = parts.find(p => p.type === 'year')!.value;
  return `${y}-${m}-${d}T00:00:00+07:00`;
};



export default function App() {
  // Connectivity Detection: Gunakan navigator.onLine + browser events.
  // Ping HTTP ke /rest/v1/ dihapus karena menyebabkan 'Fetch failed' akibat
  // CORS/HEAD blocking. navigator.onLine adalah Web API standar tanpa
  // network request tambahan dan tidak memblokir catalog fetch.
  const checkActualConnectivity = (): boolean => navigator.onLine;

  const { isLoggedIn, isCheckingAuth, currentUser: authUser, handleLogin, handleLogout: authLogout } = useAuth(checkActualConnectivity);
  const { isInstallable, installed, showIOSPrompt, installApp } = usePWAInstall();
  const queryClient = useQueryClient();
  const LANDSCAPE_SIDEBAR_STORAGE_KEY = 'barberdesk_landscape_sidebar_open';
  const [currentTab, setCurrentTab] = useState('pos');
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [viewportWidth, setViewportWidth] = useState<number>(
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const isMobile = viewportWidth < 768;
  const isTabletPortrait = viewportWidth >= 768 && viewportWidth < 1024;
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isPortraitSidebarOpen, setIsPortraitSidebarOpen] = useState(false);
  const [isLandscapeSidebarOpen, setIsLandscapeSidebarOpen] = useState<boolean>(() => {
    try {
      const saved = sessionStorage.getItem(LANDSCAPE_SIDEBAR_STORAGE_KEY);
      if (saved === 'false') return false;
      if (saved === 'true') return true;
    } catch { /* ignore */ }
    return true;
  });

  const isSidebarVisible = isTabletPortrait ? isPortraitSidebarOpen : isLandscapeSidebarOpen;

  useEffect(() => {
    const handleViewportChange = () => {
      const nextWidth = window.innerWidth;
      setViewportWidth((prevWidth) => {
        const crossedTabletBreakpoint = (prevWidth < 1024) !== (nextWidth < 1024);
        const crossedMobileBreakpoint = (prevWidth < 768) !== (nextWidth < 768);
        if (crossedTabletBreakpoint || crossedMobileBreakpoint) {
          setIsPortraitSidebarOpen(false);
          setIsMobileMenuOpen(false);
        }
        return nextWidth;
      });
    };
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('orientationchange', handleViewportChange);
    return () => {
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('orientationchange', handleViewportChange);
    };
  }, []);

  useEffect(() => {
    if (!isTabletPortrait || !isPortraitSidebarOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsPortraitSidebarOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isTabletPortrait, isPortraitSidebarOpen]);

  const handleToggleSidebar = () => {
    if (isTabletPortrait) {
      setIsPortraitSidebarOpen((prev) => !prev);
    } else {
      setIsLandscapeSidebarOpen((prev) => {
        const next = !prev;
        try {
          sessionStorage.setItem(LANDSCAPE_SIDEBAR_STORAGE_KEY, String(next));
        } catch { /* ignore */ }
        return next;
      });
    }
  };

  const handleCloseSidebar = () => {
    if (isTabletPortrait) {
      setIsPortraitSidebarOpen(false);
    } else {
      setIsLandscapeSidebarOpen(false);
      try {
        sessionStorage.setItem(LANDSCAPE_SIDEBAR_STORAGE_KEY, 'false');
      } catch { /* ignore */ }
    }
  };
  // Derived quarantinedCount from useDashboardData hook

  // =========================================================================
  // currentUser: derivasi dinamis dari Supabase Auth session (authUser)
  // Nama kasir pada struk thermal, header, dan sidebar kini ditarik otomatis
  // dari user_metadata yang terdaftar di Supabase Dashboard.
  // =========================================================================
  const currentUser: SystemUser = authUser ? {
    id: authUser.id,
    email: authUser.email || '',
    username: authUser.username || authUser.user_metadata?.username || '',
    nama_lengkap: authUser.user_metadata?.nama_lengkap
      || authUser.user_metadata?.full_name
      || authUser.email
      || 'Kasir',
    role: (authUser.user_metadata?.role as SystemUser['role']) || 'Kasir/Front Desk',
    is_active: true,
    created_at: authUser.created_at
  } : {
    id: '',
    email: '',
    username: '',
    nama_lengkap: '',
    role: 'Kasir/Front Desk',
    is_active: false
  };

  // userRole derivasi dari currentUser.role — tidak lagi hardcoded / dropdown manual
  const userRole = currentUser.role as 'Owner/Manager' | 'Kasir/Front Desk' | 'Terapis';
  const [activeReceiptUrl, setActiveReceiptUrl] = useState<string | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [softAlert, setSoftAlert] = useState<any | null>(null);
  const [hardFailure, setHardFailure] = useState<any | null>(null);
  const [syncEngineState, setSyncEngineState] = useState<{ frozen: boolean; reason?: string } | null>(null);

  const handleViewReceipt = async (mediaPath: string) => {
    if (!mediaPath) return;
    if (mediaPath.startsWith('data:image')) {
      setActiveReceiptUrl(mediaPath);
      setIsReceiptModalOpen(true);
      return;
    }

    try {
      const { supabase } = await import('./lib/supabaseClient');
      const { data, error } = await supabase.storage
        .from('transaction-receipts')
        .createSignedUrl(mediaPath, 1800); // 30 minutes signed URL

      if (error) throw error;
      if (data?.signedUrl) {
        setActiveReceiptUrl(data.signedUrl);
        setIsReceiptModalOpen(true);
      }
    } catch (err) {
      console.error("Failed to generate signed URL for receipt:", err);
      // Fallback: if error or offline, try directly
      setActiveReceiptUrl(mediaPath);
      setIsReceiptModalOpen(true);
    }
  };

  const [notificationsCount, setNotificationsCount] = useState(1);
  const [notifications, setNotifications] = useState<string[]>([
    'Selamat datang kembali di BarberDesk — Dashboard Barbershop Siap Digunakan.'
  ]);

  // Network connection state reading from native browser API
  const [isOnline, setIsOnline] = useState(typeof window !== 'undefined' ? navigator.onLine : true);
  const [dashboardDateRange, setDashboardDateRange] = useState<DashboardDateRange>(() => buildPresetDateRange('today'));
  const effectiveDashboardRange = useMemo(
    () => (userRole === 'Owner/Manager' ? dashboardDateRange : buildPresetDateRange('today')),
    [userRole, dashboardDateRange]
  );
  const {
    offlineQueue,
    quarantinedCount: hookQuarantinedCount,
    activeShift,
    activeShiftTxs,
    systemSnapshot,
    clockDrift,
    integrityReport,
    dateBoundaries,
    onlineSalesData,
    isLoading: isLoadingDashboard,
    refetch: refetchDashboard
  } = useDashboardData(isOnline, userRole, effectiveDashboardRange);
  const pendingSyncCount = offlineQueue.length;
  const quarantinedCount = hookQuarantinedCount;
  const syncStatus = selectSyncStatus(isOnline, pendingSyncCount, quarantinedCount);
  const [offlineTxs, setOfflineTxs] = useState<any[]>([]);
  const [offlineCusts, setOfflineCusts] = useState<Customer[]>([]);

  const [posDraft, setPosDraft] = useState<{
    customerId: string;
    treatmentId?: string;
    appointmentId?: string;
    walkinQueueId?: string;
    therapistId?: string;
  } | null>(null);

  // Decoupled states using IndexedDB caches
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [walkinQueue, setWalkinQueue] = useState<WalkinQueueItem[]>([]);
  const [therapists, setTherapists] = useState<Therapist[]>([]);
  const [services, setServices] = useState<any[]>([]);

  const treatments: Treatment[] = useMemo(() => services.map(mapServiceToTreatment), [services]);

  const runIntegrityAndAnomalyChecks = async () => {
    try {
      const { supabase } = await import('./lib/supabaseClient');
      await runIntegrityCheck(supabase, { runDbChecks: isOnline, silent: false });
      await runAllAnomalyChecks(supabase, null);
    } catch (err) {
      console.error('[App] Error running integrity/anomaly checks:', err);
    }
  };

  useEffect(() => {
    const handleSoftAlert = (e: any) => {
      setSoftAlert(e.detail);
    };
    const handleHardFailure = (e: any) => {
      setHardFailure(e.detail);
    };
    const handleSyncEngineFrozen = (e: any) => {
      setSyncEngineState({ frozen: true, reason: e.detail?.reason });
    };

    window.addEventListener('fsrms-soft-alert' as any, handleSoftAlert);
    window.addEventListener('fsrms-hard-failure' as any, handleHardFailure);
    window.addEventListener('sync-engine-frozen' as any, handleSyncEngineFrozen);

    return () => {
      window.removeEventListener('fsrms-soft-alert' as any, handleSoftAlert);
      window.removeEventListener('fsrms-hard-failure' as any, handleHardFailure);
      window.removeEventListener('sync-engine-frozen' as any, handleSyncEngineFrozen);
    };
  }, []);

  useEffect(() => {
    let monitorId: any = null;
    if (!isOnline) {
      monitorId = startOfflineTracking();
    }
    return () => {
      if (monitorId) clearInterval(monitorId);
    };
  }, [isOnline]);

  const fetchServices = async () => {
    try {
      const db = await openSecureDB();
      if (isOnline) {
        const { supabase } = await import('./lib/supabaseClient');
        const { data, error } = await supabase
          .from('services')
          .select('*')
          .eq('is_active', true);
        if (error) throw error;
        if (data) {
          // Clear and save to IndexedDB cache
          const tx = db.transaction('LOCAL_SERVICE_CACHE', 'readwrite');
          const store = tx.objectStore('LOCAL_SERVICE_CACHE');
          await store.clear();
          for (const svc of data) {
            await store.put(svc);
          }
          await tx.done;
          
          setServices(data);
          return;
        }
      }
    } catch (err) {
      console.warn("Failed to fetch services from Supabase, loading from IndexedDB:", err);
    }

    try {
      const db = await openSecureDB();
      const allCached = await db.getAll('LOCAL_SERVICE_CACHE');
      if (allCached && allCached.length > 0) {
        setServices(allCached);
      }
    } catch (err) {
      console.error("Failed to load offline services from IndexedDB:", err);
    }
  };

  const fetchCustomers = async () => {
    try {
      const db = await openSecureDB();
      if (isOnline) {
        const { supabase } = await import('./lib/supabaseClient');
        const { data, error } = await supabase
          .from('customers')
          .select('*');
        if (error) throw error;
        if (data) {
          const mappedFromSupabase: Customer[] = data.map((c: any) => ({
            id: c.id,
            name: c.nama_lengkap,
            phone: c.nomor_telepon,
            discount_id: c.discount_id || undefined,
            totalVisits: Number(c.total_kunjungan) || 0,
            totalOmset: Number(c.total_omset) || 0,
            joinDate: c.created_at ? new Date(c.created_at).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' }) : 'Unknown',
            tier: c.id === '00000000-0000-0000-0000-000000000000' ? 'Silver' : (c.membership_tier || 'Silver'),
            email: c.email || undefined,
            notes: c.catatan_khusus || undefined
          }));

          // Only keep local-only customers if there are actually pending CREATE_CUSTOMER mutations.
          // Otherwise clear stale ghost customers from other/previous databases so they never cause FK 409 errors.
          const queueTx = db.transaction('OFFLINE_MUTATION_QUEUE', 'readonly');
          const pendingQueueItems: any[] = await queueTx.objectStore('OFFLINE_MUTATION_QUEUE').getAll().catch(() => []);
          const hasPendingCreateCustomer = pendingQueueItems.some((item: any) => item.type === 'CREATE_CUSTOMER');

          let merged = mappedFromSupabase;
          if (hasPendingCreateCustomer) {
            const localTx = db.transaction('LOCAL_CUSTOMER_CACHE', 'readonly');
            const existingLocal: Customer[] = await localTx.objectStore('LOCAL_CUSTOMER_CACHE').getAll();
            const supabaseIds = new Set(mappedFromSupabase.map(c => c.id));
            const pendingLocalOnly = existingLocal.filter(c => !supabaseIds.has(c.id));
            merged = [...mappedFromSupabase, ...pendingLocalOnly];
          }

          // Write clean result back to cache
          const writeTx = db.transaction('LOCAL_CUSTOMER_CACHE', 'readwrite');
          const store = writeTx.objectStore('LOCAL_CUSTOMER_CACHE');
          await store.clear();
          for (const cust of merged) {
            await store.put(cust);
          }
          await writeTx.done;

          setCustomers(merged);
          return;
        }
      }
    } catch (err) {
      console.warn("Failed to fetch customers from Supabase, loading from IndexedDB:", err);
    }

    try {
      const db = await openSecureDB();
      const allCached = await db.getAll('LOCAL_CUSTOMER_CACHE');
      if (allCached && allCached.length > 0) {
        setCustomers(allCached);
      }
    } catch (err) {
      console.error("Failed to load offline customers from IndexedDB:", err);
    }
  };



  const fetchAppointments = async () => {
    try {
      const db = await openSecureDB();
      if (isOnline) {
        const { supabase } = await import('./lib/supabaseClient');
        const { data, error } = await supabase
          .from('appointments')
          .select(`
            *,
            customers ( nama_lengkap ),
            therapists ( nama ),
            services:service_id ( id, nama_layanan, harga_jual, duration_minutes )
          `);
        if (error) throw error;
        if (data) {
          const mappedApps: Appointment[] = data.map((a: any) => {
            const startTs = new Date(a.appointment_ts);
            // Format start and end times in WIB (HH:MM)
            const startTime = startTs.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).replace(/\./g, ':');
            
            // Safely retrieve the service object (could be an array or object, or undefined)
            const serviceData = Array.isArray(a.services) ? a.services[0] : a.services;
            const duration = serviceData?.duration_minutes || 60;
            const endTs = new Date(startTs.getTime() + duration * 60 * 1000);
            const endTime = endTs.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).replace(/\./g, ':');

            // Safely retrieve therapist and customer objects
            const therapistData = Array.isArray(a.therapists) ? a.therapists[0] : a.therapists;
            const customerData = Array.isArray(a.customers) ? a.customers[0] : a.customers;

            return {
              id: a.id,
              customer_id: a.customer_id,
              therapist_id: a.therapist_id,
              therapistName: therapistData?.nama || 'Unknown',
              service_id: serviceData?.id || '00000000-0000-0000-0000-000000000000',
              patientName: customerData?.nama_lengkap || 'Walk-In Guest',
              startTime,
              endTime,
              label: serviceData?.nama_layanan || 'Layanan Barbershop',
              status: a.status || 'Scheduled',
              appointment_ts: a.appointment_ts
            };
          });

          // Save to IndexedDB
          const tx = db.transaction('LOCAL_APPOINTMENT_CACHE', 'readwrite');
          const store = tx.objectStore('LOCAL_APPOINTMENT_CACHE');
          await store.clear();
          for (const app of mappedApps) {
            await store.put(app);
          }
          await tx.done;

          setAppointments(mappedApps);
          return;
        }
      }
    } catch (err) {
      console.warn("Failed to fetch appointments from Supabase, loading from IndexedDB:", err);
    }

    try {
      const db = await openSecureDB();
      const allCached = await db.getAll('LOCAL_APPOINTMENT_CACHE');
      if (allCached && allCached.length > 0) {
        setAppointments(allCached);
      }
    } catch (err) {
      console.error("Failed to load offline appointments from IndexedDB:", err);
    }
  };

  const fetchTherapists = async () => {
    try {
      const db = await openSecureDB();
      if (isOnline) {
        const { supabase } = await import('./lib/supabaseClient');
        const { data, error } = await supabase
          .from('therapists')
          .select('*')
          .order('nama', { ascending: true });
        if (error) throw error;
        if (data) {
          const normalizedTherapists: Therapist[] = data.map((t: any) => ({
            ...t,
            commission_rate: Number(t.commission_rate) || 0
          }));
          // Save to IndexedDB
          const tx = db.transaction('LOCAL_THERAPIST_CACHE', 'readwrite');
          const store = tx.objectStore('LOCAL_THERAPIST_CACHE');
          await store.clear();
          for (const t of normalizedTherapists) {
            await store.put(t);
          }
          await tx.done;

          setTherapists(normalizedTherapists);
          return;
        }
      }
    } catch (err) {
      console.warn("Failed to fetch therapists from Supabase, loading from IndexedDB:", err);
    }

    try {
      const db = await openSecureDB();
      const allCached = await db.getAll('LOCAL_THERAPIST_CACHE');
      if (allCached && allCached.length > 0) {
        setTherapists(allCached);
      }
    } catch (err) {
      console.error("Failed to load offline therapists from IndexedDB:", err);
    }
  };

  const getJakartaTodayStr = () =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date());

  const saveWalkinQueueCache = (items: WalkinQueueItem[], dateStr: string) => {
    try {
      localStorage.setItem(`barberdesk_walkin_queue_${dateStr}`, JSON.stringify(items));
    } catch { /* ignore */ }
  };

  const fetchWalkinQueue = async () => {
    const todayStr = getJakartaTodayStr();
    try {
      if (isOnline) {
        const { supabase } = await import('./lib/supabaseClient');
        const { data, error } = await supabase
          .from('walkin_queue')
          .select(`
            *,
            customers ( nama_lengkap ),
            preferred:preferred_therapist_id ( nama ),
            assigned:assigned_therapist_id ( nama ),
            services:service_id ( nama_layanan )
          `)
          .eq('queue_date', todayStr)
          .order('queue_number', { ascending: true });

        if (error) throw error;
        if (data) {
          const mapped: WalkinQueueItem[] = data.map((row: any) => {
            const cust = Array.isArray(row.customers) ? row.customers[0] : row.customers;
            const pref = Array.isArray(row.preferred) ? row.preferred[0] : row.preferred;
            const asgn = Array.isArray(row.assigned) ? row.assigned[0] : row.assigned;
            const svc = Array.isArray(row.services) ? row.services[0] : row.services;
            return {
              id: row.id,
              queue_date: row.queue_date,
              queue_number: Number(row.queue_number) || 1,
              customer_id: row.customer_id,
              guest_name: row.guest_name || null,
              customer_name: cust?.nama_lengkap || undefined,
              preferred_therapist_id: row.preferred_therapist_id || null,
              preferred_therapist_name: pref?.nama || undefined,
              assigned_therapist_id: row.assigned_therapist_id || null,
              assigned_therapist_name: asgn?.nama || undefined,
              service_id: row.service_id || null,
              service_name: svc?.nama_layanan || undefined,
              status: row.status || 'Waiting',
              notes: row.notes || null,
              started_at: row.started_at || null,
              completed_at: row.completed_at || null,
              created_at: row.created_at
            };
          });
          setWalkinQueue(mapped);
          saveWalkinQueueCache(mapped, todayStr);
          return;
        }
      }
    } catch (err) {
      console.warn('Failed to fetch walkin_queue from Supabase, loading local cache:', err);
    }

    try {
      const cached = localStorage.getItem(`barberdesk_walkin_queue_${todayStr}`);
      if (cached) {
        setWalkinQueue(JSON.parse(cached));
      }
    } catch { /* ignore */ }
  };

  // Derived state from useDashboardData and selectors (synced to global date filter for Owner)
  const totalSalesToday = useMemo(
    () => selectRevenue(onlineSalesData.sum, offlineQueue, dateBoundaries.startIso, dateBoundaries.endExclusiveIso),
    [onlineSalesData.sum, offlineQueue, dateBoundaries.startIso, dateBoundaries.endExclusiveIso]
  );
  const successTransactionsCount = useMemo(
    () => selectTransactionCount(onlineSalesData.count, offlineQueue, dateBoundaries.startIso, dateBoundaries.endExclusiveIso),
    [onlineSalesData.count, offlineQueue, dateBoundaries.startIso, dateBoundaries.endExclusiveIso]
  );

  const yesterdaySales = useMemo(
    () => selectYesterdayRevenue(onlineSalesData.yesterdaySum || 0, offlineQueue, dateBoundaries.prevStartIso, dateBoundaries.startIso),
    [onlineSalesData.yesterdaySum, offlineQueue, dateBoundaries.prevStartIso, dateBoundaries.startIso]
  );
  const yesterdayTransactionsCount = useMemo(
    () => selectYesterdayTransactionCount(onlineSalesData.yesterdayCount || 0, offlineQueue, dateBoundaries.prevStartIso, dateBoundaries.startIso),
    [onlineSalesData.yesterdayCount, offlineQueue, dateBoundaries.prevStartIso, dateBoundaries.startIso]
  );

  const totalDiscount = useMemo(() => {
    const startMs = new Date(dateBoundaries.startIso).getTime();
    const endMs = new Date(dateBoundaries.endExclusiveIso).getTime();
    const offlineDiscount = offlineQueue
      .filter(item => {
        if (item.type !== 'CREATE_TRANSACTION' || !item.metadata) return false;
        const t = item.created_at ? new Date(item.created_at).getTime() : Date.now();
        return t >= startMs && t < endMs;
      })
      .reduce((acc, item) => acc + (Number(item.metadata?.discount_amount) || 0), 0);
    return (Number(onlineSalesData.totalDiscount) || 0) + offlineDiscount;
  }, [onlineSalesData.totalDiscount, offlineQueue, dateBoundaries.startIso, dateBoundaries.endExclusiveIso]);

  const guestRatio = useMemo(
    () => selectGuestRatio(onlineSalesData.rawTxs, offlineQueue, dateBoundaries.startIso, dateBoundaries.endExclusiveIso),
    [onlineSalesData.rawTxs, offlineQueue, dateBoundaries.startIso, dateBoundaries.endExclusiveIso]
  );
  const topServices = useMemo(
    () => selectTopServices(onlineSalesData.serviceCounts, offlineQueue, treatments, dateBoundaries.startIso, dateBoundaries.endExclusiveIso),
    [onlineSalesData.serviceCounts, offlineQueue, treatments, dateBoundaries.startIso, dateBoundaries.endExclusiveIso]
  );

  const averageTicketSize = useMemo(
    () => selectAverageTicketSize(totalSalesToday, successTransactionsCount),
    [totalSalesToday, successTransactionsCount]
  );
  const paymentMethodBreakdown = useMemo(
    () => selectPaymentMethodBreakdown(onlineSalesData.rawTxs, offlineQueue, dateBoundaries.startIso, dateBoundaries.endExclusiveIso),
    [onlineSalesData.rawTxs, offlineQueue, dateBoundaries.startIso, dateBoundaries.endExclusiveIso]
  );
  const paymentMethodSplits = useMemo(
    () => selectPaymentMethodSplits(onlineSalesData.rawTxs, offlineQueue, dateBoundaries.startIso, dateBoundaries.endExclusiveIso),
    [onlineSalesData.rawTxs, offlineQueue, dateBoundaries.startIso, dateBoundaries.endExclusiveIso]
  );
  const membershipTierCounts = useMemo(() => selectMembershipTierCounts(customers), [customers]);
  const shiftSummary = useMemo(
    () =>
      selectShiftSummary(
        activeShift,
        activeShiftTxs.length > 0 ? activeShiftTxs : (onlineSalesData.recentTxs || onlineSalesData.rawTxs),
        offlineQueue
      ),
    [activeShift, activeShiftTxs, onlineSalesData.recentTxs, onlineSalesData.rawTxs, offlineQueue]
  );
  const bookingStats = useMemo(() => selectBookingStatistics(appointments), [appointments]);
  const systemDiagnostics = useMemo(() => selectSystemDiagnostics(userRole, systemSnapshot, clockDrift, integrityReport), [userRole, systemSnapshot, clockDrift, integrityReport]);
  const safeModeViewModel = useMemo(() => ({
    isSafeModeActive: integrityReport?.overallStatus === 'CRITICAL',
    degradedBannerMessage: integrityReport?.overallStatus === 'CRITICAL' ? 'WARNING: Critical database integrity issues detected. Shift sync disabled.' : ''
  }), [integrityReport]);

  const hybridRevenue = useMemo(() => selectHybridRevenueSeries(onlineSalesData.serverRevenue, offlineQueue), [onlineSalesData.serverRevenue, offlineQueue]);

  // Combine hourly activity within selected date range (Asia/Jakarta)
  const activityData = useMemo(() => {
    const combinedHourly: Record<string, { value: number, amount: number }> = {};
    for (let i = 9; i <= 21; i++) {
      const label = `${i.toString().padStart(2, '0')}:00`;
      combinedHourly[label] = { value: 0, amount: 0 };
    }

    const mergeHourly = (source: Record<string, { value: number, amount: number }>) => {
      Object.entries(source || {}).forEach(([hour, data]) => {
         if (!combinedHourly[hour]) combinedHourly[hour] = { value: 0, amount: 0 };
         combinedHourly[hour].value += data.value;
         combinedHourly[hour].amount += data.amount;
       });
    };

    mergeHourly(onlineSalesData.hourlyActivity || {});

    const startMs = new Date(dateBoundaries.startIso).getTime();
    const endMs = new Date(dateBoundaries.endExclusiveIso).getTime();

    // Merge offline hourly from metadata only within selected date boundaries
    offlineQueue
      .filter(item => item.type === 'CREATE_TRANSACTION' && item.metadata)
      .forEach(item => {
         const dateStr = item.created_at;
         if (dateStr) {
            const t = new Date(dateStr).getTime();
            if (t < startMs || t >= endMs) return;
            const hourStr = new Intl.DateTimeFormat('en-GB', {
              timeZone: 'Asia/Jakarta',
              hour: '2-digit',
              hour12: false,
            }).format(new Date(dateStr));
            const label = `${hourStr.padStart(2, '0')}:00`;
            if (!combinedHourly[label]) combinedHourly[label] = { value: 0, amount: 0 };
            combinedHourly[label].value += 1;
            combinedHourly[label].amount += Number(item.metadata?.total_amount) || 0;
         }
      });

    let maxHourlyAmount = 0;
    const activity = Object.entries(combinedHourly)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, data]) => {
        if (data.amount > maxHourlyAmount) maxHourlyAmount = data.amount;
        const rpFormatted = data.amount >= 1000000
          ? `Rp ${(data.amount / 1000000).toFixed(1).replace('.0', '')} jt`
          : data.amount >= 1000
            ? `Rp ${(data.amount / 1000).toFixed(0)}K`
            : `Rp ${data.amount}`;
        return {
          label,
          value: data.amount,
          raw: rpFormatted,
          peak: false
        };
      });
      
    if (maxHourlyAmount > 0) {
      const peakIndex = activity.findIndex(d => d.value === maxHourlyAmount);
      if (peakIndex !== -1) activity[peakIndex].peak = true;
    }

    return activity;
  }, [onlineSalesData.hourlyActivity, offlineQueue, dateBoundaries.startIso, dateBoundaries.endExclusiveIso]);

  const loadQueueCounts = async () => {
    refetchDashboard();
  };

  // Atomic Invalidation & CustomEvent Listener
  useEffect(() => {
    const handleQueueUpdated = () => {
      loadQueueCounts();
    };

    const handleSyncComplete = () => {
      loadQueueCounts();
      if (isOnline) {
        queryClient.invalidateQueries({ queryKey: ['dashboard-sales'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard-active-shift-txs'] });
        queryClient.invalidateQueries({ queryKey: ['transactions'] });
        fetchServices();
        fetchCustomers(); // FIX: Refresh customers after sync so newly-synced records appear in the UI
        fetchWalkinQueue();
        runIntegrityAndAnomalyChecks();
      }
    };

    const handleCustomerCreated = () => {
      fetchCustomers();
    };

    window.addEventListener('pos-queue-updated', handleQueueUpdated);
    window.addEventListener('global-sync-complete', handleSyncComplete);
    window.addEventListener('customer-created', handleCustomerCreated);
    return () => {
      window.removeEventListener('pos-queue-updated', handleQueueUpdated);
      window.removeEventListener('global-sync-complete', handleSyncComplete);
      window.removeEventListener('customer-created', handleCustomerCreated);
    };
  }, [isOnline, queryClient]);

  useEffect(() => {
    loadQueueCounts();
    if (isLoggedIn) {
      runIntegrityAndAnomalyChecks();
    }
  }, [isOnline, isLoggedIn]);

  useEffect(() => {
    const activeMigrationAndDestruction = async () => {
      try {
        const legacyDbName = 'fsrms_offline_db';
        const request = indexedDB.open(legacyDbName);
        request.onsuccess = async (event: any) => {
          const db = event.target.result;
          let hasPending = false;
          const stores = ['transactions', 'customers'];
          
          for (const storeName of stores) {
            if (db.objectStoreNames.contains(storeName)) {
              hasPending = true;
            }
          }

          if (hasPending) {
            console.log('Active Migration: Found legacy database, migrating data...');
            const readLegacyData = (storeName: string): Promise<any[]> => {
              return new Promise((resolve) => {
                if (!db.objectStoreNames.contains(storeName)) return resolve([]);
                const tx = db.transaction(storeName, 'readonly');
                const store = tx.objectStore(storeName);
                const getReq = store.getAll();
                getReq.onsuccess = () => resolve(getReq.result || []);
                getReq.onerror = () => resolve([]);
              });
            };

            const oldTxs = await readLegacyData('transactions');
            for (const tx of oldTxs) {
              await safeAddToQueue({ type: 'CREATE_TRANSACTION', payload: tx }, true);
            }

            const oldCusts = await readLegacyData('customers');
            for (const cust of oldCusts) {
              await safeAddToQueue({ type: 'CREATE_CUSTOMER', payload: cust }, true);
            }
          }
          
          db.close();
          // Absolut Destruction
          indexedDB.deleteDatabase(legacyDbName);
          console.log('Active Migration: Legacy fsrms_offline_db destroyed permanently.');
          loadQueueCounts();
        };
        request.onerror = () => {
          console.warn('Active Migration: Failed to open legacy db or not exists.');
        };
      } catch (e) {
        console.error('Active Migration Error:', e);
      }
    };
    activeMigrationAndDestruction();

    // Customer ID Recovery Migration
    // Repairs any customer whose id was generated with Math.random (short string)
    // instead of crypto.randomUUID(). Runs once on startup; skipped on clean systems.
    const runIdRecovery = async () => {
      try {
        const needsRepair = await hasInvalidCustomerIds();
        if (needsRepair) {
          console.warn('[App] Invalid customer IDs detected. Running recovery migration...');
          const stats = await runCustomerIdRecovery();
          console.log('[App] Recovery migration complete:', stats);
          // Refresh customer list so repaired customers appear immediately
          await fetchCustomers();
        }
      } catch (err) {
        console.error('[App] Recovery migration failed:', err);
      }
    };
    runIdRecovery();
  }, []);

  // Bootstrap: Simpan supabaseUrl & supabaseAnonKey ke IndexedDB saat mount.
  // WAJIB dilakukan dari main thread sebelum SW membutuhkan credentials.
  // import.meta.env tidak tersedia di Service Worker context, sehingga nilai ini
  // harus di-relay melalui IndexedDB oleh main thread.
  useEffect(() => {
    const bootstrapSWCredentials = async () => {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

      if (!supabaseUrl || !supabaseAnonKey) {
        console.error('Bootstrap: VITE_SUPABASE_URL atau VITE_SUPABASE_ANON_KEY tidak terbaca. Service Worker tidak akan bisa sync!');
        return;
      }

      try {
        await bootstrapPublicCredentials(supabaseUrl, supabaseAnonKey);
        setIsAuthReady(true);
      } catch (err) {
        console.error('Bootstrap: Gagal menyimpan public credentials ke IndexedDB.', err);
      }
    };
    bootstrapSWCredentials();
  }, []);


  const fetchDiscounts = async () => {
    try {
      if (isOnline) {
        const { supabase } = await import('./lib/supabaseClient');
        const { data, error } = await supabase
          .from('discounts')
          .select('*')
          .eq('is_active', true);
        if (error) throw error;
        if (data && data.length > 0) {
          localStorage.setItem('fsrms_discounts', JSON.stringify(data));
          setDiscounts(data);
          return;
        }
      }
    } catch (err) {
      console.warn("Failed to fetch discounts from Supabase, loading from LocalStorage:", err);
    }

    try {
      const stored = localStorage.getItem('fsrms_discounts');
      if (stored) {
        setDiscounts(JSON.parse(stored));
      }
    } catch (err) {
      console.error("Failed to load offline discounts:", err);
    }
  };

  // Connectivity Detection via navigator.onLine + browser events
  // Menggantikan ping HTTP yang menyebabkan Fetch failed / CORS error.
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      // Picu sinkronisasi otomatis saat internet kembali tersambung
      import('./utils/syncEngine')
        .then(({ flushMutationQueue }) => {
          if (typeof flushMutationQueue === 'function') flushMutationQueue();
        })
        .catch((err) => {
          console.error('Failed to dynamic import syncEngine in online event handler:', err);
        });
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!isLoggedIn) return;
    let isMounted = true;
    if (isOnline) {
      Promise.all([fetchCustomers(), fetchAppointments(), fetchTherapists(), fetchDiscounts(), fetchServices(), fetchWalkinQueue()])
        .then(() => { if (!isMounted) return; })
        .catch((err) => console.error("Batch fetch failed", err));
    } else {
      Promise.all([fetchCustomers(), fetchAppointments(), fetchTherapists(), fetchDiscounts(), fetchServices(), fetchWalkinQueue()])
        .then(() => { if (!isMounted) return; })
        .catch((err) => console.error("Batch offline load failed", err));
    }
    return () => { isMounted = false; };
  }, [isOnline, isLoggedIn]);

  // Sync Engine Trigger
  useEffect(() => {
    if (isOnline && isLoggedIn) {
      triggerManualSync();
    }
  }, [isOnline, isLoggedIn]);

  // Intelligent Idle-Time Prefetching of secondary views
  useEffect(() => {
    if (isLoggedIn) {
      const prefetchRoutes = () => {
        console.log('[Prefetch] App is idle, prefetching secondary views...');
        import('./components/DashboardView');
        import('./components/CustomerDBView');
        import('./components/AppointmentsView');
      };
      
      if ('requestIdleCallback' in window) {
        window.requestIdleCallback(() => prefetchRoutes());
      } else {
        setTimeout(prefetchRoutes, 3000); // 3s fallback
      }
    }
  }, [isLoggedIn]);

  const triggerManualSync = async () => {
    console.log('[SYNC-TRACE][6] triggerManualSync called.');
    try {
      const queueLength = await getQueueCount();
      console.log('[SYNC-TRACE][6a] Queue depth =', queueLength);
      if (queueLength > 0) {
        const hasSW = 'serviceWorker' in navigator;
        const hasController = !!navigator.serviceWorker?.controller;
        console.log('[SYNC-TRACE][6b] hasSW =', hasSW, '| hasController =', hasController);
        if (hasSW && hasController) {
          console.log('[SYNC-TRACE][6c] Posting BACKGROUND_SYNC_TRIGGER to Service Worker...');
          navigator.serviceWorker.controller.postMessage({ type: 'BACKGROUND_SYNC_TRIGGER' });
          console.log('[SYNC-TRACE][6d] postMessage sent. Waiting for SW to call backgroundSyncFlush().');
          return;
        }
        // Fallback: run on main thread only when Service Worker is not controlling
        console.warn('[SYNC-TRACE][6e] No SW controller — running flushMutationQueue() on MAIN THREAD as fallback.');
        const { flushMutationQueue } = await import('./utils/syncEngine');
        await flushMutationQueue();
      } else {
        console.log('[SYNC-TRACE][6f] Queue is empty — sync skipped.');
      }
    } catch (err) {
      console.error("Critical failure executing FIFO sync:", err);
    }
  };



  // State modification callbacks
  const handleAddTreatment = async (treatment: Treatment) => {
    const isRetail = treatment.item_type === 'retail';
    const payload = {
      id: treatment.id,
      nama_layanan: treatment.nama_layanan,
      kategori: treatment.kategori,
      harga_jual: treatment.harga_jual,
      duration_minutes: isRetail ? 0 : (Number(treatment.duration) || 30),
      item_type: isRetail ? 'retail' : 'service',
      stock_qty: isRetail ? Math.max(0, Number(treatment.stock_qty) || 0) : null,
      min_stock_alert: Math.max(0, Number(treatment.min_stock_alert ?? 5)),
      sku: treatment.sku?.trim() || null,
      description: treatment.description || null,
      available_offline: Boolean(treatment.availableOffline ?? true),
      is_active: Boolean(treatment.is_active ?? true)
    };

    if (isOnline) {
      try {
        const { supabase } = await import('./lib/supabaseClient');
        const { data: newSvc, error } = await supabase
          .from('services')
          .insert([payload])
          .select();

        if (error) {
          console.error("Supabase Insert Failed:", error.message);
          throw new Error(error.message);
        }

        if (newSvc && newSvc[0]) {
          const db = await openSecureDB();
          const tx = db.transaction('LOCAL_SERVICE_CACHE', 'readwrite');
          await tx.objectStore('LOCAL_SERVICE_CACHE').put(newSvc[0]);
          await tx.done;

          setServices(prev => [...prev, newSvc[0]]);
          const label = isRetail ? 'Produk ritel baru' : 'Layanan baru';
          setNotifications(prev => [`${label} "${treatment.nama_layanan}" disinkronkan ke Supabase.`, ...prev]);
          setNotificationsCount(n => n + 1);
          return;
        }
      } catch (err: any) {
        console.error("Failed to insert service on Supabase:", err);
        throw err;
      }
    } else {
      // 2. Jalur Offline Murni (Hanya dipicu jika jaringan benar-benar timeout/putus)
      console.log("Aplikasi offline, memasukkan ke antrean IndexedDB...");
      try {
        await safeAddToQueue({ type: 'CREATE_SERVICE', payload });

        const db = await openSecureDB();
        const tx = db.transaction('LOCAL_SERVICE_CACHE', 'readwrite');
        await tx.objectStore('LOCAL_SERVICE_CACHE').put(payload);
        await tx.done;

        // Masukkan data lokal temporer dengan flag pending ke UI
        setServices(prev => [...prev, { ...payload, isPending: true }]);
        
        const label = isRetail ? 'Produk ritel baru' : 'Layanan baru';
        setNotifications(prev => [`${label} "${treatment.nama_layanan}" disimpan secara lokal (offline queue).`, ...prev]);
        setNotificationsCount(n => n + 1);
      } catch (err: any) {
        console.error("Failed to save offline service:", err);
        throw err;
      }
    }
  };

  const handleUpdateTreatment = async (treatment: Treatment) => {
    const isRetail = treatment.item_type === 'retail';
    const existing = services.find((s) => s.id === treatment.id);
    const wasRetail = existing?.item_type === 'retail';

    const updateFields: Record<string, any> = {
      nama_layanan: treatment.nama_layanan,
      kategori: treatment.kategori,
      harga_jual: treatment.harga_jual,
      duration_minutes: isRetail ? 0 : (Number(treatment.duration) || 30),
      item_type: isRetail ? 'retail' : 'service',
      min_stock_alert: Math.max(0, Number(treatment.min_stock_alert ?? 5)),
      sku: treatment.sku?.trim() || null,
      description: treatment.description || null,
      updated_at: new Date().toISOString()
    };

    // Only set stock_qty directly during edit when converting between service <-> retail;
    // existing retail stock changes are tracked via adjust_service_stock RPC.
    if (isRetail && !wasRetail) {
      updateFields.stock_qty = Math.max(0, Number(treatment.stock_qty) || 0);
    } else if (!isRetail) {
      updateFields.stock_qty = null;
    }

    if (isOnline) {
      try {
        const { supabase } = await import('./lib/supabaseClient');
        const { data: updatedSvc, error } = await supabase
          .from('services')
          .update(updateFields)
          .eq('id', treatment.id)
          .select()
          .single();

        if (error) {
          console.error("Supabase Update Service Failed:", error.message);
          throw new Error(error.message);
        }

        if (updatedSvc) {
          const db = await openSecureDB();
          const tx = db.transaction('LOCAL_SERVICE_CACHE', 'readwrite');
          await tx.objectStore('LOCAL_SERVICE_CACHE').put(updatedSvc);
          await tx.done;

          setServices(prev => prev.map(s => s.id === updatedSvc.id ? updatedSvc : s));
          setNotifications(prev => [`"${treatment.nama_layanan}" berhasil diperbarui di katalog.`, ...prev]);
          setNotificationsCount(n => n + 1);
          return;
        }
      } catch (err: any) {
        console.error("Failed to update service on Supabase:", err);
        throw err;
      }
    } else {
      const mergedLocal = {
        ...(existing || {}),
        ...updateFields,
        id: treatment.id,
        isPending: true
      };
      await safeAddToQueue({ type: 'UPDATE_SERVICE', payload: mergedLocal });

      const db = await openSecureDB();
      const tx = db.transaction('LOCAL_SERVICE_CACHE', 'readwrite');
      await tx.objectStore('LOCAL_SERVICE_CACHE').put(mergedLocal);
      await tx.done;

      setServices(prev => prev.map(s => s.id === treatment.id ? mergedLocal : s));
      setNotifications(prev => [`Perubahan "${treatment.nama_layanan}" disimpan ke antrean offline.`, ...prev]);
      setNotificationsCount(n => n + 1);
    }
  };

  const handleAdjustStock = async (
    serviceId: string,
    changeQty: number,
    reason: 'restock' | 'adjustment',
    note?: string
  ): Promise<{ success: boolean; message: string; newStock?: number }> => {
    if (!isOnline) {
      return { success: false, message: 'Koneksi internet diperlukan untuk mencatat restock atau koreksi stok ke server.' };
    }
    try {
      const { supabase } = await import('./lib/supabaseClient');
      const { data, error } = await supabase.rpc('adjust_service_stock', {
        p_service_id: serviceId,
        p_change_qty: changeQty,
        p_reason: reason,
        p_note: note?.trim() || null,
        p_actor_id: currentUser?.id || null
      });

      if (error) {
        return { success: false, message: error.message || 'Gagal memperbarui stok.' };
      }

      const result = Array.isArray(data) ? data[0] : data;
      if (!result?.success) {
        return { success: false, message: result?.message || 'Mutasi stok ditolak oleh server.' };
      }

      const nextStock = Number(result.new_stock_qty);
      let updatedRow: any = null;
      setServices(prev => prev.map(s => {
        if (s.id === serviceId) {
          updatedRow = { ...s, stock_qty: nextStock, updated_at: new Date().toISOString() };
          return updatedRow;
        }
        return s;
      }));

      if (updatedRow) {
        const db = await openSecureDB();
        const tx = db.transaction('LOCAL_SERVICE_CACHE', 'readwrite');
        await tx.objectStore('LOCAL_SERVICE_CACHE').put(updatedRow);
        await tx.done;
      }

      const itemName = updatedRow?.nama_layanan || 'Produk';
      const sign = changeQty > 0 ? `+${changeQty}` : `${changeQty}`;
      setNotifications(prev => [`Stok "${itemName}" diperbarui (${sign}) → sisa ${nextStock} pcs.`, ...prev]);
      setNotificationsCount(n => n + 1);

      return { success: true, message: result.message || 'Stok berhasil diperbarui.', newStock: nextStock };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Terjadi kesalahan saat memperbarui stok.' };
    }
  };

  const handleLocalRetailStockDelta = async (deltas: Array<{ serviceId: string; delta: number }>) => {
    if (!deltas || deltas.length === 0) return;
    const deltaMap = new Map<string, number>();
    deltas.forEach(({ serviceId, delta }) => {
      deltaMap.set(serviceId, (deltaMap.get(serviceId) || 0) + delta);
    });

    const updatedItems: any[] = [];
    setServices(prev => prev.map(s => {
      if (s.item_type !== 'retail') return s;
      const diff = deltaMap.get(s.id);
      if (!diff) return s;
      const nextQty = Math.max(0, (Number(s.stock_qty) || 0) + diff);
      const next = { ...s, stock_qty: nextQty };
      updatedItems.push(next);
      return next;
    }));

    if (updatedItems.length > 0) {
      try {
        const db = await openSecureDB();
        const tx = db.transaction('LOCAL_SERVICE_CACHE', 'readwrite');
        for (const item of updatedItems) {
          await tx.objectStore('LOCAL_SERVICE_CACHE').put(item);
        }
        await tx.done;
      } catch (err) {
        console.warn('[LocalStockDelta] Failed to update LOCAL_SERVICE_CACHE:', err);
      }
    }
  };

  const handleDeleteTreatment = async (id: string) => {
    if (isOnline) {
      try {
        const { supabase } = await import('./lib/supabaseClient');
        const { error } = await supabase.from('services').update({ is_active: false }).eq('id', id);
        if (error) {
          console.error("Failed to delete service on Supabase:", error);
        } else {
          const db = await openSecureDB();
          const tx = db.transaction('LOCAL_SERVICE_CACHE', 'readwrite');
          await tx.objectStore('LOCAL_SERVICE_CACHE').delete(id);
          await tx.done;

          setServices(prev => prev.filter(s => s.id !== id));
          setNotifications(prev => [`Layanan berhasil dinonaktifkan di Supabase.`, ...prev]);
          setNotificationsCount(n => n + 1);
          return;
        }
      } catch (err) {
        console.error("Failed to delete service:", err);
      }
    }

    // Offline fallback / direct local update
    try {
      const db = await openSecureDB();
      const tx = db.transaction('LOCAL_SERVICE_CACHE', 'readwrite');
      await tx.objectStore('LOCAL_SERVICE_CACHE').delete(id);
      await tx.done;

      setServices(prev => prev.filter(s => s.id !== id));
      setNotifications(prev => [`Layanan dinonaktifkan secara lokal.`, ...prev]);
      setNotificationsCount(n => n + 1);
    } catch (err) {
      console.error("Failed to delete local service:", err);
    }
  };

  const handleAddCustomer = async (customer: Customer) => {
    setCustomers(prev => [...prev, customer]);
    setNotifications(prev => [`Pelanggan baru "${customer.name}" terdaftar secara lokal.`, ...prev]);
    setNotificationsCount(n => n + 1);

    console.log('[SYNC-TRACE][1] handleAddCustomer fired.', {
      id: customer.id,
      name: customer.name,
      isOnline,
      hasSW: 'serviceWorker' in navigator,
      SWController: !!(navigator.serviceWorker?.controller)
    });

    try {
      // FIX: Persist customer to LOCAL_CUSTOMER_CACHE immediately so it survives page reload.
      // Without this, fetchCustomers() replaces the whole cache from Supabase on next load,
      // and since the customer hasn't synced yet it disappears from the UI.
      const db = await openSecureDB();
      const cacheTx = db.transaction('LOCAL_CUSTOMER_CACHE', 'readwrite');
      await cacheTx.objectStore('LOCAL_CUSTOMER_CACHE').put(customer);
      await cacheTx.done;
      console.log('[SYNC-TRACE][2] Wrote customer to LOCAL_CUSTOMER_CACHE.');

      console.log('[SYNC-TRACE][3] Calling safeAddToQueue...');
      await safeAddToQueue({ type: 'CREATE_CUSTOMER', payload: customer });
      console.log('[SYNC-TRACE][4] safeAddToQueue returned (mutation encrypted and written to OFFLINE_MUTATION_QUEUE).');

      await loadQueueCounts();
      console.log('[SYNC-TRACE][5] isOnline =', isOnline, '— will triggerManualSync:', isOnline);
      if (isOnline) {
        triggerManualSync();
      } else {
        console.warn('[SYNC-TRACE][5] OFFLINE — triggerManualSync SKIPPED. Mutation will wait for online/heartbeat event.');
      }
    } catch (err) {
      console.error("Failed to queue customer creation:", err);
    }
  };

  const handleEditCustomer = async (customer: Customer) => {
    setCustomers(prev =>
      prev.map(c => (c.id === customer.id ? customer : c))
    );
    setNotifications(prev => [`Perubahan data pelanggan "${customer.name}" disimpan secara lokal.`, ...prev]);
    setNotificationsCount(n => n + 1);

    console.log('[SYNC-TRACE] handleEditCustomer fired.', {
      id: customer.id,
      name: customer.name,
      isOnline
    });

    try {
      const db = await openSecureDB();
      const cacheTx = db.transaction('LOCAL_CUSTOMER_CACHE', 'readwrite');
      await cacheTx.objectStore('LOCAL_CUSTOMER_CACHE').put(customer);
      await cacheTx.done;
      console.log('[SYNC-TRACE] Wrote updated customer to LOCAL_CUSTOMER_CACHE.');

      await safeAddToQueue({ type: 'UPDATE_CUSTOMER', payload: customer });
      await loadQueueCounts();

      if (isOnline) {
        triggerManualSync();
      }
    } catch (err) {
      console.error("Failed to queue customer update:", err);
    }
  };


  const handleDeleteCustomer = async (id: string) => {
    // Check if there are any appointments in local cache for this customer
    const hasLocalAppointments = appointments.some(app => app.customer_id === id);
    if (hasLocalAppointments) {
      alert("Gagal menghapus pelanggan: Pelanggan ini memiliki reservasi/janji temu aktif.");
      return;
    }

    try {
      const db = await openSecureDB();

      // 1. Remove any pending CREATE_CUSTOMER or UPDATE_CUSTOMER mutations from OFFLINE_MUTATION_QUEUE
      // since the customer is being deleted, we cancel any unsynced creation/update.
      const queueTx = db.transaction('OFFLINE_MUTATION_QUEUE', 'readwrite');
      const queueStore = queueTx.objectStore('OFFLINE_MUTATION_QUEUE');
      const pendingMutation = await queueStore.get(id);
      if (pendingMutation && (pendingMutation.type === 'CREATE_CUSTOMER' || pendingMutation.type === 'UPDATE_CUSTOMER')) {
        await queueStore.delete(id);
        console.log(`Cancelled pending customer mutation in queue for ID: ${id}`);
      }
      await queueTx.done;

      // 2. Delete customer from local cache
      const cacheTx = db.transaction('LOCAL_CUSTOMER_CACHE', 'readwrite');
      await cacheTx.objectStore('LOCAL_CUSTOMER_CACHE').delete(id);
      await cacheTx.done;

      // Update state
      setCustomers(prev => prev.filter(c => c.id !== id));
      setNotifications(prev => [`Pelanggan berhasil dihapus.`, ...prev]);
      setNotificationsCount(n => n + 1);

      // 3. Process remote deletion or queue it
      if (isOnline) {
        const { supabase } = await import('./lib/supabaseClient');
        const { error } = await supabase.from('customers').delete().eq('id', id);
        if (error) {
          console.error("Failed to delete customer on Supabase:", error);
          if (error.code === '23503') {
            alert("Gagal menghapus pelanggan: Pelanggan ini memiliki riwayat transaksi atau reservasi.");
          } else {
            alert(`Gagal menghapus pelanggan: ${error.message || 'Terjadi kesalahan sistem.'}`);
          }
          // Restore customer to local cache and state since server rejected the delete
          await fetchCustomers();
          return;
        }
      } else {
        // If offline, we queue the DELETE_CUSTOMER mutation
        await safeAddToQueue({ type: 'DELETE_CUSTOMER', payload: { id } });
      }

      await loadQueueCounts();
    } catch (err) {
      console.error("Failed to delete customer:", err);
    }
  };



  const updateAppointmentStatus = async (app: Appointment, newStatus: 'Scheduled' | 'In Progress' | 'Done' | 'Cancelled') => {
    const updatedApp = { ...app, status: newStatus };
    const dbPayload = {
      id: app.id,
      status: newStatus
    };

    try {
      // 1. Update local IndexedDB cache LOCAL_APPOINTMENT_CACHE
      const db = await openSecureDB();
      const tx = db.transaction('LOCAL_APPOINTMENT_CACHE', 'readwrite');
      const store = tx.objectStore('LOCAL_APPOINTMENT_CACHE');
      const cached = await store.get(app.id);
      if (cached) {
        cached.status = newStatus;
        await store.put(cached);
      } else {
        await store.put(updatedApp);
      }
      await tx.done;

      // 2. Update React memory state
      setAppointments(prev => prev.map(a => a.id === app.id ? updatedApp : a));

      // 3. Update directly in Supabase when online; queue offline if offline/failed
      if (isOnline) {
        try {
          const { supabase } = await import('./lib/supabaseClient');
          const { error } = await supabase
            .from('appointments')
            .update({ status: newStatus })
            .eq('id', app.id);
          if (!error) return;
        } catch (onlineErr) {
          console.warn('Online appointment status update failed, queuing offline:', onlineErr);
        }
      }

      await safeAddToQueue({ type: 'UPDATE_APPOINTMENT', payload: dbPayload });
      await loadQueueCounts();

      if (isOnline) {
        triggerManualSync();
      }
    } catch (err: any) {
      console.error(`Failed to update appointment status to ${newStatus}:`, err);
    }
  };

  const handleAddAppointment = async (app: Appointment) => {
    // Build target ISO timestamp in Asia/Jakarta (+07:00) using selected booking date if provided
    const todayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date());
    const appointmentTs = app.appointment_ts || `${todayStr}T${app.startTime}:00+07:00`;

    const dbPayload = {
      id: app.id,
      customer_id: app.customer_id || '00000000-0000-0000-0000-000000000000',
      therapist_id: app.therapist_id,
      service_id: app.service_id,
      appointment_ts: appointmentTs,
      status: app.status || 'Scheduled'
    };

    const hydratedApp: Appointment = {
      ...app,
      customer_id: dbPayload.customer_id,
      appointment_ts: appointmentTs
    };

    if (isOnline) {
      try {
        const { supabase } = await import('./lib/supabaseClient');
        let { error } = await supabase.from('appointments').insert(dbPayload);

        // Auto-recover if customer_id is stale in local cache (FK 23503)
        if (error && error.code === '23503' && error.message?.includes('appointments_customer_id_fkey')) {
          dbPayload.customer_id = '00000000-0000-0000-0000-000000000000';
          hydratedApp.customer_id = dbPayload.customer_id;
          const retry = await supabase.from('appointments').insert(dbPayload);
          error = retry.error;
        }

        if (error) {
          throw new Error(error.message);
        }

        const db = await openSecureDB();
        const tx = db.transaction('LOCAL_APPOINTMENT_CACHE', 'readwrite');
        await tx.objectStore('LOCAL_APPOINTMENT_CACHE').put(hydratedApp);
        await tx.done;

        setAppointments(prev => [...prev, hydratedApp]);
        setNotifications(prev => [`Jadwal booking baru untuk "${app.patientName}" berhasil disimpan ke Supabase.`, ...prev]);
        setNotificationsCount(n => n + 1);
        return;
      } catch (err: any) {
        // Surface DB business errors (overlap, RLS, constraint) directly to the booking form
        const msg = err?.message || '';
        const isNetworkError = msg.includes('Failed to fetch') || msg.includes('NetworkError');
        if (!isNetworkError) {
          console.error('Failed to insert appointment on Supabase:', err);
          throw err;
        }
        console.warn('Network error saving appointment online, falling back to offline queue:', err);
      }
    }

    try {
      // Offline fallback: save to local cache & encrypted queue
      const db = await openSecureDB();
      const tx = db.transaction('LOCAL_APPOINTMENT_CACHE', 'readwrite');
      await tx.objectStore('LOCAL_APPOINTMENT_CACHE').put(hydratedApp);
      await tx.done;

      setAppointments(prev => [...prev, hydratedApp]);

      await safeAddToQueue({ type: 'CREATE_APPOINTMENT', payload: dbPayload });
      await loadQueueCounts();

      setNotifications(prev => [`Jadwal booking baru untuk "${app.patientName}" disimpan secara lokal (antrean offline).`, ...prev]);
      setNotificationsCount(n => n + 1);
    } catch (err: any) {
      console.error("Failed to process offline appointment creation:", err);
      throw err;
    }
  };

  const handleNewTransaction = async (grandTotal: number, updatedCustomersList?: Customer[], appointmentId?: string, walkinQueueId?: string) => {
    // Fire event instantly for < 1ms dashboard update reactivity
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pos-queue-updated'));
    }

    if (isOnline) {
      if (updatedCustomersList) {
        setCustomers(updatedCustomersList);
      }
      setNotifications(prev => [`Transaksi senilai Rp ${grandTotal.toLocaleString('id-ID')} disinkronkan ke Supabase.`, ...prev]);
      setNotificationsCount(n => n + 1);
    } else {
      setNotifications(prev => [`Transaksi baru tersimpan offline di antrean lokal (AES-GCM terenkripsi).`, ...prev]);
      setNotificationsCount(n => n + 1);
    }

    // If checkout is linked to an appointment, mark appointment as Done
    if (appointmentId) {
      const app = appointments.find(a => a.id === appointmentId);
      if (app) {
        await updateAppointmentStatus(app, 'Done');
      } else {
        setAppointments(prev => prev.map(a => a.id === appointmentId ? { ...a, status: 'Done' } : a));
      }
      setNotifications(prev => [`Booking #${appointmentId.substring(0, 8)} lunas & diset 'Done'!`, ...prev]);
      setNotificationsCount(n => n + 1);
    }

    // If checkout is linked to a walk-in queue item, mark queue item as Done so chair becomes available
    if (walkinQueueId) {
      const completedAt = new Date().toISOString();
      const todayStr = getJakartaTodayStr();
      setWalkinQueue(prev => {
        const next = prev.map(q =>
          q.id === walkinQueueId ? { ...q, status: 'Done' as const, completed_at: completedAt } : q
        );
        saveWalkinQueueCache(next, todayStr);
        return next;
      });
      setNotifications(prev => [`Antrean walk-in selesai & kursi kapster kembali tersedia.`, ...prev]);
      setNotificationsCount(n => n + 1);
    }
  };

  // --- Walk-in Queue & Chair Status Handlers ---
  const handleAddWalkin = async (input: {
    customer_id: string;
    guest_name: string | null;
    preferred_therapist_id: string | null;
    service_id: string | null;
    notes: string | null;
  }) => {
    const todayStr = getJakartaTodayStr();
    const nowIso = new Date().toISOString();
    let nextNum = walkinQueue.length > 0 ? Math.max(...walkinQueue.map(q => q.queue_number)) + 1 : 1;

    const cust = customers.find(c => c.id === input.customer_id);
    const pref = therapists.find(t => t.id === input.preferred_therapist_id);
    const svc = treatments.find(t => t.id === input.service_id);

    const buildItem = (num: number): WalkinQueueItem => ({
      id: crypto.randomUUID(),
      queue_date: todayStr,
      queue_number: num,
      customer_id: input.customer_id || '00000000-0000-0000-0000-000000000000',
      guest_name: input.guest_name,
      customer_name: cust?.name,
      preferred_therapist_id: input.preferred_therapist_id,
      preferred_therapist_name: pref?.nama,
      assigned_therapist_id: null,
      service_id: input.service_id,
      service_name: svc?.nama_layanan,
      status: 'Waiting',
      notes: input.notes,
      started_at: null,
      completed_at: null,
      created_at: nowIso
    });

    if (isOnline) {
      const { supabase } = await import('./lib/supabaseClient');
      // Query authoritative latest queue_number for today so multi-device numbering never collides
      const { data: latestRows } = await supabase
        .from('walkin_queue')
        .select('queue_number')
        .eq('queue_date', todayStr)
        .order('queue_number', { ascending: false })
        .limit(1);

      if (latestRows && latestRows.length > 0) {
        nextNum = Math.max(nextNum, Number(latestRows[0].queue_number) + 1);
      }

      const newItem = buildItem(nextNum);
      const { error } = await supabase.from('walkin_queue').insert({
        id: newItem.id,
        queue_date: newItem.queue_date,
        queue_number: newItem.queue_number,
        customer_id: newItem.customer_id,
        guest_name: newItem.guest_name,
        preferred_therapist_id: newItem.preferred_therapist_id,
        assigned_therapist_id: null,
        service_id: newItem.service_id,
        status: 'Waiting',
        notes: newItem.notes,
        created_at: newItem.created_at
      });

      if (error) throw new Error(error.message);

      setWalkinQueue(prev => {
        const next = [...prev, newItem].sort((a, b) => a.queue_number - b.queue_number);
        saveWalkinQueueCache(next, todayStr);
        return next;
      });
      setNotifications(prev => [`Antrean #A${String(newItem.queue_number).padStart(2, '0')} ditambahkan ke papan walk-in.`, ...prev]);
      setNotificationsCount(n => n + 1);
      return;
    }

    // Offline local fallback
    const localItem = buildItem(nextNum);
    setWalkinQueue(prev => {
      const next = [...prev, localItem].sort((a, b) => a.queue_number - b.queue_number);
      saveWalkinQueueCache(next, todayStr);
      return next;
    });
    setNotifications(prev => [`Antrean #A${String(localItem.queue_number).padStart(2, '0')} disimpan secara lokal (offline).`, ...prev]);
    setNotificationsCount(n => n + 1);
  };

  const handleStartWalkinChair = async (item: WalkinQueueItem, therapistId: string) => {
    const todayStr = getJakartaTodayStr();
    const startedAt = new Date().toISOString();
    const kapster = therapists.find(t => t.id === therapistId);

    if (isOnline) {
      const { supabase } = await import('./lib/supabaseClient');
      const { error } = await supabase
        .from('walkin_queue')
        .update({
          status: 'In Chair',
          assigned_therapist_id: therapistId,
          started_at: startedAt
        })
        .eq('id', item.id);
      if (error) throw new Error(error.message);
    }

    setWalkinQueue(prev => {
      const next = prev.map(q =>
        q.id === item.id
          ? {
              ...q,
              status: 'In Chair' as const,
              assigned_therapist_id: therapistId,
              assigned_therapist_name: kapster?.nama,
              started_at: startedAt
            }
          : q
      );
      saveWalkinQueueCache(next, todayStr);
      return next;
    });

    setNotifications(prev => [`Antrean #A${String(item.queue_number).padStart(2, '0')} naik ke kursi ${kapster?.nama || 'Kapster'}.`, ...prev]);
    setNotificationsCount(n => n + 1);
  };

  const handleReturnWalkinToWaiting = async (item: WalkinQueueItem) => {
    const todayStr = getJakartaTodayStr();
    if (isOnline) {
      const { supabase } = await import('./lib/supabaseClient');
      const { error } = await supabase
        .from('walkin_queue')
        .update({
          status: 'Waiting',
          assigned_therapist_id: null,
          started_at: null
        })
        .eq('id', item.id);
      if (error) throw new Error(error.message);
    }

    setWalkinQueue(prev => {
      const next = prev.map(q =>
        q.id === item.id
          ? {
              ...q,
              status: 'Waiting' as const,
              assigned_therapist_id: null,
              assigned_therapist_name: undefined,
              started_at: null
            }
          : q
      );
      saveWalkinQueueCache(next, todayStr);
      return next;
    });
  };

  const handleCancelWalkin = async (queueId: string) => {
    const todayStr = getJakartaTodayStr();
    const completedAt = new Date().toISOString();
    if (isOnline) {
      const { supabase } = await import('./lib/supabaseClient');
      const { error } = await supabase
        .from('walkin_queue')
        .update({ status: 'Cancelled', completed_at: completedAt })
        .eq('id', queueId);
      if (error) throw new Error(error.message);
    }

    setWalkinQueue(prev => {
      const next = prev.map(q =>
        q.id === queueId ? { ...q, status: 'Cancelled' as const, completed_at: completedAt } : q
      );
      saveWalkinQueueCache(next, todayStr);
      return next;
    });
  };

  const handleSettleWalkin = (item: WalkinQueueItem) => {
    setPosDraft({
      customerId: item.customer_id || '00000000-0000-0000-0000-000000000000',
      treatmentId: item.service_id || '',
      therapistId: item.assigned_therapist_id || item.preferred_therapist_id || '',
      walkinQueueId: item.id
    });
    setCurrentTab('pos');
    setNotifications(prev => [
      `Antrean #A${String(item.queue_number).padStart(2, '0')} dipindahkan ke Terminal POS untuk pembayaran.`,
      ...prev
    ]);
    setNotificationsCount(n => n + 1);
  };

  const handleCheckInAppointment = async (app: Appointment) => {
    await updateAppointmentStatus(app, 'In Progress');
    setNotifications(prev => [
      `Tamu booking "${app.patientName}" check-in ke kursi ${app.therapistName}.`,
      ...prev
    ]);
    setNotificationsCount(n => n + 1);
  };

  const handleAddTherapist = async (therapist: Therapist) => {
    const payload: Therapist = {
      id: therapist.id,
      nama: therapist.nama,
      is_active: Boolean(therapist.is_active ?? true),
      commission_rate: Math.min(100, Math.max(0, Number(therapist.commission_rate) || 0)),
      created_at: therapist.created_at || new Date().toISOString()
    };

    if (isOnline) {
      try {
        const { supabase } = await import('./lib/supabaseClient');
        const { error } = await supabase.from('therapists').insert(payload);
        if (error) throw new Error(error.message);

        const db = await openSecureDB();
        const tx = db.transaction('LOCAL_THERAPIST_CACHE', 'readwrite');
        await tx.objectStore('LOCAL_THERAPIST_CACHE').put(payload);
        await tx.done;

        setTherapists(prev => [...prev, payload]);
        setNotifications(prev => [`Kapster baru "${therapist.nama}" disimpan ke Supabase.`, ...prev]);
        setNotificationsCount(n => n + 1);
        return;
      } catch (err: any) {
        const msg = err?.message || '';
        const isNetworkError = msg.includes('Failed to fetch') || msg.includes('NetworkError');
        if (!isNetworkError) {
          console.error('Failed to insert therapist on Supabase:', err);
          throw err;
        }
      }
    }

    try {
      const db = await openSecureDB();
      const tx = db.transaction('LOCAL_THERAPIST_CACHE', 'readwrite');
      await tx.objectStore('LOCAL_THERAPIST_CACHE').put(payload);
      await tx.done;

      setTherapists(prev => [...prev, payload]);

      await safeAddToQueue({ type: 'CREATE_THERAPIST', payload });
      await loadQueueCounts();

      setNotifications(prev => [`Kapster baru "${therapist.nama}" didaftarkan secara lokal.`, ...prev]);
      setNotificationsCount(n => n + 1);
    } catch (err: any) {
      console.error("Failed to process therapist creation:", err);
      throw err;
    }
  };

  const handleUpdateTherapist = async (id: string, updates: Partial<Therapist>) => {
    const normalizedUpdates: Partial<Therapist> = { ...updates };
    if (normalizedUpdates.commission_rate !== undefined) {
      normalizedUpdates.commission_rate = Math.min(100, Math.max(0, Number(normalizedUpdates.commission_rate) || 0));
    }

    const existing = therapists.find(t => t.id === id);

    if (isOnline) {
      try {
        const { supabase } = await import('./lib/supabaseClient');
        const { error } = await supabase
          .from('therapists')
          .update(normalizedUpdates)
          .eq('id', id);
        if (error) throw new Error(error.message);

        const db = await openSecureDB();
        const tx = db.transaction('LOCAL_THERAPIST_CACHE', 'readwrite');
        const store = tx.objectStore('LOCAL_THERAPIST_CACHE');
        const cached = (await store.get(id)) || existing || { id, nama: '', is_active: true };
        const updated: Therapist = { ...cached, ...normalizedUpdates };
        await store.put(updated);
        await tx.done;

        setTherapists(prev => prev.map(t => t.id === id ? updated : t));
        setNotifications(prev => [`Data kapster "${updated.nama}" diperbarui di Supabase.`, ...prev]);
        setNotificationsCount(n => n + 1);
        return;
      } catch (err: any) {
        const msg = err?.message || '';
        const isNetworkError = msg.includes('Failed to fetch') || msg.includes('NetworkError');
        if (!isNetworkError) {
          console.error('Failed to update therapist on Supabase:', err);
          throw err;
        }
      }
    }

    try {
      const db = await openSecureDB();
      const tx = db.transaction('LOCAL_THERAPIST_CACHE', 'readwrite');
      const store = tx.objectStore('LOCAL_THERAPIST_CACHE');
      const cached = (await store.get(id)) || existing;

      if (!cached) {
        throw new Error(`Therapist with ID ${id} not found in cache.`);
      }

      const updated: Therapist = { ...cached, ...normalizedUpdates };
      await store.put(updated);
      await tx.done;

      setTherapists(prev => prev.map(t => t.id === id ? updated : t));

      await safeAddToQueue({ type: 'UPDATE_THERAPIST', payload: { id, ...normalizedUpdates } });
      await loadQueueCounts();

      setNotifications(prev => [`Data kapster "${updated.nama}" diperbarui secara lokal.`, ...prev]);
      setNotificationsCount(n => n + 1);
    } catch (err: any) {
      console.error("Failed to update therapist:", err);
      throw err;
    }
  };

  const handleSettleAppointment = async (app: Appointment) => {
    // Move status to 'In Progress' via unified helper
    await updateAppointmentStatus(app, 'In Progress');

    // Centralize preFilledCart draft details (align Guest Customer ID & carry kapster ID)
    setPosDraft({
      customerId: app.customer_id || '00000000-0000-0000-0000-000000000000',
      treatmentId: app.service_id,
      appointmentId: app.id,
      therapistId: app.therapist_id
    });

    // Redirect to POS tab
    setCurrentTab('pos');

    // Notify kasir
    setNotifications(prev => [
      `Booking ${app.patientName} dipindahkan ke POS Terminal (Status: In Progress). Silakan selesaikan pembayaran.`,
      ...prev
    ]);
    setNotificationsCount(n => n + 1);
  };

  const handleCancelAppointment = async (appId: string) => {
    const app = appointments.find(a => a.id === appId);
    if (!app) return;
    await updateAppointmentStatus(app, 'Cancelled');
    setNotifications(prev => [`Reservasi booking berhasil dibatalkan.`, ...prev]);
    setNotificationsCount(n => n + 1);
  };

  const handleLogout = () => {
    authLogout();
  };

  const handleTabChange = (tab: string) => {
    setCurrentTab(tab);
  };

  // Helper title strings
  const getTabTitle = () => {
    switch(currentTab) {
      case 'dashboard': return 'Dashboard';
      case 'pos': return 'POS Terminal';
      case 'queue': return 'Antrean & Kursi';
      case 'customers': return 'Customer Database';
      case 'catalog': return 'Service Catalog';
      case 'appointments': return 'Board Jadwal Kapster';
      case 'commissions': return 'Komisi Kapster';
      case 'users': return 'Manajemen Staf & Kapster';
      case 'settings': return 'System Settings';
      default: return "Gentlemen's Barbershop";
    }
  };

  if (isCheckingAuth) {
    return <div className="min-h-screen flex items-center justify-center bg-[#F2E7D8] text-[#141414] font-bold">Verifikasi Sesi Login...</div>;
  }

  if (!isLoggedIn) {
    return (
      <LoginView
        onLogin={async (email, password) => {
          const result = await handleLogin(email, password);
          if (result.success) {
            setHardFailure(null);
            setSoftAlert(null);
            setCurrentTab('pos');
          }
          return result;
        }}
      />
    );
  }

  return (
    <div className="bg-background text-on-background font-sans antialiased flex h-screen leading-relaxed overflow-hidden">
      
      {/* SideNavBar Menu — Drawer on Tablet Portrait (768-1023px), Collapsible Docked Sidebar on Landscape & Desktop (>=1024px) */}
      <Sidebar 
        currentTab={currentTab} 
        onTabChange={handleTabChange} 
        onLogout={handleLogout} 
        userRole={userRole}
        currentUser={currentUser}
        isDrawerMode={isTabletPortrait}
        isOpen={isSidebarVisible}
        onClose={handleCloseSidebar}
      />

      {/* Main Content Workspace viewport */}
      <main className={`${isMobile ? 'pb-20' : ''} flex-1 min-w-0 flex flex-col h-screen bg-[#F2E7D8] relative z-0 transition-all duration-300`}>
        
        {hardFailure && (
          <div className="bg-red-800 text-[#E8D8C3] font-semibold text-sm px-4 md:px-6 xl:px-8 py-3 flex flex-wrap items-center justify-between gap-3 shadow-md select-none z-20">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <AlertCircle className="w-5 h-5 text-white flex-shrink-0 animate-bounce" />
              <span className="break-words">
                CRITICAL SYSTEM HARD FAILURE: {hardFailure.reason || hardFailure.message || 'System corruption or queue overflow detected. Operations frozen.'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setHardFailure(null)}
              className="bg-[#141414] text-[#E8D8C3] px-4 min-h-[44px] rounded-lg text-xs font-bold shadow hover:bg-[#241F1B] uppercase tracking-widest cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {softAlert && (
          <div className="bg-amber-700 text-[#E8D8C3] font-semibold text-sm px-4 md:px-6 xl:px-8 py-3 flex flex-wrap items-center justify-between gap-3 shadow-md select-none z-20">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <AlertCircle className="w-5 h-5 text-white flex-shrink-0" />
              <span className="break-words">
                SYSTEM WARNING: {softAlert.reason || softAlert.message || 'Minor transaction mismatch or queue limit warning.'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSoftAlert(null)}
              className="bg-[#141414] text-[#E8D8C3] px-4 min-h-[44px] rounded-lg text-xs font-bold shadow hover:bg-[#241F1B] uppercase tracking-widest cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {syncEngineState?.frozen && (
          <div className="bg-red-950 text-[#E8D8C3] font-semibold text-sm px-4 md:px-6 xl:px-8 py-3 flex flex-wrap items-center justify-between gap-3 shadow-md select-none z-20">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <Lock className="w-5 h-5 text-white flex-shrink-0" />
              <span className="break-words">
                SYNC ENGINE FROZEN: {syncEngineState.reason || 'Sync engine has been locked due to safety anomaly check.'}
              </span>
            </div>
            {userRole === 'Owner/Manager' ? (
              <button
                type="button"
                onClick={async () => {
                  const { resumeSyncEngine } = await import('./utils/controlPlane');
                  try {
                    await resumeSyncEngine(currentUser);
                    setSyncEngineState(null);
                  } catch (err: any) {
                    alert(err.message);
                  }
                }}
                className="bg-[#E8D8C3] text-[#141414] px-4 min-h-[44px] rounded-lg text-xs font-bold shadow hover:bg-white uppercase tracking-widest cursor-pointer"
              >
                Resume Engine
              </button>
            ) : (
              <span className="text-xs opacity-75 italic">Only Owner/Manager can resume</span>
            )}
          </div>
        )}

        {quarantinedCount > 0 && (
          <div className="bg-red-700 text-white font-semibold text-sm px-4 md:px-6 xl:px-8 py-3 flex flex-wrap items-center justify-between gap-3 shadow-md select-none anim-pulse z-20">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <AlertCircle className="w-5 h-5 text-white flex-shrink-0 animate-bounce" />
              <span className="break-words">⚠ PERINGATAN: Terdapat {quarantinedCount} transaksi terisolasi (Quarantine) yang gagal disinkronkan ke server. Hubungi Tim IT segera!</span>
            </div>
            <button
              type="button"
              onClick={() => setCurrentTab('settings')}
              className="bg-[#141414] text-[#E8D8C3] px-4 min-h-[44px] rounded-lg text-xs font-bold shadow hover:bg-[#241F1B] uppercase tracking-widest cursor-pointer"
            >
              Buka Pengaturan IT
            </button>
          </div>
        )}

        {/* Unified Elegant TopNavBar Header — Clean Cream Surface with Brown Accent */}
        <header className="bg-[#FCF9F4] border-b border-[#DFCEB8] flex justify-between items-center gap-2 md:gap-4 px-4 md:px-6 xl:px-8 min-h-[64px] py-2 w-full flex-shrink-0 z-20 transition-all shadow-xs">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              id="sidebar-toggle-btn"
              onClick={handleToggleSidebar}
              aria-label={isSidebarVisible ? 'Sembunyikan menu navigasi' : 'Tampilkan menu navigasi'}
              aria-expanded={isSidebarVisible}
              aria-controls="app-sidebar"
              className="hidden md:inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl border border-[#DFCEB8] bg-[#FAF5EE] text-[#4A3323] hover:bg-[#F5EDE2] hover:border-[#6F4E37] transition-colors cursor-pointer flex-shrink-0"
            >
              {isSidebarVisible ? (
                <PanelLeftClose className="w-5 h-5" />
              ) : (
                <PanelLeftOpen className="w-5 h-5" />
              )}
            </button>
            <span className="text-sm font-bold uppercase tracking-widest text-[#6F4E37] select-none font-mono truncate">
              BarberDesk
            </span>
            <div className="hidden xl:block h-4 w-[1px] bg-[#DFCEB8] flex-shrink-0" />
            <span className="hidden xl:inline text-xs font-semibold text-[#6E5A4B] uppercase tracking-wider font-mono whitespace-nowrap">
              Console View
            </span>
          </div>

          <div className="flex items-center gap-2 md:gap-3 flex-shrink-0">
            
            {/* Dynamic Status Display alert */}
            {isOnline ? (
              <div className="bg-emerald-50 text-emerald-700 font-bold text-xs px-3 py-2 rounded-full flex items-center gap-1.5 border border-emerald-200 select-none anim-fade-in font-mono whitespace-nowrap">
                <CheckCircle className="w-4 h-4 flex-shrink-0" />
                <span className="hidden sm:inline">Supabase Connected</span>
                <span className="sm:hidden">Online</span>
              </div>
            ) : (
              <div className="bg-amber-50 text-amber-800 font-semibold text-xs px-3 py-2 rounded-full flex items-center gap-1.5 shadow-sm border border-amber-200 select-none anim-pulse font-mono whitespace-nowrap">
                <CloudOff className="w-4 h-4 text-amber-600 flex-shrink-0" />
                <span className="hidden sm:inline">{pendingSyncCount} Antrean Offline</span>
                <span className="sm:hidden">{pendingSyncCount} Offline</span>
              </div>
            )}

            {/* User Session Badge */}
            <div className="hidden sm:flex items-center gap-2 bg-[#FAF5EE] px-3 py-1.5 rounded-xl border border-[#DFCEB8] max-w-[200px]">
              <User className="w-4 h-4 text-[#6F4E37] flex-shrink-0" />
              <div className="flex flex-col leading-tight min-w-0">
                <span className="text-xs font-bold text-[#141414] truncate">
                  {currentUser.nama_lengkap || currentUser.email}
                </span>
                <span className="text-[11px] font-semibold text-[#6E5A4B] font-mono uppercase tracking-wider truncate">
                  {currentUser.role}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 border-l border-[#DFCEB8] pl-2 md:pl-3">
              <button 
                type="button"
                onClick={() => setNotificationsCount(0)}
                aria-label="Tandai notifikasi telah dibaca"
                className="text-[#4A3323] hover:text-[#6F4E37] transition-colors hover:bg-[#F5EDE2] min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full relative cursor-pointer"
                title="Notifications Log"
              >
                <Bell className="w-5 h-5" />
                {notificationsCount > 0 && (
                  <span className="absolute top-2.5 right-2.5 w-2.5 h-2.5 bg-[#6F4E37] rounded-full" />
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Dynamic Inner Tab Viewport Router block */}
        <div
          id="main-scroll-viewport"
          className="@container flex-1 min-w-0 p-4 md:p-5 lg:p-6 xl:p-8 overflow-y-auto max-w-[1280px] mx-auto w-full pb-20 md:pb-10"
        >
          
          {/* Notifications Panel overlay when new messages arrive */}
          {notificationsCount > 0 && (
            <div className="mb-5 bg-[#FCF9F4] border border-[#DFCEB8] border-l-4 border-l-[#6F4E37] rounded-r-xl p-4 shadow-sm anim-fade-in space-y-1.5">
              <div className="flex justify-between items-center gap-3">
                <span className="text-sm font-bold uppercase tracking-wider text-[#4A3323] flex items-center gap-1.5">
                  <Bell className="w-4 h-4 text-[#6F4E37] flex-shrink-0" />
                  Notifikasi Sistem Terkini
                </span>
                <button
                  type="button"
                  onClick={() => setNotificationsCount(0)}
                  className="text-sm text-[#6E5A4B] hover:text-[#141414] hover:underline font-bold cursor-pointer min-h-[44px] px-2 flex items-center"
                >
                  Sembunyikan
                </button>
              </div>
              {notifications.slice(0, 2).map((notif, index) => (
                <p key={index} className="text-base font-normal text-[#4A3B31]">{notif}</p>
              ))}
            </div>
          )}

          {currentTab === 'dashboard' && (
            userRole !== 'Terapis' ? (
              <Suspense fallback={<DashboardSkeleton />}>
                <DashboardView 
                  userRole={userRole}
                  syncStatus={syncStatus} 
                  queueCount={pendingSyncCount} 
                  totalSalesToday={totalSalesToday}
                  successTransactionsCount={successTransactionsCount}
                  yesterdaySales={yesterdaySales}
                  yesterdayTransactionsCount={yesterdayTransactionsCount}
                  totalDiscount={totalDiscount}
                  guestRatio={guestRatio}
                  topServices={topServices}
                  activityData={activityData}
                  averageTicketSize={averageTicketSize}
                  paymentMethodSplits={paymentMethodSplits}
                  paymentMethodBreakdown={paymentMethodBreakdown}
                  membershipTierCounts={membershipTierCounts}
                  shiftSummary={shiftSummary}
                  bookingStats={bookingStats}
                  systemDiagnostics={systemDiagnostics}
                  safeModeViewModel={safeModeViewModel}
                  isOnline={isOnline}
                  hybridRevenue={hybridRevenue}
                  dateRange={dashboardDateRange}
                  onDateRangeChange={setDashboardDateRange}
                  dateBoundaries={dateBoundaries}
                  isLoadingDashboard={isLoadingDashboard}
                />
              </Suspense>
            ) : (
              <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl p-8 text-center space-y-4 max-w-lg mx-auto shadow-sm">
                <Lock className="w-12 h-12 text-[#6F4E37] mx-auto" />
                <h3 className="text-base font-semibold text-[#141414]">Akses Dashboard Dibatasi</h3>
                <p className="text-sm text-[#6E5A4B] leading-relaxed font-normal">
                  Sesuai kebijakan keamanan Row-Level Security (RLS) di database Supabase cloud, staf berstatus <strong className="font-semibold text-[#141414]">Kapster</strong> tidak diizinkan membaca data finansial atau analitik transaksi bulanan.
                </p>
                <p className="text-xs text-[#6F4E37] font-mono bg-[#F5EDE2] border border-[#DFCEB8] py-1.5 px-3 rounded-lg inline-block">
                  POLICY &quot;get_current_user_role() = &apos;Owner/Manager&apos;&quot;
                </p>
              </div>
            )
          )}
          
          {currentTab === 'pos' && (
            userRole !== 'Terapis' ? (
              <POSTerminalView 
                treatments={treatments.filter(t => t.is_active !== false)} 
                onAddTransaction={handleNewTransaction}
                onLocalRetailStockDelta={handleLocalRetailStockDelta}
                customers={customers}
                therapists={therapists}
                isOnline={isOnline}
                onRefreshQueues={loadQueueCounts}
                preFilledCart={posDraft}
                onClearPreFilledCart={() => setPosDraft(null)}
                discounts={discounts}
                currentUser={currentUser}
                isAuthReady={isAuthReady}
                offlineQueue={offlineQueue}
                isMobile={isMobile}
                userRole={userRole}
              />
            ) : (
              <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl p-8 text-center space-y-4 max-w-lg mx-auto shadow-sm">
                <Lock className="w-12 h-12 text-[#6F4E37] mx-auto" />
                <h3 className="text-base font-semibold text-[#141414]">Terminal Kasir (POS) Terkunci</h3>
                <p className="text-sm text-[#6E5A4B] leading-relaxed font-normal">
                  Hanya staf dengan peran <strong className="font-semibold text-[#141414]">Owner/Manager</strong> atau <strong className="font-semibold text-[#141414]">Kasir/Front Desk</strong> yang diijinkan untuk mengoperasikan kasir dan memisahkan transaksi.
                </p>
                <div className="border border-[#DFCEB8] rounded-lg p-3 bg-[#FAF5EE] text-left text-xs space-y-1">
                  <span className="font-semibold text-[#4A3323]">Tips untuk Penguji (QA):</span>
                  <p className="font-normal text-[#6E5A4B]">Silakan login dengan peran <strong className="font-semibold text-[#141414]">&quot;Kasir/Front Desk&quot;</strong> atau <strong className="font-semibold text-[#141414]">&quot;Owner/Manager&quot;</strong> untuk membuka akses terminal ini.</p>
                </div>
              </div>
            )
          )}
 
          {currentTab === 'queue' && (
            <Suspense fallback={
              <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl p-8 text-center space-y-4 max-w-lg mx-auto shadow-sm">
                <div className="w-8 h-8 border-4 border-[#6F4E37] border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs text-[#6E5A4B] font-semibold">Memuat Papan Antrean &amp; Kursi...</p>
              </div>
            }>
              <WalkinQueueView
                queueItems={walkinQueue}
                appointments={appointments}
                therapists={therapists}
                customers={customers}
                treatments={treatments}
                isOnline={isOnline}
                onRefreshQueue={() => Promise.all([fetchWalkinQueue(), fetchAppointments()]).then(() => undefined)}
                onAddWalkin={handleAddWalkin}
                onStartWalkinChair={handleStartWalkinChair}
                onReturnWalkinToWaiting={handleReturnWalkinToWaiting}
                onCancelWalkin={handleCancelWalkin}
                onSettleWalkin={handleSettleWalkin}
                onCheckInAppointment={handleCheckInAppointment}
                onSettleAppointment={handleSettleAppointment}
                userRole={userRole}
              />
            </Suspense>
          )}

          {currentTab === 'customers' && (
            <Suspense fallback={<CustomerDBSkeleton />}>
              <CustomerDBView 
                customers={customers} 
                onAddCustomer={handleAddCustomer} 
                onEditCustomer={handleEditCustomer}
                onDeleteCustomer={handleDeleteCustomer}
                userRole={userRole}
              />
            </Suspense>
          )}
 
          {currentTab === 'catalog' && (
            <Suspense fallback={
              <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl p-8 text-center space-y-4 max-w-lg mx-auto shadow-sm">
                <div className="w-8 h-8 border-4 border-[#6F4E37] border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs text-[#6E5A4B] font-semibold">Memuat Layanan...</p>
              </div>
            }>
              <ServiceCatalogView 
                treatments={treatments} 
                onAddTreatment={handleAddTreatment} 
                onUpdateTreatment={handleUpdateTreatment}
                onDeleteTreatment={handleDeleteTreatment} 
                onAdjustStock={handleAdjustStock}
                isOnline={isOnline}
                userRole={userRole}
              />
            </Suspense>
          )}
 
          {currentTab === 'appointments' && (
            <Suspense fallback={
              <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl p-8 text-center space-y-4 max-w-lg mx-auto shadow-sm">
                <div className="w-8 h-8 border-4 border-[#6F4E37] border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs text-[#6E5A4B] font-semibold">Memuat Jadwal Booking...</p>
              </div>
            }>
              <AppointmentsView 
                appointments={appointments} 
                customers={customers}
                treatments={treatments}
                therapistList={therapists}
                onAddAppointment={handleAddAppointment}
                onSettleAppointment={handleSettleAppointment}
                onCancelAppointment={handleCancelAppointment}
                userRole={userRole}
              />
            </Suspense>
          )}
 
          {currentTab === 'commissions' && (
            userRole === 'Owner/Manager' ? (
              <Suspense fallback={
                <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl p-8 text-center space-y-4 max-w-lg mx-auto shadow-sm">
                  <div className="w-8 h-8 border-4 border-[#6F4E37] border-t-transparent rounded-full animate-spin mx-auto" />
                  <p className="text-xs text-[#6E5A4B] font-semibold">Memuat Laporan Komisi Kapster...</p>
                </div>
              }>
                <KapsterCommissionView
                  therapists={therapists}
                  isOnline={isOnline}
                  offlineQueue={offlineQueue}
                />
              </Suspense>
            ) : (
              <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl p-8 text-center space-y-4 max-w-lg mx-auto shadow-sm">
                <Lock className="w-12 h-12 text-[#6F4E37] mx-auto" />
                <h3 className="text-base font-semibold text-[#141414]">Akses Laporan Komisi Dibatasi</h3>
                <p className="text-sm text-[#6E5A4B] leading-relaxed font-normal">
                  Hanya pengguna dengan peran <strong className="font-semibold text-[#141414]">Owner/Manager</strong> yang diizinkan melihat laporan komisi kapster.
                </p>
              </div>
            )
          )}

          {currentTab === 'users' && (
            userRole === 'Owner/Manager' ? (
              <Suspense fallback={
                <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl p-8 text-center space-y-4 max-w-lg mx-auto shadow-sm">
                  <div className="w-8 h-8 border-4 border-[#6F4E37] border-t-transparent rounded-full animate-spin mx-auto" />
                  <p className="text-xs text-[#6E5A4B] font-semibold">Memuat Manajemen Staf...</p>
                </div>
              }>
                <UserManagementView 
                  therapists={therapists}
                  onAddTherapist={handleAddTherapist}
                  onUpdateTherapist={handleUpdateTherapist}
                  isOnline={isOnline}
                />
              </Suspense>
            ) : (
              <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl p-8 text-center space-y-4 max-w-lg mx-auto shadow-sm">
                <Lock className="w-12 h-12 text-[#6F4E37] mx-auto" />
                <h3 className="text-base font-semibold text-[#141414]">Akses Dibatasi</h3>
                <p className="text-sm text-[#6E5A4B] leading-relaxed font-normal">
                  Hanya pengguna dengan peran <strong className="font-semibold text-[#141414]">Owner/Manager</strong> yang diizinkan untuk mengelola akun staff.
                </p>
              </div>
            )
          )}

          {currentTab === 'settings' && (
            <div className="space-y-6 max-w-5xl anim-fade-in" id="settings-tab">
              <div className="border-b border-[#DFCEB8] pb-4">
                <h2 className="text-xl md:text-2xl font-bold text-[#141414] font-display flex items-center gap-2">
                  <Sliders className="w-5 h-5 text-[#6F4E37]" />
                  System Settings
                </h2>
                <p className="text-base font-medium text-[#6E5A4B] mt-1">Configure offline preferences, view local IndexedDB queues, and inspect Supabase trigger configurations.</p>
              </div>

              {/* Otorisasi Void (Khusus Owner/Manager — tanpa tab Sidebar baru) */}
              {userRole === 'Owner/Manager' && (
                <Suspense fallback={
                  <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl p-6 text-center shadow-sm">
                    <p className="text-base text-[#6E5A4B] font-semibold">Memuat Pengaturan Otorisasi Void...</p>
                  </div>
                }>
                  <VoidAuthCard ownerId={currentUser.id} isOnline={isOnline} />
                </Suspense>
              )}

              {/* Network, Role and General System state card */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                
                <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl p-6 shadow-sm space-y-4">
                  <h3 className="text-base font-semibold text-[#141414]">Status Sinkronisasi Lokal</h3>
                  
                  <div className="flex justify-between items-center gap-3 p-3.5 bg-[#FAF5EE] rounded-lg border border-[#DFCEB8]">
                    <span className="text-base font-semibold text-[#6E5A4B]">Status Jaringan:</span>
                    <span className={`text-sm font-bold px-3 py-1 rounded-full ${isOnline ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
                      {isOnline ? 'ONLINE (Direct)' : 'OFFLINE (Queued)'}
                    </span>
                  </div>

                  <div className="flex justify-between items-center gap-3 p-3.5 bg-[#FAF5EE] rounded-lg border border-[#DFCEB8]">
                    <span className="text-base font-semibold text-[#6E5A4B]">Antrean Mutasi Terenkripsi:</span>
                    <span className="text-base font-bold text-[#141414]">{pendingSyncCount} Record</span>
                  </div>

                  {!isOnline && (
                    <button 
                      type="button"
                      onClick={() => setIsOnline(true)}
                      className="w-full min-h-[44px] bg-[#6F4E37] text-[#FCF9F4] py-3 px-4 rounded-xl text-sm font-bold hover:bg-[#583C29] transition-all flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4" />
                      Paksa Hubungkan ke Supabase (FIFO Sync)
                    </button>
                  )}
                </div>

                <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl p-6 shadow-sm space-y-4 flex flex-col justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-[#141414]">Kategori Keanggotaan (Loyalty Tiers)</h3>
                    <p className="text-base text-[#6E5A4B] leading-relaxed mt-2 font-normal">
                      Otomatisasi dijalankan di server Supabase via database trigger dari tabel <code>transactions</code> ketika berstatus **&apos;Done&apos;**:
                    </p>
                    <ul className="text-base mt-3 space-y-2 list-disc list-inside font-normal text-[#6E5A4B]">
                      <li><strong className="font-semibold text-[#141414]">Silver:</strong> Default tanpa minimal kriteria</li>
                      <li><strong className="font-semibold text-amber-700">Gold:</strong> Belanja &gt; Rp 2.000.000 ATAU &gt; 10 kunjungan</li>
                      <li><strong className="font-semibold text-[#6F4E37]">Platinum:</strong> Belanja &gt; Rp 5.000.000 ATAU &gt; 25 kunjungan</li>
                    </ul>
                  </div>

                  <div className="bg-[#141414] text-[#E8D8C3] border border-[#3A2E26] text-xs font-mono p-3 rounded-lg leading-relaxed mt-2 max-h-24 overflow-y-auto overflow-x-auto">
                    -- Supabase Trigger code in triggers.sql<br />
                    CREATE TRIGGER trg_on_transaction_finished<br />
                    AFTER INSERT OR UPDATE ON transactions...
                  </div>
                </div>

              </div>

              {/* Kartu Integrasi PWA */}
              <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl p-6 shadow-sm space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#6F4E37] flex items-center justify-center border border-[#6F4E37]/20 flex-shrink-0">
                    <Download className="w-5 h-5 text-[#FCF9F4]" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-[#141414]">Aplikasi Native Desktop &amp; Mobile (PWA)</h3>
                    <p className="text-base font-normal text-[#6E5A4B] mt-0.5">Jalankan BarberDesk langsung dari layar utama untuk kemudahan akses offline.</p>
                  </div>
                </div>

                {installed ? (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3">
                    <CheckCircle className="w-5 h-5 text-emerald-600 mt-0.5 flex-shrink-0" />
                    <div>
                      <h4 className="text-base font-bold text-emerald-800">Aplikasi Terpasang (Standalone Mode)</h4>
                      <p className="text-base font-normal text-emerald-700 mt-1 leading-relaxed">
                        BarberDesk saat ini berjalan sebagai aplikasi native terinstal. Anda mendapatkan performa optimal dan perlindungan sinkronisasi data offline terbaik.
                      </p>
                    </div>
                  </div>
                ) : isInstallable ? (
                  <div className="border border-[#DFCEB8] bg-[#FAF5EE] rounded-xl p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div className="space-y-1">
                      <h4 className="text-base font-bold text-[#141414]">Aplikasi Siap Diunduh</h4>
                      <p className="text-base font-normal text-[#6E5A4B] leading-relaxed max-w-lg">
                        Unduh BarberDesk untuk mendapatkan shortcut di desktop komputer atau handphone Anda. Nikmati transisi layar lebih cepat dan keandalan data 100% offline.
                      </p>
                    </div>
                    <button 
                      type="button"
                      onClick={installApp}
                      className="min-h-[44px] bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] font-bold text-sm px-5 py-3 rounded-xl transition-all shadow-premium-sm flex items-center gap-2 cursor-pointer flex-shrink-0 self-stretch sm:self-auto justify-center"
                    >
                      <Download className="w-4 h-4" />
                      Pasang Aplikasi
                    </button>
                  </div>
                ) : showIOSPrompt ? (
                  <div className="border border-[#DFCEB8] bg-[#FAF5EE] rounded-xl p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <Smartphone className="w-5 h-5 text-[#6F4E37]" />
                      <h4 className="text-base font-bold text-[#141414]">Petunjuk Instalasi untuk iOS Safari (iPhone / iPad)</h4>
                    </div>
                    <p className="text-base font-normal text-[#6E5A4B] leading-relaxed">
                      Browser iOS Safari tidak mendukung unduhan otomatis sekali klik. Silakan ikuti langkah manual berikut untuk memasang BarberDesk:
                    </p>
                    <ol className="text-base font-normal text-[#6E5A4B] space-y-2 pl-5 list-decimal leading-relaxed">
                      <li>
                        Ketuk tombol <strong className="text-[#141414]">Bagikan (Share)</strong> <span className="bg-[#FCF9F4] px-1.5 py-0.5 rounded border border-[#DFCEB8] text-xs font-mono">📥</span> atau <span className="bg-[#FCF9F4] px-1.5 py-0.5 rounded border border-[#DFCEB8] text-xs font-mono">⎋</span> di bar bawah Safari Anda.
                      </li>
                      <li>
                        Gulir menu bagikan ke bawah, pilih opsi <strong className="text-[#141414]">&quot;Tambahkan ke Layar Utama&quot; (Add to Home Screen)</strong> <span className="bg-[#FCF9F4] px-1.5 py-0.5 rounded border border-[#DFCEB8] text-xs font-mono">＋</span>.
                      </li>
                      <li>
                        Ketuk tombol <strong className="text-[#141414]">&quot;Tambah&quot; (Add)</strong> di sudut kanan atas layar untuk mengonfirmasi.
                      </li>
                    </ol>
                  </div>
                ) : (
                  <div className="bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl p-4 flex items-start gap-3">
                    <Info className="w-5 h-5 text-[#6F4E37] mt-0.5 flex-shrink-0" />
                    <div>
                      <h4 className="text-base font-bold text-[#141414]">PWA Didukung oleh Browser Anda</h4>
                      <p className="text-base font-normal text-[#6E5A4B] mt-1 leading-relaxed">
                        Aplikasi PWA dapat berjalan optimal di browser modern seperti Google Chrome, Microsoft Edge, Safari, dan Opera. Pastikan Anda menggunakan salah satu browser tersebut untuk memasang BarberDesk sebagai aplikasi standalone.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Detailed IndexedDB Queue Inspector Dashboard */}
              <Suspense fallback={
                <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl p-8 text-center space-y-4 shadow-sm">
                  <div className="w-8 h-8 border-4 border-[#6F4E37] border-t-transparent rounded-full animate-spin mx-auto" />
                  <p className="text-base text-[#6E5A4B] font-semibold">Memuat Telemetri &amp; Antrean...</p>
                </div>
              }>
                <QueueInspector userRole={userRole} />
              </Suspense>

              {/* Developer walkthrough hints */}
              <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl p-6 shadow-sm space-y-3">
                <div className="flex items-center gap-2 text-[#4A3323]">
                  <Info className="w-5 h-5 text-[#6F4E37]" />
                  <span className="font-semibold text-sm uppercase tracking-wide">Developer &amp; QA Walkthrough Guide:</span>
                </div>
                <div className="text-base font-normal text-[#6E5A4B] leading-relaxed space-y-1.5">
                  <p>1. **Uji Kasus Offline:** Matikan jaringan dengan memilih tombol **OFFLINE** di kanan atas.</p>
                  <p>2. **Proses POS Transaksi:** Pilih menu Terminal POS, isi keranjang, select Pembayaran **Opsi B (Bukti Transfer)**.</p>
                  <p>3. **Uji Kompresor Berkas:** Unggah foto acak pada input berkas. Utilitas visual akan menampilkan kompresi instan dari foto asli (misal 5MB) berukuran super kecil (112KB), di bawah batas standar **&lt; 150KB**!</p>
                  <p>4. **Selesaikan Transaksi:** Selesaikan dan cetak struk. Transaksi akan langsung masuk ke tabel IndexedDB.</p>
                  <p>5. **Kembali Online:** Klik tombol **ONLINE**. Tonton sinkronisasi FIFO instan, total omset bertambah, dan loyalty tier pemilik dihitung ulang secara otomatis berkat database triggers!</p>
                </div>
              </div>

            </div>
          )}
        </div>
      </main>

      {/* Receipts Secure Viewer Modal */}
      {isReceiptModalOpen && activeReceiptUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[#141414]/60 backdrop-blur-sm" onClick={() => setIsReceiptModalOpen(false)} />
          <div className="relative bg-[#FCF9F4] border border-[#DFCEB8] max-w-lg w-full rounded-2xl p-6 shadow-2xl overflow-hidden anim-zoom-in">
            <div className="flex justify-between items-center pb-3 border-b border-[#DFCEB8]">
              <h3 className="text-base font-semibold text-[#141414] uppercase tracking-wider font-display">Bukti Pembayaran Terverifikasi</h3>
              <button
                type="button"
                aria-label="Tutup viewer bukti pembayaran"
                onClick={() => setIsReceiptModalOpen(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#6E5A4B] hover:text-[#141414] hover:bg-[#E8D8C3] font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="mt-4 border border-[#DFCEB8] bg-[#FAF5EE] rounded-xl overflow-hidden max-h-[60vh] flex items-center justify-center">
              <img src={activeReceiptUrl} alt="Secure Receipt" className="object-contain w-full h-full max-h-[50vh]" referrerPolicy="no-referrer" />
            </div>
            <div className="mt-4 flex flex-wrap justify-between items-center gap-3 text-sm text-[#6E5A4B] font-medium">
              <span>🔒 Signed URL Aktif (Kedaluwarsa 30 Menit)</span>
              <button
                type="button"
                onClick={() => setIsReceiptModalOpen(false)}
                className="min-h-[44px] bg-[#6F4E37] text-[#FCF9F4] font-bold px-5 py-2.5 rounded-xl text-sm hover:bg-[#583C29] cursor-pointer"
              >
                Tutup Viewer
              </button>
            </div>
          </div>
        </div>
      )}
      {isMobile && (
        <div className="fixed bottom-0 left-0 right-0 h-16 bg-[#141414] border-t border-[#2E2620] flex justify-around items-center z-40 shadow-lg px-2">
          <button 
            onClick={() => { setCurrentTab('pos'); setIsMobileMenuOpen(false); }}
            className={`flex flex-col items-center justify-center flex-1 py-1 ${currentTab === 'pos' && !isMobileMenuOpen ? 'text-[#E8D8C3] font-bold' : 'text-[#8A7A6B]'}`}
          >
            <ShoppingBag className="w-5 h-5" />
            <span className="text-[10px] mt-0.5">Terminal POS</span>
          </button>
          <button 
            onClick={() => { setCurrentTab('appointments'); setIsMobileMenuOpen(false); }}
            className={`flex flex-col items-center justify-center flex-1 py-1 ${currentTab === 'appointments' && !isMobileMenuOpen ? 'text-[#E8D8C3] font-bold' : 'text-[#8A7A6B]'}`}
          >
            <Calendar className="w-5 h-5" />
            <span className="text-[10px] mt-0.5">Jadwal</span>
          </button>
          <button 
            onClick={() => { setCurrentTab('customers'); setIsMobileMenuOpen(false); }}
            className={`flex flex-col items-center justify-center flex-1 py-1 ${currentTab === 'customers' && !isMobileMenuOpen ? 'text-[#E8D8C3] font-bold' : 'text-[#8A7A6B]'}`}
          >
            <Users className="w-5 h-5" />
            <span className="text-[10px] mt-0.5">Pelanggan</span>
          </button>
          <button 
            onClick={() => setIsMobileMenuOpen(true)}
            className={`flex flex-col items-center justify-center flex-1 py-1 ${isMobileMenuOpen ? 'text-[#E8D8C3] font-bold' : 'text-[#8A7A6B]'}`}
          >
            <Menu className="w-5 h-5" />
            <span className="text-[10px] mt-0.5">Lainnya</span>
          </button>
        </div>
      )}

      {/* Drawer Menu Lainnya */}
      {isMobile && isMobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/50 backdrop-blur-xs">
          <div className="absolute inset-0" onClick={() => setIsMobileMenuOpen(false)} />
          <div className="relative bg-[#FCF9F4] border-t border-[#DFCEB8] rounded-t-3xl p-6 shadow-2xl max-h-[70vh] overflow-y-auto space-y-5">
            <div className="flex justify-between items-center pb-2 border-b border-[#DFCEB8]">
              <h3 className="text-sm font-bold text-[#141414] uppercase tracking-wider font-display">BarberDesk Menu</h3>
              <button onClick={() => setIsMobileMenuOpen(false)} className="text-[#6E5A4B] hover:text-[#141414] font-bold p-1 cursor-pointer">✕</button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              {userRole === 'Owner/Manager' && (
                <button 
                  onClick={() => { setCurrentTab('dashboard'); setIsMobileMenuOpen(false); }}
                  className={`flex items-center gap-3 p-3.5 border rounded-2xl ${currentTab === 'dashboard' ? 'bg-[#6F4E37] border-[#6F4E37] text-[#FCF9F4] font-bold' : 'border-[#DFCEB8] bg-[#FAF5EE] text-[#4A3323] hover:bg-[#F5EDE2]'}`}
                >
                  <LayoutDashboard className="w-4 h-4" />
                  <span>Dashboard</span>
                </button>
              )}
              <button 
                onClick={() => { setCurrentTab('queue'); setIsMobileMenuOpen(false); }}
                className={`flex items-center gap-3 p-3.5 border rounded-2xl ${currentTab === 'queue' ? 'bg-[#6F4E37] border-[#6F4E37] text-[#FCF9F4] font-bold' : 'border-[#DFCEB8] bg-[#FAF5EE] text-[#4A3323] hover:bg-[#F5EDE2]'}`}
              >
                <ClipboardList className="w-4 h-4" />
                <span>Antrean &amp; Kursi</span>
              </button>
              <button 
                onClick={() => { setCurrentTab('catalog'); setIsMobileMenuOpen(false); }}
                className={`flex items-center gap-3 p-3.5 border rounded-2xl ${currentTab === 'catalog' ? 'bg-[#6F4E37] border-[#6F4E37] text-[#FCF9F4] font-bold' : 'border-[#DFCEB8] bg-[#FAF5EE] text-[#4A3323] hover:bg-[#F5EDE2]'}`}
              >
                <Bookmark className="w-4 h-4" />
                <span>Katalog Layanan</span>
              </button>
              {userRole === 'Owner/Manager' && (
                <button 
                  onClick={() => { setCurrentTab('commissions'); setIsMobileMenuOpen(false); }}
                  className={`flex items-center gap-3 p-3.5 border rounded-2xl ${currentTab === 'commissions' ? 'bg-[#6F4E37] border-[#6F4E37] text-[#FCF9F4] font-bold' : 'border-[#DFCEB8] bg-[#FAF5EE] text-[#4A3323] hover:bg-[#F5EDE2]'}`}
                >
                  <Coins className="w-4 h-4" />
                  <span>Komisi Kapster</span>
                </button>
              )}
              {userRole === 'Owner/Manager' && (
                <button 
                  onClick={() => { setCurrentTab('users'); setIsMobileMenuOpen(false); }}
                  className={`flex items-center gap-3 p-3.5 border rounded-2xl ${currentTab === 'users' ? 'bg-[#6F4E37] border-[#6F4E37] text-[#FCF9F4] font-bold' : 'border-[#DFCEB8] bg-[#FAF5EE] text-[#4A3323] hover:bg-[#F5EDE2]'}`}
                >
                  <Users className="w-4 h-4" />
                  <span>Staf &amp; Kapster</span>
                </button>
              )}
              <button 
                onClick={() => { setCurrentTab('settings'); setIsMobileMenuOpen(false); }}
                className={`flex items-center gap-3 p-3.5 border rounded-2xl ${currentTab === 'settings' ? 'bg-[#6F4E37] border-[#6F4E37] text-[#FCF9F4] font-bold' : 'border-[#DFCEB8] bg-[#FAF5EE] text-[#4A3323] hover:bg-[#F5EDE2]'}`}
              >
                <Settings className="w-4 h-4" />
                <span>Pengaturan</span>
              </button>
            </div>

            <div className="border-t border-[#DFCEB8] pt-4 flex flex-col gap-3.5">
              <div className="flex items-center gap-3 bg-[#FAF5EE] p-3 rounded-2xl border border-[#DFCEB8]">
                <div className="w-8 h-8 rounded-lg bg-[#6F4E37] flex items-center justify-center text-[#FCF9F4]"><User className="w-4 h-4" /></div>
                <div>
                  <span className="text-xs font-bold text-[#141414] block leading-tight">{currentUser.nama_lengkap}</span>
                  <span className="text-[9px] font-bold text-[#6E5A4B] block uppercase mt-0.5">{userRole === 'Terapis' ? 'Kapster' : userRole}</span>
                </div>
              </div>
              <button 
                onClick={() => { handleLogout(); setIsMobileMenuOpen(false); }}
                className="w-full py-3 bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 font-bold rounded-2xl text-xs flex justify-center items-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Keluar Sistem
              </button>
            </div>
          </div>
        </div>
      )}
      <UpdateNotificationBanner />
    </div>
  );
}
