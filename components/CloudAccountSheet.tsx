'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  AccessibleAlert,
  AccessibleBottomSheet,
  AccessibleButton,
} from './ui/AccessiblePrimitives';
import {
  fetchWithTimeout,
  isAbortOrTimeoutError,
  parseJsonSafe,
} from '@/lib/fetch-utils';
import type {
  CloudFamilyBundle,
  CloudFamilyMember,
  CloudFamilyStatePayload,
  CloudFamilyInfo,
  CloudUserInfo,
} from '@/lib/health-db';
import type { AccountRole, FamilyMemberRole } from '@/lib/health-auth';

export interface ActiveCloudSession {
  user: CloudUserInfo;
  family: CloudFamilyInfo | null;
  members: CloudFamilyMember[];
  version: number;
  updatedAt: string;
  updatedByName: string;
}

interface CloudAccountSheetProps {
  open: boolean;
  onClose: () => void;
  session: ActiveCloudSession | null;
  elderMode: boolean;
  getCurrentDemoSnapshot: () => CloudFamilyStatePayload;
  onAuthenticated: (bundle: CloudFamilyBundle) => void;
  onRefreshCloud: () => Promise<void>;
  onLogout: () => Promise<void>;
}

const ROLE_LABELS: Record<AccountRole, string> = {
  PRIMARY_CAREGIVER: '主照顧者',
  CO_CAREGIVER: '共同照顧者',
  GRANDPARENT_CO_CAREGIVER: '長輩協作',
  SELF_CAREE: '就醫本人',
  PHARMACY_PARTNER: '合作藥師',
};

const STORE_LABELS: Record<string, string> = {
  'ph-daan-01': '安康鄰里社區藥局（大安仁愛店）',
  'ph-daan-02': '仁愛康健社區藥局（大安信義店）',
  'ph-daan-03': '敦南樂齡健康藥局（大安科技店）',
  'ph-daan-04': '忠孝長青社區藥局（東區敦化店）',
  'ph-xinyi-01': '松德安心藥局（信義松德店）',
  'ph-zz-01': '南門仁和健保藥局（中正紀念堂店）',
  'ph-zs-01': '松江好鄰居藥局（中山南京店）',
  'ph-songshan-01': '民生幸福社區藥局（松山民生店）',
  'ph-songshan-02': '八德康平健保藥局（松山饒河店）',
  'ph-neihu-01': '瑞光樂活社區藥局（內湖港墘店）',
  'ph-neihu-02': '東湖安心健保藥局（內湖康寧店）',
  'ph-shilin-01': '天母和風社區藥局（士林忠誠店）',
  'ph-beitou-01': '石牌仁心健保藥局（北投榮總店）',
  'ph-wanhua-01': '龍山護康社區藥局（萬華廣州店）',
  'ph-datong-01': '雙連日安健保藥局（大同民生店）',
  'ph-nangang-01': '南港春陽社區藥局（南港軟體店）',
  'ph-wenshan-01': '景美家安健保藥局（文山景中店）',
};

