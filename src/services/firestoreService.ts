import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { db, handleFirestoreError } from '../lib/firebase';
import {
  buildTaskTargetKey,
  extractYouTubeVideoId,
  generateReferralCode,
  getLocalDateKey,
  sanitizeCampaignUrl,
  truncate,
} from '../lib/validation';
import {
  BLUEPRINT_LIMITS,
  DAILY_BONUS_AMOUNT,
  OperationType,
  REFERRAL_JOIN_BONUS,
  REFERRAL_OWNER_BONUS,
  SERVICE_COSTS,
  SERVICE_REWARDS,
  WELCOME_BONUS_AMOUNT,
  calcScaledAmount,
  getCampaignWatchSeconds,
  getServiceCostMap,
  getServiceRewardMap,
  type Campaign,
  type CampaignType,
  type CreditPackage,
  type CreditTransaction,
  type DailyStat,
  type PaymentMethod,
  type PricingConfig,
  type RechargeProof,
  type RechargeRequest,
  type StarterTask,
  type TransactionKind,
  type UserProfile,
  type VoucherCode,
} from '../types';

function kindForEarn(type: CampaignType): TransactionKind {
  if (type === 'views') return 'earn_view';
  if (type === 'likes') return 'earn_like';
  return 'earn_sub';
}

