import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  Check,
  Coins,
  Copy,
  Download,
  ExternalLink,
  History,
  ImageIcon,
  Send,
  Ticket,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  cancelRechargeRequest,
  fetchMyRechargeRequests,
  fetchRechargeProof,
  redeemVoucherCode,
  submitRechargeRequest,
} from '../services/firestoreService';
import { redeemPromoCode } from '../services/adminService';
import {
  compressReceiptImage,
  type CompressedReceiptImage,
} from '../lib/imageUtils';
import {
  CURRENCIES,
  CURRENCY_MAP,
  buildCurrencyRates,
  formatCurrencyFromCents,
  isCurrencyCode,
  type CurrencyCode,
} from '../lib/currency';
import { formatDateTime, formatNumber } from '../lib/validation';
import {
  BLUEPRINT_LIMITS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  RECHARGE_STATUS_LABELS,
  buildCreditPackages,
  type CreditPackageId,
  type PaymentMethod,
  type PricingConfig,
  type RechargeProof,
  type RechargeRequest,
  type UserProfile,
} from '../types';

type BuyTab = 'packages' | 'voucher' | 'history';

interface BuyCreditsViewProps {
  profile: UserProfile;
  pricingConfig: PricingConfig | null;
  onNotify: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  onBalanceChanged: () => Promise<void>;
}

