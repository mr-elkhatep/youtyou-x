import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  PauseCircle,
  Play,
  ThumbsUp,
  UserPlus,
  X,
} from 'lucide-react';
import { STARTER_TASKS } from '../lib/starterCatalog';
import { buildTaskTargetKey } from '../lib/validation';
import {
  WATCH_BASE_SECONDS,
  calcScaledAmount,
  formatWatchDurationLabel,
  getCampaignWatchSeconds,
  getServiceRewardMap,
  getWatchMultiplier,
  type Campaign,
  type CampaignType,
  type PricingConfig,
  type StarterTask,
} from '../types';
import { MediaThumbnail } from './MediaThumbnail';

interface ActiveWatchTask {
  source: 'community' | 'starter';
  id: string;
  title: string;
  type: CampaignType;
  youtubeId: string;
  url: string;
  reward: number;
  durationSeconds: number;
  campaign?: Campaign;
  starterTask?: StarterTask;
}

interface EarnViewProps {
  currentUid: string;
  activeCampaigns: Campaign[];
  completedCampaignIds: Set<string>;
  completedStarterIds: Set<string>;
  completedTargetKeys: Set<string>;
  pricingConfig: PricingConfig | null;
  onCompleteCommunity: (campaign: Campaign) => Promise<void>;
  onCompleteStarter: (task: StarterTask) => Promise<void>;
  onOpenCreateCampaign: () => void;
}

