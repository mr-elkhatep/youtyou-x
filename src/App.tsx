import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleProvider } from './lib/firebase';
import {
  claimDailyBonus,
  claimReferralBonusAtomic,
  completeCommunityCampaign,
  completeStarterTask,
  createCampaign,
  deleteCampaignWithRefund,
  ensureReferralCodePublished,
  ensureUserProfile,
  fetchCompletedCampaignIds,
  fetchCompletedTargets,
  fetchDailyStats,
  fetchRecentTransactions,
  fetchStarterCompletions,
  normalizeReferralCode,
  subscribeActiveCampaigns,
  subscribeUserCampaigns,
  subscribeUserProfile,
  toggleCampaignStatus,
  updateDisplayName,
} from './services/firestoreService';
import {
  fetchDailyBonusConfig,
  fetchMyCancellationRequests,
  fetchPricingConfig,
  submitCancellationRequest,
  subscribeAllCancellationRequestsForAdmin,
  subscribeAllRechargeRequestsForAdmin,
  subscribeMyStaffRecord,
  withdrawCancellationRequest,
} from './services/adminService';
import { getLocalDateKey } from './lib/validation';
import {
  ADMIN_EMAIL,
  REFERRAL_JOIN_BONUS,
  REFERRAL_OWNER_BONUS,
  getEffectivePermissions,
  type AppSection,
  type Campaign,
  type CampaignType,
  type CancellationRequest,
  type CreditTransaction,
  type DailyBonusConfig,
  type DailyStat,
  type PricingConfig,
  type RechargeRequest,
  type StaffMember,
  type StarterTask,
  type UserProfile,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BrandMark } from './components/BrandMark';
