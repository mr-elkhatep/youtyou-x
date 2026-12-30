import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  PauseCircle,
  Play,
  RefreshCw,
  ThumbsUp,
  UserPlus,
  X,
} from 'lucide-react';
import {
  STARTER_TASKS,
  getStarterTaskDescription,
} from '../lib/starterCatalog';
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
import {
  YouTubeVerifiedPlayer,
  type VerifiedPlayerState,
} from './YouTubeVerifiedPlayer';

const LIKE_CONFIRM_DELAY_SECONDS = 8;
const SUB_CONFIRM_DELAY_SECONDS = 10;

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
  const [playerState, setPlayerState] = useState<VerifiedPlayerState>('loading');
  const [playerErrorCode, setPlayerErrorCode] = useState<number | null>(null);
  const [playerReloadKey, setPlayerReloadKey] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(WATCH_BASE_SECONDS);
  const [tabPaused, setTabPaused] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openedAtMap, setOpenedAtMap] = useState<Record<string, number>>({});
  const [confirmedCheckMap, setConfirmedCheckMap] = useState<Record<string, boolean>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const claimGuardRef = useRef(false);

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

  // Track browser tab visibility strictly
  useEffect(() => {
    const handleVisibility = () => {
      setTabPaused(document.hidden);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Tick external cooldown timers only while at least one task is waiting
  const hasPendingExternalCooldown = useMemo(() => {
    const entries = Object.entries(openedAtMap);
    if (entries.length === 0) return false;
    return entries.some(([, ts]) => nowMs - ts < SUB_CONFIRM_DELAY_SECONDS * 1000 + 1500);
  }, [openedAtMap, nowMs]);

  useEffect(() => {
    if (!hasPendingExternalCooldown) return;
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [hasPendingExternalCooldown]);

  // Verified playback countdown:
  // ONLY decrements while YouTube IFrame Player explicitly reports 'playing' AND tab is visible.
  // Fast-forwarding or scrubbing the video scrubber has zero effect on this counter.
  const isCountingDown =
    Boolean(activeWatch) &&
    secondsLeft > 0 &&
    playerState === 'playing' &&
    !tabPaused;

  useEffect(() => {
    if (!isCountingDown) return;

    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isCountingDown]);

  // Close player automatically if task gets marked completed elsewhere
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
    claimGuardRef.current = false;
    setTabPaused(document.hidden);
    setPlayerState('loading');
    setPlayerErrorCode(null);
    setPlayerReloadKey((prev) => prev + 1);
    setActiveWatch(task);
    setSecondsLeft(Math.max(WATCH_BASE_SECONDS, task.durationSeconds));
    setConfirmedCheckMap((prev) => ({ ...prev, [task.id]: false }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleMarkOpened = (id: string) => {
    const ts = Date.now();
    setNowMs(ts);
    setOpenedAtMap((prev) => ({ ...prev, [id]: ts }));
  };

  const getExternalWaitLeft = (id: string, delaySeconds: number): number => {
    const openedAt = openedAtMap[id];
    if (!openedAt) return delaySeconds;
    const elapsed = Math.floor((nowMs - openedAt) / 1000);
    return Math.max(0, delaySeconds - elapsed);
  };

  const toggleConfirmed = (id: string) => {
    setConfirmedCheckMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleClaimTaskReward = async (
    source: 'community' | 'starter',
    item: Campaign | StarterTask,
    options: { requireWatchDone?: boolean; delaySeconds?: number; requireCheckbox?: boolean } = {},
  ) => {
    if (busyId === item.id || claimGuardRef.current || isTaskCompleted(source, item)) {
      return;
    }
    if (options.requireWatchDone && secondsLeft > 0) return;
    if (options.delaySeconds !== undefined) {
      if (!openedAtMap[item.id]) return;
      if (getExternalWaitLeft(item.id, options.delaySeconds) > 0) return;
    }
    if (options.requireCheckbox && !confirmedCheckMap[item.id]) return;

    claimGuardRef.current = true;
    setBusyId(item.id);
    try {
      if (source === 'community') {
        await onCompleteCommunity(item as Campaign);
      } else {
        await onCompleteStarter(item as StarterTask);
      }
      setActiveWatch((prev) => (prev?.id === item.id ? null : prev));
      setOpenedAtMap((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      setConfirmedCheckMap((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    } finally {
      claimGuardRef.current = false;
      setBusyId(null);
    }
  };

  const progressRatio = activeWatch
    ? (activeWatch.durationSeconds - secondsLeft) / activeWatch.durationSeconds
    : 0;
  const activeWatchOpened = activeWatch ? Boolean(openedAtMap[activeWatch.id]) : false;
  const activeWatchExternalWait = activeWatch
    ? getExternalWaitLeft(activeWatch.id, LIKE_CONFIRM_DELAY_SECONDS)
    : LIKE_CONFIRM_DELAY_SECONDS;
  const activeWatchChecked = activeWatch ? Boolean(confirmedCheckMap[activeWatch.id]) : false;
  const activeWatchTimerDone = secondsLeft <= 0;
  const activeWatchIsLike = activeWatch?.type === 'likes';
  const activeWatchIsView = activeWatch?.type === 'views';

  const getPlaybackStatusMessage = (): { text: string; tone: 'neutral' | 'warning' | 'success' | 'error' } => {
    if (activeWatchTimerDone) {
      return {
        text: activeWatchIsLike
          ? 'اكتملت المشاهدة المطلوبة — نفّذ خطوة الإعجاب أدناه لاستلام المكافأة.'
          : 'اكتملت المشاهدة المطلوبة بالكامل — اضغط «استلام المكافأة» لإضافة نقاطك.',
        tone: 'success',
      };
    }
    if (playerState === 'error') {
      const embedBlocked =
        playerErrorCode === 101 || playerErrorCode === 150 || playerErrorCode === 100;
      return {
        text: embedBlocked
          ? 'تعذر التحقق لأن مالك الفيديو عطّل التضمين أو حذف المقطع. اختر مهمة أخرى.'
          : 'تعذر تحميل مشغل يوتيوب للتحقق من المشاهدة. تحقق من اتصالك وأعد المحاولة.',
        tone: 'error',
      };
    }
    if (tabPaused) {
      return {
        text: 'العداد متوقف مؤقتاً لأنك غادرت الصفحة — عد هنا لمتابعة المشاهدة.',
        tone: 'warning',
      };
    }
    if (playerState === 'loading') {
      return {
        text: 'جارٍ تجهيز مشغل يوتيوب للتحقق من المشاهدة...',
        tone: 'neutral',
      };
    }
    if (playerState === 'ended') {
      return {
        text: `انتهى الفيديو قبل إتمام المدة المطلوبة (متبقي ${secondsLeft} ثانية) — أعد تشغيله لإكمال العد.`,
        tone: 'warning',
      };
    }
    if (playerState === 'paused') {
      return {
        text: 'تم إيقاف العداد مؤقتاً — اضغط تشغيل داخل الفيديو لإكمال المدة.',
        tone: 'warning',
      };
    }
    if (playerState === 'buffering') {
      return {
        text: 'جارٍ تحميل الفيديو... سيستأنف العداد تلقائياً عند التشغيل.',
        tone: 'neutral',
      };
    }
    if (playerState === 'playing') {
      return {
        text: `يتم الآن احتساب المشاهدة الفعلية — متبقي ${secondsLeft} ثانية لإتمام المهمة.`,
        tone: 'neutral',
      };
    }
    return {
      text: 'اضغط زر التشغيل داخل الفيديو لبدء احتساب مدة المشاهدة الفعلية.',
      tone: 'neutral',
    };
  };

  const playbackStatus = activeWatch ? getPlaybackStatusMessage() : null;

  return (
    <div className="space-y-6">
      {/* Segmented task category tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="أنواع المهام"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08]"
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
          الحد الأدنى للمشاهدة {WATCH_BASE_SECONDS} ثانية — لا تُحتسب المكافأة إلا بعد إكمال التنفيذ الفعلي
        </p>
      </div>

      {/* Active Verified YouTube Watch / Watch+Like Player */}
      {activeWatch && (
        <section className="bg-white dark:bg-[#111114] border border-[#E50914]/45 rounded-xl p-5 lg:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display font-bold text-lg truncate">
                  {activeWatch.title}
                </h3>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F0F0F2] dark:bg-[#18181D] text-[11px] font-mono font-bold text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                  <Clock className="w-3 h-3" />
                  {formatWatchDurationLabel(activeWatch.durationSeconds)}
                </span>
              </div>
              {playbackStatus && (
                <p
                  className={`text-xs mt-1 font-medium flex items-center gap-1.5 ${
                    playbackStatus.tone === 'success'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : playbackStatus.tone === 'error'
                        ? 'text-red-600 dark:text-red-400'
                        : playbackStatus.tone === 'warning'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {playbackStatus.tone === 'success' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : playbackStatus.tone === 'error' ? (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  ) : playbackStatus.tone === 'warning' ? (
                    <PauseCircle className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{playbackStatus.text}</span>
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-white text-sm font-bold font-mono tabular-nums whitespace-nowrap ${
                  activeWatchTimerDone
                    ? 'bg-emerald-600'
                    : isCountingDown
                      ? 'bg-[#E50914]'
                      : 'bg-zinc-700 dark:bg-zinc-800'
                }`}
              >
                {activeWatchTimerDone ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>مكتمل</span>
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
                aria-label="إغلاق المشغل"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-950/[0.12] dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm font-semibold whitespace-nowrap"
              >
                <X className="w-4 h-4" />
                <span>إلغاء</span>
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <div className="w-full h-2 bg-zinc-200 dark:bg-zinc-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-transform duration-500 ease-linear origin-right ${
                  activeWatchTimerDone ? 'bg-emerald-500' : 'bg-[#E50914]'
                }`}
                style={{
                  transform: `scaleX(${Math.max(0, Math.min(1, progressRatio))})`,
                }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-500">
              <span>{Math.round(progressRatio * 100)}% من المشاهدة الفعلية</span>
              <span className="font-sans">
                {activeWatchTimerDone
                  ? 'اكتمل التحقق من المشاهدة'
                  : isCountingDown
                    ? 'جارٍ التحقق أثناء التشغيل'
                    : 'العداد متوقف حتى يتم تشغيل الفيديو'}
              </span>
            </div>
          </div>

          <div className="aspect-video w-full max-w-3xl mx-auto rounded-lg overflow-hidden bg-black relative">
            <YouTubeVerifiedPlayer
              youtubeId={activeWatch.youtubeId}
              title={activeWatch.title}
              reloadKey={playerReloadKey}
              onStateChange={(state) => setPlayerState(state)}
              onErrorCode={(code) => setPlayerErrorCode(code)}
            />
            {playerState === 'error' && (
              <div className="absolute inset-0 bg-[#09090B]/95 flex flex-col items-center justify-center p-6 text-center gap-3 text-white">
                <AlertCircle className="w-8 h-8 text-[#E50914]" />
                <p className="text-sm font-bold max-w-md">
                  تعذر التحقق من تشغيل الفيديو عبر مشغل يوتيوب. لا يمكن منح المكافأة بدون إكمال المشاهدة الفعلية.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPlayerErrorCode(null);
                    setPlayerReloadKey((prev) => prev + 1);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E50914] hover:bg-[#C40812] text-white text-xs font-bold"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>إعادة تحميل المشغل</span>
                </button>
              </div>
            )}
          </div>

          {/* Views completion bar — explicit reward claim strictly after 100% verified playback */}
          {activeWatchIsView && (
            <div className="rounded-lg bg-[#F0F0F2] dark:bg-[#18181D] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="text-xs space-y-0.5">
                <p className="font-bold text-zinc-900 dark:text-white">
                  {activeWatchTimerDone
                    ? 'تم التحقق من إكمال المشاهدة بنجاح'
                    : `شغّل الفيديو وأكمل ${secondsLeft} ثانية متبقية لفتح زر المكافأة`}
                </p>
                <p className="text-zinc-500 dark:text-zinc-400">
                  تقديم شريط الفيديو أو مغادرة الصفحة يوقف العداد تلقائياً لضمان التنفيذ الحقيقي.
                </p>
              </div>
              <button
                type="button"
                disabled={!activeWatchTimerDone || busyId === activeWatch.id}
                onClick={() => {
                  const targetItem =
                    activeWatch.source === 'community'
                      ? activeWatch.campaign
                      : activeWatch.starterTask;
                  if (targetItem) {
                    void handleClaimTaskReward(activeWatch.source, targetItem, {
                      requireWatchDone: true,
                    });
                  }
                }}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold disabled:bg-zinc-300 disabled:text-zinc-500 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
              >
                <Check className="w-4 h-4" />
                <span>
                  {busyId === activeWatch.id
                    ? 'جارٍ إضافة النقاط...'
                    : activeWatchTimerDone
                      ? `استلام المكافأة (+${activeWatch.reward})`
                      : `متبقي ${secondsLeft} ثانية`}
                </span>
              </button>
            </div>
          )}

          {/* 2-step Watch + Like verification bar */}
          {activeWatchIsLike && (
            <div className="rounded-lg bg-[#F0F0F2] dark:bg-[#18181D] p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5 text-xs">
                  <div
                    className={`flex items-center gap-2 font-bold ${
                      activeWatchTimerDone
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      1. إكمال المشاهدة الفعلية ({activeWatch.durationSeconds} ثانية)
                      {activeWatchTimerDone ? ' — مكتملة' : ` — متبقي ${secondsLeft} ث`}
                    </span>
                  </div>
                  <div
                    className={`flex items-center gap-2 font-bold ${
                      activeWatchOpened && activeWatchExternalWait === 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <ThumbsUp className="w-4 h-4 shrink-0" />
                    <span>
                      2. فتح الفيديو ووضع إعجاب على يوتيوب
                      {activeWatchOpened
                        ? activeWatchExternalWait > 0
                          ? ` — انتظر ${activeWatchExternalWait} ث للتحقق`
                          : ' — تم الفتح، أكّد أدناه'
                        : ' — متاح بعد إكمال المشاهدة'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {activeWatchTimerDone ? (
                    <a
                      href={activeWatch.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => handleMarkOpened(activeWatch.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-zinc-950/[0.15] dark:border-white/[0.15] bg-white dark:bg-[#111114] hover:border-[#E50914] text-xs font-bold whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{activeWatchOpened ? 'إعادة فتح الفيديو' : 'افتح للإعجاب'}</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-200 dark:bg-zinc-800 text-zinc-500 text-xs font-bold cursor-not-allowed whitespace-nowrap"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>افتح للإعجاب (بعد المشاهدة)</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={
                      !activeWatchTimerDone ||
                      !activeWatchOpened ||
                      activeWatchExternalWait > 0 ||
                      !activeWatchChecked ||
                      busyId === activeWatch.id
                    }
                    onClick={() => {
                      const targetItem =
                        activeWatch.source === 'community'
                          ? activeWatch.campaign
                          : activeWatch.starterTask;
                      if (targetItem) {
                        void handleClaimTaskReward(activeWatch.source, targetItem, {
                          requireWatchDone: true,
                          delaySeconds: LIKE_CONFIRM_DELAY_SECONDS,
                          requireCheckbox: true,
                        });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:bg-zinc-300 disabled:text-zinc-500 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    <Check className="w-4 h-4" />
                    <span>
                      {busyId === activeWatch.id
                        ? 'جارٍ الحفظ...'
                        : activeWatchOpened && activeWatchExternalWait > 0
                          ? `انتظر ${activeWatchExternalWait} ث`
                          : `استلام المكافأة (+${activeWatch.reward})`}
                    </span>
                  </button>
                </div>
              </div>

              {activeWatchTimerDone && activeWatchOpened && (
                <label className="flex items-center gap-2.5 pt-2.5 border-t border-zinc-950/[0.08] dark:border-white/[0.08] text-xs font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={activeWatchChecked}
                    onChange={() => toggleConfirmed(activeWatch.id)}
                    className="w-4 h-4 rounded accent-[#E50914] cursor-pointer"
                  />
                  <span>أؤكد أنني شاهدت الفيديو وضغطت إعجاباً بالفعل من حسابي على يوتيوب.</span>
                </label>
              )}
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
          <div className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-8 text-center space-y-2">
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
              const opened = Boolean(openedAtMap[camp.id]);
              const waitLeft = getExternalWaitLeft(camp.id, SUB_CONFIRM_DELAY_SECONDS);
              const checked = Boolean(confirmedCheckMap[camp.id]);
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
                  className="group bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl overflow-hidden flex flex-col"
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
                        className="w-full py-2.5 px-4 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-xs font-bold flex items-center justify-center gap-2 cursor-not-allowed whitespace-nowrap"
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
                        className="w-full py-2.5 px-4 rounded-lg bg-[#E50914] hover:bg-[#C40812] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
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
                      <div className="space-y-2.5">
                        {opened && (
                          <label className="flex items-start gap-2 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer select-none leading-snug">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleConfirmed(camp.id)}
                              className="w-3.5 h-3.5 mt-0.5 rounded accent-[#E50914] shrink-0 cursor-pointer"
                            />
                            <span>أؤكد أنني اشتركت في القناة بالفعل</span>
                          </label>
                        )}
                        <div className="flex items-center gap-2">
                          <a
                            href={camp.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => handleMarkOpened(camp.id)}
                            className="flex-1 py-2.5 px-3 rounded-lg border border-zinc-950/[0.12] dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>{opened ? 'إعادة الفتح' : 'فتح القناة'}</span>
                          </a>
                          <button
                            type="button"
                            disabled={isBusy || !opened || waitLeft > 0 || !checked}
                            onClick={() =>
                              void handleClaimTaskReward('community', camp, {
                                delaySeconds: SUB_CONFIRM_DELAY_SECONDS,
                                requireCheckbox: true,
                              })
                            }
                            className="flex-1 py-2.5 px-3 rounded-lg bg-[#E50914] hover:bg-[#C40812] text-white text-xs font-bold transition-colors disabled:bg-zinc-200 disabled:text-zinc-500 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500 disabled:cursor-not-allowed whitespace-nowrap"
                          >
                            {isBusy
                              ? 'جارٍ الحفظ...'
                              : opened && waitLeft > 0
                                ? `تحقق بعد ${waitLeft}ث`
                                : 'تأكيد الاشتراك'}
                          </button>
                        </div>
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
      <section className="space-y-4 pt-4 border-t border-zinc-950/[0.08] dark:border-white/[0.08]">
        <div>
          <h2 className="font-display font-bold text-lg">مهام البداية</h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            مهام تعليمية جاهزة لتجربة النظام وكسب نقاط إضافية لمرة واحدة بعد إكمال كل مهمة فعلياً
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {starterFiltered.map((task) => {
            const isDone = isTaskCompleted('starter', task);
            const isBusy = busyId === task.id;
            const opened = Boolean(openedAtMap[task.id]);
            const waitLeft = getExternalWaitLeft(task.id, SUB_CONFIRM_DELAY_SECONDS);
            const checked = Boolean(confirmedCheckMap[task.id]);
            const watchSecs =
              task.type === 'views' || task.type === 'likes'
                ? Math.max(WATCH_BASE_SECONDS, task.durationSeconds)
                : 0;
            const hasEmbeddedWatch =
              (task.type === 'views' || task.type === 'likes') && Boolean(task.youtubeId);

            return (
              <article
                key={task.id}
                className="group bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl overflow-hidden flex flex-col"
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
                      {getStarterTaskDescription(task, serviceRewards[task.type])}
                    </p>
                  </div>

                  {isDone ? (
                    <button
                      type="button"
                      disabled
                      className="w-full py-2.5 px-4 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-xs font-bold flex items-center justify-center gap-2 cursor-not-allowed whitespace-nowrap"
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
                      className="w-full py-2.5 px-4 rounded-lg bg-zinc-950 hover:bg-[#E50914] dark:bg-white dark:text-zinc-950 dark:hover:bg-[#E50914] dark:hover:text-white text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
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
                    <div className="space-y-2.5">
                      {opened && (
                        <label className="flex items-start gap-2 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer select-none leading-snug">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleConfirmed(task.id)}
                            className="w-3.5 h-3.5 mt-0.5 rounded accent-[#E50914] shrink-0 cursor-pointer"
                          />
                          <span>أؤكد أنني اشتركت في القناة بالفعل</span>
                        </label>
                      )}
                      <div className="flex items-center gap-2">
                        <a
                          href={task.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleMarkOpened(task.id)}
                          className="flex-1 py-2.5 px-3 rounded-lg border border-zinc-950/[0.12] dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{opened ? 'إعادة الفتح' : 'فتح القناة'}</span>
                        </a>
                        <button
                          type="button"
                          disabled={isBusy || !opened || waitLeft > 0 || !checked}
                          onClick={() =>
                            void handleClaimTaskReward('starter', task, {
                              delaySeconds: SUB_CONFIRM_DELAY_SECONDS,
                              requireCheckbox: true,
                            })
                          }
                          className="flex-1 py-2.5 px-3 rounded-lg bg-[#E50914] hover:bg-[#C40812] text-white text-xs font-bold transition-colors disabled:bg-zinc-200 disabled:text-zinc-500 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500 disabled:cursor-not-allowed whitespace-nowrap"
                        >
                          {isBusy
                            ? 'جارٍ الحفظ...'
                            : opened && waitLeft > 0
                              ? `تحقق بعد ${waitLeft}ث`
                              : 'تأكيد الاشتراك'}
                        </button>
                      </div>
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
