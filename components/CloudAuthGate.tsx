'use client';

import React, { useRef, useState } from 'react';
import { Eye, EyeOff, Loader2, LogIn, Moon, ShieldCheck, Sun, UserPlus } from 'lucide-react';
import { AccessibleAlert, AccessibleButton } from './ui/AccessiblePrimitives';
import {
  fetchWithTimeout,
  isAbortOrTimeoutError,
  parseJsonSafe,
} from '@/lib/fetch-utils';
import type { CloudFamilyBundle } from '@/lib/health-db';
import type { FamilyMemberRole } from '@/lib/health-auth';

interface CloudAuthGateProps {
  themeMode?: 'light' | 'dark';
  onToggleThemeMode?: () => void;
  onAuthenticated: (bundle: CloudFamilyBundle) => void;
}

export default function CloudAuthGate({
  themeMode = 'light',
  onToggleThemeMode,
  onAuthenticated,
}: CloudAuthGateProps) {
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [registerMode, setRegisterMode] = useState<'create' | 'join'>('create');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [familyName, setFamilyName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [memberRole, setMemberRole] = useState<FamilyMemberRole>('CO_CAREGIVER');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const resetMessages = () => {
    setError(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    resetMessages();
    const cleanEmail = email.replace(/[\u200B-\u200D\uFEFF\u2060]/g, '').trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('請輸入正確的 Email 帳號格式。');
      return;
    }
    if (password.length < 8) {
      setError('密碼長度需至少 8 個字元。');
      return;
    }
    submittingRef.current = true;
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
        setError(data.error || '帳號或密碼錯誤，請再試一次。');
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
    resetMessages();
    if (!displayName.replace(/[\u200B-\u200D\uFEFF\u2060]/g, '').trim()) {
      setError('請輸入顯示姓名。');
      return;
    }
    const cleanEmail = email.replace(/[\u200B-\u200D\uFEFF\u2060]/g, '').trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('請輸入正確的 Email 帳號格式。');
      return;
    }
    if (password.length < 8) {
      setError('密碼長度需至少 8 個字元，請再檢查一次。');
      return;
    }
    if (registerMode === 'join' && !inviteCode.trim()) {
      setError('請輸入帳號群組碼（FAM-...）。');
      return;
    }
    submittingRef.current = true;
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
      if (!res.ok || !data.authenticated || !data.user) {
        setError(data.error || '註冊失敗，請確認欄位內容。');
        return;
      }
      setPassword('');
      onAuthenticated({
        user: data.user,
        family: data.family ?? null,
        members: data.members ?? [],
        state: data.state ?? null,
        version: data.version ?? 1,
        updatedAt: data.updatedAt ?? new Date().toISOString(),
        updatedByName: data.updatedByName ?? data.user.displayName,
      });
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

  return (
    <div className="fixed inset-0 h-[100dvh] w-full overflow-y-auto bg-[#F5EDE4] flex items-center justify-center px-4 py-8">
      {onToggleThemeMode && (
        <button
          type="button"
          onClick={onToggleThemeMode}
          aria-label={themeMode === 'dark' ? '切換為明亮模式' : '切換為深色模式'}
          title={themeMode === 'dark' ? '切換為明亮模式' : '切換為深色模式'}
          className="fixed top-4 right-4 z-50 h-11 w-11 rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] text-[#2B2D42] shadow-sm flex items-center justify-center hover:bg-[#FFFBF7] active:scale-95 transition-all"
        >
          {themeMode === 'dark' ? (
            <Sun className="h-5 w-5 text-[#F6A468]" aria-hidden="true" />
          ) : (
            <Moon className="h-5 w-5 text-[#6B7280]" aria-hidden="true" />
          )}
        </button>
      )}
      <div className="w-full max-w-[420px] rounded-3xl border border-[#EFE6DD] bg-[#FFFBF7] shadow-[0_20px_56px_rgba(43,45,66,0.12)] p-6 sm:p-7 space-y-5">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/app-icon.png"
            alt="好家在 CareCompanion"
            width={64}
            height={64}
            className="h-16 w-16 rounded-2xl object-cover shadow-md"
          />
          <div className="space-y-1">
            <h1 className="text-2xl font-extrabold tracking-tight text-[#2B2D42]">
              好家在 CareCompanion
            </h1>
            <p className="text-xs sm:text-sm text-[#6B7280] font-medium">
              全齡家庭陪診與用藥領藥協作服務
            </p>
          </div>
        </div>

        {/* Mode Tabs */}
        <div
          role="tablist"
          aria-label="登入或註冊帳號"
          className="grid grid-cols-2 rounded-2xl bg-[#F5EDE4] p-1 gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={authTab === 'login'}
            onClick={() => {
              setAuthTab('login');
              resetMessages();
            }}
            className={`min-h-[44px] rounded-xl text-sm font-bold transition-colors ${
              authTab === 'login'
                ? 'bg-[#FFFFFF] text-[#1F7A6F] shadow-xs'
                : 'text-[#6B7280] hover:text-[#2B2D42]'
            }`}
          >
            帳號登入
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={authTab === 'register'}
            onClick={() => {
              setAuthTab('register');
              resetMessages();
            }}
            className={`min-h-[44px] rounded-xl text-sm font-bold transition-colors ${
              authTab === 'register'
                ? 'bg-[#FFFFFF] text-[#1F7A6F] shadow-xs'
                : 'text-[#6B7280] hover:text-[#2B2D42]'
            }`}
          >
            註冊新帳號
          </button>
        </div>

        {error && (
          <AccessibleAlert tone="rose" title="無法完成">
            {error}
          </AccessibleAlert>
        )}

        {authTab === 'login' ? (
          <form noValidate onSubmit={(e) => void handleLogin(e)} className="space-y-3.5">
            <div className="space-y-1">
              <label
                htmlFor="login-email"
                className="block text-xs font-bold text-[#2B2D42]"
              >
                Email 帳號
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full rounded-xl border border-[#DFD6CC] bg-[#FFFFFF] px-3.5 min-h-[48px] text-sm text-[#2B2D42] focus:border-[#2A9D8F] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="login-password"
                className="block text-xs font-bold text-[#2B2D42]"
              >
                密碼
              </label>
              <div className="relative flex items-center">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="請輸入密碼"
                  className="w-full rounded-xl border border-[#DFD6CC] bg-[#FFFFFF] pl-3.5 pr-11 min-h-[48px] text-sm text-[#2B2D42] focus:border-[#2A9D8F] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? '隱藏密碼' : '顯示密碼'}
                  className="absolute right-1 h-11 w-11 flex items-center justify-center rounded-xl text-[#6B7280] hover:text-[#2B2D42] transition-all active:scale-[0.96]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <AccessibleButton
              type="submit"
              variant="orange"
              fullWidth
              disabled={submitting}
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogIn className="h-4 w-4" />
              )}
              <span>登入</span>
            </AccessibleButton>
          </form>
        ) : (
          <form noValidate onSubmit={(e) => void handleRegister(e)} className="space-y-3">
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
                加入現有家庭
              </button>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="reg-display-name"
                className="block text-xs font-bold text-[#2B2D42]"
              >
                顯示姓名
              </label>
              <input
                id="reg-display-name"
                type="text"
                required
                maxLength={32}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="例：林雅婷"
                className="w-full rounded-xl border border-[#DFD6CC] bg-[#FFFFFF] px-3.5 min-h-[46px] text-sm text-[#2B2D42]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="reg-email"
                className="block text-xs font-bold text-[#2B2D42]"
              >
                Email 帳號
              </label>
              <input
                id="reg-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full rounded-xl border border-[#DFD6CC] bg-[#FFFFFF] px-3.5 min-h-[46px] text-sm text-[#2B2D42]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="reg-password"
                className="block text-xs font-bold text-[#2B2D42]"
              >
                密碼（至少 8 碼）
              </label>
              <div className="relative flex items-center">
                <input
                  id="reg-password"
                  type={showRegPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="請設定至少 8 個字元的密碼"
                  className="w-full rounded-xl border border-[#DFD6CC] bg-[#FFFFFF] pl-3.5 pr-11 min-h-[46px] text-sm text-[#2B2D42]"
                />
                <button
                  type="button"
                  onClick={() => setShowRegPassword((v) => !v)}
                  aria-label={showRegPassword ? '隱藏密碼' : '顯示密碼'}
                  className="absolute right-1 h-11 w-11 flex items-center justify-center rounded-xl text-[#6B7280] hover:text-[#2B2D42] transition-all active:scale-[0.96]"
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
              <div className="space-y-1">
                <label
                  htmlFor="reg-family-name"
                  className="block text-xs font-bold text-[#2B2D42]"
                >
                  家庭名稱（選填）
                </label>
                <input
                  id="reg-family-name"
                  type="text"
                  maxLength={40}
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                  placeholder="例：林家照護小隊"
                  className="w-full rounded-xl border border-[#DFD6CC] bg-[#FFFFFF] px-3.5 min-h-[46px] text-sm text-[#2B2D42]"
                />
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <label
                    htmlFor="reg-invite-code"
                    className="block text-xs font-bold text-[#2B2D42]"
                  >
                    帳號群組碼（FAM-...）
                  </label>
                  <input
                    id="reg-invite-code"
                    type="text"
                    required
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    placeholder="例：FAM-ABCD-1234"
                    className="w-full rounded-xl border border-[#DFD6CC] bg-[#FFFFFF] px-3.5 min-h-[46px] font-mono text-sm uppercase tracking-wider text-[#2B2D42]"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="reg-role"
                    className="block text-xs font-bold text-[#2B2D42]"
                  >
                    家庭角色
                  </label>
                  <select
                    id="reg-role"
                    value={memberRole}
                    onChange={(e) =>
                      setMemberRole(e.target.value as FamilyMemberRole)
                    }
                    className="w-full rounded-xl border border-[#DFD6CC] bg-[#FFFFFF] px-3.5 min-h-[46px] text-sm text-[#2B2D42]"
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
                  : '建立家庭帳號'}
              </span>
            </AccessibleButton>
          </form>
        )}

        <p className="text-xs text-[#6B7280] flex items-center justify-center gap-1.5 text-center pt-1">
          <ShieldCheck className="h-3.5 w-3.5 text-[#2A9D8F] shrink-0" />
          <span>家庭健康資料與合作藥局資料完全隔離保存</span>
        </p>
      </div>
    </div>
  );
}
