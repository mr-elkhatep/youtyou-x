import { useMemo, useState, type FormEvent } from 'react';
import { Clock, Coins, Link2, Minus, Plus, Send } from 'lucide-react';
import {
  extractYouTubeVideoId,
  formatNumber,
  isValidYouTubeUrl,
  sanitizeCampaignUrl,
} from '../lib/validation';
import {
  BLUEPRINT_LIMITS,
  SERVICE_LABELS,
  SERVICE_UNIT_LABELS,
  WATCH_BASE_SECONDS,
  WATCH_MAX_MULTIPLIER,
  WATCH_MIN_MULTIPLIER,
  WATCH_MULTIPLIER_PRESETS,
  WATCH_PRICE_STEP_PERCENT,
  calcScaledAmount,
  calcWatchSurchargePercent,
  formatWatchDurationLabel,
  getServiceCostMap,
  getServiceRewardMap,
  multiplierToWatchSeconds,
  supportsWatchDuration,
  type CampaignType,
  type PricingConfig,
  type UserProfile,
} from '../types';
import { MediaThumbnail } from './MediaThumbnail';

interface AddCampaignViewProps {
  profile: UserProfile;
  pricingConfig: PricingConfig | null;
  onCreate: (params: {
    title: string;
    url: string;
    type: CampaignType;
    target: number;
    watchSeconds?: number;
  }) => Promise<void>;
}

