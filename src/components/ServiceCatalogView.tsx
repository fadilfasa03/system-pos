import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Plus,
  Search,
  Trash2,
  Pencil,
  X,
  AlertCircle,
  Scissors,
  Package,
  PackagePlus,
  History,
  Wifi,
  AlertTriangle,
  CheckCircle2,
  ArrowUpRight,
  ArrowDownRight,
  RefreshCw,
  Clock
} from 'lucide-react';
import { Treatment, StockMovement, CatalogItemType } from '../types';

interface ServiceCatalogViewProps {
  treatments: Treatment[];
  onAddTreatment: (treatment: Treatment) => Promise<void> | void;
  onUpdateTreatment: (treatment: Treatment) => Promise<void> | void;
  onDeleteTreatment: (id: string) => void;
  onAdjustStock: (
    serviceId: string,
    changeQty: number,
    reason: 'restock' | 'adjustment',
    note?: string
  ) => Promise<{ success: boolean; message: string; newStock?: number }>;
  isOnline?: boolean;
  userRole?: string;
}

const SERVICE_CATEGORIES = [
  'Potong Rambut',
  'Cukur & Jenggot',
  'Keramas & Perawatan',
  'Pewarnaan Rambut'
];

const RETAIL_CATEGORIES = [
  'Produk Ritel',
  'Pomade & Styling',
  'Perawatan Rambut & Jenggot',
  'Aksesoris Barbershop'
];

