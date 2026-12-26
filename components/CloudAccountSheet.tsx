'use client';

import React, { useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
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
import type {
  CloudFamilyBundle,
  CloudFamilyMember,
  CloudFamilyStatePayload,
  CloudFamilyInfo,
  CloudUserInfo,
} from '@/lib/health-db';
import type { FamilyMemberRole } from '@/lib/health-auth';

export interface ActiveCloudSession {
  user: CloudUserInfo;
  family: CloudFamilyInfo;
  members: CloudFamilyMember[];
  version: number;
  updatedAt: string;
  updatedByName: string;
}

interface CloudAccountSheetProps {
  open: boolean;
  onClose: () => void;
  session: ActiveCloudSession | null;
  syncStatus: 'idle' | 'saving' | 'saved' | 'error';
  elderMode: boolean;
  getCurrentDemoSnapshot: () => CloudFamilyStatePayload;
  onAuthenticated: (bundle: CloudFamilyBundle) => void;
  onRefreshCloud: () => Promise<void>;
  onLogout: () => Promise<void>;
}

const ROLE_LABELS: Record<FamilyMemberRole, string> = {
  PRIMARY_CAREGIVER: '主照顧者',
  CO_CAREGIVER: '共同照顧者',
  GRANDPARENT_CO_CAREGIVER: '長輩協作',
  SELF_CAREE: '就醫本人',
};

export default function CloudAccountSheet({
  open,
  onClose,
  session,
  syncStatus,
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
  const [copiedCode, setCopiedCode] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetMessages = () => {
    setError(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as Partial<CloudFamilyBundle> & {
        authenticated?: boolean;
        error?: string;
      };
      if (!res.ok || !data.authenticated || !data.user || !data.family || !data.state) {
        setError(data.error || '登入失敗，請確認帳號與密碼。');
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
    } catch {
      setError('連線異常，請稍後再試。');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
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

      const res = await fetch('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as Partial<CloudFamilyBundle> & {
        authenticated?: boolean;
        error?: string;
      };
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
    } catch {
      setError('連線異常，請稍後再試。');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyInviteCode = async () => {
    if (!session) return;
    try {
      await navigator.clipboard.writeText(session.family.inviteCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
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

  const syncLabel =
    syncStatus === 'saving'
      ? '同步儲存中…'
      : syncStatus === 'error'
        ? '同步失敗，請稍後重試'
        : '已同步至雲端 D1';

  return (
    <AccessibleBottomSheet
      open={open}
      onClose={onClose}
      title={session ? '家庭雲端帳號與跨裝置同步' : '登入家庭帳號（雲端同步）'}
      subtitle={
        session
          ? '資料儲存於實體隔離之 care-companion-health-db（與藥局商業 DB 完全分開）'
          : '示範模式僅存於本機瀏覽器；登入或註冊正式家庭帳號即可跨手機即時同步'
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
            <div className="rounded-2xl border border-[#BBE5DF] bg-[#EBF8F6] p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-base font-extrabold text-[#1F7A6F] flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    <span className="truncate">{session.user.displayName}</span>
                  </p>
                  <p className="text-xs text-[#2B2D42]/80 mt-0.5 truncate">
                    {session.user.email} · {ROLE_LABELS[session.user.role]}
                  </p>
                </div>
                <span className="rounded-full bg-[#FFFFFF] border border-[#BBE5DF] px-2.5 py-1 text-[11px] font-bold text-[#1F7A6F] shrink-0">
                  v{session.version}
                </span>
              </div>
              <p className="text-xs font-semibold text-[#1F7A6F]">
                {syncLabel} · 最後更新：{session.updatedByName}（
                {new Date(session.updatedAt).toLocaleString('zh-TW')}）
              </p>
            </div>

            <div className="rounded-2xl border border-[#EFE6DD] bg-[#FFFFFF] p-4 space-y-2.5">
              <p className="text-sm font-bold text-[#2B2D42]">
                家庭：{session.family.name}
              </p>
              <p className="text-xs text-[#6B7280] leading-relaxed">
                將以下「家庭邀請碼」傳給家人，他們在另一台手機註冊帳號並選擇「加入現有家庭」即可同步看診紀錄、慢箋與日常觀察：
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 rounded-xl border border-[#EFE6DD] bg-[#FFFBF7] px-3 py-2.5 text-center font-mono text-base font-extrabold tracking-widest text-[#2B2D42]">
                  {session.family.inviteCode}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopyInviteCode()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#2A9D8F] bg-[#EBF8F6] px-3.5 min-h-[44px] text-xs font-bold text-[#1F7A6F] shrink-0"
                >
                  {copiedCode ? (
                    <>
                      <Check className="h-4 w-4" />
                      <span>已複製</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      <span>複製</span>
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                <span>立即重新整理雲端資料</span>
              </AccessibleButton>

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
                <span>登出（切回示範模式）</span>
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
                  <label className="block text-xs font-bold text-[#2B2D42]">
                    Email
                  </label>
                  <input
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
                  <label className="block text-xs font-bold text-[#2B2D42]">
                    密碼
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="請輸入密碼（至少 8 碼）"
                    className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3.5 min-h-[46px] text-sm text-[#2B2D42]"
                  />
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
                    className={`min-h-[42px] rounded-xl border text-xs font-bold px-2 ${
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
                    className={`min-h-[42px] rounded-xl border text-xs font-bold px-2 ${
                      registerMode === 'join'
                        ? 'border-[#2A9D8F] bg-[#EBF8F6] text-[#1F7A6F]'
                        : 'border-[#EFE6DD] bg-[#FFFFFF] text-[#6B7280]'
                    }`}
                  >
                    加入現有家庭（輸入邀請碼）
                  </button>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#2B2D42]">
                    顯示姓名
                  </label>
                  <input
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
                  <label className="block text-xs font-bold text-[#2B2D42]">
                    Email
                  </label>
                  <input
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
                  <label className="block text-xs font-bold text-[#2B2D42]">
                    密碼（至少 8 碼）
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="請設定至少 8 個字元的密碼"
                    className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3.5 min-h-[46px] text-sm text-[#2B2D42]"
                  />
                </div>

                {registerMode === 'create' ? (
                  <>
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-[#2B2D42]">
                        家庭名稱（選填）
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={familyName}
                        onChange={(e) => setFamilyName(e.target.value)}
                        placeholder="例：林家照護小隊"
                        className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3.5 min-h-[46px] text-sm text-[#2B2D42]"
                      />
                    </div>
                    <label className="flex items-start gap-2.5 rounded-xl border border-[#F6D5BE] bg-[#FFF4EC]/70 p-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={importDemoData}
                        onChange={(e) => setImportDemoData(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-[#E07A38]"
                      />
                      <span className="text-xs text-[#2B2D42] leading-relaxed">
                        <strong>匯入目前本機示範資料（選填）</strong>：方便立即體驗跨手機同步；不勾選則從空白家庭開始建立真實資料。
                      </span>
                    </label>
                  </>
                ) : (
                  <>
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-[#2B2D42]">
                        家庭邀請碼
                      </label>
                      <input
                        type="text"
                        required
                        value={inviteCode}
                        onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                        placeholder="例：FAM-8K3P-2M9Q"
                        className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3.5 min-h-[46px] font-mono text-sm uppercase tracking-wider text-[#2B2D42]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-[#2B2D42]">
                        家庭角色
                      </label>
                      <select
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

            <p className="text-[11px] text-[#6B7280] leading-relaxed text-center">
              密碼以 PBKDF2-SHA256 加鹽雜湊保存，Session 使用 HttpOnly Cookie，健康資料僅存於獨立的 Cloudflare D1（care-companion-health-db），不與藥局商業 DB 共用。
            </p>
          </div>
        )}
      </div>
    </AccessibleBottomSheet>
  );
}
