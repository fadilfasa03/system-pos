import React from 'react';
import { CheckCircle, FileText, Phone, Instagram, MapPin, Scissors, Wallet, RotateCcw, Printer, KeyRound, AlertCircle, MessageCircle, Copy, Check } from 'lucide-react';
import { CartItem, Customer, Discount, CashShift } from '../../types';
import {
  buildWhatsAppShareUrl,
  copyReceiptText,
  formatWhatsAppReceiptText,
  isDummyGuestPhone
} from '../../utils/whatsappReceipt';

type ReceiptPaperSize = '58mm' | '80mm';
const PAPER_SIZE_STORAGE_KEY = 'fsrms_receipt_paper_size';

interface ReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactionId?: string | null;
  activeShift: CashShift | null;
  therapistName?: string;
  capturedCustomerName: string;
  activeCustomer: Customer;
  CHECKOUT_V2_ENABLED: boolean;
  paymentMethod: 'Cash' | 'QRIS' | 'Bank Transfer';
  isOnline: boolean;
  offlineVerificationMode: 'sender' | 'photo';
  senderName: string;
  cart: CartItem[];
  subtotal: number;
  discountAmount: number;
  activeDiscount: Discount | null;
  grandTotal: number;
  showVoidInput: boolean;
  setShowVoidInput: (show: boolean) => void;
  voidReason: string;
  setVoidReason: (reason: string) => void;
  voidPin?: string;
  setVoidPin?: (pin: string) => void;
  voidError?: string | null;
  userRole?: string;
  handleVoidTransaction: () => void;
  isVoiding: boolean;
}

