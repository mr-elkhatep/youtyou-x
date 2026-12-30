import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError } from '../lib/firebase';
import { getLocalDateKey, truncate } from '../lib/validation';
import {
  BLUEPRINT_LIMITS,
  DAILY_BONUS_AMOUNT,
  DEFAULT_PRICING_CONFIG,
  OperationType,
  type Campaign,
  type CancellationRequest,
  type CreditTransaction,
  type DailyBonusConfig,
  type PricingConfig,
  type PromoCode,
  type RechargeRequest,
  type StaffMember,
  type StaffPermission,
  type UserProfile,
} from '../types';

// =========================================================
// Daily Bonus Offer Configuration
// =========================================================

export function resolveEffectiveDailyBonus(
  config: DailyBonusConfig | null,
  todayKey: string = getLocalDateKey(),
): {
  amount: number;
  baseAmount: number;
  isOfferActive: boolean;
  offerTitle: string;
  expiresDate: string;
} {
  if (!config) {
    return {
      amount: DAILY_BONUS_AMOUNT,
      baseAmount: DAILY_BONUS_AMOUNT,
      isOfferActive: false,
      offerTitle: '',
      expiresDate: '',
    };
  }
  const notExpired = !config.expiresDate || config.expiresDate >= todayKey;
  const isOfferActive = Boolean(config.active && notExpired);
  return {
    amount: isOfferActive ? config.offerAmount : config.baseAmount,
    baseAmount: config.baseAmount,
    isOfferActive,
    offerTitle: isOfferActive ? config.offerTitle : '',
    expiresDate: config.expiresDate,
  };
}

export async function fetchDailyBonusConfig(): Promise<DailyBonusConfig | null> {
  const path = 'platformConfig/dailyBonus';
  try {
    const snap = await getDoc(doc(db, 'platformConfig', 'dailyBonus'));
    if (!snap.exists()) return null;
    return snap.data() as DailyBonusConfig;
  } catch {
    // Gracefully fall back to default 50 credits if not configured yet
    return null;
  }
}

export async function saveDailyBonusConfig(params: {
  adminUid: string;
  baseAmount: number;
  offerAmount: number;
  offerTitle: string;
  active: boolean;
  expiresDate: string;
}): Promise<void> {
  const path = 'platformConfig/dailyBonus';
  const baseAmount = Math.min(500, Math.max(10, Math.floor(params.baseAmount)));
  const offerAmount = Math.min(500, Math.max(10, Math.floor(params.offerAmount)));
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(params.expiresDate.trim())
    ? params.expiresDate.trim()
    : '';
  try {
    await setDoc(doc(db, 'platformConfig', 'dailyBonus'), {
      baseAmount,
      offerAmount,
      offerTitle: truncate(params.offerTitle, BLUEPRINT_LIMITS.offerTitleMax),
      active: params.active,
      expiresDate: cleanDate,
      updatedBy: params.adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// =========================================================
// Dynamic Credit & Service Pricing Configuration
// =========================================================

export async function fetchPricingConfig(): Promise<PricingConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'platformConfig', 'pricing'));
    if (!snap.exists()) return null;
    return {
      ...DEFAULT_PRICING_CONFIG,
      ...(snap.data() as Partial<PricingConfig>),
    };
  } catch {
    return null;
  }
}

