import { useMemo, useState, type FormEvent } from 'react';
import {
  CheckSquare,
  Edit3,
  Pause,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Square,
  Trash2,
  UserCog,
  X,
} from 'lucide-react';
import {
  ALL_STAFF_PERMISSIONS,
  STAFF_PERMISSION_LABELS,
  STAFF_PERMISSIONS_META,
  type StaffMember,
  type StaffPermission,
  type UserProfile,
} from '../types';
import {
  removeStaffMember,
  saveStaffMember,
  toggleStaffMemberActive,
} from '../services/adminService';

interface AdminStaffTabProps {
  adminProfile: UserProfile;
  users: UserProfile[];
  staffMembers: StaffMember[];
  onRefresh: () => Promise<void>;
  onNotify: (
    message: string,
    type?: 'success' | 'error' | 'info' | 'warning',
  ) => void;
}

const ROLE_PRESETS: { label: string; perms: StaffPermission[] }[] = [
  { label: 'مشرف طلبات الشحن', perms: ['recharges'] },
  { label: 'مراقب الحملات والأعضاء', perms: ['campaigns', 'users'] },
  { label: 'مسؤول الإلغاءات والاسترداد', perms: ['cancellations', 'campaigns'] },
  { label: 'مسؤول العروض والتسويق', perms: ['offers'] },
  { label: 'مسؤول التسعير', perms: ['pricing'] },
];

