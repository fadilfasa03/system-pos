import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  RefreshCw,
  Scissors,
  Users,
  Clock,
  CheckCircle2,
  X,
  UserCheck,
  Calendar,
  Coffee,
  Play,
  RotateCcw,
  Ban,
  ArrowRight,
  AlertCircle
} from 'lucide-react';
import { Appointment, Customer, Therapist, Treatment, WalkinQueueItem } from '../types';

interface WalkinQueueViewProps {
  queueItems: WalkinQueueItem[];
  appointments: Appointment[];
  therapists: Therapist[];
  customers: Customer[];
  treatments: Treatment[];
  isOnline: boolean;
  onRefreshQueue: () => Promise<void> | void;
  onAddWalkin: (input: {
    customer_id: string;
    guest_name: string | null;
    preferred_therapist_id: string | null;
    service_id: string | null;
    notes: string | null;
  }) => Promise<void>;
  onStartWalkinChair: (queueItem: WalkinQueueItem, therapistId: string) => Promise<void>;
  onReturnWalkinToWaiting: (queueItem: WalkinQueueItem) => Promise<void>;
  onCancelWalkin: (queueId: string) => Promise<void>;
  onSettleWalkin: (queueItem: WalkinQueueItem) => void;
  onCheckInAppointment: (app: Appointment) => Promise<void>;
  onSettleAppointment: (app: Appointment) => void;
  userRole?: string;
}

const WALKIN_GUEST_ID = '00000000-0000-0000-0000-000000000000';
const BREAK_CHAIRS_STORAGE_KEY = 'barberdesk_break_chairs';

