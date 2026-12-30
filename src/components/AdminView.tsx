import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Ban,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  ExternalLink,
  Gift,
  ImageIcon,
  LayoutGrid,
  Megaphone,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Tag,
  Ticket,
  Trash2,
  Undo2,
  UserCheck,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  adminAdjustUserCredits,
  adminDeleteCampaign,
  adminSetUserBan,
  approveCancellationRequest,
  createPromoCodeForAdmin,
  deletePromoCodeForAdmin,
  fetchAllCampaignsForAdmin,
  fetchAllCancellationRequestsForAdmin,
  fetchAllStaffMembers,
  fetchAllUsersForAdmin,
  fetchPromoCodesForAdmin,
  fetchRecentTransactionsForAdmin,
  fetchTotalUsersCountForAdmin,
  rejectCancellationRequest,
  resolveEffectiveDailyBonus,
  saveDailyBonusConfig,
  savePricingConfig,
  togglePromoCodeActive,
} from '../services/adminService';
import {
  approveRechargeRequest,
  createVoucherCodeForAdmin,
  fetchAllRechargeRequestsForAdmin,
  fetchRechargeProof,
  fetchVoucherCodesForAdmin,
  rejectRechargeRequest,
  toggleCampaignStatus,
} from '../services/firestoreService';
import {
  buildCurrencyRates,
  formatCurrencyFromCents,
  isCurrencyCode,
  type CurrencyCode,
} from '../lib/currency';
import { formatDateTime, formatNumber, getLocalDateKey } from '../lib/validation';
import {
  BLUEPRINT_LIMITS,
  DAILY_BONUS_AMOUNT,
  DEFAULT_PRICING_CONFIG,
  PAYMENT_METHOD_LABELS,
  RECHARGE_STATUS_LABELS,
  SERVICE_LABELS,
  STATUS_LABELS,
  WATCH_BASE_SECONDS,
  WATCH_PRICE_STEP_PERCENT,
  calcScaledAmount,
  resolveEffectivePricing,
  type Campaign,
  type CampaignStatus,
  type CancellationRequest,
  type CreditTransaction,
  type DailyBonusConfig,
  type PricingConfig,
  type PromoCode,
  type RechargeProof,
  type RechargeRequest,
  type StaffMember,
  type StaffPermission,
  type UserProfile,
  type VoucherCode,
} from '../types';

import type { AdminTab } from './AdminShell';
import { AdminStaffTab } from './AdminStaffTab';

interface AdminViewProps {
  profile: UserProfile;
  isSuperAdmin: boolean;
  permissions: Set<StaffPermission>;
  activeTab: AdminTab;
  onChangeTab: (tab: AdminTab) => void;
  dailyBonusConfig: DailyBonusConfig | null;
  pricingConfig: PricingConfig | null;
  recharges: RechargeRequest[];
  cancellations: CancellationRequest[];
  onDailyBonusUpdated: (config: DailyBonusConfig | null) => void;
  onPricingUpdated: (config: PricingConfig) => void;
  onNotify: (
    message: string,
    type?: 'success' | 'error' | 'info' | 'warning',
  ) => void;
  onBalanceChanged: () => Promise<void>;
}

const TX_KIND_LABELS: Record<CreditTransaction['kind'], string> = {
  welcome: 'هدية ترحيب',
  earn_view: 'مشاهدة',
  earn_like: 'إعجاب',
  earn_sub: 'اشتراك',
  campaign_spend: 'إنشاء حملة',
  campaign_refund: 'استرداد حملة',
  daily_bonus: 'مكافأة يومية',
  referral: 'إحالة',
  credit_purchase: 'شحن رصيد',
  voucher_redeem: 'قسيمة شحن',
  promo_redeem: 'برومو كود',
  admin_adjustment: 'تعديل إداري',
};