const MOVEMENT_LABELS: Record<StockMovement['reason'], { label: string; badgeClass: string }> = {
  initial: { label: 'Stok Awal', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200' },
  sale: { label: 'Penjualan POS', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  void_restore: { label: 'Kembali (Void)', badgeClass: 'bg-purple-50 text-purple-700 border-purple-200' },
  restock: { label: 'Restock', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  adjustment: { label: 'Koreksi', badgeClass: 'bg-[#F2E7D8] text-[#4A3323] border-[#DFCEB8]' }
};

export default function ServiceCatalogView({
  treatments,
  onAddTreatment,
  onUpdateTreatment,
  onDeleteTreatment,
  onAdjustStock,
  isOnline = true,
  userRole
}: ServiceCatalogViewProps) {
  const canManageCatalog = userRole === 'Owner/Manager';

  const [typeFilter, setTypeFilter] = useState<'all' | 'service' | 'retail'>('all');
  const [activeCategory, setActiveCategory] = useState('Semua');
  const [searchTerm, setSearchTerm] = useState('');

  // Add / Edit Drawer state
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Treatment | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [formData, setFormData] = useState<{
    item_type: CatalogItemType;
    nama_layanan: string;
    kategori: string;
    harga_jual: number | '';
    duration: number | '';
    stock_qty: number | '';
    min_stock_alert: number | '';
    sku: string;
    description: string;
  }>({
    item_type: 'service',
    nama_layanan: '',
    kategori: 'Potong Rambut',
    harga_jual: '',
    duration: 30,
    stock_qty: 10,
    min_stock_alert: 5,
    sku: '',
    description: ''
  });

  // Stock Management & History Modal state
  const [stockModalItemId, setStockModalItemId] = useState<string | null>(null);
  const [adjustMode, setAdjustMode] = useState<'restock' | 'adjustment'>('restock');
  const [adjustDirection, setAdjustDirection] = useState<'add' | 'subtract'>('add');
  const [adjustQty, setAdjustQty] = useState<number | ''>('');
  const [adjustNote, setAdjustNote] = useState('');
  const [isAdjusting, setIsAdjusting] = useState(false);
  const [adjustFeedback, setAdjustFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [isLoadingMovements, setIsLoadingMovements] = useState(false);
  const [movementsError, setMovementsError] = useState<string | null>(null);

  const stockModalItem = useMemo(
    () => (stockModalItemId ? treatments.find((t) => t.id === stockModalItemId) || null : null),
    [stockModalItemId, treatments]
  );

  // Dynamic category tabs based on selected typeFilter
  const categoryTabs = useMemo(() => {
    if (typeFilter === 'service') return ['Semua', ...SERVICE_CATEGORIES];
    if (typeFilter === 'retail') return ['Semua', ...RETAIL_CATEGORIES];
    return ['Semua', ...SERVICE_CATEGORIES, 'Produk Ritel'];
  }, [typeFilter]);

  useEffect(() => {
    if (!categoryTabs.includes(activeCategory)) {
      setActiveCategory('Semua');
    }
  }, [categoryTabs, activeCategory]);

  // Retail stock counters for header summary
  const stockSummary = useMemo(() => {
    const retailItems = treatments.filter((t) => t.item_type === 'retail');
    const outOfStock = retailItems.filter((t) => (t.stock_qty ?? 0) <= 0).length;
    const lowStock = retailItems.filter((t) => {
      const qty = t.stock_qty ?? 0;
      const min = t.min_stock_alert ?? 5;
      return qty > 0 && qty <= min;
    }).length;
    return {
      totalServices: treatments.filter((t) => t.item_type !== 'retail').length,
      totalRetail: retailItems.length,
      outOfStock,
      lowStock
    };
  }, [treatments]);

  // Search & Filter Memo
  const filteredTreatments = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return treatments.filter((t) => {
      const isRetail = t.item_type === 'retail';
      if (typeFilter === 'service' && isRetail) return false;
      if (typeFilter === 'retail' && !isRetail) return false;

      const matchesCategory =
        activeCategory === 'Semua' ||
        t.kategori === activeCategory ||
        (activeCategory === 'Produk Ritel' && isRetail);

      const matchesSearch =
        !q ||
        t.nama_layanan.toLowerCase().includes(q) ||
        t.kategori.toLowerCase().includes(q) ||
        (t.sku && t.sku.toLowerCase().includes(q));

      return matchesCategory && matchesSearch;
    });
  }, [treatments, typeFilter, activeCategory, searchTerm]);

  // Fetch Stock Movement History when stock modal opens
  const fetchMovements = useCallback(async (serviceId: string) => {
    if (!isOnline) {
      setMovements([]);
      setMovementsError('Riwayat mutasi stok memerlukan koneksi internet.');
      return;
    }
    setIsLoadingMovements(true);
    setMovementsError(null);
    try {
      const { supabase } = await import('../lib/supabaseClient');
      const { data, error } = await supabase
        .from('stock_movements')
        .select(`
          id,
          service_id,
          change_qty,
          stock_before,
          stock_after,
          reason,
          reference_tx_id,
          note,
          created_by,
          created_at,
          actor:users!stock_movements_created_by_fkey ( nama_lengkap )
        `)
        .eq('service_id', serviceId)
        .order('created_at', { ascending: false })
        .limit(40);

      if (error) throw error;

      const mapped: StockMovement[] = (data || []).map((row: any) => {
        const actorJoin = Array.isArray(row.actor) ? row.actor[0] : row.actor;
        return {
          id: row.id,
          service_id: row.service_id,
          change_qty: Number(row.change_qty),
          stock_before: Number(row.stock_before),
          stock_after: Number(row.stock_after),
          reason: row.reason,
          reference_tx_id: row.reference_tx_id,
          note: row.note,
          created_by: row.created_by,
          created_at: row.created_at,
          actor_name: actorJoin?.nama_lengkap || null
        };
      });
      setMovements(mapped);
    } catch (err: any) {
      console.error('[StockMovements] Failed to fetch:', err);
      setMovementsError(err?.message || 'Gagal memuat riwayat mutasi stok.');
    } finally {
      setIsLoadingMovements(false);
    }
  }, [isOnline]);

  useEffect(() => {
    if (stockModalItemId) {
      fetchMovements(stockModalItemId);
    }
  }, [stockModalItemId, fetchMovements]);

  const handleOpenCreateDrawer = (defaultType: CatalogItemType = 'service') => {
    setEditingItem(null);
    setSubmitError(null);
    setIsSaving(false);
    setFormData({
      item_type: defaultType,
      nama_layanan: '',
      kategori: defaultType === 'retail' ? 'Pomade & Styling' : 'Potong Rambut',
      harga_jual: '',
      duration: 30,
      stock_qty: 10,
      min_stock_alert: 5,
      sku: '',
      description: ''
    });
    setIsDrawerOpen(true);
  };

  const handleOpenEditDrawer = (item: Treatment) => {
    const isRetail = item.item_type === 'retail';
    setEditingItem(item);
    setSubmitError(null);
    setIsSaving(false);
    setFormData({
      item_type: isRetail ? 'retail' : 'service',
      nama_layanan: item.nama_layanan,
      kategori: item.kategori,
      harga_jual: item.harga_jual,
      duration: isRetail ? 0 : (item.duration ?? 30),
      stock_qty: isRetail ? (item.stock_qty ?? 0) : 0,
      min_stock_alert: item.min_stock_alert ?? 5,
      sku: item.sku || '',
      description: item.description || ''
    });
    setIsDrawerOpen(true);
  };

  const handleOpenStockModal = (item: Treatment) => {
    setStockModalItemId(item.id);
    setAdjustMode('restock');
    setAdjustDirection('add');
    setAdjustQty('');
    setAdjustNote('');
    setAdjustFeedback(null);
  };

  const handleTypeSwitch = (nextType: CatalogItemType) => {
    setFormData((prev) => ({
      ...prev,
      item_type: nextType,
      kategori:
        nextType === 'retail'
          ? (RETAIL_CATEGORIES.includes(prev.kategori) ? prev.kategori : 'Pomade & Styling')
          : (SERVICE_CATEGORIES.includes(prev.kategori) ? prev.kategori : 'Potong Rambut'),
      stock_qty: nextType === 'retail' ? (prev.stock_qty === '' ? 10 : prev.stock_qty) : 0
    }));
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    const numericFields = ['harga_jual', 'duration', 'stock_qty', 'min_stock_alert'];
    setFormData((prev) => ({
      ...prev,
      [name]: numericFields.includes(name) ? (value === '' ? '' : Number(value)) : value
    }));
  };

  const isPriceInvalid = formData.harga_jual === '' || Number(formData.harga_jual) <= 0;
  const showPriceError = formData.harga_jual !== '' && Number(formData.harga_jual) <= 0;
  const isStockInvalid =
    formData.item_type === 'retail' &&
    (!editingItem || editingItem.item_type !== 'retail') &&
    (formData.stock_qty === '' || Number(formData.stock_qty) < 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPriceInvalid || isStockInvalid) return;

    const isRetail = formData.item_type === 'retail';
    const payload: Treatment = {
      id: editingItem ? editingItem.id : crypto.randomUUID(),
      nama_layanan: formData.nama_layanan.trim() || (isRetail ? 'Produk Barbershop' : 'Potong Rambut Klasik'),
      kategori: formData.kategori,
      harga_jual: Number(formData.harga_jual),
      duration: isRetail ? 0 : Math.max(5, Number(formData.duration) || 30),
      item_type: formData.item_type,
      stock_qty: isRetail ? Math.max(0, Number(formData.stock_qty) || 0) : null,
      min_stock_alert: Math.max(0, Number(formData.min_stock_alert) || 5),
      sku: isRetail ? (formData.sku.trim() || null) : null,
      description:
        formData.description.trim() ||
        (isRetail ? 'Produk grooming & perawatan ritel barbershop.' : 'Layanan grooming & barbershop profesional.'),
      availableOffline: true,
      is_active: true,
      icon: isRetail ? 'inventory_2' : 'content_cut'
    };

    try {
      setIsSaving(true);
      setSubmitError(null);
      if (editingItem) {
        await onUpdateTreatment(payload);
      } else {
        await onAddTreatment(payload);
      }
      setIsDrawerOpen(false);
      setEditingItem(null);
    } catch (err: any) {
      console.error('Gagal menyimpan item katalog:', err);
      setSubmitError(err?.message || 'Gagal menyimpan data ke server cloud.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmitStockAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockModalItem || adjustQty === '' || Number(adjustQty) <= 0) return;

    const qtyAbs = Math.floor(Number(adjustQty));
    const signedQty = adjustMode === 'restock' ? qtyAbs : (adjustDirection === 'add' ? qtyAbs : -qtyAbs);

    setIsAdjusting(true);
    setAdjustFeedback(null);
    try {
      const res = await onAdjustStock(
        stockModalItem.id,
        signedQty,
        adjustMode,
        adjustNote.trim() || (adjustMode === 'restock' ? 'Restock barang masuk' : 'Koreksi stok opname')
      );
      if (res.success) {
        setAdjustFeedback({ type: 'success', text: `${res.message} (Stok terbaru: ${res.newStock} pcs)` });
        setAdjustQty('');
        setAdjustNote('');
        await fetchMovements(stockModalItem.id);
      } else {
        setAdjustFeedback({ type: 'error', text: res.message });
      }
    } finally {
      setIsAdjusting(false);
    }
  };

  const handleConfirmDelete = (item: Treatment) => {
    const label = item.item_type === 'retail' ? 'produk ritel' : 'layanan';
    if (window.confirm(`Nonaktifkan ${label} "${item.nama_layanan}" dari katalog & POS?`)) {
      onDeleteTreatment(item.id);
    }
  };

  const activeFormCategories = formData.item_type === 'retail' ? RETAIL_CATEGORIES : SERVICE_CATEGORIES;
  // Ensure existing custom category stays selectable when editing
  const formCategoryOptions = activeFormCategories.includes(formData.kategori)
    ? activeFormCategories
    : [formData.kategori, ...activeFormCategories];

  return (
    <div className="space-y-6 font-sans" id="service-catalog-view">
      {/* Header Panel */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-[#FCF9F4] rounded-2xl p-5 shadow-premium-sm border border-[#DFCEB8]">
        <div>
          <h2 className="text-xl font-bold text-[#141414] tracking-tight font-display">
            Katalog Layanan &amp; Produk Ritel
          </h2>
          <p className="text-base text-[#6E5A4B] font-normal mt-0.5">
            Kelola layanan barbershop, produk ritel (pomade, clay, tonic), harga jual, serta stok barang.
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg bg-[#F5EDE2] text-[#4A3323] border border-[#DFCEB8]">
              <Scissors className="w-3.5 h-3.5 text-[#6F4E37]" />
              {stockSummary.totalServices} Jasa
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg bg-[#141414] text-[#E8D8C3] border border-[#141414]">
              <Package className="w-3.5 h-3.5" />
              {stockSummary.totalRetail} Produk Ritel
            </span>
            {(stockSummary.outOfStock > 0 || stockSummary.lowStock > 0) && (
              <button
                type="button"
                onClick={() => {
                  setTypeFilter('retail');
                  setActiveCategory('Semua');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-300 hover:bg-amber-100 cursor-pointer transition-colors"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                {stockSummary.outOfStock > 0 ? `${stockSummary.outOfStock} Habis` : ''}
                {stockSummary.outOfStock > 0 && stockSummary.lowStock > 0 ? ' • ' : ''}
                {stockSummary.lowStock > 0 ? `${stockSummary.lowStock} Menipis` : ''}
              </button>
            )}
          </div>
        </div>

        {canManageCatalog ? (
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => handleOpenCreateDrawer('retail')}
              className="min-h-[44px] flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2 bg-[#141414] text-[#E8D8C3] hover:bg-[#2A2624] transition-all font-bold rounded-xl shadow-premium-sm text-sm cursor-pointer"
            >
              <PackagePlus className="w-4 h-4" />
              Tambah Produk
            </button>
            <button
              type="button"
              onClick={() => handleOpenCreateDrawer('service')}
              className="min-h-[44px] flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2 bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] hover:shadow-premium-md transition-all font-bold rounded-xl shadow-premium-sm text-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tambah Layanan
            </button>
          </div>
        ) : (
          <div className="text-xs bg-[#FAF5EE] text-[#7A6758] border border-[#DFCEB8] px-3.5 py-2.5 rounded-xl font-bold opacity-85 self-start sm:self-center">
            Mode Baca (Edit khusus Owner/Manager)
          </div>
        )}
      </div>

      {/* Type Filter Pills + Search Bar */}
      <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-3">
        <div className="inline-flex bg-[#F5EDE2] border border-[#DFCEB8] p-1 rounded-xl self-start">
          {[
            { id: 'all' as const, label: 'Semua' },
            { id: 'service' as const, label: 'Jasa Layanan' },
            { id: 'retail' as const, label: 'Produk Ritel' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTypeFilter(tab.id)}
              className={`min-h-[40px] px-4 py-1.5 rounded-lg text-sm font-bold transition-all cursor-pointer ${
                typeFilter === tab.id
                  ? 'bg-[#6F4E37] text-[#FCF9F4] shadow-premium-sm'
                  : 'text-[#6E5A4B] hover:text-[#141414]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-80">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E5A4B] w-4 h-4" />
          <input
            type="text"
            placeholder="Cari layanan, produk ritel, atau SKU..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full min-h-[46px] bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl py-2.5 pl-10 pr-4 text-base font-medium focus:outline-none focus:border-[#6F4E37] text-[#141414] placeholder:text-[#9C8B7A]"
          />
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex gap-2 sm:gap-4 border-b border-[#DFCEB8] overflow-x-auto">
        {categoryTabs.map((cat) => (
          <button
            type="button"
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={`font-bold text-sm min-h-[44px] pb-3 pt-2 px-2.5 whitespace-nowrap transition-all border-b-2 -mb-[1px] cursor-pointer ${
              activeCategory === cat
                ? 'text-[#6F4E37] border-[#6F4E37]'
                : 'text-[#6E5A4B] border-transparent hover:text-[#141414]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Grid of Catalog Cards: 2 cols portrait, 3 cols landscape */}
      <div className="grid grid-cols-1 md:grid-cols-2 @[840px]:grid-cols-3 gap-5">
        {filteredTreatments.map((treatment) => {
          const isRetail = treatment.item_type === 'retail';
          const stockQty = treatment.stock_qty ?? 0;
          const minAlert = treatment.min_stock_alert ?? 5;
          const isOutOfStock = isRetail && stockQty <= 0;
          const isLowStock = isRetail && stockQty > 0 && stockQty <= minAlert;

          return (
            <div
              key={treatment.id}
              className={`bg-[#FCF9F4] border rounded-2xl p-6 shadow-premium-sm hover:shadow-premium-md transition-all duration-300 relative overflow-hidden flex flex-col justify-between ${
                isOutOfStock
                  ? 'border-red-300 hover:border-red-400'
                  : isLowStock
                    ? 'border-amber-300 hover:border-amber-500'
                    : 'border-[#DFCEB8] hover:border-[#6F4E37]'
              }`}
            >
              <div>
                {/* Top row: Badges & Touch-Friendly Action Buttons */}
                <div className="flex justify-between items-start gap-2 mb-3.5">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold tracking-wider uppercase border ${
                        isRetail
                          ? 'bg-[#141414] text-[#E8D8C3] border-[#141414]'
                          : 'bg-[#F5EDE2] text-[#6F4E37] border-[#DFCEB8]'
                      }`}
                    >
                      {isRetail ? <Package className="w-3 h-3" /> : <Scissors className="w-3 h-3" />}
                      {isRetail ? 'Ritel' : 'Jasa'}
                    </span>
                    <span className="px-2.5 py-1 rounded-md text-xs font-bold tracking-wider uppercase border bg-[#FAF5EE] text-[#4A3323] border-[#DFCEB8] truncate max-w-[160px]">
                      {treatment.kategori}
                    </span>
                  </div>

                  {/* Always visible touch-friendly actions */}
                  <div className="flex items-center gap-1.5 -mt-1.5 -mr-1.5 flex-shrink-0">
                    {isRetail && (
                      <button
                        type="button"
                        aria-label={`Kelola stok dan riwayat ${treatment.nama_layanan}`}
                        onClick={() => handleOpenStockModal(treatment)}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#4A3323] bg-[#F5EDE2] border border-[#DFCEB8] hover:text-[#FCF9F4] hover:bg-[#141414] hover:border-[#141414] rounded-xl cursor-pointer transition-colors"
                        title={canManageCatalog ? 'Restock & Kartu Stok' : 'Lihat Riwayat Stok'}
                      >
                        {canManageCatalog ? <PackagePlus className="w-4 h-4" /> : <History className="w-4 h-4" />}
                      </button>
                    )}

                    {canManageCatalog && (
                      <>
                        <button
                          type="button"
                          aria-label={`Edit ${treatment.nama_layanan}`}
                          onClick={() => handleOpenEditDrawer(treatment)}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#6F4E37] bg-[#F5EDE2] border border-[#DFCEB8] hover:text-[#FCF9F4] hover:bg-[#6F4E37] hover:border-[#6F4E37] rounded-xl cursor-pointer transition-colors"
                          title="Edit Item"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Hapus ${treatment.nama_layanan}`}
                          onClick={() => handleConfirmDelete(treatment)}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center text-red-600 bg-red-50/70 border border-red-200/80 hover:text-white hover:bg-red-600 hover:border-red-600 rounded-xl cursor-pointer transition-colors"
                          title="Nonaktifkan Item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <h3 className="text-base font-bold text-[#141414] mb-1">{treatment.nama_layanan}</h3>

                {isRetail && treatment.sku && (
                  <p className="text-xs font-mono font-bold text-[#7A6758] mb-2">SKU: {treatment.sku}</p>
                )}

                {!isRetail && (
                  <p className="text-xs font-semibold text-[#7A6758] mb-2 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#6F4E37]" />
                    Estimasi {treatment.duration || 30} menit
                  </p>
                )}

                <p className="text-sm text-[#6E5A4B] mb-4 leading-relaxed font-normal line-clamp-3">
                  {treatment.description}
                </p>

                {/* Retail Stock Indicator Strip */}
                {isRetail && (
                  <div
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border mb-2 ${
                      isOutOfStock
                        ? 'bg-red-50 border-red-200 text-red-700'
                        : isLowStock
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : 'bg-emerald-50/80 border-emerald-200 text-emerald-800'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {isOutOfStock ? (
                        <AlertCircle className="w-4 h-4 flex-shrink-0" />
                      ) : isLowStock ? (
                        <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                      )}
                      <span className="text-xs font-bold uppercase tracking-wider">
                        {isOutOfStock ? 'Stok Habis' : isLowStock ? 'Stok Menipis' : 'Stok Tersedia'}
                      </span>
                    </div>
                    <span className="font-mono text-sm font-extrabold">
                      {stockQty} pcs
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-[#DFCEB8]/70 pt-4 mt-3 gap-2">
                <span className="text-base font-bold text-[#4A3323] font-mono bg-[#F5EDE2] px-3 py-1 rounded-md border border-[#DFCEB8]">
                  Rp {treatment.harga_jual.toLocaleString('id-ID')}
                </span>
                {isRetail ? (
                  <button
                    type="button"
                    onClick={() => handleOpenStockModal(treatment)}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-bold text-[#6F4E37] hover:bg-[#F5EDE2] transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    Kartu Stok
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 text-emerald-700 font-bold" title="Offline Available">
                    <Wifi className="w-4 h-4" />
                    <span className="text-xs uppercase tracking-wider">Offline Ok</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {filteredTreatments.length === 0 && (
          <div className="col-span-full py-16 text-center text-base text-[#6E5A4B] font-semibold bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl">
            Tidak ada item katalog yang cocok dengan filter saat ini.
          </div>
        )}
      </div>

      {/* Add / Edit Item Drawer */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
            onClick={() => setIsDrawerOpen(false)}
          />

          <div className="relative w-full md:max-w-[520px] h-full bg-[#FCF9F4] shadow-premium-lg flex flex-col border-l border-[#DFCEB8] rounded-t-3xl md:rounded-t-none md:rounded-l-3xl overflow-hidden anim-slide-in">
            {/* Header */}
            <div className="flex justify-between items-center px-6 sm:px-8 py-5 border-b border-[#DFCEB8] bg-[#FAF5EE]">
              <h2 className="text-lg font-bold text-[#141414] flex items-center gap-2 font-display">
                {formData.item_type === 'retail' ? (
                  <Package className="w-5 h-5 text-[#6F4E37]" />
                ) : (
                  <Scissors className="w-5 h-5 text-[#6F4E37]" />
                )}
                {editingItem
                  ? `Edit ${formData.item_type === 'retail' ? 'Produk Ritel' : 'Layanan'}`
                  : `Tambah ${formData.item_type === 'retail' ? 'Produk Ritel' : 'Layanan Baru'}`}
              </h2>
              <button
                type="button"
                aria-label="Tutup form katalog"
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
                  <div className="bg-red-50 border border-red-200 p-4 rounded-xl text-red-700 font-bold flex flex-col gap-1">
                    <span className="flex items-center gap-1.5 text-red-600 text-xs uppercase tracking-widest font-bold">
                      <AlertCircle className="w-4 h-4 text-red-600" />
                      Gagal Menyimpan!
                    </span>
                    <p className="text-sm font-bold leading-relaxed">{submitError}</p>
                  </div>
                )}

                {/* Item Type Segmented Toggle */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">
                    Jenis Item *
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={Boolean(editingItem)}
                      onClick={() => handleTypeSwitch('service')}
                      className={`min-h-[48px] px-4 py-2.5 rounded-xl border font-bold text-sm flex items-center justify-center gap-2 transition-all ${
                        formData.item_type === 'service'
                          ? 'bg-[#6F4E37] text-[#FCF9F4] border-[#6F4E37] shadow-premium-sm'
                          : 'bg-[#FAF5EE] text-[#4A3323] border-[#DFCEB8] hover:border-[#6F4E37]'
                      } ${editingItem ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <Scissors className="w-4 h-4" />
                      Jasa Layanan
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(editingItem)}
                      onClick={() => handleTypeSwitch('retail')}
                      className={`min-h-[48px] px-4 py-2.5 rounded-xl border font-bold text-sm flex items-center justify-center gap-2 transition-all ${
                        formData.item_type === 'retail'
                          ? 'bg-[#141414] text-[#E8D8C3] border-[#141414] shadow-premium-sm'
                          : 'bg-[#FAF5EE] text-[#4A3323] border-[#DFCEB8] hover:border-[#141414]'
                      } ${editingItem ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <Package className="w-4 h-4" />
                      Produk Ritel
                    </button>
                  </div>
                  {editingItem && (
                    <p className="text-xs text-[#7A6758]">
                      Jenis item dikunci saat edit untuk menjaga konsistensi histori transaksi &amp; stok.
                    </p>
                  )}
                </div>

                {/* Name */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">
                    {formData.item_type === 'retail' ? 'Nama Produk *' : 'Nama Layanan *'}
                  </label>
                  <input
                    type="text"
                    required
                    name="nama_layanan"
                    value={formData.nama_layanan}
                    onChange={handleInputChange}
                    placeholder={
                      formData.item_type === 'retail'
                        ? 'Contoh: Waterbased Pomade Strong Hold 100g'
                        : 'Contoh: Potong Rambut Fade & Styling'
                    }
                    className="w-full min-h-[48px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-4 py-3 font-medium text-base text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all"
                  />
                </div>

                {/* Category */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">Kategori *</label>
                  <select
                    name="kategori"
                    value={formData.kategori}
                    onChange={handleInputChange}
                    className="w-full min-h-[48px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-4 py-3 font-medium text-base text-[#141414] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all cursor-pointer"
                  >
                    {formCategoryOptions.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>

                {/* Price */}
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
                  </div>
                  {showPriceError && (
                    <p className="text-sm text-red-700 bg-red-50 border border-red-200 p-3 rounded-xl mt-1.5 font-bold flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                      Harga harus lebih besar dari Rp 0.
                    </p>
                  )}
                </div>

                {/* Conditional Fields: Service Duration vs Retail Stock & SKU */}
                {formData.item_type === 'service' ? (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#4A3323]">
                      Durasi Pengerjaan (Menit)
                    </label>
                    <input
                      type="number"
                      name="duration"
                      min={5}
                      value={formData.duration}
                      onChange={handleInputChange}
                      placeholder="30"
                      className="w-full min-h-[48px] bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-4 py-3 text-base font-medium text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all"
                    />
                  </div>
                ) : (
                  <div className="space-y-4 bg-[#F5EDE2]/70 border border-[#DFCEB8] rounded-2xl p-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold uppercase tracking-wider text-[#4A3323]">
                        Kode SKU / Barcode (Opsional)
                      </label>
                      <input
                        type="text"
                        name="sku"
                        value={formData.sku}
                        onChange={handleInputChange}
                        placeholder="Contoh: PMD-WB-100"
                        className="w-full min-h-[48px] bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl px-4 py-3 text-base font-mono font-medium text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:border-[#6F4E37]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold uppercase tracking-wider text-[#4A3323]">
                          {editingItem && editingItem.item_type === 'retail' ? 'Stok Saat Ini' : 'Stok Awal (pcs) *'}
                        </label>
                        {editingItem && editingItem.item_type === 'retail' ? (
                          <div className="min-h-[48px] flex items-center justify-between bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl px-4 py-2.5">
                            <span className="font-mono font-extrabold text-base text-[#141414]">
                              {editingItem.stock_qty ?? 0} pcs
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setIsDrawerOpen(false);
                                handleOpenStockModal(editingItem);
                              }}
                              className="text-xs font-bold text-[#6F4E37] underline cursor-pointer"
                            >
                              Atur Stok
                            </button>
                          </div>
                        ) : (
                          <input
                            type="number"
                            name="stock_qty"
                            min={0}
                            required
                            value={formData.stock_qty}
                            onChange={handleInputChange}
                            placeholder="10"
                            className="w-full min-h-[48px] bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl px-4 py-3 text-base font-mono font-bold text-[#141414] focus:outline-none focus:border-[#6F4E37]"
                          />
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold uppercase tracking-wider text-[#4A3323]">
                          Batas Stok Menipis
                        </label>
                        <input
                          type="number"
                          name="min_stock_alert"
                          min={0}
                          value={formData.min_stock_alert}
                          onChange={handleInputChange}
                          placeholder="5"
                          className="w-full min-h-[48px] bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl px-4 py-3 text-base font-mono font-bold text-[#141414] focus:outline-none focus:border-[#6F4E37]"
                        />
                      </div>
                    </div>

                    {editingItem && editingItem.item_type === 'retail' && (
                      <p className="text-xs text-[#6E5A4B] leading-relaxed">
                        Perubahan jumlah stok dilakukan lewat tombol <strong>Kelola Stok / Kartu Stok</strong> agar setiap penambahan atau pengurangan tercatat di riwayat mutasi.
                      </p>
                    )}
                  </div>
                )}

                {/* Description */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#4A3323]">
                    {formData.item_type === 'retail' ? 'Deskripsi Produk' : 'Deskripsi Layanan'}
                  </label>
                  <textarea
                    name="description"
                    rows={3}
                    value={formData.description}
                    onChange={handleInputChange}
                    placeholder={
                      formData.item_type === 'retail'
                        ? 'Contoh: Hold kuat, kilau natural, mudah dibilas dengan air...'
                        : 'Contoh: Potong rambut klasik + hot towel & styling pomade...'
                    }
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
                  disabled={isPriceInvalid || isStockInvalid || isSaving}
                  className={`min-h-[48px] px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-sm transition-all cursor-pointer ${
                    isPriceInvalid || isStockInvalid || isSaving
                      ? 'bg-[#E5D7C6] text-[#9C8B7A] border border-[#DFCEB8] cursor-not-allowed opacity-70 shadow-none'
                      : 'bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] shadow-premium-sm hover:shadow-premium-md'
                  }`}
                >
                  {isSaving ? 'Menyimpan...' : editingItem ? 'Simpan Perubahan' : 'Simpan ke Katalog'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Adjustment & Stock Movement Ledger Modal */}
      {stockModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/55 backdrop-blur-xs"
            onClick={() => setStockModalItemId(null)}
          />

          <div className="relative w-full max-w-2xl max-h-[90vh] bg-[#FCF9F4] border border-[#DFCEB8] rounded-3xl shadow-premium-lg flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-5 bg-[#FAF5EE] border-b border-[#DFCEB8] flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider bg-[#141414] text-[#E8D8C3]">
                    Kartu Stok
                  </span>
                  {stockModalItem.sku && (
                    <span className="text-xs font-mono font-bold text-[#7A6758]">{stockModalItem.sku}</span>
                  )}
                </div>
                <h3 className="text-lg font-bold text-[#141414] truncate">{stockModalItem.nama_layanan}</h3>
                <p className="text-sm text-[#6E5A4B] mt-0.5">
                  Stok berjalan:{' '}
                  <strong className="font-mono text-[#141414]">{stockModalItem.stock_qty ?? 0} pcs</strong>
                  {' • '}Batas menipis: <span className="font-mono">{stockModalItem.min_stock_alert ?? 5} pcs</span>
                </p>
              </div>

              <button
                type="button"
                aria-label="Tutup modal stok"
                onClick={() => setStockModalItemId(null)}
                className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-[#6E5A4B] hover:text-[#141414] hover:bg-[#E8D8C3] cursor-pointer flex-shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Owner Restock / Stock Adjustment Form */}
              {canManageCatalog && (
                <form
                  onSubmit={handleSubmitStockAdjust}
                  className="bg-[#FAF5EE] border border-[#DFCEB8] rounded-2xl p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-[#141414] uppercase tracking-wider flex items-center gap-2">
                      <PackagePlus className="w-4 h-4 text-[#6F4E37]" />
                      Catat Mutasi Stok
                    </h4>
                    <div className="inline-flex bg-[#F5EDE2] border border-[#DFCEB8] p-1 rounded-xl">
                      <button
                        type="button"
                        onClick={() => {
                          setAdjustMode('restock');
                          setAdjustDirection('add');
                        }}
                        className={`min-h-[38px] px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          adjustMode === 'restock'
                            ? 'bg-[#6F4E37] text-[#FCF9F4]'
                            : 'text-[#6E5A4B] hover:text-[#141414]'
                        }`}
                      >
                        + Restock Masuk
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdjustMode('adjustment')}
                        className={`min-h-[38px] px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          adjustMode === 'adjustment'
                            ? 'bg-[#141414] text-[#E8D8C3]'
                            : 'text-[#6E5A4B] hover:text-[#141414]'
                        }`}
                      >
                        Koreksi Opname
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {adjustMode === 'adjustment' && (
                      <div className="space-y-1">
                        <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">Arah</label>
                        <select
                          value={adjustDirection}
                          onChange={(e) => setAdjustDirection(e.target.value as 'add' | 'subtract')}
                          className="w-full min-h-[46px] bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl px-3 py-2 text-base font-semibold text-[#141414] focus:outline-none focus:border-[#6F4E37]"
                        >
                          <option value="add">Tambah (+)</option>
                          <option value="subtract">Kurangi (-)</option>
                        </select>
                      </div>
                    )}

                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">
                        Jumlah (pcs) *
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={adjustQty}
                        onChange={(e) => setAdjustQty(e.target.value === '' ? '' : Number(e.target.value))}
                        placeholder="Contoh: 12"
                        className="w-full min-h-[46px] bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl px-3.5 py-2 text-base font-mono font-bold text-[#141414] focus:outline-none focus:border-[#6F4E37]"
                      />
                    </div>

                    <div className={adjustMode === 'adjustment' ? 'space-y-1' : 'sm:col-span-2 space-y-1'}>
                      <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">
                        Catatan (Opsional)
                      </label>
                      <input
                        type="text"
                        value={adjustNote}
                        onChange={(e) => setAdjustNote(e.target.value)}
                        placeholder={adjustMode === 'restock' ? 'Contoh: Kiriman supplier #12' : 'Contoh: Botol pecah / selisih opname'}
                        className="w-full min-h-[46px] bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl px-3.5 py-2 text-base font-medium text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:border-[#6F4E37]"
                      />
                    </div>
                  </div>

                  {adjustFeedback && (
                    <div
                      className={`p-3 rounded-xl text-sm font-bold flex items-center gap-2 border ${
                        adjustFeedback.type === 'success'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-red-50 text-red-700 border-red-200'
                      }`}
                    >
                      {adjustFeedback.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 flex-shrink-0" />
                      )}
                      <span>{adjustFeedback.text}</span>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isAdjusting || adjustQty === '' || Number(adjustQty) <= 0 || !isOnline}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] disabled:opacity-50 disabled:cursor-not-allowed font-bold text-sm transition-colors cursor-pointer"
                    >
                      {isAdjusting
                        ? 'Menyimpan...'
                        : adjustMode === 'restock'
                          ? 'Simpan Restock'
                          : 'Simpan Koreksi Stok'}
                    </button>
                  </div>
                </form>
              )}

              {/* Movement Ledger List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-[#141414] uppercase tracking-wider flex items-center gap-2">
                    <History className="w-4 h-4 text-[#6F4E37]" />
                    Riwayat Mutasi Stok (40 Terakhir)
                  </h4>
                  <button
                    type="button"
                    onClick={() => fetchMovements(stockModalItem.id)}
                    disabled={isLoadingMovements}
                    className="min-h-[38px] px-3 py-1 rounded-lg bg-[#F5EDE2] border border-[#DFCEB8] text-xs font-bold text-[#4A3323] hover:bg-[#E8D8C3] flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingMovements ? 'animate-spin' : ''}`} />
                    Muat Ulang
                  </button>
                </div>

                {movementsError ? (
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm font-semibold text-amber-800">
                    {movementsError}
                  </div>
                ) : isLoadingMovements ? (
                  <div className="py-10 text-center text-sm text-[#6E5A4B] font-semibold">
                    Memuat riwayat mutasi stok...
                  </div>
                ) : movements.length === 0 ? (
                  <div className="py-10 text-center text-sm text-[#6E5A4B] bg-[#FAF5EE] border border-[#DFCEB8] rounded-2xl">
                    Belum ada riwayat mutasi untuk produk ini.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {movements.map((m) => {
                      const meta = MOVEMENT_LABELS[m.reason] || MOVEMENT_LABELS.adjustment;
                      const isPositive = m.change_qty > 0;
                      return (
                        <div
                          key={m.id}
                          className="p-3.5 rounded-xl bg-[#FAF5EE] border border-[#DFCEB8] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold uppercase border ${meta.badgeClass}`}>
                                {meta.label}
                              </span>
                              <span className="text-xs text-[#7A6758] font-medium">
                                {new Date(m.created_at).toLocaleString('id-ID', {
                                  day: '2-digit',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit'
                                })}
                              </span>
                              {m.actor_name && (
                                <span className="text-xs text-[#6E5A4B] font-semibold">• {m.actor_name}</span>
                              )}
                            </div>
                            {m.note && (
                              <p className="text-sm text-[#4A3323] leading-snug">{m.note}</p>
                            )}
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 flex-shrink-0">
                            <span
                              className={`inline-flex items-center gap-0.5 font-mono text-sm font-extrabold ${
                                isPositive ? 'text-emerald-700' : 'text-red-600'
                              }`}
                            >
                              {isPositive ? (
                                <ArrowUpRight className="w-4 h-4" />
                              ) : (
                                <ArrowDownRight className="w-4 h-4" />
                              )}
                              {isPositive ? `+${m.change_qty}` : m.change_qty} pcs
                            </span>
                            <span className="text-xs font-mono text-[#7A6758]">
                              {m.stock_before} → <strong className="text-[#141414]">{m.stock_after}</strong>
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