export default function CloudAccountSheet({
  open,
  onClose,
  session,
  elderMode,
  getCurrentDemoSnapshot,
  onAuthenticated,
  onRefreshCloud,
  onLogout,
}: CloudAccountSheetProps) {
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [registerMode, setRegisterMode] = useState<'create' | 'join'>('create');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [familyName, setFamilyName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [memberRole, setMemberRole] = useState<FamilyMemberRole>('CO_CAREGIVER');
  const [importDemoData, setImportDemoData] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'ok' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const resetMessages = () => {
    setError(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    resetMessages();
    setSubmitting(true);
    try {
      const res = await fetchWithTimeout(
        '/api/v1/auth/login',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ email, password }),
        },
        20_000
      );
      const data = await parseJsonSafe<
        Partial<CloudFamilyBundle> & {
          authenticated?: boolean;
          error?: string;
        }
      >(res);
      if (!res.ok || !data.authenticated || !data.user) {
        setError(data.error || '登入失敗，請確認帳號與密碼。');
        return;
      }
      setPassword('');
      onAuthenticated({
        user: data.user,
        family: data.family ?? null,
        members: data.members ?? [],
        state: data.state ?? null,
        version: data.version ?? 0,
        updatedAt: data.updatedAt ?? new Date().toISOString(),
        updatedByName: data.updatedByName ?? data.user.displayName,
      });
      onClose();
    } catch (err) {
      setError(
        isAbortOrTimeoutError(err)
          ? '登入等待較久已逾時，請確認網路連線後再試一次。'
          : '連線異常，請稍後再試。'
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    resetMessages();
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        email,
        password,
        displayName,
      };
      if (registerMode === 'join') {
        payload.inviteCode = inviteCode.trim().toUpperCase();
        payload.role = memberRole;
      } else {
        payload.familyName = familyName.trim() || undefined;
        if (importDemoData) {
          payload.initialState = getCurrentDemoSnapshot();
        }
      }

      const res = await fetchWithTimeout(
        '/api/v1/auth/register',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(payload),
        },
        20_000
      );
      const data = await parseJsonSafe<
        Partial<CloudFamilyBundle> & {
          authenticated?: boolean;
          error?: string;
        }
      >(res);
      if (!res.ok || !data.authenticated || !data.user || !data.family || !data.state) {
        setError(data.error || '註冊失敗，請確認欄位內容。');
        return;
      }
      setPassword('');
      onAuthenticated({
        user: data.user,
        family: data.family,
        members: data.members ?? [],
        state: data.state,
        version: data.version ?? 1,
        updatedAt: data.updatedAt ?? new Date().toISOString(),
        updatedByName: data.updatedByName ?? data.user.displayName,
      });
      onClose();
    } catch (err) {
      setError(
        isAbortOrTimeoutError(err)
          ? '註冊等待較久已逾時，請確認網路連線後再試一次。'
          : '連線異常，請稍後再試。'
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleCopyInviteCode = async () => {
    if (!session?.family) return;
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      try {
        await navigator.clipboard.writeText(session.family.inviteCode);
        setCopyState('ok');
        if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => {
          copyTimerRef.current = null;
          setCopyState('idle');
        }, 2000);
        return;
      } catch {
        // Fallback below
      }
    }
    setCopyState('error');
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopyState('idle');
    }, 3000);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      await onRefreshCloud();
    } catch {
      setError('重新整理雲端資料失敗，請稍後再試。');
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    setError(null);
    try {
      await onLogout();
      onClose();
    } finally {
      setLoggingOut(false);
    }
  };

  const isPartnerSession = session?.user.role === 'PHARMACY_PARTNER';

  return (
    <AccessibleBottomSheet
      open={open}
      onClose={onClose}
      title={
        isPartnerSession
          ? '合作藥局雲端帳號'
          : session
            ? '家庭雲端帳號'
            : '登入帳號（雲端同步）'
      }
      subtitle={
        isPartnerSession
          ? '僅存取本店營運資料，與家庭健康資料完全隔離'
          : session
            ? '健康資料獨立保存，與合作藥局資料完全隔離'
            : '登入或註冊帳號，即可跨裝置同步家人照護紀錄'
      }
    >
      <div className="space-y-4">
        {error && (
          <AccessibleAlert tone="rose" title="操作未完成">
            {error}
          </AccessibleAlert>
        )}

        {session ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#BBE5DF] bg-[#EBF8F6] p-4 space-y-1.5">
              <p className="text-base font-extrabold text-[#1F7A6F] flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span className="truncate">{session.user.displayName}</span>
              </p>
              <p className="text-xs text-[#2B2D42]/80 truncate">
                {session.user.email} · {ROLE_LABELS[session.user.role]}
              </p>
              {isPartnerSession && (
                <p className="text-xs font-semibold text-[#1F7A6F]">
                  {STORE_LABELS[session.user.linkedPharmacyId ?? 'ph-daan-01'] ??
                    '合作社區藥局'}
                </p>
              )}
            </div>

            {!isPartnerSession && session.family && (
              <>
                <div className="rounded-2xl border border-[#EFE6DD] bg-[#FFFFFF] p-4 space-y-2.5">
                  <p className="text-sm font-bold text-[#2B2D42]">
                    家庭：{session.family.name}
                  </p>
                  <p className="text-xs text-[#6B7280] leading-relaxed">
                    傳給尚未註冊的家人：註冊時選擇「加入現有家庭」並輸入這組<strong>帳號群組碼（FAM-...）</strong>，即可共享家人紀錄。若對方已註冊且要共用單一成員檔案，請改用該成員的「單人共用碼（HJZ-...）」。
                  </p>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <code className="flex-1 rounded-xl border border-[#EFE6DD] bg-[#FFFBF7] px-3 py-2.5 text-center font-mono text-base font-extrabold tracking-widest text-[#2B2D42] break-all">
                      {session.family.inviteCode}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyInviteCode()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#2A9D8F] bg-[#EBF8F6] px-3.5 min-h-[44px] text-xs font-bold text-[#1F7A6F] shrink-0"
                    >
                      {copyState === 'ok' ? (
                        <>
                          <Check className="h-4 w-4" />
                          <span>已複製</span>
                        </>
                      ) : copyState === 'error' ? (
                        <>
                          <Copy className="h-4 w-4 text-[#C53030]" />
                          <span>請長按複製</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          <span>複製群組碼</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-[#EFE6DD] bg-[#FFFFFF] p-4 space-y-2">
                  <p className="text-sm font-bold text-[#2B2D42] flex items-center gap-1.5">
                    <Users className="h-4 w-4 text-[#E07A38]" />
                    <span>已連結家庭成員（{session.members.length} 位）</span>
                  </p>
                  <ul className="divide-y divide-[#EFE6DD]">
                    {session.members.map((m) => (
                      <li
                        key={m.userId}
                        className="py-2 flex items-center justify-between text-sm"
                      >
                        <span className="font-semibold text-[#2B2D42]">
                          {m.displayName}
                          {m.userId === session.user.userId ? '（目前登入）' : ''}
                        </span>
                        <span className="text-xs font-bold text-[#6B7280]">
                          {ROLE_LABELS[m.role]}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}

            <div
              className={`grid grid-cols-1 ${
                isPartnerSession ? '' : 'sm:grid-cols-2'
              } gap-2.5`}
            >
              {!isPartnerSession && (
                <AccessibleButton
                  type="button"
                  variant="blue"
                  fullWidth
                  elderMode={elderMode}
                  disabled={refreshing}
                  onClick={() => void handleRefresh()}
                >
                  {refreshing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  <span>重新整理家庭資料</span>
                </AccessibleButton>
              )}

              <AccessibleButton
                type="button"
                variant="secondary"
                fullWidth
                elderMode={elderMode}
                disabled={loggingOut}
                onClick={() => void handleLogout()}
              >
                {loggingOut ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <LogOut className="h-4 w-4" />
                )}
                <span>登出並切換帳號</span>
              </AccessibleButton>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 rounded-2xl bg-[#F5EDE4] p-1 gap-1">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('login');
                  resetMessages();
                }}
                className={`min-h-[44px] rounded-xl text-sm font-bold transition-colors ${
                  authTab === 'login'
                    ? 'bg-[#FFFFFF] text-[#1F7A6F] shadow-xs'
                    : 'text-[#6B7280]'
                }`}
              >
                登入家庭帳號
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('register');
                  resetMessages();
                }}
                className={`min-h-[44px] rounded-xl text-sm font-bold transition-colors ${
                  authTab === 'register'
                    ? 'bg-[#FFFFFF] text-[#1F7A6F] shadow-xs'
                    : 'text-[#6B7280]'
                }`}
              >
                註冊新帳號
              </button>
            </div>

            {authTab === 'login' ? (
              <form onSubmit={(e) => void handleLogin(e)} className="space-y-3">
                <div className="space-y-1">
                  <label
                    htmlFor="sheet-login-email"
                    className="block text-xs font-bold text-[#2B2D42]"
                  >
                    Email
                  </label>
                  <input
                    id="sheet-login-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3.5 min-h-[46px] text-sm text-[#2B2D42]"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="sheet-login-password"
                    className="block text-xs font-bold text-[#2B2D42]"
                  >
                    密碼
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="sheet-login-password"
                      type={showLoginPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="請輸入密碼（至少 8 碼）"
                      className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] pl-3.5 pr-11 min-h-[46px] text-sm text-[#2B2D42]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword((v) => !v)}
                      aria-label={showLoginPassword ? '隱藏密碼' : '顯示密碼'}
                      className="absolute right-1 h-11 w-11 flex items-center justify-center rounded-xl text-[#6B7280] hover:text-[#2B2D42]"
                    >
                      {showLoginPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
                <AccessibleButton
                  type="submit"
                  variant="blue"
                  fullWidth
                  elderMode={elderMode}
                  disabled={submitting}
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Cloud className="h-4 w-4" />
                  )}
                  <span>登入並同步雲端家庭資料</span>
                </AccessibleButton>
              </form>
            ) : (
              <form onSubmit={(e) => void handleRegister(e)} className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRegisterMode('create')}
                    className={`min-h-[44px] rounded-xl border text-xs font-bold px-2 transition-all active:scale-[0.98] ${
                      registerMode === 'create'
                        ? 'border-[#2A9D8F] bg-[#EBF8F6] text-[#1F7A6F]'
                        : 'border-[#EFE6DD] bg-[#FFFFFF] text-[#6B7280]'
                    }`}
                  >
                    建立新家庭
                  </button>
                  <button
                    type="button"
                    onClick={() => setRegisterMode('join')}
                    className={`min-h-[44px] rounded-xl border text-xs font-bold px-2 transition-all active:scale-[0.98] ${
                      registerMode === 'join'
                        ? 'border-[#2A9D8F] bg-[#EBF8F6] text-[#1F7A6F]'
                        : 'border-[#EFE6DD] bg-[#FFFFFF] text-[#6B7280]'
                    }`}
                  >
                    加入現有家庭（群組碼）
                  </button>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="sheet-reg-name"
                    className="block text-xs font-bold text-[#2B2D42]"
                  >
                    顯示姓名
                  </label>
                  <input
                    id="sheet-reg-name"
                    type="text"
                    required
                    maxLength={32}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="例：林雅婷"
                    className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3.5 min-h-[46px] text-sm text-[#2B2D42]"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="sheet-reg-email"
                    className="block text-xs font-bold text-[#2B2D42]"
                  >
                    Email
                  </label>
                  <input
                    id="sheet-reg-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3.5 min-h-[46px] text-sm text-[#2B2D42]"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="sheet-reg-password"
                    className="block text-xs font-bold text-[#2B2D42]"
                  >
                    密碼（至少 8 碼）
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="sheet-reg-password"
                      type={showRegPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="請設定至少 8 個字元的密碼"
                      className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] pl-3.5 pr-11 min-h-[46px] text-sm text-[#2B2D42]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword((v) => !v)}
                      aria-label={showRegPassword ? '隱藏密碼' : '顯示密碼'}
                      className="absolute right-1 h-11 w-11 flex items-center justify-center rounded-xl text-[#6B7280] hover:text-[#2B2D42]"
                    >
                      {showRegPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {registerMode === 'create' ? (
                  <>
                    <div className="space-y-1">
                      <label
                        htmlFor="sheet-reg-family"
                        className="block text-xs font-bold text-[#2B2D42]"
                      >
                        家庭名稱（選填）
                      </label>
                      <input
                        id="sheet-reg-family"
                        type="text"
                        maxLength={40}
                        value={familyName}
                        onChange={(e) => setFamilyName(e.target.value)}
                        placeholder="例：林家照護小隊"
                        className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3.5 min-h-[46px] text-sm text-[#2B2D42]"
                      />
                    </div>
                    <label className="flex items-start gap-2.5 min-h-[44px] rounded-xl border border-[#F6D5BE] bg-[#FFF4EC]/70 p-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={importDemoData}
                        onChange={(e) => setImportDemoData(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-[#E07A38]"
                      />
                      <span className="text-xs text-[#2B2D42] leading-relaxed">
                        <strong>匯入目前裝置的紀錄（選填）</strong>：不勾選則從空白家庭開始建立資料。
                      </span>
                    </label>
                  </>
                ) : (
                  <>
                    <div className="space-y-1">
                      <label
                        htmlFor="sheet-reg-invite"
                        className="block text-xs font-bold text-[#2B2D42]"
                      >
                        帳號群組碼（FAM-...）
                      </label>
                      <input
                        id="sheet-reg-invite"
                        type="text"
                        required
                        value={inviteCode}
                        onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                        placeholder="例：FAM-8K3P-2M9Q"
                        className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3.5 min-h-[46px] font-mono text-sm uppercase tracking-wider text-[#2B2D42]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="sheet-reg-role"
                        className="block text-xs font-bold text-[#2B2D42]"
                      >
                        家庭角色
                      </label>
                      <select
                        id="sheet-reg-role"
                        value={memberRole}
                        onChange={(e) =>
                          setMemberRole(e.target.value as FamilyMemberRole)
                        }
                        className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3.5 min-h-[46px] text-sm text-[#2B2D42]"
                      >
                        <option value="CO_CAREGIVER">共同照顧者</option>
                        <option value="GRANDPARENT_CO_CAREGIVER">長輩協作</option>
                        <option value="SELF_CAREE">就醫本人</option>
                      </select>
                    </div>
                  </>
                )}

                <AccessibleButton
                  type="submit"
                  variant="orange"
                  fullWidth
                  elderMode={elderMode}
                  disabled={submitting}
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <UserPlus className="h-4 w-4" />
                  )}
                  <span>
                    {registerMode === 'join'
                      ? '註冊並加入家人群組'
                      : '建立家庭帳號並啟用雲端同步'}
                  </span>
                </AccessibleButton>
              </form>
            )}
          </div>
        )}
      </div>
    </AccessibleBottomSheet>
  );
}
