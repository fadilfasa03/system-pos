import React, { useState, useMemo } from 'react';
import { 
  Plus, 
  Search, 
  Trash2, 
  X, 
  AlertCircle,
  Scissors,
  Wifi
} from 'lucide-react';
import { Treatment } from '../types';

interface ServiceCatalogViewProps {
  treatments: Treatment[];
  onAddTreatment: (treatment: Treatment) => Promise<void> | void;
  onDeleteTreatment: (id: string) => void;
  userRole?: string;
}

export default function ServiceCatalogView({ treatments, onAddTreatment, onDeleteTreatment, userRole }: ServiceCatalogViewProps) {
  const [activeCategory, setActiveCategory] = useState('Semua');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Form states
  const [formData, setFormData] = useState<{
    nama_layanan: string;
    kategori: string;
    harga_jual: number | '';
    duration: number;
    description: string;
  }>({
    nama_layanan: '',
    kategori: 'Potong Rambut',
    harga_jual: '',
    duration: 30,
    description: ''
  });

  // Categories list (barbershop services)
  const categories = ['Semua', 'Potong Rambut', 'Cukur & Jenggot', 'Keramas & Perawatan', 'Pewarnaan Rambut'];

  // Handle inputs
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: name === 'harga_jual' || name === 'duration' 
        ? (value === '' ? '' : Number(value)) 
        : value
    }));
  };

  // Check validation error
  const isPriceInvalid = formData.harga_jual === '' || Number(formData.harga_jual) <= 0;
  const showPriceError = formData.harga_jual !== '' && Number(formData.harga_jual) <= 0;

  // Search & Filter Memo
  const filteredTreatments = useMemo(() => {
    return treatments.filter(t => {
      const matchesSearch = t.nama_layanan.toLowerCase().includes(searchTerm.toLowerCase()) || 
                            t.kategori.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesCategory = activeCategory === 'Semua' || t.kategori === activeCategory;
      return matchesSearch && matchesCategory;
    });
  }, [treatments, activeCategory, searchTerm]);

  // Form Submit handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPriceInvalid) return;

    const newTreatment: Treatment = {
      id: crypto.randomUUID(),
      nama_layanan: formData.nama_layanan || 'Potong Rambut Klasik',
      kategori: formData.kategori,
      harga_jual: Number(formData.harga_jual),
      description: formData.description || 'Layanan grooming & barbershop profesional.',
      availableOffline: true,
      icon: 'content_cut'
    };

    try {
      setIsSaving(true);
      setSubmitError(null);
      await onAddTreatment(newTreatment);
      setIsDrawerOpen(false);
      
      setFormData({
        nama_layanan: '',
        kategori: 'Potong Rambut',
        harga_jual: '',
        duration: 30,
        description: ''
      });
    } catch (err: any) {
      console.error("Gagal menyimpan layanan ke Supabase:", err);
      setSubmitError(err.message || 'Gagal menyimpan layanan ke server cloud.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenDrawer = () => {
    setSubmitError(null);
    setIsSaving(false);
    setFormData({
      nama_layanan: '',
      kategori: 'Potong Rambut',
      harga_jual: '',
      duration: 30,
      description: ''
    });
    setIsDrawerOpen(true);
  };

  return (
    <div className="space-y-6 font-sans" id="service-catalog-view">
      {/* Header Panel */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-[#FCF9F4] rounded-2xl p-5 shadow-premium-sm border border-[#DFCEB8]">
        <div>
          <h2 className="text-xl font-bold text-[#141414] tracking-tight font-display">Katalog Layanan Barbershop</h2>
          <p className="text-base text-[#6E5A4B] font-normal mt-0.5">Kelola layanan potong rambut, cukur jenggot, keramas, pewarnaan, dan kebijakan harga.</p>
        </div>

        {userRole !== 'Terapis' ? (
          <button 
            type="button"
            onClick={handleOpenDrawer}
            className="min-h-[44px] flex items-center gap-2 px-4 py-2 bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] hover:shadow-premium-md transition-all font-bold rounded-xl shadow-premium-sm text-sm cursor-pointer flex-shrink-0"
          >
            <Plus className="w-4 h-4" />
            Tambah Layanan Baru
          </button>
        ) : (
          <div className="text-xs bg-[#FAF5EE] text-[#7A6758] border border-[#DFCEB8] px-3.5 py-2.5 rounded-xl font-bold opacity-80 self-end">
            Katalog terkunci (Mode Kapster)
          </div>
        )}
      </div>

      {/* Nav Tabs & Search bar */}
      <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-4 border-b border-[#DFCEB8]">
        <div className="flex gap-2 sm:gap-4 -mb-[1px] overflow-x-auto w-full lg:w-auto">
          {categories.map((cat) => (
            <button
              type="button"
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`font-bold text-sm min-h-[44px] pb-3 pt-2 px-2.5 whitespace-nowrap transition-all border-b-2 cursor-pointer ${
                activeCategory === cat ? 'text-[#6F4E37] border-[#6F4E37]' 
                  : 'text-[#6E5A4B] border-transparent hover:text-[#141414]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72 pb-3 lg:pb-2">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E5A4B] w-4 h-4" />
          <input 
            type="text"
            placeholder="Cari layanan barbershop..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full min-h-[46px] bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl py-2.5 pl-10 pr-4 text-base font-medium focus:outline-none focus:border-[#6F4E37] text-[#141414] placeholder:text-[#9C8B7A]"
          />
        </div>
      </div>

      {/* Grid of Service Cards: 2 cols portrait, 3 cols landscape */}
      <div className="grid grid-cols-1 md:grid-cols-2 @[840px]:grid-cols-3 gap-5">
        {filteredTreatments.map((treatment) => (
          <div 
            key={treatment.id} 
            className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl p-6 shadow-premium-sm hover:shadow-premium-md hover:border-[#6F4E37] transition-all duration-300 relative overflow-hidden group flex flex-col justify-between"
          >
            <div>
              <div className="flex justify-between items-start gap-2 mb-3.5">
                <span className="px-2.5 py-1 rounded-md text-xs font-bold tracking-wider uppercase border bg-[#F5EDE2] text-[#6F4E37] border-[#DFCEB8]">
                  {treatment.kategori}
                </span>

                {/* Always visible for touch devices (no hover dependency) */}
                {userRole !== 'Terapis' && (
                  <button 
                    type="button"
                    aria-label={`Hapus layanan ${treatment.nama_layanan}`}
                    onClick={() => onDeleteTreatment(treatment.id)}
                    className="min-w-[44px] min-h-[44px] -mt-1.5 -mr-1.5 flex items-center justify-center text-red-600 bg-red-50/70 border border-red-200/80 hover:text-white hover:bg-red-600 hover:border-red-600 rounded-xl cursor-pointer transition-colors flex-shrink-0"
                    title="Hapus Layanan"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              <h3 className="text-base font-bold text-[#141414] mb-2">{treatment.nama_layanan}</h3>
              <p className="text-base text-[#6E5A4B] mb-4 leading-relaxed font-normal">{treatment.description}</p>
            </div>

            <div className="flex items-center justify-between border-t border-[#DFCEB8]/70 pt-4 mt-4 gap-2">
              <span className="text-base font-bold text-[#4A3323] font-mono bg-[#F5EDE2] px-3 py-1 rounded-md border border-[#DFCEB8]">
                Rp {treatment.harga_jual.toLocaleString('id-ID')}
              </span>
              <div className="flex items-center gap-1.5 text-emerald-700 font-bold" title="Offline Available">
                <Wifi className="w-4 h-4" />
                <span className="text-xs uppercase tracking-wider">Offline Ok</span>
              </div>
            </div>
          </div>
        ))}

        {filteredTreatments.length === 0 && (
          <div className="col-span-full py-16 text-center text-base text-[#6E5A4B] font-semibold">
            Tidak ada katalog layanan yang ditemukan untuk kategori &quot;{activeCategory}&quot;.
          </div>
        )}
      </div>

      {/* Drawer Overlay Modal */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div 
            className="absolute inset-0 bg-black/50 backdrop-blur-xs transition-opacity" 
            onClick={() => setIsDrawerOpen(false)}
          />

          {/* Form Panel */}
          <div className="relative w-full md:max-w-[520px] h-full bg-[#FCF9F4] shadow-premium-lg flex flex-col border-l border-[#DFCEB8] rounded-t-3xl md:rounded-t-none md:rounded-l-3xl overflow-hidden anim-slide-in">
            {/* Header */}
            <div className="flex justify-between items-center px-6 sm:px-8 py-5 border-b border-[#DFCEB8] bg-[#FAF5EE]">
              <h2 className="text-lg font-bold text-[#141414] flex items-center gap-2 font-display">
                <Scissors className="w-5 h-5 text-[#6F4E37]" />
                Tambah Layanan Baru
              </h2>
              <button 
                type="button"
                aria-label="Tutup form layanan"
                onClick={() => setIsDrawerOpen(false)}
                className="text-[#6E5A4B] hover:text-[#141414] transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-[#E8D8C3] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit} className="flex-grow flex flex-col justify-between overflow-hidden">
              <div className="flex-1 overflow-y-auto px-6 sm:px-8 py-6 space-y-5 text-base">
                {submitError && (
                  <div className="bg-red-50 border border-red-200 p-4 rounded-xl text-red-700 font-bold flex flex-col gap-1 mt-1">
                    <span className="flex items-center gap-1.5 text-red-600 text-xs uppercase tracking-widest font-bold">
                      <AlertCircle className="w-4 h-4 text-red-600" />
                      Gagal Menyimpan!
                    </span>
                    <p className="text-sm font-bold leading-relaxed">{submitError}</p>
                  </div>
                )}

                {/* Field: Service Name */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">Nama Layanan *</label>
                  <input 
                    type="text"
                    required
                    name="nama_layanan"
                    value={formData.nama_layanan}
                    onChange={handleInputChange}
                    placeholder="Contoh: Potong Rambut Fade & Styling"
                    className="w-full min-h-[48px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-4 py-3 font-medium text-base text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all"
                  />
                </div>

                {/* Field: Category */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">Kategori *</label>
                  <select 
                    name="kategori"
                    value={formData.kategori}
                    onChange={handleInputChange}
                    className="w-full min-h-[48px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-4 py-3 font-medium text-base text-[#141414] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all cursor-pointer"
                  >
                    <option value="Potong Rambut">Potong Rambut</option>
                    <option value="Cukur & Jenggot">Cukur &amp; Jenggot</option>
                    <option value="Keramas & Perawatan">Keramas &amp; Perawatan</option>
                    <option value="Pewarnaan Rambut">Pewarnaan Rambut</option>
                  </select>
                </div>

                {/* Field: Price */}
                <div className="space-y-1.5 relative">
                  <label className={`block text-xs font-bold uppercase tracking-wider ${showPriceError ? 'text-red-600' : 'text-[#4A3323]'}`}>
                    Harga Jual (IDR) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[#6E5A4B] font-bold text-base">Rp</span>
                    <input 
                      type="number"
                      name="harga_jual"
                      required
                      placeholder="0"
                      value={formData.harga_jual}
                      onChange={handleInputChange}
                      className={`w-full min-h-[48px] rounded-xl pl-12 pr-10 py-3 text-base font-medium focus:outline-none transition-all ${
                        showPriceError 
                          ? 'bg-red-50 border-2 border-red-500 text-red-700 focus:ring-2 focus:ring-red-500/20' 
                          : 'bg-[#FAF5EE] border border-[#DFCEB8] text-[#141414] focus:border-[#6F4E37]'
                      }`}
                    />
                    {showPriceError && (
                      <span className="absolute right-4 top-1/2 -translate-y-1/2 text-red-600">
                        <AlertCircle className="w-4 h-4" />
                      </span>
                    )}
                  </div>
                  {showPriceError && (
                    <p className="text-sm text-red-700 bg-red-50 border border-red-200 p-3 rounded-xl mt-1.5 font-bold flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                      Harga mustahil: Nilai minus atau nol dilarang oleh aturan Supabase Catalog.
                    </p>
                  )}
                </div>

                {/* Field: Duration */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#4A3323]">Durasi Pengerjaan (Menit)</label>
                  <input 
                    type="number"
                    name="duration"
                    value={formData.duration}
                    onChange={handleInputChange}
                    placeholder="30"
                    className="w-full min-h-[48px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-4 py-3 text-base font-medium text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all"
                  />
                </div>

                {/* Field: Description */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#4A3323]">Deskripsi Layanan</label>
                  <textarea 
                    name="description"
                    rows={3}
                    value={formData.description}
                    onChange={handleInputChange}
                    placeholder="Contoh: Potong rambut klasik + hot towel & styling pomade..."
                    className="w-full bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-4 py-3 text-base font-medium text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] resize-none transition-all shadow-premium-sm"
                  />
                </div>
              </div>

              {/* Drawer Footer */}
              <div className="px-6 sm:px-8 py-5 border-t border-[#DFCEB8] flex justify-end gap-3.5 bg-[#FAF5EE]">
                <button 
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-sm text-[#4A3323] bg-[#F5EDE2] border border-[#DFCEB8] hover:bg-[#E8D8C3] transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button 
                  type="submit"
                  disabled={isPriceInvalid || isSaving}
                  className={`min-h-[48px] px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-sm transition-all cursor-pointer ${
                    isPriceInvalid || isSaving
                      ? 'bg-[#E5D7C6] text-[#9C8B7A] border border-[#DFCEB8] cursor-not-allowed opacity-70 shadow-none' 
                      : 'bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] shadow-premium-sm hover:shadow-premium-md'
                  }`}
                >
                  {isSaving ? 'Menyimpan...' : 'Simpan Layanan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
