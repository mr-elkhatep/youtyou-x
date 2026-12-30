import type { Timestamp } from 'firebase/firestore';

export type CampaignType = 'views' | 'likes' | 'subs';
export type CampaignStatus = 'active' | 'paused' | 'completed';

export type TransactionKind =
  | 'welcome'
  | 'earn_view'
  | 'earn_like'
  | 'earn_sub'
  | 'campaign_spend'
  | 'campaign_refund'
  | 'daily_bonus'
  | 'referral'
  | 'credit_purchase'
  | 'voucher_redeem'
  | 'promo_redeem'
  | 'admin_adjustment';

export type AppSection =
  | 'dashboard'
  | 'earn'
  | 'buy-credits'
  | 'add-campaign'
  | 'my-campaigns'
  | 'referrals'
  | 'admin';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  credits: number;
  totalTasksCompleted: number;
  referralCode: string;
  referralsCount: number;
  referralEarnings: number;
  lastDailyBonusDate: string;
  lastActionCampaignId: string;
  banned?: boolean;
  banReason?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Campaign {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  url: string;
  youtubeId: string;
  type: CampaignType;
  reward: number;
  costPerUnit: number;
  watchSeconds?: number;
  target: number;
  current: number;
  totalCost: number;
  status: CampaignStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface StarterCompletion {
  ownerId: string;
  taskId: string;
  type: CampaignType;
  reward: number;
  completedAt?: Timestamp | null;
}

export interface DailyStat {
  ownerId: string;
  dateKey: string;
  creditsEarned: number;
  tasksCompleted: number;
  updatedAt?: Timestamp | null;
}

export interface CreditTransaction {
  id: string;
  ownerId: string;
  amount: number;
  kind: TransactionKind;
  label: string;
  createdAt?: Timestamp | null;
}

export interface StarterTask {
  id: string;
  title: string;
  channel: string;
  type: CampaignType;
  reward: number;
  durationSeconds: number;
  youtubeId: string;
  url: string;
  description: string;
  accentFrom: string;
  accentTo: string;
  subscribersLabel?: string;
}

export const SERVICE_COSTS: Record<CampaignType, number> = {
  views: 15,
  likes: 10,
  subs: 25,
};

// Task earners receive 70% of the campaign unit purchase cost (floored to whole credits)
export const TASK_REWARD_RATIO = 0.7;

export const SERVICE_REWARDS: Record<CampaignType, number> = {
  views: Math.floor(SERVICE_COSTS.views * TASK_REWARD_RATIO), // 10
  likes: Math.floor(SERVICE_COSTS.likes * TASK_REWARD_RATIO), // 7
  subs: Math.floor(SERVICE_COSTS.subs * TASK_REWARD_RATIO), // 17
};

export const DAILY_BONUS_AMOUNT = 50;
export const WELCOME_BONUS_AMOUNT = 100;
export const REFERRAL_JOIN_BONUS = 100;
export const REFERRAL_OWNER_BONUS = 100;

// Watch duration multiplier rules for views & watch+like tasks
export const WATCH_BASE_SECONDS = 20;
export const WATCH_MIN_MULTIPLIER = 1;
export const WATCH_MAX_MULTIPLIER = 10;
export const WATCH_PRICE_STEP_PERCENT = 60;
export const WATCH_MULTIPLIER_PRESETS = [1, 2, 3, 4, 5, 6, 8, 10] as const;

export function supportsWatchDuration(type: CampaignType): boolean {
  return type === 'views' || type === 'likes';
}

export function normalizeWatchMultiplier(multiplier: number): number {
  if (!Number.isFinite(multiplier)) return WATCH_MIN_MULTIPLIER;
  return Math.min(
    WATCH_MAX_MULTIPLIER,
    Math.max(WATCH_MIN_MULTIPLIER, Math.round(multiplier)),
  );
}

export function multiplierToWatchSeconds(
  type: CampaignType,
  multiplier: number,
): number {
  if (!supportsWatchDuration(type)) return 0;
  return normalizeWatchMultiplier(multiplier) * WATCH_BASE_SECONDS;
}

export function getCampaignWatchSeconds(
  type: CampaignType,
  watchSeconds?: number,
): number {
  if (!supportsWatchDuration(type)) return 0;
  if (
    typeof watchSeconds === 'number' &&
    Number.isFinite(watchSeconds) &&
    watchSeconds >= WATCH_BASE_SECONDS
  ) {
    const m = normalizeWatchMultiplier(watchSeconds / WATCH_BASE_SECONDS);
    return m * WATCH_BASE_SECONDS;
  }
  return WATCH_BASE_SECONDS;
}

export function getWatchMultiplier(
  type: CampaignType,
  watchSeconds?: number,
): number {
  if (!supportsWatchDuration(type)) return 1;
  return getCampaignWatchSeconds(type, watchSeconds) / WATCH_BASE_SECONDS;
}

export function calcWatchSurchargePercent(multiplier: number): number {
  const m = normalizeWatchMultiplier(multiplier);
  return (m - 1) * WATCH_PRICE_STEP_PERCENT;
}

// Exact integer half-up math mirrored verbatim in firestore.rules
export function calcScaledAmount(
  baseAmount: number,
  type: CampaignType,
  watchSeconds?: number,
): number {
  if (!supportsWatchDuration(type)) return baseAmount;
  const m = getWatchMultiplier(type, watchSeconds);
  return Math.floor((baseAmount * (10 + 6 * (m - 1)) + 5) / 10);
}

export function formatWatchDurationLabel(seconds: number): string {
  if (seconds <= 0) return '';
  if (seconds < 60) return `${seconds} ثانية`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  if (rem === 0) return mins === 1 ? 'دقيقة واحدة' : `${mins} دقائق`;
  return `${mins} د ${rem} ث`;
}

export const SERVICE_LABELS: Record<CampaignType, string> = {
  views: 'مشاهدات',
  likes: 'إعجابات',
  subs: 'مشتركين',
};

export const SERVICE_UNIT_LABELS: Record<CampaignType, string> = {
  views: 'مشاهدة',
  likes: 'إعجاب',
  subs: 'مشترك',
};

export const STATUS_LABELS: Record<CampaignStatus, string> = {
  active: 'نشطة',
  paused: 'موقوفة',
  completed: 'مكتملة',
};

// Synchronized verbatim with firebase-blueprint.json
export const BLUEPRINT_LIMITS = {
  displayNameMax: 100,
  emailMax: 200,
  photoURLMax: 500,
  campaignTitleMin: 3,
  campaignTitleMax: 120,
  campaignUrlMin: 10,
  campaignUrlMax: 300,
  youtubeIdMax: 40,
  campaignTargetMin: 1,
  campaignTargetMax: 500,
  transactionLabelMax: 160,
  rechargeSenderMin: 3,
  rechargeSenderMax: 120,
  rechargeRefMin: 3,
  rechargeRefMax: 120,
  rechargeNoteMax: 300,
  adminNoteMax: 240,
  voucherMin: 6,
  voucherMax: 32,
  voucherPattern: /^[A-Z0-9]+$/,
  promoMin: 4,
  promoMax: 32,
  promoPattern: /^[A-Z0-9]+$/,
  banReasonMax: 240,
  cancelReasonMax: 300,
  offerTitleMax: 100,
  proofMaxDataUrlLen: 220000,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  urlPattern: /^https:\/\/.*/,
} as const;

export const ADMIN_EMAIL = 'm0n0.2025111@gmail.com';

export type CreditPackageId = 'starter' | 'growth' | 'pro' | 'scale';
export type PaymentMethod =
  | 'vodafone_cash'
  | 'instapay'
  | 'bank_transfer'
  | 'paypal';
export type RechargeStatus = 'pending' | 'approved' | 'rejected';

export interface CreditPackage {
  id: CreditPackageId;
  name: string;
  credits: number;
  priceCents: number;
  priceLabel: string;
  approxLocalLabel: string;
  savingsLabel?: string;
  recommended?: boolean;
  description: string;
}

export const CREDIT_PACKAGES: CreditPackage[] = [
  {
    id: 'starter',
    name: 'باقة البداية',
    credits: 500,
    priceCents: 499,
    priceLabel: '$4.99',
    approxLocalLabel: '≈ 268 ج.م · 18.71 ر.س · 18.33 د.إ',
    description: 'تكفي لحوالي 33 مشاهدة أو 50 إعجاباً أو 20 مشتركاً.',
  },
  {
    id: 'growth',
    name: 'باقة النمو',
    credits: 1500,
    priceCents: 1199,
    priceLabel: '$11.99',
    approxLocalLabel: '≈ 645 ج.م · 44.96 ر.س · 44.03 د.إ',
    savingsLabel: 'وفر 20%',
    recommended: true,
    description: 'تكفي لحوالي 100 مشاهدة أو 150 إعجاباً أو 60 مشتركاً.',
  },
  {
    id: 'pro',
    name: 'باقة الاحتراف',
    credits: 3500,
    priceCents: 2499,
    priceLabel: '$24.99',
    approxLocalLabel: '≈ 1,344 ج.م · 93.71 ر.س · 91.78 د.إ',
    savingsLabel: 'وفر 28%',
    description: 'تكفي لحوالي 233 مشاهدة أو 350 إعجاباً أو 140 مشتركاً.',
  },
  {
    id: 'scale',
    name: 'باقة القنوات الكبرى',
    credits: 10000,
    priceCents: 5999,
    priceLabel: '$59.99',
    approxLocalLabel: '≈ 3,227 ج.م · 224.96 ر.س · 220.31 د.إ',
    savingsLabel: 'وفر 40%',
    description: 'تكفي لحوالي 666 مشاهدة أو 1,000 إعجاب أو 400 مشترك.',
  },
];

export interface PaymentMethodInfo {
  id: PaymentMethod;
  label: string;
  accountLabel: string;
  accountValue?: string;
  paymentLink?: string;
  paymentLinkLabel?: string;
  providerBadge?: string;
  accountPlaceholderHint: string;
  instructions: string;
  senderFieldLabel: string;
  senderPlaceholder: string;
}

export const PAYMENT_METHODS: PaymentMethodInfo[] = [
  {
    id: 'vodafone_cash',
    label: 'فودافون كاش',
    accountLabel: 'رقم محفظة فودافون كاش',
    accountValue: '01029273880',
    accountPlaceholderHint: 'أرسل التحويل إلى الرقم 01029273880',
    instructions:
      'حوّل قيمة الباقة إلى رقم فودافون كاش الموضح أعلاه، ثم أدخل الرقم المحوّل منه ورقم العملية وأرفق صورة التحويل لتأكيد الشحن فوراً.',
    senderFieldLabel: 'رقم الهاتف المحوّل منه',
    senderPlaceholder: '010XXXXXXXX',
  },
  {
    id: 'instapay',
    label: 'إنستاباي (InstaPay)',
    accountLabel: 'عنوان إنستاباي',
    accountValue: 'max10@instapay',
    paymentLink: 'https://ipn.eg/S/max10/instapay/9SW4K4',
    paymentLinkLabel: 'اضغط هنا لإرسال النقود عبر InstaPay',
    providerBadge: 'Powered by InstaPay',
    accountPlaceholderHint: 'حوّل عبر InstaPay إلى max10@instapay',
    instructions:
      'اضغط رابط الدفع المباشر أو حوّل إلى max10@instapay عبر تطبيق إنستاباي، ثم أدخل عنوان حسابك ورقم المرجع وأرفق صورة التحويل.',
    senderFieldLabel: 'عنوان IPA أو رقم هاتفك',
    senderPlaceholder: 'name@instapay',
  },
  {
    id: 'bank_transfer',
    label: 'تحويل بنكي',
    accountLabel: 'الحساب البنكي',
    accountPlaceholderHint: 'التحويل البنكي المحلي أو الدولي (IBAN)',
    instructions:
      'قم بالتحويل إلى الحساب البنكي المعتمد، ثم أدخل اسم المرسل ورقم الحوالة وأرفق صورة الإيصال للمراجعة.',
    senderFieldLabel: 'اسم المحوّل أو آخر 4 أرقام',
    senderPlaceholder: 'الاسم كما يظهر في الإيصال',
  },
  {
    id: 'paypal',
    label: 'PayPal',
    accountLabel: 'حساب PayPal',
    accountPlaceholderHint: 'الدفع السريع عبر PayPal',
    instructions:
      'أرسل المبلغ عبر PayPal ثم أدخل بريدك الإلكتروني في PayPal ورقم المعاملة (Transaction ID) وأرفق صورة التحويل.',
    senderFieldLabel: 'بريد PayPal الإلكتروني',
    senderPlaceholder: 'you@example.com',
  },
];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  vodafone_cash: 'فودافون كاش',
  instapay: 'إنستاباي',
  bank_transfer: 'تحويل بنكي',
  paypal: 'PayPal',
};