export function AddCampaignView({
  profile,
  pricingConfig,
  onCreate,
}: AddCampaignViewProps) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [type, setType] = useState<CampaignType>('views');
  const [target, setTarget] = useState(5);
  const [watchMultiplier, setWatchMultiplier] = useState<number>(WATCH_MIN_MULTIPLIER);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sanitizedUrl = useMemo(() => sanitizeCampaignUrl(url), [url]);
  const previewVideoId = useMemo(
    () => extractYouTubeVideoId(sanitizedUrl),
    [sanitizedUrl],
  );
  const serviceCosts = useMemo(
    () => getServiceCostMap(pricingConfig),
    [pricingConfig],
  );
  const serviceRewards = useMemo(
    () => getServiceRewardMap(pricingConfig),
    [pricingConfig],
  );

  const hasWatchOption = supportsWatchDuration(type);
  const watchSeconds = hasWatchOption
    ? multiplierToWatchSeconds(type, watchMultiplier)
    : 0;
  const baseUnitCost = serviceCosts[type];
  const baseUnitReward = serviceRewards[type];
  const unitCost = calcScaledAmount(baseUnitCost, type, watchSeconds);
  const unitReward = calcScaledAmount(baseUnitReward, type, watchSeconds);
  const surchargePercent = hasWatchOption
    ? calcWatchSurchargePercent(watchMultiplier)
    : 0;

  const validTarget = Math.min(
    BLUEPRINT_LIMITS.campaignTargetMax,
    Math.max(BLUEPRINT_LIMITS.campaignTargetMin, Number.isFinite(target) ? target : 1),
  );
  const totalCost = validTarget * unitCost;
  const insufficient = profile.credits < totalCost;

  const stepMultiplier = (delta: number) => {
    setWatchMultiplier((prev) =>
      Math.min(WATCH_MAX_MULTIPLIER, Math.max(WATCH_MIN_MULTIPLIER, prev + delta)),
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < BLUEPRINT_LIMITS.campaignTitleMin) {
      setError('يجب أن يكون عنوان الحملة 3 أحرف على الأقل.');
      return;
    }

    if (!isValidYouTubeUrl(sanitizedUrl)) {
      setError('يرجى إدخال رابط يوتيوب صحيح يبدأ بـ https:// (youtube.com أو youtu.be).');
      return;
    }

    if (insufficient) {
      setError(
        `رصيدك الحالي (${formatNumber(profile.credits)}) غير كافٍ لإطلاق حملة بتكلفة ${formatNumber(totalCost)} نقطة.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      await onCreate({
        title: trimmedTitle,
        url: sanitizedUrl,
        type,
        target: validTarget,
        watchSeconds,
      });
      setTitle('');
      setUrl('');
      setTarget(5);
      setWatchMultiplier(WATCH_MIN_MULTIPLIER);
    } catch {
      setError('تعذر إنشاء الحملة، يرجى المحاولة مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="lg:col-span-7 bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 lg:p-8 space-y-5"
      >
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold">إنشاء حملة جديدة</h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            استبدل نقاطك بتفاعل حقيقي وحدد وقت المشاهدة المناسب لحملتك
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="text-sm text-red-700 dark:text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl p-3"
          >
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="camp-title" className="block text-sm font-semibold">
            عنوان الحملة
          </label>
          <input
            id="camp-title"
            type="text"
            required
            minLength={BLUEPRINT_LIMITS.campaignTitleMin}
            maxLength={BLUEPRINT_LIMITS.campaignTitleMax}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="مثال: شرح مونتاج الفيديو للمبتدئين"
            className="w-full px-4 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm focus:outline-none focus:ring-2 focus:ring-[#E50914]/40 focus:border-[#E50914]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="camp-url" className="block text-sm font-semibold">
            رابط الفيديو أو القناة على يوتيوب
          </label>
          <div className="relative">
            <Link2 className="w-4 h-4 text-zinc-400 absolute right-3.5 top-3" />
            <input
              id="camp-url"
              type="url"
              required
              maxLength={BLUEPRINT_LIMITS.campaignUrlMax}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              dir="ltr"
              className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm font-mono text-left focus:outline-none focus:ring-2 focus:ring-[#E50914]/40 focus:border-[#E50914]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="camp-type" className="block text-sm font-semibold">
              نوع التفاعل
            </label>
            <select
              id="camp-type"
              value={type}
              onChange={(e) => setType(e.target.value as CampaignType)}
              className="w-full px-4 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#E50914]/40 focus:border-[#E50914]"
            >
              <option value="views">
                مشاهدات (تبدأ من {serviceCosts.views} نقطة / {WATCH_BASE_SECONDS} ث)
              </option>
              <option value="likes">
                مشاهدة وإعجاب (تبدأ من {serviceCosts.likes} نقاط / {WATCH_BASE_SECONDS} ث)
              </option>
              <option value="subs">
                مشتركين ({serviceCosts.subs} نقطة / مشترك)
              </option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="camp-qty" className="block text-sm font-semibold">
              العدد المطلوب
            </label>
            <input
              id="camp-qty"
              type="number"
              required
              min={BLUEPRINT_LIMITS.campaignTargetMin}
              max={BLUEPRINT_LIMITS.campaignTargetMax}
              value={target}
              onChange={(e) => setTarget(parseInt(e.target.value || '1', 10))}
              className="w-full px-4 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#E50914]/40 focus:border-[#E50914]"
            />
          </div>
        </div>

        {/* Watch Time & Price Multiplier Controls */}
        {hasWatchOption && (
          <div className="rounded-xl bg-[#F0F0F2] dark:bg-[#18181D] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#E50914]/12 text-[#E50914] flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-sm font-bold leading-tight">
                    {type === 'likes' ? 'مدة المشاهدة قبل الإعجاب' : 'مدة المشاهدة لكل مهمة'}
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    الحد الأدنى {WATCH_BASE_SECONDS} ثانية — كل ضعف إضافي يزيد السعر +{WATCH_PRICE_STEP_PERCENT}%
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center gap-1.5 bg-white dark:bg-[#1E1E24] border border-zinc-200 dark:border-zinc-700 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => stepMultiplier(-1)}
                  disabled={watchMultiplier <= WATCH_MIN_MULTIPLIER}
                  aria-label="خفض وقت المشاهدة 20 ثانية"
                  className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="px-2.5 text-center min-w-[92px]">
                  <div className="font-mono text-sm font-extrabold tabular-nums leading-none">
                    {watchSeconds} ث
                  </div>
                  <div className="text-[10px] font-bold text-[#E50914] mt-0.5 tabular-nums">
                    {watchMultiplier}× {surchargePercent > 0 ? `(+${surchargePercent}%)` : '(الأساس)'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => stepMultiplier(1)}
                  disabled={watchMultiplier >= WATCH_MAX_MULTIPLIER}
                  aria-label="زيادة وقت المشاهدة 20 ثانية"
                  className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
              {WATCH_MULTIPLIER_PRESETS.map((m) => {
                const secs = m * WATCH_BASE_SECONDS;
                const active = watchMultiplier === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setWatchMultiplier(m)}
                    className={`py-1.5 px-1 rounded-lg border text-center transition-colors ${
                      active
                        ? 'bg-[#E50914] border-[#E50914] text-white'
                        : 'bg-white dark:bg-[#18181D] border-zinc-950/[0.08] dark:border-white/[0.08] hover:border-[#E50914]/50 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <div className="font-mono text-xs font-extrabold tabular-nums leading-none">
                      {m}×
                    </div>
                    <div
                      className={`text-[10px] font-mono tabular-nums mt-0.5 ${
                        active ? 'text-white/90' : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {secs}ث
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t border-zinc-950/[0.08] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-400">
              <span>
                المدة المختارة:{' '}
                <strong className="text-zinc-900 dark:text-zinc-100">
                  {formatWatchDurationLabel(watchSeconds)}
                </strong>
              </span>
              <span className="font-mono tabular-nums">
                {baseUnitCost} →{' '}
                <strong className="text-[#E50914]">{unitCost}</strong> نقطة /{' '}
                {SERVICE_UNIT_LABELS[type]}
              </span>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || insufficient}
          className="w-full py-3 rounded-xl bg-[#E50914] hover:bg-[#C40812] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
        >
          <Send className="w-4 h-4" />
          <span>{submitting ? 'جارٍ إطلاق الحملة...' : 'إطلاق الحملة وخصم النقاط'}</span>
        </button>
      </form>

      {/* Live Preview & Cost Summary */}
      <aside className="lg:col-span-5 bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl overflow-hidden">
        <MediaThumbnail
          youtubeId={previewVideoId}
          title={title.trim() || 'معاينة الحملة'}
          type={type}
        />

        <div className="p-5 space-y-4">
          <div className="space-y-1">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {profile.displayName} · {SERVICE_LABELS[type]}
              {hasWatchOption ? ` · ${watchSeconds} ثانية (${watchMultiplier}×)` : ''}
            </p>
            <h3 className="font-bold text-base truncate">
              {title.trim() || 'عنوان حملتك سيظهر هنا'}
            </h3>
          </div>

          <div className="border-t border-zinc-950/[0.08] dark:border-white/[0.08] pt-4 space-y-2.5 text-sm">
            {hasWatchOption && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500 dark:text-zinc-400">
                    السعر الأساسي ({WATCH_BASE_SECONDS} ث)
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    {baseUnitCost} نقطة
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500 dark:text-zinc-400">
                    مضاعفة الوقت ({watchMultiplier}×)
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-[#E50914]">
                    {surchargePercent > 0 ? `+${surchargePercent}%` : 'الحد الأدنى'}
                  </span>
                </div>
              </>
            )}
            <div className="flex items-center justify-between">
              <span className="text-zinc-500 dark:text-zinc-400">تكلفة الشراء للوحدة</span>
              <span className="font-mono font-semibold tabular-nums">
                {unitCost} نقطة / {SERVICE_UNIT_LABELS[type]}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-500 dark:text-zinc-400">مكافأة المنفّذ</span>
              <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                +{unitReward} نقطة / {SERVICE_UNIT_LABELS[type]}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-500 dark:text-zinc-400">العدد المطلوب</span>
              <span className="font-mono font-semibold tabular-nums">
                {formatNumber(validTarget)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-500 dark:text-zinc-400">رصيدك الحالي</span>
              <span className="font-mono font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                {formatNumber(profile.credits)} نقطة
              </span>
            </div>
            <div className="pt-2.5 border-t border-zinc-950/[0.08] dark:border-white/[0.08] flex items-center justify-between">
              <span className="font-bold">التكلفة الإجمالية</span>
              <span
                className={`font-mono text-xl font-extrabold tabular-nums inline-flex items-center gap-1.5 ${
                  insufficient ? 'text-red-600 dark:text-red-400' : 'text-[#E50914]'
                }`}
              >
                <Coins className="w-4 h-4" />
                {formatNumber(totalCost)}
              </span>
            </div>
          </div>

          {insufficient && (
            <p className="text-xs text-red-600 dark:text-red-400 leading-relaxed">
              تحتاج إلى{' '}
              <span className="font-mono font-bold tabular-nums">
                {formatNumber(totalCost - profile.credits)}
              </span>{' '}
              نقطة إضافية لإطلاق هذه الحملة.
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}
