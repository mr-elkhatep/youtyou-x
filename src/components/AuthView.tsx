import { Moon, Play, ShieldCheck, Sun, TrendingUp, Users } from 'lucide-react';
import { SERVICE_REWARDS } from '../types';
import { GoogleIcon } from './GoogleIcon';

interface AuthViewProps {
  onSignInGoogle: () => void;
  signingIn: boolean;
  errorMessage: string | null;
  isDark: boolean;
  onToggleTheme: () => void;
}

export function AuthView({
  onSignInGoogle,
  signingIn,
  errorMessage,
  isDark,
  onToggleTheme,
}: AuthViewProps) {
  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#F7F7F8] dark:bg-[#0D0D0D] text-zinc-900 dark:text-zinc-100 flex flex-col"
    >
      {/* Clean single-row top header */}
      <header className="h-16 px-6 lg:px-12 border-b border-zinc-200 dark:border-zinc-800/80 flex items-center justify-between gap-8">
        <span className="font-display text-xl font-extrabold tracking-tight whitespace-nowrap shrink-0">
          يوتيو-<span className="text-[#E50914]">إكس</span>
        </span>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label="تبديل المظهر"
          className="w-10 h-10 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#171717] hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center transition-colors shrink-0"
        >
          {isDark ? (
            <Sun className="w-4 h-4 text-amber-400" />
          ) : (
            <Moon className="w-4 h-4 text-zinc-700" />
          )}
        </button>
      </header>

      {/* Main split-panel layout */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 lg:px-12 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
        {/* Editorial intro column */}
        <div className="lg:col-span-7 space-y-8">
          <div className="space-y-4">
            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold leading-[1.2] tracking-tight max-w-2xl">
              نمِّ قناتك على يوتيوب بتبادل حقيقي وعادل بين صناع المحتوى
            </h1>
            <p className="text-base sm:text-lg text-zinc-600 dark:text-zinc-400 max-w-xl leading-relaxed">
              اجمع النقاط عبر مشاهدة ودعم قنوات أخرى، ثم استبدلها فوراً بحملات مشاهدات
              وإعجابات ومشتركين لقناتك مع تتبع مباشر لكل نقطة.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-4 border-t border-zinc-200 dark:border-zinc-800">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-[#E50914] font-semibold text-sm">
                <Play className="w-4 h-4" />
                <span>مشاهدات موثقة</span>
              </div>
              <p className="text-sm font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                +{SERVICE_REWARDS.views} نقاط / مشاهدة
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                مشغل مدمج بعداد تنازلي يحسب النقاط تلقائياً.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-zinc-700 dark:text-zinc-300 font-semibold text-sm">
                <TrendingUp className="w-4 h-4" />
                <span>حملات مرنة</span>
              </div>
              <p className="text-sm font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                +{SERVICE_REWARDS.likes} نقاط / إعجاب
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                إيقاف أو استئناف أو حذف مع استرداد فوري للرصيد.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-zinc-700 dark:text-zinc-300 font-semibold text-sm">
                <Users className="w-4 h-4" />
                <span>مجتمع حقيقي</span>
              </div>
              <p className="text-sm font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                +{SERVICE_REWARDS.subs} نقطة / مشترك
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                منع التكرار لكل مستخدم مع سجل معاملات شفاف.
              </p>
            </div>
          </div>
        </div>

        {/* Sign-in panel */}
        <div className="lg:col-span-5">
          <div className="bg-white dark:bg-[#171717] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 space-y-6">
            <div className="space-y-2">
              <h2 className="font-display text-2xl font-bold">
                ابدأ رحلتك الآن
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                سجّل دخولك بحساب Google ليتم حفظ رصيدك وحملاتك تلقائياً والحصول على{' '}
                <span className="font-bold text-zinc-900 dark:text-white tabular-nums">
                  100 نقطة
                </span>{' '}
                هدية ترحيبية.
              </p>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="text-sm text-red-700 dark:text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl p-3 leading-relaxed"
              >
                {errorMessage}
              </div>
            )}

            <button
              type="button"
              onClick={onSignInGoogle}
              disabled={signingIn}
              className="w-full h-12 flex items-center justify-center gap-3 rounded-xl bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-100 font-bold text-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <GoogleIcon className="w-5 h-5 shrink-0" />
              <span>
                {signingIn ? 'جارٍ تسجيل الدخول...' : 'المتابعة باستخدام Google'}
              </span>
            </button>

            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 flex items-start gap-2.5 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>
                تسجيل آمن عبر Google Auth — لا نطلب كلمة مرور قناتك ولا ننشر أي محتوى
                نيابةً عنك.
              </span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
