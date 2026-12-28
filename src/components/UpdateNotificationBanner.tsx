import React from 'react';
import { usePWAUpdate } from '../hooks/usePWAUpdate';
import { RefreshCw, X } from 'lucide-react';

export default function UpdateNotificationBanner() {
  const { needRefresh, triggerUpdate, closeUpdate } = usePWAUpdate();

  if (!needRefresh) return null;

  return (
    <div className="fixed bottom-4 left-1/2 transform -translate-x-1/2 bg-[#141414] text-[#E8D8C3] border border-[#6F4E37]/60 px-5 py-4 rounded-xl shadow-2xl flex flex-wrap sm:flex-nowrap items-center gap-4 z-[9999] w-[min(92vw,600px)] animate-in slide-in-from-bottom-5">
      <div className="flex-1 text-base font-medium min-w-[200px]">
        <span className="font-semibold flex items-center gap-2 mb-1">
          <RefreshCw className="w-4 h-4 animate-spin-slow text-[#E8D8C3]" />
          Versi aplikasi baru tersedia
        </span>
        Selesaikan transaksi Anda terlebih dahulu, lalu klik [Perbarui Aplikasi] untuk menerapkan.
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <button
          type="button"
          onClick={triggerUpdate}
          className="min-h-[44px] bg-[#6F4E37] hover:bg-[#583C29] text-[#FCF9F4] border border-[#8B6347] px-4 py-2 rounded-lg text-sm font-semibold shadow-md transition-colors whitespace-nowrap cursor-pointer"
        >
          Perbarui Aplikasi
        </button>
        <button
          type="button"
          onClick={closeUpdate}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-white/10 rounded-full transition-colors cursor-pointer"
          aria-label="Tutup pemberitahuan pembaruan"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