export function AdminStaffTab({
  adminProfile,
  users,
  staffMembers,
  onRefresh,
  onNotify,
}: AdminStaffTabProps) {
  const [userSearch, setUserSearch] = useState('');
  const [selectedUid, setSelectedUid] = useState('');
  const [roleLabel, setRoleLabel] = useState('مشرف طلبات الشحن');
  const [selectedPerms, setSelectedPerms] = useState<StaffPermission[]>(['recharges']);
  const [note, setNote] = useState('');
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);

  const existingStaffUids = useMemo(
    () => new Set(staffMembers.map((s) => s.uid)),
    [staffMembers],
  );

  const candidateUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users
      .filter((u) => {
        if (u.uid === adminProfile.uid) return false;
        if (!editingStaff && existingStaffUids.has(u.uid)) return false;
        if (!q) return true;
        return (
          u.displayName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [users, adminProfile.uid, existingStaffUids, userSearch, editingStaff]);

  const selectedUser = useMemo(() => {
    if (editingStaff) {
      return {
        uid: editingStaff.uid,
        displayName: editingStaff.displayName,
        email: editingStaff.email,
      };
    }
    const found = users.find((u) => u.uid === selectedUid);
    return found
      ? { uid: found.uid, displayName: found.displayName, email: found.email }
      : null;
  }, [editingStaff, users, selectedUid]);

  const togglePerm = (perm: StaffPermission) => {
    setSelectedPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  };

  const resetForm = () => {
    setEditingStaff(null);
    setSelectedUid('');
    setUserSearch('');
    setRoleLabel('مشرف طلبات الشحن');
    setSelectedPerms(['recharges']);
    setNote('');
  };

  const startEdit = (member: StaffMember) => {
    setEditingStaff(member);
    setSelectedUid(member.uid);
    setRoleLabel(member.roleLabel);
    setSelectedPerms(member.permissions);
    setNote(member.note);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedUser) {
      onNotify('اختر عضواً من القائمة أولاً لإضافته كمشرف.', 'warning');
      return;
    }
    if (selectedPerms.length === 0) {
      onNotify('حدد مهمة واحدة على الأقل لهذا المشرف.', 'warning');
      return;
    }
    if (roleLabel.trim().length < 2) {
      onNotify('أدخل مسمى وظيفي واضح للمشرف (حرفين على الأقل).', 'warning');
      return;
    }

    setSaving(true);
    try {
      await saveStaffMember({
        adminUid: adminProfile.uid,
        targetUser: selectedUser,
        roleLabel,
        permissions: selectedPerms,
        note,
        active: editingStaff ? editingStaff.active : true,
      });
      onNotify(
        editingStaff
          ? `تم تحديث صلاحيات المشرف ${selectedUser.displayName} بنجاح`
          : `تمت إضافة ${selectedUser.displayName} كمشرف بنجاح`,
        'success',
      );
      resetForm();
      await onRefresh();
    } catch {
      onNotify('تعذر حفظ بيانات المشرف. حاول مرة أخرى.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (member: StaffMember) => {
    setBusyUid(member.uid);
    try {
      await toggleStaffMemberActive(member.uid, !member.active);
      onNotify(
        member.active
          ? `تم إيقاف صلاحيات المشرف ${member.displayName} مؤقتاً`
          : `تم إعادة تفعيل صلاحيات المشرف ${member.displayName}`,
        'info',
      );
      await onRefresh();
    } catch {
      onNotify('تعذر تحديث حالة المشرف.', 'error');
    } finally {
      setBusyUid(null);
    }
  };

  const handleDelete = async (member: StaffMember) => {
    setBusyUid(member.uid);
    try {
      await removeStaffMember(member.uid);
      if (editingStaff?.uid === member.uid) {
        resetForm();
      }
      setConfirmDeleteUid(null);
      onNotify(`تمت إزالة ${member.displayName} من قائمة المشرفين`, 'info');
      await onRefresh();
    } catch {
      onNotify('تعذر حذف المشرف.', 'error');
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Add / Edit Moderator Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#E50914]/10 text-[#E50914] flex items-center justify-center shrink-0">
              <UserCog className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold">
                {editingStaff
                  ? `تعديل صلاحيات: ${editingStaff.displayName}`
                  : 'إضافة مشرف جديد وتحديد مهامه'}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                المشرف لا يرى في لوحة الإدارة إلا الأقسام المحددة له، وتُطبَّق الصلاحيات فورياً في قواعد الأمان.
              </p>
            </div>
          </div>

          {editingStaff && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] text-xs font-bold hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <X className="w-3.5 h-3.5" />
              <span>إلغاء التعديل</span>
            </button>
          )}
        </div>

        {/* Select Member (only when adding new) */}
        {!editingStaff && (
          <div className="space-y-2">
            <label className="block text-xs font-bold">
              1. اختر العضو المسجّل على المنصة
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute right-3 top-2.5" />
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="ابحث بالاسم أو البريد الإلكتروني..."
                className="w-full pr-9 pl-3 py-2 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm"
              />
            </div>

            {selectedUser ? (
              <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300 truncate">
                    {selectedUser.displayName}
                  </p>
                  <p dir="ltr" className="text-xs font-mono text-zinc-500 truncate text-right">
                    {selectedUser.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedUid('')}
                  className="text-xs font-bold text-zinc-600 dark:text-zinc-300 hover:text-red-500 shrink-0"
                >
                  تغيير
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto p-1">
                {candidateUsers.length === 0 ? (
                  <p className="col-span-full text-xs text-zinc-500 py-3 text-center">
                    لا يوجد أعضاء مطابقون غير مضافين كمشرفين حالياً.
                  </p>
                ) : (
                  candidateUsers.map((u) => (
                    <button
                      key={u.uid}
                      type="button"
                      onClick={() => setSelectedUid(u.uid)}
                      className="text-right p-2.5 rounded-xl border border-zinc-950/[0.08] dark:border-white/[0.08] hover:border-[#E50914] bg-zinc-50 dark:bg-[#18181D] transition-colors min-w-0"
                    >
                      <p className="text-xs font-bold truncate">{u.displayName}</p>
                      <p dir="ltr" className="text-[11px] font-mono text-zinc-500 truncate text-right">
                        {u.email}
                      </p>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {/* Role Label + Quick Presets */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="staff-role" className="block text-xs font-bold">
              2. المسمى الوظيفي للمشرف
            </label>
            <input
              id="staff-role"
              type="text"
              required
              minLength={2}
              maxLength={60}
              value={roleLabel}
              onChange={(e) => setRoleLabel(e.target.value)}
              placeholder="مثال: مشرف طلبات الشحن"
              className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm font-semibold"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="staff-note" className="block text-xs font-bold">
              ملاحظة إدارية داخلية (اختياري)
            </label>
            <input
              id="staff-note"
              type="text"
              maxLength={240}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="مثال: متابعة الشحن بالفترة المسائية"
              className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] bg-zinc-50 dark:bg-[#18181D] text-sm"
            />
          </div>
        </div>

        {/* Role Presets */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-zinc-500">قوالب جاهزة:</span>
          {ROLE_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setRoleLabel(preset.label);
                setSelectedPerms(preset.perms);
              }}
              className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#18181D] hover:border-[#E50914] text-[11px] font-bold transition-colors"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Permission Checkboxes */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold">
              3. المهام والصلاحيات المسموحة ({selectedPerms.length} / {ALL_STAFF_PERMISSIONS.length})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedPerms([...ALL_STAFF_PERMISSIONS])}
                className="text-[11px] font-bold text-[#E50914] hover:underline"
              >
                تحديد الكل
              </button>
              <span className="text-zinc-300 dark:text-zinc-700">|</span>
              <button
                type="button"
                onClick={() => setSelectedPerms([])}
                className="text-[11px] font-bold text-zinc-500 hover:underline"
              >
                مسح
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {STAFF_PERMISSIONS_META.map((perm) => {
              const checked = selectedPerms.includes(perm.key);
              return (
                <button
                  key={perm.key}
                  type="button"
                  onClick={() => togglePerm(perm.key)}
                  className={`text-right p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
                    checked
                      ? 'bg-[#E50914]/[0.06] border-[#E50914] text-zinc-900 dark:text-white'
                      : 'bg-zinc-50 dark:bg-[#18181D] border-zinc-950/[0.08] dark:border-white/[0.08] hover:border-zinc-400 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {checked ? (
                    <CheckSquare className="w-4 h-4 text-[#E50914] shrink-0 mt-0.5" />
                  ) : (
                    <Square className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold">{perm.label}</p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                      {perm.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="submit"
          disabled={saving || !selectedUser || selectedPerms.length === 0}
          className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[#E50914] hover:bg-[#C40812] text-white text-sm font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Plus className="w-4 h-4" />
          <span>
            {saving
              ? 'جارٍ الحفظ...'
              : editingStaff
                ? 'حفظ تعديلات الصلاحيات'
                : 'إضافة المشرف وتفعيل مهامه'}
          </span>
        </button>
      </form>

      {/* Current Staff Directory */}
      <div className="bg-white dark:bg-[#111114] border border-zinc-950/[0.08] dark:border-white/[0.08] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-950/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-2">
          <h3 className="font-display font-bold text-sm">
            فريق الإدارة والمشرفين ({staffMembers.length + 1})
          </h3>
          <span className="text-[11px] text-zinc-500">
            إدارة المشرفين محصورة بالمالك الرئيسي فقط
          </span>
        </div>

        <div className="divide-y divide-zinc-950/[0.07] dark:divide-white/[0.07]">
          {/* Super Admin Owner Row */}
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-50/70 dark:bg-[#141418]">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-zinc-950 text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-[#E50914]" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">
                  {adminProfile.displayName}{' '}
                  <span className="text-[11px] font-bold text-[#E50914]">
                    (المشرف الرئيسي)
                  </span>
                </p>
                <p dir="ltr" className="text-xs font-mono text-zinc-500 truncate text-right">
                  {adminProfile.email}
                </p>
              </div>
            </div>
            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
              كامل الصلاحيات + إدارة المشرفين
            </span>
          </div>

          {staffMembers.length === 0 ? (
            <div className="p-10 text-center text-sm text-zinc-500">
              لم تضف أي مشرفين مساعدين بعد. استخدم النموذج أعلاه لاختيار عضو وتحديد مهامه.
            </div>
          ) : (
            staffMembers.map((member) => {
              const isBusy = busyUid === member.uid;
              const isConfirming = confirmDeleteUid === member.uid;
              return (
                <div
                  key={member.uid}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold truncate">{member.displayName}</p>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                        {member.roleLabel}
                      </span>
                      <span
                        className={`text-[11px] font-bold ${
                          member.active
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {member.active ? 'نشط' : 'موقوف مؤقتاً'}
                      </span>
                    </div>
                    <p dir="ltr" className="text-xs font-mono text-zinc-500 truncate text-right">
                      {member.email}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {member.permissions.map((perm) => (
                        <span
                          key={perm}
                          className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#E50914]/10 text-[#E50914]"
                        >
                          {STAFF_PERMISSION_LABELS[perm]}
                        </span>
                      ))}
                    </div>
                    {member.note && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        ملاحظة: {member.note}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => startEdit(member)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] hover:border-[#E50914] text-xs font-bold disabled:opacity-50"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>تعديل</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleActive(member)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] hover:border-amber-500 hover:text-amber-500 text-xs font-bold disabled:opacity-50"
                    >
                      {member.active ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          <span>إيقاف</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          <span>تفعيل</span>
                        </>
                      )}
                    </button>

                    {isConfirming ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(member)}
                          className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-50"
                        >
                          {isBusy ? '...' : 'تأكيد الإزالة'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteUid(null)}
                          className="px-2.5 py-1.5 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] text-xs font-bold"
                        >
                          تراجع
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteUid(member.uid)}
                        aria-label={`إزالة ${member.displayName}`}
                        className="p-2 rounded-xl border border-zinc-950/[0.12] dark:border-white/[0.12] hover:border-red-500 hover:text-red-500 transition-colors disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
