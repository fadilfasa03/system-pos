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
  ClipboardList,
  X,
  PanelLeftClose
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
  /** True when viewport is tablet portrait (768px - 1023px): renders as overlay drawer */
  isDrawerMode?: boolean;
  /** Whether the sidebar is currently visible */
  isOpen?: boolean;
  /** Callback to close/hide the sidebar */
  onClose?: () => void;
}

export default function Sidebar({
  currentTab,
  onTabChange,
  onLogout,
  userRole = 'Kasir/Front Desk',
  currentUser,
  isDrawerMode = false,
  isOpen = true,
  onClose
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
    { id: 'settings', label: 'Pengaturan & Sinkronisasi', icon: Settings }
  ];

  // Role display label mapping
  const roleLabel =
    userRole === 'Owner/Manager'
      ? 'PEMILIK/MANAJER'
      : userRole === 'Kasir/Front Desk'
      ? 'KASIR/RESEPSIONIS'
      : 'KAPSTER';

  const roleColor =
    userRole === 'Owner/Manager'
      ? 'bg-[#6F4E37] text-[#E8D8C3] border border-[#8B6347]'
      : userRole === 'Kasir/Front Desk'
      ? 'bg-[#2B221B] text-[#E8D8C3] border border-[#6F4E37]'
      : 'bg-[#1F1B18] text-[#B8A898] border border-[#3A2E26]';

  const handleSelectNav = (tabId: string) => {
    onTabChange(tabId);
    if (isDrawerMode && onClose) {
      onClose();
    }
  };

  const sidebarPanelContent = (
    <div className="flex flex-col h-full w-[264px] lg:w-[252px] xl:w-[260px] bg-[#141414] border-r border-[#2E2620] shadow-premium-lg font-sans">
      {/* ── HEADER ── */}
      <div className="px-4 pt-4 pb-3 border-b border-[#2E2620]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#6F4E37] flex items-center justify-center shadow-[0_4px_14px_rgba(111,78,55,0.40)] flex-shrink-0 border border-[#E8D8C3]/20">
              <Scissors className="w-4 h-4 text-[#E8D8C3]" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-extrabold text-[#E8D8C3] tracking-tight leading-none font-display truncate">
                BarberDesk
              </h1>
              <p className="text-[11px] font-bold text-[#C8B29A] uppercase tracking-widest leading-tight mt-1">
                Classic Barbershop
              </p>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={isDrawerMode ? 'Tutup menu navigasi' : 'Sembunyikan sidebar'}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#B8A898] hover:text-[#E8D8C3] hover:bg-[#221D1A] transition-colors cursor-pointer flex-shrink-0"
            >
              {isDrawerMode ? <X className="w-5 h-5" /> : <PanelLeftClose className="w-5 h-5" />}
            </button>
          )}
        </div>
        <p className="text-[11px] font-semibold text-[#9C8B7A] uppercase tracking-wider mt-2 pl-0.5">
          Gentlemen&apos;s Cuts &amp; Grooming
        </p>
      </div>

      {/* ── CTA BUTTON ── */}
      <div className="px-4 pt-3 pb-1.5">
        {userRole !== 'Terapis' ? (
          <button
            type="button"
            onClick={() => handleSelectNav('pos')}
            className="w-full min-h-[44px] bg-[#6F4E37] text-[#E8D8C3] hover:bg-[#583C29] transition-all duration-200 rounded-full py-2.5 px-4 flex justify-center items-center gap-2 font-bold cursor-pointer text-sm shadow-[0_4px_14px_rgba(111,78,55,0.35)] hover:shadow-[0_6px_20px_rgba(111,78,55,0.45)] active:scale-[0.99] uppercase tracking-wider"
          >
            <Plus className="w-4 h-4 flex-shrink-0" />
            <span>Pemesanan POS Cepat</span>
          </button>
        ) : (
          <div className="w-full min-h-[44px] bg-[#1F1B18] text-[#8A7A6B] border border-[#2E2620] rounded-full py-2.5 px-4 flex justify-center items-center gap-2 font-semibold text-sm select-none opacity-70 cursor-not-allowed">
            <Plus className="w-4 h-4 flex-shrink-0" />
            <span>Menu POS Terkunci</span>
          </div>
        )}
      </div>

      {/* ── NAVIGATION ── */}
      <nav aria-label="Menu utama" className="flex-1 flex flex-col gap-1 overflow-y-auto px-3 py-2">
        {navItems.map((item) => {
          const IconComponent = item.icon;
          const isActive = currentTab === item.id;

          return (
            <button
              type="button"
              key={item.id}
              onClick={() => handleSelectNav(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`
                group flex items-center gap-3 px-3.5 min-h-[44px] py-2.5 rounded-xl font-medium text-sm
                transition-all duration-200 cursor-pointer w-full text-left
                ${
                  isActive
                    ? 'bg-[#6F4E37] text-[#E8D8C3] font-semibold shadow-[0_2px_10px_rgba(111,78,55,0.35)]'
                    : 'text-[#B8A898] hover:bg-[#221D1A] hover:text-[#E8D8C3]'
                }
              `}
            >
              <IconComponent
                className={`w-[18px] h-[18px] flex-shrink-0 transition-colors ${
                  isActive ? 'text-[#E8D8C3]' : 'text-[#9C8B7A] group-hover:text-[#E8D8C3]'
                }`}
              />
              <span className="flex-1 leading-snug">{item.label}</span>
              {isActive && (
                <ChevronRight className="w-4 h-4 text-[#E8D8C3] ml-auto flex-shrink-0" />
              )}
            </button>
          );
        })}
      </nav>

      {/* ── FOOTER / USER SECTION ── */}
      <div className="px-4 pt-3 pb-4 border-t border-[#2E2620]">
        {/* User Info Card */}
        <div className="bg-[#1F1B18] rounded-2xl px-3 py-3 mb-2.5 border border-[#2E2620]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#6F4E37] flex items-center justify-center flex-shrink-0 shadow-[0_2px_8px_rgba(0,0,0,0.35)]">
              <User className="w-4 h-4 text-[#E8D8C3]" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-sm font-bold text-[#E8D8C3] block truncate leading-tight">
                {currentUser?.nama_lengkap || currentUser?.email || 'Pengguna'}
              </span>
              <span
                className={`text-[10px] font-bold uppercase tracking-wider mt-1 inline-block px-1.5 py-0.5 rounded-md ${roleColor}`}
              >
                {roleLabel}
              </span>
            </div>
          </div>
        </div>

        {/* Logout */}
        <button
          type="button"
          onClick={() => {
            if (isDrawerMode && onClose) onClose();
            onLogout();
          }}
          className="w-full min-h-[44px] text-sm font-semibold tracking-wide text-[#B8A898] flex items-center gap-2.5 hover:text-[#E8D8C3] hover:bg-[#221D1A] rounded-xl px-3 cursor-pointer transition-colors group"
        >
          <LogOut className="w-4 h-4 group-hover:text-[#E8D8C3] transition-colors flex-shrink-0" />
          <span>Sistem Keluar</span>
        </button>
      </div>
    </div>
  );

  // Portrait tablet drawer overlay (768px - 1023px)
  if (isDrawerMode) {
    return (
      <>
        {/* Backdrop overlay (only interactive when drawer is open) */}
        <div
          aria-hidden="true"
          onClick={onClose}
          className={`hidden md:block fixed inset-0 z-40 bg-[#141414]/50 backdrop-blur-[2px] transition-opacity duration-300 ease-out ${
            isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
        />

        {/* Slide-over drawer */}
        <aside
          id="app-sidebar"
          aria-label="Navigasi utama"
          aria-hidden={!isOpen}
          className={`hidden md:flex fixed inset-y-0 left-0 z-50 h-screen transition-[transform,visibility] duration-300 ease-out ${
            isOpen
              ? 'translate-x-0 visible pointer-events-auto'
              : '-translate-x-full invisible pointer-events-none'
          }`}
        >
          {sidebarPanelContent}
        </aside>
      </>
    );
  }

  // Landscape tablet & desktop docked collapsible sidebar (>= 1024px)
  return (
    <aside
      id="app-sidebar"
      aria-label="Navigasi utama"
      aria-hidden={!isOpen}
      className={`hidden md:flex flex-shrink-0 h-screen overflow-hidden transition-[width] duration-300 ease-out z-30 ${
        isOpen ? 'w-[252px] xl:w-[260px]' : 'w-0'
      }`}
    >
      <div
        className={`h-full transition-[transform,visibility] duration-300 ease-out ${
          isOpen ? 'translate-x-0 visible' : '-translate-x-full invisible pointer-events-none'
        }`}
      >
        {sidebarPanelContent}
      </div>
    </aside>
  );
}
