import React from 'react';
import { Trash2, FileText, AlertCircle, CloudOff, Camera, CheckCircle, Info, Scissors, Loader2 } from 'lucide-react';
import { CartItem, Customer, Discount, Therapist } from '../../types';
import { isWalkinGuestCustomer } from '../../utils/loyalty';
import PaymentSelector from './PaymentSelector';

interface CartPanelProps {
  cart: CartItem[];
  removeFromCart: (treatmentId: string) => void;
  subtotal: number;
  discountAmount: number;
  activeDiscount: Discount | null;
  grandTotal: number;
  activeCustomer: Customer;
  selectedCustomerId: string;
  setSelectedCustomerId: (id: string) => void;
  customers: Customer[];
  therapists: Therapist[];
  selectedTherapistId: string;
  setSelectedTherapistId: (id: string) => void;
  tipAmountInput?: string;
  setTipAmountInput?: (val: string) => void;
  hasServiceInCart?: boolean;
  CHECKOUT_V2_ENABLED: boolean;
  isCheckoutDisabled: boolean;
  isCheckingOut?: boolean;
  hasPendingClose: boolean;
  requiresOfflineVerification: boolean;
  offlineVerificationMode: 'sender' | 'photo';
  setOfflineVerificationMode: (mode: 'sender' | 'photo') => void;
  senderName: string;
  setSenderName: (name: string) => void;
  compressedImageMeta: { originalSizeKB: number; sizeKB: number; base64: string } | null;
  isCompressing: boolean;
  triggerFileSelect: () => void;
  handleCheckout: () => void;
  paymentMethod: 'Cash' | 'QRIS' | 'Bank Transfer';
  setPaymentMethod: (method: 'Cash' | 'QRIS' | 'Bank Transfer') => void;
  isOnline: boolean;
}

