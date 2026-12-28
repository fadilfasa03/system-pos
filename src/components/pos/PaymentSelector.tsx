import React from 'react';
import { Banknote, QrCode, CreditCard } from 'lucide-react';

type PaymentMethod = 'Cash' | 'QRIS' | 'Bank Transfer';

interface PaymentSelectorProps {
  paymentMethod: PaymentMethod;
  setPaymentMethod: (method: PaymentMethod) => void;
}

export default function PaymentSelector({
  paymentMethod,
  setPaymentMethod,
}: PaymentSelectorProps) {
  
  const paymentTabs: { id: PaymentMethod; label: string; icon: React.ReactNode }[] = [
    { id: 'Cash', label: 'Tunai', icon: <Banknote className="w-3.5 h-3.5" /> },
    { id: 'QRIS', label: 'QRIS', icon: <QrCode className="w-3.5 h-3.5" /> },
    { id: 'Bank Transfer', label: 'Transfer', icon: <CreditCard className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="border-t border-[#DFCEB8] bg-[#FAF5EE] font-sans flex-shrink-0">
      <div className="px-4 pt-3 pb-1.5">
        <p className="text-xs font-bold uppercase tracking-widest text-[#6E5A4B]">Metode Pembayaran</p>
      </div>
      <div className="px-4 pb-3">
        <div className="bg-[#EFE3D3] rounded-xl p-1 border border-[#DFCEB8] flex gap-1 relative overflow-hidden">
          {paymentTabs.map((tab) => {
            const isActive = paymentMethod === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPaymentMethod(tab.id)}
                className={`flex-1 min-h-[46px] py-2 px-1.5 text-xs font-bold uppercase rounded-lg transition-all duration-150 flex items-center justify-center gap-1.5 cursor-pointer border-none ${
                  isActive
                    ? 'bg-[#6F4E37] shadow-[0_4px_12px_rgba(111,78,55,0.28)] text-[#FCF9F4]'
                    : 'bg-transparent text-[#6E5A4B] hover:bg-[#FCF9F4] hover:text-[#141414]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