export function EarnView({
  currentUid,
  activeCampaigns,
  completedCampaignIds,
  completedStarterIds,
  completedTargetKeys,
  pricingConfig,
  onCompleteCommunity,
  onCompleteStarter,
  onOpenCreateCampaign,
}: EarnViewProps) {
  const serviceRewards = useMemo(
    () => getServiceRewardMap(pricingConfig),
    [pricingConfig],
  );
  const [tab, setTab] = useState<CampaignType>('views');
  const [activeWatch, setActiveWatch] = useState<ActiveWatchTask | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(WATCH_BASE_SECONDS);
  const [tabPaused, setTabPaused] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openedExternalIds, setOpenedExternalIds] = useState<Set<string>>(
    () => new Set(),
  );
  const completedGuardRef = useRef(false);

  const effectiveTargetKeys = useMemo(() => {
    const merged = new Set(completedTargetKeys);
    for (const task of STARTER_TASKS) {
      if (completedStarterIds.has(task.id)) {
        merged.add(buildTaskTargetKey(task.type, task.url, task.youtubeId));
      }
    }
    return merged;
  }, [completedTargetKeys, completedStarterIds]);

  const isTaskCompleted = (
    source: 'community' | 'starter',
    item: { id: string; type: CampaignType; url: string; youtubeId: string },
  ) => {
    if (source === 'community' && completedCampaignIds.has(item.id)) return true;
    if (source === 'starter' && completedStarterIds.has(item.id)) return true;
    const key = buildTaskTargetKey(item.type, item.url, item.youtubeId);
    return effectiveTargetKeys.has(key);
  };

  const communityFiltered = useMemo(
    () =>
      activeCampaigns.filter(
        (c) => c.type === tab && c.ownerId !== currentUid,
      ),
    [activeCampaigns, currentUid, tab],
  );

  const starterFiltered = useMemo(
    () => STARTER_TASKS.filter((t) => t.type === tab),
    [tab],
  );

  // Pause countdown while user switches away from this browser tab
  useEffect(() => {
    const handleVisibility = () => {
      setTabPaused(document.hidden);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Countdown tick — auto-completes `views`, waits for Like confirmation on `likes`
  useEffect(() => {
    if (!activeWatch || tabPaused || secondsLeft <= 0) return;

    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          if (activeWatch.type === 'views' && !completedGuardRef.current) {
            completedGuardRef.current = true;
            const currentTask = activeWatch;
            setActiveWatch(null);
            setBusyId(currentTask.id);
            const action =
              currentTask.source === 'community' && currentTask.campaign
                ? onCompleteCommunity(currentTask.campaign)
                : currentTask.starterTask
                  ? onCompleteStarter(currentTask.starterTask)
                  : Promise.resolve();
            void action.finally(() => setBusyId(null));
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [activeWatch, tabPaused, secondsLeft, onCompleteCommunity, onCompleteStarter]);

  useEffect(() => {
    if (!activeWatch) return;
    const item =
      activeWatch.source === 'community'
        ? activeWatch.campaign
        : activeWatch.starterTask;
    if (item && isTaskCompleted(activeWatch.source, item)) {
      setActiveWatch(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWatch, completedCampaignIds, completedStarterIds, effectiveTargetKeys]);

  const startWatchTask = (task: ActiveWatchTask) => {
    const item = task.source === 'community' ? task.campaign : task.starterTask;
    if (!item || busyId === task.id || isTaskCompleted(task.source, item)) {
      return;
    }
    completedGuardRef.current = false;
    setTabPaused(false);
    setActiveWatch(task);
    setSecondsLeft(Math.max(WATCH_BASE_SECONDS, task.durationSeconds));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleMarkOpened = (id: string) => {
    setOpenedExternalIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const handleConfirmExternal = async (
    source: 'community' | 'starter',
    item: Campaign | StarterTask,
  ) => {
    if (busyId === item.id || isTaskCompleted(source, item)) return;
    setBusyId(item.id);
    try {
      if (source === 'community') {
        await onCompleteCommunity(item as Campaign);
      } else {
        await onCompleteStarter(item as StarterTask);
      }
      setActiveWatch((prev) => (prev?.id === item.id ? null : prev));
      setOpenedExternalIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    } finally {
      setBusyId(null);
    }
  };

  const progressRatio = activeWatch
    ? (activeWatch.durationSeconds - secondsLeft) / activeWatch.durationSeconds
    : 0;
  const activeWatchOpened = activeWatch ? openedExternalIds.has(activeWatch.id) : false;
  const activeWatchTimerDone = secondsLeft <= 0;
  const activeWatchIsLike = activeWatch?.type === 'likes';

  return (
    <div className="space-y-6">
      {/* Segmented task category tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="أنواع المهام"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#171717] border border-zinc-200 dark:border-zinc-800"
        >
          {(
            [
              { id: 'views', label: `مشاهدات (من +${serviceRewards.views})`, icon: Eye },
              { id: 'likes', label: `مشاهدة وإعجاب (من +${serviceRewards.likes})`, icon: ThumbsUp },
              { id: 'subs', label: `مشتركين (+${serviceRewards.subs})`, icon: UserPlus },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#E50914] text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          الحد الأدنى للمشاهدة {WATCH_BASE_SECONDS} ثانية — والمكافأة تتضاعف +60% مع كل ضعف وقت إضافي
        </p>
      </div>

      {/* Active embedded video watch / watch+like player */}
      {activeWatch && (
        <section className="bg-white dark:bg-[#171717] border border-[#E50914]/50 rounded-2xl p-5 lg:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display font-bold text-lg truncate">
                  {activeWatch.title}
                </h3>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-[11px] font-mono font-bold text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                  <Clock className="w-3 h-3" />
                  {formatWatchDurationLabel(activeWatch.durationSeconds)}
                </span>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                {activeWatchIsLike
                  ? `أكمل وقت المشاهدة ثم افتح الفيديو على يوتيوب واضغط إعجاب لتستلم +${activeWatch.reward} نقطة`
                  : `أبقِ المشغل مفتوحاً حتى ينتهي العد التنازلي لإضافة +${activeWatch.reward} نقطة تلقائياً`}
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              {tabPaused && !activeWatchTimerDone && (
                <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold whitespace-nowrap">
                  <PauseCircle className="w-4 h-4" />
                  <span>العداد متوقف</span>
                </div>
              )}
              <div
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-white text-sm font-bold font-mono tabular-nums whitespace-nowrap ${
                  activeWatchTimerDone ? 'bg-emerald-600' : 'bg-[#E50914]'
                }`}
              >
                {activeWatchTimerDone ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>تمت المشاهدة</span>
                  </>
                ) : (
                  <>
                    <Clock className="w-4 h-4" />
                    <span>{secondsLeft} ث</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveWatch(null)}
                aria-label="إلغاء المشاهدة"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm font-semibold whitespace-nowrap"
              >
                <X className="w-4 h-4" />
                <span>إلغاء</span>
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <div className="w-full h-2.5 bg-zinc-200 dark:bg-zinc-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-transform duration-1000 ease-linear origin-right ${
                  activeWatchTimerDone ? 'bg-emerald-500' : 'bg-[#E50914]'
                }`}
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, progressRatio))})` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-500">
              <span>{Math.round(progressRatio * 100)}% مكتمل</span>
              <a
                href={activeWatch.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => handleMarkOpened(activeWatch.id)}
                className="inline-flex items-center gap-1 font-sans font-semibold hover:text-[#E50914]"
              >
                <ExternalLink className="w-3 h-3" />
                <span>فتح الفيديو على يوتيوب</span>
              </a>
            </div>
          </div>

          <div className="aspect-video w-full max-w-3xl mx-auto rounded-xl overflow-hidden bg-black">
            <iframe
              className="w-full h-full"
              src={`https://www.youtube.com/embed/${activeWatch.youtubeId}?autoplay=1&mute=1&rel=0`}
              title={activeWatch.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>

          {/* 2-step Watch + Like action bar */}
          {activeWatchIsLike && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#111111] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5 text-xs">
                <div
                  className={`flex items-center gap-2 font-bold ${
                    activeWatchTimerDone
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    1. إكمال المشاهدة ({activeWatch.durationSeconds} ثانية)
                    {activeWatchTimerDone ? ' — مكتملة' : ` — متبقي ${secondsLeft} ث`}
                  </span>
                </div>
                <div
                  className={`flex items-center gap-2 font-bold ${
                    activeWatchOpened
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  <ThumbsUp className="w-4 h-4 shrink-0" />
                  <span>
                    2. فتح الفيديو ووضع إعجاب على يوتيوب
                    {activeWatchOpened ? ' — تم الفتح' : ' — اضغط الزر المجاور'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={activeWatch.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleMarkOpened(activeWatch.id)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1B1B1B] hover:border-[#E50914] text-xs font-bold whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>افتح للإعجاب</span>
                </a>
                <button
                  type="button"
                  disabled={
                    !activeWatchTimerDone ||
                    !activeWatchOpened ||
                    busyId === activeWatch.id
                  }
                  onClick={() => {
                    const targetItem =
                      activeWatch.source === 'community'
                        ? activeWatch.campaign
                        : activeWatch.starterTask;
                    if (targetItem) {
                      void handleConfirmExternal(activeWatch.source, targetItem);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {busyId === activeWatch.id
                      ? 'جارٍ الحفظ...'
                      : `تأكيد الإعجاب (+${activeWatch.reward})`}
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Section 1: Live Community Campaigns */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display font-bold text-lg">حملات المجتمع النشطة</h2>
          <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
            {communityFiltered.length} حملة متاحة
          </span>
        </div>

        {communityFiltered.length === 0 ? (
          <div className="bg-white dark:bg-[#171717] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
              لا توجد حملات مجتمعية من أعضاء آخرين في هذا القسم حالياً
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              يمكنك تنفيذ مهام البداية أدناه لجمع نقاط إضافية، أو إضافة حملتك ليظهر فيديوك لبقية صناع المحتوى.
            </p>
            <button
              type="button"
              onClick={onOpenCreateCampaign}
              className="mt-2 inline-flex items-center gap-2 text-sm font-bold text-[#E50914] hover:underline"
            >
              إضافة حملة جديدة
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {communityFiltered.map((camp) => {
              const targetKey = buildTaskTargetKey(
                camp.type,
                camp.url,
                camp.youtubeId,
              );
              const isDirectDone = completedCampaignIds.has(camp.id);
              const isTargetDone =
                !isDirectDone && effectiveTargetKeys.has(targetKey);
              const isDone = isDirectDone || isTargetDone;
              const isBusy = busyId === camp.id;
              const opened = openedExternalIds.has(camp.id);
              const watchSecs = getCampaignWatchSeconds(camp.type, camp.watchSeconds);
              const multiplier = getWatchMultiplier(camp.type, camp.watchSeconds);
              const scaledReward = calcScaledAmount(
                serviceRewards[camp.type],
                camp.type,
                camp.watchSeconds,
              );
              const hasEmbeddedWatch =
                (camp.type === 'views' || camp.type === 'likes') && Boolean(camp.youtubeId);

              return (
                <article
                  key={camp.id}
                  className="group bg-white dark:bg-[#171717] border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden flex flex-col"
                >
                  <MediaThumbnail
                    youtubeId={camp.youtubeId}
                    title={camp.title}
                    type={camp.type}
                  />
                  <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                        <span className="truncate">{camp.ownerName}</span>
                        <span className="font-mono font-bold text-[#E50914] shrink-0 tabular-nums">
                          +{scaledReward} نقطة
                        </span>
                      </div>
                      <h3 className="font-bold text-sm leading-snug line-clamp-2">
                        {camp.title}
                      </h3>
                      <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                        <span>التقدم: {camp.current} / {camp.target}</span>
                        {watchSecs > 0 && (
                          <span className="inline-flex items-center gap-1 font-bold text-zinc-700 dark:text-zinc-300">
                            <Clock className="w-3 h-3" />
                            {watchSecs}ث{multiplier > 1 ? ` · ${multiplier}×` : ''}
                          </span>
                        )}
                      </div>
                    </div>

                    {isDone ? (
                      <button
                        type="button"
                        disabled
                        className="w-full py-2.5 px-4 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-xs font-bold flex items-center justify-center gap-2 cursor-not-allowed whitespace-nowrap"
                      >
                        <Check className="w-4 h-4 shrink-0" />
                        <span>
                          {isTargetDone
                            ? 'تم التنفيذ مسبقاً (لا يمكن التكرار)'
                            : 'مكتملة — لا يمكن التكرار'}
                        </span>
                      </button>
                    ) : hasEmbeddedWatch ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          startWatchTask({
                            source: 'community',
                            id: camp.id,
                            title: camp.title,
                            type: camp.type,
                            youtubeId: camp.youtubeId,
                            url: camp.url,
                            reward: scaledReward,
                            durationSeconds: watchSecs,
                            campaign: camp,
                          })
                        }
                        className="w-full py-2.5 px-4 rounded-xl bg-[#E50914] hover:bg-[#C20710] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
                      >
                        {camp.type === 'likes' ? (
                          <ThumbsUp className="w-4 h-4" />
                        ) : (
                          <Play className="w-4 h-4" />
                        )}
                        <span>
                          {isBusy
                            ? 'جارٍ الحفظ...'
                            : camp.type === 'likes'
                              ? `مشاهدة ${watchSecs}ث وإعجاب`
                              : `مشاهدة ${watchSecs} ثانية`}
                        </span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <a
                          href={camp.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleMarkOpened(camp.id)}
                          className="flex-1 py-2.5 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>فتح</span>
                        </a>
                        <button
                          type="button"
                          disabled={isBusy || !opened}
                          onClick={() => void handleConfirmExternal('community', camp)}
                          className="flex-1 py-2.5 px-3 rounded-xl bg-[#E50914] hover:bg-[#C20710] text-white text-xs font-bold transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                        >
                          {isBusy ? 'جارٍ الحفظ...' : 'تأكيد الإنجاز'}
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Starter Onboarding Tasks */}
      <section className="space-y-4 pt-2 border-t border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display font-bold text-lg">مهام البداية</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              مهام تعليمية جاهزة لتجربة النظام وكسب نقاط إضافية لمرة واحدة لكل مهمة
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {starterFiltered.map((task) => {
            const isDone = isTaskCompleted('starter', task);
            const isBusy = busyId === task.id;
            const opened = openedExternalIds.has(task.id);
            const watchSecs =
              task.type === 'views' || task.type === 'likes'
                ? Math.max(WATCH_BASE_SECONDS, task.durationSeconds)
                : 0;
            const hasEmbeddedWatch =
              (task.type === 'views' || task.type === 'likes') && Boolean(task.youtubeId);

            return (
              <article
                key={task.id}
                className="group bg-white dark:bg-[#171717] border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden flex flex-col"
              >
                <MediaThumbnail
                  youtubeId={task.youtubeId}
                  title={task.title}
                  type={task.type}
                  accentFrom={task.accentFrom}
                  accentTo={task.accentTo}
                />

                <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="truncate">{task.channel}</span>
                      <span className="font-mono font-bold text-[#E50914] shrink-0 tabular-nums">
                        +{serviceRewards[task.type]} نقطة
                      </span>
                    </div>
                    <h3 className="font-bold text-sm leading-snug line-clamp-2">
                      {task.title}
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                      {task.description}
                    </p>
                  </div>
                  {isDone ? (
                    <button
                      type="button"
                      disabled
                      className="w-full py-2.5 px-4 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-xs font-bold flex items-center justify-center gap-2 cursor-not-allowed whitespace-nowrap"
                    >
                      <Check className="w-4 h-4 shrink-0" />
                      <span>تم إنجاز المهمة — لا يمكن التكرار</span>
                    </button>
                  ) : hasEmbeddedWatch ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        startWatchTask({
                          source: 'starter',
                          id: task.id,
                          title: task.title,
                          type: task.type,
                          youtubeId: task.youtubeId,
                          url: task.url,
                          reward: serviceRewards[task.type],
                          durationSeconds: watchSecs,
                          starterTask: task,
                        })
                      }
                      className="w-full py-2.5 px-4 rounded-xl bg-zinc-900 hover:bg-[#E50914] dark:bg-white dark:text-zinc-900 dark:hover:bg-[#E50914] dark:hover:text-white text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
                    >
                      {task.type === 'likes' ? (
                        <ThumbsUp className="w-4 h-4" />
                      ) : (
                        <Play className="w-4 h-4" />
                      )}
                      <span>
                        {isBusy
                          ? 'جارٍ إضافة النقاط...'
                          : task.type === 'likes'
                            ? `مشاهدة ${watchSecs}ث وإعجاب`
                            : `مشاهدة ${watchSecs} ثانية`}
                      </span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <a
                        href={task.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => handleMarkOpened(task.id)}
                        className="flex-1 py-2.5 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>فتح على يوتيوب</span>
                      </a>
                      <button
                        type="button"
                        disabled={isBusy || !opened}
                        onClick={() => void handleConfirmExternal('starter', task)}
                        className="flex-1 py-2.5 px-3 rounded-xl bg-[#E50914] hover:bg-[#C20710] text-white text-xs font-bold transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        {isBusy ? 'جارٍ الحفظ...' : 'تأكيد'}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
