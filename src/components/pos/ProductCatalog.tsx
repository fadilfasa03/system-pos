import React from 'react';
import { Search, Plus, Scissors, Package, Lock, AlertTriangle } from 'lucide-react';
import { Treatment, CartItem } from '../../types';

interface ProductCatalogProps {
  filteredTreatments: Treatment[];
  cart: CartItem[];
  addToCart: (treatment: Treatment) => void;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  catalogTypeFilter: 'all' | 'service' | 'retail';
  setCatalogTypeFilter: (filter: 'all' | 'service' | 'retail') => void;
  onOpenCloseShift: () => void;
}

export default function ProductCatalog({
  filteredTreatments,
  cart,
  addToCart,
  searchTerm,
  setSearchTerm,
  catalogTypeFilter,
  setCatalogTypeFilter,
  onOpenCloseShift
}: ProductCatalogProps) {
  return (
    <div className="@container flex-1 flex flex-col min-w-0 lg:h-full lg:overflow-y-auto lg:pr-1 font-sans">

      {/* Search Input */}
      <div className="relative mb-3">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-[#7A6758] w-5 h-5" />
        <input
          type="text"
          placeholder="Cari layanan cukur, produk ritel, atau SKU..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full min-h-[48px] bg-[#FCF9F4] border border-[#DFCEB8] rounded-full py-3 pl-12 pr-4 text-base font-medium text-[#141414] placeholder-[#9C8B7A] focus:outline-none focus:border-[#6F4E37] focus:ring-2 focus:ring-[rgba(111,78,55,0.14)] shadow-premium-sm transition-all duration-150"
        />
      </div>

      {/* Type Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4">
        <div className="inline-flex bg-[#FAF5EE] border border-[#DFCEB8] p-1 rounded-xl shadow-premium-sm">
          {[
            { id: 'all' as const, label: 'Semua' },
            { id: 'service' as const, label: 'Jasa Cukur' },
            { id: 'retail' as const, label: 'Produk Ritel' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCatalogTypeFilter(tab.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                catalogTypeFilter === tab.id
                  ? 'bg-[#6F4E37] text-[#FCF9F4] shadow-sm'
                  : 'text-[#6E5A4B] hover:text-[#141414]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onOpenCloseShift}
          className="min-h-[44px] bg-[#FCF9F4] text-[#4A3323] border border-[#DFCEB8] hover:bg-[#141414] hover:text-[#E8D8C3] hover:border-[#141414] font-bold px-4 py-2 rounded-full text-xs uppercase tracking-wider transition-all duration-200 flex items-center gap-2 cursor-pointer shadow-premium-sm flex-shrink-0"
        >
          <Lock className="w-4 h-4" />
          Tutup Shift
        </button>
      </div>

      <div className="space-y-4">
        {/* Catalog Header */}
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-[#141414] flex items-center gap-2 relative">
              {catalogTypeFilter === 'retail' ? (
                <Package className="w-4 h-4 text-[#6F4E37] flex-shrink-0" />
              ) : (
                <Scissors className="w-4 h-4 text-[#6F4E37] flex-shrink-0" />
              )}
              {catalogTypeFilter === 'retail'
                ? 'Katalog Produk Ritel'
                : catalogTypeFilter === 'service'
                  ? 'Katalog Layanan Cukur'
                  : 'Katalog Layanan & Produk'}
              <span className="absolute text-[0.1px] opacity-1 text-transparent select-none pointer-events-none" style={{ fontSize: '0.1px', color: 'transparent' }}>Select Barber Service Catalog</span>
            </h2>
            <p className="text-sm text-[#6E5A4B] font-normal mt-0.5">
              Pilih layanan jasa atau produk ritel dari katalog Gentlemen&apos;s Barbershop.
            </p>
          </div>
        </div>

        {/* Services & Retail Grid */}
        {filteredTreatments.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-10 bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl shadow-premium-sm space-y-4 min-h-[260px] mt-2">
            <div className="w-12 h-12 rounded-2xl bg-[#F2E7D8] flex items-center justify-center text-[#6F4E37]">
              {catalogTypeFilter === 'retail' ? <Package className="w-6 h-6" /> : <Scissors className="w-6 h-6" />}
            </div>
            <div className="text-center max-w-sm space-y-1">
              <h3 className="text-base font-bold text-[#141414]">Item Tidak Ditemukan</h3>
              <p className="text-base text-[#6E5A4B] leading-relaxed font-normal">
                {searchTerm
                  ? `Tidak ada item yang cocok dengan pencarian "${searchTerm}".`
                  : 'Belum ada item pada kategori ini. Tambahkan melalui menu Katalog Layanan.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 lg:@[470px]:grid-cols-2 lg:@[680px]:grid-cols-3 gap-3.5 pt-1 pb-2">
            {filteredTreatments.map((treatment) => {
              const inCart = cart.find((item) => item.treatment.id === treatment.id);
              const isRetail = treatment.item_type === 'retail';
              const totalStock = isRetail ? Math.max(0, treatment.stock_qty ?? 0) : null;
              const remainingStock = totalStock !== null ? Math.max(0, totalStock - (inCart?.quantity || 0)) : null;
              const minAlert = treatment.min_stock_alert ?? 5;
              const isOutOfStock = isRetail && totalStock === 0;
              const isAtStockCap = isRetail && totalStock !== null && (inCart?.quantity || 0) >= totalStock;
              const isLowStock = isRetail && totalStock !== null && totalStock > 0 && totalStock <= minAlert;
              const isDisabled = !treatment.availableOffline || isOutOfStock || isAtStockCap;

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
                    if (!isDisabled) {
                      addToCart(treatment);
                    }
                  }}
                  className={`relative bg-[#FCF9F4] border rounded-2xl p-4 flex flex-col justify-between min-h-[184px] transition-all duration-200 ${
                    !treatment.availableOffline || isOutOfStock
                      ? 'border-[#DFCEB8]/60 select-none opacity-75 shadow-none'
                      : isAtStockCap
                        ? 'border-amber-300 shadow-premium-sm'
                        : 'border-[#DFCEB8] hover:shadow-[0_8px_24px_rgba(111,78,55,0.14)] hover:border-[#6F4E37] active:scale-[0.99] cursor-pointer shadow-premium-sm'
                  }`}
                >
                  <div className={treatment.availableOffline && !isOutOfStock ? '' : 'opacity-50'}>
                    <div className="flex justify-between items-start gap-2 mb-3">
                      <div
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center font-mono font-bold text-xs flex-shrink-0 ${
                          isRetail
                            ? 'bg-[#141414] text-[#E8D8C3] border-[#141414]'
                            : 'bg-[#F2E7D8] text-[#6F4E37] border-[#DFCEB8]'
                        }`}
                      >
                        {isRetail ? <Package className="w-4 h-4" /> : monogram}
                      </div>
                      <div className="flex flex-col items-end gap-1 min-w-0">
                        <span className="text-[11px] font-bold text-[#6F4E37] uppercase tracking-wider bg-[#F2E7D8] border border-[#DFCEB8] px-2.5 py-0.5 rounded-full text-right leading-tight max-w-full truncate">
                          {treatment.kategori}
                        </span>
                        {isRetail && (
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border font-mono ${
                              isOutOfStock
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : isLowStock || remainingStock === 0
                                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {(isLowStock || isOutOfStock) && <AlertTriangle className="w-3 h-3" />}
                            {isOutOfStock ? 'Stok Habis' : `Stok: ${remainingStock}`}
                          </span>
                        )}
                      </div>
                    </div>

                    <h3 className="text-base font-bold text-[#141414] leading-snug line-clamp-2">{treatment.nama_layanan}</h3>
                    <p className="text-sm text-[#6E5A4B] line-clamp-2 mt-1 leading-relaxed font-normal">{treatment.description}</p>
                  </div>

                  <div className={`flex items-center justify-between gap-2 mt-auto pt-3 ${treatment.availableOffline && !isOutOfStock ? '' : 'opacity-50'}`}>
                    <span className="text-base font-extrabold text-[#141414] font-mono">
                      Rp {treatment.harga_jual.toLocaleString('id-ID')}
                    </span>

                    {treatment.availableOffline && !isOutOfStock ? (
                      <button
                        type="button"
                        disabled={isAtStockCap}
                        aria-label={`Tambah ${treatment.nama_layanan} ke keranjang`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!isAtStockCap) addToCart(treatment);
                        }}
                        className={`min-w-[44px] min-h-[44px] px-2.5 rounded-full flex items-center justify-center transition-all duration-150 font-bold text-sm flex-shrink-0 ${
                          isAtStockCap
                            ? 'bg-amber-100 text-amber-800 border border-amber-300 cursor-not-allowed'
                            : inCart
                              ? 'bg-[#6F4E37] text-[#FCF9F4] shadow-[0_4px_12px_rgba(111,78,55,0.30)] cursor-pointer'
                              : 'bg-[#F2E7D8] border border-[#DFCEB8] text-[#6F4E37] hover:bg-[#6F4E37] hover:text-[#FCF9F4] hover:border-[#6F4E37] cursor-pointer'
                        }`}
                      >
                        {inCart ? (
                          <span>{isAtStockCap ? `Maks ${inCart.quantity}` : `+${inCart.quantity}`}</span>
                        ) : (
                          <Plus className="w-4 h-4" />
                        )}
                      </button>
                    ) : <div className="min-h-[44px]" />}
                  </div>

                  {!treatment.availableOffline && (
                    <div className="absolute inset-0 bg-[#FCF9F4]/75 backdrop-blur-[1px] flex items-center justify-center rounded-2xl p-2 z-10">
                      <div className="bg-[#F2E7D8] px-3 py-1.5 rounded-full border border-[#DFCEB8]">
                        <span className="text-xs font-bold text-[#6F4E37] uppercase tracking-widest leading-none">Offline Terkunci</span>
                      </div>
                    </div>
                  )}

                  {treatment.availableOffline && isOutOfStock && (
                    <div className="absolute inset-0 bg-[#FCF9F4]/65 backdrop-blur-[0.5px] flex items-center justify-center rounded-2xl p-2 z-10 pointer-events-none">
                      <div className="bg-red-50 px-3 py-1.5 rounded-full border border-red-200 shadow-xs">
                        <span className="text-xs font-bold text-red-700 uppercase tracking-widest leading-none">Stok Habis</span>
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