export async function ensureUserProfile(
  firebaseUser: FirebaseUser,
): Promise<UserProfile> {
  const userPath = `users/${firebaseUser.uid}`;
  const userRef = doc(db, 'users', firebaseUser.uid);

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const displayName = truncate(
      firebaseUser.displayName?.trim() || 'صانع محتوى',
      BLUEPRINT_LIMITS.displayNameMax,
    );
    const email = truncate(
      firebaseUser.email?.trim() || '',
      BLUEPRINT_LIMITS.emailMax,
    );
    const photoURL = truncate(
      firebaseUser.photoURL?.trim() || '',
      BLUEPRINT_LIMITS.photoURLMax,
    );
    const referralCode = generateReferralCode(firebaseUser.uid);

    const batch = writeBatch(db);
    const profilePayload = {
      uid: firebaseUser.uid,
      displayName,
      email,
      photoURL,
      credits: WELCOME_BONUS_AMOUNT,
      totalTasksCompleted: 0,
      referralCode,
      referralsCount: 0,
      referralEarnings: 0,
      lastDailyBonusDate: '',
      lastActionCampaignId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(userRef, profilePayload);

    const txRef = doc(collection(db, 'creditTransactions'));
    batch.set(txRef, {
      ownerId: firebaseUser.uid,
      amount: WELCOME_BONUS_AMOUNT,
      kind: 'welcome',
      label: truncate('هدية ترحيبية عند إنشاء الحساب', BLUEPRINT_LIMITS.transactionLabelMax),
      createdAt: serverTimestamp(),
    });

    const refCodeDocRef = doc(db, 'referralCodes', referralCode);
    batch.set(refCodeDocRef, {
      code: referralCode,
      ownerId: firebaseUser.uid,
      ownerName: displayName,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    const freshSnap = await getDoc(userRef);
    return freshSnap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export function normalizeReferralCode(rawCode: string): string {
  return rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function ensureReferralCodePublished(
  profile: UserProfile,
): Promise<void> {
  const code = normalizeReferralCode(profile.referralCode || '');
  if (code.length < 4 || code.length > 24) return;
  const refCodeDocRef = doc(db, 'referralCodes', code);
  try {
    const snap = await getDoc(refCodeDocRef);
    if (snap.exists()) return;
    await setDoc(refCodeDocRef, {
      code,
      ownerId: profile.uid,
      ownerName: truncate(
        profile.displayName?.trim() || 'صانع محتوى',
        BLUEPRINT_LIMITS.displayNameMax,
      ),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking backfill for pre-existing accounts
  }
}

export async function claimReferralBonusAtomic(params: {
  profile: UserProfile;
  rawCode: string;
}): Promise<{
  applied: boolean;
  bonus: number;
  code: string;
  referrerName: string;
}> {
  const { profile, rawCode } = params;
  const code = normalizeReferralCode(rawCode);
  if (code.length < 4 || code.length > 24) {
    throw new Error('REF_NOT_FOUND');
  }

  const refCodeSnap = await getDoc(doc(db, 'referralCodes', code));
  if (!refCodeSnap.exists()) {
    throw new Error('REF_NOT_FOUND');
  }

  const refEntry = refCodeSnap.data() as {
    code: string;
    ownerId: string;
    ownerName: string;
  };
  if (refEntry.ownerId === profile.uid) {
    throw new Error('REF_SELF');
  }

  const receiptRef = doc(db, 'referrals', profile.uid);
  const receiptSnap = await getDoc(receiptRef);
  if (receiptSnap.exists()) {
    throw new Error('REF_ALREADY_USED');
  }

  const safeNewUserName = truncate(
    profile.displayName?.trim() || 'صانع محتوى',
    BLUEPRINT_LIMITS.displayNameMax,
  );
  const safeReferrerName = truncate(
    refEntry.ownerName?.trim() || 'عضو يوتيو-إكس',
    BLUEPRINT_LIMITS.displayNameMax,
  );

  const newUserRef = doc(db, 'users', profile.uid);
  const referrerRef = doc(db, 'users', refEntry.ownerId);
  const newUserTxRef = doc(collection(db, 'creditTransactions'));
  const referrerTxRef = doc(collection(db, 'creditTransactions'));

  const batch = writeBatch(db);
  batch.set(receiptRef, {
    referredUserId: profile.uid,
    referredUserName: safeNewUserName,
    referrerId: refEntry.ownerId,
    referralCode: code,
    referredBonus: REFERRAL_JOIN_BONUS,
    referrerBonus: REFERRAL_OWNER_BONUS,
    createdAt: serverTimestamp(),
  });

  batch.update(newUserRef, {
    credits: increment(REFERRAL_JOIN_BONUS),
    lastActionCampaignId: `REF_${code}`,
    updatedAt: serverTimestamp(),
  });

  batch.update(referrerRef, {
    credits: increment(REFERRAL_OWNER_BONUS),
    referralsCount: increment(1),
    referralEarnings: increment(REFERRAL_OWNER_BONUS),
    lastActionCampaignId: profile.uid,
    updatedAt: serverTimestamp(),
  });

  batch.set(newUserTxRef, {
    ownerId: profile.uid,
    amount: REFERRAL_JOIN_BONUS,
    kind: 'referral',
    label: truncate(
      `مكافأة الانضمام عبر رابط إحالة (${code})`,
      BLUEPRINT_LIMITS.transactionLabelMax,
    ),
    createdAt: serverTimestamp(),
  });

  batch.set(referrerTxRef, {
    ownerId: refEntry.ownerId,
    amount: REFERRAL_OWNER_BONUS,
    kind: 'referral',
    label: truncate(
      `مكافأة إحالة عضو جديد: ${safeNewUserName}`,
      BLUEPRINT_LIMITS.transactionLabelMax,
    ),
    createdAt: serverTimestamp(),
  });

  await batch.commit();

  return {
    applied: true,
    bonus: REFERRAL_JOIN_BONUS,
    code,
    referrerName: safeReferrerName,
  };
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
): Unsubscribe {
  const userPath = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snapshot) => {
      if (snapshot.exists()) {
        onData(snapshot.data() as UserProfile);
      } else {
        onData(null);
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, userPath);
    },
  );
}

export function subscribeUserCampaigns(
  uid: string,
  onData: (campaigns: Campaign[]) => void,
): Unsubscribe {
  const colPath = 'campaigns';
  const q = query(
    collection(db, colPath),
    where('ownerId', '==', uid),
    limit(100),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Campaign, 'id'>),
      }));
      items.sort((a, b) => {
        const ta = a.createdAt?.toMillis() ?? 0;
        const tb = b.createdAt?.toMillis() ?? 0;
        return tb - ta;
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, colPath);
    },
  );
}

export function subscribeActiveCampaigns(
  onData: (campaigns: Campaign[]) => void,
): Unsubscribe {
  const colPath = 'campaigns';
  const q = query(
    collection(db, colPath),
    where('status', '==', 'active'),
    limit(50),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Campaign, 'id'>),
      }));
      items.sort((a, b) => {
        const ta = a.createdAt?.toMillis() ?? 0;
        const tb = b.createdAt?.toMillis() ?? 0;
        return tb - ta;
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, colPath);
    },
  );
}