export function BuyCreditsView({
  profile,
  pricingConfig,
  onNotify,
  onBalanceChanged,
}: BuyCreditsViewProps) {

  const packages = useMemo(
    () => buildCreditPackages(pricingConfig),
    [pricingConfig],
  );
  const rates = useMemo(
    () => buildCurrencyRates(pricingConfig),
    [pricingConfig],
  );
  const baseUsdCentsPerCredit = useMemo(
    () => packages[0].priceCents / Math.max(1, packages[0].credits),
    [packages],
  );

  const [activeTab, setActiveTab] = useState<BuyTab>('packages');
  const [currency, setCurrency] = useState<CurrencyCode>(() => {
    const saved = localStorage.getItem('ytx_currency');
    return isCurrencyCode(saved) ? saved : 'EGP';
  });
  const [selectedPkgId, setSelectedPkgId] = useState<CreditPackageId>('growth');
  const selectedPkg = useMemo(
    () => packages.find((p) => p.id === selectedPkgId) ?? packages[0],
    [packages, selectedPkgId],
  );
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>('vodafone_cash');
  const [senderRef, setSenderRef] = useState('');
  const [transferRef, setTransferRef] = useState('');
  const [note, setNote] = useState('');
  const [proof, setProof] = useState<CompressedReceiptImage | null>(null);
  const [compressingProof, setCompressingProof] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [codeMode, setCodeMode] = useState<'promo' | 'voucher'>('promo');
  const [voucherInput, setVoucherInput] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  const [myRequests, setMyRequests] = useState<RechargeRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [cancelingId, setCancelingId] = useState<string | null>(null);

  // Proof lightbox modal state
  const [viewingRequest, setViewingRequest] = useState<RechargeRequest | null>(null);
  const [viewingProof, setViewingProof] = useState<RechargeProof | null>(null);
  const [loadingProof, setLoadingProof] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const loadMyRequests = useCallback(async () => {
    setLoadingRequests(true);
    try {
      const items = await fetchMyRechargeRequests(profile.uid);
      setMyRequests(items);
    } catch {
      onNotify('تعذر تحميل سجل طلبات الشحن.', 'error');
    } finally {
      setLoadingRequests(false);
    }
  }, [profile.uid, onNotify]);

  useEffect(() => {
    if (activeTab === 'history') {
      void loadMyRequests();
    }
  }, [activeTab, loadMyRequests]);

  useEffect(() => {
    localStorage.setItem('ytx_currency', currency);
  }, [currency]);

  useEffect(() => {
    if (!viewingRequest) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setViewingRequest(null);
        setViewingProof(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewingRequest]);

  const activeMethodInfo =
    PAYMENT_METHODS.find((m) => m.id === paymentMethod) ?? PAYMENT_METHODS[0];

  const handleSelectProofFile = async (file: File | undefined) => {
    if (!file) return;
    setCompressingProof(true);
    try {
      const compressed = await compressReceiptImage(file);
      setProof(compressed);
      onNotify('تم تجهيز صورة إيصال التحويل بنجاح.', 'success');
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'UNSUPPORTED_IMAGE_TYPE') {
        onNotify('يرجى اختيار صورة بصيغة JPG أو PNG أو WebP.', 'warning');
      } else if (code === 'IMAGE_TOO_LARGE') {
        onNotify('حجم الصورة كبير جداً (الحد الأقصى 10 ميجابايت).', 'warning');
      } else {
        onNotify('تعذر معالجة الصورة. حاول اختيار لقطة شاشة أوضح أو أصغر.', 'error');
      }
    } finally {
      setCompressingProof(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    void handleSelectProofFile(file);
  };

  const handleDropProof = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    void handleSelectProofFile(file);
  };

  const handleOpenProofModal = async (req: RechargeRequest) => {
    setViewingRequest(req);
    setViewingProof(null);
    setLoadingProof(true);
    try {
      const fetched = await fetchRechargeProof(req.id);
      if (!fetched) {
        onNotify('لم يُعثر على صورة إيصال مرفقة بهذا الطلب.', 'info');
      }
      setViewingProof(fetched);
    } catch {
      onNotify('تعذر تحميل صورة الإيصال.', 'error');
    } finally {
      setLoadingProof(false);
    }
  };

  const handleSubmitRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (senderRef.trim().length < BLUEPRINT_LIMITS.rechargeSenderMin) {
      onNotify('يرجى إدخال بيانات المرسل بشكل صحيح.', 'warning');
      return;
    }
    if (transferRef.trim().length < BLUEPRINT_LIMITS.rechargeRefMin) {
      onNotify('يرجى إدخال رقم العملية أو المرجع.', 'warning');
      return;
    }

    setSubmitting(true);
    try {
      await submitRechargeRequest({
        profile,
        pkg: selectedPkg,
        paymentMethod,
        senderReference: senderRef.trim(),
        transferRef: transferRef.trim(),
        note: note.trim(),
        proof: proof
          ? {
              dataUrl: proof.dataUrl,
              mimeType: proof.mimeType,
              sizeBytes: proof.sizeBytes,
            }
          : null,
      });
      setSenderRef('');
      setTransferRef('');
      setNote('');
      setProof(null);
      onNotify(
        'تم إرسال طلب الشحن بنجاح! سيتم مراجعته وإضافة النقاط إلى رصيدك فور التأكيد.',
        'success',
      );
      setActiveTab('history');
      await loadMyRequests();
    } catch {
      onNotify('تعذر إرسال طلب الشحن. حاول مرة أخرى.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelRequest = async (req: RechargeRequest) => {
    setCancelingId(req.id);
    try {
      await cancelRechargeRequest(req.id, req.hasProof);
      setMyRequests((prev) => prev.filter((r) => r.id !== req.id));
      onNotify('تم إلغاء طلب الشحن بنجاح.', 'info');
    } catch {
      onNotify('تعذر إلغاء الطلب.', 'error');
    } finally {
      setCancelingId(null);
    }
  };

  const handleRedeemVoucher = async (e: FormEvent) => {
    e.preventDefault();
    setRedeeming(true);
    try {
      if (codeMode === 'promo') {
        const res = await redeemPromoCode({
          profile,
          rawCode: voucherInput,
        });
        setVoucherInput('');
        onNotify(
          `تم تفعيل البرومو كود (${res.label}) وإضافة +${formatNumber(res.credits)} نقطة!`,
          'success',
        );
        await onBalanceChanged();
      } else {
        const added = await redeemVoucherCode({
          profile,
          rawCode: voucherInput,
        });
        setVoucherInput('');
        onNotify(`تم شحن حسابك بنجاح بـ +${formatNumber(added)} نقطة!`, 'success');
        await onBalanceChanged();
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg === 'VOUCHER_INVALID') {
        onNotify('صيغة كود الشحن غير صحيحة (أحرف إنجليزية وأرقام فقط، 6-32 حرفاً).', 'warning');
      } else if (msg === 'VOUCHER_NOT_FOUND') {
        onNotify('كود الشحن غير موجود. تأكد من كتابته بشكل صحيح.', 'error');
      } else if (msg === 'VOUCHER_USED') {
        onNotify('تم استخدام كود الشحن هذا مسبقاً.', 'warning');
      } else if (msg === 'PROMO_INVALID') {
        onNotify('صيغة البرومو كود غير صحيحة (أحرف إنجليزية وأرقام فقط، 4-32 حرفاً).', 'warning');
      } else if (msg === 'PROMO_NOT_FOUND') {
        onNotify('البرومو كود غير موجود. تأكد من كتابته بشكل صحيح.', 'error');
      } else if (msg === 'PROMO_INACTIVE') {
        onNotify('هذا البرومو كود موقوف حالياً.', 'warning');
      } else if (msg === 'PROMO_EXPIRED') {
        onNotify('انتهت صلاحية هذا البرومو كود.', 'warning');
      } else if (msg === 'PROMO_LIMIT_REACHED') {
        onNotify('وصل هذا البرومو كود للحد الأقصى من الاستخدام.', 'warning');
      } else if (msg === 'PROMO_ALREADY_USED') {
        onNotify('لقد استخدمت هذا البرومو كود مسبقاً على حسابك.', 'warning');
      } else {
        onNotify('تعذر تفعيل الكود حالياً.', 'error');
      }
    } finally {
      setRedeeming(false);
    }
  };

  const handleCopyText = async (value: string, label = 'تم النسخ بنجاح.') => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const el = document.createElement('textarea');
      el.value = value;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopiedCode(value);
    onNotify(label, 'success');
    window.setTimeout(() => setCopiedCode(null), 1800);
  };

  const handleCopyCode = (code: string) =>
    handleCopyText(code, 'تم نسخ الكود بنجاح.');

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="خيارات الشحن"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'packages'}
            onClick={() => setActiveTab('packages')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'packages'
                ? 'bg-[#E50914] text-white'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            <Coins className="w-4 h-4" />
            <span>باقات الشحن</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'voucher'}
            onClick={() => setActiveTab('voucher')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'voucher'
                ? 'bg-[#E50914] text-white'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            <Ticket className="w-4 h-4" />
            <span>برومو كود / قسيمة</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            onClick={() => setActiveTab('history')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'history'
                ? 'bg-[#E50914] text-white'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            <History className="w-4 h-4" />
            <span>سجل طلباتي</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Currency Switcher: USD / EGP / SAR / AED */}
          <div
            role="group"
            aria-label="اختيار العملة"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08]"
          >
            {CURRENCIES.map((c) => {
              const active = currency === c.code;
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => setCurrency(c.code)}
                  title={c.label}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {c.code === 'USD' ? '$ USD' : `${c.symbol} ${c.shortLabel}`}
                </button>
              );
            })}
          </div>

          <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums whitespace-nowrap">
            رصيدك: {formatNumber(profile.credits)} نقطة (≈{' '}
            <span className="font-bold text-zinc-800 dark:text-zinc-200">
              {formatCurrencyFromCents(
                profile.credits * baseUsdCentsPerCredit,
                currency,
                { rates },
              )}
            </span>
            )
          </div>
        </div>
      </div>

      {/* TAB 1: Packages & Recharge Form */}
      {activeTab === 'packages' && (
        <div className="space-y-6">
          {/* Compact 4-currency balance & credit value strip */}
          <section className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-4 lg:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                تقييم رصيدك الحالي ({formatNumber(profile.credits)} نقطة) بالعملات الأربع
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-500">
                أسعار الصرف المعتمدة حالياً (1 USD ≈ {rates.EGP.toFixed(2)} ج.م · {rates.SAR.toFixed(2)} ر.س · {rates.AED.toFixed(2)} د.إ)
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
              {CURRENCIES.map((c) => {
                const active = currency === c.code;
                return (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => setCurrency(c.code)}
                    className={`text-right px-3.5 py-2.5 rounded-xl border transition-colors ${
                      active
                        ? 'border-[#E50914] bg-[#E50914]/[0.06]'
                        : 'border-zinc-950/[0.08] dark:border-white/[0.08] bg-zinc-50 dark:bg-[#18181D] hover:border-zinc-400 dark:hover:border-zinc-600'
                    }`}
                  >
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                      {c.label}
                    </p>
                    <p
                      dir="ltr"
                      className="font-mono text-sm font-extrabold tabular-nums text-right mt-0.5 whitespace-nowrap"
                    >
                      {formatCurrencyFromCents(
                        profile.credits * baseUsdCentsPerCredit,
                        c.code,
                        { rates },
                      )}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Package Grid */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {packages.map((pkg) => {
              const selected = selectedPkg.id === pkg.id;
              const unitCents = pkg.priceCents / pkg.credits;
              return (
                <button
                  key={pkg.id}
                  type="button"
                  onClick={() => setSelectedPkgId(pkg.id)}
                  className={`text-right bg-white dark:bg-[#111114] rounded-xl p-5 border transition-colors flex flex-col justify-between gap-4 ${
                    selected
                      ? 'border-[#E50914] ring-1 ring-[#E50914]'
                      : 'border-zinc-950/[0.08] dark:border-white/[0.08] hover:border-zinc-400 dark:hover:border-zinc-600'
                  }`}
                >
                  <div className="space-y-2 w-full">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-zinc-500 dark:text-zinc-400">
                        {pkg.name}
                      </span>
                      {(pkg.savingsLabel || pkg.recommended) && (
                        <span className="font-bold text-[#E50914]">
                          {pkg.savingsLabel ?? 'الأكثر اختياراً'}
                        </span>
                      )}
                    </div>

                    <div className="flex items-baseline gap-1.5">
                      <span className="font-mono text-3xl font-extrabold tabular-nums">
                        {formatNumber(pkg.credits)}
                      </span>
                      <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                        نقطة
                      </span>
                    </div>

                    <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                      {pkg.description}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-zinc-950/[0.08] dark:border-white/[0.08] w-full space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className="font-mono text-xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100"
                        dir="ltr"
                      >
                        {formatCurrencyFromCents(pkg.priceCents, currency, { rates })}
                      </span>
                      <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 tabular-nums" dir="ltr">
                        {formatCurrencyFromCents(unitCents * 100, currency, { rates })} / 100
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400 font-mono tabular-nums pt-1">
                      {CURRENCIES.filter((c) => c.code !== currency).map((c) => (
                        <span key={c.code} dir="ltr" className="text-right truncate">
                          {formatCurrencyFromCents(pkg.priceCents, c.code, { rates })}
                        </span>
                      ))}
                    </div>
                  </div>
                </button>
              );
            })}
          </section>

          {/* Checkout / Transfer Confirmation Form */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={(e) => void handleSubmitRequest(e)}
              className="lg:col-span-7 bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 lg:p-8 space-y-5"
            >
              <div className="space-y-1">
                <h2 className="font-display text-xl font-bold">
                  إرسال طلب شحن الرصيد
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  اختر وسيلة الدفع وأدخل بيانات التحويل ليتم اعتماد النقاط لحسابك
                </p>
              </div>

              {/* Payment method selector */}
              <div className="space-y-2">
                <span className="block text-sm font-semibold">طريقة الدفع</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PAYMENT_METHODS.map((method) => {
                    const active = paymentMethod === method.id;
                    return (
                      <button
                        key={method.id}
                        type="button"
                        onClick={() => setPaymentMethod(method.id)}
                        className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-zinc-950 text-white border-zinc-900 dark:bg-white dark:text-zinc-950 dark:border-white'
                            : 'border-zinc-950/[0.08] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-400 hover:border-zinc-400 dark:hover:border-zinc-600'
                        }`}
                      >
                        {method.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Direct transfer details box for Vodafone Cash & InstaPay */}
              {(activeMethodInfo.accountValue || activeMethodInfo.paymentLink) && (
                <div className="rounded-xl border border-[#E50914]/30 bg-[#E50914]/[0.05] dark:bg-[#E50914]/[0.08] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                      {activeMethodInfo.accountLabel}
                    </span>
                    {activeMethodInfo.providerBadge && (
                      <span
                        dir="ltr"
                        className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400"
                      >
                        {activeMethodInfo.providerBadge}
                      </span>
                    )}
                  </div>

                  {activeMethodInfo.accountValue && (
                    <div className="flex items-center justify-between gap-3 rounded-lg bg-white dark:bg-[#18181D] border border-zinc-950/[0.08] dark:border-white/[0.08] px-3.5 py-2.5">
                      <span
                        dir="ltr"
                        className="font-mono text-base sm:text-lg font-extrabold tracking-wide text-zinc-900 dark:text-zinc-100 select-all"
                      >
                        {activeMethodInfo.accountValue}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            activeMethodInfo.accountValue!,
                            `تم نسخ ${activeMethodInfo.accountValue}`,
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-bold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                      >
                        {copiedCode === activeMethodInfo.accountValue ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />
                            <span>تم النسخ</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>نسخ</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {activeMethodInfo.paymentLink && (
                    <div className="space-y-1.5">
                      <a
                        href={activeMethodInfo.paymentLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2.5 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-100 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                      >
                        <ExternalLink className="w-4 h-4 shrink-0" />
                        <span>{activeMethodInfo.paymentLinkLabel}</span>
                      </a>
                      <p
                        dir="ltr"
                        className="text-[11px] font-mono text-center text-zinc-500 dark:text-zinc-400 truncate"
                      >
                        {activeMethodInfo.paymentLink}
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="recharge-sender" className="block text-sm font-semibold">
                    {activeMethodInfo.senderFieldLabel}
                  </label>
                  <input
                    id="recharge-sender"
                    type="text"
                    required
                    minLength={BLUEPRINT_LIMITS.rechargeSenderMin}
                    maxLength={BLUEPRINT_LIMITS.rechargeSenderMax}
                    value={senderRef}
                    onChange={(e) => setSenderRef(e.target.value)}
                    placeholder={activeMethodInfo.senderPlaceholder}
                    dir="ltr"
                    className="w-full px-4 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm font-mono text-left focus:outline-none focus:ring-2 focus:ring-[#E50914]/40 focus:border-[#E50914]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="recharge-ref" className="block text-sm font-semibold">
                    رقم العملية / المرجع
                  </label>
                  <input
                    id="recharge-ref"
                    type="text"
                    required
                    minLength={BLUEPRINT_LIMITS.rechargeRefMin}
                    maxLength={BLUEPRINT_LIMITS.rechargeRefMax}
                    value={transferRef}
                    onChange={(e) => setTransferRef(e.target.value)}
                    placeholder="TXN-12345678"
                    dir="ltr"
                    className="w-full px-4 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm font-mono text-left focus:outline-none focus:ring-2 focus:ring-[#E50914]/40 focus:border-[#E50914]"
                  />
                </div>
              </div>

              {/* Transfer Receipt Screenshot Upload */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="recharge-proof" className="block text-sm font-semibold">
                    صورة إيصال التحويل
                  </label>
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    موصى به لتسريع المراجعة (JPG / PNG / WebP)
                  </span>
                </div>

                <input
                  ref={fileInputRef}
                  id="recharge-proof"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileInputChange}
                  className="hidden"
                />

                {proof ? (
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/[0.06] p-3 flex items-center gap-4">
                    <img
                      src={proof.dataUrl}
                      alt="معاينة إيصال التحويل"
                      className="w-20 h-20 rounded-lg object-cover border border-zinc-200 dark:border-zinc-700 shrink-0 bg-white"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                        {proof.originalName}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                        {Math.max(1, Math.round(proof.sizeBytes / 1024))} KB · جاهزة للإرسال
                      </p>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="text-xs font-bold text-zinc-700 dark:text-zinc-300 hover:underline"
                        >
                          تغيير الصورة
                        </button>
                        <span className="text-zinc-400">·</span>
                        <button
                          type="button"
                          onClick={() => setProof(null)}
                          className="text-xs font-bold text-red-600 dark:text-red-400 hover:underline"
                        >
                          إزالة
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={handleDropProof}
                    className={`rounded-xl border-2 border-dashed p-5 text-center cursor-pointer transition-colors space-y-1.5 ${
                      dragActive
                        ? 'border-[#E50914] bg-[#E50914]/[0.06]'
                        : 'border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] hover:border-zinc-400 dark:hover:border-zinc-500'
                    }`}
                  >
                    <Upload className="w-6 h-6 mx-auto text-zinc-500 dark:text-zinc-400" />
                    <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
                      {compressingProof
                        ? 'جارٍ ضغط وتجهيز الصورة...'
                        : 'اضغط هنا لرفع صورة التحويل أو اسحبها وأفلتها'}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      تُحفظ الصورة بشكل خاص ولا يراها سوى صاحب الطلب والمشرف
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="recharge-note" className="block text-sm font-semibold">
                  ملاحظات إضافية (اختياري)
                </label>
                <textarea
                  id="recharge-note"
                  rows={2}
                  maxLength={BLUEPRINT_LIMITS.rechargeNoteMax}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="وقت التحويل أو أي تفاصيل تساعد في تسريع المراجعة..."
                  className="w-full px-4 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm focus:outline-none focus:ring-2 focus:ring-[#E50914]/40 focus:border-[#E50914]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || compressingProof}
                className="w-full py-3 rounded-xl bg-[#E50914] hover:bg-[#C40812] text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'جارٍ إرسال الطلب...'
                    : `تأكيد إرسال طلب شحن ${formatNumber(selectedPkg.credits)} نقطة`}
                </span>
              </button>
            </form>

            {/* Summary & Instructions */}
            <aside className="lg:col-span-5 bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 space-y-5">
              <div className="space-y-1">
                <h3 className="font-display font-bold text-base">
                  ملخص الباقة المختارة
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {selectedPkg.name} · {activeMethodInfo.label}
                </p>
              </div>

              <div className="space-y-2.5 text-sm border-y border-zinc-950/[0.08] dark:border-white/[0.08] py-4">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500 dark:text-zinc-400">عدد النقاط</span>
                  <span className="font-mono font-bold tabular-nums">
                    +{formatNumber(selectedPkg.credits)} نقطة
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500 dark:text-zinc-400">
                    القيمة ({CURRENCY_MAP[currency].label})
                  </span>
                  <span className="font-mono font-extrabold tabular-nums text-[#E50914]" dir="ltr">
                    {formatCurrencyFromCents(selectedPkg.priceCents, currency, { rates })}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500 dark:text-zinc-400">الرصيد بعد الاعتماد</span>
                  <span className="font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatNumber(profile.credits + selectedPkg.credits)} نقطة
                  </span>
                </div>
              </div>

              {/* 4-Currency Conversion Breakdown */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                  المعادل التقريبي للباقة بكل العملات
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {CURRENCIES.map((c) => {
                    const active = currency === c.code;
                    return (
                      <div
                        key={c.code}
                        className={`rounded-xl px-3 py-2 border text-xs flex flex-col gap-0.5 ${
                          active
                            ? 'border-[#E50914]/60 bg-[#E50914]/[0.05]'
                            : 'border-zinc-950/[0.08] dark:border-white/[0.08] bg-zinc-50 dark:bg-[#18181D]'
                        }`}
                      >
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {c.label}
                        </span>
                        <span
                          dir="ltr"
                          className="font-mono font-bold tabular-nums text-right text-zinc-900 dark:text-zinc-100"
                        >
                          {formatCurrencyFromCents(selectedPkg.priceCents, c.code, { rates })}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-500 font-mono tabular-nums">
                  قيمة 100 نقطة في هذه الباقة:{' '}
                  <span dir="ltr">
                    {formatCurrencyFromCents(
                      (selectedPkg.priceCents / selectedPkg.credits) * 100,
                      currency,
                      { rates },
                    )}
                  </span>
                </p>
              </div>

              <div className="space-y-2 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                <p className="font-bold text-zinc-900 dark:text-zinc-100">
                  خطوات الشحن عبر {activeMethodInfo.label}
                </p>
                <p>{activeMethodInfo.instructions}</p>
                <p className="text-zinc-500 dark:text-zinc-500 pt-1">
                  ملاحظة: لا نطلب أي أرقام بطاقات بنكية أو كلمات مرور. تتم إضافة النقاط
                  مباشرة بعد التحقق من رقم العملية.
                </p>
              </div>
            </aside>
          </section>
        </div>
      )}

      {/* TAB 2: Promo Code & Instant Prepaid Voucher Redemption */}
      {activeTab === 'voucher' && (
        <section className="max-w-xl bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 lg:p-8 space-y-5">
          <div className="space-y-1.5">
            <h2 className="font-display text-xl font-bold">
              {codeMode === 'promo'
                ? 'تفعيل برومو كود تشجيعي'
                : 'استخدام كود قسيمة شحن فورية'}
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {codeMode === 'promo'
                ? 'أدخل البرومو كود الترويجي الذي نشرته الإدارة للحصول على نقاطك التشجيعية فوراً (مرة واحدة لكل حساب).'
                : 'إذا حصلت على كود قسيمة مسبق الدفع، أدخله هنا لتُضاف نقاطه مباشرة إلى رصيدك في لحظة واحدة.'}
            </p>
          </div>

          <div
            role="group"
            aria-label="نوع الكود"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-[#18181D] border border-zinc-950/[0.08] dark:border-white/[0.08]"
          >
            <button
              type="button"
              onClick={() => {
                setCodeMode('promo');
                setVoucherInput('');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                codeMode === 'promo'
                  ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              برومو كود تشجيعي
            </button>
            <button
              type="button"
              onClick={() => {
                setCodeMode('voucher');
                setVoucherInput('');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                codeMode === 'voucher'
                  ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              قسيمة شحن فورية
            </button>
          </div>

          <form onSubmit={(e) => void handleRedeemVoucher(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="voucher-code" className="block text-sm font-semibold">
                {codeMode === 'promo' ? 'البرومو كود' : 'كود القسيمة'}
              </label>
              <input
                id="voucher-code"
                type="text"
                required
                minLength={
                  codeMode === 'promo'
                    ? BLUEPRINT_LIMITS.promoMin
                    : BLUEPRINT_LIMITS.voucherMin
                }
                maxLength={
                  codeMode === 'promo'
                    ? BLUEPRINT_LIMITS.promoMax
                    : BLUEPRINT_LIMITS.voucherMax
                }
                value={voucherInput}
                onChange={(e) =>
                  setVoucherInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                }
                placeholder={codeMode === 'promo' ? 'WELCOME2027' : 'YTX500ABC123'}
                dir="ltr"
                className="w-full px-4 py-3 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-base font-mono font-bold tracking-widest text-center uppercase focus:outline-none focus:ring-2 focus:ring-[#E50914]/40 focus:border-[#E50914]"
              />
            </div>

            <button
              type="submit"
              disabled={
                redeeming ||
                voucherInput.length <
                  (codeMode === 'promo'
                    ? BLUEPRINT_LIMITS.promoMin
                    : BLUEPRINT_LIMITS.voucherMin)
              }
              className="w-full py-3 rounded-xl bg-[#E50914] hover:bg-[#C40812] text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Ticket className="w-4 h-4" />
              <span>
                {redeeming
                  ? 'جارٍ التحقق وإضافة النقاط...'
                  : codeMode === 'promo'
                    ? 'تفعيل البرومو كود الآن'
                    : 'تفعيل القسيمة وإضافة النقاط'}
              </span>
            </button>
          </form>
        </section>
      )}

      {/* TAB 3: User Recharge Request History */}
      {activeTab === 'history' && (
        <section className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl overflow-hidden">
          <div className="p-5 border-b border-zinc-950/[0.08] dark:border-white/[0.08] flex items-center justify-between">
            <h2 className="font-display font-bold text-base">سجل طلبات الشحن</h2>
            <button
              type="button"
              onClick={() => void loadMyRequests()}
              className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
            >
              تحديث
            </button>
          </div>

          {loadingRequests ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-10 rounded-lg bg-zinc-100 dark:bg-zinc-800/60"
                />
              ))}
            </div>
          ) : myRequests.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                لم تقم بإرسال أي طلب شحن حتى الآن.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('packages')}
                className="text-sm font-bold text-[#E50914] hover:underline"
              >
                تصفح باقات الشحن
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-950/[0.08] dark:border-white/[0.08] text-xs text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-[#141418]">
                    <th className="py-3 px-4 text-right font-semibold">النقاط</th>
                    <th className="py-3 px-4 text-right font-semibold">الطريقة</th>
                    <th className="py-3 px-4 text-right font-semibold">رقم المرجع</th>
                    <th className="py-3 px-4 text-right font-semibold">الحالة</th>
                    <th className="py-3 px-4 text-right font-semibold">التاريخ</th>
                    <th className="py-3 px-4 text-center font-semibold">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-950/[0.07] dark:divide-white/[0.07]">
                  {myRequests.map((req) => (
                    <tr key={req.id}>
                      <td className="py-3.5 px-4 font-mono font-bold tabular-nums whitespace-nowrap">
                        +{formatNumber(req.credits)}
                        <span className="text-xs font-normal text-zinc-500 mr-1.5" dir="ltr">
                          ({formatCurrencyFromCents(req.priceCents, currency, { rates })}
                          {currency !== 'USD' &&
                            ` · ${(req.priceCents / 100).toFixed(2)} USD`}
                          )
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {PAYMENT_METHOD_LABELS[req.paymentMethod]}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs whitespace-nowrap" dir="ltr">
                        {req.transferRef}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-bold ${
                            req.status === 'approved'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : req.status === 'rejected'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {RECHARGE_STATUS_LABELS[req.status]}
                        </span>
                        {req.adminNote && (
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 max-w-[180px] truncate">
                            {req.adminNote}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                        {formatDateTime(req.createdAt?.toDate?.() ?? null)}
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {req.hasProof && (
                            <button
                              type="button"
                              onClick={() => void handleOpenProofModal(req)}
                              title="عرض إيصال التحويل"
                              aria-label="عرض إيصال التحويل"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:border-zinc-400 text-xs font-semibold transition-colors"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                              <span>الإيصال</span>
                            </button>
                          )}
                          {req.status === 'pending' ? (
                            <button
                              type="button"
                              disabled={cancelingId === req.id}
                              onClick={() => void handleCancelRequest(req)}
                              title="إلغاء الطلب"
                              aria-label="إلغاء الطلب"
                              className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:border-red-500 hover:text-red-500 transition-colors disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            !req.hasProof && (
                              <span className="text-xs text-zinc-400">—</span>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Lightbox Modal for Viewing Transfer Proof Screenshot */}
      {viewingRequest && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="صورة إيصال التحويل"
          onClick={() => {
            setViewingRequest(null);
            setViewingProof(null);
          }}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-zinc-950/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-base truncate">
                  إيصال التحويل — {viewingRequest.ownerName}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono truncate" dir="ltr">
                  {PAYMENT_METHOD_LABELS[viewingRequest.paymentMethod]} · {viewingRequest.transferRef} · +{formatNumber(viewingRequest.credits)} pts
                </p>
              </div>
              <button
                type="button"
                aria-label="إغلاق"
                onClick={() => {
                  setViewingRequest(null);
                  setViewingProof(null);
                }}
                className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 bg-zinc-50 dark:bg-[#18181D] flex items-center justify-center min-h-[260px] max-h-[70vh] overflow-auto">
              {loadingProof ? (
                <p className="text-sm text-zinc-500">جارٍ تحميل صورة الإيصال...</p>
              ) : viewingProof ? (
                <img
                  src={viewingProof.dataUrl}
                  alt={`إيصال تحويل ${viewingRequest.transferRef}`}
                  className="max-w-full max-h-[62vh] rounded-xl object-contain border border-zinc-950/[0.08] dark:border-white/[0.08] bg-white"
                />
              ) : (
                <p className="text-sm text-zinc-500">
                  لا توجد صورة إيصال محفوظة لهذا الطلب.
                </p>
              )}
            </div>

            {viewingProof && (
              <div className="px-5 py-3.5 border-t border-zinc-950/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-3">
                <span className="text-xs text-zinc-500 font-mono tabular-nums">
                  {Math.max(1, Math.round(viewingProof.sizeBytes / 1024))} KB
                </span>
                <a
                  href={viewingProof.dataUrl}
                  download={`receipt-${viewingRequest.transferRef}.jpg`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-bold hover:opacity-90"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>تحميل الصورة</span>
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
