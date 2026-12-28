import React, { useState, useMemo } from 'react';
import { 
  ChevronLeft, 
  ChevronRight, 
  Calendar, 
  AlertTriangle, 
  Users, 
  Plus,
  Info,
  X,
  Scissors,
  CheckCircle
} from 'lucide-react';
import { Appointment, Customer, Treatment, Therapist } from '../types';

interface AppointmentsViewProps {
  appointments: Appointment[];
  onAddAppointment?: (app: Appointment) => Promise<void> | void;
  onSettleAppointment?: (app: Appointment) => void;
  onCancelAppointment?: (appId: string) => void;
  customers?: Customer[];
  treatments?: Treatment[];
  /** Kapster list sourced from `therapists` DB table — NOT users table */
  therapistList?: Therapist[];
  userRole?: string;
}

// Default seed kapsters for offline/demo mode (replaced by DB data in production)
const DEFAULT_THERAPISTS: Therapist[] = [];

function getJakartaDateStr(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

function shiftDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays, 12, 0, 0));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function getAppointmentDateStr(app: Appointment, fallbackDateStr: string): string {
  if (!app.appointment_ts) return fallbackDateStr;
  const parsed = new Date(app.appointment_ts);
  if (Number.isNaN(parsed.getTime())) return fallbackDateStr;
  return getJakartaDateStr(parsed);
}

function formatDateBadge(dateStr: string, todayStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }).format(dt);

  if (dateStr === todayStr) return `Hari ini, ${formatted}`;
  if (dateStr === shiftDateStr(todayStr, 1)) return `Besok, ${formatted}`;
  if (dateStr === shiftDateStr(todayStr, -1)) return `Kemarin, ${formatted}`;
  return formatted;
}

function formatShortDay(dateStr: string): { weekday: string; dayNum: string; monthShort: string } {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  const weekday = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', weekday: 'short' }).format(dt);
  const monthShort = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', month: 'short' }).format(dt);
  return { weekday, dayNum: String(d), monthShort };
}

function getWeekDateStrs(anchorDateStr: string): string[] {
  const [y, m, d] = anchorDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  const dayOfWeek = dt.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const mondayStr = shiftDateStr(anchorDateStr, offsetToMonday);
  return Array.from({ length: 7 }, (_, i) => shiftDateStr(mondayStr, i));
}

function formatWeekRangeLabel(weekDates: string[]): string {
  if (weekDates.length < 7) return '';
  const start = formatShortDay(weekDates[0]);
  const end = formatShortDay(weekDates[6]);
  const endYear = weekDates[6].slice(0, 4);
  return `${start.dayNum} ${start.monthShort} – ${end.dayNum} ${end.monthShort} ${endYear}`;
}

// Soft warm-cream barbershop category colors for light cards
const getPastelColor = (category: string) => {
  const cat = category ? category.toLowerCase() : '';
  if (cat.includes('potong') || cat.includes('hair')) {
    return {
      bg: 'bg-[#F5EDE2]',
      border: 'border-[#DFCEB8]',
      borderLeft: 'border-l-[#6F4E37]',
      text: 'text-[#6F4E37]',
      badge: 'bg-[#6F4E37] text-[#FCF9F4] border-[#6F4E37]'
    };
  } else if (cat.includes('cukur') || cat.includes('jenggot') || cat.includes('massage') || cat.includes('reflexology')) {
    return {
      bg: 'bg-[#FBF6EE]',
      border: 'border-[#DFCEB8]',
      borderLeft: 'border-l-[#8B6347]',
      text: 'text-[#6F4E37]',
      badge: 'bg-[#F5EDE2] text-[#4A3323] border-[#DFCEB8]'
    };
  } else if (cat.includes('warna') || cat.includes('keramas') || cat.includes('care')) {
    return {
      bg: 'bg-[#F3ECE4]',
      border: 'border-[#D9C6B0]',
      borderLeft: 'border-l-[#4A3323]',
      text: 'text-[#4A3323]',
      badge: 'bg-[#EFE3D3] text-[#4A3323] border-[#DFCEB8]'
    };
  } else {
    return {
      bg: 'bg-[#FAF5EE]',
      border: 'border-[#DFCEB8]',
      borderLeft: 'border-l-[#6F4E37]',
      text: 'text-[#6F4E37]',
      badge: 'bg-[#F5EDE2] text-[#4A3323] border-[#DFCEB8]'
    };
  }
};

