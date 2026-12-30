import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpLeft, CreditCard, Play, Plus } from 'lucide-react';
import {
  SERVICE_LABELS,
  STATUS_LABELS,
  type AppSection,
  type Campaign,
  type CreditTransaction,
  type DailyStat,
  type UserProfile,
} from '../types';
import {
  formatDateTime,
  formatNumber,
  getLast7DateKeys,
} from '../lib/validation';

interface DashboardViewProps {
  profile: UserProfile;
  userCampaigns: Campaign[];
  dailyStats: DailyStat[];
  transactions: CreditTransaction[];
  loadingSecondary: boolean;
  isDark: boolean;
  onNavigate: (section: AppSection) => void;
}

export function DashboardView({
  profile,
  userCampaigns,
  dailyStats,
  transactions,
  loadingSecondary,
  isDark,
  onNavigate,
}: DashboardViewProps) {
  const stats = useMemo(() => {
    const activeCount = userCampaigns.filter((c) => c.status === 'active').length;
    const totalViews = userCampaigns
      .filter((c) => c.type === 'views')
      .reduce((sum, c) => sum + c.current, 0);
    const totalSubsAndLikes = userCampaigns
      .filter((c) => c.type === 'subs' || c.type === 'likes')
      .reduce((sum, c) => sum + c.current, 0);
    return { activeCount, totalViews, totalSubsAndLikes };
  }, [userCampaigns]);

  const chartData = useMemo(() => {
    const byDate = new Map(dailyStats.map((s) => [s.dateKey, s]));
    return getLast7DateKeys().map(({ dateKey, label }) => {
      const entry = byDate.get(dateKey);
      return {
        label,
        credits: entry?.creditsEarned ?? 0,
        tasks: entry?.tasksCompleted ?? 0,
      };
    });
  }, [dailyStats]);

  const hasChartActivity = chartData.some((d) => d.credits > 0);
  const axisColor = isDark ? '#71717a' : '#71717a';
  const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(9,9,11,0.06)';

  return (
    <div className="space-y-6">
      {/* Crisp welcome header — one dominant focal action */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-1">
        <div className="space-y-1 max-w-xl">
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-zinc-950 dark:text-white">
            مرحباً، {profile.displayName}
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            أتممت{' '}
            <span className="font-mono font-bold text-zinc-950 dark:text-white tabular-nums">
              {formatNumber(profile.totalTasksCompleted)}
            </span>{' '}
            مهمة · حوّل نقاطك إلى مشاهدات ومشتركين حقيقيين لقناتك.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('earn')}
            className="inline-flex items-center gap-2 bg-[#E50914] hover:bg-[#C40812] text-white font-bold px-5 py-2.5 rounded-lg text-sm transition-colors whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            <span>كسب النقاط</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('add-campaign')}
            className="inline-flex items-center gap-2 bg-white dark:bg-[#111114] border border-zinc-950/[0.12] dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-[#18181D] font-bold px-4 py-2.5 rounded-lg text-sm transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>حملة جديدة</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('buy-credits')}
            className="inline-flex items-center gap-2 bg-white dark:bg-[#111114] border border-zinc-950/[0.12] dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-[#18181D] font-bold px-4 py-2.5 rounded-lg text-sm transition-colors whitespace-nowrap"
          >
            <CreditCard className="w-4 h-4" />
            <span>شحن الرصيد</span>
          </button>
        </div>
      </section>

      {/* Unified hairline-divided KPI strip (zero floating card clutter) */}
      <section className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-zinc-950/[0.08] dark:divide-white/[0.08] overflow-hidden">
        <div className="p-5 sm:p-6 space-y-1.5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            رصيد النقاط الحالي
          </p>
          <p className="text-3xl font-extrabold font-mono tabular-nums text-zinc-950 dark:text-white">
            {formatNumber(profile.credits)}
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-1.5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            الحملات النشطة
          </p>
          <p className="text-3xl font-extrabold font-mono tabular-nums text-zinc-950 dark:text-white">
            {formatNumber(stats.activeCount)}
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-1.5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            المشاهدات المكتسبة
          </p>
          <p className="text-3xl font-extrabold font-mono tabular-nums text-zinc-950 dark:text-white">
            {formatNumber(stats.totalViews)}
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-1.5">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            المشتركين والإعجابات
          </p>
          <p className="text-3xl font-extrabold font-mono tabular-nums text-zinc-950 dark:text-white">
            {formatNumber(stats.totalSubsAndLikes)}
          </p>
        </div>
      </section>

      {/* Chart + Recent Campaigns */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 flex flex-col">
          <div className="mb-5">
            <h3 className="font-display font-bold text-base text-zinc-950 dark:text-white">
              النقاط المكتسبة خلال آخر 7 أيام
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              تتحدث تلقائياً مع كل مهمة مكتملة أو مكافأة يومية
            </p>
          </div>

          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="creditArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#E50914" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#E50914" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke={gridColor}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: axisColor, fontSize: 12 }}
                  axisLine={{ stroke: gridColor }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: axisColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#18181D' : '#ffffff',
                    borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(9,9,11,0.1)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    direction: 'rtl',
                  }}
                  formatter={(value) => [`${formatNumber(Number(value))} نقطة`, 'المكتسب']}
                />
                <Area
                  type="monotone"
                  dataKey="credits"
                  stroke="#E50914"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#creditArea)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {!loadingSecondary && !hasChartActivity && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-3 text-center">
              لا يوجد نشاط مسجل في آخر 7 أيام — أكمل أول مهمة ليظهر نموك هنا.
            </p>
          )}
        </div>

        {/* Recent Campaigns */}
        <div className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display font-bold text-base text-zinc-950 dark:text-white">
              آخر الحملات
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('my-campaigns')}
              className="text-xs font-bold text-[#E50914] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              عرض الكل
              <ArrowUpLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          {userCampaigns.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 gap-3">
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                لا توجد حملات مضافة بعد.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('add-campaign')}
                className="text-sm font-bold text-[#E50914] hover:underline"
              >
                أنشئ حملتك الأولى
              </button>
            </div>
          ) : (
            <div className="divide-y divide-zinc-950/[0.06] dark:divide-white/[0.06] flex-1">
              {userCampaigns.slice(0, 4).map((camp) => {
                const pct = Math.min(
                  100,
                  Math.round((camp.current / camp.target) * 100),
                );
                return (
                  <div key={camp.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold truncate text-zinc-950 dark:text-white">
                        {camp.title}
                      </p>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400 shrink-0">
                        {SERVICE_LABELS[camp.type]} · {STATUS_LABELS[camp.status]}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-zinc-200 dark:bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#E50914] rounded-full transition-transform duration-300 origin-right"
                        style={{ transform: `scaleX(${pct / 100})` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                      <span>
                        {camp.current} / {camp.target}
                      </span>
                      <span>{pct}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Recent Ledger Transactions */}
      <section className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-950/[0.07] dark:border-white/[0.07] flex items-center justify-between">
          <h3 className="font-display font-bold text-base text-zinc-950 dark:text-white">
            أحدث حركات الرصيد
          </h3>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            آخر 5 عمليات
          </span>
        </div>

        {loadingSecondary ? (
          <div className="p-6 space-y-2.5">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-9 rounded-lg bg-zinc-100 dark:bg-white/[0.04]"
              />
            ))}
          </div>
        ) : transactions.length === 0 ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400 py-8 text-center">
            لا توجد حركات مسجلة حتى الآن.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-950/[0.06] dark:border-white/[0.06] text-zinc-500 dark:text-zinc-400 text-xs">
                  <th className="py-2.5 px-6 text-right font-semibold">الوصف</th>
                  <th className="py-2.5 px-4 text-right font-semibold">التاريخ</th>
                  <th className="py-2.5 px-6 text-left font-semibold">النقاط</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-950/[0.06] dark:divide-white/[0.06]">
                {transactions.slice(0, 5).map((tx) => (
                  <tr
                    key={tx.id}
                    className="hover:bg-zinc-950/[0.02] dark:hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="py-3 px-6 font-medium text-zinc-900 dark:text-zinc-100">
                      {tx.label}
                    </td>
                    <td className="py-3 px-4 text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap font-mono tabular-nums">
                      {formatDateTime(tx.createdAt?.toDate?.() ?? null)}
                    </td>
                    <td
                      className={`py-3 px-6 text-left font-mono font-bold tabular-nums whitespace-nowrap ${
                        tx.amount >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                      dir="ltr"
                    >
                      {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