export default function CartPanel({
  cart,
  removeFromCart,
  subtotal,
  discountAmount,
  activeDiscount,
  grandTotal,
  activeCustomer,
  selectedCustomerId,
  setSelectedCustomerId,
  customers,
  therapists,
  selectedTherapistId,
  setSelectedTherapistId,
  tipAmountInput = '',
  setTipAmountInput,
  hasServiceInCart = true,
  CHECKOUT_V2_ENABLED,
  isCheckoutDisabled,
  isCheckingOut = false,
  hasPendingClose,
  requiresOfflineVerification,
  offlineVerificationMode,
  setOfflineVerificationMode,
  senderName,
  setSenderName,
  compressedImageMeta,
  isCompressing,
  triggerFileSelect,
  handleCheckout,
  paymentMethod,
  setPaymentMethod,
  isOnline,
}: CartPanelProps) {
  
  const getTierGradient = (tier: string) => {
    switch (tier) {
      case 'Platinum':
        return 'from-[#2A2624] to-[#141414] text-[#E8D8C3] border border-[#141414]';
      case 'Gold':
        return 'from-[#8B6347] to-[#6F4E37] text-[#FCF9F4] border border-[#6F4E37]';
      case 'Silver':
      default:
        return 'from-[#F2E7D8] to-[#E8D8C3] text-[#4A3323] border border-[#DFCEB8]';
    }
  };

  return (
    <aside id="pos-cart-panel" className="w-full flex-shrink-0 flex flex-col lg:h-full bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl shadow-premium-md lg:overflow-y-auto font-sans">
      
      {/* Customer Header Selector */}
      <div className="p-3.5 border-b border-[#DFCEB8] bg-[#FAF5EE] space-y-2.5 flex-shrink-0">
        {CHECKOUT_V2_ENABLED ? (
          <div className="p-3 bg-[#F2E7D8] border border-[#DFCEB8] rounded-xl flex items-start gap-2.5">
            <Info className="w-4 h-4 text-[#6F4E37] mt-0.5 flex-shrink-0" />
            <span className="text-sm font-semibold text-[#4A3323] leading-relaxed">
              Checkout Cepat Aktif — Data pelanggan dapat ditambahkan setelah transaksi selesai.
            </span>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-base font-bold text-[#141414] truncate">{activeCustomer.name}</h3>
              <div className="flex items-center gap-1.5 flex-wrap">
                {isWalkinGuestCustomer(activeCustomer.id) ? (
                  <span className="inline-block text-xs font-bold px-2.5 py-0.5 rounded-md uppercase tracking-wider bg-[#F2E7D8] text-[#6E5A4B] border border-[#DFCEB8]">
                    Tamu Non-Member
                  </span>
                ) : (
                  <span className={`inline-block text-xs font-bold px-2.5 py-0.5 rounded-md uppercase tracking-wider bg-gradient-to-r ${getTierGradient(activeCustomer.tier)}`}>
                    ★ {activeCustomer.tier} MEMBER
                  </span>
                )}
                {activeDiscount && (
                  <span className="inline-block text-xs font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Diskon {activeDiscount.tipe === 'percentage' ? `${activeDiscount.nilai}%` : `Rp ${activeDiscount.nilai.toLocaleString('id-ID')}`}
                  </span>
                )}
              </div>
            </div>
            <select
              aria-label="Pilih pelanggan"
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              disabled={isCheckingOut}
              className="w-full min-h-[44px] text-base font-semibold bg-[#FCF9F4] px-3 py-2 rounded-xl border border-[#DFCEB8] text-[#4A3323] focus:outline-none focus:border-[#6F4E37] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t border-[#DFCEB8]/70">
          <label htmlFor="pos-kapster-select" className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B] flex items-center gap-1.5 shrink-0">
            <Scissors className="w-4 h-4 text-[#6F4E37]" />
            <span>Kapster</span>
            {cart.length > 0 && !hasServiceInCart && (
              <span className="text-[10px] font-bold normal-case tracking-normal text-[#7A6758] bg-[#F2E7D8] border border-[#DFCEB8] px-1.5 py-0.5 rounded-md">
                Opsional (Ritel)
              </span>
            )}
          </label>
          <select
            id="pos-kapster-select"
            value={selectedTherapistId}
            onChange={(e) => setSelectedTherapistId(e.target.value)}
            disabled={isCheckingOut}
            className={`w-full sm:flex-1 sm:max-w-[230px] min-h-[44px] text-base font-semibold bg-[#FCF9F4] px-3 py-2 rounded-xl border text-[#141414] focus:outline-none focus:border-[#6F4E37] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              hasServiceInCart && therapists.some(t => t.is_active) && !selectedTherapistId
                ? 'border-[#6F4E37]/60'
                : 'border-[#DFCEB8]'
            }`}
          >
            <option value="">
              {cart.length > 0 && !hasServiceInCart ? '-- Tanpa Kapster (Ritel) --' : '-- Pilih Kapster --'}
            </option>
            {therapists.filter((t) => t.is_active).map((t) => (
              <option key={t.id} value={t.id}>{t.nama}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Cart Items List */}
      <div className="flex-1 min-h-[112px] overflow-y-auto px-4 py-3 flex flex-col gap-2.5">
        {cart.length > 0 ? (
          cart.map((item) => (
            <div key={item.treatment.id} className="flex justify-between items-center gap-2 border-b border-[#E8D8C3] pb-3">
              <div className="flex-1 min-w-0 pr-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h4 className="text-base font-bold text-[#141414] leading-snug">{item.treatment.nama_layanan}</h4>
                  {item.treatment.item_type === 'retail' && (
                    <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#141414] text-[#E8D8C3]">
                      Ritel
                    </span>
                  )}
                </div>
                <p className="text-sm text-[#7A6758] mt-0.5 font-medium">
                  {item.quantity} x Rp {item.treatment.harga_jual.toLocaleString('id-ID')}
                </p>
              </div>
              <div className="text-right flex items-center gap-2 flex-shrink-0">
                <span className="text-base font-bold text-[#4A3323] font-mono whitespace-nowrap">
                  Rp {(item.treatment.harga_jual * item.quantity).toLocaleString('id-ID')}
                </span>
                <button
                  type="button"
                  aria-label={`Kurangi ${item.treatment.nama_layanan}`}
                  onClick={() => removeFromCart(item.treatment.id)}
                  disabled={isCheckingOut}
                  className="text-red-500 hover:bg-red-50 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center py-2 px-3 text-center space-y-1.5">
            <div className="w-9 h-9 rounded-xl bg-[#F2E7D8] border border-[#DFCEB8] flex items-center justify-center text-[#6F4E37] flex-shrink-0">
              <Scissors className="w-4 h-4" />
            </div>
            <div className="max-w-[240px]">
              <span className="font-bold text-[#141414] block text-sm leading-tight">Keranjang Kosong</span>
              <span className="text-xs text-[#7A6758] font-normal block mt-0.5 leading-snug">
                Pilih layanan dari katalog untuk menambah.
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Pricing Summary */}
      <div className="px-4 py-3 bg-[#FAF5EE] border-t border-[#DFCEB8] space-y-1.5 text-base font-semibold flex-shrink-0">
        <div className="flex justify-between items-center gap-2">
          <span className="text-[#7A6758] font-normal truncate">Subtotal</span>
          <span className="font-bold font-mono text-[#141414] whitespace-nowrap text-right flex-shrink-0">
            Rp {subtotal.toLocaleString('id-ID')}
          </span>
        </div>
        {discountAmount > 0 && activeDiscount && (
          <div className="flex justify-between items-center text-emerald-700 gap-2">
            <span className="font-normal truncate">
              Diskon ({activeDiscount.nama})
            </span>
            <span className="font-bold font-mono whitespace-nowrap text-right flex-shrink-0">
              - Rp {discountAmount.toLocaleString('id-ID')}
            </span>
          </div>
        )}
        <div className="pt-2.5 border-t border-[#DFCEB8] flex justify-between items-center gap-2">
          <span className="text-base font-extrabold text-[#141414] truncate">Grand Total</span>
          <span className="text-lg font-extrabold text-[#6F4E37] font-mono whitespace-nowrap text-right flex-shrink-0">
            Rp {grandTotal.toLocaleString('id-ID')}
          </span>
        </div>

        {/* Optional Kapster Tip Input (separate from omset & cash drawer) */}
        {selectedTherapistId && setTipAmountInput && (
          <div className="pt-2 border-t border-dashed border-[#DFCEB8] space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="pos-tip-input" className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B]">
                Tip Kapster <span className="font-normal normal-case text-[#9C8B7A]">(Opsional)</span>
              </label>
              <div className="relative w-36">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#6E5A4B] pointer-events-none">Rp</span>
                <input
                  id="pos-tip-input"
                  type="number"
                  min={0}
                  step={1000}
                  value={tipAmountInput}
                  onChange={(e) => setTipAmountInput(e.target.value)}
                  disabled={isCheckingOut}
                  placeholder="0"
                  className="w-full min-h-[40px] bg-[#FCF9F4] border border-[#DFCEB8] rounded-lg pl-8 pr-2.5 py-1 text-right text-base font-mono font-bold text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:border-[#6F4E37] disabled:opacity-50"
                />
              </div>
            </div>
            <p className="text-[11px] text-[#7A6758] font-normal">
              100% untuk kapster · tidak masuk omset &amp; laci kas toko.
            </p>
          </div>
        )}
      </div>

      {/* Payment Selection */}
      <PaymentSelector
        paymentMethod={paymentMethod}
        setPaymentMethod={setPaymentMethod}
      />

      {/* Offline Verification */}
      {requiresOfflineVerification && (
        <div className="border-t border-[#DFCEB8] bg-[#FCF9F4] flex-shrink-0">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-red-50 border-b border-red-200">
            <CloudOff className="w-4 h-4 text-red-600 flex-shrink-0" />
            <p className="text-sm font-bold text-red-700 leading-tight">
              Mode Offline Aktif — Verifikasi pembayaran diperlukan.
            </p>
          </div>

          <div className="flex border-b border-[#DFCEB8] bg-[#FAF5EE]">
            <button
              type="button"
              onClick={() => setOfflineVerificationMode('sender')}
              className={`flex-1 min-h-[44px] py-2.5 text-xs font-bold uppercase tracking-wider text-center border-b-2 transition-all cursor-pointer ${
                offlineVerificationMode === 'sender'
                  ? 'border-[#6F4E37] text-[#141414] bg-[#FCF9F4]'
                  : 'border-transparent text-[#7A6758] hover:bg-[#F2E7D8]'
              }`}
            >
              Opsi A: Nama Pengirim
            </button>
            <button
              type="button"
              onClick={() => setOfflineVerificationMode('photo')}
              className={`flex-1 min-h-[44px] py-2.5 text-xs font-bold uppercase tracking-wider text-center border-b-2 transition-all cursor-pointer ${
                offlineVerificationMode === 'photo'
                  ? 'border-[#6F4E37] text-[#141414] bg-[#FCF9F4]'
                  : 'border-transparent text-[#7A6758] hover:bg-[#F2E7D8]'
              }`}
            >
              Opsi B: Bukti Transfer
            </button>
          </div>

          <div className="p-4">
            {offlineVerificationMode === 'sender' ? (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-[#4A3323]">
                  Nama Pengirim Rekening
                </label>
                <input
                  type="text"
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  className={`w-full min-h-[48px] bg-[#FAF5EE] border rounded-xl px-3.5 py-2.5 text-base font-semibold focus:outline-none focus:border-[#6F4E37] transition-all text-[#141414] placeholder:text-[#9C8B7A] ${
                    senderName.trim().length === 0 ? 'border-red-400' : 'border-[#DFCEB8]'
                  }`}
                  placeholder="Contoh: BCA Budi / Atas Nama Andi..."
                />
                {senderName.trim().length === 0 && (
                  <p className="text-sm text-red-600 font-semibold flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" /> Wajib diisi untuk verifikasi offline.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={triggerFileSelect}
                  className="w-full border-2 border-dashed border-[#DFCEB8] rounded-xl p-4 text-center cursor-pointer hover:bg-[#F5EDE2] transition-all flex flex-col items-center justify-center gap-1.5 min-h-[104px]"
                >
                  {isCompressing ? (
                    <div className="space-y-1 text-center animate-pulse">
                      <span className="text-xs font-bold text-[#4A3323]">OPTIMIZING IMAGE...</span>
                    </div>
                  ) : compressedImageMeta ? (
                    <div className="flex items-center gap-2 text-left w-full">
                      <div className="w-11 h-11 rounded border border-[#DFCEB8] bg-[#F2E7D8] flex-shrink-0 overflow-hidden">
                        <img src={compressedImageMeta.base64} alt="Compressed preview" className="object-cover w-full h-full" referrerPolicy="no-referrer" />
                      </div>
                      <div className="flex-1 min-w-0 text-sm">
                        <span className="font-bold text-[#141414] truncate block">receipt_800x600.jpg</span>
                        <div className="flex gap-2 text-xs text-[#7A6758] mt-0.5">
                          <span className="line-through">{(compressedImageMeta.originalSizeKB / 1024).toFixed(1)}MB</span>
                          <span className="text-emerald-700 font-bold">{compressedImageMeta.sizeKB}KB</span>
                        </div>
                      </div>
                      <div className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded text-xs font-bold">
                        &lt;150KB
                      </div>
                    </div>
                  ) : (
                    <>
                      <Camera className="w-5 h-5 text-[#6F4E37]" />
                      <span className="text-sm font-semibold text-[#141414]">Ambil / Unggah Foto Struk</span>
                      <span className="text-xs text-[#7A6758]">Max 800x600px, Auto-kompresi</span>
                    </>
                  )}
                </button>

                {!compressedImageMeta && !isCompressing && (
                  <p className="text-sm text-red-600 font-semibold flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" /> Foto bukti transfer wajib diunggah.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Cash Offline Notice */}
      {!isOnline && paymentMethod === 'Cash' && (
        <div className="border-t border-[#DFCEB8] px-4 py-3 bg-emerald-50 flex items-center gap-2 flex-shrink-0">
          <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <p className="text-sm font-semibold text-emerald-800">
            Tunai (Cash) offline tidak membutuhkan verifikasi. Transaksi disimpan ke antrean lokal.
          </p>
        </div>
      )}

      {/* Checkout Execution Button */}
      <div className="p-4 pt-3 bg-[#FCF9F4] flex-shrink-0">
        <button
          type="button"
          onClick={handleCheckout}
          disabled={isCheckoutDisabled}
          aria-busy={isCheckingOut}
          id="checkout-btn"
          className={`w-full min-h-[52px] py-3.5 rounded-full font-bold uppercase tracking-wider text-sm transition-all flex items-center justify-center gap-2 ${
            isCheckingOut
              ? 'bg-[#583C29] text-[#FCF9F4] cursor-wait opacity-90 shadow-none'
              : isCheckoutDisabled
                ? 'bg-[#EDE3D5] text-[#A89684] border border-[#DFCEB8] cursor-not-allowed opacity-70 shadow-none'
                : 'bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] shadow-[0_4px_18px_rgba(111,78,55,0.30)] hover:shadow-[0_6px_24px_rgba(111,78,55,0.40)] active:scale-[0.99] cursor-pointer'
          }`}
        >
          {isCheckingOut ? (
            <>
              <Loader2 className="w-4 h-4 flex-shrink-0 animate-spin" />
              Memproses Transaksi...
            </>
          ) : (
            <>
              <FileText className="w-4 h-4 flex-shrink-0" />
              Checkout &amp; Print Struk
            </>
          )}
        </button>
        {hasPendingClose ? (
          <p className="text-center text-xs text-red-600 font-bold uppercase tracking-wide mt-2 flex items-center justify-center gap-1">
            <AlertCircle className="w-4 h-4 text-red-600" />
            Shift closed pending offline flush.
          </p>
        ) : !isCheckingOut && cart.length > 0 && therapists.some(t => t.is_active) && !selectedTherapistId ? (
          <p className="text-center text-xs text-[#6F4E37] font-bold uppercase tracking-wide mt-2">
            Pilih kapster yang melayani terlebih dahulu.
          </p>
        ) : !isCheckingOut && isCheckoutDisabled && cart.length > 0 && !isOnline ? (
          <p className="text-center text-xs text-red-600 font-bold uppercase tracking-wide mt-2">
            Isi verifikasi pembayaran offline.
          </p>
        ) : null}
      </div>

    </aside>
  );
}
