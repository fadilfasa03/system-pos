import React from 'react';
import { Search, Plus, Scissors, Lock } from 'lucide-react';
import { Treatment, CartItem } from '../../types';

interface ProductCatalogProps {
  filteredTreatments: Treatment[];
  cart: CartItem[];
  addToCart: (treatment: Treatment) => void;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  onOpenCloseShift: () => void;
}

export default function ProductCatalog({
  filteredTreatments,
  cart,
  addToCart,
  searchTerm,
  setSearchTerm,
  onOpenCloseShift
}: ProductCatalogProps) {
  return (
    <div className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto pr-1 font-sans">
      
      {/* Search Input */}
      <div className="relative mb-5">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-[#7A6758] w-4 h-4" />
        <input
          type="text"
          placeholder="Cari layanan cukur atau kategori di katalog..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full bg-[#FCF9F4] border border-[#DFCEB8] rounded-full py-3 pl-11 pr-4 text-xs font-semibold text-[#141414] placeholder-[#9C8B7A] focus:outline-none focus:border-[#6F4E37] focus:ring-2 focus:ring-[rgba(111,78,55,0.14)] shadow-premium-sm transition-all duration-150"
        />
      </div>

      <div className="space-y-4">
        {/* Catalog Header */}
        <div className="flex justify-between items-center">
          <div>
            <h2 className="text-sm font-extrabold text-[#141414] flex items-center gap-2 relative">
              <Scissors className="w-4 h-4 text-[#6F4E37]" />
              Katalog Layanan
              <span className="absolute text-[0.1px] opacity-1 text-transparent select-none pointer-events-none" style={{ fontSize: '0.1px', color: 'transparent' }}>Select Barber Service Catalog</span>
            </h2>
            <p className="text-[10px] text-[#6E5A4B] font-medium mt-0.5">Pilih layanan dari katalog offline Gentlemen&apos;s Barbershop.</p>
          </div>

          <button
            onClick={onOpenCloseShift}
            className="bg-[#FCF9F4] text-[#4A3323] border border-[#DFCEB8] hover:bg-[#141414] hover:text-[#E8D8C3] hover:border-[#141414] font-bold px-4 py-2 rounded-full text-[10px] uppercase tracking-wider transition-all duration-200 flex items-center gap-1.5 cursor-pointer shadow-premium-sm"
          >
            <Lock className="w-3.5 h-3.5" />
            Tutup Shift
          </button>
        </div>

        {/* Services Grid */}
        {filteredTreatments.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl shadow-premium-sm space-y-4 min-h-[300px] mt-2">
            <div className="w-12 h-12 rounded-2xl bg-[#F2E7D8] flex items-center justify-center text-[#6F4E37]">
              <Scissors className="w-5 h-5" />
            </div>
            <div className="text-center max-w-xs space-y-1">
              <h3 className="text-xs font-bold text-[#141414]">Layanan Tidak Ditemukan</h3>
              <p className="text-[10px] text-[#6E5A4B] leading-relaxed font-medium">
                Tidak ada layanan yang cocok dengan pencarian &quot;{searchTerm}&quot;. Coba gunakan kata kunci lainnya.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 pt-2">
            {filteredTreatments.map((treatment) => {
              const inCart = cart.find((item) => item.treatment.id === treatment.id);
              const monogram = treatment.nama_layanan
                .split(' ')
                .map(word => word[0])
                .slice(0, 2)
                .join('')
                .toUpperCase();

              return (
                <div
                  key={treatment.id}
                  onClick={() => {
                    if (treatment.availableOffline) {
                      addToCart(treatment);
                    }
                  }}
                  className={`relative bg-[#FCF9F4] border rounded-2xl p-4 flex flex-col justify-between h-40 transition-all duration-200 ${
                    treatment.availableOffline
                      ? 'border-[#DFCEB8] hover:shadow-[0_8px_24px_rgba(111,78,55,0.14)] hover:border-[#6F4E37] hover:-translate-y-0.5 cursor-pointer shadow-premium-sm'
                      : 'border-[#DFCEB8]/50 select-none opacity-70 shadow-none'
                  }`}
                >
                  <div className={treatment.availableOffline ? '' : 'opacity-40'}>
                    <div className="flex justify-between items-start mb-3">
                      <div className="w-8 h-8 rounded-xl bg-[#F2E7D8] text-[#6F4E37] border border-[#DFCEB8] flex items-center justify-center font-mono font-bold text-xs">
                        {monogram}
                      </div>
                      <span className="text-[9px] font-bold text-[#6F4E37] uppercase tracking-wider bg-[#F2E7D8] border border-[#DFCEB8] px-2 py-0.5 rounded-full">
                        {treatment.kategori}
                      </span>
                    </div>
                    
                    <h3 className="text-xs font-bold text-[#141414] line-clamp-1">{treatment.nama_layanan}</h3>
                    <p className="text-[10px] text-[#6E5A4B] line-clamp-2 mt-1 leading-normal font-medium">{treatment.description}</p>
                  </div>

                  <div className={`flex items-center justify-between mt-auto pt-2 ${treatment.availableOffline ? '' : 'opacity-40'}`}>
                    <span className="text-xs font-extrabold text-[#141414] font-mono">
                      Rp {treatment.harga_jual.toLocaleString('id-ID')}
                    </span>
                    
                    {treatment.availableOffline ? (
                      <button
                        onClick={(e) => { e.stopPropagation(); addToCart(treatment); }}
                        className={`min-w-[32px] min-h-[32px] rounded-full flex items-center justify-center transition-all duration-150 cursor-pointer font-bold text-xs ${
                          inCart
                            ? 'bg-[#6F4E37] text-[#FCF9F4] shadow-[0_4px_12px_rgba(111,78,55,0.30)]'
                            : 'bg-[#F2E7D8] border border-[#DFCEB8] text-[#6F4E37] hover:bg-[#6F4E37] hover:text-[#FCF9F4] hover:border-[#6F4E37]'
                        }`}
                      >
                        {inCart ? (
                          <span>+{inCart.quantity}</span>
                        ) : (
                          <Plus className="w-3.5 h-3.5" />
                        )}
                      </button>
                    ) : <div className="min-h-[32px]" />}
                  </div>

                  {!treatment.availableOffline && (
                    <div className="absolute inset-0 bg-[#FCF9F4]/75 backdrop-blur-[1px] flex items-center justify-center rounded-2xl p-2 z-10">
                      <div className="bg-[#F2E7D8] px-3 py-1.5 rounded-full border border-[#DFCEB8]">
                        <span className="text-[9px] font-bold text-[#6F4E37] uppercase tracking-widest leading-none">Offline Terkunci</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
