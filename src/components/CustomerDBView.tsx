import React, { useState, useMemo } from 'react';
import { 
  Plus, 
  Search, 
  Filter, 
  ChevronLeft, 
  ChevronRight, 
  X, 
  Phone, 
  User,
  MoreVertical,
  AlertCircle,
  TrendingUp,
  Award,
  Coins,
  Trash2
} from 'lucide-react';
import { Customer } from '../types';
import { getLoyaltyProgress, isWalkinGuestCustomer, LOYALTY_THRESHOLDS } from '../utils/loyalty';

interface CustomerDBViewProps {
  customers: Customer[];
  onAddCustomer: (customer: Customer) => void;
  onEditCustomer: (customer: Customer) => void;
  onDeleteCustomer?: (customerId: string) => void;
  userRole?: string;
}

export default function CustomerDBView({ customers, onAddCustomer, onEditCustomer, onDeleteCustomer, userRole }: CustomerDBViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTier, setSelectedTier] = useState('All Tiers');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editCustomerId, setEditCustomerId] = useState<string | null>(null);
  const [activeMenuCustomerId, setActiveMenuCustomerId] = useState<string | null>(null);

  const canEditCustomer = userRole === 'Owner/Manager' || userRole === 'Kasir/Front Desk';

  const [formData, setFormData] = useState<{
    name: string;
    phone: string;
    email: string;
    notes: string;
    tier: 'Silver' | 'Gold' | 'Platinum';
  }>({
    name: '',
    phone: '',
    email: '',
    notes: '',
    tier: 'Silver'
  });

  const [phoneTouched, setPhoneTouched] = useState(false);

  const stats = useMemo(() => {
    const members = customers.filter(c => !isWalkinGuestCustomer(c.id));
    const total = members.length;
    const platinum = members.filter(c => c.tier === 'Platinum').length;
    const gold = members.filter(c => c.tier === 'Gold').length;
    const silver = members.filter(c => c.tier === 'Silver').length;
    const totalVisits = members.reduce((sum, c) => sum + (c.totalVisits || 0), 0);
    const avgVisits = total > 0 ? (totalVisits / total).toFixed(1) : '0';
    const totalOmset = members.reduce((sum, c) => sum + (c.totalOmset || 0), 0);
    
    return { total, platinum, gold, silver, avgVisits, totalOmset };
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    return customers.filter(c => {
      const matchesSearch = 
        c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        c.phone.includes(searchTerm) ||
        (c.email && c.email.toLowerCase().includes(searchTerm.toLowerCase()));
      
      const matchesTier = selectedTier === 'All Tiers' || c.tier === selectedTier;
      
      return matchesSearch && matchesTier;
    });
  }, [customers, searchTerm, selectedTier]);

  const duplicateCustomer = useMemo(() => {
    if (!formData.phone.trim()) return null;
    const cleanPhone = formData.phone.trim().replace(/\D/g, '');
    
    return customers.find(c => {
      if (editCustomerId && c.id === editCustomerId) return false;
      const existingClean = c.phone.replace(/\D/g, '');
      return existingClean === cleanPhone;
    });
  }, [formData.phone, customers, editCustomerId]);

  const duplicateNameCustomer = useMemo(() => {
    if (!formData.name.trim()) return null;
    return customers.find(c => {
      if (editCustomerId && c.id === editCustomerId) return false;
      return c.name.toLowerCase().trim() === formData.name.toLowerCase().trim();
    });
  }, [formData.name, customers, editCustomerId]);

  const isPhoneValid = useMemo(() => {
    const cleanPhone = formData.phone.trim().replace(/\D/g, '');
    return /^08\d{8,12}$/.test(cleanPhone);
  }, [formData.phone]);

  const hasValidationError = !!duplicateCustomer || !isPhoneValid;
  const phoneShowError = phoneTouched && !isPhoneValid && formData.phone.trim().length > 0;

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (hasValidationError) return;

    if (editCustomerId) {
      const existing = customers.find(c => c.id === editCustomerId);
      if (!existing) {
        console.error('Customer not found');
        return;
      }

      const updatedCustomer: Customer = {
        ...existing,
        id: editCustomerId,
        name: formData.name,
        phone: formData.phone.trim().replace(/\D/g, ''),
        tier: formData.tier,
        email: formData.email || undefined,
        notes: formData.notes || undefined,
        totalVisits: existing.totalVisits
      };
      onEditCustomer(updatedCustomer);
    } else {
      const newCustomer: Customer = {
        id: crypto.randomUUID(),
        name: formData.name,
        phone: formData.phone.trim().replace(/\D/g, ''),
        totalVisits: 0,
        joinDate: new Date().toLocaleDateString('id-ID', { month: 'short', year: 'numeric' }),
        tier: formData.tier,
        email: formData.email || undefined,
        notes: formData.notes || undefined
      };
      onAddCustomer(newCustomer);
    }

    setIsDrawerOpen(false);
    setEditCustomerId(null);
    setPhoneTouched(false);
    
    setFormData({
      name: '',
      phone: '',
      email: '',
      notes: '',
      tier: 'Silver'
    });
  };

  const openNewCustomerDrawer = () => {
    setEditCustomerId(null);
    setPhoneTouched(false);
    setFormData({
      name: '',
      phone: '',
      email: '',
      notes: '',
      tier: 'Silver'
    });
    setIsDrawerOpen(true);
  };

  const openEditCustomerDrawer = (customer: Customer) => {
    setEditCustomerId(customer.id);
    setPhoneTouched(true);
    setFormData({
      name: customer.name,
      phone: customer.phone,
      email: customer.email || '',
      notes: customer.notes || '',
      tier: customer.tier
    });
    setIsDrawerOpen(true);
  };

  const getTierGradient = (tier: string) => {
    switch (tier) {
      case 'Platinum':
        return 'from-[#2A2624] to-[#141414] text-[#E8D8C3] border border-[#141414] shadow-premium-sm';
      case 'Gold':
        return 'from-[#8B6347] to-[#6F4E37] text-[#FCF9F4] border border-[#6F4E37] shadow-premium-sm';
      case 'Silver':
      default:
        return 'from-[#F5EDE2] to-[#E8D8C3] text-[#4A3323] border border-[#DFCEB8] shadow-premium-sm';
    }
  };

  return (
    <div className="space-y-6 font-sans" id="customer-db-view">
      {/* Utility Toolbar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-[#FCF9F4] rounded-2xl p-5 shadow-premium-sm border border-[#DFCEB8]">
        <div>
          <h2 className="text-xl font-bold text-[#141414] tracking-tight font-display">Basis Data Pelanggan &amp; Member</h2>
          <p className="text-base text-[#6E5A4B] font-normal mt-0.5">Kelola data pelanggan, lacak kunjungan cukur, dan pantau loyalitas member.</p>
        </div>
        <div className="flex gap-3 w-full sm:w-auto justify-end flex-shrink-0">
          {canEditCustomer ? (
            <button 
              type="button"
              onClick={openNewCustomerDrawer}
              className="min-h-[44px] bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] hover:shadow-premium-md transition-all font-bold px-4 py-2 rounded-xl flex items-center gap-2 shadow-premium-sm text-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Daftarkan Pelanggan
            </button>
          ) : (
            <div className="bg-[#FAF5EE] text-[#7A6758] border border-[#DFCEB8] px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-1.5 select-none opacity-80">
              <Plus className="w-4 h-4 line-through" />
              Pendaftaran Terbatas (Mode Kapster)
            </div>
          )}
        </div>
      </div>

      {/* Analytics widgets row: 2x2 portrait, 4 across wide landscape */}
      <div className="grid grid-cols-1 sm:grid-cols-2 @[860px]:grid-cols-4 gap-4">
        <div className="bg-[#FCF9F4] p-5 rounded-2xl border border-[#DFCEB8] shadow-premium-sm flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-[#F5EDE2] border border-[#DFCEB8] flex items-center justify-center text-[#6F4E37] flex-shrink-0">
            <User className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-bold text-[#6E5A4B] block uppercase tracking-wider">Total Pelanggan</span>
            <span className="text-lg font-bold text-[#141414] block font-mono">{stats.total}</span>
          </div>
        </div>

        <div className="bg-[#FCF9F4] p-5 rounded-2xl border border-[#DFCEB8] shadow-premium-sm flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-[#F5EDE2] border border-[#DFCEB8] flex items-center justify-center text-[#6F4E37] flex-shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-bold text-[#6E5A4B] block uppercase tracking-wider">VIP Members</span>
            <span className="text-base font-bold text-[#141414] block">
              {stats.platinum} Platinum • {stats.gold} Gold
            </span>
          </div>
        </div>

        <div className="bg-[#FCF9F4] p-5 rounded-2xl border border-[#DFCEB8] shadow-premium-sm flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 flex-shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-bold text-[#6E5A4B] block uppercase tracking-wider">Rata-rata Kunjungan</span>
            <span className="text-lg font-bold text-[#141414] block font-mono">{stats.avgVisits}</span>
          </div>
        </div>

        <div className="bg-[#FCF9F4] p-5 rounded-2xl border border-[#DFCEB8] shadow-premium-sm flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-[#F5EDE2] border border-[#DFCEB8] flex items-center justify-center text-[#6F4E37] flex-shrink-0">
            <Coins className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-bold text-[#6E5A4B] block uppercase tracking-wider">Total Belanja</span>
            <span className="text-base font-bold text-[#141414] block font-mono">
              Rp {stats.totalOmset.toLocaleString('id-ID')}
            </span>
          </div>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl shadow-premium-sm overflow-hidden">
        {/* Table Head — Search & Tier Filter */}
        <div className="p-4 border-b border-[#DFCEB8] bg-[#FAF5EE] flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
            <div className="relative flex-shrink-0">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E5A4B] pointer-events-none">
                <Filter className="w-4 h-4" />
              </span>
              <select 
                aria-label="Filter loyalty tier"
                value={selectedTier}
                onChange={(e) => setSelectedTier(e.target.value)}
                className="min-h-[46px] pl-10 pr-8 py-2 bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl text-base focus:outline-none focus:border-[#6F4E37] appearance-none cursor-pointer text-[#141414] font-semibold min-w-[150px]"
              >
                <option>All Tiers</option>
                <option>Platinum</option>
                <option>Gold</option>
                <option>Silver</option>
              </select>
            </div>
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E5A4B]">
                <Search className="w-4 h-4" />
              </span>
              <input 
                type="text"
                placeholder="Cari pelanggan berdasarkan nama, telepon..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full min-h-[46px] bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl py-2.5 pl-10 pr-4 text-base font-medium text-[#141414] focus:outline-none focus:border-[#6F4E37] placeholder:text-[#9C8B7A]"
              />
            </div>
          </div>
          <span className="text-xs font-bold text-[#4A3323] font-mono bg-[#F5EDE2] px-3.5 py-2 rounded-xl border border-[#DFCEB8] flex-shrink-0 self-start md:self-auto">
            Total: {filteredCustomers.length} Record Terdaftar
          </span>
        </div>

        {/* Data Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF5EE] border-b border-[#DFCEB8] text-[#6E5A4B]">
                <th className="py-3.5 px-5 text-xs font-bold uppercase tracking-wider">Nama Pelanggan</th>
                <th className="py-3.5 px-5 text-xs font-bold uppercase tracking-wider">Nomor Telepon</th>
                <th className="py-3.5 px-5 text-xs font-bold uppercase tracking-wider">Kunjungan &amp; Belanja</th>
                <th className="py-3.5 px-5 text-xs font-bold uppercase tracking-wider">Loyalty &amp; Progres</th>
                <th className="py-3.5 px-5 text-xs font-bold uppercase tracking-wider text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFCEB8]/60">
              {filteredCustomers.length > 0 ? (
                filteredCustomers.map((customer) => {
                  const progress = getLoyaltyProgress(customer);
                  return (
                  <tr key={customer.id} className="hover:bg-[#FAF5EE] transition-colors group">
                    <td className="py-4 px-5">
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shadow-premium-sm flex-shrink-0 ${
                          progress.isGuest ? 'bg-[#EFE3D3] text-[#6E5A4B] border border-[#DFCEB8]' :
                          customer.tier === 'Platinum' ? 'bg-[#141414] text-[#E8D8C3] border border-[#141414]' :
                          customer.tier === 'Gold' ? 'bg-[#6F4E37] text-[#FCF9F4] border border-[#6F4E37]' : 
                          'bg-[#F5EDE2] text-[#4A3323] border border-[#DFCEB8]'
                        }`}>
                          {customer.name.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-base font-bold text-[#141414]">{customer.name}</p>
                          <p className="text-sm text-[#7A6758] font-medium mt-0.5">
                            {progress.isGuest ? 'Tamu Walk-in Umum' : `Bergabung ${customer.joinDate}`}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-5 text-base font-medium text-[#4A3B31] font-mono whitespace-nowrap">
                      {progress.isGuest ? '-' : customer.phone}
                    </td>
                    <td className="py-4 px-5 whitespace-nowrap">
                      {progress.isGuest ? (
                        <span className="text-sm text-[#7A6758] italic">Tidak diakumulasi</span>
                      ) : (
                        <div>
                          <p className="text-base font-bold text-[#141414] font-mono">
                            {progress.visits} Kunjungan
                          </p>
                          <p className="text-xs font-semibold text-[#6E5A4B] font-mono mt-0.5">
                            Rp {progress.omset.toLocaleString('id-ID')}
                          </p>
                        </div>
                      )}
                    </td>
                    <td className="py-4 px-5 min-w-[220px]">
                      {progress.isGuest ? (
                        <span className="inline-flex items-center text-xs font-bold tracking-wider uppercase px-2.5 py-1 rounded-md bg-[#F5EDE2] text-[#6E5A4B] border border-[#DFCEB8]">
                          Non-Member
                        </span>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`inline-flex items-center text-xs font-bold tracking-wider uppercase px-2.5 py-0.5 rounded-md bg-gradient-to-r ${getTierGradient(customer.tier)}`}>
                              {(customer.tier === 'Platinum' || customer.tier === 'Gold') && '★ '}
                              {customer.tier}
                            </span>
                            {progress.discountPercent > 0 && (
                              <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Diskon {progress.discountPercent}%
                              </span>
                            )}
                          </div>
                          {progress.nextTier ? (
                            <div className="space-y-1">
                              <div className="w-full h-2 rounded-full bg-[#EFE3D3] overflow-hidden border border-[#DFCEB8]/70">
                                <div
                                  className="h-full rounded-full bg-[#6F4E37] transition-all duration-300"
                                  style={{ width: `${progress.progressPercent}%` }}
                                />
                              </div>
                              <p className="text-[11px] font-medium text-[#6E5A4B] leading-snug">
                                Menuju <strong className="text-[#4A3323]">{progress.nextTier} ({LOYALTY_THRESHOLDS[progress.nextTier].discountPercent}%)</strong>:{' '}
                                {progress.visits}/{progress.targetVisits}x atau Rp {progress.omset.toLocaleString('id-ID')}/Rp {(progress.targetOmset || 0).toLocaleString('id-ID')}
                              </p>
                            </div>
                          ) : (
                            <p className="text-[11px] font-semibold text-emerald-700">
                              Tier tertinggi aktif (Diskon 10% otomatis)
                            </p>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-4 px-5 text-right relative">
                      {canEditCustomer ? (
                        <>
                          <button 
                            type="button"
                            aria-label={`Opsi pelanggan ${customer.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveMenuCustomerId(activeMenuCustomerId === customer.id ? null : customer.id);
                            }}
                            className="text-[#6E5A4B] hover:text-[#141414] transition-colors min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full hover:bg-[#F5EDE2] cursor-pointer"
                          >
                            <MoreVertical className="w-5 h-5" />
                          </button>
                          
                          {activeMenuCustomerId === customer.id && (
                            <>
                              <div 
                                className="fixed inset-0 z-10 cursor-default" 
                                onClick={() => setActiveMenuCustomerId(null)}
                              />
                              <div className="absolute right-5 mt-1 w-48 bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl shadow-premium-lg py-1 z-20 text-left overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() => {
                                    openEditCustomerDrawer(customer);
                                    setActiveMenuCustomerId(null);
                                  }}
                                  className="w-full min-h-[44px] px-4 py-2.5 text-sm font-bold text-[#141414] hover:bg-[#6F4E37] hover:text-[#FCF9F4] transition-colors flex items-center gap-2 cursor-pointer border-none text-left"
                                >
                                  Edit Pelanggan
                                </button>
                                {onDeleteCustomer && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActiveMenuCustomerId(null);
                                      if (window.confirm(`Apakah Anda yakin ingin menghapus pelanggan "${customer.name}"?`)) {
                                        onDeleteCustomer(customer.id);
                                      }
                                    }}
                                    className="w-full min-h-[44px] px-4 py-2.5 text-sm font-bold text-red-600 hover:bg-red-50 hover:text-red-700 transition-colors flex items-center gap-2 cursor-pointer border-none text-left border-t border-[#DFCEB8]"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                    Hapus Pelanggan
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </>
                      ) : (
                        <span className="text-sm text-[#7A6758] font-medium select-none italic">Restricted</span>
                      )}
                    </td>
                  </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-base text-[#6E5A4B] font-semibold">
                    Tidak ditemukan hasil yang cocok dengan pencarian.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination bar */}
        <div className="px-5 py-3 bg-[#FAF5EE] border-t border-[#DFCEB8] flex justify-between items-center text-sm text-[#6E5A4B] font-semibold">
          <p>Menampilkan 1-{filteredCustomers.length} dari {customers.length} pelanggan</p>
          <div className="flex gap-1">
            <button type="button" aria-label="Halaman sebelumnya" className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#9C8B7A] hover:bg-[#E8D8C3] disabled:opacity-30 cursor-pointer" disabled>
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button type="button" aria-label="Halaman berikutnya" className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#4A3323] hover:bg-[#E8D8C3] cursor-pointer">
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      {/* Side-Drawer Form Overlay */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div 
            className="absolute inset-0 bg-black/50 backdrop-blur-xs transition-opacity" 
            onClick={() => {
              setIsDrawerOpen(false);
              setEditCustomerId(null);
            }}
          />

          <div className="relative w-full md:max-w-[520px] h-full bg-[#FCF9F4] shadow-premium-lg flex flex-col border-l border-[#DFCEB8] z-10 rounded-t-3xl md:rounded-t-none md:rounded-l-3xl overflow-hidden">
            <div className="px-6 sm:px-8 py-5 border-b border-[#DFCEB8] flex justify-between items-center bg-[#FAF5EE]">
              <h3 className="text-lg font-bold text-[#141414] flex items-center gap-2 font-display">
                <User className="w-5 h-5 text-[#6F4E37]" />
                {editCustomerId ? 'Edit Data Pelanggan' : 'Tambah Pelanggan Baru'}
              </h3>
              <button 
                type="button"
                aria-label="Tutup form pelanggan"
                onClick={() => {
                  setIsDrawerOpen(false);
                  setEditCustomerId(null);
                }}
                className="text-[#6E5A4B] hover:text-[#141414] min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-[#E8D8C3] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="flex-grow flex flex-col justify-between overflow-hidden">
              <div className="px-6 sm:px-8 py-6 overflow-y-auto space-y-5 flex-1 text-base">
                <p className="text-base font-normal text-[#6E5A4B]">
                  Isi informasi lengkap pelanggan di bawah ini untuk didaftarkan ke dalam database manajemen barbershop.
                </p>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">Nama Pelanggan *</label>
                  <input 
                    type="text" 
                    name="name"
                    required
                    value={formData.name}
                    onChange={handleInputChange}
                    className="w-full min-h-[48px] px-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base font-medium text-[#141414] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all"
                  />
                  {duplicateNameCustomer && (
                    <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 border-l-2 border-l-amber-500 p-3.5 rounded-xl mt-1.5 font-semibold flex items-start gap-2 leading-snug">
                      <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-600" />
                      Peringatan: Nama &quot;{formData.name}&quot; sudah terdaftar sebagai Member ({duplicateNameCustomer.tier}). Input diperbolehkan, namun disarankan verifikasi ganda nomor HP.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className={`block text-xs font-bold uppercase tracking-wider ${phoneShowError || !!duplicateCustomer ? 'text-red-600' : 'text-[#4A3323]'}`}>
                    Nomor Telepon *
                  </label>
                  <div className="relative">
                    <span className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${phoneShowError || !!duplicateCustomer ? 'text-red-600' : 'text-[#6E5A4B]'}`}>
                      <Phone className="w-4 h-4" />
                    </span>
                    <input 
                      type="tel" 
                      name="phone"
                      required
                      value={formData.phone}
                      onChange={handleInputChange}
                      onBlur={() => setPhoneTouched(true)}
                      className={`w-full min-h-[48px] pl-10 pr-10 py-3 text-base font-medium rounded-xl focus:outline-none transition-all ${
                        phoneShowError || !!duplicateCustomer
                          ? 'bg-red-50 border-2 border-red-500 text-red-700 focus:ring-2 focus:ring-red-500/20' 
                          : 'bg-[#FAF5EE] border border-[#DFCEB8] text-[#141414] focus:border-[#6F4E37]'
                      }`}
                    />
                    {(phoneShowError || !!duplicateCustomer) && (
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-red-600">
                        <AlertCircle className="w-4 h-4" />
                      </span>
                    )}
                  </div>

                  {phoneShowError && (
                    <p className="text-sm text-red-700 bg-red-50 border border-red-200 p-3 rounded-xl mt-1.5 flex items-start gap-2 font-semibold leading-relaxed">
                      <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      Format HP Salah: Harus diawali &quot;08&quot; dan berisi total 10 sampai 14 digit angka saja.
                    </p>
                  )}

                  {duplicateCustomer && (
                    <p className="text-sm text-red-700 bg-red-50 border border-red-200 p-3 rounded-xl mt-1.5 flex items-start gap-2 font-semibold leading-relaxed">
                      <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-600" />
                      Bentrok Database: Nomor sudah terdaftar atas nama {duplicateCustomer.name} ({duplicateCustomer.tier}).
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">Email (Opsional)</label>
                  <input 
                    type="email" 
                    name="email"
                    placeholder="contoh@email.com"
                    value={formData.email}
                    onChange={handleInputChange}
                    className="w-full min-h-[48px] px-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base font-medium text-[#141414] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all placeholder:text-[#9C8B7A]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">Loyalty Tier</label>
                  <select 
                    name="tier"
                    value={formData.tier}
                    onChange={handleInputChange}
                    className="w-full min-h-[48px] px-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base font-medium text-[#141414] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all"
                  >
                    <option value="Silver">Silver</option>
                    <option value="Gold">Gold</option>
                    <option value="Platinum">Platinum</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">Catatan Gaya Rambut / Preferensi</label>
                  <textarea 
                    name="notes"
                    rows={3}
                    value={formData.notes}
                    onChange={handleInputChange}
                    className="w-full px-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base font-medium text-[#141414] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all resize-none placeholder:text-[#9C8B7A]"
                    placeholder="Contoh: Mid fade, bagian atas sisakan 3cm, pakai clay matte..."
                  />
                </div>
              </div>

              <div className="px-6 sm:px-8 py-5 border-t border-[#DFCEB8] bg-[#FAF5EE] flex justify-end gap-3.5">
                <button 
                  type="button"
                  onClick={() => {
                    setIsDrawerOpen(false);
                    setEditCustomerId(null);
                  }}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-sm text-[#4A3323] bg-[#F5EDE2] border border-[#DFCEB8] hover:bg-[#E8D8C3] transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button 
                  type="submit"
                  disabled={hasValidationError}
                  className={`min-h-[48px] px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-sm transition-all cursor-pointer ${
                    hasValidationError 
                      ? 'bg-[#E5D7C6] text-[#9C8B7A] border border-[#DFCEB8] cursor-not-allowed opacity-70 shadow-none' 
                      : 'bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] shadow-premium-sm hover:shadow-premium-md'
                  }`}
                >
                  {editCustomerId ? 'Simpan Perubahan' : 'Simpan Data'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