export async function savePricingConfig(params: {
  adminUid: string;
  config: Omit<PricingConfig, 'updatedBy' | 'updatedAt'>;
}): Promise<PricingConfig> {
  const path = 'platformConfig/pricing';
  const c = params.config;
  const clampInt = (val: number, min: number, max: number) =>
    Math.min(max, Math.max(min, Math.round(Number.isFinite(val) ? val : min)));
  const clampFloat = (val: number, min: number, max: number) =>
    Math.min(max, Math.max(min, Math.round((Number.isFinite(val) ? val : min) * 10000) / 10000));

  const ratio = clampInt(c.rewardRatioPercent, 10, 100);
  const viewsCost = clampInt(c.viewsCost, 1, 500);
  const likesCost = clampInt(c.likesCost, 1, 500);
  const subsCost = clampInt(c.subsCost, 1, 500);

  const normalized: Omit<PricingConfig, 'updatedAt'> = {
    viewsCost,
    viewsReward: clampInt(c.viewsReward, 1, viewsCost),
    likesCost,
    likesReward: clampInt(c.likesReward, 1, likesCost),
    subsCost,
    subsReward: clampInt(c.subsReward, 1, subsCost),
    rewardRatioPercent: ratio,
    starterCredits: clampInt(c.starterCredits, 50, 100000),
    starterPriceCents: clampInt(c.starterPriceCents, 50, 100000),
    growthCredits: clampInt(c.growthCredits, 50, 100000),
    growthPriceCents: clampInt(c.growthPriceCents, 50, 100000),
    proCredits: clampInt(c.proCredits, 50, 100000),
    proPriceCents: clampInt(c.proPriceCents, 50, 100000),
    scaleCredits: clampInt(c.scaleCredits, 50, 100000),
    scalePriceCents: clampInt(c.scalePriceCents, 50, 100000),
    egpRate: clampFloat(c.egpRate, 1, 500),
    sarRate: clampFloat(c.sarRate, 0.5, 50),
    aedRate: clampFloat(c.aedRate, 0.5, 50),
    updatedBy: params.adminUid,
  };

  try {
    await setDoc(doc(db, 'platformConfig', 'pricing'), {
      ...normalized,
      updatedAt: serverTimestamp(),
    });
    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeAllRechargeRequestsForAdmin(
  onData: (items: RechargeRequest[]) => void,
  onError?: () => void,
): Unsubscribe {
  const q = query(collection(db, 'rechargeRequests'), limit(80));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<RechargeRequest, 'id'>),
      }));
      items.sort(
        (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0),
      );
      onData(items);
    },
    () => {
      onError?.();
    },
  );
}

export function subscribeAllCancellationRequestsForAdmin(
  onData: (items: CancellationRequest[]) => void,
): Unsubscribe {
  const q = query(collection(db, 'cancellationRequests'), limit(80));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CancellationRequest, 'id'>),
      }));
      items.sort(
        (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0),
      );
      onData(items);
    },
    () => undefined,
  );
}

// =========================================================
// Admin Directory, Monitoring, Credits & Ban Management
// =========================================================

export async function fetchTotalUsersCountForAdmin(): Promise<number> {
  try {
    const agg = await getCountFromServer(collection(db, 'users'));
    return agg.data().count;
  } catch {
    return 0;
  }
}

export async function fetchAllUsersForAdmin(): Promise<UserProfile[]> {
  const colPath = 'users';
  try {
    const q = query(collection(db, colPath), limit(150));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as UserProfile);
    items.sort(
      (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0),
    );
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function fetchAllCampaignsForAdmin(): Promise<Campaign[]> {
  const colPath = 'campaigns';
  try {
    const q = query(collection(db, colPath), limit(150));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<Campaign, 'id'>),
    }));
    items.sort(
      (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0),
    );
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function fetchRecentTransactionsForAdmin(): Promise<
  CreditTransaction[]
