import React, { useState, useEffect } from 'react';
import { 
  Plus, 
  Search, 
  User, 
  Mail, 
  Lock, 
  Eye, 
  EyeOff, 
  Shield, 
  UserCheck, 
  UserX, 
  Loader2, 
  AlertCircle, 
  CheckCircle,
  X,
  Edit2,
  Scissors
} from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { generateSalt, hashPassword } from '../utils/crypto';
import { SystemUser, Therapist } from '../types';

interface UserManagementViewProps {
  therapists?: Therapist[];
  onAddTherapist: (therapist: Therapist) => Promise<void>;
  onUpdateTherapist: (id: string, updates: Partial<Therapist>) => Promise<void>;
  isOnline: boolean;
}

export default function UserManagementView({
  therapists = [],
  onAddTherapist,
  onUpdateTherapist,
  isOnline
}: UserManagementViewProps) {
  const [activeTab, setActiveTab] = useState<'staff' | 'therapists'>('staff');
  
  // Staff account states
  const [users, setUsers] = useState<SystemUser[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Staff Form states
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    nama_lengkap: '',
    role: 'Kasir/Front Desk' as SystemUser['role'],
    password: ''
  });
  const [showPassword, setShowPassword] = useState(false);

  // Kapster states
  const [therapistSearchTerm, setTherapistSearchTerm] = useState('');
  const [isTherapistDrawerOpen, setIsTherapistDrawerOpen] = useState(false);
  const [editingTherapist, setEditingTherapist] = useState<Therapist | null>(null);
  const [therapistNameInput, setTherapistNameInput] = useState('');
  const [therapistRateInput, setTherapistRateInput] = useState('');

  const fetchUsers = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const { data, error } = await supabase
        .from('users')
        .select('id, email, username, nama_lengkap, role, is_active, created_at, updated_at')
        .order('role', { ascending: true })
        .order('nama_lengkap', { ascending: true });

      if (error) throw error;
      setUsers(data || []);
    } catch (err: any) {
      console.error('[UserManagement] Failed to fetch users:', err);
      setErrorMsg('Gagal memuat daftar pengguna dari server.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleToggleActive = async (userId: string, currentStatus: boolean) => {
    if (actionLoading) return;
    setActionLoading(userId);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const { error } = await supabase
        .from('users')
        .update({ is_active: !currentStatus })
        .eq('id', userId);

      if (error) throw error;
      
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, is_active: !currentStatus } : u));
      setSuccessMsg(`Status pengguna berhasil ${!currentStatus ? 'diaktifkan' : 'dinonaktifkan'}.`);
    } catch (err: any) {
      console.error('[UserManagement] Failed to update status:', err);
      setErrorMsg('Gagal memperbarui status aktif pengguna.');
    } finally {
      setActionLoading(null);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanUsername = formData.username.trim().toLowerCase();
    const cleanEmail = formData.email.trim().toLowerCase();

    if (!/^[a-z0-9_]{3,20}$/.test(cleanUsername)) {
      setErrorMsg('Username hanya boleh huruf kecil, angka, underscore, dan minimal 3-20 karakter.');
      return;
    }

    if (formData.password.length < 6) {
      setErrorMsg('Password minimal harus 6 karakter.');
      return;
    }

    setActionLoading('submit');

    try {
      const salt = generateSalt();
      const hash = await hashPassword(formData.password, salt);

      const newUser = {
        id: crypto.randomUUID(),
        username: cleanUsername,
        email: cleanEmail,
        nama_lengkap: formData.nama_lengkap.trim(),
        role: formData.role,
        password_salt: salt,
        password_hash: hash,
        is_active: true
      };

      const { error } = await supabase
        .from('users')
        .insert(newUser);

      if (error) {
        if (error.message.includes('unique') || error.code === '23505') {
          throw new Error('Username atau Email sudah terdaftar di sistem.');
        }
        throw error;
      }

      setSuccessMsg(`Akun staf baru "${formData.nama_lengkap}" berhasil terdaftar.`);
      setIsDrawerOpen(false);
      
      setFormData({
        username: '',
        email: '',
        nama_lengkap: '',
        role: 'Kasir/Front Desk',
        password: ''
      });
      setShowPassword(false);
      
      fetchUsers();
    } catch (err: any) {
      console.error('[UserManagement] Registration failed:', err);
      setErrorMsg(err.message || 'Gagal mendaftarkan staf baru. Periksa koneksi internet Anda.');
    } finally {
      setActionLoading(null);
    }
  };

  // Kapster event handlers
  const handleTherapistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const name = therapistNameInput.trim();
    if (name.length < 2) {
      setErrorMsg('Nama kapster minimal 2 karakter.');
      return;
    }

    const parsedRate = therapistRateInput.trim() === '' ? 0 : Number(therapistRateInput);
    if (isNaN(parsedRate) || parsedRate < 0 || parsedRate > 100) {
      setErrorMsg('Persentase komisi harus di antara 0% sampai 100%.');
      return;
    }

    setActionLoading('therapist-submit');
    try {
      if (editingTherapist) {
        await onUpdateTherapist(editingTherapist.id, {
          nama: name,
          commission_rate: parsedRate
        });
        setSuccessMsg(`Data kapster "${name}" (Komisi ${parsedRate}% sebelum diskon) berhasil diperbarui.`);
      } else {
        const newTherapist: Therapist = {
          id: crypto.randomUUID(),
          nama: name,
          is_active: true,
          commission_rate: parsedRate
        };
        await onAddTherapist(newTherapist);
        setSuccessMsg(`Kapster baru "${name}" (Komisi ${parsedRate}% sebelum diskon) berhasil didaftarkan.`);
      }
      setIsTherapistDrawerOpen(false);
      setTherapistNameInput('');
      setTherapistRateInput('');
      setEditingTherapist(null);
    } catch (err: any) {
      console.error('[UserManagement] Kapster submit failed:', err);
      setErrorMsg(err.message || 'Gagal menyimpan data kapster.');
    } finally {
      setActionLoading(null);
    }
  };

  const handleToggleTherapistActive = async (therapist: Therapist) => {
    if (actionLoading) return;
    setActionLoading(therapist.id);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const nextStatus = !therapist.is_active;
      await onUpdateTherapist(therapist.id, { is_active: nextStatus });
      setSuccessMsg(`Status kapster "${therapist.nama}" berhasil ${nextStatus ? 'diaktifkan' : 'dinonaktifkan'}.`);
    } catch (err: any) {
      console.error('[UserManagement] Failed to update kapster status:', err);
      setErrorMsg('Gagal memperbarui status aktif kapster.');
    } finally {
      setActionLoading(null);
    }
  };

  const filteredUsers = users.filter(u => {
    const searchLower = searchTerm.toLowerCase();
    return (
      u.nama_lengkap.toLowerCase().includes(searchLower) ||
      (u.username && u.username.toLowerCase().includes(searchLower)) ||
      u.email.toLowerCase().includes(searchLower)
    );
  });

  const filteredTherapists = therapists.filter(t =>
    t.nama.toLowerCase().includes(therapistSearchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6 font-sans" id="user-management-view">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-[#FCF9F4] rounded-2xl p-5 shadow-premium-sm border border-[#DFCEB8]">
        <div>
          <h2 className="text-xl font-bold text-[#141414] tracking-tight font-display">Manajemen Staf &amp; Kapster</h2>
          <p className="text-base text-[#6E5A4B] font-normal mt-0.5">Kelola akun login staf kasir, hak akses RBAC, dan daftar kapster aktif barbershop.</p>
        </div>
        <button 
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setSuccessMsg(null);
            if (activeTab === 'staff') {
              setIsDrawerOpen(true);
            } else {
              setEditingTherapist(null);
              setTherapistNameInput('');
              setTherapistRateInput('');
              setIsTherapistDrawerOpen(true);
            }
          }}
          className="min-h-[44px] bg-[#6F4E37] text-[#FCF9F4] hover:bg-[#583C29] hover:shadow-premium-md transition-all font-bold px-4 py-2 rounded-xl flex items-center gap-2 shadow-premium-sm text-sm cursor-pointer flex-shrink-0"
        >
          <Plus className="w-4 h-4" />
          {activeTab === 'staff' ? 'Tambah Akun Staf' : 'Tambah Kapster'}
        </button>
      </div>

      {/* Tabs selection */}
      <div className="flex gap-2 border-b border-[#DFCEB8] pb-px overflow-x-auto">
        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setSuccessMsg(null);
            setActiveTab('staff');
          }}
          className={`min-h-[44px] pb-3 pt-2 px-4 text-sm font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'staff'
              ? 'border-[#6F4E37] text-[#6F4E37]'
              : 'border-transparent text-[#6E5A4B] hover:text-[#141414]'
          }`}
        >
          Akun Staf Sistem
        </button>
        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setSuccessMsg(null);
            setActiveTab('therapists');
          }}
          className={`min-h-[44px] pb-3 pt-2 px-4 text-sm font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'therapists'
              ? 'border-[#6F4E37] text-[#6F4E37]'
              : 'border-transparent text-[#6E5A4B] hover:text-[#141414]'
          }`}
        >
          Daftar Kapster Barbershop
        </button>
      </div>

      {/* Success/Error Alerts */}
      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3 text-base font-semibold text-emerald-800 animate-fade-in">
          <CheckCircle className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" />
          <p>{successMsg}</p>
        </div>
      )}

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3 text-base font-semibold text-red-700 animate-fade-in">
          <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
          <p>{errorMsg}</p>
        </div>
      )}

      {/* Main Table Card */}
      <div className="bg-[#FCF9F4] border border-[#DFCEB8] rounded-2xl shadow-premium-sm overflow-hidden">
        {activeTab === 'staff' ? (
          <>
            {/* Search Toolbar */}
            <div className="p-4 border-b border-[#DFCEB8] bg-[#FAF5EE] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative w-full max-w-md">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E5A4B]">
                  <Search className="w-4 h-4" />
                </span>
                <input 
                  type="text"
                  placeholder="Cari staf berdasarkan nama, username, email..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full min-h-[46px] bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl py-2.5 pl-10 pr-4 text-base font-medium text-[#141414] focus:outline-none focus:border-[#6F4E37] placeholder:text-[#9C8B7A]"
                />
              </div>
              <span className="text-xs font-bold text-[#4A3323] font-mono bg-[#F5EDE2] px-3.5 py-2 rounded-xl border border-[#DFCEB8] flex-shrink-0 self-start sm:self-auto">
                Total: {filteredUsers.length} Staf Terdaftar
              </span>
            </div>

            {/* Table list */}
            <div className="overflow-x-auto">
              {isLoading ? (
                <div className="py-20 flex flex-col items-center justify-center text-[#6E5A4B] gap-3">
                  <Loader2 className="w-6 h-6 text-[#6F4E37] animate-spin" />
                  <span className="text-base font-bold">Memuat data staf...</span>
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#FAF5EE] border-b border-[#DFCEB8] text-[#6E5A4B]">
                      <th className="py-3.5 px-5 text-xs font-bold uppercase tracking-wider">Nama Lengkap</th>
                      <th className="py-3.5 px-5 text-xs font-bold uppercase tracking-wider">Username</th>
                      <th className="py-3.5 px-5 text-xs font-bold uppercase tracking-wider">Email Address</th>
                      <th className="py-3.5 px-5 text-xs font-bold uppercase tracking-wider">Role RBAC</th>
                      <th className="py-3.5 px-5 text-xs font-bold uppercase tracking-wider">Status</th>
                      <th className="py-3.5 px-5 text-xs font-bold uppercase tracking-wider text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DFCEB8]/60">
                    {filteredUsers.length > 0 ? (
                      filteredUsers.map((user) => (
                        <tr key={user.id} className="hover:bg-[#FAF5EE] transition-colors">
                          <td className="py-4 px-5">
                            <div className="flex items-center gap-3">
                              <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shadow-premium-sm flex-shrink-0 ${
                                user.role === 'Owner/Manager' ? 'bg-[#6F4E37] text-[#FCF9F4] border border-[#6F4E37]' : 'bg-[#F5EDE2] text-[#4A3323] border border-[#DFCEB8]'
                              }`}>
                                {user.nama_lengkap.charAt(0)}
                              </div>
                              <div>
                                <p className="text-base font-bold text-[#141414]">{user.nama_lengkap}</p>
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-5 text-base font-medium text-[#4A3B31] font-mono whitespace-nowrap">
                            @{user.username || 'n/a'}
                          </td>
                          <td className="py-4 px-5 text-base font-medium text-[#6E5A4B] whitespace-nowrap">
                            {user.email}
                          </td>
                          <td className="py-4 px-5 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold tracking-wider uppercase border ${
                              user.role === 'Owner/Manager' 
                                ? 'bg-[#6F4E37] text-[#FCF9F4] border-[#6F4E37] shadow-premium-sm' 
                                : 'bg-[#FAF5EE] text-[#4A3323] border-[#DFCEB8]'
                            }`}>
                              <Shield className="w-3.5 h-3.5" />
                              {user.role}
                            </span>
                          </td>
                          <td className="py-4 px-5 whitespace-nowrap">
                            <span className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold border ${
                              user.is_active ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'
                            }`}>
                              {user.is_active ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </td>
                          <td className="py-4 px-5 text-right whitespace-nowrap">
                            {user.id === 'e0000000-0000-0000-0000-000000000001' ? (
                              <span className="text-xs text-[#7A6758] font-bold italic">Akun Utama Locked</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleToggleActive(user.id, user.is_active)}
                                disabled={actionLoading !== null}
                                className={`min-h-[44px] px-3.5 py-2 text-sm font-bold rounded-xl cursor-pointer inline-flex items-center gap-1.5 border transition-colors ${
                                  user.is_active
                                    ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                }`}
                              >
                                {actionLoading === user.id ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : user.is_active ? (
                                  <>
                                    <UserX className="w-4 h-4" />
                                    Nonaktifkan
                                  </>
                                ) : (
                                  <>
                                    <UserCheck className="w-4 h-4" />
                                    Aktifkan
                                  </>
                                )}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-base text-[#6E5A4B] font-semibold">
                          Tidak ditemukan hasil yang cocok dengan pencarian.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </>
        ) : (
          <>
            {/* Kapster Search Toolbar */}
            <div className="p-4 border-b border-[#DFCEB8] bg-[#FAF5EE] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative w-full max-w-md">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E5A4B]">
                  <Search className="w-4 h-4" />
                </span>
                <input 
                  type="text"
                  placeholder="Cari kapster berdasarkan nama..."
                  value={therapistSearchTerm}
                  onChange={(e) => setTherapistSearchTerm(e.target.value)}
                  className="w-full min-h-[46px] bg-[#FCF9F4] border border-[#DFCEB8] rounded-xl py-2.5 pl-10 pr-4 text-base font-medium text-[#141414] focus:outline-none focus:border-[#6F4E37] placeholder:text-[#9C8B7A]"
                />
              </div>
              <span className="text-xs font-bold text-[#4A3323] font-mono bg-[#F5EDE2] px-3.5 py-2 rounded-xl border border-[#DFCEB8] flex-shrink-0 self-start sm:self-auto">
                Total: {filteredTherapists.length} Kapster Terdaftar
              </span>
            </div>

            {/* Kapster Table list */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FAF5EE] border-b border-[#DFCEB8] text-[#6E5A4B]">
                    <th className="py-3.5 px-5 text-xs font-bold uppercase tracking-wider">Nama Kapster</th>
                    <th className="py-3.5 px-5 text-xs font-bold uppercase tracking-wider">Komisi (%)</th>
                    <th className="py-3.5 px-5 text-xs font-bold uppercase tracking-wider">Status Agenda</th>
                    <th className="py-3.5 px-5 text-xs font-bold uppercase tracking-wider text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DFCEB8]/60">
                  {filteredTherapists.length > 0 ? (
                    filteredTherapists.map((therapist) => (
                      <tr key={therapist.id} className="hover:bg-[#FAF5EE] transition-colors">
                        <td className="py-4 px-5">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-[#6F4E37] text-[#FCF9F4] border border-[#6F4E37] flex items-center justify-center text-sm font-bold shadow-premium-sm flex-shrink-0">
                              {therapist.nama.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <p className="text-base font-bold text-[#141414]">{therapist.nama}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-4 px-5 whitespace-nowrap">
                          <span className="inline-flex items-center px-3 py-1 rounded-md text-sm font-bold font-mono bg-[#F5EDE2] text-[#4A3323] border border-[#DFCEB8]">
                            {Number(therapist.commission_rate || 0)}%
                          </span>
                        </td>
                        <td className="py-4 px-5 whitespace-nowrap">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold border ${
                            therapist.is_active ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'
                          }`}>
                            {therapist.is_active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td className="py-4 px-5 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTherapist(therapist);
                                setTherapistNameInput(therapist.nama);
                                setTherapistRateInput(String(therapist.commission_rate ?? 0));
                                setErrorMsg(null);
                                setSuccessMsg(null);
                                setIsTherapistDrawerOpen(true);
                              }}
                              className="min-h-[44px] px-3.5 py-2 rounded-xl text-[#4A3323] bg-[#F5EDE2] border border-[#DFCEB8] hover:bg-[#E8D8C3] flex items-center gap-1.5 text-sm font-bold cursor-pointer transition-colors"
                            >
                              <Edit2 className="w-4 h-4" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleTherapistActive(therapist)}
                              disabled={actionLoading !== null}
                              className={`min-h-[44px] px-3.5 py-2 text-sm font-bold rounded-xl cursor-pointer flex items-center gap-1.5 border transition-colors ${
                                therapist.is_active
                                  ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                              }`}
                            >
                              {actionLoading === therapist.id ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : therapist.is_active ? (
                                <>
                                  <UserX className="w-4 h-4" />
                                  Nonaktifkan
                                </>
                              ) : (
                                <>
                                  <UserCheck className="w-4 h-4" />
                                  Aktifkan
                                </>
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-base text-[#6E5A4B] font-semibold">
                        Tidak ditemukan hasil kapster yang cocok dengan pencarian.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Staff Register Side-Drawer Overlay */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div 
            className="absolute inset-0 bg-black/50 backdrop-blur-xs transition-opacity" 
            onClick={() => setIsDrawerOpen(false)}
          />

          <div className="relative w-full md:max-w-[520px] h-full bg-[#FCF9F4] shadow-premium-lg flex flex-col border-l border-[#DFCEB8] rounded-t-3xl md:rounded-t-none md:rounded-l-3xl overflow-hidden">
            <div className="px-6 sm:px-8 py-5 border-b border-[#DFCEB8] flex justify-between items-center bg-[#FAF5EE]">
              <h3 className="text-lg font-bold text-[#141414] flex items-center gap-2 font-display">
                <User className="w-5 h-5 text-[#6F4E37]" />
                Daftarkan Akun Staf
              </h3>
              <button 
                type="button"
                aria-label="Tutup form staf"
                onClick={() => setIsDrawerOpen(false)}
                className="text-[#6E5A4B] hover:text-[#141414] min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-[#E8D8C3] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="flex-grow flex flex-col justify-between overflow-hidden">
              <div className="px-6 sm:px-8 py-6 overflow-y-auto space-y-5 flex-1 text-base">
                <p className="text-base font-normal text-[#6E5A4B]">
                  Daftarkan staf baru ke database POS barbershop. Akun akan dibuat dengan salt unik dan enkripsi password PBKDF2 secara instan.
                </p>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">Nama Lengkap Staf *</label>
                  <input 
                    type="text" 
                    name="nama_lengkap"
                    required
                    value={formData.nama_lengkap}
                    onChange={handleInputChange}
                    placeholder="Contoh: Reza Pratama"
                    className="w-full min-h-[48px] px-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base font-medium text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">Username Login *</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[#6E5A4B] text-base font-bold">@</span>
                    <input 
                      type="text" 
                      name="username"
                      required
                      value={formData.username}
                      onChange={handleInputChange}
                      placeholder="rezapratama"
                      className="w-full min-h-[48px] pl-9 pr-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base font-medium text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all"
                    />
                  </div>
                  <span className="text-xs text-[#7A6758] font-semibold block mt-1">Gunakan huruf kecil, angka, dan underscore saja.</span>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">Email Address *</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E5A4B]">
                      <Mail className="w-4 h-4" />
                    </span>
                    <input 
                      type="email" 
                      name="email"
                      required
                      value={formData.email}
                      onChange={handleInputChange}
                      placeholder="reza@barberdesk.id"
                      className="w-full min-h-[48px] pl-10 pr-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base font-medium text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">Role Otorisasi (RBAC) *</label>
                  <select 
                    name="role"
                    value={formData.role}
                    onChange={handleInputChange}
                    className="w-full min-h-[48px] px-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base font-medium text-[#141414] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all cursor-pointer"
                  >
                    <option value="Kasir/Front Desk">Kasir/Front Desk (Operasional POS)</option>
                    <option value="Owner/Manager">Owner/Manager (Full Analytics &amp; Admin)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">Password Kredensial *</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E5A4B]">
                      <Lock className="w-4 h-4" />
                    </span>
                    <input 
                      type={showPassword ? 'text' : 'password'} 
                      name="password"
                      required
                      value={formData.password}
                      onChange={handleInputChange}
                      placeholder="Minimal 6 karakter..."
                      className="w-full min-h-[48px] pl-10 pr-12 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base font-medium text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all"
                    />
                    <button 
                      type="button" 
                      aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-[#6E5A4B] hover:text-[#141414] cursor-pointer rounded-xl"
                    >
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="px-6 sm:px-8 py-5 border-t border-[#DFCEB8] bg-[#FAF5EE] flex justify-end gap-3.5">
                <button 
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-sm text-[#4A3323] bg-[#F5EDE2] border border-[#DFCEB8] hover:bg-[#E8D8C3] transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button 
                  type="submit"
                  disabled={actionLoading === 'submit'}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-sm text-[#FCF9F4] transition-all cursor-pointer bg-[#6F4E37] hover:bg-[#583C29] shadow-premium-sm hover:shadow-premium-md inline-flex items-center gap-2"
                >
                  {actionLoading === 'submit' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Mendaftarkan...
                    </>
                  ) : (
                    'Daftarkan Staf'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Kapster Side-Drawer Overlay */}
      {isTherapistDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div 
            className="absolute inset-0 bg-black/50 backdrop-blur-xs transition-opacity" 
            onClick={() => setIsTherapistDrawerOpen(false)}
          />

          <div className="relative w-full md:max-w-[520px] h-full bg-[#FCF9F4] shadow-premium-lg flex flex-col border-l border-[#DFCEB8] rounded-t-3xl md:rounded-t-none md:rounded-l-3xl overflow-hidden">
            <div className="px-6 sm:px-8 py-5 border-b border-[#DFCEB8] flex justify-between items-center bg-[#FAF5EE]">
              <h3 className="text-lg font-bold text-[#141414] flex items-center gap-2 font-display">
                <Scissors className="w-5 h-5 text-[#6F4E37]" />
                {editingTherapist ? 'Edit Data Kapster' : 'Daftarkan Kapster Baru'}
              </h3>
              <button 
                type="button"
                aria-label="Tutup form kapster"
                onClick={() => setIsTherapistDrawerOpen(false)}
                className="text-[#6E5A4B] hover:text-[#141414] min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-[#E8D8C3] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleTherapistSubmit} className="flex-grow flex flex-col justify-between overflow-hidden">
              <div className="px-6 sm:px-8 py-6 overflow-y-auto space-y-5 flex-1 text-base">
                <p className="text-base font-normal text-[#6E5A4B]">
                  {editingTherapist 
                    ? 'Ubah nama kapster dan persentase komisi dari total biaya layanan (sebelum diskon).' 
                    : 'Daftarkan kapster baru beserta persentase komisi dari total biaya layanan (sebelum diskon).'}
                </p>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">Nama Kapster *</label>
                  <input 
                    type="text" 
                    required
                    value={therapistNameInput}
                    onChange={(e) => setTherapistNameInput(e.target.value)}
                    placeholder="Contoh: Dimas / Raka"
                    className="w-full min-h-[48px] px-4 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base font-medium text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#4A3323] uppercase tracking-wider">Komisi Kapster (%) *</label>
                  <div className="relative">
                    <input 
                      type="number" 
                      min="0"
                      max="100"
                      step="0.5"
                      required
                      value={therapistRateInput}
                      onChange={(e) => setTherapistRateInput(e.target.value)}
                      placeholder="Contoh: 30"
                      className="w-full min-h-[48px] pl-4 pr-10 py-3 bg-[#FAF5EE] border border-[#DFCEB8] rounded-xl text-base font-medium font-mono text-[#141414] placeholder:text-[#9C8B7A] focus:outline-none focus:ring-2 focus:ring-[#6F4E37]/25 focus:border-[#6F4E37] shadow-premium-sm transition-all"
                    />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[#6E5A4B] font-bold text-base">%</span>
                  </div>
                  <span className="text-xs text-[#7A6758] font-semibold block">
                    Persentase komisi dari subtotal biaya layanan (sebelum diskon). Rentang 0% – 100%.
                  </span>
                </div>
              </div>

              <div className="px-6 sm:px-8 py-5 border-t border-[#DFCEB8] bg-[#FAF5EE] flex justify-end gap-3.5">
                <button 
                  type="button"
                  onClick={() => setIsTherapistDrawerOpen(false)}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-sm text-[#4A3323] bg-[#F5EDE2] border border-[#DFCEB8] hover:bg-[#E8D8C3] transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button 
                  type="submit"
                  disabled={actionLoading === 'therapist-submit'}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-sm text-[#FCF9F4] transition-all cursor-pointer bg-[#6F4E37] hover:bg-[#583C29] shadow-premium-sm hover:shadow-premium-md inline-flex items-center gap-2"
                >
                  {actionLoading === 'therapist-submit' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                      Menyimpan...
                    </>
                  ) : (
                    'Simpan Kapster'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
