import { Gift, Moon, ShieldCheck, Sun } from 'lucide-react';
import {
  REFERRAL_JOIN_BONUS,
  REFERRAL_OWNER_BONUS,
  SERVICE_REWARDS,
  WELCOME_BONUS_AMOUNT,
} from '../types';
import { BrandMark } from './BrandMark';
import { GoogleIcon } from './GoogleIcon';

interface AuthViewProps {
  onSignInGoogle: () => void;
  signingIn: boolean;
  errorMessage: string | null;
  isDark: boolean;
  onToggleTheme: () => void;
  pendingRefCode?: string;
}

export function AuthView({
  onSignInGoogle,
  signingIn,
  errorMessage,
  isDark,
  onToggleTheme,
  pendingRefCode,
}: AuthViewProps) {
  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#F6F6F7] dark:bg-[#09090B] text-zinc-950 dark:text-zinc-100 flex flex-col relative overflow-hidden"
    >
      {/* Subtle geometric studio grid */}
      <div
        aria-hidden="true"
        className="studio-grid-bg pointer-events-none absolute inset-0 opacity-70 [mask-image:radial-gradient(ellipse_75%_65%_at_50%_28%,#000_35%,transparent_100%)]"
      />

      {/* Minimal top header */}
      <header className="relative z-10 h-16 px-6 lg:px-12 border-b border-zinc-950/[0.08] dark:border-white/[0.08] bg-[#F6F6F7]/80 dark:bg-[#09090B]/80 backdrop-blur-md flex items-center justify-between gap-8">
        <BrandMark size="md" />
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label="تبديل المظهر"
          className="w-9 h-9 rounded-lg border border-zinc-950/[0.1] dark:border-white/[0.1] bg-white dark:bg-[#111114] hover:bg-zinc-100 dark:hover:bg-[#18181D] flex items-center justify-center transition-colors shrink-0"
        >
          {isDark ? (
            <Sun className="w-4 h-4 text-zinc-300" />
          ) : (
            <Moon className="w-4 h-4 text-zinc-700" />
          )}
        </button>
      </header>

      {/* Main split-panel hero */}
      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-6 lg:px-12 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
        {/* Editorial intro column */}
        <div className="lg:col-span-7 space-y-10">
          <div className="space-y-5">
            <h1
              className="font-display font-extrabold leading-[1.18] tracking-tight max-w-2xl text-zinc-950 dark:text-white"
              style={{ fontSize: 'clamp(2.1rem, 4.2vw, 3.4rem)' }}
            >
              نمِّ قناتك على يوتيوب بتبادل حقيقي وشفاف بين صناع المحتوى
            </h1>
            <p className="text-base sm:text-lg text-zinc-600 dark:text-zinc-400 max-w-xl leading-relaxed">
              اجمع النقاط عبر مشاهدة ودعم قنوات أخرى، ثم استبدلها فوراً بحملات مشاهدات
              وإعجابات ومشتركين مع تتبع لحظي لكل نقطة.
            </p>
          </div>

          {/* Unboxed hairline-divided feature row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-8 pt-6 border-t border-zinc-950/[0.08] dark:border-white/[0.08]">
            <div className="space-y-1">
              <p className="font-mono text-xl font-bold tabular-nums text-zinc-950 dark:text-white">
                +{SERVICE_REWARDS.views} <span className="font-sans text-xs font-medium text-zinc-500 dark:text-zinc-400">نقطة</span>
              </p>
              <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                مشاهدات موثقة
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                مشغل مدمج بعداد تنازلي يبدأ من 20 ثانية ويضيف النقاط تلقائياً.
              </p>
            </div>

            <div className="space-y-1">
              <p className="font-mono text-xl font-bold tabular-nums text-zinc-950 dark:text-white">
                +{SERVICE_REWARDS.likes} <span className="font-sans text-xs font-medium text-zinc-500 dark:text-zinc-400">نقطة</span>
              </p>
              <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                مشاهدة وإعجاب
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                إمكانية مضاعفة مدة المشاهدة لزيادة الجودة والمكافأة.
              </p>
            </div>

            <div className="space-y-1">
              <p className="font-mono text-xl font-bold tabular-nums text-zinc-950 dark:text-white">
                +{SERVICE_REWARDS.subs} <span className="font-sans text-xs font-medium text-zinc-500 dark:text-zinc-400">نقطة</span>
              </p>
              <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                مشتركون حقيقيون
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                منع التكرار لكل قناة وفيديو مع سجل حركات دقيق.
              </p>
            </div>
          </div>
        </div>

        {/* Single-elevation sign-in panel */}
        <div className="lg:col-span-5">
          <div className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-7 sm:p-8 space-y-6">
            <div className="space-y-2">
              <h2 className="font-display text-2xl font-bold text-zinc-950 dark:text-white">
                ابدأ حسابك مجاناً
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                سجّل دخولك بحساب Google لحفظ رصيدك وحملاتك تلقائياً والحصول على{' '}
                <span className="font-bold text-zinc-950 dark:text-white tabular-nums">
                  {WELCOME_BONUS_AMOUNT} نقطة
                </span>{' '}
                هدية ترحيبية.
              </p>
            </div>

            {pendingRefCode && (
              <div className="flex items-start gap-3 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.07] p-3.5 text-sm leading-relaxed">
                <Gift className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-1" />
                <div className="space-y-0.5">
                  <p className="font-bold text-emerald-700 dark:text-emerald-300 text-xs">
                    تم تفعيل دعوة إحالة · <span className="font-mono">{pendingRefCode}</span>
                  </p>
                  <p className="text-xs text-emerald-700/90 dark:text-emerald-200/80">
                    سجّل الآن لتحصل على{' '}
                    <span className="font-bold tabular-nums">+{REFERRAL_JOIN_BONUS} نقطة</span>{' '}
                    إضافية فور الانضمام، ويحصل الداعي على{' '}
                    <span className="font-bold tabular-nums">+{REFERRAL_OWNER_BONUS} نقطة</span>.
                  </p>
                </div>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-500/[0.08] border border-red-500/25 rounded-lg p-3 leading-relaxed"
              >
                {errorMessage}
              </div>
            )}

            <button
              type="button"
              onClick={onSignInGoogle}
              disabled={signingIn}
              className="w-full h-11 flex items-center justify-center gap-3 rounded-lg bg-zinc-950 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 font-bold text-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <GoogleIcon className="w-4 h-4 shrink-0" />
              <span>
                {signingIn ? 'جارٍ تسجيل الدخول...' : 'المتابعة باستخدام Google'}
              </span>
            </button>

            <div className="pt-4 border-t border-zinc-950/[0.08] dark:border-white/[0.08] flex items-start gap-2.5 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0 mt-0.5" />
              <span>
                دخول آمن عبر Google — لا نطلب كلمة مرور قناتك ولا ننشر أي محتوى نيابةً عنك.
              </span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
