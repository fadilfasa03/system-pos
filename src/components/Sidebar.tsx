import { 
  ShoppingBag, 
  Users, 
  Bookmark, 
  Calendar, 
  Settings, 
  Plus, 
  User, 
  LogOut,
  Scissors,
  LayoutDashboard,
  ChevronRight,
  Coins,
  ClipboardList
} from 'lucide-react';

interface SidebarProps {
  currentTab: string;
  onTabChange: (tab: string) => void;
  onLogout: () => void;
  userRole?: string;
  currentUser?: {
    email: string;
    nama_lengkap: string;
  };
}

export default function Sidebar({ 
  currentTab, 
  onTabChange, 
  onLogout, 
  userRole = 'Kasir/Front Desk',
  currentUser
}: SidebarProps) {
  // Navigation tabs - filtered based on RBAC rules!
  const navItems = [
    ...(userRole === 'Owner/Manager' ? [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }] : []),
    ...(userRole !== 'Terapis' ? [{ id: 'pos', label: 'Terminal POS', icon: ShoppingBag }] : []),
    { id: 'queue', label: 'Antrean & Kursi', icon: ClipboardList },
    { id: 'customers', label: 'Basis Data Pelanggan', icon: Users },
    { id: 'catalog', label: 'Katalog Layanan', icon: Bookmark },
    { id: 'appointments', label: 'Matriks Jadwal Kapster', icon: Calendar },
    ...(userRole === 'Owner/Manager' ? [{ id: 'commissions', label: 'Komisi Kapster', icon: Coins }] : []),
    ...(userRole === 'Owner/Manager' ? [{ id: 'users', label: 'Manajemen Staf & Kapster', icon: Users }] : []),
    { id: 'settings', label: 'Pengaturan & Sinkronisasi', icon: Settings },
  ];

  // Role display label mapping
  const roleLabel = userRole === 'Owner/Manager' 
    ? 'PEMILIK/MANAJER'
    : userRole === 'Kasir/Front Desk'
    ? 'KASIR/RESEPSIONIS'
    : 'KAPSTER';

  const roleColor = userRole === 'Owner/Manager'
    ? 'bg-[#6F4E37] text-[#E8D8C3] border border-[#8B6347]'
    : userRole === 'Kasir/Front Desk'
    ? 'bg-[#2B221B] text-[#E8D8C3] border border-[#6F4E37]'
    : 'bg-[#1F1B18] text-[#B8A898] border border-[#3A2E26]';

  return (
    <aside className="hidden md:flex flex-col bg-[#141414] border-r border-[#2E2620] shadow-premium-sm h-screen w-[260px] fixed left-0 top-0 z-40 font-sans">
      
      {/* ── HEADER ── */}
      <div className="px-5 pt-6 pb-4 border-b border-[#2E2620]">
        <div className="flex items-center gap-2.5 mb-0.5">
          {/* Logo Icon */}
          <div className="w-8 h-8 rounded-xl bg-[#6F4E37] flex items-center justify-center shadow-[0_4px_14px_rgba(111,78,55,0.40)] flex-shrink-0 border border-[#E8D8C3]/20">
            <Scissors className="w-4 h-4 text-[#E8D8C3]" />
          </div>
          <div>
            <h1 className="text-base font-extrabold text-[#E8D8C3] tracking-tight leading-none font-display">BarberDesk</h1>
            <p className="text-[9px] font-bold text-[#C8B29A] uppercase tracking-widest leading-tight mt-0.5">
              Classic Barbershop
            </p>
          </div>
        </div>
        <p className="text-[9px] font-semibold text-[#9C8B7A] uppercase tracking-wider mt-2 pl-0.5">
          Gentlemen&apos;s Cuts &amp; Grooming
        </p>
      </div>

      {/* ── CTA BUTTON ── */}
      <div className="px-4 pt-4 pb-2">
        {userRole !== 'Terapis' ? (
          <button 
            onClick={() => onTabChange('pos')}
            className="w-full bg-[#6F4E37] text-[#E8D8C3] hover:bg-[#583C29] transition-all duration-200 rounded-full py-2.5 px-4 flex justify-center items-center gap-2 font-bold cursor-pointer text-xs shadow-[0_4px_14px_rgba(111,78,55,0.35)] hover:shadow-[0_6px_20px_rgba(111,78,55,0.45)] hover:-translate-y-0.5 active:translate-y-0 uppercase tracking-wider"
          >
            <Plus className="w-3.5 h-3.5" />
            Pemesanan POS Cepat
          </button>
        ) : (
          <div className="w-full bg-[#1F1B18] text-[#8A7A6B] border border-[#2E2620] rounded-full py-2.5 px-4 flex justify-center items-center gap-2 font-semibold text-xs select-none opacity-70 cursor-not-allowed">
            <Plus className="w-3.5 h-3.5" />
            Menu POS Terkunci
          </div>
        )}
      </div>

      {/* ── NAVIGATION ── */}
      <nav className="flex-1 flex flex-col gap-0.5 overflow-y-auto px-3 py-2">
        {navItems.map((item) => {
          const IconComponent = item.icon;
          const isActive = currentTab === item.id;

          return (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              className={`
                group flex items-center gap-3 px-3 py-2.5 rounded-xl font-medium text-[13px] 
                transition-all duration-200 cursor-pointer w-full text-left
                ${isActive 
                  ? 'bg-[#6F4E37] text-[#E8D8C3] font-semibold shadow-[0_2px_10px_rgba(111,78,55,0.35)]' 
                  : 'text-[#B8A898] hover:bg-[#221D1A] hover:text-[#E8D8C3]'
                }
              `}
            >
              <IconComponent 
                className={`w-[17px] h-[17px] flex-shrink-0 transition-colors ${
                  isActive ? 'text-[#E8D8C3]' : 'text-[#9C8B7A] group-hover:text-[#E8D8C3]'
                }`} 
              />
              <span className="flex-1 leading-none">{item.label}</span>
              {isActive && (
                <ChevronRight className="w-3.5 h-3.5 text-[#E8D8C3] ml-auto flex-shrink-0" />
              )}
            </button>
          );
        })}
      </nav>

      {/* ── FOOTER / USER SECTION ── */}
      <div className="px-4 pt-3 pb-4 border-t border-[#2E2620]">
        {/* User Info Card */}
        <div className="bg-[#1F1B18] rounded-2xl px-3 py-3 mb-3 border border-[#2E2620]">
          <div className="flex items-center gap-3">
            {/* Avatar */}
            <div className="w-9 h-9 rounded-xl bg-[#6F4E37] flex items-center justify-center flex-shrink-0 shadow-[0_2px_8px_rgba(0,0,0,0.35)]">
              <User className="w-4 h-4 text-[#E8D8C3]" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-xs font-bold text-[#E8D8C3] block truncate max-w-[140px] leading-tight">
                {currentUser?.nama_lengkap || currentUser?.email || 'Pengguna'}
              </span>
              <span className={`text-[9px] font-bold uppercase tracking-wider mt-0.5 inline-block px-1.5 py-0.5 rounded-md ${roleColor}`}>
                {roleLabel}
              </span>
            </div>
          </div>
        </div>

        {/* Logout */}
        <button 
          onClick={onLogout}
          className="w-full text-[11px] font-semibold tracking-wide text-[#B8A898] flex items-center gap-2 hover:text-[#E8D8C3] px-1.5 cursor-pointer transition-colors group"
        >
          <LogOut className="w-3.5 h-3.5 group-hover:text-[#E8D8C3] transition-colors" />
          Sistem Keluar
        </button>
      </div>
    </aside>
  );
}
