import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  Eye,
  EyeOff,
  Clock,
  AlertCircle,
  CheckCircle
} from 'lucide-react';

interface VoidAuthCardProps {
  ownerId: string;
  isOnline: boolean;
}

export default function VoidAuthCard({ ownerId, isOnline }: VoidAuthCardProps) {
  const [hasPin, setHasPin] = useState<boolean>(false);
  const [isLoadingStatus, setIsLoadingStatus] = useState<boolean>(true);

  // Permanent PIN form states
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [isSavingPin, setIsSavingPin] = useState(false);
  const [pinFeedback, setPinFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Single-use 5-min OTP states
  const [generatedOtp, setGeneratedOtp] = useState<string | null>(null);
  const [otpExpiresAt, setOtpExpiresAt] = useState<string | null>(null);
  const [remainingSecs, setRemainingSecs] = useState<number>(0);
  const [isGeneratingOtp, setIsGeneratingOtp] = useState(false);
  const [otpFeedback, setOtpFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const loadStatus = useCallback(async () => {
    if (!isOnline || !ownerId) {
      setIsLoadingStatus(false);
      return;
    }
    setIsLoadingStatus(true);
    try {
      const { supabase } = await import('../lib/supabaseClient');
      const { data, error } = await supabase.rpc('get_owner_void_pin_status', {
        p_owner_id: ownerId
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (row) {
        setHasPin(Boolean(row.has_pin));
        if (row.has_active_otp && row.otp_expires_at) {
          setOtpExpiresAt(row.otp_expires_at);
        } else {
          setOtpExpiresAt(null);
          setGeneratedOtp(null);
        }
      }
    } catch (err) {
      console.error('[VoidAuthCard] Failed to load PIN status:', err);
    } finally {
      setIsLoadingStatus(false);
    }
  }, [isOnline, ownerId]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  // Countdown timer for active OTP
  useEffect(() => {
    if (!otpExpiresAt) {
      setRemainingSecs(0);
      return;
    }
    const updateRemaining = () => {
      const diff = Math.max(0, Math.floor((new Date(otpExpiresAt).getTime() - Date.now()) / 1000));
      setRemainingSecs(diff);
      if (diff === 0) {
        setGeneratedOtp(null);
        setOtpExpiresAt(null);
      }
    };
    updateRemaining();
    const timer = setInterval(updateRemaining, 1000);
    return () => clearInterval(timer);
  }, [otpExpiresAt]);

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinFeedback(null);

    if (!isOnline) {
      setPinFeedback({ type: 'error', text: 'Perlu koneksi internet untuk menyimpan PIN Void ke server.' });
      return;
    }

    const cleanPin = newPin.replace(/\D/g, '');
    const cleanConfirm = confirmPin.replace(/\D/g, '');

    if (cleanPin.length !== 6) {
      setPinFeedback({ type: 'error', text: 'PIN Void harus terdiri dari tepat 6 digit angka.' });
      return;
    }
    if (cleanPin !== cleanConfirm) {
      setPinFeedback({ type: 'error', text: 'Konfirmasi PIN tidak cocok.' });
      return;
    }

    setIsSavingPin(true);
    try {
      const { supabase } = await import('../lib/supabaseClient');
      const { data, error } = await supabase.rpc('set_owner_void_pin', {
        p_owner_id: ownerId,
        p_new_pin: cleanPin
      });
      if (error) throw error;
      const res = Array.isArray(data) ? data[0] : data;
      if (!res?.success) {
        setPinFeedback({ type: 'error', text: res?.message || 'Gagal menyimpan PIN Void.' });
        return;
      }

      setHasPin(true);
      setNewPin('');
      setConfirmPin('');
      setPinFeedback({ type: 'success', text: res.message || 'PIN Void Owner berhasil disimpan.' });
    } catch (err: any) {
      console.error('[VoidAuthCard] Failed to save PIN:', err);
      setPinFeedback({ type: 'error', text: err?.message || 'Gagal menyimpan PIN Void.' });
    } finally {
      setIsSavingPin(false);
    }
  };

  const handleGenerateOtp = async () => {
    setOtpFeedback(null);
    setCopied(false);

    if (!isOnline) {
      setOtpFeedback({ type: 'error', text: 'Perlu koneksi internet untuk membuat Kode Void 1x Pakai.' });
      return;
    }

    setIsGeneratingOtp(true);
    try {
      const { supabase } = await import('../lib/supabaseClient');
      const { data, error } = await supabase.rpc('generate_void_otp', {
        p_owner_id: ownerId
      });
      if (error) throw error;
      const res = Array.isArray(data) ? data[0] : data;
      if (!res?.success || !res?.otp_code) {
        setOtpFeedback({ type: 'error', text: res?.message || 'Gagal membuat kode void.' });
        return;
      }

      setGeneratedOtp(res.otp_code);
      setOtpExpiresAt(res.expires_at);
      setOtpFeedback({ type: 'success', text: 'Kode 1x pakai aktif selama 5 menit. Langsung hangus setelah dipakai.' });
    } catch (err: any) {
      console.error('[VoidAuthCard] Failed to generate OTP:', err);
      setOtpFeedback({ type: 'error', text: err?.message || 'Gagal membuat kode void.' });
    } finally {
      setIsGeneratingOtp(false);
    }
  };

  const handleCopyOtp = async () => {
    if (!generatedOtp) return;
    try {
      await navigator.clipboard.writeText(generatedOtp);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  };

  const formatCountdown = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl p-6 shadow-sm space-y-5" id="void-auth-settings-card">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DFCEB8] pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#6F4E37] flex items-center justify-center text-[#FCF9F4] flex-shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#141414] font-display">
              Otorisasi Void Transaksi (PIN &amp; Kode 1× Pakai)
            </h3>
            <p className="text-base text-[#6E5A4B] font-normal mt-0.5 leading-relaxed">
              Lindungi pembatalan transaksi kasir. Gunakan PIN tetap saat di toko, atau buat Kode 1× Pakai (5 menit) untuk persetujuan jarak jauh lewat WhatsApp.
            </p>
          </div>
        </div>

        <span
          className={`text-xs font-bold uppercase tracking-wider px-3 py-1.5 rounded-full border flex-shrink-0 ${
            isLoadingStatus
              ? 'bg-[#FAF5EE] text-[#6E5A4B] border-[#DFCEB8]'
              : hasPin
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}
        >
          {isLoadingStatus ? 'Memuat...' : hasPin ? '● PIN Tetap Aktif' : 'PIN Tetap Belum Diatur'}
        </span>
      </div>

      {/* 2-Column Content: Permanent PIN (left) + Remote 1x OTP (right) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Left: Static Owner PIN */}
        <form onSubmit={handleSavePin} className="bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl p-4 sm:p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-3.5">
            <div>
              <h4 className="text-sm font-bold uppercase tracking-wider text-[#4A3323] flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-[#6F4E37]" />
                {hasPin ? 'Ubah PIN Tetap Owner (6 Digit)' : 'Atur PIN Tetap Owner (6 Digit)'}
              </h4>
              <p className="text-sm text-[#6E5A4B] mt-1 leading-relaxed">
                Ketik langsung di tablet kasir saat Anda berada di lokasi. Tersimpan terenkripsi (bcrypt) di server.
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="owner-void-pin-new" className="block text-xs font-bold uppercase tracking-wider text-[#4A3323]">
                PIN Baru (6 Digit Angka)
              </label>
              <div className="relative">
                <input
                  id="owner-void-pin-new"
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={6}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••••"
                  className="w-full min-h-[48px] bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl pl-4 pr-12 py-2.5 text-base font-mono tracking-[0.25em] text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:border-[#6F4E37]"
                />
                <button
                  type="button"
                  aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                  onClick={() => setShowPin((p) => !p)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-[#6E5A4B] hover:text-[#141414] rounded-xl cursor-pointer"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="owner-void-pin-confirm" className="block text-xs font-bold uppercase tracking-wider text-[#4A3323]">
                Ulangi PIN Baru
              </label>
              <input
                id="owner-void-pin-confirm"
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                maxLength={6}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                className="w-full min-h-[48px] bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl px-4 py-2.5 text-base font-mono tracking-[0.25em] text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:border-[#6F4E37]"
              />
            </div>

            {pinFeedback && (
              <div
                className={`p-3 rounded-xl text-sm font-semibold flex items-start gap-2 border ${
                  pinFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {pinFeedback.type === 'success' ? (
                  <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-600" />
                )}
                <span>{pinFeedback.text}</span>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={isSavingPin || !isOnline || newPin.length !== 6 || confirmPin.length !== 6}
            className="w-full min-h-[48px] bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] disabled:opacity-45 font-bold text-sm uppercase tracking-wider rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            {isSavingPin ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Menyimpan PIN...
              </>
            ) : hasPin ? (
              'Perbarui PIN Tetap'
            ) : (
              'Simpan PIN Tetap'
            )}
          </button>
        </form>

        {/* Right: Remote Single-Use OTP (5 Minutes) */}
        <div className="bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl p-4 sm:p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-3.5">
            <div>
              <h4 className="text-sm font-bold uppercase tracking-wider text-[#4A3323] flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#6F4E37]" />
                Kode Void 1× Pakai (Remote / WA)
              </h4>
              <p className="text-sm text-[#6E5A4B] mt-1 leading-relaxed">
                Buat kode acak 6 digit untuk dikirim ke kasir saat Anda sedang tidak di lokasi. PIN utama tetap rahasia &amp; kode langsung hangus setelah 1× void.
              </p>
            </div>

            {generatedOtp && remainingSecs > 0 ? (
              <div className="bg-[#FCF9F4] border-2 border-[#6F4E37] rounded-2xl p-4 text-center space-y-2.5 shadow-premium-sm">
                <span className="text-xs font-bold uppercase tracking-widest text-[#6E5A4B] block">
                  Kode Void Aktif (1× Pakai)
                </span>
                <div className="text-3xl font-extrabold font-mono tracking-[0.25em] text-[#141414] select-all">
                  {generatedOtp.slice(0, 3)} {generatedOtp.slice(3)}
                </div>
                <div className="flex items-center justify-center gap-2 text-sm font-bold font-mono text-[#6F4E37]">
                  <Clock className="w-4 h-4" />
                  <span>Berlaku {formatCountdown(remainingSecs)}</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyOtp}
                  className="w-full min-h-[44px] bg-[#F5EDE2] hover:bg-[#E8D8C3] text-[#4A3323] border border-[#DFCEB8] font-bold text-sm rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-700" />
                      Kode Tersalin!
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      Salin Kode untuk WhatsApp
                    </>
                  )}
                </button>
              </div>
            ) : otpExpiresAt && remainingSecs > 0 ? (
              <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl p-4 text-center space-y-1.5">
                <p className="text-sm font-bold text-[#141414]">Ada Kode 1× Pakai yang Masih Aktif</p>
                <p className="text-sm font-mono text-[#6F4E37] font-semibold">
                  Sisa waktu: {formatCountdown(remainingSecs)}
                </p>
                <p className="text-xs text-[#6E5A4B]">
                  Untuk keamanan, kode sebelumnya tidak ditampilkan ulang. Klik tombol di bawah jika perlu membuat kode baru.
                </p>
              </div>
            ) : (
              <div className="bg-[#FCF9F4] border border-dashed border-[#DFCEB8] rounded-xl p-5 text-center">
                <p className="text-sm font-medium text-[#6E5A4B]">
                  Belum ada kode 1× pakai aktif. Klik tombol di bawah untuk membuat kode baru.
                </p>
              </div>
            )}

            {otpFeedback && (
              <div
                className={`p-3 rounded-xl text-sm font-semibold flex items-start gap-2 border ${
                  otpFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {otpFeedback.type === 'success' ? (
                  <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-600" />
                )}
                <span>{otpFeedback.text}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleGenerateOtp}
            disabled={isGeneratingOtp || !isOnline}
            className="w-full min-h-[48px] bg-[#141414] text-[#E8D8C3] hover:bg-[#2A2420] disabled:opacity-45 font-bold text-sm uppercase tracking-wider rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${isGeneratingOtp ? 'animate-spin' : ''}`} />
            {isGeneratingOtp ? 'Membuat Kode...' : 'Buat Kode Void 1× Pakai (5 Menit)'}
          </button>
        </div>
      </div>
    </div>
  );
}
