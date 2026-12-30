import { useState, type ReactNode } from 'react';
import {
  Coins,
  CreditCard,
  Gift,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Moon,
  PlusCircle,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { type AppSection, type UserProfile } from '../types';
import { formatNumber } from '../lib/validation';

interface AppShellProps {
  profile: UserProfile;
  activeSection: AppSection;
  onNavigate: (section: AppSection) => void;
  onOpenAdminPortal?: () => void;
  onLogout: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  children: ReactNode;
}

const NAV_ITEMS: {
  id: AppSection;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'dashboard', label: 'لوحة التحكم', icon: LayoutDashboard },
  { id: 'earn', label: 'كسب النقاط', icon: Coins },
  { id: 'buy-credits', label: 'شحن النقاط', icon: CreditCard },
  { id: 'add-campaign', label: 'إضافة حملة', icon: PlusCircle },
  { id: 'my-campaigns', label: 'حملاتي', icon: ListChecks },
  { id: 'referrals', label: 'المكافآت والإحالة', icon: Gift },
];

const SECTION_TITLES: Record<AppSection, string> = {
  dashboard: 'لوحة التحكم',
  earn: 'كسب النقاط',
  'buy-credits': 'شراء وشحن النقاط',
  'add-campaign': 'إضافة حملة جديدة',
  'my-campaigns': 'إدارة حملاتي',
  referrals: 'المكافأة اليومية والإحالة',
  admin: 'لوحة إدارة المشرف',
};

export function AppShell({
  profile,
  activeSection,
  onNavigate,
  onOpenAdminPortal,
  onLogout,
  isDark,
  onToggleTheme,
  children,
}: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const handleSelect = (section: AppSection) => {
    onNavigate(section);
    setSidebarOpen(false);
  };

  const initial = (profile.displayName?.charAt(0) || 'م').toUpperCase();

  return (
    <div
      dir="rtl"
      className="min-h-screen flex bg-[#F7F7F8] dark:bg-[#0D0D0D] text-zinc-900 dark:text-zinc-100"
    >
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-black/50 z-30 lg:hidden"
        />
      )}

      {/* Right Sidebar (RTL) */}
      <aside
        className={`fixed inset-y-0 right-0 z-40 w-64 bg-white dark:bg-[#141414] border-l border-zinc-200 dark:border-zinc-800/90 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Brand */}
        <div className="h-16 px-5 border-b border-zinc-200 dark:border-zinc-800/90 flex items-center justify-between">
          <button
            type="button"
            onClick={() => handleSelect('dashboard')}
            className="font-display text-xl font-extrabold tracking-tight whitespace-nowrap shrink-0"
          >
            يوتيو-<span className="text-[#E50914]">إكس</span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="إغلاق القائمة"
            className="lg:hidden p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation (member-only) */}
        <nav className="flex-1 p-3.5 space-y-1 overflow-y-auto" aria-label="التنقل الرئيسي">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#E50914] text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* User Footer */}
        <div className="p-4 border-t border-zinc-200 dark:border-zinc-800/90 space-y-3">
          {onOpenAdminPortal && (
            <button
              type="button"
              onClick={onOpenAdminPortal}
              className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-bold transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#E50914]" />
              <span>فتح بوابة الإدارة المستقلة</span>
            </button>
          )}
          <div className="flex items-center gap-3 min-w-0">
            {profile.photoURL ? (
              <img
                src={profile.photoURL}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover shrink-0 border border-zinc-200 dark:border-zinc-700"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-zinc-900 dark:bg-zinc-200 text-white dark:text-zinc-900 font-bold flex items-center justify-center text-sm shrink-0">
                {initial}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold truncate">{profile.displayName}</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate font-mono">
                {profile.email}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (3 concise zones) */}
        <header className="h-16 sticky top-0 z-20 px-4 lg:px-8 bg-[#F7F7F8]/90 dark:bg-[#0D0D0D]/90 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800/90 flex items-center justify-between gap-4">
          {/* Zone 1: Menu + Breadcrumb title */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="فتح القائمة"
              className="lg:hidden p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#171717] text-zinc-700 dark:text-zinc-200 shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 min-w-0 text-sm">
              <span className="hidden sm:inline text-zinc-400 dark:text-zinc-500 whitespace-nowrap">
                يوتيو-إكس
              </span>
              <span className="hidden sm:inline text-zinc-300 dark:text-zinc-700">/</span>
              <h1 className="font-display font-bold text-base text-zinc-900 dark:text-zinc-100 truncate">
                {SECTION_TITLES[activeSection]}
              </h1>
            </div>
          </div>

          {/* Zone 2: Clean credit readout + theme toggle + primary CTA */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('buy-credits')}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-[#171717] border border-zinc-200 dark:border-zinc-800 text-sm font-bold tabular-nums hover:border-[#E50914] transition-colors whitespace-nowrap shrink-0"
              title="انقر لشحن النقاط"
            >
              <Coins className="w-4 h-4 text-amber-500 shrink-0" />
              <span>{formatNumber(profile.credits)}</span>
              <span className="hidden sm:inline text-xs font-medium text-zinc-500 dark:text-zinc-400">
                نقطة
              </span>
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

        {/* Page Content */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