export async function fetchStarterCompletions(uid: string): Promise<string[]> {
  const colPath = `users/${uid}/starterCompletions`;
  try {
    const q = query(
      collection(db, 'users', uid, 'starterCompletions'),
      where('ownerId', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function fetchCompletedTargets(uid: string): Promise<string[]> {
  const colPath = `users/${uid}/completedTargets`;
  try {
    const q = query(
      collection(db, 'users', uid, 'completedTargets'),
      where('ownerId', '==', uid),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function fetchCompletedCampaignIds(
  uid: string,
  campaignIds: string[],
): Promise<Set<string>> {
  const done = new Set<string>();
  const checks = campaignIds.slice(0, 50).map(async (cid) => {
    const receiptPath = `campaigns/${cid}/completions/${uid}`;
    try {
      const snap = await getDoc(doc(db, 'campaigns', cid, 'completions', uid));
      if (snap.exists()) {
        done.add(cid);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, receiptPath);
    }
  });
  await Promise.all(checks);
  return done;
}

export async function fetchDailyStats(uid: string): Promise<DailyStat[]> {
  const colPath = `users/${uid}/dailyStats`;
  try {
    const q = query(
      collection(db, 'users', uid, 'dailyStats'),
      where('ownerId', '==', uid),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DailyStat);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function fetchRecentTransactions(
  uid: string,
): Promise<CreditTransaction[]> {
  const colPath = 'creditTransactions';
  try {
    const q = query(
      collection(db, colPath),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CreditTransaction, 'id'>),
    }));
  } catch {
    // Fallback without orderBy if composite index isn't provisioned yet
    try {
      const qFallback = query(
        collection(db, colPath),
        where('ownerId', '==', uid),
        limit(30),
      );
      const snap = await getDocs(qFallback);
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CreditTransaction, 'id'>),
      }));
      items.sort(
        (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0),
      );
      return items.slice(0, 20);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  }
}

export async function createCampaign(params: {
  profile: UserProfile;
  title: string;
  url: string;
  type: CampaignType;
  target: number;
  watchSeconds?: number;
}): Promise<string> {
  const { profile, title, url, type, target, watchSeconds } = params;
  const cleanTitle = truncate(title, BLUEPRINT_LIMITS.campaignTitleMax);
  const cleanUrl = sanitizeCampaignUrl(url);
  const youtubeId = extractYouTubeVideoId(cleanUrl);
  const normalizedWatchSeconds = getCampaignWatchSeconds(type, watchSeconds);
  let baseCost = SERVICE_COSTS[type];
  let baseReward = SERVICE_REWARDS[type];
  try {
    const pricingSnap = await getDoc(doc(db, 'platformConfig', 'pricing'));
    if (pricingSnap.exists()) {
      const cfg = pricingSnap.data() as PricingConfig;
      baseCost = getServiceCostMap(cfg)[type];
      baseReward = getServiceRewardMap(cfg)[type];
    }
  } catch {
    // Fallback to default pricing
  }
  const costPerUnit = calcScaledAmount(baseCost, type, normalizedWatchSeconds);
  const rewardPerUnit = calcScaledAmount(baseReward, type, normalizedWatchSeconds);
  const clampedTarget = Math.min(
    BLUEPRINT_LIMITS.campaignTargetMax,
    Math.max(BLUEPRINT_LIMITS.campaignTargetMin, Math.floor(target)),
  );
  const totalCost = clampedTarget * costPerUnit;

  if (profile.credits < totalCost) {
    throw new Error('INSUFFICIENT_CREDITS');
  }

  const campaignRef = doc(collection(db, 'campaigns'));
  const userRef = doc(db, 'users', profile.uid);
  const txRef = doc(collection(db, 'creditTransactions'));

  const batch = writeBatch(db);
  batch.set(campaignRef, {
    ownerId: profile.uid,
    ownerName: truncate(profile.displayName || 'صانع محتوى', BLUEPRINT_LIMITS.displayNameMax),
    title: cleanTitle,
    url: cleanUrl,
    youtubeId,
    type,
    reward: rewardPerUnit,
    costPerUnit,
    watchSeconds: normalizedWatchSeconds,
    target: clampedTarget,
    current: 0,
    totalCost,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(userRef, {
    credits: profile.credits - totalCost,
    lastActionCampaignId: campaignRef.id,
    updatedAt: serverTimestamp(),
  });

  batch.set(txRef, {
    ownerId: profile.uid,
    amount: -totalCost,
    kind: 'campaign_spend',
    label: truncate(`إطلاق حملة: ${cleanTitle}`, BLUEPRINT_LIMITS.transactionLabelMax),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return campaignRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `campaigns/${campaignRef.id}`);
  }
}

export async function toggleCampaignStatus(
  campaign: Campaign,
): Promise<void> {
  if (campaign.status === 'completed') return;
  const nextStatus = campaign.status === 'active' ? 'paused' : 'active';
  const ref = doc(db, 'campaigns', campaign.id);
  try {
    const batch = writeBatch(db);
    batch.update(ref, {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `campaigns/${campaign.id}`);
  }
}

export async function deleteCampaignWithRefund(
  profile: UserProfile,
  campaign: Campaign,
): Promise<number> {
  const remainingUnits = Math.max(0, campaign.target - campaign.current);
  const refund = remainingUnits * campaign.costPerUnit;

  const campRef = doc(db, 'campaigns', campaign.id);
  const userRef = doc(db, 'users', profile.uid);

  const batch = writeBatch(db);
  batch.delete(campRef);

  if (refund > 0) {
    batch.update(userRef, {
      credits: profile.credits + refund,
      lastActionCampaignId: campaign.id,
      updatedAt: serverTimestamp(),
    });

    const txRef = doc(collection(db, 'creditTransactions'));
    batch.set(txRef, {
      ownerId: profile.uid,
      amount: refund,
      kind: 'campaign_refund',
      label: truncate(
        `استرداد نقاط حملة: ${campaign.title}`,
        BLUEPRINT_LIMITS.transactionLabelMax,
      ),
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return refund;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `campaigns/${campaign.id}`);
  }
}

export async function completeCommunityCampaign(params: {
  profile: UserProfile;
  campaign: Campaign;
  existingTodayStat?: DailyStat | null;
}): Promise<{ targetKey: string; reward: number }> {
  const { profile, campaign } = params;
  const dateKey = getLocalDateKey();
  const targetKey = buildTaskTargetKey(
    campaign.type,
    campaign.url,
    campaign.youtubeId,
  );

  const campRef = doc(db, 'campaigns', campaign.id);
  const receiptRef = doc(db, 'campaigns', campaign.id, 'completions', profile.uid);
  const targetRef = doc(db, 'users', profile.uid, 'completedTargets', targetKey);
  const userRef = doc(db, 'users', profile.uid);
  const statRef = doc(db, 'users', profile.uid, 'dailyStats', dateKey);
  const pricingRef = doc(db, 'platformConfig', 'pricing');
  const txRef = doc(collection(db, 'creditTransactions'));

  try {
    const reward = await runTransaction(db, async (tx) => {
      const [receiptSnap, targetSnap, campSnap, userSnap, statSnap, pricingSnap] =
        await Promise.all([
          tx.get(receiptRef),
          tx.get(targetRef),
          tx.get(campRef),
          tx.get(userRef),
          tx.get(statRef),
          tx.get(pricingRef),
        ]);

      if (receiptSnap.exists()) {
        throw new Error('ALREADY_COMPLETED');
      }
      if (targetSnap.exists()) {
        throw new Error('TARGET_ALREADY_COMPLETED');
      }
      if (!campSnap.exists()) {
        throw new Error('CAMPAIGN_UNAVAILABLE');
      }
      if (!userSnap.exists()) {
        throw new Error('USER_NOT_FOUND');
      }

      const campData = campSnap.data() as Omit<Campaign, 'id'>;
      if (campData.ownerId === profile.uid) {
        throw new Error('OWN_CAMPAIGN');
      }
      if (campData.status !== 'active' || campData.current >= campData.target) {
        throw new Error('CAMPAIGN_UNAVAILABLE');
      }

      const userData = userSnap.data() as UserProfile;
      const statData = statSnap.exists()
        ? (statSnap.data() as DailyStat)
        : null;
      const baseEarnReward = pricingSnap.exists()
        ? getServiceRewardMap(pricingSnap.data() as PricingConfig)[campData.type]
        : SERVICE_REWARDS[campData.type];
      const earnReward = calcScaledAmount(
        baseEarnReward,
        campData.type,
        campData.watchSeconds,
      );

      const nextCurrent = campData.current + 1;
      const nextStatus = nextCurrent >= campData.target ? 'completed' : 'active';

      tx.set(receiptRef, {
        campaignId: campaign.id,
        userId: profile.uid,
        type: campData.type,
        reward: earnReward,
        completedAt: serverTimestamp(),
      });

      tx.set(targetRef, {
        ownerId: profile.uid,
        targetKey,
        type: campData.type,
        sourceId: campaign.id,
        completedAt: serverTimestamp(),
      });

      tx.update(campRef, {
        current: nextCurrent,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      tx.update(userRef, {
        credits: userData.credits + earnReward,
        totalTasksCompleted: userData.totalTasksCompleted + 1,
        lastActionCampaignId: campaign.id,
        updatedAt: serverTimestamp(),
      });

      tx.set(statRef, {
        ownerId: profile.uid,
        dateKey,
        creditsEarned: (statData?.creditsEarned ?? 0) + earnReward,
        tasksCompleted: (statData?.tasksCompleted ?? 0) + 1,
        updatedAt: serverTimestamp(),
      });

      tx.set(txRef, {
        ownerId: profile.uid,
        amount: earnReward,
        kind: kindForEarn(campData.type),
        label: truncate(
          `مكافأة تنفيذ حملة: ${campData.title}`,
          BLUEPRINT_LIMITS.transactionLabelMax,
        ),
        createdAt: serverTimestamp(),
      });

      return earnReward;
    });

    return { targetKey, reward };
  } catch (error) {
    if (
      error instanceof Error &&
      [
        'ALREADY_COMPLETED',
        'TARGET_ALREADY_COMPLETED',
        'CAMPAIGN_UNAVAILABLE',
        'OWN_CAMPAIGN',
      ].includes(error.message)
    ) {
      throw error;
    }
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code: string }).code)
        : '';
    if (code === 'already-exists') {
      throw new Error('ALREADY_COMPLETED');
    }
    handleFirestoreError(error, OperationType.WRITE, `campaigns/${campaign.id}`);
  }
}

export async function completeStarterTask(params: {
  profile: UserProfile;
  task: StarterTask;
  existingTodayStat?: DailyStat | null;
}): Promise<{ targetKey: string; reward: number }> {
  const { profile, task } = params;
  const dateKey = getLocalDateKey();
  const targetKey = buildTaskTargetKey(task.type, task.url, task.youtubeId);

  const receiptRef = doc(db, 'users', profile.uid, 'starterCompletions', task.id);
  const targetRef = doc(db, 'users', profile.uid, 'completedTargets', targetKey);
  const userRef = doc(db, 'users', profile.uid);
  const statRef = doc(db, 'users', profile.uid, 'dailyStats', dateKey);
  const pricingRef = doc(db, 'platformConfig', 'pricing');
  const txRef = doc(collection(db, 'creditTransactions'));

  try {
    const actualReward = await runTransaction(db, async (tx) => {
      const [receiptSnap, targetSnap, userSnap, statSnap, pricingSnap] =
        await Promise.all([
          tx.get(receiptRef),
          tx.get(targetRef),
          tx.get(userRef),
          tx.get(statRef),
          tx.get(pricingRef),
        ]);

      if (receiptSnap.exists()) {
        throw new Error('ALREADY_COMPLETED');
      }
      if (targetSnap.exists()) {
        throw new Error('TARGET_ALREADY_COMPLETED');
      }
      if (!userSnap.exists()) {
        throw new Error('USER_NOT_FOUND');
      }

      const userData = userSnap.data() as UserProfile;
      const statData = statSnap.exists()
        ? (statSnap.data() as DailyStat)
        : null;
      const earnReward = pricingSnap.exists()
        ? getServiceRewardMap(pricingSnap.data() as PricingConfig)[task.type]
        : SERVICE_REWARDS[task.type];

      tx.set(receiptRef, {
        ownerId: profile.uid,
        taskId: task.id,
        type: task.type,
        reward: earnReward,
        completedAt: serverTimestamp(),
      });

      tx.set(targetRef, {
        ownerId: profile.uid,
        targetKey,
        type: task.type,
        sourceId: task.id,
        completedAt: serverTimestamp(),
      });

      tx.update(userRef, {
        credits: userData.credits + earnReward,
        totalTasksCompleted: userData.totalTasksCompleted + 1,
        lastActionCampaignId: task.id,
        updatedAt: serverTimestamp(),
      });

      tx.set(statRef, {
        ownerId: profile.uid,
        dateKey,
        creditsEarned: (statData?.creditsEarned ?? 0) + earnReward,
        tasksCompleted: (statData?.tasksCompleted ?? 0) + 1,
        updatedAt: serverTimestamp(),
      });

      tx.set(txRef, {
        ownerId: profile.uid,
        amount: earnReward,
        kind: kindForEarn(task.type),
        label: truncate(
          `مكافأة مهمة ترحيبية: ${task.title}`,
          BLUEPRINT_LIMITS.transactionLabelMax,
        ),
        createdAt: serverTimestamp(),
      });

      return earnReward;
    });

    return { targetKey, reward: actualReward };
  } catch (error) {
    if (
      error instanceof Error &&
      ['ALREADY_COMPLETED', 'TARGET_ALREADY_COMPLETED'].includes(error.message)
    ) {
      throw error;
    }
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code: string }).code)
        : '';
    if (code === 'already-exists') {
      throw new Error('ALREADY_COMPLETED');
    }
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `users/${profile.uid}/starterCompletions/${task.id}`,
    );
  }
}

export async function claimDailyBonus(params: {
  profile: UserProfile;
  existingTodayStat?: DailyStat | null;
}): Promise<number> {
  const { profile, existingTodayStat } = params;
  const todayKey = getLocalDateKey();
  if (profile.lastDailyBonusDate === todayKey) {
    throw new Error('ALREADY_CLAIMED');
  }

  let amount = DAILY_BONUS_AMOUNT;
  let offerTitle = '';
  try {
    const cfgSnap = await getDoc(doc(db, 'platformConfig', 'dailyBonus'));
    if (cfgSnap.exists()) {
      const cfg = cfgSnap.data() as {
        baseAmount: number;
        offerAmount: number;
        offerTitle: string;
        active: boolean;
        expiresDate: string;
      };
      const notExpired = !cfg.expiresDate || cfg.expiresDate >= todayKey;
      if (cfg.active && notExpired) {
        amount = cfg.offerAmount;
        offerTitle = cfg.offerTitle || '';
      } else {
        amount = cfg.baseAmount || DAILY_BONUS_AMOUNT;
      }
    }
  } catch {
    // Fallback to default DAILY_BONUS_AMOUNT
  }

  const userRef = doc(db, 'users', profile.uid);
  const statRef = doc(db, 'users', profile.uid, 'dailyStats', todayKey);
  const txRef = doc(collection(db, 'creditTransactions'));

  const batch = writeBatch(db);
  batch.update(userRef, {
    credits: profile.credits + amount,
    lastDailyBonusDate: todayKey,
    updatedAt: serverTimestamp(),
  });

  batch.set(statRef, {
    ownerId: profile.uid,
    dateKey: todayKey,
    creditsEarned: (existingTodayStat?.creditsEarned ?? 0) + amount,
    tasksCompleted: existingTodayStat?.tasksCompleted ?? 0,
    updatedAt: serverTimestamp(),
  });

  batch.set(txRef, {
    ownerId: profile.uid,
    amount,
    kind: 'daily_bonus',
    label: truncate(
      offerTitle ? `المكافأة اليومية — ${offerTitle}` : 'المكافأة اليومية المجانية',
      BLUEPRINT_LIMITS.transactionLabelMax,
    ),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return amount;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${profile.uid}`);
  }
}

export async function updateDisplayName(
  uid: string,
  newName: string,
): Promise<void> {
  const cleanName = truncate(newName, BLUEPRINT_LIMITS.displayNameMax);
  if (!cleanName) return;
  const userRef = doc(db, 'users', uid);
  try {
    const batch = writeBatch(db);
    batch.update(userRef, {
      displayName: cleanName,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

// =========================================================
// Credit Recharge Requests & Prepaid Voucher Codes
// =========================================================

export async function fetchMyRechargeRequests(
  uid: string,
): Promise<RechargeRequest[]> {
  const colPath = 'rechargeRequests';
  try {
    const q = query(
      collection(db, colPath),
      where('ownerId', '==', uid),
      limit(30),
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<RechargeRequest, 'id'>),
    }));
    items.sort(
      (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0),
    );
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function fetchAllRechargeRequestsForAdmin(): Promise<
  RechargeRequest[]
> {
  const colPath = 'rechargeRequests';
  try {
    const q = query(collection(db, colPath), limit(50));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<RechargeRequest, 'id'>),
    }));
    items.sort(
      (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0),
    );
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function submitRechargeRequest(params: {
  profile: UserProfile;
  pkg: CreditPackage;
  paymentMethod: PaymentMethod;
  senderReference: string;
  transferRef: string;
  note?: string;
  proof?: {
    dataUrl: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    sizeBytes: number;
  } | null;
}): Promise<string> {
  const {
    profile,
    pkg,
    paymentMethod,
    senderReference,
    transferRef,
    note,
    proof,
  } = params;
  const reqRef = doc(collection(db, 'rechargeRequests'));
  try {
    const batch = writeBatch(db);
    batch.set(reqRef, {
      ownerId: profile.uid,
      ownerName: truncate(
        profile.displayName || 'صانع محتوى',
        BLUEPRINT_LIMITS.displayNameMax,
      ),
      packageId: pkg.id,
      credits: pkg.credits,
      priceCents: pkg.priceCents,
      paymentMethod,
      senderReference: truncate(senderReference, BLUEPRINT_LIMITS.rechargeSenderMax),
      transferRef: truncate(transferRef, BLUEPRINT_LIMITS.rechargeRefMax),
      note: truncate(note || '', BLUEPRINT_LIMITS.rechargeNoteMax),
      status: 'pending',
      adminNote: '',
      hasProof: Boolean(proof),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (proof) {
      const proofRef = doc(db, 'rechargeRequests', reqRef.id, 'proofs', 'receipt');
      batch.set(proofRef, {
        ownerId: profile.uid,
        requestId: reqRef.id,
        mimeType: proof.mimeType,
        dataUrl: proof.dataUrl,
        sizeBytes: Math.min(BLUEPRINT_LIMITS.proofMaxDataUrlLen, Math.max(16, Math.round(proof.sizeBytes))),
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return reqRef.id;
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `rechargeRequests/${reqRef.id}`,
    );
  }
}

export async function fetchRechargeProof(
  requestId: string,
): Promise<RechargeProof | null> {
  const path = `rechargeRequests/${requestId}/proofs/receipt`;
  try {
    const snap = await getDoc(doc(db, 'rechargeRequests', requestId, 'proofs', 'receipt'));
    if (!snap.exists()) return null;
    return snap.data() as RechargeProof;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function cancelRechargeRequest(
  requestId: string,
  hasProof?: boolean,
): Promise<void> {
  const ref = doc(db, 'rechargeRequests', requestId);
  try {
    const batch = writeBatch(db);
    if (hasProof) {
      batch.delete(doc(db, 'rechargeRequests', requestId, 'proofs', 'receipt'));
    }
    batch.delete(ref);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `rechargeRequests/${requestId}`,
    );
  }
}

export async function approveRechargeRequest(params: {
  request: RechargeRequest;
  adminNote?: string;
}): Promise<void> {
  const { request, adminNote } = params;
  const reqRef = doc(db, 'rechargeRequests', request.id);
  const targetUserRef = doc(db, 'users', request.ownerId);
  const txRef = doc(collection(db, 'creditTransactions'));

  try {
    const targetSnap = await getDoc(targetUserRef);
    if (!targetSnap.exists()) {
      throw new Error('USER_NOT_FOUND');
    }
    const targetData = targetSnap.data() as UserProfile;

    const batch = writeBatch(db);
    batch.update(reqRef, {
      status: 'approved',
      adminNote: truncate(adminNote || 'تم تأكيد التحويل وإضافة النقاط', BLUEPRINT_LIMITS.adminNoteMax),
      updatedAt: serverTimestamp(),
    });

    batch.update(targetUserRef, {
      credits: targetData.credits + request.credits,
      lastActionCampaignId: request.id,
      updatedAt: serverTimestamp(),
    });

    batch.set(txRef, {
      ownerId: request.ownerId,
      amount: request.credits,
      kind: 'credit_purchase',
      label: truncate(
        `شحن رصيد: +${request.credits} نقطة (طلب ${request.transferRef})`,
        BLUEPRINT_LIMITS.transactionLabelMax,
      ),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `rechargeRequests/${request.id}`,
    );
  }
}

export async function rejectRechargeRequest(params: {
  request: RechargeRequest;
  adminNote?: string;
}): Promise<void> {
  const { request, adminNote } = params;
  const reqRef = doc(db, 'rechargeRequests', request.id);
  try {
    const batch = writeBatch(db);
    batch.update(reqRef, {
      status: 'rejected',
      adminNote: truncate(adminNote || 'لم يتم العثور على التحويل', BLUEPRINT_LIMITS.adminNoteMax),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `rechargeRequests/${request.id}`,
    );
  }
}

export async function redeemVoucherCode(params: {
  profile: UserProfile;
  rawCode: string;
}): Promise<number> {
  const { profile, rawCode } = params;
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (
    code.length < BLUEPRINT_LIMITS.voucherMin ||
    code.length > BLUEPRINT_LIMITS.voucherMax ||
    !BLUEPRINT_LIMITS.voucherPattern.test(code)
  ) {
    throw new Error('VOUCHER_INVALID');
  }

  const voucherRef = doc(db, 'voucherCodes', code);
  const voucherSnap = await getDoc(voucherRef);
  if (!voucherSnap.exists()) {
    throw new Error('VOUCHER_NOT_FOUND');
  }

  const voucher = voucherSnap.data() as VoucherCode;
  if (voucher.used) {
    throw new Error('VOUCHER_USED');
  }

  const userRef = doc(db, 'users', profile.uid);
  const txRef = doc(collection(db, 'creditTransactions'));

  try {
    const batch = writeBatch(db);
    batch.update(voucherRef, {
      used: true,
      usedBy: profile.uid,
      usedDate: getLocalDateKey(),
      updatedAt: serverTimestamp(),
    });

    batch.update(userRef, {
      credits: profile.credits + voucher.credits,
      lastActionCampaignId: code,
      updatedAt: serverTimestamp(),
    });

    batch.set(txRef, {
      ownerId: profile.uid,
      amount: voucher.credits,
      kind: 'voucher_redeem',
      label: truncate(
        `شحن بكود قسيمة: ${code}`,
        BLUEPRINT_LIMITS.transactionLabelMax,
      ),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return voucher.credits;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `voucherCodes/${code}`);
  }
}

export async function fetchVoucherCodesForAdmin(): Promise<VoucherCode[]> {
  const colPath = 'voucherCodes';
  try {
    const q = query(collection(db, colPath), limit(50));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as VoucherCode);
    items.sort(
      (a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0),
    );
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function createVoucherCodeForAdmin(params: {
  adminUid: string;
  credits: number;
  customCode?: string;
}): Promise<VoucherCode> {
  const { adminUid, credits, customCode } = params;
  const clampedCredits = Math.min(50000, Math.max(50, Math.floor(credits)));
  const randomSuffix = Math.random().toString(36).slice(2, 8).toUpperCase().replace(/[^A-Z0-9]/g, 'X');
  const code = (customCode?.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || `YTX${clampedCredits}${randomSuffix}`).slice(0, BLUEPRINT_LIMITS.voucherMax);

  if (code.length < BLUEPRINT_LIMITS.voucherMin) {
    throw new Error('VOUCHER_INVALID');
  }

  const ref = doc(db, 'voucherCodes', code);
  try {
    const batch = writeBatch(db);
    batch.set(ref, {
      code,
      credits: clampedCredits,
      createdBy: adminUid,
      used: false,
      usedBy: '',
      usedDate: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return {
      code,
      credits: clampedCredits,
      createdBy: adminUid,
      used: false,
      usedBy: '',
      usedDate: '',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `voucherCodes/${code}`);
  }
}