> {
  const colPath = 'creditTransactions';
  try {
    const q = query(collection(db, colPath), limit(80));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CreditTransaction, 'id'>),
    }));
    items.sort(
      (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0),
    );
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function adminDeleteCampaign(campaignId: string): Promise<void> {
  const path = `campaigns/${campaignId}`;
  try {
    await deleteDoc(doc(db, 'campaigns', campaignId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminSetUserBan(params: {
  userId: string;
  banned: boolean;
  banReason: string;
}): Promise<void> {
  const path = `users/${params.userId}`;
  try {
    await updateDoc(doc(db, 'users', params.userId), {
      banned: params.banned,
      banReason: params.banned
        ? truncate(
            params.banReason.trim() || 'مخالفة سياسات الاستخدام والتبادل',
            BLUEPRINT_LIMITS.banReasonMax,
          )
        : '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminAdjustUserCredits(params: {
  userId: string;
  delta: number;
  reason: string;
}): Promise<number> {
  const userId = params.userId.trim();
  const delta = Math.trunc(params.delta);
  if (!userId || !Number.isFinite(delta) || delta === 0) {
    throw new Error('INVALID_AMOUNT');
  }
  if (Math.abs(delta) > 50000) {
    throw new Error('AMOUNT_OUT_OF_RANGE');
  }

  const userRef = doc(db, 'users', userId);
  const txRef = doc(collection(db, 'creditTransactions'));
  const label = truncate(
    params.reason.trim() ||
      (delta > 0
        ? `شحن مباشر من الإدارة: +${delta} نقطة`
        : `خصم إداري: ${delta} نقطة`),
    BLUEPRINT_LIMITS.transactionLabelMax,
  );

  try {
    const newBalance = await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) {
        throw new Error('USER_NOT_FOUND');
      }
      const userData = snap.data() as UserProfile;
      const nextCredits = Math.max(0, userData.credits + delta);
      const actualDelta = nextCredits - userData.credits;

      tx.update(userRef, {
        credits: nextCredits,
        updatedAt: serverTimestamp(),
      });

      tx.set(txRef, {
        ownerId: userId,
        amount: actualDelta,
        kind: 'admin_adjustment',
        label,
        createdAt: serverTimestamp(),
      });

      return nextCredits;
    });
    return newBalance;
  } catch (error) {
    if (
      error instanceof Error &&
      ['USER_NOT_FOUND', 'INVALID_AMOUNT', 'AMOUNT_OUT_OF_RANGE'].includes(
        error.message,
      )
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
  }
}

// =========================================================
// Campaign Cancellation & Credit Refund Requests
// =========================================================

export async function fetchMyCancellationRequests(
  uid: string,
): Promise<CancellationRequest[]> {
  const colPath = 'cancellationRequests';
  try {
    const q = query(
      collection(db, colPath),
      where('ownerId', '==', uid),
      limit(40),
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CancellationRequest, 'id'>),
    }));
    items.sort(
      (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0),
    );
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function fetchAllCancellationRequestsForAdmin(): Promise<
  CancellationRequest[]
> {
  const colPath = 'cancellationRequests';
  try {
    const q = query(collection(db, colPath), limit(80));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CancellationRequest, 'id'>),
    }));
    items.sort(
      (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0),
    );
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function submitCancellationRequest(params: {
  profile: UserProfile;
  campaign: Campaign;
  reason: string;
}): Promise<string> {
  const { profile, campaign, reason } = params;
  const remainingUnits = Math.max(0, campaign.target - campaign.current);
  const refundAmount = remainingUnits * campaign.costPerUnit;
  const reqRef = doc(collection(db, 'cancellationRequests'));

  try {
    const batch = writeBatch(db);
    batch.set(reqRef, {
      campaignId: campaign.id,
      campaignTitle: truncate(campaign.title, BLUEPRINT_LIMITS.campaignTitleMax),
      ownerId: profile.uid,
      ownerName: truncate(
        profile.displayName || 'صانع محتوى',
        BLUEPRINT_LIMITS.displayNameMax,
      ),
      type: campaign.type,
      current: campaign.current,
      target: campaign.target,
      costPerUnit: campaign.costPerUnit,
      refundAmount,
      reason: truncate(reason.trim(), BLUEPRINT_LIMITS.cancelReasonMax),
      status: 'pending',
      adminNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return reqRef.id;
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `cancellationRequests/${reqRef.id}`,
    );
  }
}

export async function withdrawCancellationRequest(
  requestId: string,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'cancellationRequests', requestId));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `cancellationRequests/${requestId}`,
    );
  }
}

