import { useState, type FormEvent } from 'react';
import { Check, Copy, Gift, Save, Share2 } from 'lucide-react';
import {
  formatDateTime,
  formatNumber,
  getLocalDateKey,
} from '../lib/validation';
import {
  BLUEPRINT_LIMITS,
  type CreditTransaction,
  type DailyBonusConfig,
  type UserProfile,
} from '../types';
import { resolveEffectiveDailyBonus } from '../services/adminService';

interface ReferralsViewProps {
  profile: UserProfile;
  transactions: CreditTransaction[];
  dailyBonusConfig: DailyBonusConfig | null;
  onClaimDailyBonus: () => Promise<void>;
  onUpdateName: (name: string) => Promise<void>;
  onCopySuccess: () => void;
}

export function ReferralsView({
  profile,
  transactions,
  dailyBonusConfig,
  onClaimDailyBonus,
  onUpdateName,
  onCopySuccess,
}: ReferralsViewProps) {
  const [claiming, setClaiming] = useState(false);
  const [copied, setCopied] = useState(false);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [savingName, setSavingName] = useState(false);

  const todayKey = getLocalDateKey();
  const alreadyClaimed = profile.lastDailyBonusDate === todayKey;
  const effectiveBonus = resolveEffectiveDailyBonus(dailyBonusConfig, todayKey);
  const referralUrl = `${window.location.origin}/?ref=${profile.referralCode}`;

  const handleClaim = async () => {
    if (alreadyClaimed) return;
    setClaiming(true);
    try {
      await onClaimDailyBonus();
    } finally {
      setClaiming(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(referralUrl);
    } catch {
      const temp = document.createElement('textarea');
      temp.value = referralUrl;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand('copy');
      document.body.removeChild(temp);
    }
    setCopied(true);
    onCopySuccess();
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveName = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed || trimmed === profile.displayName) return;
    setSavingName(true);
    try {
      await onUpdateName(trimmed);
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top 2-column grid: Daily Bonus + Referral */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-[#171717] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 lg:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="w-12 h-12 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
                <Gift className="w-6 h-6" />
              </div>
              {effectiveBonus.isOfferActive && (
                <span className="text-xs font-extrabold text-[#E50914]">
                  عرض خاص نشط
                </span>
              )}
            </div>
            <h2 className="font-display text-xl font-bold">
              المكافأة اليومية المجانية
            </h2>
            {effectiveBonus.isOfferActive && effectiveBonus.offerTitle && (
              <p className="text-xs font-bold text-amber-600 dark:text-amber-400">
                {effectiveBonus.offerTitle}
              </p>
            )}
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              ادخل يومياً واستلم{' '}
              <span className="font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                {formatNumber(effectiveBonus.amount)}
              </span>{' '}
              نقطة مجانية لتسريع حملاتك على يوتيوب.
            </p>
            {effectiveBonus.isOfferActive && effectiveBonus.expiresDate && (
              <p className="text-[11px] font-mono text-zinc-500">
                العرض ساري حتى: {effectiveBonus.expiresDate}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <button
              type="button"
              disabled={alreadyClaimed || claiming}
              onClick={() => void handleClaim()}
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 font-bold text-sm transition-colors disabled:bg-zinc-200 disabled:text-zinc-500 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {claiming
                ? 'جارٍ إضافة المكافأة...'
                : alreadyClaimed
                  ? 'تم استلام مكافأة اليوم'
                  : `استلام ${formatNumber(effectiveBonus.amount)} نقطة الآن`}
            </button>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center">
              {alreadyClaimed
                ? 'عد غداً للحصول على مكافأتك التالية.'
                : 'مكافأتك اليومية جاهزة للاستلام.'}
            </p>
          </div>
        </section>

        <section className="bg-white dark:bg-[#171717] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 lg:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="w-12 h-12 rounded-xl bg-blue-500/10 text-blue-500 flex items-center justify-center">
              <Share2 className="w-6 h-6" />
            </div>
            <h2 className="font-display text-xl font-bold">دعوة الأصدقاء</h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              شارك رابط دعوتك مع صناع المحتوى الآخرين لبناء مجتمع تبادل أكبر داخل
              المنصة.
            </p>
          </div>

          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={referralUrl}
                dir="ltr"
                aria-label="رابط الدعوة الخاص بك"
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0D0D0D] text-xs font-mono text-left"
              />
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#E50914] hover:bg-[#C20710] text-white text-sm font-bold transition-colors whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-3 border-t border-zinc-200 dark:border-zinc-800">
              <div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  كود الدعوة
                </p>
                <p className="font-mono font-bold text-lg tracking-wider mt-0.5">
                  {profile.referralCode}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  الإحالات المسجلة
                </p>
                <p className="font-mono font-bold text-lg tabular-nums mt-0.5">
                  {formatNumber(profile.referralsCount)}
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Account Name Update */}
      <section className="bg-white dark:bg-[#171717] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6">
        <h3 className="font-display font-bold text-base mb-4">
          إعدادات اسم العرض / القناة
        </h3>
        <form
          onSubmit={(e) => void handleSaveName(e)}
          className="flex flex-col sm:flex-row gap-3 max-w-xl"
        >
          <input
            type="text"
            required
            maxLength={BLUEPRINT_LIMITS.displayNameMax}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="اسم القناة أو الاسم الظاهر"
            className="flex-1 px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0D0D0D] text-sm focus:outline-none focus:ring-2 focus:ring-[#E50914]/40 focus:border-[#E50914]"
          />
          <button
            type="submit"
            disabled={savingName || !displayName.trim() || displayName.trim() === profile.displayName}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200 text-sm font-bold transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            <Save className="w-4 h-4" />
            <span>{savingName ? 'جارٍ الحفظ...' : 'حفظ الاسم'}</span>
          </button>
        </form>
      </section>

      {/* Full Credit History */}
      <section className="bg-white dark:bg-[#171717] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6">
        <h3 className="font-display font-bold text-base mb-4">
          سجل حركات النقاط الكامل
        </h3>

        {transactions.length === 0 ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400 text-center py-6">
            لا توجد عمليات مسجلة بعد.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                  <th className="py-2.5 px-3 text-right font-semibold">الوصف</th>
                  <th className="py-2.5 px-3 text-right font-semibold">التاريخ</th>
                  <th className="py-2.5 px-3 text-left font-semibold">القيمة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-3 px-3 font-medium">{tx.label}</td>
                    <td className="py-3 px-3 text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                      {formatDateTime(tx.createdAt?.toDate?.() ?? null)}
                    </td>
                    <td
                      dir="ltr"
                      className={`py-3 px-3 text-left font-mono font-bold tabular-nums whitespace-nowrap ${
                        tx.amount >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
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
