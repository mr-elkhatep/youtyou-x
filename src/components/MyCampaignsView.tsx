import { useMemo, useState, type FormEvent } from 'react';
import {
  ExternalLink,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  SERVICE_LABELS,
  STATUS_LABELS,
  getCampaignWatchSeconds,
  getWatchMultiplier,
  supportsWatchDuration,
  type Campaign,
  type CampaignStatus,
  type CancellationRequest,
} from '../types';
import { formatNumber } from '../lib/validation';

interface MyCampaignsViewProps {
  campaigns: Campaign[];
  cancellationRequests: CancellationRequest[];
  onToggleStatus: (campaign: Campaign) => Promise<void>;
  onDeleteCompleted: (campaign: Campaign) => Promise<void>;
  onRequestCancel: (campaign: Campaign, reason: string) => Promise<void>;
  onWithdrawCancel: (requestId: string) => Promise<void>;
  onOpenAdd: () => void;
}

type StatusFilter = 'all' | CampaignStatus;

export function MyCampaignsView({
  campaigns,
  cancellationRequests,
  onToggleStatus,
  onDeleteCompleted,
  onRequestCancel,
  onWithdrawCancel,
  onOpenAdd,
}: MyCampaignsViewProps) {
  const [queryText, setQueryText] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Campaign | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const requestByCampaignId = useMemo(() => {
    const map = new Map<string, CancellationRequest>();
    for (const req of cancellationRequests) {
      if (!map.has(req.campaignId)) {
        map.set(req.campaignId, req);
      }
    }
    return map;
  }, [cancellationRequests]);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return campaigns.filter((c) => {
      const matchStatus = statusFilter === 'all' || c.status === statusFilter;
      const matchQuery =
        !q ||
        c.title.toLowerCase().includes(q) ||
        c.url.toLowerCase().includes(q);
      return matchStatus && matchQuery;
    });
  }, [campaigns, queryText, statusFilter]);

  const handleToggle = async (camp: Campaign) => {
    setBusyId(camp.id);
    try {
      await onToggleStatus(camp);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async (camp: Campaign) => {
    setBusyId(camp.id);
    try {
      await onDeleteCompleted(camp);
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitCancelRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setBusyId(cancelTarget.id);
    try {
      await onRequestCancel(cancelTarget, cancelReason);
      setCancelTarget(null);
      setCancelReason('');
    } finally {
      setBusyId(null);
    }
  };

  const handleWithdraw = async (campId: string, reqId: string) => {
    setBusyId(campId);
    try {
      await onWithdrawCancel(reqId);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute right-3 top-2.5" />
            <input
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="ابحث في حملاتك..."
              className="w-60 pr-9 pl-3 py-2 rounded-xl border border-zinc-950/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#111114] text-sm focus:outline-none focus:ring-2 focus:ring-[#E50914]/30"
            />
          </div>

          <div
            role="group"
            aria-label="تصفية الحالة"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08]"
          >
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'active', label: 'نشطة' },
                { id: 'paused', label: 'موقوفة' },
                { id: 'completed', label: 'مكتملة' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  statusFilter === opt.id
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenAdd}
          className="inline-flex items-center justify-center gap-2 bg-[#E50914] hover:bg-[#C40812] text-white font-bold px-4 py-2 rounded-xl text-sm transition-colors whitespace-nowrap self-start md:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة حملة</span>
        </button>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
              {campaigns.length === 0
                ? 'لم تطلق أي حملة حتى الآن.'
                : 'لا توجد حملات مطابقة للبحث أو التصفية.'}
            </p>
            {campaigns.length === 0 && (
              <button
                type="button"
                onClick={onOpenAdd}
                className="inline-flex items-center gap-2 text-sm font-bold text-[#E50914] hover:underline"
              >
                <Plus className="w-4 h-4" />
                إنشاء أول حملة
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-950/[0.08] dark:border-white/[0.08] text-xs text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-[#141418]">
                  <th className="py-3 px-5 text-right font-semibold">الحملة</th>
                  <th className="py-3 px-4 text-right font-semibold">النوع</th>
                  <th className="py-3 px-4 text-right font-semibold">التقدم</th>
                  <th className="py-3 px-4 text-right font-semibold">الحالة</th>
                  <th className="py-3 px-4 text-right font-semibold">التكلفة</th>
                  <th className="py-3 px-5 text-center font-semibold">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-950/[0.07] dark:divide-white/[0.07]">
                {filtered.map((camp) => {
                  const pct = Math.min(
                    100,
                    Math.round((camp.current / camp.target) * 100),
                  );
                  const remainingRefund =
                    Math.max(0, camp.target - camp.current) * camp.costPerUnit;
                  const isBusy = busyId === camp.id;
                  const isConfirming = confirmDeleteId === camp.id;

                  const isCompleted = camp.current >= camp.target;
                  const latestCancelReq = requestByCampaignId.get(camp.id);
                  const hasPendingCancel = latestCancelReq?.status === 'pending';

                  return (
                    <tr
                      key={camp.id}
                      className="hover:bg-zinc-50 dark:hover:bg-zinc-800/30 transition-colors"
                    >
                      <td className="py-3.5 px-5 min-w-[200px] max-w-xs">
                        <p className="font-bold truncate">{camp.title}</p>
                        <a
                          href={camp.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-[#E50914] mt-0.5 truncate max-w-full font-mono"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{camp.url}</span>
                        </a>
                        {hasPendingCancel && (
                          <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400 mt-1">
                            طلب إلغاء واسترداد قيد المراجعة (+{formatNumber(latestCancelReq.refundAmount)} نقطة)
                          </p>
                        )}
                        {latestCancelReq?.status === 'rejected' && (
                          <p className="text-[11px] font-semibold text-red-600 dark:text-red-400 mt-1">
                            تم رفض طلب الإلغاء{latestCancelReq.adminNote ? `: ${latestCancelReq.adminNote}` : ''}
                          </p>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-zinc-700 dark:text-zinc-300 font-medium">
                        <div>{SERVICE_LABELS[camp.type]}</div>
                        {supportsWatchDuration(camp.type) && (
                          <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5">
                            {getCampaignWatchSeconds(camp.type, camp.watchSeconds)}ث
                            {getWatchMultiplier(camp.type, camp.watchSeconds) > 1
                              ? ` · ${getWatchMultiplier(camp.type, camp.watchSeconds)}×`
                              : ''}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 min-w-[140px]">
                        <div className="flex justify-between text-xs font-mono tabular-nums mb-1">
                          <span>
                            {camp.current} / {camp.target}
                          </span>
                          <span>{pct}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-zinc-200 dark:bg-zinc-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#E50914] rounded-full transition-transform duration-300 origin-right"
                            style={{ transform: `scaleX(${pct / 100})` }}
                          />
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-bold ${
                            camp.status === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : camp.status === 'paused'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          {STATUS_LABELS[camp.status]}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 font-mono font-bold tabular-nums whitespace-nowrap text-amber-600 dark:text-amber-400">
                        {formatNumber(camp.totalCost)}
                      </td>

                      <td className="py-3.5 px-5 text-center whitespace-nowrap">
                        {isCompleted ? (
                          isConfirming ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleConfirmDelete(camp)}
                                className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-60 whitespace-nowrap"
                              >
                                {isBusy ? '...' : 'تأكيد الحذف'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1.5 rounded-lg border border-zinc-950/[0.12] dark:border-white/[0.12] text-xs font-semibold"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(camp.id)}
                              title="حذف الحملة المكتملة"
                              aria-label="حذف الحملة المكتملة"
                              className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:border-red-500 hover:text-red-500 transition-colors disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggle(camp)}
                              title={
                                camp.status === 'active'
                                  ? 'إيقاف مؤقت'
                                  : 'استئناف'
                              }
                              aria-label={
                                camp.status === 'active'
                                  ? 'إيقاف مؤقت'
                                  : 'استئناف'
                              }
                              className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 hover:text-amber-500 transition-colors disabled:opacity-50"
                            >
                              {camp.status === 'active' ? (
                                <Pause className="w-3.5 h-3.5" />
                              ) : (
                                <Play className="w-3.5 h-3.5" />
                              )}
                            </button>

                            {hasPendingCancel && latestCancelReq ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleWithdraw(camp.id, latestCancelReq.id)
                                }
                                className="px-2.5 py-1.5 rounded-lg border border-zinc-950/[0.12] dark:border-white/[0.12] hover:border-red-500 hover:text-red-500 text-xs font-bold transition-colors disabled:opacity-50"
                              >
                                سحب الطلب
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setCancelTarget(camp);
                                  setCancelReason('');
                                }}
                                title={`طلب إلغاء واسترداد ${formatNumber(remainingRefund)} نقطة`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:border-red-500 hover:text-red-500 text-xs font-bold transition-colors disabled:opacity-50"
                              >
                                <Undo2 className="w-3.5 h-3.5" />
                                <span>طلب إلغاء</span>
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Cancellation & Refund Request Modal */}
      {cancelTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="طلب إلغاء حملة واسترداد النقاط"
          onClick={() => setCancelTarget(null)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => void handleSubmitCancelRequest(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-display font-bold text-base">
                طلب إلغاء حملة ورد النقاط
              </h3>
              <button
                type="button"
                aria-label="إغلاق"
                onClick={() => setCancelTarget(null)}
                className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-zinc-50 dark:bg-[#18181D] border border-zinc-950/[0.08] dark:border-white/[0.08] p-4 space-y-1.5 text-sm">
              <p className="font-bold truncate">{cancelTarget.title}</p>
              <p className="text-xs text-zinc-500 font-mono tabular-nums">
                المنجز: {cancelTarget.current} / {cancelTarget.target}
              </p>
              <p className="text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                المبلغ المتوقع استرداده بعد موافقة الإدارة:{' '}
                {formatNumber(
                  Math.max(0, cancelTarget.target - cancelTarget.current) *
                    cancelTarget.costPerUnit,
                )}{' '}
                نقطة
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cancel-reason" className="block text-xs font-semibold">
                سبب الإلغاء (اختياري)
              </label>
              <textarea
                id="cancel-reason"
                rows={3}
                maxLength={BLUEPRINT_LIMITS.cancelReasonMax}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="مثال: قمت بتحديث رابط الفيديو أو أرغب بتغيير الهدف..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] text-xs font-bold"
              >
                تراجع
              </button>
              <button
                type="submit"
                disabled={busyId === cancelTarget.id}
                className="px-4 py-2 rounded-xl bg-[#E50914] hover:bg-[#C40812] text-white text-xs font-bold disabled:opacity-50"
              >
                {busyId === cancelTarget.id ? 'جارٍ الإرسال...' : 'إرسال طلب الإلغاء'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
