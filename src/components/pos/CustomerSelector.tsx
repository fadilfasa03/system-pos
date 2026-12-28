import React from 'react';
import { AlertCircle } from 'lucide-react';

interface CustomerSelectorProps {
  isOpen: boolean;
  onClose: () => void;
  captureName: string;
  setCaptureName: (name: string) => void;
  captureWA: string;
  setCaptureWA: (wa: string) => void;
  captureError: string;
  handleSkipCapture: () => void;
  handleSaveCapture: () => void;
}

export default function CustomerSelector({
  isOpen,
  onClose,
  captureName,
  setCaptureName,
  captureWA,
  setCaptureWA,
  captureError,
  handleSkipCapture,
  handleSaveCapture,
}: CustomerSelectorProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 font-sans">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-[#141414]/60 backdrop-blur-md" onClick={handleSkipCapture} />
      
      {/* Modal Container */}
      <div className="relative bg-[#FCF9F4] text-[#141414] max-w-md w-full rounded-3xl p-6 shadow-premium-lg border border-[#DFCEB8] anim-zoom-in space-y-4">
        
        {/* Title */}
        <div className="text-center">
          <h3 className="text-lg font-bold text-[#141414] font-display">Tautkan Pelanggan</h3>
          <p className="text-base text-[#6E5A4B] font-normal mt-1 leading-relaxed">
            Simpan data pelanggan untuk akumulasi poin loyalitas transaksi ini.
          </p>
        </div>
        
        {/* Error Alert */}
        {captureError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{captureError}</span>
          </div>
        )}

        {/* Form Inputs */}
        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <label htmlFor="capture-customer-name" className="text-xs font-bold uppercase tracking-wider text-[#4A3323] block">Nama Pelanggan</label>
            <input
              type="text"
              id="capture-customer-name"
              value={captureName}
              onChange={(e) => setCaptureName(e.target.value)}
              placeholder="Masukkan nama pelanggan (opsional)"
              className="w-full min-h-[48px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-4 py-3 text-base font-medium text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:border-[#6F4E37]"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="capture-customer-wa" className="text-xs font-bold uppercase tracking-wider text-[#4A3323] block">Nomor WhatsApp</label>
            <input
              type="tel"
              id="capture-customer-wa"
              value={captureWA}
              onChange={(e) => setCaptureWA(e.target.value)}
              placeholder="Contoh: 081234567890 (opsional)"
              className="w-full min-h-[48px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-4 py-3 text-base font-medium text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:border-[#6F4E37]"
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-3 pt-2">
          <button
            type="button"
            id="capture-skip-btn"
            onClick={handleSkipCapture}
            className="flex-1 min-h-[48px] py-3 text-sm font-bold uppercase tracking-wider text-[#4A3323] bg-[#F5EDE2] hover:bg-[#E8D8C3] border border-[#DFCEB8] rounded-xl transition-all cursor-pointer"
          >
            Lewati
          </button>
          <button
            type="button"
            id="capture-save-btn"
            onClick={handleSaveCapture}
            className="flex-1 min-h-[48px] py-3 text-sm font-bold uppercase tracking-wider text-[#FCF9F4] bg-[#6F4E37] hover:bg-[#583C29] rounded-xl shadow-premium-sm transition-all cursor-pointer"
          >
            Simpan
          </button>
        </div>

      </div>
    </div>
  );
}