export function AdminView({
  profile,
  isSuperAdmin,
  permissions,
  activeTab,
  onChangeTab,
  dailyBonusConfig,
  pricingConfig,
  recharges,
  cancellations,
  onDailyBonusUpdated,
  onPricingUpdated,
  onNotify,
  onBalanceChanged,
}: AdminViewProps) {
  const canRecharges = isSuperAdmin || permissions.has('recharges');
  const canUsers = isSuperAdmin || permissions.has('users');
  const canCampaigns = isSuperAdmin || permissions.has('campaigns');
  const canCancellations = isSuperAdmin || permissions.has('cancellations');
  const canOffers = isSuperAdmin || permissions.has('offers');
  const canReadUsers = canUsers || canRecharges || canCancellations;
  const canReadCampaigns = canCampaigns || canCancellations;

  const setActiveTab = onChangeTab;
  const [loading, setLoading] = useState(true);
  const [currency] = useState<CurrencyCode>(() => {
    const saved = localStorage.getItem('ytx_currency');
    return isCurrencyCode(saved) ? saved : 'EGP';
  });

  // Core datasets
  const [totalUsersCount, setTotalUsersCount] = useState<number>(0);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [transactions, setTransactions] = useState<CreditTransaction[]>([]);
  const [promoCodes, setPromoCodes] = useState<PromoCode[]>([]);
  const [vouchers, setVouchers] = useState<VoucherCode[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>([]);

  // Busy states
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copiedValue, setCopiedValue] = useState<string | null>(null);

  // Filters
  const [campaignQuery, setCampaignQuery] = useState('');
  const [campaignStatusFilter, setCampaignStatusFilter] = useState<'all' | CampaignStatus>('all');
  const [confirmDeleteCampId, setConfirmDeleteCampId] = useState<string | null>(null);

  const [rechargeFilter, setRechargeFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [rechargeNoteMap, setRechargeNoteMap] = useState<Record<string, string>>({});

  const [userQuery, setUserQuery] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'active' | 'banned'>('all');

  const [cancelFilter, setCancelFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [cancelNoteMap, setCancelNoteMap] = useState<Record<string, string>>({});

  // Proof lightbox
  const [viewingRequest, setViewingRequest] = useState<RechargeRequest | null>(null);
  const [viewingProof, setViewingProof] = useState<RechargeProof | null>(null);
  const [loadingProof, setLoadingProof] = useState(false);

  // Direct manual credit top-up / deduction form
  const [manualUid, setManualUid] = useState('');
  const [manualDelta, setManualDelta] = useState(500);
  const [manualReason, setManualReason] = useState('');
  const [manualBusy, setManualBusy] = useState(false);

  // Modals for user ban & quick credit adjustment
  const [banTarget, setBanTarget] = useState<UserProfile | null>(null);
  const [banReason, setBanReason] = useState('');
  const [creditTarget, setCreditTarget] = useState<UserProfile | null>(null);
  const [creditDeltaInput, setCreditDeltaInput] = useState(250);
  const [creditReasonInput, setCreditReasonInput] = useState('');

  // Daily bonus offer editor
  const [baseAmount, setBaseAmount] = useState(
    dailyBonusConfig?.baseAmount ?? DAILY_BONUS_AMOUNT,
  );
  const [offerAmount, setOfferAmount] = useState(
    dailyBonusConfig?.offerAmount ?? 100,
  );
  const [offerTitle, setOfferTitle] = useState(
    dailyBonusConfig?.offerTitle ?? '',
  );
  const [offerActive, setOfferActive] = useState(
    dailyBonusConfig?.active ?? false,
  );
  const [offerExpiresDate, setOfferExpiresDate] = useState(
    dailyBonusConfig?.expiresDate ?? '',
  );
  const [savingOffer, setSavingOffer] = useState(false);

  // Pricing editor state
  const [pricingDraft, setPricingDraft] = useState<Omit<PricingConfig, 'updatedBy' | 'updatedAt'>>(() => {
    const p = resolveEffectivePricing(pricingConfig);
    return {
      viewsCost: p.viewsCost,
      viewsReward: p.viewsReward,
      likesCost: p.likesCost,
      likesReward: p.likesReward,
      subsCost: p.subsCost,
      subsReward: p.subsReward,
      rewardRatioPercent: p.rewardRatioPercent,
      starterCredits: p.starterCredits,
      starterPriceCents: p.starterPriceCents,
      growthCredits: p.growthCredits,
      growthPriceCents: p.growthPriceCents,
      proCredits: p.proCredits,
      proPriceCents: p.proPriceCents,
      scaleCredits: p.scaleCredits,
      scalePriceCents: p.scalePriceCents,
      egpRate: p.egpRate,
      sarRate: p.sarRate,
      aedRate: p.aedRate,
    };
  });
  const [savingPricing, setSavingPricing] = useState(false);

  useEffect(() => {
    if (!pricingConfig) return;
    setPricingDraft({
      viewsCost: pricingConfig.viewsCost,
      viewsReward: pricingConfig.viewsReward,
      likesCost: pricingConfig.likesCost,
      likesReward: pricingConfig.likesReward,
      subsCost: pricingConfig.subsCost,
      subsReward: pricingConfig.subsReward,
      rewardRatioPercent: pricingConfig.rewardRatioPercent,
      starterCredits: pricingConfig.starterCredits,
      starterPriceCents: pricingConfig.starterPriceCents,
      growthCredits: pricingConfig.growthCredits,
      growthPriceCents: pricingConfig.growthPriceCents,
      proCredits: pricingConfig.proCredits,
      proPriceCents: pricingConfig.proPriceCents,
      scaleCredits: pricingConfig.scaleCredits,
      scalePriceCents: pricingConfig.scalePriceCents,
      egpRate: pricingConfig.egpRate,
      sarRate: pricingConfig.sarRate,
      aedRate: pricingConfig.aedRate,
    });
  }, [pricingConfig]);

  // Promo code form
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [promoLabelInput, setPromoLabelInput] = useState('');
  const [promoCreditsInput, setPromoCreditsInput] = useState(100);
  const [promoMaxUsesInput, setPromoMaxUsesInput] = useState(50);
  const [promoExpiresInput, setPromoExpiresInput] = useState('');
  const [creatingPromo, setCreatingPromo] = useState(false);
  const [confirmDeletePromo, setConfirmDeletePromo] = useState<string | null>(null);

  // Single-use voucher form
  const [voucherCredits, setVoucherCredits] = useState(500);
  const [voucherCustomCode, setVoucherCustomCode] = useState('');
  const [creatingVoucher, setCreatingVoucher] = useState(false);

  useEffect(() => {
    if (!dailyBonusConfig) return;
    setBaseAmount(dailyBonusConfig.baseAmount);
    setOfferAmount(dailyBonusConfig.offerAmount);
    setOfferTitle(dailyBonusConfig.offerTitle);
    setOfferActive(dailyBonusConfig.active);
    setOfferExpiresDate(dailyBonusConfig.expiresDate);
  }, [dailyBonusConfig]);

  const loadAllAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        count,
        usersList,
        campsList,
        txList,
        promosList,
        vouchersList,
        staffList,
      ] = await Promise.all([
        canReadUsers ? fetchTotalUsersCountForAdmin() : Promise.resolve(0),
        canReadUsers ? fetchAllUsersForAdmin() : Promise.resolve([]),
        canReadCampaigns ? fetchAllCampaignsForAdmin() : Promise.resolve([]),
        canReadUsers ? fetchRecentTransactionsForAdmin() : Promise.resolve([]),
        canOffers ? fetchPromoCodesForAdmin() : Promise.resolve([]),
        canRecharges ? fetchVoucherCodesForAdmin() : Promise.resolve([]),
        isSuperAdmin ? fetchAllStaffMembers() : Promise.resolve([]),
      ]);
      setTotalUsersCount(count || usersList.length);
      setUsers(usersList);
      setCampaigns(campsList);
      setTransactions(txList);
      setPromoCodes(promosList);
      setVouchers(vouchersList);
      setStaffMembers(staffList);
    } catch {
      onNotify('تعذر تحميل بعض بيانات الإدارة. تأكد من صلاحيات المشرف.', 'error');
    } finally {
      setLoading(false);
    }
  }, [canReadUsers, canReadCampaigns, canOffers, canRecharges, isSuperAdmin, onNotify]);

  useEffect(() => {
    void loadAllAdminData();
  }, [loadAllAdminData]);

  useEffect(() => {
    if (!viewingRequest && !banTarget && !creditTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setViewingRequest(null);
        setViewingProof(null);
        setBanTarget(null);
        setCreditTarget(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewingRequest, banTarget, creditTarget]);

  const handleCopy = async (value: string, label = 'تم النسخ بنجاح.') => {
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
    setCopiedValue(value);
    onNotify(label, 'success');
    window.setTimeout(() => setCopiedValue(null), 1800);
  };

  // KPI computations
  const kpis = useMemo(() => {
    const activeCamps = campaigns.filter((c) => c.status === 'active').length;
    const pendingRecharges = recharges.filter((r) => r.status === 'pending').length;
    const pendingCancels = cancellations.filter((c) => c.status === 'pending').length;
    const totalCredits = users.reduce((sum, u) => sum + (u.credits || 0), 0);
    const bannedCount = users.filter((u) => u.banned === true).length;
    return {
      activeCamps,
      pendingRecharges,
      pendingCancels,
      totalCredits,
      bannedCount,
    };
  }, [campaigns, recharges, cancellations, users]);

  const filteredCampaigns = useMemo(() => {
    const q = campaignQuery.trim().toLowerCase();
    return campaigns.filter((c) => {
      const matchStatus =
        campaignStatusFilter === 'all' || c.status === campaignStatusFilter;
      const matchQuery =
        !q ||
        c.title.toLowerCase().includes(q) ||
        c.ownerName.toLowerCase().includes(q) ||
        c.url.toLowerCase().includes(q);
      return matchStatus && matchQuery;
    });
  }, [campaigns, campaignQuery, campaignStatusFilter]);

  const filteredRecharges = useMemo(() => {
    if (rechargeFilter === 'all') return recharges;
    return recharges.filter((r) => r.status === rechargeFilter);
  }, [recharges, rechargeFilter]);

  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    return users.filter((u) => {
      const isBanned = u.banned === true;
      const matchStatus =
        userStatusFilter === 'all' ||
        (userStatusFilter === 'banned' && isBanned) ||
        (userStatusFilter === 'active' && !isBanned);
      const matchQuery =
        !q ||
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q);
      return matchStatus && matchQuery;
    });
  }, [users, userQuery, userStatusFilter]);

  const filteredCancellations = useMemo(() => {
    if (cancelFilter === 'all') return cancellations;
    return cancellations.filter((c) => c.status === cancelFilter);
  }, [cancellations, cancelFilter]);

  // Actions
  const handleToggleCampaign = async (camp: Campaign) => {
    setBusyKey(`camp_${camp.id}`);
    try {
      await toggleCampaignStatus(camp);
      const nextStatus: CampaignStatus =
        camp.status === 'active' ? 'paused' : 'active';
      setCampaigns((prev) =>
        prev.map((c) => (c.id === camp.id ? { ...c, status: nextStatus } : c)),
      );
      onNotify(
        nextStatus === 'paused' ? 'تم إيقاف الحملة مؤقتاً.' : 'تم استئناف الحملة.',
        'info',
      );
    } catch {
      onNotify('تعذر تحديث حالة الحملة.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteCampaign = async (camp: Campaign) => {
    setBusyKey(`camp_${camp.id}`);
    try {
      await adminDeleteCampaign(camp.id);
      setCampaigns((prev) => prev.filter((c) => c.id !== camp.id));
      setConfirmDeleteCampId(null);
      onNotify('تم حذف الحملة إدارياً.', 'warning');
    } catch {
      onNotify('تعذر حذف الحملة.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleOpenProof = async (req: RechargeRequest) => {
    setViewingRequest(req);
    setViewingProof(null);
    setLoadingProof(true);
    try {
      const fetched = await fetchRechargeProof(req.id);
      if (!fetched) {
        onNotify('لا توجد صورة إيصال محفوظة لهذا الطلب.', 'info');
      }
      setViewingProof(fetched);
    } catch {
      onNotify('تعذر تحميل صورة الإيصال.', 'error');
    } finally {
      setLoadingProof(false);
    }
  };

  const handleApproveRecharge = async (req: RechargeRequest) => {
    setBusyKey(`rech_${req.id}`);
    try {
      const adminNote = rechargeNoteMap[req.id]?.trim();
      await approveRechargeRequest({ request: req, adminNote });
      onNotify(
        `تم اعتماد الشحن وإضافة +${formatNumber(req.credits)} نقطة لـ ${req.ownerName}`,
        'success',
      );
      await loadAllAdminData();
      if (req.ownerId === profile.uid) {
        await onBalanceChanged();
      }
    } catch {
      onNotify('تعذر اعتماد طلب الشحن.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRejectRecharge = async (req: RechargeRequest) => {
    setBusyKey(`rech_${req.id}`);
    try {
      const adminNote = rechargeNoteMap[req.id]?.trim();
      await rejectRechargeRequest({ request: req, adminNote });
      onNotify('تم رفض طلب الشحن.', 'warning');
      await loadAllAdminData();
    } catch {
      onNotify('تعذر رفض طلب الشحن.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleManualAdjust = async (e: FormEvent) => {
    e.preventDefault();
    if (!manualUid.trim()) {
      onNotify('يرجى اختيار عضو أو إدخال معرف المستخدم (UID).', 'warning');
      return;
    }
    if (!manualDelta || Math.abs(manualDelta) > 50000) {
      onNotify('يجب أن تكون القيمة بين -50,000 و +50,000 نقطة (غير صفرية).', 'warning');
      return;
    }
    setManualBusy(true);
    try {
      const nextBalance = await adminAdjustUserCredits({
        userId: manualUid.trim(),
        delta: manualDelta,
        reason: manualReason,
      });
      onNotify(
        `تم تنفيذ التعديل بنجاح. الرصيد الجديد: ${formatNumber(nextBalance)} نقطة`,
        'success',
      );
      setManualReason('');
      await loadAllAdminData();
      if (manualUid.trim() === profile.uid) {
        await onBalanceChanged();
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg === 'USER_NOT_FOUND') {
        onNotify('لم يُعثر على مستخدم بهذا المعرف (UID).', 'error');
      } else {
        onNotify('تعذر تنفيذ تعديل الرصيد.', 'error');
      }
    } finally {
      setManualBusy(false);
    }
  };

  const handleConfirmQuickCredit = async (e: FormEvent) => {
    e.preventDefault();
    if (!creditTarget) return;
    if (!creditDeltaInput || Math.abs(creditDeltaInput) > 50000) {
      onNotify('أدخل قيمة صحيحة غير صفرية (الحد الأقصى ±50,000).', 'warning');
      return;
    }
    setBusyKey(`user_${creditTarget.uid}`);
    try {
      const nextBalance = await adminAdjustUserCredits({
        userId: creditTarget.uid,
        delta: creditDeltaInput,
        reason: creditReasonInput,
      });
      setUsers((prev) =>
        prev.map((u) =>
          u.uid === creditTarget.uid ? { ...u, credits: nextBalance } : u,
        ),
      );
      onNotify(
        `تم تحديث رصيد ${creditTarget.displayName} إلى ${formatNumber(nextBalance)} نقطة`,
        'success',
      );
      if (creditTarget.uid === profile.uid) {
        await onBalanceChanged();
      }
      setCreditTarget(null);
      setCreditReasonInput('');
    } catch {
      onNotify('تعذر تعديل رصيد العضو.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmBan = async (e: FormEvent) => {
    e.preventDefault();
    if (!banTarget) return;
    const nextBanned = banTarget.banned !== true;
    setBusyKey(`ban_${banTarget.uid}`);
    try {
      await adminSetUserBan({
        userId: banTarget.uid,
        banned: nextBanned,
        banReason: banReason,
      });
      setUsers((prev) =>
        prev.map((u) =>
          u.uid === banTarget.uid
            ? {
                ...u,
                banned: nextBanned,
                banReason: nextBanned
                  ? banReason.trim() || 'مخالفة سياسات الاستخدام والتبادل'
                  : '',
              }
            : u,
        ),
      );
      onNotify(
        nextBanned
          ? `تم حظر حساب ${banTarget.displayName}`
          : `تم رفع الحظر عن حساب ${banTarget.displayName}`,
        nextBanned ? 'warning' : 'success',
      );
      setBanTarget(null);
      setBanReason('');
    } catch {
      onNotify('تعذر تحديث حالة حظر العضو.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleApproveCancel = async (req: CancellationRequest) => {
    setBusyKey(`canc_${req.id}`);
    try {
      await approveCancellationRequest({
        request: req,
        adminNote: cancelNoteMap[req.id],
      });
      onNotify(
        `تم قبول الإلغاء ورد +${formatNumber(req.refundAmount)} نقطة لـ ${req.ownerName}`,
        'success',
      );
      await loadAllAdminData();
      if (req.ownerId === profile.uid) {
        await onBalanceChanged();
      }
    } catch {
      onNotify('تعذر قبول طلب الإلغاء والاسترداد.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRejectCancel = async (req: CancellationRequest) => {
    setBusyKey(`canc_${req.id}`);
    try {
      await rejectCancellationRequest({
        request: req,
        adminNote: cancelNoteMap[req.id],
      });
      onNotify('تم رفض طلب إلغاء الحملة.', 'warning');
      await loadAllAdminData();
    } catch {
      onNotify('تعذر رفض طلب الإلغاء.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveDailyOffer = async (e: FormEvent) => {
    e.preventDefault();
    setSavingOffer(true);
    try {
      await saveDailyBonusConfig({
        adminUid: profile.uid,
        baseAmount,
        offerAmount,
        offerTitle,
        active: offerActive,
        expiresDate: offerExpiresDate,
      });
      const updated: DailyBonusConfig = {
        baseAmount: Math.min(500, Math.max(10, Math.floor(baseAmount))),
        offerAmount: Math.min(500, Math.max(10, Math.floor(offerAmount))),
        offerTitle: offerTitle.trim().slice(0, BLUEPRINT_LIMITS.offerTitleMax),
        active: offerActive,
        expiresDate: offerExpiresDate.trim(),
        updatedBy: profile.uid,
      };
      onDailyBonusUpdated(updated);
      onNotify('تم حفظ إعدادات الهدية اليومية وتطبيقها فوراً على جميع الأعضاء.', 'success');
    } catch {
      onNotify('تعذر حفظ إعدادات الهدية اليومية.', 'error');
    } finally {
      setSavingOffer(false);
    }
  };

  const handleCreatePromo = async (e: FormEvent) => {
    e.preventDefault();
    setCreatingPromo(true);
    try {
      const created = await createPromoCodeForAdmin({
        adminUid: profile.uid,
        code: promoCodeInput,
        label: promoLabelInput,
        credits: promoCreditsInput,
        maxUses: promoMaxUsesInput,
        expiresDate: promoExpiresInput,
      });
      setPromoCodes((prev) => [created, ...prev]);
      setPromoCodeInput('');
      setPromoLabelInput('');
      setPromoExpiresInput('');
      onNotify(`تم إنشاء البرومو كود: ${created.code}`, 'success');
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg === 'PROMO_INVALID') {
        onNotify('يجب أن يكون الكود 4 أحرف/أرقام إنجليزية على الأقل.', 'warning');
      } else if (msg === 'PROMO_EXISTS') {
        onNotify('هذا البرومو كود موجود مسبقاً. اختر كوداً آخر.', 'warning');
      } else {
        onNotify('تعذر إنشاء البرومو كود.', 'error');
      }
    } finally {
      setCreatingPromo(false);
    }
  };

  const handleTogglePromo = async (promo: PromoCode) => {
    setBusyKey(`promo_${promo.code}`);
    try {
      await togglePromoCodeActive(promo.code, !promo.active);
      setPromoCodes((prev) =>
        prev.map((p) =>
          p.code === promo.code ? { ...p, active: !p.active } : p,
        ),
      );
      onNotify(
        !promo.active ? 'تم تفعيل البرومو كود.' : 'تم إيقاف البرومو كود مؤقتاً.',
        'info',
      );
    } catch {
      onNotify('تعذر تحديث حالة البرومو كود.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeletePromo = async (code: string) => {
    setBusyKey(`promo_${code}`);
    try {
      await deletePromoCodeForAdmin(code);
      setPromoCodes((prev) => prev.filter((p) => p.code !== code));
      setConfirmDeletePromo(null);
      onNotify('تم حذف البرومو كود.', 'warning');
    } catch {
      onNotify('تعذر حذف البرومو كود.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateVoucher = async (e: FormEvent) => {
    e.preventDefault();
    setCreatingVoucher(true);
    try {
      const created = await createVoucherCodeForAdmin({
        adminUid: profile.uid,
        credits: voucherCredits,
        customCode: voucherCustomCode,
      });
      setVouchers((prev) => [created, ...prev]);
      setVoucherCustomCode('');
      onNotify(`تم توليد قسيمة الشحن: ${created.code}`, 'success');
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg === 'VOUCHER_INVALID') {
        onNotify('يجب أن يكون كود القسيمة 6 أحرف/أرقام إنجليزية على الأقل.', 'warning');
      } else {
        onNotify('تعذر توليد كود القسيمة.', 'error');
      }
    } finally {
      setCreatingVoucher(false);
    }
  };

  const previewBonus = resolveEffectiveDailyBonus({
    baseAmount,
    offerAmount,
    offerTitle,
    active: offerActive,
    expiresDate: offerExpiresDate,
    updatedBy: profile.uid,
  });

  const handleSavePricing = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPricing(true);
    try {
      const saved = await savePricingConfig({
        adminUid: profile.uid,
        config: pricingDraft,
      });
      onPricingUpdated(saved);
      onNotify('تم حفظ تسعير النقاط والباقات وأسعار الصرف وتطبيقها فوراً.', 'success');
    } catch {
      onNotify('تعذر حفظ إعدادات التسعير. تأكد من صحة القيم.', 'error');
    } finally {
      setSavingPricing(false);
    }
  };

  const handleResetPricingDefaults = () => {
    const d = DEFAULT_PRICING_CONFIG;
    setPricingDraft({
      viewsCost: d.viewsCost,
      viewsReward: d.viewsReward,
      likesCost: d.likesCost,
      likesReward: d.likesReward,
      subsCost: d.subsCost,
      subsReward: d.subsReward,
      rewardRatioPercent: d.rewardRatioPercent,
      starterCredits: d.starterCredits,
      starterPriceCents: d.starterPriceCents,
      growthCredits: d.growthCredits,
      growthPriceCents: d.growthPriceCents,
      proCredits: d.proCredits,
      proPriceCents: d.proPriceCents,
      scaleCredits: d.scaleCredits,
      scalePriceCents: d.scalePriceCents,
      egpRate: d.egpRate,
      sarRate: d.sarRate,
      aedRate: d.aedRate,
    });
    onNotify('تمت استعادة القيم الافتراضية للمعاينة — اضغط حفظ لتطبيقها.', 'info');
  };

  const draftRates = useMemo(
    () => buildCurrencyRates(pricingDraft),
    [pricingDraft],
  );
  const activeRates = useMemo(
    () => buildCurrencyRates(pricingConfig),
    [pricingConfig],
  );
  const previewViewsReward = Math.max(
    1,
    Math.min(
      pricingDraft.viewsCost,
      Math.floor((pricingDraft.viewsCost * pricingDraft.rewardRatioPercent) / 100),
    ),
  );
  const previewLikesReward = Math.max(
    1,
    Math.min(
      pricingDraft.likesCost,
      Math.floor((pricingDraft.likesCost * pricingDraft.rewardRatioPercent) / 100),
    ),
  );
  const previewSubsReward = Math.max(
    1,
    Math.min(
      pricingDraft.subsCost,
      Math.floor((pricingDraft.subsCost * pricingDraft.rewardRatioPercent) / 100),
    ),
  );

  const tabs: {
    id: AdminTab;
    label: string;
    icon: typeof LayoutGrid;
    badge?: number;
  }[] = [
    { id: 'overview', label: 'مراقبة التشغيل', icon: LayoutGrid },
    {
      id: 'recharges',
      label: 'الشحن والطلبات',
      icon: Wallet,
      badge: kpis.pendingRecharges,
    },
    { id: 'pricing', label: 'تسعير النقاط', icon: SlidersHorizontal },
    { id: 'users', label: 'الأعضاء والحظر', icon: Users },
    {
      id: 'cancellations',
      label: 'إلغاء الحملات',
      icon: Undo2,
      badge: kpis.pendingCancels,
    },
    { id: 'daily-offer', label: 'الهدايا اليومية', icon: Gift },
    { id: 'codes', label: 'البرومو كود والقسائم', icon: Tag },
  ];

  const todayKey = getLocalDateKey();
  const pendingRechargeItems = useMemo(
    () => recharges.filter((r) => r.status === 'pending'),
    [recharges],
  );

  return (
    <div className="space-y-6">
      {/* Subtle utility refresh bar */}
      <div className="flex items-center justify-between gap-4">
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          البيانات وطلبات الشحن وإلغاء الحملات تتحدث لحظياً.
        </p>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadAllAdminData()}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-zinc-950/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#111114] hover:border-zinc-400 text-xs font-bold transition-colors disabled:opacity-50 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>تحديث القوائم</span>
        </button>
      </div>

      {/* TAB 1: Overview & Operations Monitoring */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* 6 KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            {[
              {
                label: 'الأعضاء المسجلين',
                value: formatNumber(totalUsersCount),
                icon: Users,
                accent: 'text-blue-600 dark:text-blue-400',
                onClick: () => setActiveTab('users'),
              },
              {
                label: 'الحملات النشطة',
                value: formatNumber(kpis.activeCamps),
                icon: Megaphone,
                accent: 'text-emerald-600 dark:text-emerald-400',
              },
              {
                label: 'طلبات شحن معلقة',
                value: formatNumber(kpis.pendingRecharges),
                icon: Wallet,
                accent:
                  kpis.pendingRecharges > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-zinc-500',
                onClick: () => setActiveTab('recharges'),
              },
              {
                label: 'طلبات إلغاء معلقة',
                value: formatNumber(kpis.pendingCancels),
                icon: Undo2,
                accent:
                  kpis.pendingCancels > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-zinc-500',
                onClick: () => setActiveTab('cancellations'),
              },
              {
                label: 'النقاط المتداولة',
                value: formatNumber(kpis.totalCredits),
                icon: Coins,
                accent: 'text-zinc-900 dark:text-zinc-100',
              },
              {
                label: 'الحسابات المحظورة',
                value: formatNumber(kpis.bannedCount),
                icon: Ban,
                accent:
                  kpis.bannedCount > 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-zinc-500',
                onClick: () => {
                  setUserStatusFilter('banned');
                  setActiveTab('users');
                },
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.label}
                  type="button"
                  onClick={card.onClick}
                  disabled={!card.onClick}
                  className={`text-right bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-4 space-y-2 transition-colors ${
                    card.onClick
                      ? 'hover:border-[#E50914]/60 cursor-pointer'
                      : 'cursor-default'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                    <span>{card.label}</span>
                    <Icon className="w-4 h-4 opacity-70" />
                  </div>
                  <p className={`font-mono text-2xl font-extrabold tabular-nums ${card.accent}`}>
                    {card.value}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Live Pending Recharge Requests Queue (directly actionable on Admin Overview) */}
          {canRecharges && (
          <section className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl overflow-hidden">
            <div className="p-5 border-b border-zinc-950/[0.08] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-base">
                  طلبات الشحن المعلقة ({formatNumber(pendingRechargeItems.length)})
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  تظهر الطلبات الجديدة هنا لحظياً — راجع الإيصال واعتمد أو ارفض بضغطة واحدة
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRechargeFilter('all');
                  setActiveTab('recharges');
                }}
                className="px-3.5 py-1.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] hover:border-[#E50914] text-xs font-bold whitespace-nowrap transition-colors"
              >
                عرض كل طلبات الشحن ({formatNumber(recharges.length)})
              </button>
            </div>

            {pendingRechargeItems.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                لا توجد طلبات شحن معلقة حالياً. أي طلب جديد سيرد من الأعضاء سيظهر هنا فوراً.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-zinc-950/[0.08] dark:border-white/[0.08] text-xs text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-[#141418]">
                      <th className="py-3 px-4 text-right font-semibold">العضو والوسيلة</th>
                      <th className="py-3 px-4 text-right font-semibold">النقاط والقيمة</th>
                      <th className="py-3 px-4 text-right font-semibold">المرسل / المرجع</th>
                      <th className="py-3 px-4 text-right font-semibold">ملاحظة للعضو</th>
                      <th className="py-3 px-4 text-center font-semibold">الإجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-950/[0.07] dark:divide-white/[0.07]">
                    {pendingRechargeItems.slice(0, 10).map((req) => {
                      const busy = busyKey === `rech_${req.id}`;
                      return (
                        <tr key={req.id} className="hover:bg-amber-500/[0.03]">
                          <td className="py-3.5 px-4">
                            <p className="font-bold">{req.ownerName}</p>
                            <p className="text-xs text-zinc-500">
                              {PAYMENT_METHOD_LABELS[req.paymentMethod]} ·{' '}
                              {formatDateTime(req.createdAt?.toDate?.() ?? null)}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap">
                            <div className="font-bold text-emerald-600 dark:text-emerald-400">
                              +{formatNumber(req.credits)} نقطة
                            </div>
                            <div className="text-xs text-zinc-500" dir="ltr">
                              {formatCurrencyFromCents(req.priceCents, currency, {
                                rates: activeRates,
                              })}
                              {currency !== 'USD' &&
                                ` · $${(req.priceCents / 100).toFixed(2)}`}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs">
                            <div dir="ltr" className="text-right">
                              {req.senderReference}
                            </div>
                            <div dir="ltr" className="text-right text-zinc-500">
                              {req.transferRef}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 min-w-[170px]">
                            <input
                              type="text"
                              maxLength={BLUEPRINT_LIMITS.adminNoteMax}
                              value={rechargeNoteMap[req.id] ?? ''}
                              onChange={(e) =>
                                setRechargeNoteMap((prev) => ({
                                  ...prev,
                                  [req.id]: e.target.value,
                                }))
                              }
                              placeholder="ملاحظة اختيارية..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#18181D] text-xs"
                            />
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {req.hasProof && (
                                <button
                                  type="button"
                                  onClick={() => void handleOpenProof(req)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-950/[0.12] dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-bold"
                                >
                                  <ImageIcon className="w-3.5 h-3.5" />
                                  <span>الإيصال</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleApproveRecharge(req)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>اعتماد</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleRejectRecharge(req)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-bold disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>رفض</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          )}

          {/* Pending cancellation shortcut alert */}
          {canCancellations && kpis.pendingCancels > 0 && (
            <div className="bg-red-500/[0.07] border border-red-500/30 rounded-xl p-4 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-red-700 dark:text-red-300">
                  يوجد {formatNumber(kpis.pendingCancels)} طلب إلغاء حملة ورد نقاط بانتظار المراجعة
                </p>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  يمكنك قبول الطلب لحذف الحملة وإعادة النقاط تلقائياً أو رفضه.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCancelFilter('pending');
                  setActiveTab('cancellations');
                }}
                className="px-3.5 py-2 rounded-xl bg-[#E50914] hover:bg-[#C40812] text-white text-xs font-bold whitespace-nowrap shrink-0"
              >
                مراجعة الإلغاء
              </button>
            </div>
          )}

          {/* All Campaigns Moderation Table */}
          {canCampaigns && (
          <section className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl overflow-hidden">
            <div className="p-5 border-b border-zinc-950/[0.08] dark:border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-base">
                  مراقبة جميع الحملات ({formatNumber(filteredCampaigns.length)})
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  إيقاف أو استئناف أو حذف أي حملة مخالفة فوراً
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-400 absolute right-3 top-2.5" />
                  <input
                    type="search"
                    value={campaignQuery}
                    onChange={(e) => setCampaignQuery(e.target.value)}
                    placeholder="ابحث بالعنوان أو المالك..."
                    className="w-56 pr-9 pl-3 py-2 rounded-xl border border-zinc-950/[0.08] dark:border-white/[0.08] bg-zinc-50 dark:bg-[#18181D] text-xs focus:outline-none focus:ring-2 focus:ring-[#E50914]/30"
                  />
                </div>
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-[#18181D] border border-zinc-950/[0.08] dark:border-white/[0.08]">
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
                      onClick={() => setCampaignStatusFilter(opt.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                        campaignStatusFilter === opt.id
                          ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredCampaigns.length === 0 ? (
              <p className="p-8 text-center text-sm text-zinc-500">
                لا توجد حملات مطابقة حالياً.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-zinc-950/[0.08] dark:border-white/[0.08] text-xs text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-[#141418]">
                      <th className="py-3 px-4 text-right font-semibold">الحملة</th>
                      <th className="py-3 px-4 text-right font-semibold">المالك</th>
                      <th className="py-3 px-4 text-right font-semibold">النوع</th>
                      <th className="py-3 px-4 text-right font-semibold">التقدم</th>
                      <th className="py-3 px-4 text-right font-semibold">الحالة</th>
                      <th className="py-3 px-4 text-center font-semibold">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-950/[0.07] dark:divide-white/[0.07]">
                    {filteredCampaigns.slice(0, 40).map((camp) => {
                      const busy = busyKey === `camp_${camp.id}`;
                      const pct = Math.min(
                        100,
                        Math.round((camp.current / camp.target) * 100),
                      );
                      return (
                        <tr key={camp.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/30">
                          <td className="py-3 px-4 max-w-xs">
                            <p className="font-bold truncate">{camp.title}</p>
                            <a
                              href={camp.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-[#E50914] font-mono truncate max-w-full"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span className="truncate">{camp.url}</span>
                            </a>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-xs font-semibold">
                            {camp.ownerName}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-xs">
                            {SERVICE_LABELS[camp.type]}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs tabular-nums whitespace-nowrap">
                            {camp.current} / {camp.target} ({pct}%)
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`text-xs font-bold ${
                                camp.status === 'active'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : camp.status === 'paused'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-zinc-500'
                              }`}
                            >
                              {STATUS_LABELS[camp.status]}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            {confirmDeleteCampId === camp.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleDeleteCampaign(camp)}
                                  className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-50"
                                >
                                  تأكيد الحذف
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCampId(null)}
                                  className="px-2 py-1 rounded-lg border border-zinc-950/[0.12] dark:border-white/[0.12] text-xs font-semibold"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                {camp.status !== 'completed' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleToggleCampaign(camp)}
                                    title={camp.status === 'active' ? 'إيقاف مؤقت' : 'استئناف'}
                                    aria-label={camp.status === 'active' ? 'إيقاف مؤقت' : 'استئناف'}
                                    className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:border-amber-500 hover:text-amber-500 transition-colors disabled:opacity-50"
                                  >
                                    {camp.status === 'active' ? (
                                      <Pause className="w-3.5 h-3.5" />
                                    ) : (
                                      <Play className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setConfirmDeleteCampId(camp.id)}
                                  title="حذف الحملة"
                                  aria-label="حذف الحملة"
                                  className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:border-red-500 hover:text-red-500 transition-colors disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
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
          </section>
          )}

          {/* Recent Transactions Log */}
          {canReadUsers && (
          <section className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl overflow-hidden">
            <div className="p-5 border-b border-zinc-950/[0.08] dark:border-white/[0.08]">
              <h3 className="font-display font-bold text-base">
                أحدث حركات النقاط على المنصة
              </h3>
            </div>
            {transactions.length === 0 ? (
              <p className="p-8 text-center text-sm text-zinc-500">
                لا توجد حركات نقاط مسجلة حتى الآن.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-zinc-950/[0.08] dark:border-white/[0.08] text-xs text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-[#141418]">
                      <th className="py-2.5 px-4 text-right font-semibold">الوصف</th>
                      <th className="py-2.5 px-4 text-right font-semibold">النوع</th>
                      <th className="py-2.5 px-4 text-right font-semibold">المستخدم (UID)</th>
                      <th className="py-2.5 px-4 text-right font-semibold">التاريخ</th>
                      <th className="py-2.5 px-4 text-left font-semibold">القيمة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-950/[0.07] dark:divide-white/[0.07]">
                    {transactions.slice(0, 25).map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-3 px-4 font-medium max-w-xs truncate">
                          {tx.label}
                        </td>
                        <td className="py-3 px-4 text-xs text-zinc-500 whitespace-nowrap">
                          {TX_KIND_LABELS[tx.kind] ?? tx.kind}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-zinc-500 whitespace-nowrap" dir="ltr">
                          {tx.ownerId.slice(0, 12)}…
                        </td>
                        <td className="py-3 px-4 text-xs text-zinc-500 whitespace-nowrap">
                          {formatDateTime(tx.createdAt?.toDate?.() ?? null)}
                        </td>
                        <td
                          dir="ltr"
                          className={`py-3 px-4 text-left font-mono font-bold tabular-nums whitespace-nowrap ${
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
          )}
        </div>
      )}

      {/* TAB 2: Recharge Requests & Direct Manual Credit Adjustment */}
      {activeTab === 'recharges' && (
        <div className="space-y-6">
          {/* Direct manual charge / deduction */}
          <section className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 space-y-4">
            <div>
              <h3 className="font-display font-bold text-base">
                شحن أو خصم نقاط مباشر لعضو
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                أضف نقاطاً (قيمة موجبة) أو اخصم (قيمة سالبة) من حساب أي عضو مسجل مع تسجيل السبب في سجل الحركات
              </p>
            </div>

            <form
              onSubmit={(e) => void handleManualAdjust(e)}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-4 space-y-1.5">
                <label htmlFor="manual-user" className="block text-xs font-semibold">
                  العضو (اختر أو أدخل UID)
                </label>
                <select
                  id="manual-user"
                  value={manualUid}
                  onChange={(e) => setManualUid(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm"
                >
                  <option value="">-- اختر عضواً من القائمة --</option>
                  {users.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} ({formatNumber(u.credits)} نقطة)
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2 space-y-1.5">
                <label htmlFor="manual-delta" className="block text-xs font-semibold">
                  عدد النقاط (+/-)
                </label>
                <input
                  id="manual-delta"
                  type="number"
                  min={-50000}
                  max={50000}
                  value={manualDelta}
                  onChange={(e) =>
                    setManualDelta(parseInt(e.target.value || '0', 10))
                  }
                  dir="ltr"
                  className="w-full px-3 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm font-mono font-bold tabular-nums text-left"
                />
              </div>

              <div className="md:col-span-4 space-y-1.5">
                <label htmlFor="manual-reason" className="block text-xs font-semibold">
                  السبب / البيان
                </label>
                <input
                  id="manual-reason"
                  type="text"
                  maxLength={120}
                  value={manualReason}
                  onChange={(e) => setManualReason(e.target.value)}
                  placeholder="مثال: تحويل فودافون كاش مباشر أو تعويض"
                  className="w-full px-3 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm"
                />
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={manualBusy || !manualUid}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#E50914] hover:bg-[#C40812] text-white text-sm font-bold disabled:opacity-50 whitespace-nowrap"
                >
                  {manualBusy ? 'جارٍ التنفيذ...' : 'تنفيذ العملية'}
                </button>
              </div>
            </form>
          </section>

          {/* Recharge requests queue */}
          <section className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl overflow-hidden">
            <div className="p-5 border-b border-zinc-950/[0.08] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display font-bold text-base">
                طلبات شحن النقاط ({formatNumber(filteredRecharges.length)})
              </h3>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-[#18181D] border border-zinc-950/[0.08] dark:border-white/[0.08]">
                {(
                  [
                    { id: 'pending', label: 'معلقة' },
                    { id: 'approved', label: 'مقبولة' },
                    { id: 'rejected', label: 'مرفوضة' },
                    { id: 'all', label: 'الكل' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRechargeFilter(opt.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                      rechargeFilter === opt.id
                        ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredRecharges.length === 0 ? (
              <p className="p-8 text-center text-sm text-zinc-500">
                لا توجد طلبات شحن ضمن هذا التصنيف.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-zinc-950/[0.08] dark:border-white/[0.08] text-xs text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-[#141418]">
                      <th className="py-3 px-4 text-right font-semibold">العضو والوسيلة</th>
                      <th className="py-3 px-4 text-right font-semibold">النقاط والقيمة</th>
                      <th className="py-3 px-4 text-right font-semibold">المرسل / المرجع</th>
                      <th className="py-3 px-4 text-right font-semibold">الحالة / ملاحظة</th>
                      <th className="py-3 px-4 text-center font-semibold">الإجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-950/[0.07] dark:divide-white/[0.07]">
                    {filteredRecharges.map((req) => {
                      const busy = busyKey === `rech_${req.id}`;
                      return (
                        <tr key={req.id}>
                          <td className="py-3.5 px-4">
                            <p className="font-bold">{req.ownerName}</p>
                            <p className="text-xs text-zinc-500">
                              {PAYMENT_METHOD_LABELS[req.paymentMethod]} ·{' '}
                              {formatDateTime(req.createdAt?.toDate?.() ?? null)}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap">
                            <div className="font-bold">+{formatNumber(req.credits)} نقطة</div>
                            <div className="text-xs text-zinc-500" dir="ltr">
                              {formatCurrencyFromCents(req.priceCents, currency, {
                                rates: activeRates,
                              })}
                              {currency !== 'USD' &&
                                ` · $${(req.priceCents / 100).toFixed(2)}`}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs">
                            <div dir="ltr" className="text-right">{req.senderReference}</div>
                            <div dir="ltr" className="text-right text-zinc-500">{req.transferRef}</div>
                            {req.note && (
                              <p className="font-sans text-[11px] text-zinc-500 mt-0.5 max-w-[200px] truncate">
                                {req.note}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-4 min-w-[180px]">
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
                            {req.status === 'pending' ? (
                              <input
                                type="text"
                                maxLength={BLUEPRINT_LIMITS.adminNoteMax}
                                value={rechargeNoteMap[req.id] ?? ''}
                                onChange={(e) =>
                                  setRechargeNoteMap((prev) => ({
                                    ...prev,
                                    [req.id]: e.target.value,
                                  }))
                                }
                                placeholder="ملاحظة اختيارية للعضو..."
                                className="mt-1.5 w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#18181D] text-xs"
                              />
                            ) : (
                              req.adminNote && (
                                <p className="text-[11px] text-zinc-500 mt-0.5 max-w-[200px] truncate">
                                  {req.adminNote}
                                </p>
                              )
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {req.hasProof && (
                                <button
                                  type="button"
                                  onClick={() => void handleOpenProof(req)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-950/[0.12] dark:border-white/[0.12] hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-bold"
                                >
                                  <ImageIcon className="w-3.5 h-3.5" />
                                  <span>الإيصال</span>
                                </button>
                              )}
                              {req.status === 'pending' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleApproveRecharge(req)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>اعتماد</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleRejectRecharge(req)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-bold disabled:opacity-50"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                    <span>رفض</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2B: Dynamic Credit, Package & Currency Pricing */}
      {activeTab === 'pricing' && (
        <form onSubmit={(e) => void handleSavePricing(e)} className="space-y-6">
          {/* Header actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-base">
                إدارة تسعير النقاط والباقات وأسعار الصرف
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                أي تغيير يُحفظ هنا يُطبَّق فوراً على جميع الأعضاء وتتحقق منه قواعد الحماية تلقائياً (دون التأثير على الحملات أو الطلبات السابقة).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetPricingDefaults}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] text-xs font-bold hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>الافتراضي</span>
              </button>
              <button
                type="submit"
                disabled={savingPricing}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#E50914] hover:bg-[#C40812] text-white text-xs font-bold disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingPricing ? 'جارٍ الحفظ...' : 'حفظ التسعير الجديد'}</span>
              </button>
            </div>
          </div>

          {/* 1. Credit Packages Pricing */}
          <section className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 space-y-4">
            <div>
              <h4 className="font-display font-bold text-sm">
                أسعار باقات شحن النقاط (بالدولار USD مع المعاينة المحلية)
              </h4>
              <p className="text-xs text-zinc-500 mt-0.5">
                عدّل عدد النقاط والسعر بالدولار لكل باقة. تُحسب القيم بالجنيه المصري والريال السعودي والدرهم الإماراتي تلقائياً.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {(
                [
                  {
                    id: 'starter',
                    label: 'باقة البداية',
                    creditsKey: 'starterCredits' as const,
                    centsKey: 'starterPriceCents' as const,
                  },
                  {
                    id: 'growth',
                    label: 'باقة النمو',
                    creditsKey: 'growthCredits' as const,
                    centsKey: 'growthPriceCents' as const,
                  },
                  {
                    id: 'pro',
                    label: 'باقة الاحتراف',
                    creditsKey: 'proCredits' as const,
                    centsKey: 'proPriceCents' as const,
                  },
                  {
                    id: 'scale',
                    label: 'باقة القنوات الكبرى',
                    creditsKey: 'scaleCredits' as const,
                    centsKey: 'scalePriceCents' as const,
                  },
                ] as const
              ).map((pkg) => {
                const credits = pricingDraft[pkg.creditsKey];
                const cents = pricingDraft[pkg.centsKey];
                const per100Cents = credits > 0 ? (cents / credits) * 100 : 0;
                return (
                  <div
                    key={pkg.id}
                    className="rounded-xl border border-zinc-950/[0.08] dark:border-white/[0.08] bg-zinc-50 dark:bg-[#18181D] p-4 space-y-3"
                  >
                    <p className="text-sm font-bold">{pkg.label}</p>
                    <div className="space-y-1">
                      <label
                        htmlFor={`pkg-cr-${pkg.id}`}
                        className="block text-[11px] font-semibold text-zinc-500"
                      >
                        عدد النقاط
                      </label>
                      <input
                        id={`pkg-cr-${pkg.id}`}
                        type="number"
                        min={50}
                        max={100000}
                        value={credits}
                        onChange={(e) =>
                          setPricingDraft((prev) => ({
                            ...prev,
                            [pkg.creditsKey]: parseInt(e.target.value || '50', 10),
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-zinc-950/[0.12] dark:border-white/[0.12] bg-white dark:bg-[#111114] text-sm font-mono font-bold tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor={`pkg-usd-${pkg.id}`}
                        className="block text-[11px] font-semibold text-zinc-500"
                      >
                        السعر بالدولار (USD)
                      </label>
                      <input
                        id={`pkg-usd-${pkg.id}`}
                        type="number"
                        step="0.01"
                        min={0.5}
                        max={1000}
                        value={(cents / 100).toFixed(2)}
                        onChange={(e) => {
                          const usd = parseFloat(e.target.value || '0.5');
                          setPricingDraft((prev) => ({
                            ...prev,
                            [pkg.centsKey]: Math.round(usd * 100),
                          }));
                        }}
                        dir="ltr"
                        className="w-full px-3 py-2 rounded-lg border border-zinc-950/[0.12] dark:border-white/[0.12] bg-white dark:bg-[#111114] text-sm font-mono font-bold tabular-nums text-left"
                      />
                    </div>
                    <div className="pt-2 border-t border-zinc-950/[0.08] dark:border-white/[0.08] space-y-0.5 text-[11px] font-mono tabular-nums text-zinc-500">
                      <p dir="ltr" className="text-right">
                        {formatCurrencyFromCents(cents, 'EGP', { rates: draftRates })} ·{' '}
                        {formatCurrencyFromCents(cents, 'SAR', { rates: draftRates })} ·{' '}
                        {formatCurrencyFromCents(cents, 'AED', { rates: draftRates })}
                      </p>
                      <p dir="ltr" className="text-right text-zinc-400">
                        100 pts ≈ {formatCurrencyFromCents(per100Cents, 'USD', { rates: draftRates })}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 2. Campaign Unit Costs & Task Reward Ratio */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 space-y-5">
              <div>
                <h4 className="font-display font-bold text-sm">
                  تسعير خدمات الحملات ومكافآت تنفيذ المهام
                </h4>
                <p className="text-xs text-zinc-500 mt-0.5">
                  يمكنك تعديل تكلفة الشراء لكل خدمة <strong>ومكافأة تنفيذ المهمة مباشرةً</strong> بالنقاط بشكل مستقل، أو استخدام شريط النسبة للتعبئة السريعة.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {(
                  [
                    {
                      id: 'views',
                      costLabel: 'تكلفة المشاهدة',
                      rewardLabel: 'ربح مهمة المشاهدة',
                      costKey: 'viewsCost' as const,
                      rewardKey: 'viewsReward' as const,
                    },
                    {
                      id: 'likes',
                      costLabel: 'تكلفة الإعجاب',
                      rewardLabel: 'ربح مهمة الإعجاب',
                      costKey: 'likesCost' as const,
                      rewardKey: 'likesReward' as const,
                    },
                    {
                      id: 'subs',
                      costLabel: 'تكلفة المشترك',
                      rewardLabel: 'ربح مهمة الاشتراك',
                      costKey: 'subsCost' as const,
                      rewardKey: 'subsReward' as const,
                    },
                  ] as const
                ).map((item) => {
                  const costVal = pricingDraft[item.costKey];
                  const rewardVal = pricingDraft[item.rewardKey];
                  const actualPct = costVal > 0 ? Math.round((rewardVal / costVal) * 100) : 0;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-zinc-950/[0.08] dark:border-white/[0.08] bg-zinc-50 dark:bg-[#18181D] p-3.5 space-y-3"
                    >
                      <div className="space-y-1">
                        <label
                          htmlFor={`svc-cost-${item.id}`}
                          className="block text-[11px] font-semibold text-zinc-500"
                        >
                          {item.costLabel} (يدفعها المعلن)
                        </label>
                        <input
                          id={`svc-cost-${item.id}`}
                          type="number"
                          min={1}
                          max={500}
                          value={costVal}
                          onChange={(e) => {
                            const nextCost = Math.max(1, parseInt(e.target.value || '1', 10));
                            setPricingDraft((prev) => ({
                              ...prev,
                              [item.costKey]: nextCost,
                              [item.rewardKey]: Math.min(prev[item.rewardKey], nextCost),
                            }));
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-zinc-950/[0.12] dark:border-white/[0.12] bg-white dark:bg-[#111114] text-sm font-mono font-bold tabular-nums"
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor={`svc-reward-${item.id}`}
                          className="block text-[11px] font-semibold text-emerald-600 dark:text-emerald-400"
                        >
                          {item.rewardLabel} (يكسبها المنفّذ)
                        </label>
                        <input
                          id={`svc-reward-${item.id}`}
                          type="number"
                          min={1}
                          max={costVal}
                          value={rewardVal}
                          onChange={(e) => {
                            const nextReward = Math.max(
                              1,
                              Math.min(costVal, parseInt(e.target.value || '1', 10)),
                            );
                            setPricingDraft((prev) => ({
                              ...prev,
                              [item.rewardKey]: nextReward,
                            }));
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-emerald-500/40 bg-white dark:bg-[#111114] text-sm font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400"
                        />
                      </div>

                      <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                        النسبة: {actualPct}% · الهامش: {Math.max(0, costVal - rewardVal)} نقطة
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2.5 pt-3 border-t border-zinc-950/[0.08] dark:border-white/[0.08]">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                  <label htmlFor="reward-ratio">
                    تعبئة سريعة لنسبة ربح المنفّذ ({pricingDraft.rewardRatioPercent}%)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setPricingDraft((prev) => ({
                        ...prev,
                        viewsReward: Math.max(
                          1,
                          Math.min(
                            prev.viewsCost,
                            Math.floor((prev.viewsCost * prev.rewardRatioPercent) / 100),
                          ),
                        ),
                        likesReward: Math.max(
                          1,
                          Math.min(
                            prev.likesCost,
                            Math.floor((prev.likesCost * prev.rewardRatioPercent) / 100),
                          ),
                        ),
                        subsReward: Math.max(
                          1,
                          Math.min(
                            prev.subsCost,
                            Math.floor((prev.subsCost * prev.rewardRatioPercent) / 100),
                          ),
                        ),
                      }))
                    }
                    className="px-3 py-1 rounded-lg bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-[11px] font-bold hover:opacity-90 whitespace-nowrap"
                  >
                    تطبيق {pricingDraft.rewardRatioPercent}% على المهام الثلاث
                  </button>
                </div>
                <input
                  id="reward-ratio"
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={pricingDraft.rewardRatioPercent}
                  onChange={(e) =>
                    setPricingDraft((prev) => ({
                      ...prev,
                      rewardRatioPercent: parseInt(e.target.value, 10),
                    }))
                  }
                  className="w-full accent-[#E50914]"
                />
              </div>

              {/* Live watch duration multiplier preview (+60% step per extra 20s) */}
              <div className="space-y-2 pt-3 border-t border-zinc-950/[0.08] dark:border-white/[0.08]">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold">
                    تسعير أضعاف وقت المشاهدة (+{WATCH_PRICE_STEP_PERCENT}% لكل ضعف)
                  </span>
                  <span className="text-[11px] text-zinc-500">
                    الحد الأدنى {WATCH_BASE_SECONDS} ثانية
                  </span>
                </div>
                <div className="overflow-x-auto rounded-xl border border-zinc-950/[0.08] dark:border-white/[0.08]">
                  <table className="w-full text-[11px] font-mono tabular-nums">
                    <thead className="bg-zinc-50 dark:bg-[#18181D] text-zinc-500">
                      <tr>
                        <th className="py-1.5 px-2.5 text-right font-sans font-bold">المضاعف</th>
                        <th className="py-1.5 px-2.5 text-center font-sans font-bold">مشاهدة (تكلفة / مكافأة)</th>
                        <th className="py-1.5 px-2.5 text-center font-sans font-bold">إعجاب ومشاهدة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-950/[0.07] dark:divide-white/[0.07]">
                      {[1, 2, 3, 4].map((m) => {
                        const secs = m * WATCH_BASE_SECONDS;
                        const vCost = calcScaledAmount(pricingDraft.viewsCost, 'views', secs);
                        const vRew = calcScaledAmount(pricingDraft.viewsReward, 'views', secs);
                        const lCost = calcScaledAmount(pricingDraft.likesCost, 'likes', secs);
                        const lRew = calcScaledAmount(pricingDraft.likesReward, 'likes', secs);
                        return (
                          <tr key={m}>
                            <td className="py-1.5 px-2.5 font-bold">
                              {m}× ({secs}ث)
                            </td>
                            <td className="py-1.5 px-2.5 text-center">
                              {vCost} / <span className="text-emerald-600 dark:text-emerald-400">+{vRew}</span>
                            </td>
                            <td className="py-1.5 px-2.5 text-center">
                              {lCost} / <span className="text-emerald-600 dark:text-emerald-400">+{lRew}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {/* 3. Currency Exchange Rates */}
            <section className="lg:col-span-5 bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 space-y-4">
              <div>
                <h4 className="font-display font-bold text-sm">
                  أسعار الصرف مقابل 1 دولار (USD)
                </h4>
                <p className="text-xs text-zinc-500 mt-0.5">
                  حدّث أسعار العملات في أي وقت لتظهر تلقائياً في صفحة الشحن.
                </p>
              </div>

              <div className="space-y-3">
                {(
                  [
                    { id: 'egp', label: 'الجنيه المصري (EGP)', key: 'egpRate' as const, min: 1, max: 500, step: 0.1 },
                    { id: 'sar', label: 'الريال السعودي (SAR)', key: 'sarRate' as const, min: 0.5, max: 50, step: 0.01 },
                    { id: 'aed', label: 'الدرهم الإماراتي (AED)', key: 'aedRate' as const, min: 0.5, max: 50, step: 0.0025 },
                  ] as const
                ).map((cur) => (
                  <div key={cur.id} className="space-y-1">
                    <label
                      htmlFor={`rate-${cur.id}`}
                      className="block text-xs font-semibold"
                    >
                      {cur.label}
                    </label>
                    <input
                      id={`rate-${cur.id}`}
                      type="number"
                      step={cur.step}
                      min={cur.min}
                      max={cur.max}
                      value={pricingDraft[cur.key]}
                      onChange={(e) =>
                        setPricingDraft((prev) => ({
                          ...prev,
                          [cur.key]: parseFloat(e.target.value || String(cur.min)),
                        }))
                      }
                      dir="ltr"
                      className="w-full px-3.5 py-2 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm font-mono font-bold tabular-nums text-left"
                    />
                  </div>
                ))}
              </div>
            </section>
          </div>
        </form>
      )}

      {/* TAB 3: Registered Members Directory & Ban Control */}
      {activeTab === 'users' && (
        <section className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl overflow-hidden">
          <div className="p-5 border-b border-zinc-950/[0.08] dark:border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-base">
                إدارة الأعضاء المسجلين ({formatNumber(totalUsersCount)} عضو)
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                عرض الرصيد والمهام، شحن أو خصم مباشر، أو حظر المخالفين مع ذكر السبب
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute right-3 top-2.5" />
                <input
                  type="search"
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  placeholder="ابحث بالاسم أو البريد أو UID..."
                  className="w-60 pr-9 pl-3 py-2 rounded-xl border border-zinc-950/[0.08] dark:border-white/[0.08] bg-zinc-50 dark:bg-[#18181D] text-xs"
                />
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-[#18181D] border border-zinc-950/[0.08] dark:border-white/[0.08]">
                {(
                  [
                    { id: 'all', label: 'الكل' },
                    { id: 'active', label: 'نشط' },
                    { id: 'banned', label: 'محظور' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setUserStatusFilter(opt.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                      userStatusFilter === opt.id
                        ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredUsers.length === 0 ? (
            <p className="p-8 text-center text-sm text-zinc-500">
              لا يوجد أعضاء مطابقون لخيارات البحث.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-950/[0.08] dark:border-white/[0.08] text-xs text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-[#141418]">
                    <th className="py-3 px-4 text-right font-semibold">العضو</th>
                    <th className="py-3 px-4 text-right font-semibold">الرصيد</th>
                    <th className="py-3 px-4 text-right font-semibold">المهام المنجزة</th>
                    <th className="py-3 px-4 text-right font-semibold">الحالة</th>
                    <th className="py-3 px-4 text-center font-semibold">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-950/[0.07] dark:divide-white/[0.07]">
                  {filteredUsers.map((u) => {
                    const isSelf = u.uid === profile.uid;
                    const isBanned = u.banned === true;
                    return (
                      <tr key={u.uid} className={isBanned ? 'bg-red-500/[0.04]' : ''}>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3 min-w-[200px]">
                            {u.photoURL ? (
                              <img
                                src={u.photoURL}
                                alt={u.displayName}
                                referrerPolicy="no-referrer"
                                className="w-8 h-8 rounded-full object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-zinc-900 dark:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-bold flex items-center justify-center shrink-0">
                                {(u.displayName?.charAt(0) || 'ع').toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-bold truncate">
                                {u.displayName}{' '}
                                {isSelf && (
                                  <span className="text-[11px] font-semibold text-[#E50914]">
                                    (المشرف)
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-zinc-500 font-mono truncate" dir="ltr">
                                {u.email}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold tabular-nums whitespace-nowrap text-amber-600 dark:text-amber-400">
                          {formatNumber(u.credits)}
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap">
                          {formatNumber(u.totalTasksCompleted)}
                        </td>
                        <td className="py-3.5 px-4">
                          {isBanned ? (
                            <div>
                              <span className="text-xs font-bold text-red-600 dark:text-red-400">
                                محظور
                              </span>
                              {u.banReason && (
                                <p className="text-[11px] text-zinc-500 truncate max-w-[180px]">
                                  {u.banReason}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                              نشط
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setCreditTarget(u);
                                setCreditDeltaInput(250);
                                setCreditReasonInput('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-950/[0.12] dark:border-white/[0.12] hover:border-amber-500 text-xs font-bold"
                            >
                              <Coins className="w-3.5 h-3.5 text-amber-500" />
                              <span>شحن/خصم</span>
                            </button>

                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => {
                                  setBanTarget(u);
                                  setBanReason(u.banReason ?? '');
                                }}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                                  isBanned
                                    ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10'
                                    : 'border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10'
                                }`}
                              >
                                {isBanned ? (
                                  <>
                                    <UserCheck className="w-3.5 h-3.5" />
                                    <span>رفع الحظر</span>
                                  </>
                                ) : (
                                  <>
                                    <Ban className="w-3.5 h-3.5" />
                                    <span>حظر</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 4: Campaign Cancellation & Credit Refund Requests */}
      {activeTab === 'cancellations' && (
        <section className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl overflow-hidden">
          <div className="p-5 border-b border-zinc-950/[0.08] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-base">
                طلبات إلغاء الحملات ورد النقاط ({formatNumber(filteredCancellations.length)})
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                عند القبول تُحذف الحملة وتُرد النقاط المتبقية تلقائياً لحساب صاحب الحملة في عملية ذرية آمنة
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-[#18181D] border border-zinc-950/[0.08] dark:border-white/[0.08]">
              {(
                [
                  { id: 'pending', label: 'معلقة' },
                  { id: 'approved', label: 'مقبولة' },
                  { id: 'rejected', label: 'مرفوضة' },
                  { id: 'all', label: 'الكل' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCancelFilter(opt.id)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                    cancelFilter === opt.id
                      ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {filteredCancellations.length === 0 ? (
            <p className="p-8 text-center text-sm text-zinc-500">
              لا توجد طلبات إلغاء ضمن هذا التصنيف.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-950/[0.08] dark:border-white/[0.08] text-xs text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-[#141418]">
                    <th className="py-3 px-4 text-right font-semibold">الحملة والعضو</th>
                    <th className="py-3 px-4 text-right font-semibold">التقدم</th>
                    <th className="py-3 px-4 text-right font-semibold">المبلغ المسترد</th>
                    <th className="py-3 px-4 text-right font-semibold">سبب الإلغاء</th>
                    <th className="py-3 px-4 text-right font-semibold">الحالة / رد الإدارة</th>
                    <th className="py-3 px-4 text-center font-semibold">الإجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-950/[0.07] dark:divide-white/[0.07]">
                  {filteredCancellations.map((req) => {
                    const busy = busyKey === `canc_${req.id}`;
                    return (
                      <tr key={req.id}>
                        <td className="py-3.5 px-4 max-w-xs">
                          <p className="font-bold truncate">{req.campaignTitle}</p>
                          <p className="text-xs text-zinc-500">
                            {req.ownerName} · {SERVICE_LABELS[req.type]}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs tabular-nums whitespace-nowrap">
                          {req.current} / {req.target}
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold tabular-nums whitespace-nowrap text-emerald-600 dark:text-emerald-400">
                          +{formatNumber(req.refundAmount)} نقطة
                        </td>
                        <td className="py-3.5 px-4 text-xs text-zinc-600 dark:text-zinc-400 max-w-[200px]">
                          {req.reason || '—'}
                        </td>
                        <td className="py-3.5 px-4 min-w-[180px]">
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
                          {req.status === 'pending' ? (
                            <input
                              type="text"
                              maxLength={BLUEPRINT_LIMITS.adminNoteMax}
                              value={cancelNoteMap[req.id] ?? ''}
                              onChange={(e) =>
                                setCancelNoteMap((prev) => ({
                                  ...prev,
                                  [req.id]: e.target.value,
                                }))
                              }
                              placeholder="ملاحظة اختيارية..."
                              className="mt-1.5 w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#18181D] text-xs"
                            />
                          ) : (
                            req.adminNote && (
                              <p className="text-[11px] text-zinc-500 mt-0.5 truncate max-w-[180px]">
                                {req.adminNote}
                              </p>
                            )
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          {req.status === 'pending' ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleApproveCancel(req)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>قبول ورد</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleRejectCancel(req)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-bold disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>رفض</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-zinc-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 5: Daily Bonus Gift Offers */}
      {activeTab === 'daily-offer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={(e) => void handleSaveDailyOffer(e)}
            className="lg:col-span-7 bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 space-y-5"
          >
            <div>
              <h3 className="font-display font-bold text-lg">
                إدارة عروض الهدايا اليومية
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                تحكم في قيمة المكافأة اليومية الأساسية أو فعّل عرضاً خاصاً مؤقتاً لزيادة تفاعل الأعضاء.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="bonus-base" className="block text-xs font-semibold">
                  المكافأة الأساسية (نقطة)
                </label>
                <input
                  id="bonus-base"
                  type="number"
                  min={10}
                  max={500}
                  value={baseAmount}
                  onChange={(e) =>
                    setBaseAmount(parseInt(e.target.value || '10', 10))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm font-mono font-bold tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="bonus-offer" className="block text-xs font-semibold">
                  قيمة العرض الخاص (نقطة)
                </label>
                <input
                  id="bonus-offer"
                  type="number"
                  min={10}
                  max={500}
                  value={offerAmount}
                  onChange={(e) =>
                    setOfferAmount(parseInt(e.target.value || '10', 10))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm font-mono font-bold tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="bonus-title" className="block text-xs font-semibold">
                عنوان العرض الترويجي
              </label>
              <input
                id="bonus-title"
                type="text"
                maxLength={BLUEPRINT_LIMITS.offerTitleMax}
                value={offerTitle}
                onChange={(e) => setOfferTitle(e.target.value)}
                placeholder="مثال: عرض نهاية الأسبوع — مضاعفة الهدية اليومية!"
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="space-y-1.5">
                <label htmlFor="bonus-expires" className="block text-xs font-semibold">
                  تاريخ انتهاء العرض (اختياري)
                </label>
                <input
                  id="bonus-expires"
                  type="date"
                  min={todayKey}
                  value={offerExpiresDate}
                  onChange={(e) => setOfferExpiresDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm font-mono"
                />
              </div>

              <label className="flex items-center gap-3 pt-4 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={offerActive}
                  onChange={(e) => setOfferActive(e.target.checked)}
                  className="w-4 h-4 accent-[#E50914] rounded"
                />
                <span className="text-sm font-bold">
                  تفعيل العرض الخاص الآن
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={savingOffer}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[#E50914] hover:bg-[#C40812] text-white text-sm font-bold disabled:opacity-50"
            >
              <Gift className="w-4 h-4" />
              <span>{savingOffer ? 'جارٍ الحفظ...' : 'حفظ وتطبيق العرض'}</span>
            </button>
          </form>

          {/* Live member preview */}
          <aside className="lg:col-span-5 bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 space-y-4">
            <p className="text-xs font-bold text-zinc-500 dark:text-zinc-400">
              معاينة كما تظهر للأعضاء
            </p>
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-bold text-base">
                  المكافأة اليومية المجانية
                </span>
                {previewBonus.isOfferActive && (
                  <span className="text-xs font-bold text-[#E50914]">
                    عرض خاص نشط
                  </span>
                )}
              </div>
              {previewBonus.isOfferActive && previewBonus.offerTitle && (
                <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                  {previewBonus.offerTitle}
                </p>
              )}
              <p className="text-sm text-zinc-700 dark:text-zinc-300">
                سيستلم العضو{' '}
                <span className="font-mono font-extrabold text-amber-600 dark:text-amber-400">
                  {formatNumber(previewBonus.amount)}
                </span>{' '}
                نقطة عند الضغط على زر الاستلام اليوم.
              </p>
              {previewBonus.isOfferActive && previewBonus.expiresDate && (
                <p className="text-[11px] font-mono text-zinc-500">
                  ينتهي العرض بتاريخ: {previewBonus.expiresDate}
                </p>
              )}
            </div>
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              تتحقق قواعد قاعدة البيانات تلقائياً من القيمة الفعلية للمكافأة عند الاستلام لمنع أي تلاعب.
            </p>
          </aside>
        </div>
      )}

      {/* TAB 6: Multi-Use Promo Codes & Single-Use Voucher Codes */}
      {activeTab === 'codes' && (
        <div className="space-y-6">
          {/* Multi-use promo codes */}
          <section className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 space-y-5">
            <div>
              <h3 className="font-display font-bold text-base">
                إنشاء برومو كود تشجيعي (متعدد الاستخدام)
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                يمكن لعدة أعضاء تفعيله — مرة واحدة فقط لكل عضو — مع تحديد حد أقصى للاستخدام وتاريخ انتهاء.
              </p>
            </div>

            <form
              onSubmit={(e) => void handleCreatePromo(e)}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
            >
              <div className="lg:col-span-2 space-y-1.5">
                <label htmlFor="promo-code" className="block text-xs font-semibold">
                  الكود
                </label>
                <input
                  id="promo-code"
                  type="text"
                  required
                  minLength={BLUEPRINT_LIMITS.promoMin}
                  maxLength={BLUEPRINT_LIMITS.promoMax}
                  value={promoCodeInput}
                  onChange={(e) =>
                    setPromoCodeInput(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                    )
                  }
                  placeholder="WELCOME2027"
                  dir="ltr"
                  className="w-full px-3 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm font-mono font-bold"
                />
              </div>

              <div className="lg:col-span-3 space-y-1.5">
                <label htmlFor="promo-label" className="block text-xs font-semibold">
                  وصف العرض
                </label>
                <input
                  id="promo-label"
                  type="text"
                  maxLength={120}
                  value={promoLabelInput}
                  onChange={(e) => setPromoLabelInput(e.target.value)}
                  placeholder="هدية افتتاح الحملة الجديدة"
                  className="w-full px-3 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm"
                />
              </div>

              <div className="lg:col-span-2 space-y-1.5">
                <label htmlFor="promo-credits" className="block text-xs font-semibold">
                  النقاط لكل عضو
                </label>
                <input
                  id="promo-credits"
                  type="number"
                  min={10}
                  max={10000}
                  value={promoCreditsInput}
                  onChange={(e) =>
                    setPromoCreditsInput(parseInt(e.target.value || '10', 10))
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm font-mono font-bold tabular-nums"
                />
              </div>

              <div className="lg:col-span-1 space-y-1.5">
                <label htmlFor="promo-max" className="block text-xs font-semibold">
                  العدد
                </label>
                <input
                  id="promo-max"
                  type="number"
                  min={1}
                  max={10000}
                  value={promoMaxUsesInput}
                  onChange={(e) =>
                    setPromoMaxUsesInput(parseInt(e.target.value || '1', 10))
                  }
                  className="w-full px-2.5 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm font-mono font-bold tabular-nums"
                />
              </div>

              <div className="lg:col-span-2 space-y-1.5">
                <label htmlFor="promo-exp" className="block text-xs font-semibold">
                  الانتهاء (اختياري)
                </label>
                <input
                  id="promo-exp"
                  type="date"
                  min={todayKey}
                  value={promoExpiresInput}
                  onChange={(e) => setPromoExpiresInput(e.target.value)}
                  className="w-full px-2.5 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-xs font-mono"
                />
              </div>

              <div className="lg:col-span-2">
                <button
                  type="submit"
                  disabled={creatingPromo}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-[#E50914] hover:bg-[#C40812] text-white text-sm font-bold disabled:opacity-50 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{creatingPromo ? '...' : 'إنشاء كود'}</span>
                </button>
              </div>
            </form>

            {promoCodes.length > 0 && (
              <div className="overflow-x-auto pt-2 border-t border-zinc-950/[0.08] dark:border-white/[0.08]">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-zinc-500 dark:text-zinc-400">
                      <th className="py-2 px-3 text-right font-semibold">الكود والوصف</th>
                      <th className="py-2 px-3 text-right font-semibold">النقاط</th>
                      <th className="py-2 px-3 text-right font-semibold">الاستخدام</th>
                      <th className="py-2 px-3 text-right font-semibold">الانتهاء</th>
                      <th className="py-2 px-3 text-right font-semibold">الحالة</th>
                      <th className="py-2 px-3 text-center font-semibold">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-950/[0.07] dark:divide-white/[0.07]">
                    {promoCodes.map((p) => {
                      const busy = busyKey === `promo_${p.code}`;
                      const expired = Boolean(p.expiresDate && p.expiresDate < todayKey);
                      return (
                        <tr key={p.code}>
                          <td className="py-2.5 px-3">
                            <p className="font-mono font-bold" dir="ltr">
                              {p.code}
                            </p>
                            <p className="text-[11px] text-zinc-500">{p.label}</p>
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold tabular-nums text-amber-600 dark:text-amber-400">
                            +{formatNumber(p.credits)}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs tabular-nums">
                            {p.usedCount} / {p.maxUses}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-zinc-500">
                            {p.expiresDate || 'مفتوح'}
                          </td>
                          <td className="py-2.5 px-3 text-xs font-bold">
                            {expired ? (
                              <span className="text-zinc-500">منتهي</span>
                            ) : p.usedCount >= p.maxUses ? (
                              <span className="text-amber-600">مكتمل</span>
                            ) : p.active ? (
                              <span className="text-emerald-600 dark:text-emerald-400">
                                نشط
                              </span>
                            ) : (
                              <span className="text-red-600 dark:text-red-400">
                                متوقف
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            {confirmDeletePromo === p.code ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleDeletePromo(p.code)}
                                  className="px-2 py-1 rounded-lg bg-red-600 text-white text-xs font-bold"
                                >
                                  حذف
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeletePromo(null)}
                                  className="px-2 py-1 rounded-lg border border-zinc-950/[0.12] dark:border-white/[0.12] text-xs"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleCopy(p.code, 'تم نسخ البرومو كود.')}
                                  className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:border-zinc-400"
                                  aria-label="نسخ الكود"
                                >
                                  {copiedValue === p.code ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleTogglePromo(p)}
                                  title={p.active ? 'إيقاف' : 'تفعيل'}
                                  className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:border-amber-500"
                                >
                                  {p.active ? (
                                    <Pause className="w-3.5 h-3.5" />
                                  ) : (
                                    <Play className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setConfirmDeletePromo(p.code)}
                                  aria-label="حذف البرومو كود"
                                  className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:border-red-500 hover:text-red-500"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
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
          </section>

          {/* Single-use voucher codes */}
          <section className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 space-y-5">
            <div>
              <h3 className="font-display font-bold text-base">
                قسائم شحن فورية (استخدام واحد فقط)
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                مناسبة لبيع الأكواد المسبقة الدفع مباشرة للعملاء.
              </p>
            </div>

            <form
              onSubmit={(e) => void handleCreateVoucher(e)}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
            >
              <div className="space-y-1.5">
                <label htmlFor="admin-voucher-credits" className="block text-xs font-semibold">
                  قيمة القسيمة (نقطة)
                </label>
                <input
                  id="admin-voucher-credits"
                  type="number"
                  min={50}
                  max={50000}
                  value={voucherCredits}
                  onChange={(e) =>
                    setVoucherCredits(parseInt(e.target.value || '50', 10))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm font-mono font-bold tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="admin-voucher-code" className="block text-xs font-semibold">
                  كود مخصص (اختياري)
                </label>
                <input
                  id="admin-voucher-code"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.voucherMax}
                  value={voucherCustomCode}
                  onChange={(e) =>
                    setVoucherCustomCode(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                    )
                  }
                  placeholder="توليد تلقائي"
                  dir="ltr"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={creatingVoucher}
                className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 text-white text-sm font-bold disabled:opacity-50"
              >
                <Ticket className="w-4 h-4" />
                <span>{creatingVoucher ? 'جارٍ التوليد...' : 'توليد قسيمة جديدة'}</span>
              </button>
            </form>

            {vouchers.length > 0 && (
              <div className="overflow-x-auto pt-2 border-t border-zinc-950/[0.08] dark:border-white/[0.08]">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-zinc-500 dark:text-zinc-400">
                      <th className="py-2 px-3 text-right font-semibold">الكود</th>
                      <th className="py-2 px-3 text-right font-semibold">النقاط</th>
                      <th className="py-2 px-3 text-right font-semibold">الحالة</th>
                      <th className="py-2 px-3 text-center font-semibold">نسخ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-950/[0.07] dark:divide-white/[0.07]">
                    {vouchers.slice(0, 30).map((v) => (
                      <tr key={v.code}>
                        <td className="py-2.5 px-3 font-mono font-bold" dir="ltr">
                          {v.code}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums">
                          {formatNumber(v.credits)}
                        </td>
                        <td className="py-2.5 px-3 text-xs font-semibold">
                          {v.used ? (
                            <span className="text-zinc-500">مستخدم ({v.usedDate})</span>
                          ) : (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              متاح
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => void handleCopy(v.code, 'تم نسخ كود القسيمة.')}
                            className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:border-zinc-400"
                            aria-label="نسخ الكود"
                          >
                            {copiedValue === v.code ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* =======================================================
          TAB: Delegated Staff & Permissions (Super Admin Only)
         ======================================================= */}
      {activeTab === 'staff' && isSuperAdmin && (
        <AdminStaffTab
          adminProfile={profile}
          users={users}
          staffMembers={staffMembers}
          onRefresh={loadAllAdminData}
          onNotify={onNotify}
        />
      )}

      {/* Proof Lightbox Modal */}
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
                <p className="text-xs text-zinc-500 font-mono truncate" dir="ltr">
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-bold"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>تحميل الصورة</span>
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Ban / Unban Modal */}
      {banTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="إدارة حظر العضو"
          onClick={() => setBanTarget(null)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => void handleConfirmBan(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="w-5 h-5 text-red-500 shrink-0" />
                <h3 className="font-display font-bold text-base">
                  {banTarget.banned ? 'رفع الحظر عن العضو' : 'حظر عضو مخالف'}
                </h3>
              </div>
              <button
                type="button"
                aria-label="إغلاق"
                onClick={() => setBanTarget(null)}
                className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {banTarget.banned
                ? `هل تريد إعادة تفعيل حساب "${banTarget.displayName}" والسماح له باستخدام المنصة مجدداً؟`
                : `سيتم منع "${banTarget.displayName}" من تنفيذ المهام أو إنشاء الحملات أو طلب الشحن فور الحظر.`}
            </p>

            {!banTarget.banned && (
              <div className="space-y-1.5">
                <label htmlFor="ban-reason-input" className="block text-xs font-semibold">
                  سبب الحظر (يظهر للعضو)
                </label>
                <textarea
                  id="ban-reason-input"
                  rows={2}
                  maxLength={BLUEPRINT_LIMITS.banReasonMax}
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  placeholder="مثال: تكرار إلغاء الاشتراكات أو رفع إيصالات وهمية..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBanTarget(null)}
                className="px-4 py-2 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busyKey === `ban_${banTarget.uid}`}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold disabled:opacity-50 ${
                  banTarget.banned
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {banTarget.banned ? 'تأكيد رفع الحظر' : 'تأكيد الحظر'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Credit Adjust Modal */}
      {creditTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تعديل رصيد العضو"
          onClick={() => setCreditTarget(null)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => void handleConfirmQuickCredit(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-display font-bold text-base">
                شحن / خصم نقاط — {creditTarget.displayName}
              </h3>
              <button
                type="button"
                aria-label="إغلاق"
                onClick={() => setCreditTarget(null)}
                className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-500 font-mono tabular-nums">
              الرصيد الحالي: {formatNumber(creditTarget.credits)} نقطة
            </p>

            <div className="space-y-1.5">
              <label htmlFor="quick-credit-delta" className="block text-xs font-semibold">
                القيمة (موجب للشحن / سالب للخصم)
              </label>
              <input
                id="quick-credit-delta"
                type="number"
                min={-50000}
                max={50000}
                value={creditDeltaInput}
                onChange={(e) =>
                  setCreditDeltaInput(parseInt(e.target.value || '0', 10))
                }
                dir="ltr"
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm font-mono font-bold tabular-nums text-left"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="quick-credit-reason" className="block text-xs font-semibold">
                السبب
              </label>
              <input
                id="quick-credit-reason"
                type="text"
                maxLength={120}
                value={creditReasonInput}
                onChange={(e) => setCreditReasonInput(e.target.value)}
                placeholder="مكافأة، شحن يدوي، أو تسوية..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreditTarget(null)}
                className="px-4 py-2 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busyKey === `user_${creditTarget.uid}`}
                className="px-4 py-2 rounded-xl bg-[#E50914] hover:bg-[#C40812] text-white text-xs font-bold disabled:opacity-50"
              >
                حفظ التعديل
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
