import React, { useState } from 'react';
import { 
  Lock, 
  Mail, 
  ArrowRight, 
  AlertCircle,
  Eye,
  EyeOff,
  WifiOff,
  Loader2,
  Scissors
} from 'lucide-react';
import loginIllustration from './login_barbershop_illustration.png';

interface LoginViewProps {
  onLogin: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
}

export default function LoginView({ onLogin }: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    setErrorMessage(null);
    setIsLoading(true);

    try {
      const result = await onLogin(email.trim(), password);
      if (!result.success) {
        setErrorMessage(result.error || 'Login gagal. Coba lagi.');
      }
    } catch (err) {
      setErrorMessage('Terjadi kesalahan tidak terduga. Silakan coba lagi.');
      console.error('[LoginView] Unhandled error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div 
      className="min-h-screen flex items-center justify-center p-4 antialiased font-sans relative overflow-hidden" 
      id="login-view"
      style={{ background: 'linear-gradient(135deg, #E8D8C3 0%, #F5EDE2 50%, #E8D8C3 100%)' }}
    >
      {/* Background decorative elements */}
      <div className="absolute top-[-100px] right-[-100px] w-[350px] h-[350px] rounded-full opacity-20 pointer-events-none"
           style={{ background: 'radial-gradient(circle, #6F4E37, transparent 70%)' }} />
      <div className="absolute bottom-[-80px] left-[-80px] w-[300px] h-[300px] rounded-full opacity-15 pointer-events-none"
           style={{ background: 'radial-gradient(circle, #141414, transparent 70%)' }} />

      {/* Split Card Container */}
      <div className="w-full max-w-[880px] bg-[#FCF9F4] rounded-[32px] shadow-[0_20px_50px_rgba(20,20,20,0.14)] border border-[#DFCEB8] flex flex-col md:grid md:grid-cols-[1.15fr_0.85fr] relative overflow-hidden z-10 anim-zoom-in">
        
        {/* Left Side: Login Form */}
        <div className="p-6 sm:p-8 lg:p-12 flex flex-col justify-center">
          
          {/* Barber Icon & Branding Header */}
          <div className="flex flex-col items-start mb-8 text-left">
            <div className="w-11 h-11 rounded-full bg-[#141414] border border-[#6F4E37]/40 flex items-center justify-center mb-4 shadow-premium-sm">
              <Scissors className="w-5 h-5 text-[#E8D8C3]" />
            </div>
            
            <h1 className="text-3xl font-extrabold text-[#141414] tracking-tight leading-none font-display">BarberDesk</h1>
            <p className="text-xs font-bold text-[#7A6758] uppercase tracking-widest mt-2">
              Barbershop &amp; Grooming Management System
            </p>
          </div>

          {/* Offline Banner */}
          {isOffline && (
            <div className="mb-6 bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex items-start gap-2.5">
              <WifiOff className="w-5 h-5 text-amber-700 flex-shrink-0 mt-0.5" />
              <div className="text-left">
                <p className="text-sm font-semibold text-amber-900">Mode Offline Terdeteksi</p>
                <p className="text-sm text-amber-800 leading-relaxed mt-0.5">
                  Login diverifikasi secara lokal menggunakan data yang tersimpan di perangkat ini.
                </p>
              </div>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleLogin} className="flex flex-col gap-4">
            
            {/* Email Input */}
            <div className="flex flex-col gap-1.5 text-left">
              <label className="text-xs font-bold text-[#5C4B3E] uppercase tracking-wider" htmlFor="login-email">
                Email Address
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7A6758]">
                  <Mail className="w-4 h-4" />
                </span>
                <input 
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setErrorMessage(null); }}
                  placeholder="owner@barberdesk.id"
                  disabled={isLoading}
                  className="w-full min-h-[50px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl py-3 pl-10 pr-4 text-base font-medium text-[#141414] focus:outline-none focus:border-[#6F4E37] focus:ring-2 focus:ring-[rgba(111,78,55,0.15)] transition-all disabled:opacity-60 disabled:cursor-not-allowed placeholder:text-[#A89684]"
                />
              </div>
            </div>

            {/* Password Input */}
            <div className="flex flex-col gap-1.5 text-left">
              <label className="text-xs font-bold text-[#5C4B3E] uppercase tracking-wider" htmlFor="login-password">
                Password
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7A6758]">
                  <Lock className="w-4 h-4" />
                </span>
                <input 
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); setErrorMessage(null); }}
                  placeholder="••••••••••••"
                  disabled={isLoading}
                  className="w-full min-h-[50px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl py-3 pl-10 pr-12 text-base font-medium text-[#141414] focus:outline-none focus:border-[#6F4E37] focus:ring-2 focus:ring-[rgba(111,78,55,0.15)] transition-all disabled:opacity-60 disabled:cursor-not-allowed placeholder:text-[#A89684]"
                />
                <button 
                  type="button" 
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-[#7A6758] hover:text-[#141414] transition-colors cursor-pointer rounded-xl"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {/* Error Message */}
            {errorMessage && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 flex items-start gap-2.5 text-left">
                <AlertCircle className="text-red-600 w-5 h-5 flex-shrink-0 mt-0.5" />
                <p className="text-red-700 text-sm font-semibold leading-relaxed">{errorMessage}</p>
              </div>
            )}

            {/* Submit Button */}
            <button 
              id="login-submit-btn"
              type="submit"
              disabled={isLoading || !email || !password}
              className="w-full min-h-[50px] bg-[#6F4E37] text-[#FCF9F4] font-bold text-sm rounded-xl hover:bg-[#583C29] transition-all shadow-[0_4px_16px_rgba(111,78,55,0.28)] hover:shadow-[0_6px_22px_rgba(111,78,55,0.38)] flex justify-center items-center gap-2 mt-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none active:scale-[0.99] uppercase tracking-widest"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  {isOffline ? 'Memverifikasi Offline...' : 'Memverifikasi...'}
                </>
              ) : (
                <>
                  Masuk
                  <ArrowRight className="w-5 h-5" />
                </>
              )}
            </button>
          </form>

          {/* Security note */}
          <div className="flex items-center justify-center gap-1 mt-8 select-none text-[#7A6758] text-xs font-medium font-sans text-center">
            <span>🔒 Dilindungi Supabase Auth + AES-GCM Offline Encryption</span>
          </div>
        </div>

        {/* Right Side: Barbershop Illustration Area */}
        <div className="hidden md:block relative bg-[#141414]">
          <img 
            src={loginIllustration} 
            alt="Classic Barbershop Chair & Grooming Station"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-l from-transparent to-[#FCF9F4]/5 pointer-events-none" />
        </div>

      </div>
    </div>
  );
}