export async function approveCancellationRequest(params: {
  request: CancellationRequest;
  adminNote?: string;
}): Promise<void> {
  const { request, adminNote } = params;
  const reqRef = doc(db, 'cancellationRequests', request.id);
  const campRef = doc(db, 'campaigns', request.campaignId);
  const targetUserRef = doc(db, 'users', request.ownerId);
  const txRef = doc(collection(db, 'creditTransactions'));

  try {
    await runTransaction(db, async (tx) => {
      const [reqSnap, campSnap, userSnap] = await Promise.all([
        tx.get(reqRef),
        tx.get(campRef),
        tx.get(targetUserRef),
      ]);

      if (!reqSnap.exists()) {
        throw new Error('REQUEST_NOT_FOUND');
      }
      const reqData = reqSnap.data() as CancellationRequest;
      if (reqData.status !== 'pending') {
        throw new Error('ALREADY_REVIEWED');
      }
      if (!userSnap.exists()) {
        throw new Error('USER_NOT_FOUND');
      }
      const userData = userSnap.data() as UserProfile;

      tx.update(reqRef, {
        status: 'approved',
        adminNote: truncate(
          adminNote?.trim() || 'تم قبول الإلغاء ورد النقاط المتبقية',
          BLUEPRINT_LIMITS.adminNoteMax,
        ),
        updatedAt: serverTimestamp(),
      });

      if (campSnap.exists()) {
        tx.delete(campRef);
      }

      tx.update(targetUserRef, {
        credits: userData.credits + reqData.refundAmount,
        lastActionCampaignId: request.id,
        updatedAt: serverTimestamp(),
      });

      tx.set(txRef, {
        ownerId: request.ownerId,
        amount: reqData.refundAmount,
        kind: 'campaign_refund',
        label: truncate(
          `استرداد إلغاء حملة: ${request.campaignTitle}`,
          BLUEPRINT_LIMITS.transactionLabelMax,
        ),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `cancellationRequests/${request.id}`,
    );
  }
}

export async function rejectCancellationRequest(params: {
  request: CancellationRequest;
  adminNote?: string;
}): Promise<void> {
  const { request, adminNote } = params;
  try {
    await updateDoc(doc(db, 'cancellationRequests', request.id), {
      status: 'rejected',
      adminNote: truncate(
        adminNote?.trim() || 'تم رفض طلب الإلغاء والاسترداد',
        BLUEPRINT_LIMITS.adminNoteMax,
      ),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `cancellationRequests/${request.id}`,
    );
  }
}

// =========================================================
// Multi-Use Promotional Codes (Encouragement Codes)
// =========================================================

export async function fetchPromoCodesForAdmin(): Promise<PromoCode[]> {
  const colPath = 'promoCodes';
  try {
    const q = query(collection(db, colPath), limit(60));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as PromoCode);
    items.sort(
      (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0),
    );
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function createPromoCodeForAdmin(params: {
  adminUid: string;
  code: string;
  label: string;
  credits: number;
  maxUses: number;
  expiresDate: string;
}): Promise<PromoCode> {
  const cleanCode = params.code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, BLUEPRINT_LIMITS.promoMax);

  if (cleanCode.length < BLUEPRINT_LIMITS.promoMin) {
    throw new Error('PROMO_INVALID');
  }

  const credits = Math.min(10000, Math.max(10, Math.floor(params.credits)));
  const maxUses = Math.min(10000, Math.max(1, Math.floor(params.maxUses)));
  const label = truncate(
    params.label.trim() || `عرض تشجيعي (${cleanCode})`,
    120,
  );
  const expiresDate = /^\d{4}-\d{2}-\d{2}$/.test(params.expiresDate.trim())
    ? params.expiresDate.trim()
    : '';

  const ref = doc(db, 'promoCodes', cleanCode);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      throw new Error('PROMO_EXISTS');
    }

    await setDoc(ref, {
      code: cleanCode,
      label,
      credits,
      maxUses,
      usedCount: 0,
      active: true,
      expiresDate,
      createdBy: params.adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      code: cleanCode,
      label,
      credits,
      maxUses,
      usedCount: 0,
      active: true,
      expiresDate,
      createdBy: params.adminUid,
    };
  } catch (error) {
    if (
      error instanceof Error &&
      ['PROMO_INVALID', 'PROMO_EXISTS'].includes(error.message)
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, `promoCodes/${cleanCode}`);
  }
}

export async function togglePromoCodeActive(
  code: string,
  active: boolean,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'promoCodes', code), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `promoCodes/${code}`);
  }
}

export async function deletePromoCodeForAdmin(code: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'promoCodes', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `promoCodes/${code}`);
  }
}

