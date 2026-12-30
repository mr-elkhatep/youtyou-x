import { useState, type ReactNode } from 'react';
import {
  ArrowRightLeft,
  Gift,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Tag,
  Undo2,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { StaffPermission, UserProfile } from '../types';

export type AdminTab =
  | 'overview'
  | 'recharges'
  | 'pricing'
  | 'users'
  | 'cancellations'
  | 'daily-offer'
  | 'codes'
  | 'staff';

interface AdminShellProps {
  profile: UserProfile;
  isSuperAdmin: boolean;
  permissions: Set<StaffPermission>;
  roleLabel?: string;
  activeTab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  pendingRechargesCount: number;
  pendingCancelsCount: number;
  onSwitchToUserApp: () => void;
  onLogout: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  children: ReactNode;
}

const ADMIN_TAB_TITLES: Record<AdminTab, string> = {
  overview: 'نظرة عامة ومراقبة التشغيل',
  recharges: 'طلبات شحن النقاط',
  pricing: 'تسعير النقاط والمهام',
  users: 'إدارة الأعضاء والحظر',
  cancellations: 'طلبات إلغاء الحملات والاسترداد',
  'daily-offer': 'عروض الهدايا اليومية',
  codes: 'البرومو كود والقسائم',
  staff: 'إدارة المشرفين وتحديد المهام',
};

export function canAccessAdminTab(
  tab: AdminTab,
  isSuperAdmin: boolean,
  permissions: Set<StaffPermission>,
): boolean {
  if (isSuperAdmin) return true;
  switch (tab) {
    case 'overview':
      return (
        permissions.has('recharges') ||
        permissions.has('campaigns') ||
        permissions.has('users') ||
        permissions.has('cancellations')
      );
    case 'recharges':
      return permissions.has('recharges');
    case 'pricing':
      return permissions.has('pricing');
    case 'users':
      return permissions.has('users');
    case 'cancellations':
      return permissions.has('cancellations');
    case 'daily-offer':
    case 'codes':
      return permissions.has('offers') || (tab === 'codes' && permissions.has('recharges'));
    case 'staff':
      return false;
    default:
      return false;
  }
}

export function getFirstAllowedAdminTab(
  isSuperAdmin: boolean,
  permissions: Set<StaffPermission>,
): AdminTab {
  const order: AdminTab[] = [
    'overview',
    'recharges',
    'users',
    'cancellations',
    'daily-offer',
    'codes',
    'pricing',
  ];
  for (const tab of order) {
    if (canAccessAdminTab(tab, isSuperAdmin, permissions)) {
      return tab;
    }
  }
  return 'overview';
}

export function AdminShell({
  profile,
  isSuperAdmin,
  permissions,
  roleLabel,
  activeTab,
  onSelectTab,
  pendingRechargesCount,
  pendingCancelsCount,
  onSwitchToUserApp,
  onLogout,
  isDark,
  onToggleTheme,
  children,
}: AdminShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const allNavItems: {
    id: AdminTab;
    label: string;
    icon: typeof LayoutGrid;
    badge?: number;
  }[] = [
    { id: 'overview', label: 'مراقبة التشغيل', icon: LayoutGrid },
    {
      id: 'recharges',
      label: 'طلبات الشحن',
      icon: Wallet,
      badge: pendingRechargesCount,
    },
    { id: 'pricing', label: 'تسعير النقاط والمهام', icon: SlidersHorizontal },
    { id: 'users', label: 'الأعضاء والحظر', icon: Users },
    {
      id: 'cancellations',
      label: 'إلغاء الحملات',
      icon: Undo2,
      badge: pendingCancelsCount,
    },
    { id: 'daily-offer', label: 'الهدايا اليومية', icon: Gift },
    { id: 'codes', label: 'البرومو كود والقسائم', icon: Tag },
    { id: 'staff', label: 'المشرفين والصلاحيات', icon: UserCog },
  ];

  const navItems = allNavItems.filter((item) =>
    canAccessAdminTab(item.id, isSuperAdmin, permissions),
  );

  const handleSelect = (tab: AdminTab) => {
    onSelectTab(tab);
    setSidebarOpen(false);
  };

  return (
    <div
      dir="rtl"
      className="min-h-screen flex bg-[#F4F4F6] dark:bg-[#0A0A0B] text-zinc-900 dark:text-zinc-100"
    >
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-black/60 z-30 lg:hidden"
        />
      )}

      {/* Standalone Admin Sidebar */}
      <aside
        className={`fixed inset-y-0 right-0 z-40 w-68 bg-zinc-950 text-zinc-100 border-l border-zinc-800 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Brand */}
        <div className="h-16 px-5 border-b border-zinc-800 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleSelect(navItems[0]?.id ?? 'overview')}
            className="flex items-center gap-2.5 text-right min-w-0"
          >
            <div className="w-8 h-8 rounded-lg bg-[#E50914] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-extrabold tracking-tight leading-tight">
                يوتيو-<span className="text-[#E50914]">إكس</span> الإدارة
              </p>
              <p className="text-[10px] text-zinc-400 font-semibold truncate">
                {isSuperAdmin ? 'المشرف الرئيسي' : roleLabel || 'مشرف مساعد'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="إغلاق القائمة"
            className="lg:hidden p-1.5 text-zinc-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Admin Navigation (filtered strictly by permissions) */}
        <nav
          className="flex-1 p-3.5 space-y-1 overflow-y-auto"
          aria-label="تنقل لوحة الإدارة"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#E50914] text-white'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`font-mono text-[11px] font-extrabold tabular-nums px-1.5 py-0.5 rounded-md shrink-0 ${
                      active
                        ? 'bg-white/25 text-white'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer: Switch to member view + Admin identity + Logout */}
        <div className="p-4 border-t border-zinc-800 space-y-3">
          <button
            type="button"
            onClick={onSwitchToUserApp}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-bold transition-colors whitespace-nowrap"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>الانتقال إلى واجهة العضو</span>
          </button>

          <div className="min-w-0 px-1">
            <p className="text-xs font-bold text-white truncate">
              {profile.displayName}
            </p>
            <p
              dir="ltr"
              className="text-[11px] text-zinc-400 font-mono truncate text-right"
            >
              {profile.email}
            </p>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-semibold text-zinc-400 hover:text-red-400 hover:bg-red-500/10 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Main Admin Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 sticky top-0 z-20 px-4 lg:px-8 bg-[#F4F4F6]/90 dark:bg-[#0A0A0B]/90 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="فتح قائمة الإدارة"
              className="lg:hidden p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#171717] text-zinc-700 dark:text-zinc-200 shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 min-w-0 text-sm">
              <span className="hidden sm:inline font-bold text-[#E50914] whitespace-nowrap">
                لوحة الإدارة
              </span>
              <span className="hidden sm:inline text-zinc-400">/</span>
              <h1 className="font-display font-bold text-base text-zinc-900 dark:text-zinc-100 truncate">
                {ADMIN_TAB_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {permissions.has('recharges') &&
              pendingRechargesCount > 0 &&
              activeTab !== 'recharges' && (
                <button
                  type="button"
                  onClick={() => handleSelect('recharges')}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-700 dark:text-amber-300 text-xs font-bold hover:bg-amber-500/25 transition-colors whitespace-nowrap"
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>{pendingRechargesCount} طلب شحن معلق</span>
                </button>
              )}

            <button
              type="button"
              onClick={onSwitchToUserApp}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#171717] hover:border-zinc-400 text-xs font-bold transition-colors whitespace-nowrap"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>واجهة العضو</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="تبديل المظهر"
              className="w-9 h-9 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#171717] hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center transition-colors shrink-0"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-zinc-700" />
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