import { AuthView } from './components/AuthView';
import { AppShell } from './components/AppShell';
import {
  AdminShell,
  canAccessAdminTab,
  getFirstAllowedAdminTab,
  type AdminTab,
} from './components/AdminShell';
import { DashboardView } from './components/DashboardView';
import { EarnView } from './components/EarnView';
import { BuyCreditsView } from './components/BuyCreditsView';
import { AddCampaignView } from './components/AddCampaignView';
import { MyCampaignsView } from './components/MyCampaignsView';
import { ReferralsView } from './components/ReferralsView';
import { AdminView } from './components/AdminView';
import { Ban, LogOut } from 'lucide-react';
import {
  ToastContainer,
  type ToastItem,
  type ToastType,
} from './components/ToastContainer';

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<AppSection>('dashboard');
  const [portalMode, setPortalMode] = useState<'user' | 'admin'>(() =>
    window.location.hash === '#app' ? 'user' : 'admin',
  );
  const [adminTab, setAdminTab] = useState<AdminTab>('overview');
  const [adminRecharges, setAdminRecharges] = useState<RechargeRequest[]>([]);
  const [adminCancellations, setAdminCancellations] = useState<
    CancellationRequest[]
  >([]);
  const [staffRecord, setStaffRecord] = useState<StaffMember | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('ytx_theme');
    return saved ? saved === 'dark' : true;
  });

  const [userCampaigns, setUserCampaigns] = useState<Campaign[]>([]);
  const [activeCampaigns, setActiveCampaigns] = useState<Campaign[]>([]);
  const [completedCampaignIds, setCompletedCampaignIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [completedStarterIds, setCompletedStarterIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [completedTargetKeys, setCompletedTargetKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const [dailyStats, setDailyStats] = useState<DailyStat[]>([]);
  const [transactions, setTransactions] = useState<CreditTransaction[]>([]);
  const [dailyBonusConfig, setDailyBonusConfig] =
    useState<DailyBonusConfig | null>(null);
  const [pricingConfig, setPricingConfig] = useState<PricingConfig | null>(null);
  const [myCancellationRequests, setMyCancellationRequests] = useState<
    CancellationRequest[]
  >([]);
  const [loadingSecondary, setLoadingSecondary] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingRefCode, setPendingRefCode] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = normalizeReferralCode(params.get('ref') || '');
      if (fromUrl.length >= 4 && fromUrl.length <= 24) {
        localStorage.setItem('ytx_pending_ref', fromUrl);
        return fromUrl;
      }
      const saved = normalizeReferralCode(
        localStorage.getItem('ytx_pending_ref') || '',
      );
      return saved.length >= 4 && saved.length <= 24 ? saved : '';
    } catch {
      return '';
    }
  });
  const claimingRefLock = useRef(false);

  // Clean ?ref= query parameter from URL after saving it locally
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('ref')) {
        url.searchParams.delete('ref');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      // Ignore history API restrictions
    }
  }, []);

  // Apply theme class to <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    localStorage.setItem('ytx_theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  const showToast = useCallback((message: string, type: ToastType = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const ensured = await ensureUserProfile(user);
          setProfile(ensured);
          void ensureReferralCodePublished(ensured).catch(() => undefined);

          let savedRef = '';
          try {
            savedRef = normalizeReferralCode(
              localStorage.getItem('ytx_pending_ref') || '',
            );
          } catch {
            savedRef = '';
          }

          if (savedRef.length >= 4 && savedRef.length <= 24 && !claimingRefLock.current) {
            claimingRefLock.current = true;
            try {
              const result = await claimReferralBonusAtomic({
                profile: ensured,
                rawCode: savedRef,
              });
              try {
                localStorage.removeItem('ytx_pending_ref');
              } catch {
                // Ignore storage errors
              }
              setPendingRefCode('');
              if (result.applied) {
                showToast(
                  `مبروك! حصلت على +${REFERRAL_JOIN_BONUS} نقطة للانضمام عبر رابط الإحالة، وحصل صاحب الإحالة على +${REFERRAL_OWNER_BONUS} نقطة!`,
                  'success',
                );
                void fetchRecentTransactions(ensured.uid)
                  .then((txList) => setTransactions(txList))
                  .catch(() => undefined);
              }
            } catch (refError) {
              const code = refError instanceof Error ? refError.message : '';
              try {
                localStorage.removeItem('ytx_pending_ref');
              } catch {
                // Ignore storage errors
              }
              setPendingRefCode('');
              if (code === 'REF_SELF') {
                showToast('لا يمكنك استخدام رابط الإحالة الخاص بك.', 'warning');
              } else if (code === 'REF_NOT_FOUND') {
                showToast('كود الإحالة غير صالح أو غير موجود.', 'warning');
              }
            } finally {
              claimingRefLock.current = false;
            }
          }
        } catch {
          showToast('تعذر تحميل ملف الحساب. يرجى المحاولة مجدداً.', 'error');
        }
      } else {
        setProfile(null);
        setUserCampaigns([]);
        setActiveCampaigns([]);
        setCompletedCampaignIds(new Set());
        setCompletedStarterIds(new Set());
        setCompletedTargetKeys(new Set());
        setDailyStats([]);
        setTransactions([]);
        setDailyBonusConfig(null);
        setPricingConfig(null);
        setMyCancellationRequests([]);
        setAdminRecharges([]);
        setAdminCancellations([]);
        setStaffRecord(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [showToast]);

  const uid = firebaseUser?.uid;
  const isSuperAdmin =
    (profile?.email ?? '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
  const isActiveModerator = Boolean(staffRecord && staffRecord.active);
  const hasPortalAccess = isSuperAdmin || isActiveModerator;
  const effectivePermissions = useMemo(
    () => getEffectivePermissions(isSuperAdmin, staffRecord),
    [isSuperAdmin, staffRecord],
  );
  const canSeeRecharges = isSuperAdmin || effectivePermissions.has('recharges');
  const canSeeCancellations =
    isSuperAdmin || effectivePermissions.has('cancellations');

  // Real-time subscriptions strictly gated on authReady & uid
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsubProfile = subscribeUserProfile(uid, (data) => {
      if (data) setProfile(data);
    });
    const unsubUserCamps = subscribeUserCampaigns(uid, (camps) => {
      setUserCampaigns(camps);
    });
    const unsubActiveCamps = subscribeActiveCampaigns((camps) => {
      setActiveCampaigns(camps);
    });
    const unsubStaff = subscribeMyStaffRecord(uid, (record) => {
      setStaffRecord(record);
    });
    return () => {
      unsubProfile();
      unsubUserCamps();
      unsubActiveCamps();
      unsubStaff();
    };
  }, [authReady, uid]);

  // Real-time admin queues (strictly gated on actual permission!)
  useEffect(() => {
    if (!authReady || !uid || !canSeeRecharges) {
      setAdminRecharges([]);
      return;
    }
    const unsubRecharges = subscribeAllRechargeRequestsForAdmin(
      (items) => setAdminRecharges(items),
      () => undefined,
    );
    return () => {
      unsubRecharges();
    };
  }, [authReady, uid, canSeeRecharges]);

  useEffect(() => {
    if (!authReady || !uid || !canSeeCancellations) {
      setAdminCancellations([]);
      return;
    }
    const unsubCancels = subscribeAllCancellationRequestsForAdmin((items) =>
      setAdminCancellations(items),
    );
    return () => {
      unsubCancels();
    };
  }, [authReady, uid, canSeeCancellations]);

  // Ensure moderators always stay inside a permitted tab
  useEffect(() => {
    if (!hasPortalAccess) return;
    if (!canAccessAdminTab(adminTab, isSuperAdmin, effectivePermissions)) {
      setAdminTab(getFirstAllowedAdminTab(isSuperAdmin, effectivePermissions));
    }
  }, [hasPortalAccess, isSuperAdmin, staffRecord, adminTab, effectivePermissions]);

  const openAdminPortal = useCallback(() => {
    setPortalMode('admin');
    window.location.hash = '#admin';
  }, []);

  const openUserApp = useCallback(() => {
    setPortalMode('user');
    setActiveSection('dashboard');
    window.location.hash = '#app';
  }, []);

  // One-time secondary fetches (quota-efficient)
  const refreshSecondaryData = useCallback(async (userId: string) => {
    setLoadingSecondary(true);
    try {
      const [
        starterList,
        targetList,
        statsList,
        txList,
        bonusCfg,
        pricingCfg,
        cancelList,
      ] = await Promise.all([
        fetchStarterCompletions(userId),
        fetchCompletedTargets(userId),
        fetchDailyStats(userId),
        fetchRecentTransactions(userId),
        fetchDailyBonusConfig(),
        fetchPricingConfig(),
        fetchMyCancellationRequests(userId),
      ]);
      setCompletedStarterIds(new Set(starterList));
      setCompletedTargetKeys(new Set(targetList));
      setDailyStats(statsList);
      setTransactions(txList);
      setDailyBonusConfig(bonusCfg);
      setPricingConfig(pricingCfg);
      setMyCancellationRequests(cancelList);
    } catch {
      // Errors surfaced via structured handler
    } finally {
      setLoadingSecondary(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady || !uid) return;
    void refreshSecondaryData(uid);
  }, [authReady, uid, refreshSecondaryData]);

  // Sync per-user completion receipts for visible community campaigns (merge to avoid flicker)
  useEffect(() => {
    if (!authReady || !uid || activeCampaigns.length === 0) return;
    const otherCampaignIds = activeCampaigns
      .filter((c) => c.ownerId !== uid)
      .map((c) => c.id);
    if (otherCampaignIds.length === 0) return;
    let cancelled = false;
    void fetchCompletedCampaignIds(uid, otherCampaignIds)
      .then((ids) => {
        if (cancelled || ids.size === 0) return;
        setCompletedCampaignIds((prev) => {
          const merged = new Set(prev);
          ids.forEach((id) => merged.add(id));
          return merged;
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [authReady, uid, activeCampaigns]);

  const handleSignInGoogle = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('تم تسجيل الدخول بنجاح!', 'success');
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code: string }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('المتصفح حظر النافذة المنبثقة. يرجى السماح بها ثم إعادة المحاولة.');
      } else {
        setAuthError('حدث خطأ أثناء تسجيل الدخول بحساب Google. حاول مرة أخرى.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setActiveSection('dashboard');
    showToast('تم تسجيل الخروج بنجاح', 'info');
  };

  const getTodayStat = () => {
    const todayKey = getLocalDateKey();
    return dailyStats.find((s) => s.dateKey === todayKey) ?? null;
  };

  const handleCreateCampaign = async (params: {
    title: string;
    url: string;
    type: CampaignType;
    target: number;
    watchSeconds?: number;
  }) => {
    if (!profile) return;
    await createCampaign({ profile, ...params });
    showToast('تم إطلاق الحملة بنجاح وخصم النقاط!', 'success');
    await refreshSecondaryData(profile.uid);
    setActiveSection('my-campaigns');
  };

  const handleToggleCampaignStatus = async (camp: Campaign) => {
    await toggleCampaignStatus(camp);
    showToast(
      camp.status === 'active'
        ? 'تم إيقاف الحملة مؤقتاً'
        : 'تم استئناف الحملة بنجاح',
      'info',
    );
  };

  const handleDeleteCompletedCampaign = async (camp: Campaign) => {
    if (!profile) return;
    await deleteCampaignWithRefund(profile, camp);
    showToast('تم حذف الحملة المكتملة بنجاح', 'info');
    await refreshSecondaryData(profile.uid);
  };

  const handleRequestCancelCampaign = async (camp: Campaign, reason: string) => {
    if (!profile) return;
    try {
      await submitCancellationRequest({ profile, campaign: camp, reason });
      showToast(
        'تم إرسال طلب إلغاء الحملة ورد النقاط للإدارة بنجاح.',
        'success',
      );
      await refreshSecondaryData(profile.uid);
    } catch {
      showToast('تعذر إرسال طلب الإلغاء. حاول مرة أخرى.', 'error');
    }
  };

  const handleWithdrawCancelRequest = async (requestId: string) => {
    if (!profile) return;
    try {
      await withdrawCancellationRequest(requestId);
      setMyCancellationRequests((prev) =>
        prev.filter((r) => r.id !== requestId),
      );
      showToast('تم سحب طلب الإلغاء بنجاح.', 'info');
    } catch {
      showToast('تعذر سحب طلب الإلغاء.', 'error');
    }
  };

  const handleCompleteCommunity = useCallback(
    async (campaign: Campaign) => {
      if (!profile) return;
      try {
        const result = await completeCommunityCampaign({
          profile,
          campaign,
          existingTodayStat: getTodayStat(),
        });
        setCompletedCampaignIds((prev) => new Set(prev).add(campaign.id));
        setCompletedTargetKeys((prev) => new Set(prev).add(result.targetKey));
        showToast(`أحسنت! أُضيفت +${result.reward} نقطة إلى رصيدك`, 'success');
        await refreshSecondaryData(profile.uid);
      } catch (error) {
        const code = error instanceof Error ? error.message : '';
        if (code === 'ALREADY_COMPLETED') {
          setCompletedCampaignIds((prev) => new Set(prev).add(campaign.id));
          showToast(
            'لقد نفذت هذه المهمة بالفعل، لا يمكن تكرارها أو الحصول على نقاطها مرتين.',
            'warning',
          );
        } else if (code === 'TARGET_ALREADY_COMPLETED') {
          setCompletedCampaignIds((prev) => new Set(prev).add(campaign.id));
          showToast(
            'لقد نفذت مهمة على نفس القناة أو الفيديو مسبقاً، لا يمكن تكرار الاشتراك والنقاط.',
            'warning',
          );
        } else if (code === 'CAMPAIGN_UNAVAILABLE') {
          showToast('هذه الحملة لم تعد نشطة أو وصلت للحد المطلوب.', 'warning');
        } else if (code === 'OWN_CAMPAIGN') {
          showToast('لا يمكنك تنفيذ حملتك الخاصة.', 'warning');
        } else {
          showToast('تعذر حفظ المهمة. يرجى المحاولة مرة أخرى.', 'error');
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profile, dailyStats, refreshSecondaryData, showToast],
  );

  const handleCompleteStarter = useCallback(
    async (task: StarterTask) => {
      if (!profile) return;
      try {
        const result = await completeStarterTask({
          profile,
          task,
          existingTodayStat: getTodayStat(),
        });
        setCompletedStarterIds((prev) => new Set(prev).add(task.id));
        setCompletedTargetKeys((prev) => new Set(prev).add(result.targetKey));
        showToast(`رائع! حصلت على +${result.reward} نقطة`, 'success');
        await refreshSecondaryData(profile.uid);
      } catch (error) {
        const code = error instanceof Error ? error.message : '';
        if (code === 'ALREADY_COMPLETED' || code === 'TARGET_ALREADY_COMPLETED') {
          setCompletedStarterIds((prev) => new Set(prev).add(task.id));
          showToast(
            'لقد أنجزت هذه المهمة من قبل، لا يمكن تكرارها أو كسب نقاطها مجدداً.',
            'warning',
          );
        } else {
          showToast('تعذر حفظ المهمة. يرجى المحاولة مرة أخرى.', 'error');
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profile, dailyStats, refreshSecondaryData, showToast],
  );

  const handleClaimDailyBonus = async () => {
    if (!profile) return;
    try {
      const credited = await claimDailyBonus({
        profile,
        existingTodayStat: getTodayStat(),
      });
      showToast(
        `مبروك! حصلت على ${credited} نقطة مكافأة يومية`,
        'success',
      );
      await refreshSecondaryData(profile.uid);
    } catch {
      showToast('لقد استلمت مكافأة اليوم بالفعل', 'warning');
    }
  };

  const handleUpdateDisplayName = async (newName: string) => {
    if (!profile) return;
    await updateDisplayName(profile.uid, newName);
    showToast('تم تحديث اسم العرض بنجاح', 'success');
  };

  if (!authReady) {
    return (
      <div
        dir="rtl"
        className="min-h-screen flex items-center justify-center bg-[#F6F6F7] dark:bg-[#09090B] text-zinc-950 dark:text-zinc-100"
      >
        <div className="flex flex-col items-center gap-3">
          <BrandMark size="lg" />
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            جارٍ تجهيز حسابك...
          </span>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return (
      <>
        <AuthView
          onSignInGoogle={() => void handleSignInGoogle()}
          signingIn={signingIn}
          errorMessage={authError}
          isDark={isDark}
          onToggleTheme={() => setIsDark((prev) => !prev)}
          pendingRefCode={pendingRefCode}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const isAdmin = profile.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();

  if (profile.banned === true && !isAdmin) {
    return (
      <div
        dir="rtl"
        className="min-h-screen flex items-center justify-center p-6 bg-[#F6F6F7] dark:bg-[#09090B] text-zinc-950 dark:text-zinc-100"
      >
        <div className="max-w-md w-full bg-white dark:bg-[#111114] border border-red-500/25 rounded-xl p-8 text-center space-y-5">
          <div className="w-12 h-12 mx-auto rounded-lg bg-red-500/10 text-red-500 flex items-center justify-center">
            <Ban className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-xl font-extrabold">
              تم إيقاف هذا الحساب مؤقتاً
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              لا يمكنك تنفيذ المهام أو إنشاء الحملات أو شحن النقاط في الوقت الحالي لأن حسابك محظور من قِبل الإدارة.
            </p>
            {profile.banReason && (
              <p className="text-xs font-semibold text-red-600 dark:text-red-400 bg-red-500/[0.08] border border-red-500/20 rounded-lg px-4 py-2.5 mt-2">
                السبب: {profile.banReason}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 text-white text-sm font-bold transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  const pendingRechargesCount = adminRecharges.filter(
    (r) => r.status === 'pending',
  ).length;
  const pendingCancelsCount = adminCancellations.filter(
    (c) => c.status === 'pending',
  ).length;

  // Standalone Admin Portal (Super Admin & Active Moderators with assigned tasks)
  if (hasPortalAccess && portalMode === 'admin') {
    const safeTab = canAccessAdminTab(adminTab, isSuperAdmin, effectivePermissions)
      ? adminTab
      : getFirstAllowedAdminTab(isSuperAdmin, effectivePermissions);
    return (
      <>
        <AdminShell
          profile={profile}
          isSuperAdmin={isSuperAdmin}
          permissions={effectivePermissions}
          roleLabel={staffRecord?.roleLabel}
          activeTab={safeTab}
          onSelectTab={setAdminTab}
          pendingRechargesCount={pendingRechargesCount}
          pendingCancelsCount={pendingCancelsCount}
          onSwitchToUserApp={openUserApp}
          onLogout={() => void handleLogout()}
          isDark={isDark}
          onToggleTheme={() => setIsDark((prev) => !prev)}
        >
          <AdminView
            profile={profile}
            isSuperAdmin={isSuperAdmin}
            permissions={effectivePermissions}
            activeTab={safeTab}
            onChangeTab={setAdminTab}
            dailyBonusConfig={dailyBonusConfig}
            pricingConfig={pricingConfig}
            recharges={adminRecharges}
            cancellations={adminCancellations}
            onDailyBonusUpdated={setDailyBonusConfig}
            onPricingUpdated={setPricingConfig}
            onNotify={showToast}
            onBalanceChanged={() => refreshSecondaryData(profile.uid)}
          />
        </AdminShell>
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <>
      <AppShell
        profile={profile}
        activeSection={activeSection}
        onNavigate={setActiveSection}
        onOpenAdminPortal={hasPortalAccess ? openAdminPortal : undefined}
        onLogout={() => void handleLogout()}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
      >
        {activeSection === 'dashboard' && (
          <DashboardView
            profile={profile}
            userCampaigns={userCampaigns}
            dailyStats={dailyStats}
            transactions={transactions}
            loadingSecondary={loadingSecondary}
            isDark={isDark}
            onNavigate={setActiveSection}
          />
        )}

        {activeSection === 'earn' && (
          <EarnView
            currentUid={profile.uid}
            activeCampaigns={activeCampaigns}
            completedCampaignIds={completedCampaignIds}
            completedStarterIds={completedStarterIds}
            completedTargetKeys={completedTargetKeys}
            pricingConfig={pricingConfig}
            onCompleteCommunity={handleCompleteCommunity}
            onCompleteStarter={handleCompleteStarter}
            onOpenCreateCampaign={() => setActiveSection('add-campaign')}
          />
        )}

        {activeSection === 'buy-credits' && (
          <BuyCreditsView
            profile={profile}
            pricingConfig={pricingConfig}
            onNotify={showToast}
            onBalanceChanged={() => refreshSecondaryData(profile.uid)}
          />
        )}

        {activeSection === 'add-campaign' && (
          <AddCampaignView
            profile={profile}
            pricingConfig={pricingConfig}
            onCreate={handleCreateCampaign}
          />
        )}

        {activeSection === 'my-campaigns' && (
          <MyCampaignsView
            campaigns={userCampaigns}
            cancellationRequests={myCancellationRequests}
            onToggleStatus={handleToggleCampaignStatus}
            onDeleteCompleted={handleDeleteCompletedCampaign}
            onRequestCancel={handleRequestCancelCampaign}
            onWithdrawCancel={handleWithdrawCancelRequest}
            onOpenAdd={() => setActiveSection('add-campaign')}
          />
        )}

        {activeSection === 'referrals' && (
          <ReferralsView
            profile={profile}
            transactions={transactions}
            dailyBonusConfig={dailyBonusConfig}
            onClaimDailyBonus={handleClaimDailyBonus}
            onUpdateName={handleUpdateDisplayName}
            onCopySuccess={() => showToast('تم نسخ رابط الدعوة بنجاح', 'success')}
          />
        )}
      </AppShell>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