export async function redeemPromoCode(params: {
  profile: UserProfile;
  rawCode: string;
}): Promise<{ credits: number; label: string }> {
  const { profile, rawCode } = params;
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (
    code.length < BLUEPRINT_LIMITS.promoMin ||
    code.length > BLUEPRINT_LIMITS.promoMax
  ) {
    throw new Error('PROMO_INVALID');
  }

  const todayKey = getLocalDateKey();
  const promoRef = doc(db, 'promoCodes', code);
  const redemptionRef = doc(db, 'promoCodes', code, 'redemptions', profile.uid);
  const userRef = doc(db, 'users', profile.uid);
  const txRef = doc(collection(db, 'creditTransactions'));

  try {
    const result = await runTransaction(db, async (tx) => {
      const [promoSnap, redemptionSnap, userSnap] = await Promise.all([
        tx.get(promoRef),
        tx.get(redemptionRef),
        tx.get(userRef),
      ]);

      if (!promoSnap.exists()) {
        throw new Error('PROMO_NOT_FOUND');
      }
      const promo = promoSnap.data() as PromoCode;
      if (!promo.active) {
        throw new Error('PROMO_INACTIVE');
      }
      if (promo.expiresDate && promo.expiresDate < todayKey) {
        throw new Error('PROMO_EXPIRED');
      }
      if (promo.usedCount >= promo.maxUses) {
        throw new Error('PROMO_LIMIT_REACHED');
      }
      if (redemptionSnap.exists()) {
        throw new Error('PROMO_ALREADY_USED');
      }
      if (!userSnap.exists()) {
        throw new Error('USER_NOT_FOUND');
      }

      const userData = userSnap.data() as UserProfile;

      tx.update(promoRef, {
        usedCount: promo.usedCount + 1,
        updatedAt: serverTimestamp(),
      });

      tx.set(redemptionRef, {
        code,
        userId: profile.uid,
        credits: promo.credits,
        redeemedAt: serverTimestamp(),
      });

      tx.update(userRef, {
        credits: userData.credits + promo.credits,
        lastActionCampaignId: code,
        updatedAt: serverTimestamp(),
      });

      tx.set(txRef, {
        ownerId: profile.uid,
        amount: promo.credits,
        kind: 'promo_redeem',
        label: truncate(
          `تفعيل برومو كود: ${code}`,
          BLUEPRINT_LIMITS.transactionLabelMax,
        ),
        createdAt: serverTimestamp(),
      });

      return { credits: promo.credits, label: promo.label };
    });

    return result;
  } catch (error) {
    if (
      error instanceof Error &&
      [
        'PROMO_INVALID',
        'PROMO_NOT_FOUND',
        'PROMO_INACTIVE',
        'PROMO_EXPIRED',
        'PROMO_LIMIT_REACHED',
        'PROMO_ALREADY_USED',
      ].includes(error.message)
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `promoCodes/${code}`);
  }
}

// =========================================================
// Delegated Moderators / Staff RBAC (Super Admin Managed)
// =========================================================

export function subscribeMyStaffRecord(
  uid: string,
  onData: (staff: StaffMember | null) => void,
): Unsubscribe {
  const path = `staffMembers/${uid}`;
  return onSnapshot(
    doc(db, 'staffMembers', uid),
    (snapshot) => {
      if (snapshot.exists()) {
        onData(snapshot.data() as StaffMember);
      } else {
        onData(null);
      }
    },
    (error) => {
      console.warn(`Could not read staff record at ${path}:`, error);
      onData(null);
    },
  );
}

export async function fetchAllStaffMembers(): Promise<StaffMember[]> {
  const colPath = 'staffMembers';
  try {
    const q = query(collection(db, colPath), limit(50));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as StaffMember);
    items.sort(
      (a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0),
    );
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function saveStaffMember(params: {
  adminUid: string;
  targetUser: { uid: string; displayName: string; email: string };
  roleLabel: string;
  permissions: StaffPermission[];
  note?: string;
  active?: boolean;
}): Promise<void> {
  const { adminUid, targetUser, roleLabel, permissions, note, active } = params;
  const uniquePerms = Array.from(new Set(permissions)).slice(0, 6);
  if (uniquePerms.length === 0) {
    throw new Error('NO_PERMISSIONS');
  }
  const cleanRole = truncate(roleLabel.trim() || 'مشرف مساعد', 60);
  if (cleanRole.length < 2) {
    throw new Error('INVALID_ROLE_LABEL');
  }

  const ref = doc(db, 'staffMembers', targetUser.uid);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        displayName: truncate(targetUser.displayName || 'مشرف', BLUEPRINT_LIMITS.displayNameMax),
        email: truncate(targetUser.email || '', BLUEPRINT_LIMITS.emailMax),
        roleLabel: cleanRole,
        permissions: uniquePerms,
        active: active ?? (existing.data() as StaffMember).active,
        note: truncate(note?.trim() ?? '', 240),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: targetUser.uid,
        displayName: truncate(targetUser.displayName || 'مشرف', BLUEPRINT_LIMITS.displayNameMax),
        email: truncate(targetUser.email || '', BLUEPRINT_LIMITS.emailMax),
        roleLabel: cleanRole,
        permissions: uniquePerms,
        active: active ?? true,
        note: truncate(note?.trim() ?? '', 240),
        addedBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `staffMembers/${targetUser.uid}`);
  }
}

export async function toggleStaffMemberActive(
  uid: string,
  active: boolean,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'staffMembers', uid), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `staffMembers/${uid}`);
  }
}

export async function removeStaffMember(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'staffMembers', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `staffMembers/${uid}`);
  }
}