export default function ReceiptModal({
  isOpen,
  onClose,
  transactionId = null,
  activeShift,
  therapistName,
  capturedCustomerName,
  activeCustomer,
  CHECKOUT_V2_ENABLED,
  paymentMethod,
  isOnline,
  offlineVerificationMode,
  senderName,
  cart,
  subtotal,
  discountAmount,
  activeDiscount,
  grandTotal,
  showVoidInput,
  setShowVoidInput,
  voidReason,
  setVoidReason,
  voidPin = '',
  setVoidPin,
  voidError = null,
  userRole = 'Kasir/Front Desk',
  handleVoidTransaction,
  isVoiding,
}: ReceiptModalProps) {
  // State to capture actual cash received from customer (must stay above early return — Rules of Hooks)
  const [customCashPaid, setCustomCashPaid] = React.useState<string>('');
  const [waPhoneInput, setWaPhoneInput] = React.useState<string>('');
  const [waError, setWaError] = React.useState<string | null>(null);
  const [waCopied, setWaCopied] = React.useState<boolean>(false);
  const [paperSize, setPaperSize] = React.useState<ReceiptPaperSize>(() => {
    try {
      const saved = localStorage.getItem(PAPER_SIZE_STORAGE_KEY);
      if (saved === '58mm' || saved === '80mm') return saved;
    } catch (_) {}
    return '58mm';
  });

  // Reset cash received & pre-fill customer WhatsApp phone whenever receipt modal opens/closes
  React.useEffect(() => {
    setCustomCashPaid('');
    setWaError(null);
    setWaCopied(false);
    if (isOpen && activeCustomer?.phone && !isDummyGuestPhone(activeCustomer.phone)) {
      setWaPhoneInput(activeCustomer.phone);
    } else {
      setWaPhoneInput('');
    }
  }, [isOpen, activeCustomer?.phone]);

  const handlePaperSizeChange = (size: ReceiptPaperSize) => {
    setPaperSize(size);
    try {
      localStorage.setItem(PAPER_SIZE_STORAGE_KEY, size);
    } catch (_) {}
  };

  if (!isOpen) return null;

  const is80mm = paperSize === '80mm';

  const currentCustomerName = CHECKOUT_V2_ENABLED ? capturedCustomerName : activeCustomer.name;
  const kasirName = (activeShift?.operator_name || 'Front Desk').toUpperCase();
  const formattedDate = new Date().toLocaleString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const formattedTime = new Date().toLocaleString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':');
  
  // Calculate cash & change dynamically based on input, default to grandTotal if empty or non-cash
  const cashPaidVal = customCashPaid ? parseFloat(customCashPaid) : grandTotal;
  const cashPaid = paymentMethod === 'Cash' ? (isNaN(cashPaidVal) ? grandTotal : cashPaidVal) : grandTotal;
  const changeAmount = Math.max(0, cashPaid - grandTotal);

  const buildWaMessage = () =>
    formatWhatsAppReceiptText({
      receiptNumber: transactionId ? transactionId.substring(0, 8) : null,
      dateStr: formattedDate,
      timeStr: formattedTime,
      cashierName: kasirName,
      therapistName: therapistName || null,
      customerName: currentCustomerName,
      items: cart.map((item) => ({
        name: item.treatment.nama_layanan,
        quantity: item.quantity,
        unitPrice: item.treatment.harga_jual
      })),
      subtotal,
      discountAmount,
      discountLabel: activeDiscount?.nama || null,
      grandTotal,
      paymentMethod,
      cashPaid: paymentMethod === 'Cash' ? cashPaid : undefined,
      changeAmount: paymentMethod === 'Cash' ? changeAmount : undefined,
      status: 'Done'
    });

  const handleSendWhatsApp = () => {
    setWaError(null);
    const message = buildWaMessage();
    const { url, invalidPhone } = buildWhatsAppShareUrl(waPhoneInput, message);
    if (invalidPhone) {
      setWaError('Format nomor WhatsApp tidak valid (contoh: 081234567890).');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleCopyWhatsAppText = async () => {
    const ok = await copyReceiptText(buildWaMessage());
    if (ok) {
      setWaCopied(true);
      setTimeout(() => setWaCopied(false), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 font-sans">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-[#141414]/60 backdrop-blur-md" onClick={onClose} />
      
      {/* Dynamic print page width matching selected thermal paper size */}
      <style>{`@media print { @page { size: ${paperSize} auto; margin: 0mm; } }`}</style>

      {/* Modal Container */}
      <div className={`relative bg-[#FCF9F4] text-[#141414] ${is80mm ? 'max-w-lg' : 'max-w-md'} w-full rounded-3xl p-6 shadow-premium-lg border border-[#DFCEB8] max-h-[92vh] overflow-y-auto anim-zoom-in transition-all duration-200`}>
        
        {/* Success Header */}
        <div className="flex flex-col items-center text-center no-print">
          <CheckCircle className="text-emerald-600 w-12 h-12 mb-3 animate-bounce" />
          <h3 className="text-lg font-bold text-[#141414] font-display">Transaksi Sukses!</h3>
          <p className="text-sm text-[#6E5A4B] font-normal mt-1">
            {isOnline
              ? 'Struk dicetak & data disinkronkan langsung ke database cloud.'
              : 'Struk dicetak & data disimpan ke antrean lokal.'}
          </p>

          {/* Paper Size Selector (58mm / 80mm) */}
          <div className="mt-3.5 w-full bg-[#EFE3D3] border border-[#DFCEB8] rounded-2xl p-1.5 flex items-center gap-1.5">
            <div className="flex items-center gap-1.5 px-2.5 text-xs font-bold text-[#4A3323] uppercase tracking-wider shrink-0">
              <Printer className="w-4 h-4 text-[#6F4E37]" />
              <span>Kertas</span>
            </div>
            {(['58mm', '80mm'] as ReceiptPaperSize[]).map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => handlePaperSizeChange(size)}
                className={`flex-1 min-h-[44px] py-2 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                  paperSize === size
                    ? 'bg-[#6F4E37] text-[#FCF9F4] shadow-sm'
                    : 'bg-[#FCF9F4] text-[#6E5A4B] hover:bg-[#F5EDE2] hover:text-[#141414]'
                }`}
              >
                {size}
              </button>
            ))}
          </div>
        </div>

        {/* Thermal Simulation (58mm / 80mm Pure Black & White Paper) */}
        <div className="mt-5 flex justify-center">
          <div
            id="thermal-receipt-area"
            data-paper-size={paperSize}
            className={`${is80mm ? 'w-[320px] p-4' : 'w-[240px] p-3'} bg-white border border-zinc-200 rounded-lg shadow-inner text-zinc-950 select-all relative overflow-hidden animate-fade-in transition-all duration-200`}
            style={{ 
              boxShadow: 'inset 0 0 0 1px #E4E4E7, 2px 2px 8px rgba(0,0,0,0.08)',
              fontFamily: 'Georgia, serif' 
            }}
          >
            {/* Header */}
            <div className="flex flex-col items-center mb-2">
              <h1 className="text-[12px] font-bold text-center uppercase tracking-[0.08em] text-zinc-900 font-serif leading-tight mt-1">
                GENTLEMEN&apos;S BARBERSHOP
              </h1>
              
              {/* Divider Line with Scissors Center */}
              <div className="w-full flex items-center justify-center my-1.5 opacity-80">
                <div className="h-[0.5px] bg-zinc-900 flex-1" />
                <div className="mx-1 text-[8px] text-zinc-900">✂</div>
                <div className="h-[0.5px] bg-zinc-900 flex-1" />
              </div>

              {/* Contact Info */}
              <div className="w-full text-[7.5px] text-zinc-700 leading-relaxed text-center space-y-0.5">
                <div className="flex items-center justify-center gap-1">
                  <Phone className="w-2.5 h-2.5 shrink-0 text-zinc-800" />
                  <span>+62 812 8114 7726</span>
                </div>
                <div className="flex items-center justify-center gap-1">
                  <Instagram className="w-2.5 h-2.5 shrink-0 text-zinc-800" />
                  <span>@GENTLEMENSBARBERSHOP.ID</span>
                </div>
                <div className="flex items-center justify-center gap-0.5 px-1 mt-0.5">
                  <MapPin className="w-2.5 h-2.5 shrink-0 text-zinc-800 mt-0.5 self-start" />
                  <span className="leading-tight text-zinc-600">
                    Jalan Hollywood Boulevard Ruko, Jl. Rodeo Drive No.27 Blok B6, Mekarmukti, Cikarang Utara, Bekasi 17530
                  </span>
                </div>
              </div>

              <div className="w-full h-[0.5px] bg-zinc-900 my-2 opacity-60" />
              <p className="text-[9px] font-bold tracking-[0.2em] text-zinc-900 font-serif my-0.5">
                NOTA KASIR
              </p>
            </div>

            {/* Metadata Section (Formatted with font-mono & strict spacing) */}
            <div className="w-full border-t border-b border-zinc-900 py-1.5 my-2 space-y-0.5 text-[8.5px] font-mono text-zinc-900">
              <div className="flex w-full">
                <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>No. Nota</span>
                <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                <span className="font-bold">10{activeShift?.id || 245}</span>
              </div>
              <div className="flex w-full">
                <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Tanggal</span>
                <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                <span>{formattedDate}</span>
              </div>
              <div className="flex w-full">
                <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Jam</span>
                <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                <span>{formattedTime}</span>
              </div>
              <div className="flex w-full">
                <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Kasir</span>
                <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                <span className="font-bold">{kasirName}</span>
              </div>
              {therapistName && (
                <div className="flex w-full">
                  <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Kapster</span>
                  <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                  <span className="font-bold">{therapistName.toUpperCase()}</span>
                </div>
              )}
              <div className="flex w-full">
                <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Pelanggan</span>
                <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                <span className="font-bold break-all" style={{ maxWidth: '138px' }}>{currentCustomerName}</span>
              </div>
              <div className="flex w-full">
                <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Status</span>
                <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                <span className="font-bold">
                  {isOnline ? 'CLOUD SYNCED' : 'TERCATAT LOKAL'}
                </span>
              </div>
              <div className="flex w-full">
                <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Metode</span>
                <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                <span className="font-bold">{paymentMethod}</span>
              </div>
              {!isOnline && paymentMethod !== 'Cash' && (
                <div className="flex w-full">
                  <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Verif.</span>
                  <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                  <span className="font-medium">
                    {offlineVerificationMode === 'photo' ? 'JPEG OK' : senderName}
                  </span>
                </div>
              )}
            </div>

            {/* Layout Table using HTML Table for continuous dotted borders and perfect alignment */}
            <table className={`w-full border-collapse font-mono ${is80mm ? 'text-[10px]' : 'text-[8px]'} text-zinc-900 mt-2`}>
              <thead>
                <tr className="border-t border-b border-zinc-900 font-bold">
                  <th className="text-left py-1 font-bold" style={{ width: is80mm ? '145px' : '105px', paddingLeft: '1px' }}>LAYANAN</th>
                  <th className="border-l border-zinc-300 border-dotted text-center py-1 font-bold" style={{ width: is80mm ? '32px' : '25px' }}>QTY</th>
                  <th className="border-l border-zinc-300 border-dotted text-center py-1 font-bold" style={{ width: is80mm ? '55px' : '40px' }}>HARGA</th>
                  <th className="border-l border-zinc-300 border-dotted text-right py-1 pr-1 font-bold" style={{ width: is80mm ? '68px' : '50px' }}>SUBTOTAL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {cart.map((item, idx) => (
                  <tr key={item.treatment.id} className={idx % 2 === 1 ? 'bg-zinc-50' : ''}>
                    {/* Layanan Name with Scissors Icon */}
                    <td className="py-1 text-left align-top" style={{ width: is80mm ? '145px' : '105px', paddingLeft: '1px' }}>
                      <div className="flex items-start gap-1 pr-0.5">
                        <Scissors className="w-2 h-2 text-zinc-700 shrink-0 mt-0.5" />
                        <span className="leading-tight break-words font-medium">{item.treatment.nama_layanan}</span>
                      </div>
                    </td>
                    {/* Qty */}
                    <td className="border-l border-zinc-300 border-dotted text-center align-middle font-bold" style={{ width: is80mm ? '32px' : '25px' }}>
                      {item.quantity}
                    </td>
                    {/* Harga */}
                    <td className="border-l border-zinc-300 border-dotted text-center align-middle text-zinc-700" style={{ width: is80mm ? '55px' : '40px' }}>
                      {(item.treatment.harga_jual / 1000).toFixed(0)}.000
                    </td>
                    {/* Subtotal */}
                    <td className="border-l border-zinc-300 border-dotted text-right pr-1 align-middle font-bold" style={{ width: is80mm ? '68px' : '50px' }}>
                      {((item.treatment.harga_jual * item.quantity) / 1000).toFixed(0)}.000
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Totals Section */}
            <div className="border-t border-zinc-900 mt-1 pt-1.5 space-y-1 text-[8.5px] font-mono">
              <div className="flex justify-between items-center text-zinc-700">
                <span>SUBTOTAL</span>
                <span className="font-medium text-zinc-900">Rp {subtotal.toLocaleString('id-ID')}</span>
              </div>
              {discountAmount > 0 && activeDiscount && (
                <div className="flex justify-between items-center text-zinc-700">
                  <span>DISKON ({activeDiscount.nama})</span>
                  <span className="font-bold text-zinc-950">- Rp {discountAmount.toLocaleString('id-ID')}</span>
                </div>
              )}
              
              <div className="border-t border-zinc-900 border-double pt-1.5 mt-1 text-[10px] font-bold flex justify-between items-center text-zinc-950 font-serif">
                <span>TOTAL</span>
                <span>Rp {grandTotal.toLocaleString('id-ID')}</span>
              </div>
            </div>

            {/* Payment Info details */}
            <div className="border-t border-zinc-900 border-dotted mt-2 pt-1.5 space-y-1 text-[8.5px] font-mono text-zinc-700">
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-1">
                  <Wallet className="w-2.5 h-2.5 text-zinc-800" />
                  <span>Tunai (Cash)</span>
                </div>
                <span className="font-medium text-zinc-900">Rp {cashPaid.toLocaleString('id-ID')}</span>
              </div>
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-1">
                  <RotateCcw className="w-2.5 h-2.5 text-zinc-800" />
                  <span>Kembalian (Change)</span>
                </div>
                <span className="font-bold text-zinc-950">Rp {changeAmount.toLocaleString('id-ID')}</span>
              </div>
            </div>

            {/* Footer Branding & Greetings */}
            <div className="border-t border-zinc-900 border-dotted mt-3 pt-2 text-center text-[7.5px] text-zinc-700 space-y-1.5">
              <div className="flex flex-col items-center">
                <p className="font-serif italic text-[10px] font-bold text-zinc-900 leading-none">Terima Kasih</p>
                <p className="text-[8px] font-semibold text-zinc-700 leading-tight">Stay Sharp &amp; Sampai Jumpa Kembali!</p>
              </div>
              <div className="text-[7.5px] leading-tight space-y-0.5 pt-0.5 border-t border-zinc-200 border-dotted font-serif">
                <p className="font-medium text-zinc-800">Follow Instagram Kami: @gentlemensbarbershop.id</p>
                <p className="font-medium text-zinc-800">Layanan Pelanggan: 0812-3456-7890</p>
              </div>
              
              {/* Closing barber ornament */}
              <div className="flex justify-center text-[10px] text-zinc-900 font-serif pt-1">
                — ✂ —
              </div>
            </div>

          </div>
        </div>

        {/* Buttons & Input */}
        <div className="mt-6 flex flex-col gap-2.5 no-print font-sans">
          {/* Uang Diterima Input for Cash payment */}
          {paymentMethod === 'Cash' && (
            <div className="bg-[#FAF5EE] border border-[#DFCEB8] rounded-2xl p-3.5 space-y-2.5 text-left">
              <label className="text-xs font-bold uppercase tracking-wider text-[#6E5A4B] block">Jumlah Uang Diterima (Cash):</label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-bold text-[#6E5A4B]">Rp</span>
                <input
                  type="number"
                  value={customCashPaid}
                  onChange={(e) => setCustomCashPaid(e.target.value)}
                  placeholder={grandTotal.toString()}
                  className="w-full min-h-[48px] text-base py-2.5 pl-11 pr-3 rounded-xl border border-[#DFCEB8] bg-[#FCF9F4] focus:outline-none focus:border-[#6F4E37] text-[#141414] font-bold"
                />
              </div>
              <div className="flex flex-wrap gap-2 pt-0.5">
                {[grandTotal, Math.ceil(grandTotal / 50000) * 50000, Math.ceil(grandTotal / 100000) * 100000].filter((val, i, self) => self.indexOf(val) === i).map((suggestedVal) => (
                  <button
                    type="button"
                    key={suggestedVal}
                    onClick={() => setCustomCashPaid(suggestedVal.toString())}
                    className="min-h-[44px] px-3 py-1.5 text-xs font-bold bg-[#FCF9F4] border border-[#DFCEB8] text-[#4A3323] rounded-xl hover:border-[#6F4E37] hover:bg-[#6F4E37] hover:text-[#FCF9F4] transition-colors cursor-pointer"
                  >
                    Rp {suggestedVal.toLocaleString('id-ID')}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* WhatsApp Receipt Share (wa.me text + copy) */}
          <div className="bg-[#FAF5EE] border border-[#DFCEB8] rounded-2xl p-3.5 space-y-2.5 text-left">
            <label htmlFor="receipt-wa-phone" className="text-xs font-bold uppercase tracking-wider text-[#4A3323] flex items-center gap-1.5">
              <MessageCircle className="w-4 h-4 text-emerald-700" />
              Kirim Struk via WhatsApp
            </label>
            <input
              id="receipt-wa-phone"
              type="tel"
              inputMode="tel"
              value={waPhoneInput}
              onChange={(e) => {
                setWaPhoneInput(e.target.value);
                if (waError) setWaError(null);
              }}
              placeholder="0812xxxx (kosongkan untuk pilih kontak di WA)"
              className="w-full min-h-[48px] text-base py-2.5 px-3.5 rounded-xl border border-[#DFCEB8] bg-[#FCF9F4] focus:outline-none focus:border-emerald-700 text-[#141414] font-medium placeholder:text-[#9C8B7A]"
            />
            {waError && (
              <p className="text-xs font-bold text-red-700 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{waError}</span>
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleSendWhatsApp}
                className="flex-1 min-h-[46px] bg-emerald-700 text-white font-bold uppercase tracking-wider text-xs sm:text-sm py-2.5 px-3 rounded-xl hover:bg-emerald-800 shadow-premium-sm cursor-pointer flex justify-center items-center gap-2 transition-colors"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                Kirim Struk WA
              </button>
              <button
                type="button"
                onClick={handleCopyWhatsAppText}
                className="min-h-[46px] px-3.5 bg-[#FCF9F4] text-[#4A3323] border border-[#DFCEB8] font-bold uppercase tracking-wider text-xs py-2.5 rounded-xl hover:bg-[#F2E7D8] cursor-pointer flex justify-center items-center gap-1.5 transition-colors shrink-0"
                title="Salin teks struk ke clipboard"
              >
                {waCopied ? <Check className="w-4 h-4 text-emerald-700" /> : <Copy className="w-4 h-4" />}
                {waCopied ? 'Tersalin' : 'Salin'}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="w-full min-h-[48px] bg-[#6F4E37] text-[#FCF9F4] font-bold uppercase tracking-wider text-sm py-3 rounded-xl hover:bg-[#583C29] shadow-premium-sm cursor-pointer flex justify-center items-center gap-2 transition-all duration-150"
          >
            <FileText className="w-4 h-4" />
            Cetak Struk Thermal ({paperSize})
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[48px] bg-[#F5EDE2] text-[#141414] border border-[#DFCEB8] font-bold uppercase tracking-wider text-sm py-3 rounded-xl hover:bg-[#E8D8C3] shadow-premium-sm cursor-pointer transition-all duration-150"
          >
            Tutup &amp; Mulai Transaksi Baru
          </button>

          {!showVoidInput ? (
            <button
              type="button"
              onClick={() => setShowVoidInput(true)}
              className="w-full min-h-[46px] bg-red-50 text-red-700 font-bold uppercase tracking-wider text-xs py-3 rounded-xl hover:bg-red-100 transition-colors border border-red-200 cursor-pointer"
            >
              Void Transaksi (Pembatalan)
            </button>
          ) : (
            <div className="bg-red-50/70 border border-red-200 rounded-2xl p-4 space-y-3 mt-1 text-left">
              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-red-700">Alasan Void Transaksi:</p>
                <input
                  type="text"
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="Contoh: Salah input harga / Salah item..."
                  className="w-full min-h-[48px] text-base p-3 rounded-xl border border-[#DFCEB8] bg-[#FCF9F4] focus:outline-none focus:border-[#6F4E37] text-[#141414] font-medium placeholder:text-[#9C8B7A]"
                />
              </div>

              {userRole === 'Owner/Manager' ? (
                <p className="text-xs font-semibold text-[#4A3323] bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl px-3 py-2">
                  Mode Owner/Manager: Void akan langsung disetujui atas nama akun Anda.
                </p>
              ) : (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-red-700 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" />
                    PIN / Kode Persetujuan Owner (6 Digit):
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={voidPin}
                    onChange={(e) => setVoidPin && setVoidPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full min-h-[48px] text-base p-3 rounded-xl border border-[#DFCEB8] bg-[#FCF9F4] focus:outline-none focus:border-[#6F4E37] text-[#141414] font-mono tracking-[0.25em] placeholder:text-[#9C8B7A]"
                  />
                  <p className="text-xs text-[#6E5A4B] leading-snug">
                    Minta Owner mengetik PIN tetap di perangkat ini atau kirim Kode 1× Pakai (5 menit) dari menu Pengaturan Owner.
                  </p>
                </div>
              )}

              {voidError && (
                <div className="p-2.5 rounded-xl bg-red-100 border border-red-300 text-red-800 text-xs font-bold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{voidError}</span>
                </div>
              )}

              <div className="flex gap-2 font-sans">
                <button
                  type="button"
                  onClick={() => setShowVoidInput(false)}
                  className="flex-1 min-h-[44px] bg-[#FCF9F4] border border-[#DFCEB8] text-[#4A3323] font-bold uppercase tracking-wider text-xs py-2 rounded-xl cursor-pointer hover:bg-[#F5EDE2]"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleVoidTransaction}
                  disabled={
                    isVoiding ||
                    !voidReason.trim() ||
                    (userRole !== 'Owner/Manager' && voidPin.replace(/\D/g, '').length !== 6)
                  }
                  className="flex-1 min-h-[44px] bg-red-600 text-white font-bold uppercase tracking-wider text-xs py-2 rounded-xl cursor-pointer hover:bg-red-700 disabled:opacity-50"
                >
                  {isVoiding ? 'Memproses...' : 'Konfirmasi'}
                </button>
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