export default function AppointmentsView({ 
  appointments, 
  onAddAppointment, 
  onSettleAppointment,
  onCancelAppointment,
  customers = [], 
  treatments = [],
  therapistList,
  userRole
}: AppointmentsViewProps) {
  const todayStr = useMemo(() => getJakartaDateStr(), []);
  const [selectedDateStr, setSelectedDateStr] = useState<string>(() => getJakartaDateStr());
  const [viewMode, setViewMode] = useState<'Hari' | 'Minggu'>('Hari');
  const [activeTooltip, setActiveTooltip] = useState<string | null>(null); 
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [selectedAppIdForAction, setSelectedAppIdForAction] = useState<string | null>(null);
  const [isSavingBooking, setIsSavingBooking] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);

  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' ? window.innerWidth < 768 : false);
  const [selectedTherapistId, setSelectedTherapistId] = useState<string>('ALL');

  const weekDates = useMemo(() => getWeekDateStrs(selectedDateStr), [selectedDateStr]);
  const headerDateLabel = useMemo(
    () => (viewMode === 'Minggu' ? formatWeekRangeLabel(weekDates) : formatDateBadge(selectedDateStr, todayStr)),
    [viewMode, weekDates, selectedDateStr, todayStr]
  );

  const handleStepDate = (direction: -1 | 1) => {
    const stepDays = viewMode === 'Minggu' ? 7 * direction : direction;
    setSelectedDateStr((prev) => shiftDateStr(prev, stepDays));
  };

  React.useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Resolve active kapster list: prefer prop from DB, fall back to defaults
  const activeTherapists = useMemo(() => {
    const list = therapistList && therapistList.length > 0 ? therapistList : DEFAULT_THERAPISTS;
    return list.filter(t => t.is_active);
  }, [therapistList]);

  // Form Booking States (default customer to Walk-in Customer/Guest for fast barbershop booking)
  const WALKIN_CUSTOMER_ID = '00000000-0000-0000-0000-000000000000';
  const [formData, setFormData] = useState({
    customerId: WALKIN_CUSTOMER_ID,
    customerName: '',
    therapistId: '',
    therapistName: '',
    bookingDate: getJakartaDateStr(),
    timeSlot: '11:00',
    treatmentId: '',
    notes: ''
  });

  // Auto-select first active kapster when drawer opens if none selected yet
  React.useEffect(() => {
    if (isDrawerOpen && !formData.therapistId && activeTherapists.length > 0) {
      setFormData(prev => ({
        ...prev,
        therapistId: activeTherapists[0].id,
        therapistName: activeTherapists[0].nama
      }));
    }
  }, [isDrawerOpen, formData.therapistId, activeTherapists]);

  const activeTreatments = useMemo(() => {
    return (treatments || []).filter((t) => t.is_active !== false && t.item_type !== 'retail');
  }, [treatments]);

  const getTherapistDisplayName = (t: Therapist) => `${t.nama}`;

  const hours = [
    '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00'
  ];

  const allMappedAppointments = useMemo(() => {
    return appointments.map((app, index) => {
      const hourIndex = hours.indexOf(app.startTime);
      const calculatedTop = hourIndex !== -1 ? (hourIndex * 80) + 40 : 400 + (index * 60);

      let durationInMins = 30;
      if (app.startTime && app.endTime) {
        const [sh, sm] = app.startTime.split(':').map(Number);
        const [eh, em] = app.endTime.split(':').map(Number);
        durationInMins = (eh * 60 + em) - (sh * 60 + sm);
        if (durationInMins <= 0) durationInMins = 30;
      }

      const treatment = treatments.find(t => t.id === app.service_id);
      const category = treatment?.kategori || '';
      const dateStr = getAppointmentDateStr(app, todayStr);

      return {
        id: app.id || `custom-${index}`,
        dateStr,
        customerName: app.patientName,
        therapistId: app.therapist_id,
        therapistName: app.therapistName,
        treatmentName: app.label,
        timeSlot: app.startTime,
        endTime: app.endTime,
        duration: durationInMins,
        top: calculatedTop,
        height: 64,
        status: app.status || 'Scheduled',
        isConflict: app.isConflict || false,
        isDashed: app.dashed || false,
        category: category
      };
    });
  }, [appointments, treatments, todayStr]);

  const dynamicAppointments = useMemo(
    () => allMappedAppointments.filter((app) => app.dateStr === selectedDateStr),
    [allMappedAppointments, selectedDateStr]
  );

  const conflictDetection = useMemo(() => {
    const selectedSlot = formData.timeSlot;
    const selectedTherapist = formData.therapistId;
    const targetDate = formData.bookingDate || selectedDateStr;

    if (!selectedSlot || !selectedTherapist) {
      return { isConflict: false, reason: '' };
    }

    const timeToMins = (t: string) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };

    const targetStart = timeToMins(selectedSlot);
    const selectedTreatment = activeTreatments.find(t => t.id === formData.treatmentId) as (Treatment & { duration?: number }) | undefined;
    const duration = selectedTreatment?.duration || 30;
    const targetEnd = targetStart + duration;

    for (const app of allMappedAppointments) {
      if (app.dateStr !== targetDate) continue;
      if (app.status === 'Cancelled' || app.status === 'Done') continue;
      if (app.therapistId === selectedTherapist) {
        const appStart = timeToMins(app.timeSlot);
        const appEnd = appStart + app.duration;

        if (targetStart < appEnd && targetEnd > appStart) {
          const tName = activeTherapists.find(t => t.id === selectedTherapist)?.nama ?? selectedTherapist;
          return { 
            isConflict: true, 
            reason: `Kapster ${tName} sudah memiliki agenda "${app.treatmentName}" untuk ${app.customerName} pada jam ${app.timeSlot} (${app.duration} menit).` 
          };
        }
      }
    }

    return { isConflict: false, reason: '' };
  }, [formData, allMappedAppointments, selectedDateStr, activeTherapists, activeTreatments]);

  const missingBookingFields = useMemo(() => {
    const missing: string[] = [];
    if (!formData.customerId && !formData.customerName.trim()) missing.push('Pelanggan / Walk-In Guest');
    if (!formData.therapistId) missing.push('Kapster');
    if (!formData.treatmentId) missing.push('Jenis Layanan');
    return missing;
  }, [formData.customerId, formData.customerName, formData.therapistId, formData.treatmentId]);

  const isSubmitDisabled =
    isSavingBooking ||
    userRole === 'Terapis' ||
    conflictDetection.isConflict ||
    missingBookingFields.length > 0;

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitDisabled) return;

    let clientName = formData.customerName.trim();
    if (formData.customerId) {
      const found = customers.find(c => c.id === formData.customerId);
      if (found) clientName = found.name;
    }

    const selectedTreatment = activeTreatments.find(t => t.id === formData.treatmentId) as (Treatment & { duration?: number }) | undefined;
    const selectedTherapist = activeTherapists.find(t => t.id === formData.therapistId);
    const treatmentName = selectedTreatment ? selectedTreatment.nama_layanan : 'Potong Rambut Klasik';
    const duration = selectedTreatment?.duration || 30;
    const serviceId = selectedTreatment?.id || '00000000-0000-0000-0000-000000000000';
    const customerId = formData.customerId || '00000000-0000-0000-0000-000000000000';

    const [h, m] = formData.timeSlot.split(':').map(Number);
    const totalMinutes = h * 60 + m + duration;
    const endH = Math.floor(totalMinutes / 60);
    const endM = totalMinutes % 60;
    const endStr = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;

    const bookingDate = formData.bookingDate || selectedDateStr || todayStr;
    const newApp: Appointment = {
      id: crypto.randomUUID(),
      customer_id: customerId,
      therapist_id: formData.therapistId,
      therapistName: formData.therapistName || selectedTherapist?.nama || 'Kapster',
      service_id: serviceId,
      patientName: clientName || 'Walk-In Guest',
      startTime: formData.timeSlot,
      endTime: endStr,
      label: treatmentName,
      status: 'Scheduled',
      notes: formData.notes,
      appointment_ts: `${bookingDate}T${formData.timeSlot}:00+07:00`
    };

    try {
      setIsSavingBooking(true);
      setBookingError(null);
      if (onAddAppointment) {
        await onAddAppointment(newApp);
      }

      setSelectedDateStr(bookingDate);
      setIsDrawerOpen(false);
      const defaultTherapist = activeTherapists[0];
      setFormData({
        customerId: WALKIN_CUSTOMER_ID,
        customerName: '',
        therapistId: defaultTherapist?.id ?? '',
        therapistName: defaultTherapist?.nama ?? '',
        bookingDate,
        timeSlot: '13:00',
        treatmentId: '',
        notes: ''
      });
    } catch (err: any) {
      console.error('Failed to save booking:', err);
      setBookingError(err?.message || 'Gagal menyimpan reservasi booking.');
    } finally {
      setIsSavingBooking(false);
    }
  };

  return (
    <div className="space-y-6 font-sans" id="appointments-view">
      {/* Controls Bar & Header */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4 bg-[#FCF9F4] rounded-2xl p-5 shadow-premium-sm border border-[#DFCEB8]">
        <div>
          <h2 className="text-xl font-bold text-[#141414] tracking-tight font-display">Matriks Jadwal Kapster</h2>
          <p className="text-base text-[#6E5A4B] font-normal mt-0.5">Atur jadwal cukur pelanggan, slot kursi kapster, dan cegah bentrok reservasi.</p>
        </div>

        <div className="flex flex-wrap gap-2.5 items-center justify-between lg:justify-end">
          <div className="flex items-center gap-1 bg-[#FAF5EE] px-1.5 py-1 rounded-xl border border-[#DFCEB8]">
            <button
              type="button"
              onClick={() => handleStepDate(-1)}
              aria-label={viewMode === 'Minggu' ? 'Minggu sebelumnya' : 'Hari sebelumnya'}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-[#E8D8C3] rounded-lg transition-colors cursor-pointer text-[#6E5A4B]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="relative flex items-center">
              <span className="font-bold text-sm text-[#141414] px-2 font-mono whitespace-nowrap">
                {headerDateLabel}
              </span>
              <input
                type="date"
                aria-label="Pilih tanggal jadwal"
                value={selectedDateStr}
                onChange={(e) => {
                  if (e.target.value) setSelectedDateStr(e.target.value);
                }}
                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                title="Klik untuk pilih tanggal"
              />
            </div>
            <button
              type="button"
              onClick={() => handleStepDate(1)}
              aria-label={viewMode === 'Minggu' ? 'Minggu berikutnya' : 'Hari berikutnya'}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-[#E8D8C3] rounded-lg transition-colors cursor-pointer text-[#6E5A4B]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {selectedDateStr !== todayStr && (
            <button
              type="button"
              onClick={() => setSelectedDateStr(todayStr)}
              className="min-h-[44px] px-3.5 py-2 bg-[#F5EDE2] text-[#4A3323] border border-[#DFCEB8] hover:bg-[#E8D8C3] rounded-xl text-sm font-bold transition-colors cursor-pointer"
            >
              Hari Ini
            </button>
          )}

          <div className="flex gap-1 bg-[#EFE3D3] p-1 rounded-xl border border-[#DFCEB8]">
            <button 
              type="button"
              onClick={() => setViewMode('Hari')}
              className={`px-3.5 min-h-[44px] py-1.5 text-sm font-semibold rounded-lg transition-all cursor-pointer ${
                viewMode === 'Hari' 
                  ? 'bg-[#6F4E37] shadow-premium-sm text-[#FCF9F4] border border-[#6F4E37] font-bold' 
                  : 'text-[#6E5A4B] hover:text-[#141414]'
              }`}
            >
              Lanes Hari
            </button>
            <button 
              type="button"
              onClick={() => setViewMode('Minggu')}
              className={`px-3.5 min-h-[44px] py-1.5 text-sm font-semibold rounded-lg transition-all cursor-pointer ${
                viewMode === 'Minggu' 
                  ? 'bg-[#6F4E37] shadow-premium-sm text-[#FCF9F4] border border-[#6F4E37] font-bold' 
                  : 'text-[#6E5A4B] hover:text-[#141414]'
              }`}
            >
              Agenda Minggu
            </button>
          </div>

          <button 
            type="button"
            onClick={() => {
              setBookingError(null);
              setFormData(prev => ({ ...prev, bookingDate: selectedDateStr }));
              setIsDrawerOpen(true);
            }}
            className="min-h-[44px] bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] hover:shadow-premium-md transition-all font-bold px-4 py-2 rounded-xl flex items-center gap-2 text-sm shadow-premium-sm cursor-pointer ml-auto lg:ml-0"
          >
            <Plus className="w-4 h-4" />
            Booking Baru
          </button>
        </div>
      </div>

      {/* Bento Matrix Calendar Scheduling Card */}
      {activeTherapists.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-12 bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl shadow-premium-sm space-y-4 min-h-[400px]">
          <div className="w-16 h-16 rounded-full bg-[#F5EDE2] border border-[#DFCEB8] flex items-center justify-center animate-pulse">
            <Scissors className="w-6 h-6 text-[#6F4E37]" />
          </div>
          <div className="text-center max-w-md space-y-1.5">
            <h3 className="text-base font-bold text-[#141414]">Kapster Tidak Ditemukan</h3>
            <p className="text-base text-[#6E5A4B] leading-relaxed font-normal">
              Tidak ada kapster aktif yang terdaftar di database. Pastikan perangkat Anda terhubung ke internet atau tambahkan kapster di menu Manajemen Staf &amp; Kapster.
            </p>
          </div>
        </div>
      ) : viewMode === 'Minggu' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 @[1024px]:grid-cols-3 xl:grid-cols-4 gap-4">
          {weekDates.map((dayStr) => {
            const { weekday, dayNum, monthShort } = formatShortDay(dayStr);
            const isToday = dayStr === todayStr;
            const isSelected = dayStr === selectedDateStr;
            const dayApps = allMappedAppointments
              .filter((a) => a.dateStr === dayStr)
              .sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));

            return (
              <div
                key={dayStr}
                className={`bg-[#FCF9F4] border rounded-2xl p-4 shadow-premium-sm flex flex-col justify-between min-h-[220px] ${
                  isToday
                    ? 'border-[#6F4E37] ring-1 ring-[#6F4E37]/20'
                    : isSelected
                      ? 'border-[#8B6347]'
                      : 'border-[#DFCEB8]'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#DFCEB8]">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDateStr(dayStr);
                        setViewMode('Hari');
                      }}
                      className="text-left group cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B]">
                          {weekday}
                        </span>
                        {isToday && (
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#6F4E37] text-[#FCF9F4]">
                            Hari Ini
                          </span>
                        )}
                      </div>
                      <span className="text-base font-extrabold text-[#141414] group-hover:text-[#6F4E37] transition-colors font-mono">
                        {dayNum} {monthShort}
                      </span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold font-mono px-2 py-0.5 rounded-md bg-[#F5EDE2] text-[#4A3323] border border-[#DFCEB8]">
                        {dayApps.filter((a) => a.status !== 'Cancelled').length}
                      </span>
                      <button
                        type="button"
                        aria-label={`Tambah booking tanggal ${dayNum} ${monthShort}`}
                        onClick={() => {
                          setBookingError(null);
                          setFormData((prev) => ({ ...prev, bookingDate: dayStr }));
                          setIsDrawerOpen(true);
                        }}
                        className="min-w-[36px] min-h-[36px] rounded-lg bg-[#FAF5EE] border border-[#DFCEB8] text-[#6F4E37] hover:bg-[#6F4E37] hover:text-[#FCF9F4] flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {dayApps.length > 0 ? (
                    <div className="space-y-2">
                      {dayApps.map((app) => {
                        const catStyle = getPastelColor(app.category);
                        return (
                          <button
                            key={app.id}
                            type="button"
                            onClick={() => setSelectedAppIdForAction(app.id)}
                            className={`w-full text-left p-2.5 rounded-xl border border-l-[3px] transition-all hover:shadow-sm cursor-pointer ${catStyle.bg} ${catStyle.border} ${catStyle.borderLeft} ${
                              app.status === 'Cancelled' ? 'opacity-55 line-through' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold font-mono text-[#6F4E37]">
                                {app.timeSlot}{app.endTime ? ` – ${app.endTime}` : ''}
                              </span>
                              <span className="text-[11px] font-bold text-[#4A3323] truncate">
                                {app.therapistName}
                              </span>
                            </div>
                            <p className="text-sm font-bold text-[#141414] truncate mt-0.5">
                              {app.treatmentName}
                            </p>
                            <p className="text-xs font-medium text-[#6E5A4B] truncate">
                              {app.customerName}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-sm text-[#9C8B7A] py-6 text-center">
                      Belum ada jadwal
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : isMobile ? (
        <div className="space-y-4">
          {/* 1. Swiper Kapster Horizontal */}
          <div className="flex overflow-x-auto gap-2 p-3 bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl shadow-sm no-scrollbar scroll-smooth">
            <button 
              type="button"
              onClick={() => setSelectedTherapistId('ALL')}
              className={`min-h-[44px] px-4 py-2 text-sm font-bold rounded-xl transition-all flex-shrink-0 cursor-pointer ${
                selectedTherapistId === 'ALL' 
                  ? 'bg-[#6F4E37] text-[#FCF9F4] shadow-sm' 
                  : 'bg-[#FAF5EE] text-[#4A3323] border border-[#DFCEB8]'
              }`}
            >
              Semua Kapster
            </button>
            {activeTherapists.map(t => (
              <button 
                type="button"
                key={t.id}
                onClick={() => setSelectedTherapistId(t.id)}
                className={`min-h-[44px] px-4 py-2 text-sm font-bold rounded-xl transition-all flex-shrink-0 cursor-pointer ${
                  selectedTherapistId === t.id 
                    ? 'bg-[#6F4E37] text-[#FCF9F4] shadow-sm' 
                    : 'bg-[#FAF5EE] text-[#4A3323] border border-[#DFCEB8]'
                }`}
              >
                {t.nama}
              </button>
            ))}
          </div>

          {/* 2. Timeline Jam Kerja Vertikal */}
          <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl shadow-sm p-4 space-y-3 max-h-[600px] overflow-y-auto">
            {hours.map((hour) => {
              const matchedApps = dynamicAppointments.filter(app => {
                const matchesTime = app.timeSlot === hour;
                const matchesTherapist = selectedTherapistId === 'ALL' || app.therapistId === selectedTherapistId;
                return matchesTime && matchesTherapist;
              });

              return (
                <div key={hour} className="flex gap-4 items-start py-2.5 border-b border-[#DFCEB8]/60 last:border-0">
                  <span className="w-12 text-sm font-mono font-bold text-[#4A3323] pt-2">{hour}</span>
                  <div className="flex-1 space-y-2">
                    {matchedApps.length > 0 ? (
                      matchedApps.map(app => {
                        const catStyle = getPastelColor(app.category);
                        return (
                          <div 
                            key={app.id}
                            onClick={() => setSelectedAppIdForAction(app.id)}
                            className={`p-3.5 rounded-xl border-l-[3px] border ${catStyle.border} ${catStyle.borderLeft} ${catStyle.bg} cursor-pointer hover:shadow-sm`}
                          >
                            <div className="flex justify-between items-center gap-2">
                              <span className="text-base font-bold text-[#141414]">{app.treatmentName}</span>
                              <span className="text-xs font-bold text-[#6E5A4B] font-mono uppercase">{app.therapistName}</span>
                            </div>
                            <p className="text-sm font-bold text-[#4A3B31] mt-1 flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-[#6F4E37]"></span>
                              {app.customerName}
                            </p>
                          </div>
                        );
                      })
                    ) : (
                      <button 
                        type="button"
                        onClick={() => {
                          const targetTherapist = selectedTherapistId !== 'ALL'
                            ? activeTherapists.find(t => t.id === selectedTherapistId)
                            : activeTherapists[0];
                          setBookingError(null);
                          setFormData(prev => ({
                            ...prev,
                            bookingDate: selectedDateStr,
                            timeSlot: hour,
                            therapistId: targetTherapist?.id || '',
                            therapistName: targetTherapist?.nama || ''
                          }));
                          setIsDrawerOpen(true);
                        }}
                        className="w-full min-h-[44px] py-2.5 border border-dashed border-[#DFCEB8] hover:border-[#6F4E37] rounded-xl flex items-center justify-center text-sm font-semibold text-[#7A6758] hover:text-[#6F4E37] transition-all cursor-pointer"
                      >
                        + Tambah Slot {hour}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl shadow-premium-sm overflow-x-auto">
          <div style={{ minWidth: `${76 + activeTherapists.length * 165}px` }}>
          {/* Matrix Header (X-Axis Resources) */}
          <div className="grid border-b border-[#DFCEB8] bg-[#FAF5EE]"
            style={{ gridTemplateColumns: `76px repeat(${activeTherapists.length}, minmax(165px, 1fr))` }}>
            <div className="p-4 text-right text-xs font-bold text-[#6E5A4B] border-r border-[#DFCEB8] flex items-end justify-end font-mono">
              WIB +07
            </div>
            {activeTherapists.map((therapist) => (
              <div key={therapist.id} className="p-4 text-center border-r border-[#DFCEB8]/60 last:border-r-0">
                <span className="text-base font-bold text-[#141414] block leading-tight">{getTherapistDisplayName(therapist)}</span>
                <span className="inline-block text-xs font-bold text-[#6F4E37] mt-1.5 uppercase tracking-wider bg-[#F5EDE2] px-2.5 py-0.5 rounded-md border border-[#DFCEB8]">
                  Kapster Aktif
                </span>
              </div>
            ))}
          </div>

          {/* Matrix Body (Y-Axis Time & Resource Lanes) */}
          <div className="grid relative bg-[#FCF9F4] min-h-[760px]"
            style={{ gridTemplateColumns: `76px repeat(${activeTherapists.length}, minmax(165px, 1fr))` }}>
            {/* Horizontal Grid lines helper */}
            <div className="absolute inset-0 pointer-events-none flex flex-col z-0">
              {hours.map((_, i) => (
                <div key={i} className="h-[80px] border-b border-[#DFCEB8]/45 w-full last:border-b-0" />
              ))}
            </div>

            {/* Time Labels Column (Y-Axis) */}
            <div className="relative z-10 border-r border-[#DFCEB8] bg-[#FAF5EE]/60 pt-[40px]">
              <div className="flex flex-col space-y-[62px] text-right pr-3 text-[#6E5A4B] font-bold text-xs font-mono">
                {hours.map((hour, i) => (
                  <span key={i} className="block -translate-y-1/2">{hour}</span>
                ))}
              </div>
            </div>

            {/* Dynamic Lanes — one per active kapster */}
            {activeTherapists.map((therapist, laneIndex) => {
              const isLastLane = laneIndex === activeTherapists.length - 1;

              return (
                <div key={therapist.id} className={`relative z-10 ${isLastLane ? '' : 'border-r border-[#DFCEB8]/55'} p-2 min-h-full`}>
                  {dynamicAppointments
                    .filter(app => app.therapistId === therapist.id)
                    .map(app => {
                      const catStyle = getPastelColor(app.category);
                      return (
                        <div 
                          key={app.id}
                          onClick={() => {
                            if (app.isConflict) {
                              setActiveTooltip(activeTooltip === app.id ? null : app.id);
                            } else {
                              setSelectedAppIdForAction(app.id);
                            }
                          }}
                          style={{ top: `${app.top}px`, height: `${app.height}px` }}
                          className={`absolute left-[8px] right-[8px] p-2.5 rounded-xl shadow-premium-sm overflow-visible flex flex-col justify-between cursor-pointer transition-all hover:shadow-premium-md ${
                            app.isConflict 
                              ? 'bg-red-50 border-2 border-red-500 z-30 ring-4 ring-red-100' 
                              : app.isDashed
                              ? 'bg-[#FAF5EE]/90 border border-dashed border-[#6F4E37] opacity-85'
                              : `${catStyle.bg} border ${catStyle.border} border-l-[3px] ${catStyle.borderLeft}`
                          }`}
                        >
                          {/* Conflict Tooltip */}
                          {app.isConflict && activeTooltip === app.id && (
                            <div className="absolute -top-[68px] left-1/2 -translate-x-1/2 w-[250px] bg-red-700 text-white rounded-xl shadow-premium-lg p-3 flex items-start gap-2 z-50 animate-pulse pointer-events-none text-left">
                              <AlertTriangle className="w-4 h-4 text-white flex-shrink-0 mt-0.5" />
                              <span className="text-xs font-bold leading-snug">Overlap terdeteksi: Kapster {therapist.nama} sudah memiliki jadwal pada jam ini!</span>
                              <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-3 h-3 bg-red-700 rotate-45"></div>
                            </div>
                          )}
                          <div>
                            <span className={`text-[11px] font-bold block leading-none mb-0.5 uppercase tracking-wider ${
                              app.isConflict ? 'text-red-700 font-bold' : catStyle.text
                            }`}>
                              {app.timeSlot} {app.isConflict && '[BENTROK]'}
                            </span>
                            <span className="text-sm font-bold text-[#141414] truncate block leading-tight">{app.treatmentName}</span>
                          </div>
                          <span className="text-xs font-bold text-[#4A3B31] truncate block flex items-center gap-1">
                            <Users className={`w-3.5 h-3.5 flex-shrink-0 ${app.isConflict ? 'text-red-600' : 'text-[#6F4E37]'}`} /> {app.customerName}
                          </span>
                        </div>
                      );
                    })}
                </div>
              );
            })}
          </div>
          </div>
        </div>
      )}

      {/* Synchronize Diagnostics Banner */}
      <div className="bg-[#FCF9F4] p-4 rounded-2xl border border-[#DFCEB8] flex items-center gap-3 text-base text-[#6E5A4B] font-normal">
        <Info className="w-5 h-5 text-[#6F4E37] flex-shrink-0" />
        <span className="leading-relaxed">
          <strong className="text-[#141414]">Agenda Sinkronisasi Supabase</strong>: Semua jadwal kapster yang dibuat otomatis divalidasi bentrok tabrakan di memori. Klik pada blok jadwal berwarna merah (BENTROK) untuk melihat detail bentrok.
        </span>
      </div>

      {/* Side Drawer Booking Registration */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div 
            className="absolute inset-0 bg-black/50 backdrop-blur-xs transition-opacity" 
            onClick={() => setIsDrawerOpen(false)}
          />

          <div className="relative w-full md:max-w-[520px] h-full bg-[#FCF9F4] shadow-premium-lg flex flex-col border-l border-[#DFCEB8] z-10 rounded-t-3xl md:rounded-t-none md:rounded-l-3xl overflow-hidden">
            {/* Header */}
            <div className="px-6 sm:px-8 py-5 border-b border-[#DFCEB8] flex justify-between items-center bg-[#FAF5EE]">
              <h3 className="text-lg font-bold text-[#141414] flex items-center gap-2 font-display">
                <Calendar className="w-5 h-5 text-[#6F4E37]" />
                Reservasi Booking Kapster
              </h3>
              <button 
                type="button"
                aria-label="Tutup form booking"
                onClick={() => setIsDrawerOpen(false)}
                className="text-[#6E5A4B] hover:text-[#141414] min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-[#E8D8C3] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleBookingSubmit} className="flex-grow flex flex-col justify-between overflow-hidden">
              <div className="px-6 sm:px-8 py-6 overflow-y-auto space-y-5 flex-1 text-base">
                {userRole === 'Terapis' && (
                  <div className="bg-amber-50 border border-amber-200 p-3.5 rounded-xl text-amber-900 text-sm font-bold mb-2 leading-relaxed">
                    Review Mode: Anda login sebagai Kapster. Database Row Level Security (RLS) hanya mengizinkan pengamatan matrix; Tombol Submit dikunci.
                  </div>
                )}

                {bookingError && (
                  <div className="bg-red-50 border border-red-200 p-4 rounded-xl text-red-700 font-bold flex flex-col gap-1">
                    <span className="flex items-center gap-1.5 text-red-600 text-xs uppercase tracking-widest font-bold">
                      <AlertTriangle className="w-4 h-4 text-red-600" />
                      Gagal Menyimpan Booking
                    </span>
                    <p className="text-sm font-semibold leading-relaxed">{bookingError}</p>
                  </div>
                )}

                {conflictDetection.isConflict && (
                  <div className="bg-red-50 border border-red-200 p-4 rounded-xl text-red-700 font-bold flex flex-col gap-1.5">
                    <span className="flex items-center gap-1.5 text-red-600 text-xs uppercase tracking-widest font-bold">
                      <AlertTriangle className="w-4 h-4 text-red-600" />
                      Tabrakan Overlap Terdeteksi!
                    </span>
                    <p className="text-sm font-semibold leading-relaxed">{conflictDetection.reason}</p>
                  </div>
                )}

                {/* Customer Picker */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase text-[#4A3323] tracking-wider">Nama Pelanggan / Nomor HP *</label>
                  {customers && customers.length > 0 ? (
                    <select 
                      value={formData.customerId}
                      onChange={(e) => setFormData(prev => ({ ...prev, customerId: e.target.value, customerName: '' }))}
                      className="w-full min-h-[48px] px-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base text-[#141414] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all"
                    >
                      <option value="">-- Pilih dari Database Pelanggan --</option>
                      {customers.map(c => (
                        <option key={c.id} value={c.id}>{c.name} ({c.phone} - {c.tier})</option>
                      ))}
                    </select>
                  ) : (
                    <input 
                      type="text"
                      placeholder="Masukkan nama pelanggan baru..."
                      value={formData.customerName}
                      onChange={(e) => setFormData(prev => ({ ...prev, customerName: e.target.value, customerId: '' }))}
                      className="w-full min-h-[48px] px-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all"
                    />
                  )}
                  {formData.customerId === '' && (
                    <div className="pt-1.5">
                      <input 
                        type="text"
                        placeholder="Atau, ketik manual Walk-In Guest..."
                        value={formData.customerName}
                        onChange={(e) => setFormData(prev => ({ ...prev, customerName: e.target.value, customerId: '' }))}
                        className="w-full min-h-[48px] px-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] transition-all"
                      />
                    </div>
                  )}
                </div>

                {/* Kapster Picker */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase text-[#4A3323] tracking-wider">Pilih Kapster Melayani *</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {activeTherapists.map(t => (
                      <button
                        type="button"
                        key={t.id}
                        onClick={() => setFormData(p => ({ ...p, therapistId: t.id, therapistName: t.nama }))}
                        className={`min-h-[54px] p-3 border rounded-xl text-center cursor-pointer transition-all flex flex-col items-center justify-center ${
                          formData.therapistId === t.id 
                            ? 'border-[#6F4E37] bg-[#6F4E37] text-[#FCF9F4] font-bold ring-1 ring-[#6F4E37]/30 shadow-premium-sm' 
                            : 'border-[#DFCEB8] bg-[#FAF5EE] text-[#4A3323] hover:bg-[#F5EDE2] hover:text-[#141414] font-semibold'
                        }`}
                      >
                        <span className="block text-sm leading-tight">{t.nama}</span>
                        <span className="text-xs opacity-80 font-semibold leading-none block mt-1">Kapster</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Barbershop Service Picker */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase text-[#4A3323] tracking-wider">Pilih Jenis Layanan Barbershop *</label>
                  <select
                    value={formData.treatmentId}
                    required
                    onChange={(e) => setFormData(p => ({ ...p, treatmentId: e.target.value }))}
                    className="w-full min-h-[48px] px-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base text-[#141414] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all"
                  >
                    <option value="">-- Pilih Layanan Barbershop --</option>
                    {activeTreatments.map(t => (
                      <option key={t.id} value={t.id}>{t.nama_layanan} (Rp {t.harga_jual.toLocaleString('id-ID')} - {t.duration} menit)</option>
                    ))}
                  </select>
                </div>

                {/* Booking Date Picker */}
                <div className="space-y-1.5">
                  <label htmlFor="booking-date-input" className="block text-xs font-bold uppercase text-[#4A3323] tracking-wider">
                    Tanggal Booking *
                  </label>
                  <input
                    id="booking-date-input"
                    type="date"
                    required
                    value={formData.bookingDate}
                    onChange={(e) => setFormData((p) => ({ ...p, bookingDate: e.target.value || todayStr }))}
                    className="w-full min-h-[48px] px-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base font-semibold text-[#141414] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all"
                  />
                </div>

                {/* Time Slot Picker */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase text-[#4A3323] tracking-wider">Jam Layanan (Mulai) *</label>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[168px] overflow-y-auto pr-1">
                    {hours.map(h => (
                      <button
                        type="button"
                        key={h}
                        onClick={() => setFormData(p => ({ ...p, timeSlot: h }))}
                        className={`min-h-[44px] py-2 text-sm font-bold border rounded-xl cursor-pointer transition-all flex items-center justify-center ${
                          formData.timeSlot === h 
                            ? 'bg-[#6F4E37] border-[#6F4E37] text-[#FCF9F4] shadow-premium-sm' 
                            : 'bg-[#FAF5EE] border-[#DFCEB8] text-[#4A3323] hover:bg-[#F5EDE2] hover:text-[#141414] font-semibold'
                        }`}
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Custom Notes */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase text-[#4A3323] tracking-wider">Catatan Model Rambut / Preferensi</label>
                  <textarea 
                    name="notes"
                    rows={3}
                    value={formData.notes}
                    onChange={(e) => setFormData(p => ({ ...p, notes: e.target.value }))}
                    className="w-full px-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] resize-none transition-all shadow-premium-sm"
                    placeholder="Contoh: Low fade, rapikan jenggot tipis, tanpa pomade wangi kuat..."
                  />
                </div>

                {missingBookingFields.length > 0 && (
                  <p className="text-sm text-[#6E5A4B] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-3.5 py-2.5 font-semibold">
                    Lengkapi terlebih dahulu: <strong className="text-[#4A3323]">{missingBookingFields.join(', ')}</strong>.
                  </p>
                )}
              </div>

              {/* Drawer Footer */}
              <div className="px-6 sm:px-8 py-5 border-t border-[#DFCEB8] bg-[#FAF5EE] flex justify-end gap-3.5">
                <button 
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-sm text-[#4A3323] bg-[#F5EDE2] border border-[#DFCEB8] hover:bg-[#E8D8C3] transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button 
                  type="submit"
                  disabled={isSubmitDisabled}
                  className={`min-h-[48px] px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-sm transition-all cursor-pointer ${
                    isSubmitDisabled
                      ? 'bg-[#E5D7C6] text-[#9C8B7A] border border-[#DFCEB8] cursor-not-allowed opacity-70 shadow-none' 
                      : 'bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] shadow-premium-sm hover:shadow-premium-md'
                  }`}
                >
                  {isSavingBooking ? 'Menyimpan...' : 'Simpan Booking'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail Action Modal for Appointments */}
      {selectedAppIdForAction && (() => {
        const app = allMappedAppointments.find(a => a.id === selectedAppIdForAction);
        const rawApp = appointments.find(a => a.id === selectedAppIdForAction);
        if (!app) return null;

        const currentStatus = rawApp?.status || 'Scheduled';

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div 
              className="absolute inset-0 bg-[#141414]/60 backdrop-blur-xs transition-opacity" 
              onClick={() => setSelectedAppIdForAction(null)}
            />

            <div className="relative bg-[#FCF9F4] text-[#141414] max-w-md w-full rounded-2xl p-6 shadow-premium-lg border border-[#DFCEB8] z-10 text-base space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-center border-b border-[#DFCEB8] pb-3.5">
                <h3 className="text-lg font-bold text-[#141414] flex items-center gap-2 font-display">
                  <Calendar className="w-5 h-5 text-[#6F4E37]" />
                  Detail Jadwal Reservasi
                </h3>
                <button 
                  type="button"
                  aria-label="Tutup detail jadwal"
                  onClick={() => setSelectedAppIdForAction(null)}
                  className="text-[#6E5A4B] hover:text-[#141414] min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-[#E8D8C3] transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3.5 pt-1">
                <div className="flex justify-between items-center gap-3 border-b border-[#DFCEB8]/60 pb-2.5">
                  <span className="font-bold text-[#6E5A4B] text-xs uppercase tracking-wider">Pelanggan</span>
                  <span className="font-bold text-[#141414] text-base text-right">{app.customerName}</span>
                </div>
                <div className="flex justify-between items-center gap-3 border-b border-[#DFCEB8]/60 pb-2.5">
                  <span className="font-bold text-[#6E5A4B] text-xs uppercase tracking-wider">Layanan Barbershop</span>
                  <span className="font-bold text-[#141414] text-base text-right">{app.treatmentName}</span>
                </div>
                <div className="flex justify-between items-center gap-3 border-b border-[#DFCEB8]/60 pb-2.5">
                  <span className="font-bold text-[#6E5A4B] text-xs uppercase tracking-wider">Kapster Melayani</span>
                  <span className="font-bold text-[#141414] text-base text-right">{app.therapistName}</span>
                </div>
                <div className="flex justify-between items-center gap-3 border-b border-[#DFCEB8]/60 pb-2.5">
                  <span className="font-bold text-[#6E5A4B] text-xs uppercase tracking-wider">Tanggal</span>
                  <span className="font-bold text-[#141414] text-base text-right">{formatDateBadge(app.dateStr, todayStr)}</span>
                </div>
                <div className="flex justify-between items-center gap-3 border-b border-[#DFCEB8]/60 pb-2.5">
                  <span className="font-bold text-[#6E5A4B] text-xs uppercase tracking-wider">Jam Booking</span>
                  <span className="font-bold text-[#141414] text-base font-mono">{app.timeSlot} - {app.duration}m</span>
                </div>
                <div className="flex justify-between items-center gap-3 border-b border-[#DFCEB8]/60 pb-2.5">
                  <span className="font-bold text-[#6E5A4B] text-xs uppercase tracking-wider">Status Sekarang</span>
                  <span className={`text-xs font-bold px-2.5 py-1 rounded-md uppercase border ${
                    currentStatus === 'Done' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                    currentStatus === 'Cancelled' ? 'bg-red-50 text-red-700 border-red-200' :
                    currentStatus === 'In Progress' ? 'bg-amber-50 text-amber-800 border-amber-200' :
                    'bg-[#F5EDE2] text-[#6F4E37] border-[#DFCEB8]'
                  }`}>
                    {currentStatus}
                  </span>
                </div>
                {rawApp?.notes && (
                  <div className="bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl p-3.5 space-y-1">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B]">Catatan Khusus:</span>
                    <p className="font-medium text-[#4A3B31] text-base leading-relaxed italic">&quot;{rawApp.notes}&quot;</p>
                  </div>
                )}
              </div>

              {/* Actions Footer */}
              <div className="pt-3 border-t border-[#DFCEB8] flex flex-col gap-2.5">
                {currentStatus !== 'Done' && currentStatus !== 'Cancelled' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (onSettleAppointment && rawApp) {
                        onSettleAppointment(rawApp);
                      }
                      setSelectedAppIdForAction(null);
                    }}
                    className="w-full min-h-[48px] bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] hover:shadow-premium-sm transition-all font-bold py-3 rounded-xl text-center cursor-pointer text-sm flex items-center justify-center gap-2"
                  >
                    <CheckCircle className="w-4 h-4" />
                    Selesaikan &amp; Bayar di POS
                  </button>
                )}

                {currentStatus !== 'Cancelled' && currentStatus !== 'Done' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (onCancelAppointment && rawApp) {
                        onCancelAppointment(rawApp.id);
                      }
                      setSelectedAppIdForAction(null);
                    }}
                    className="w-full min-h-[48px] bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 transition-colors font-bold py-3 rounded-xl text-center cursor-pointer text-sm"
                  >
                    Batalkan Reservasi
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedAppIdForAction(null)}
                  className="w-full min-h-[48px] bg-[#F5EDE2] hover:bg-[#E8D8C3] text-[#4A3323] border border-[#DFCEB8] transition-colors font-bold py-3 rounded-xl text-center cursor-pointer text-sm"
                >
                  Kembali
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