export const RECHARGE_STATUS_LABELS: Record<RechargeStatus, string> = {
  pending: 'قيد المراجعة',
  approved: 'مقبول',
  rejected: 'مرفوض',
};

export interface RechargeRequest {
  id: string;
  ownerId: string;
  ownerName: string;
  packageId: CreditPackageId;
  credits: number;
  priceCents: number;
  paymentMethod: PaymentMethod;
  senderReference: string;
  transferRef: string;
  note: string;
  status: RechargeStatus;
  adminNote: string;
  hasProof?: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface RechargeProof {
  ownerId: string;
  requestId: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataUrl: string;
  sizeBytes: number;
  createdAt?: Timestamp | null;
}

export interface VoucherCode {
  code: string;
  credits: number;
  createdBy: string;
  used: boolean;
  usedBy: string;
  usedDate: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CancellationRequest {
  id: string;
  campaignId: string;
  campaignTitle: string;
  ownerId: string;
  ownerName: string;
  type: CampaignType;
  current: number;
  target: number;
  costPerUnit: number;
  refundAmount: number;
  reason: string;
  status: RechargeStatus;
  adminNote: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface DailyBonusConfig {
  baseAmount: number;
  offerAmount: number;
  offerTitle: string;
  active: boolean;
  expiresDate: string;
  updatedBy: string;
  updatedAt?: Timestamp | null;
}

export interface PromoCode {
  code: string;
  label: string;
  credits: number;
  maxUses: number;
  usedCount: number;
  active: boolean;
  expiresDate: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface PricingConfig {
  viewsCost: number;
  viewsReward: number;
  likesCost: number;
  likesReward: number;
  subsCost: number;
  subsReward: number;
  rewardRatioPercent: number;
  starterCredits: number;
  starterPriceCents: number;
  growthCredits: number;
  growthPriceCents: number;
  proCredits: number;
  proPriceCents: number;
  scaleCredits: number;
  scalePriceCents: number;
  egpRate: number;
  sarRate: number;
  aedRate: number;
  updatedBy: string;
  updatedAt?: Timestamp | null;
}

export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  viewsCost: SERVICE_COSTS.views,
  viewsReward: SERVICE_REWARDS.views,
  likesCost: SERVICE_COSTS.likes,
  likesReward: SERVICE_REWARDS.likes,
  subsCost: SERVICE_COSTS.subs,
  subsReward: SERVICE_REWARDS.subs,
  rewardRatioPercent: Math.round(TASK_REWARD_RATIO * 100),
  starterCredits: 500,
  starterPriceCents: 499,
  growthCredits: 1500,
  growthPriceCents: 1199,
  proCredits: 3500,
  proPriceCents: 2499,
  scaleCredits: 10000,
  scalePriceCents: 5999,
  egpRate: 53.8,
  sarRate: 3.75,
  aedRate: 3.6725,
  updatedBy: '',
};

export function resolveEffectivePricing(
  config: PricingConfig | null | undefined,
): PricingConfig {
  return config ? { ...DEFAULT_PRICING_CONFIG, ...config } : DEFAULT_PRICING_CONFIG;
}

export function buildCreditPackages(config: PricingConfig | null | undefined): CreditPackage[] {
  const p = resolveEffectivePricing(config);
  const starterUnit = p.starterPriceCents / p.starterCredits;
  const calcSavings = (credits: number, priceCents: number): string | undefined => {
    const unit = priceCents / credits;
    const pct = Math.round((1 - unit / starterUnit) * 100);
    return pct >= 5 ? `وفر ${pct}%` : undefined;
  };
  const makeDesc = (credits: number) =>
    `تكفي لحوالي ${Math.floor(credits / p.viewsCost)} مشاهدة أو ${Math.floor(
      credits / p.likesCost,
    )} إعجاباً أو ${Math.floor(credits / p.subsCost)} مشتركاً.`;

  return [
    {
      id: 'starter',
      name: 'باقة البداية',
      credits: p.starterCredits,
      priceCents: p.starterPriceCents,
      priceLabel: `$${(p.starterPriceCents / 100).toFixed(2)}`,
      approxLocalLabel: '',
      description: makeDesc(p.starterCredits),
    },
    {
      id: 'growth',
      name: 'باقة النمو',
      credits: p.growthCredits,
      priceCents: p.growthPriceCents,
      priceLabel: `$${(p.growthPriceCents / 100).toFixed(2)}`,
      approxLocalLabel: '',
      savingsLabel: calcSavings(p.growthCredits, p.growthPriceCents),
      recommended: true,
      description: makeDesc(p.growthCredits),
    },
    {
      id: 'pro',
      name: 'باقة الاحتراف',
      credits: p.proCredits,
      priceCents: p.proPriceCents,
      priceLabel: `$${(p.proPriceCents / 100).toFixed(2)}`,
      approxLocalLabel: '',
      savingsLabel: calcSavings(p.proCredits, p.proPriceCents),
      description: makeDesc(p.proCredits),
    },
    {
      id: 'scale',
      name: 'باقة القنوات الكبرى',
      credits: p.scaleCredits,
      priceCents: p.scalePriceCents,
      priceLabel: `$${(p.scalePriceCents / 100).toFixed(2)}`,
      approxLocalLabel: '',
      savingsLabel: calcSavings(p.scaleCredits, p.scalePriceCents),
      description: makeDesc(p.scaleCredits),
    },
  ];
}

export function getServiceCostMap(
  config: PricingConfig | null | undefined,
): Record<CampaignType, number> {
  const p = resolveEffectivePricing(config);
  return {
    views: p.viewsCost,
    likes: p.likesCost,
    subs: p.subsCost,
  };
}

export function getServiceRewardMap(
  config: PricingConfig | null | undefined,
): Record<CampaignType, number> {
  const p = resolveEffectivePricing(config);
  return {
    views: p.viewsReward,
    likes: p.likesReward,
    subs: p.subsReward,
  };
}

export function getScaledServiceCost(
  config: PricingConfig | null | undefined,
  type: CampaignType,
  watchSeconds?: number,
): number {
  const base = getServiceCostMap(config)[type];
  return calcScaledAmount(base, type, watchSeconds);
}

export function getScaledServiceReward(
  config: PricingConfig | null | undefined,
  type: CampaignType,
  watchSeconds?: number,
): number {
  const base = getServiceRewardMap(config)[type];
  return calcScaledAmount(base, type, watchSeconds);
}

// =========================================================
// Delegated Moderators / Staff RBAC
// =========================================================

export type StaffPermission =
  | 'recharges'
  | 'users'
  | 'campaigns'
  | 'cancellations'
  | 'offers'
  | 'pricing';

export const ALL_STAFF_PERMISSIONS: StaffPermission[] = [
  'recharges',
  'users',
  'campaigns',
  'cancellations',
  'offers',
  'pricing',
];

export interface StaffPermissionMeta {
  key: StaffPermission;
  label: string;
  description: string;
}

export const STAFF_PERMISSIONS_META: StaffPermissionMeta[] = [
  {
    key: 'recharges',
    label: 'طلبات الشحن والقسائم',
    description: 'مراجعة وقبول/رفض طلبات الشحن ومعاينة الإيصالات وإنشاء قسائم الشحن.',
  },
  {
    key: 'users',
    label: 'الأعضاء والحظر والأرصدة',
    description: 'عرض قائمة الأعضاء وحظر أو فك حظر المخالفين وتعديل الأرصدة.',
  },
  {
    key: 'campaigns',
    label: 'مراقبة الحملات',
    description: 'استعراض جميع الحملات وإيقافها أو استئنافها أو حذف المخالف منها.',
  },
  {
    key: 'cancellations',
    label: 'الإلغاءات والاسترداد',
    description: 'مراجعة طلبات إلغاء الحملات وقبولها مع رد النقاط أو رفضها.',
  },
  {
    key: 'offers',
    label: 'العروض والبرومو كود',
    description: 'إدارة عروض الهدايا اليومية وإنشاء أو إيقاف أكواد البرومو.',
  },
  {
    key: 'pricing',
    label: 'تسعير النقاط والمهام',
    description: 'تعديل أسعار الباقات وتكلفة ومكافآت المهام وأسعار صرف العملات.',
  },
];

export const STAFF_PERMISSION_LABELS: Record<StaffPermission, string> = {
  recharges: 'الشحن والقسائم',
  users: 'الأعضاء والحظر',
  campaigns: 'مراقبة الحملات',
  cancellations: 'الإلغاءات والرد',
  offers: 'العروض والكوبونات',
  pricing: 'التسعير والصرف',
};

export interface StaffMember {
  uid: string;
  displayName: string;
  email: string;
  roleLabel: string;
  permissions: StaffPermission[];
  active: boolean;
  note: string;
  addedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export function getEffectivePermissions(
  isSuperAdmin: boolean,
  staffMember: StaffMember | null | undefined,
): Set<StaffPermission> {
  if (isSuperAdmin) return new Set<StaffPermission>(ALL_STAFF_PERMISSIONS);
  if (!staffMember || !staffMember.active) return new Set<StaffPermission>();
  return new Set<StaffPermission>(staffMember.permissions);
}

