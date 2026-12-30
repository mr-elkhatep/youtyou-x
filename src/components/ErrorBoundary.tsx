import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    let readable = 'حدث خطأ غير متوقع أثناء تشغيل المنصة.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed.error?.includes('Quota exceeded')) {
        readable =
          'تم الوصول إلى الحد اليومي المجاني لقاعدة البيانات. يُعاد التعيين تلقائياً في اليوم التالي.';
      } else if (parsed.error?.includes('Missing or insufficient permissions')) {
        readable =
          'تعذر إتمام العملية بسبب صلاحيات الوصول. يرجى تسجيل الدخول مجدداً بحساب Google.';
      }
    } catch {
      if (error.message) {
        readable = error.message;
      }
    }
    return { hasError: true, message: readable };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Unhandled application error:', error, errorInfo);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen flex items-center justify-center p-6 bg-[#F7F7F8] dark:bg-[#0D0D0D] text-zinc-900 dark:text-zinc-100"
        >
          <div className="max-w-md w-full bg-white dark:bg-[#171717] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 text-center">
            <div className="w-12 h-12 rounded-xl bg-red-500/10 text-[#E50914] flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold mb-2">تعذر تحميل الصفحة</h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-6 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 bg-[#E50914] hover:bg-[#C20710] text-white font-semibold px-6 py-2.5 rounded-xl text-sm transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4" />
              إعادة تحميل الصفحة
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