function getJakartaTodayStr(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function formatQueueCode(num: number): string {
  return `A${String(num).padStart(2, '0')}`;
}

function formatElapsedMinutes(startedAt?: string | null, nowMs: number = Date.now()): string {
  if (!startedAt) return 'Baru mulai';
  const diffMins = Math.max(0, Math.floor((nowMs - new Date(startedAt).getTime()) / 60000));
  if (diffMins < 1) return 'Baru mulai';
  if (diffMins < 60) return `${diffMins} mnt`;
  const h = Math.floor(diffMins / 60);
  const m = diffMins % 60;
  return `${h}j ${m}m`;
}

export default function WalkinQueueView({
  queueItems = [],
  appointments = [],
  therapists = [],
  customers = [],
  treatments = [],
  isOnline,
  onRefreshQueue,
  onAddWalkin,
  onStartWalkinChair,
  onReturnWalkinToWaiting,
  onCancelWalkin,
  onSettleWalkin,
  onCheckInAppointment,
  onSettleAppointment,
  userRole
}: WalkinQueueViewProps) {
  const [activeListTab, setActiveListTab] = useState<'waiting' | 'booking' | 'history'>('waiting');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [assigningItemId, setAssigningItemId] = useState<string | null>(null);

  // Local break status per kapster chair (persisted in localStorage)
  const [breakChairs, setBreakChairs] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(BREAK_CHAIRS_STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Form states for "+ Tambah Antrean"
  const [guestNameInput, setGuestNameInput] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(WALKIN_GUEST_ID);
  const [preferredTherapistId, setPreferredTherapistId] = useState<string>(''); // '' = Bebas / Siapa Saja
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [notesInput, setNotesInput] = useState('');

  // Tick every 30s to keep elapsed chair duration fresh
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const toggleChairBreak = (therapistId: string) => {
    setBreakChairs((prev) => {
      const next = { ...prev, [therapistId]: !prev[therapistId] };
      try {
        localStorage.setItem(BREAK_CHAIRS_STORAGE_KEY, JSON.stringify(next));
      } catch { /* ignore */ }
      return next;
    });
  };

  const todayStr = useMemo(() => getJakartaTodayStr(), [nowMs]);

  const activeTherapists = useMemo(
    () => therapists.filter((t) => t.is_active),
    [therapists]
  );

  // Filter today's appointments in WIB
  const todayAppointments = useMemo(() => {
    return appointments
      .filter((app) => {
        if (!app.appointment_ts) return true; // local newly created appointments default to today
        const appDate = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Jakarta',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit'
        }).format(new Date(app.appointment_ts));
        return appDate === todayStr;
      })
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
  }, [appointments, todayStr]);

  const scheduledTodayBookings = useMemo(
    () => todayAppointments.filter((a) => (a.status || 'Scheduled') === 'Scheduled'),
    [todayAppointments]
  );

  const waitingWalkins = useMemo(
    () =>
      queueItems
        .filter((q) => q.status === 'Waiting')
        .sort((a, b) => a.queue_number - b.queue_number),
    [queueItems]
  );

  const inChairWalkins = useMemo(
    () => queueItems.filter((q) => q.status === 'In Chair'),
    [queueItems]
  );

  const historyWalkins = useMemo(
    () =>
      queueItems
        .filter((q) => q.status === 'Done' || q.status === 'Cancelled')
        .sort((a, b) => b.queue_number - a.queue_number),
    [queueItems]
  );

  const nextQueueNumber = useMemo(() => {
    if (queueItems.length === 0) return 1;
    return Math.max(...queueItems.map((q) => q.queue_number)) + 1;
  }, [queueItems]);

  // Unified Chair Status (combines Walk-in 'In Chair' + Booking 'In Progress' + upcoming Booking reminder)
  const chairCards = useMemo(() => {
    return activeTherapists.map((therapist) => {
      const activeWalkin = inChairWalkins.find((q) => q.assigned_therapist_id === therapist.id) || null;
      const activeBooking =
        todayAppointments.find((a) => a.therapist_id === therapist.id && a.status === 'In Progress') || null;
      const nextScheduledBooking =
        scheduledTodayBookings.find((a) => a.therapist_id === therapist.id) || null;
      const isBreak = !activeWalkin && !activeBooking && Boolean(breakChairs[therapist.id]);

      // Earliest waiting guest eligible for this kapster (either requested this kapster OR Bebas/null)
      const nextEligibleWalkin =
        waitingWalkins.find(
          (q) => !q.preferred_therapist_id || q.preferred_therapist_id === therapist.id
        ) || null;

      let state: 'busy_walkin' | 'busy_booking' | 'break' | 'available' = 'available';
      if (activeWalkin) state = 'busy_walkin';
      else if (activeBooking) state = 'busy_booking';
      else if (isBreak) state = 'break';

      return {
        therapist,
        state,
        activeWalkin,
        activeBooking,
        nextScheduledBooking,
        nextEligibleWalkin
      };
    });
  }, [activeTherapists, inChairWalkins, todayAppointments, scheduledTodayBookings, waitingWalkins, breakChairs]);

  const availableChairs = useMemo(
    () => chairCards.filter((c) => c.state === 'available'),
    [chairCards]
  );

  const busyChairsCount = useMemo(
    () => chairCards.filter((c) => c.state === 'busy_walkin' || c.state === 'busy_booking').length,
    [chairCards]
  );

  const getDisplayName = (q: WalkinQueueItem) => {
    if (q.guest_name && q.guest_name.trim()) return q.guest_name.trim();
    if (q.customer_name && q.customer_name !== 'Walk-in Customer/Guest') return q.customer_name;
    const cust = customers.find((c) => c.id === q.customer_id);
    if (cust && cust.id !== WALKIN_GUEST_ID) return cust.name;
    return `Walk-in #${formatQueueCode(q.queue_number)}`;
  };

  const getServiceName = (serviceId?: string | null, fallback?: string) => {
    if (fallback) return fallback;
    if (!serviceId) return 'Konsultasi / Pilih di POS';
    return treatments.find((t) => t.id === serviceId)?.nama_layanan || 'Layanan Barbershop';
  };

  const getTherapistName = (therapistId?: string | null, fallback?: string) => {
    if (fallback) return fallback;
    if (!therapistId) return 'Bebas / Siapa Saja';
    return therapists.find((t) => t.id === therapistId)?.nama || 'Kapster';
  };

  const estimateWaitMins = (indexInWaiting: number) => {
    const activeChairCount = Math.max(1, chairCards.filter((c) => c.state !== 'break').length);
    const baseAvgDuration = 25;
    if (availableChairs.length > indexInWaiting) return 0;
    const ahead = indexInWaiting - availableChairs.length + 1;
    return Math.ceil(ahead / activeChairCount) * baseAvgDuration;
  };

  const handleOpenAddDrawer = () => {
    setFormError(null);
    setGuestNameInput('');
    setSelectedCustomerId(WALKIN_GUEST_ID);
    setPreferredTherapistId('');
    setSelectedServiceId('');
    setNotesInput('');
    setIsDrawerOpen(true);
  };

  const handleSubmitWalkin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setFormError(null);

    try {
      const selectedCust = customers.find((c) => c.id === selectedCustomerId);
      const resolvedGuestName =
        guestNameInput.trim() ||
        (selectedCust && selectedCust.id !== WALKIN_GUEST_ID ? selectedCust.name : null);

      await onAddWalkin({
        customer_id: selectedCustomerId || WALKIN_GUEST_ID,
        guest_name: resolvedGuestName,
        preferred_therapist_id: preferredTherapistId || null,
        service_id: selectedServiceId || null,
        notes: notesInput.trim() || null
      });

      setIsDrawerOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'Gagal menambahkan tamu ke antrean walk-in.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const runAction = async (id: string, fn: () => Promise<void>) => {
    if (actionLoadingId) return;
    setActionLoadingId(id);
    try {
      await fn();
    } catch (err: any) {
      alert(err?.message || 'Gagal memperbarui status antrean.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const isReadOnly = userRole === 'Terapis';

  return (
    <div className="space-y-6 font-sans" id="walkin-queue-view">
      {/* Header Panel */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-[#FCF9F4] rounded-2xl p-5 shadow-premium-sm border border-[#DFCEB8]">
        <div>
          <h2 className="text-xl font-bold text-[#141414] tracking-tight font-display">
            Papan Antrean Walk-in &amp; Status Kursi
          </h2>
          <p className="text-base text-[#6E5A4B] font-normal mt-0.5">
            Pantau status kursi kapster secara real-time untuk tamu walk-in maupun check-in booking hari ini.
          </p>
        </div>

        <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end flex-shrink-0">
          <button
            type="button"
            onClick={() => onRefreshQueue()}
            className="min-h-[44px] px-4 py-2 bg-[#F5EDE2] text-[#4A3323] border border-[#DFCEB8] hover:bg-[#E8D8C3] transition-all font-bold rounded-xl flex items-center gap-2 text-sm cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
          {!isReadOnly && (
            <button
              type="button"
              onClick={handleOpenAddDrawer}
              className="min-h-[44px] px-4 py-2 bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] hover:shadow-premium-md transition-all font-bold rounded-xl flex items-center gap-2 shadow-premium-sm text-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tambah Antrean
            </button>
          )}
        </div>
      </div>

      {/* 4 Summary Cards: 2x2 portrait, 4 across wide landscape */}
      <div className="grid grid-cols-2 @[840px]:grid-cols-4 gap-3.5">
        <div className="bg-[#FCF9F4] p-4 rounded-2xl border border-[#DFCEB8] shadow-premium-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-[#6E5A4B] block uppercase tracking-wide leading-tight">Kursi Tersedia</span>
            <span className="text-lg font-extrabold text-emerald-700 block font-mono leading-tight mt-0.5">
              {availableChairs.length} / {activeTherapists.length}
            </span>
          </div>
        </div>

        <div className="bg-[#FCF9F4] p-4 rounded-2xl border border-[#DFCEB8] shadow-premium-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#6F4E37] flex items-center justify-center text-[#FCF9F4] shrink-0">
            <Scissors className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-[#6E5A4B] block uppercase tracking-wide leading-tight">Sedang Cukur</span>
            <span className="text-lg font-extrabold text-[#141414] block font-mono leading-tight mt-0.5">
              {busyChairsCount} Kursi
            </span>
          </div>
        </div>

        <div className="bg-[#FCF9F4] p-4 rounded-2xl border border-[#DFCEB8] shadow-premium-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#F5EDE2] border border-[#DFCEB8] flex items-center justify-center text-[#6F4E37] shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-[#6E5A4B] block uppercase tracking-wide leading-tight">Antrean Walk-in</span>
            <span className="text-lg font-extrabold text-[#141414] block font-mono leading-tight mt-0.5">
              {waitingWalkins.length} Tamu
            </span>
          </div>
        </div>

        <div className="bg-[#FCF9F4] p-4 rounded-2xl border border-[#DFCEB8] shadow-premium-sm flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-[#6E5A4B] block uppercase tracking-wide leading-tight">Booking Hari Ini</span>
            <span className="text-lg font-extrabold text-[#141414] block font-mono leading-tight mt-0.5">
              {scheduledTodayBookings.length} Jadwal
            </span>
          </div>
        </div>
      </div>

      {/* SECTION 1: LIVE CHAIR STATUS CARDS (2 cols portrait, 3 cols landscape) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold uppercase tracking-widest text-[#4A3323] flex items-center gap-2">
            <Scissors className="w-4 h-4 text-[#6F4E37]" />
            Status Kursi Kapster (Live)
          </h3>
          {!isOnline && (
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
              Mode Lokal (Offline)
            </span>
          )}
        </div>

        {chairCards.length === 0 ? (
          <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl p-10 text-center space-y-2">
            <Scissors className="w-8 h-8 text-[#6F4E37] mx-auto opacity-70" />
            <p className="text-base font-bold text-[#141414]">Belum Ada Kapster Aktif</p>
            <p className="text-base text-[#6E5A4B]">
              Tambahkan kapster di menu Manajemen Staf &amp; Kapster untuk mengaktifkan papan kursi.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 @[840px]:grid-cols-3 gap-4">
            {chairCards.map((chair, idx) => {
              const isBusy = chair.state === 'busy_walkin' || chair.state === 'busy_booking';
              const isBreak = chair.state === 'break';

              return (
                <div
                  key={chair.therapist.id}
                  className={`bg-[#FCF9F4] rounded-2xl p-5 border shadow-premium-sm flex flex-col justify-between gap-4 transition-all ${
                    isBusy
                      ? 'border-[#6F4E37] ring-1 ring-[#6F4E37]/20'
                      : isBreak
                      ? 'border-[#DFCEB8] opacity-85'
                      : 'border-emerald-300'
                  }`}
                >
                  {/* Chair Top Header — stacked cleanly so kapster name never squeezes against status badge */}
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center font-extrabold text-sm shrink-0 ${
                          isBusy
                            ? 'bg-[#6F4E37] text-[#FCF9F4]'
                            : isBreak
                            ? 'bg-[#EAE0D2] text-[#7A6758]'
                            : 'bg-emerald-600 text-white'
                        }`}
                      >
                        K{idx + 1}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-base font-extrabold text-[#141414] truncate">{chair.therapist.nama}</p>
                        <p className="text-xs font-semibold text-[#6E5A4B]">Kursi #{idx + 1} • Kapster</p>
                      </div>
                    </div>

                    <div>
                      <span
                        className={`inline-flex items-center text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${
                          chair.state === 'busy_walkin'
                            ? 'bg-[#F5EDE2] text-[#6F4E37] border-[#6F4E37]/40'
                            : chair.state === 'busy_booking'
                            ? 'bg-amber-50 text-amber-900 border-amber-300'
                            : isBreak
                            ? 'bg-[#EFE3D3] text-[#6E5A4B] border-[#DFCEB8]'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {chair.state === 'busy_walkin'
                          ? 'Sedang Cukur • Walk-in'
                          : chair.state === 'busy_booking'
                          ? 'Sedang Cukur • Booking'
                          : isBreak
                          ? 'Istirahat'
                          : '● Tersedia'}
                      </span>
                    </div>
                  </div>

                  {/* Chair Center Content */}
                  {chair.state === 'busy_walkin' && chair.activeWalkin ? (
                    <div className="bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-base font-extrabold text-[#141414] flex items-center gap-1.5 truncate">
                          <span className="px-2 py-0.5 rounded bg-[#6F4E37] text-[#FCF9F4] font-mono text-xs">
                            #{formatQueueCode(chair.activeWalkin.queue_number)}
                          </span>
                          <span className="truncate">{getDisplayName(chair.activeWalkin)}</span>
                        </span>
                        <span className="text-xs font-bold font-mono text-[#6F4E37] flex items-center gap-1 shrink-0">
                          <Clock className="w-3.5 h-3.5" />
                          {formatElapsedMinutes(chair.activeWalkin.started_at, nowMs)}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[#6E5A4B] truncate">
                        Layanan: {getServiceName(chair.activeWalkin.service_id, chair.activeWalkin.service_name)}
                      </p>
                      {chair.activeWalkin.notes && (
                        <p className="text-sm italic text-[#7A6758] truncate">
                          &quot;{chair.activeWalkin.notes}&quot;
                        </p>
                      )}
                    </div>
                  ) : chair.state === 'busy_booking' && chair.activeBooking ? (
                    <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-base font-extrabold text-[#141414] truncate">
                          {chair.activeBooking.patientName}
                        </span>
                        <span className="text-xs font-bold font-mono text-amber-800 shrink-0">
                          {chair.activeBooking.startTime} WIB
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[#4A3B31] truncate">
                        Layanan: {chair.activeBooking.label}
                      </p>
                    </div>
                  ) : isBreak ? (
                    <div className="bg-[#FAF5EE] border border-dashed border-[#DFCEB8] rounded-xl p-3.5 text-center text-sm font-semibold text-[#7A6758]">
                      Kapster sedang istirahat sementara.
                    </div>
                  ) : (
                    <div className="bg-emerald-50/50 border border-dashed border-emerald-200 rounded-xl p-3.5 text-center text-sm font-semibold text-emerald-800">
                      Kursi kosong — siap menerima tamu berikutnya.
                    </div>
                  )}

                  {/* Upcoming Booking Reminder Banner */}
                  {chair.nextScheduledBooking && (
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5">
                      <Calendar className="w-4 h-4 text-amber-700 shrink-0" />
                      <span className="truncate">
                        Booking Berikutnya: {chair.nextScheduledBooking.startTime} • {chair.nextScheduledBooking.patientName}
                      </span>
                    </div>
                  )}

                  {/* Chair Action Buttons */}
                  {!isReadOnly && (
                    <div className="flex items-center gap-2 pt-1">
                      {chair.state === 'busy_walkin' && chair.activeWalkin ? (
                        <>
                          <button
                            type="button"
                            onClick={() => onSettleWalkin(chair.activeWalkin!)}
                            className="flex-1 min-h-[44px] py-2.5 px-3 bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] rounded-xl font-bold text-sm flex items-center justify-center gap-1.5 transition-all shadow-premium-sm cursor-pointer"
                          >
                            Selesai &amp; Bayar POS
                            <ArrowRight className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label="Kembalikan ke daftar menunggu"
                            title="Kembalikan ke daftar menunggu"
                            disabled={actionLoadingId === chair.activeWalkin.id}
                            onClick={() =>
                              runAction(chair.activeWalkin!.id, () =>
                                onReturnWalkinToWaiting(chair.activeWalkin!)
                              )
                            }
                            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-[#F5EDE2] text-[#4A3323] border border-[#DFCEB8] hover:bg-[#E8D8C3] rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        </>
                      ) : chair.state === 'busy_booking' && chair.activeBooking ? (
                        <button
                          type="button"
                          onClick={() => onSettleAppointment(chair.activeBooking!)}
                          className="flex-1 min-h-[44px] py-2.5 px-3 bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] rounded-xl font-bold text-sm flex items-center justify-center gap-1.5 transition-all shadow-premium-sm cursor-pointer"
                        >
                          Selesai &amp; Bayar POS
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      ) : isBreak ? (
                        <button
                          type="button"
                          onClick={() => toggleChairBreak(chair.therapist.id)}
                          className="flex-1 min-h-[44px] py-2.5 px-3 bg-[#F5EDE2] text-[#4A3323] border border-[#DFCEB8] hover:bg-[#E8D8C3] rounded-xl font-bold text-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                        >
                          <Play className="w-4 h-4" />
                          Aktifkan Kursi
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={!chair.nextEligibleWalkin || actionLoadingId !== null}
                            onClick={() => {
                              if (!chair.nextEligibleWalkin) return;
                              runAction(chair.nextEligibleWalkin.id, () =>
                                onStartWalkinChair(chair.nextEligibleWalkin!, chair.therapist.id)
                              );
                            }}
                            className={`flex-1 min-h-[44px] py-2.5 px-3 rounded-xl font-bold text-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                              chair.nextEligibleWalkin
                                ? 'bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] shadow-premium-sm'
                                : 'bg-[#EDE3D5] text-[#9C8B7A] border border-[#DFCEB8] cursor-not-allowed'
                            }`}
                          >
                            <UserCheck className="w-4 h-4" />
                            {chair.nextEligibleWalkin
                              ? `Panggil #${formatQueueCode(chair.nextEligibleWalkin.queue_number)}`
                              : 'Antrean Kosong'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Set istirahat kursi ${chair.therapist.nama}`}
                            title="Set istirahat sementara"
                            onClick={() => toggleChairBreak(chair.therapist.id)}
                            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-[#FAF5EE] text-[#6E5A4B] border border-[#DFCEB8] hover:bg-[#F5EDE2] hover:text-[#141414] rounded-xl transition-colors cursor-pointer"
                          >
                            <Coffee className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION 2: LIVE QUEUE LIST & TODAY'S BOOKING CHECK-IN */}
      <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl shadow-premium-sm overflow-hidden">
        {/* Tabs */}
        <div className="flex border-b border-[#DFCEB8] bg-[#FAF5EE] px-4 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveListTab('waiting')}
            className={`px-4 min-h-[48px] py-3 text-sm font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
              activeListTab === 'waiting'
                ? 'border-[#6F4E37] text-[#6F4E37]'
                : 'border-transparent text-[#6E5A4B] hover:text-[#141414]'
            }`}
          >
            <span>Menunggu Walk-in</span>
            <span
              className={`text-xs px-2 py-0.5 rounded-md font-mono font-bold ${
                waitingWalkins.length > 0 ? 'bg-[#6F4E37] text-[#FCF9F4]' : 'bg-[#EFE3D3] text-[#6E5A4B]'
              }`}
            >
              {waitingWalkins.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveListTab('booking')}
            className={`px-4 min-h-[48px] py-3 text-sm font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
              activeListTab === 'booking'
                ? 'border-[#6F4E37] text-[#6F4E37]'
                : 'border-transparent text-[#6E5A4B] hover:text-[#141414]'
            }`}
          >
            <span>Booking Hari Ini (Check-in)</span>
            <span
              className={`text-xs px-2 py-0.5 rounded-md font-mono font-bold ${
                scheduledTodayBookings.length > 0 ? 'bg-amber-600 text-white' : 'bg-[#EFE3D3] text-[#6E5A4B]'
              }`}
            >
              {scheduledTodayBookings.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveListTab('history')}
            className={`px-4 min-h-[48px] py-3 text-sm font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
              activeListTab === 'history'
                ? 'border-[#6F4E37] text-[#6F4E37]'
                : 'border-transparent text-[#6E5A4B] hover:text-[#141414]'
            }`}
          >
            <span>Riwayat Hari Ini</span>
            <span className="text-xs px-2 py-0.5 rounded-md font-mono font-bold bg-[#EFE3D3] text-[#6E5A4B]">
              {historyWalkins.length}
            </span>
          </button>
        </div>

        {/* Tab 1: Waiting Walk-in List */}
        {activeListTab === 'waiting' && (
          <div className="p-4 sm:p-5">
            {waitingWalkins.length === 0 ? (
              <div className="py-12 text-center bg-[#FAF5EE] border border-dashed border-[#DFCEB8] rounded-2xl space-y-2">
                <Users className="w-8 h-8 text-[#6F4E37] mx-auto opacity-60" />
                <p className="text-base font-bold text-[#141414]">Belum Ada Antrean Menunggu</p>
                <p className="text-base text-[#6E5A4B]">
                  Klik tombol <strong>Tambah Antrean</strong> saat tamu walk-in datang.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {waitingWalkins.map((item, index) => {
                  const waitMins = estimateWaitMins(index);
                  const preferredChairFree = item.preferred_therapist_id
                    ? availableChairs.find((c) => c.therapist.id === item.preferred_therapist_id)
                    : null;
                  const createdLabel = new Date(item.created_at).toLocaleTimeString('id-ID', {
                    timeZone: 'Asia/Jakarta',
                    hour: '2-digit',
                    minute: '2-digit'
                  });

                  return (
                    <div
                      key={item.id}
                      className="p-4 rounded-2xl bg-[#FAF5EE] border border-[#DFCEB8] flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className="w-12 h-12 rounded-xl bg-[#6F4E37] text-[#FCF9F4] flex flex-col items-center justify-center shrink-0 shadow-premium-sm">
                          <span className="text-[10px] font-bold uppercase opacity-80 leading-none">No</span>
                          <span className="text-base font-extrabold font-mono leading-tight">
                            {formatQueueCode(item.queue_number)}
                          </span>
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-base font-bold text-[#141414]">{getDisplayName(item)}</span>
                            <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#F5EDE2] text-[#6F4E37] border border-[#DFCEB8]">
                              Walk-in
                            </span>
                            <span className="text-xs font-semibold font-mono text-[#7A6758]">
                              Masuk {createdLabel} WIB
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold text-[#6E5A4B]">
                            <span>
                              Kapster:{' '}
                              <strong className="text-[#4A3323]">
                                {getTherapistName(item.preferred_therapist_id, item.preferred_therapist_name)}
                              </strong>
                            </span>
                            <span>•</span>
                            <span>{getServiceName(item.service_id, item.service_name)}</span>
                            <span>•</span>
                            <span className="text-[#6F4E37] font-mono">
                              {waitMins === 0 ? 'Siap naik kursi' : `Est. ~${waitMins} mnt`}
                            </span>
                          </div>
                          {item.notes && (
                            <p className="text-sm italic text-[#7A6758]">&quot;{item.notes}&quot;</p>
                          )}
                        </div>
                      </div>

                      {!isReadOnly && (
                        <div className="flex items-center gap-2 flex-wrap justify-end shrink-0">
                          {assigningItemId === item.id ? (
                            <div className="flex items-center gap-2 flex-wrap bg-[#FCF9F4] border border-[#6F4E37] rounded-xl p-2">
                              {availableChairs.map((c) => (
                                <button
                                  key={c.therapist.id}
                                  type="button"
                                  onClick={() => {
                                    setAssigningItemId(null);
                                    runAction(item.id, () => onStartWalkinChair(item, c.therapist.id));
                                  }}
                                  className="min-h-[44px] px-3.5 py-2 rounded-lg bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] text-sm font-bold cursor-pointer"
                                >
                                  {c.therapist.nama}
                                </button>
                              ))}
                              <button
                                type="button"
                                aria-label="Batal pilih kursi"
                                onClick={() => setAssigningItemId(null)}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#6E5A4B] hover:text-[#141414] hover:bg-[#F5EDE2] cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={availableChairs.length === 0 || actionLoadingId !== null}
                              onClick={() => {
                                if (preferredChairFree) {
                                  runAction(item.id, () =>
                                    onStartWalkinChair(item, preferredChairFree.therapist.id)
                                  );
                                } else if (availableChairs.length === 1) {
                                  runAction(item.id, () =>
                                    onStartWalkinChair(item, availableChairs[0].therapist.id)
                                  );
                                } else {
                                  setAssigningItemId(item.id);
                                }
                              }}
                              className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                                availableChairs.length > 0
                                  ? 'bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] shadow-premium-sm'
                                  : 'bg-[#EDE3D5] text-[#9C8B7A] border border-[#DFCEB8] cursor-not-allowed'
                              }`}
                            >
                              <UserCheck className="w-4 h-4" />
                              {preferredChairFree
                                ? `Naik Kursi ${preferredChairFree.therapist.nama}`
                                : availableChairs.length === 1
                                ? `Naik Kursi ${availableChairs[0].therapist.nama}`
                                : availableChairs.length > 1
                                ? 'Pilih Kursi'
                                : 'Semua Kursi Penuh'}
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={actionLoadingId !== null}
                            onClick={() => {
                              if (window.confirm(`Batalkan antrean #${formatQueueCode(item.queue_number)} (${getDisplayName(item)})?`)) {
                                runAction(item.id, () => onCancelWalkin(item.id));
                              }
                            }}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl text-sm font-bold bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 transition-colors cursor-pointer flex items-center gap-1.5"
                          >
                            <Ban className="w-4 h-4" />
                            Batal
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Today's Scheduled Bookings Check-in */}
        {activeListTab === 'booking' && (
          <div className="p-4 sm:p-5">
            {scheduledTodayBookings.length === 0 ? (
              <div className="py-12 text-center bg-[#FAF5EE] border border-dashed border-[#DFCEB8] rounded-2xl space-y-2">
                <Calendar className="w-8 h-8 text-[#6F4E37] mx-auto opacity-60" />
                <p className="text-base font-bold text-[#141414]">Tidak Ada Booking Terjadwal Hari Ini</p>
                <p className="text-base text-[#6E5A4B]">
                  Reservasi baru yang dibuat di menu Matriks Jadwal Kapster akan otomatis muncul di sini.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {scheduledTodayBookings.map((app) => {
                  const kapsterChair = chairCards.find((c) => c.therapist.id === app.therapist_id);
                  const isKapsterBusy =
                    kapsterChair && (kapsterChair.state === 'busy_walkin' || kapsterChair.state === 'busy_booking');

                  return (
                    <div
                      key={app.id}
                      className="p-4 rounded-2xl bg-[#FAF5EE] border border-[#DFCEB8] flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className="px-3.5 py-2 rounded-xl bg-amber-100 border border-amber-300 text-amber-900 font-mono font-extrabold text-sm shrink-0">
                          {app.startTime}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-base font-bold text-[#141414]">{app.patientName}</span>
                            <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200">
                              Booking
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-[#6E5A4B]">
                            Kapster: <strong className="text-[#4A3323]">{app.therapistName}</strong> • {app.label}
                          </p>
                        </div>
                      </div>

                      {!isReadOnly && (
                        <div className="flex items-center gap-2 justify-end shrink-0">
                          <button
                            type="button"
                            disabled={Boolean(isKapsterBusy) || actionLoadingId !== null}
                            onClick={() => runAction(app.id, () => onCheckInAppointment(app))}
                            className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                              isKapsterBusy
                                ? 'bg-[#EDE3D5] text-[#9C8B7A] border border-[#DFCEB8] cursor-not-allowed'
                                : 'bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] shadow-premium-sm'
                            }`}
                          >
                            <UserCheck className="w-4 h-4" />
                            {isKapsterBusy ? `Kursi ${app.therapistName} Dipakai` : 'Check-in / Naik Kursi'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Today's Completed / Cancelled Walk-in History */}
        {activeListTab === 'history' && (
          <div className="p-4 sm:p-5">
            {historyWalkins.length === 0 ? (
              <div className="py-12 text-center bg-[#FAF5EE] border border-dashed border-[#DFCEB8] rounded-2xl">
                <p className="text-base font-semibold text-[#6E5A4B]">
                  Belum ada riwayat antrean walk-in yang selesai atau dibatalkan hari ini.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-base">
                  <thead>
                    <tr className="bg-[#FAF5EE] border-b border-[#DFCEB8] text-[#6E5A4B]">
                      <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider">No</th>
                      <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider">Tamu</th>
                      <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider">Kapster</th>
                      <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider">Layanan</th>
                      <th className="py-3.5 px-4 text-xs font-bold uppercase tracking-wider text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DFCEB8]/60">
                    {historyWalkins.map((item) => (
                      <tr key={item.id} className="hover:bg-[#FAF5EE]">
                        <td className="py-3.5 px-4 font-mono font-bold text-[#4A3323]">
                          #{formatQueueCode(item.queue_number)}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-[#141414]">{getDisplayName(item)}</td>
                        <td className="py-3.5 px-4 font-semibold text-[#4A3B31]">
                          {getTherapistName(
                            item.assigned_therapist_id || item.preferred_therapist_id,
                            item.assigned_therapist_name || item.preferred_therapist_name
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-normal text-[#6E5A4B]">
                          {getServiceName(item.service_id, item.service_name)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <span
                            className={`inline-flex px-2.5 py-1 rounded-md text-xs font-bold uppercase border ${
                              item.status === 'Done'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-red-50 text-red-700 border-red-200'
                            }`}
                          >
                            {item.status === 'Done' ? 'Selesai' : 'Dibatalkan'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Slide-Over Drawer: Tambah Antrean Walk-in */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
            onClick={() => setIsDrawerOpen(false)}
          />

          <div className="relative w-full md:max-w-[520px] h-full bg-[#FCF9F4] shadow-premium-lg flex flex-col border-l border-[#DFCEB8] z-10 rounded-t-3xl md:rounded-t-none md:rounded-l-3xl overflow-hidden">
            {/* Drawer Header */}
            <div className="px-6 sm:px-8 py-5 border-b border-[#DFCEB8] flex justify-between items-center bg-[#FAF5EE]">
              <div className="flex items-center gap-2.5">
                <span className="px-2.5 py-1 rounded-lg bg-[#6F4E37] text-[#FCF9F4] font-mono text-sm font-extrabold">
                  #{formatQueueCode(nextQueueNumber)}
                </span>
                <h3 className="text-lg font-bold text-[#141414] font-display">Tambah Antrean Walk-in</h3>
              </div>
              <button
                type="button"
                aria-label="Tutup form antrean"
                onClick={() => setIsDrawerOpen(false)}
                className="text-[#6E5A4B] hover:text-[#141414] min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-[#E8D8C3] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitWalkin} className="flex-grow flex flex-col justify-between overflow-hidden">
              <div className="px-6 sm:px-8 py-6 overflow-y-auto space-y-5 flex-1 text-base">
                {formError && (
                  <div className="bg-red-50 border border-red-200 p-3.5 rounded-xl text-red-700 font-bold text-sm flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                {/* Nama Panggilan Tamu */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase text-[#4A3323] tracking-wider">
                    Nama Panggilan Tamu (Opsional)
                  </label>
                  <input
                    type="text"
                    value={guestNameInput}
                    onChange={(e) => setGuestNameInput(e.target.value)}
                    placeholder={`Contoh: Mas Budi (kosong = Walk-in #${formatQueueCode(nextQueueNumber)})`}
                    className="w-full min-h-[48px] px-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base font-medium text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37]"
                  />
                </div>

                {/* Member Terdaftar (Opsional) */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase text-[#4A3323] tracking-wider">
                    Tautkan Member (Opsional)
                  </label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="w-full min-h-[48px] px-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base font-medium text-[#141414] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37]"
                  >
                    <option value={WALKIN_GUEST_ID}>Walk-in Customer/Guest (Non-Member)</option>
                    {customers
                      .filter((c) => c.id !== WALKIN_GUEST_ID)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.phone} - {c.tier})
                        </option>
                      ))}
                  </select>
                </div>

                {/* Pilihan Kapster */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase text-[#4A3323] tracking-wider">
                    Pilihan Kapster
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setPreferredTherapistId('')}
                      className={`min-h-[56px] p-3.5 border rounded-xl text-left cursor-pointer transition-all ${
                        preferredTherapistId === ''
                          ? 'border-[#6F4E37] bg-[#6F4E37] text-[#FCF9F4] font-bold shadow-premium-sm'
                          : 'border-[#DFCEB8] bg-[#FAF5EE] text-[#4A3323] hover:bg-[#F5EDE2] font-semibold'
                      }`}
                    >
                      <span className="block text-sm">Bebas / Siapa Saja</span>
                      <span className="text-xs opacity-80 block mt-0.5">Kursi kosong tercepat</span>
                    </button>
                    {activeTherapists.map((t) => (
                      <button
                        type="button"
                        key={t.id}
                        onClick={() => setPreferredTherapistId(t.id)}
                        className={`min-h-[56px] p-3.5 border rounded-xl text-left cursor-pointer transition-all ${
                          preferredTherapistId === t.id
                            ? 'border-[#6F4E37] bg-[#6F4E37] text-[#FCF9F4] font-bold shadow-premium-sm'
                            : 'border-[#DFCEB8] bg-[#FAF5EE] text-[#4A3323] hover:bg-[#F5EDE2] font-semibold'
                        }`}
                      >
                        <span className="block text-sm truncate">{t.nama}</span>
                        <span className="text-xs opacity-80 block mt-0.5">Request Kapster</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Layanan Opsional */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase text-[#4A3323] tracking-wider">
                    Rencana Layanan (Opsional)
                  </label>
                  <select
                    value={selectedServiceId}
                    onChange={(e) => setSelectedServiceId(e.target.value)}
                    className="w-full min-h-[48px] px-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base font-medium text-[#141414] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37]"
                  >
                    <option value="">-- Belum ditentukan (Pilih di POS nanti) --</option>
                    {treatments
                      .filter((t) => t.is_active !== false && t.item_type !== 'retail')
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.nama_layanan} (Rp {t.harga_jual.toLocaleString('id-ID')})
                        </option>
                      ))}
                  </select>
                </div>

                {/* Catatan */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase text-[#4A3323] tracking-wider">
                    Catatan Singkat (Opsional)
                  </label>
                  <textarea
                    rows={3}
                    value={notesInput}
                    onChange={(e) => setNotesInput(e.target.value)}
                    placeholder="Contoh: Minta potong tipis samping / low fade..."
                    className="w-full px-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] resize-none"
                  />
                </div>
              </div>

              {/* Drawer Footer */}
              <div className="px-6 sm:px-8 py-5 border-t border-[#DFCEB8] bg-[#FAF5EE] flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-sm text-[#4A3323] bg-[#F5EDE2] border border-[#DFCEB8] hover:bg-[#E8D8C3] transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-sm text-[#FCF9F4] bg-[#6F4E37] hover:bg-[#583C29] shadow-premium-sm transition-all cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Masukkan ke Antrean'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
