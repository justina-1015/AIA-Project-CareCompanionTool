'use client';

import React, { useState } from 'react';
import {
  Check,
  Plus,
  Store,
  Trash2,
  UserPlus,
  UserRound,
} from 'lucide-react';
import {
  AccessibleBottomSheet,
  AccessibleButton,
} from './ui/AccessiblePrimitives';
import {
  TEST_PERSONAS,
  type TestPersona,
  type VerificationItem,
} from '@/lib/test-personas';
import type { CreateCustomUserInput } from '@/lib/custom-user-sandbox';
import { TAIPEI_DISTRICTS, type Gender } from '@/lib/types';

interface PersonaSwitcherSheetProps {
  open: boolean;
  activePersonaId: string;
  customPersonas: TestPersona[];
  checklistProgress: Record<string, boolean>;
  elderMode: boolean;
  onClose: () => void;
  onSelectPersona: (persona: TestPersona) => void;
  onToggleChecklistItem: (personaId: string, itemId: string) => void;
  onJumpToVerificationItem: (item: VerificationItem) => void;
  onCreateCustomUser: (input: CreateCustomUserInput) => void;
  onDeleteCustomUser: (personaId: string) => void;
  onApplyAdvancedKit: (personaId: string) => void;
}

export default function PersonaSwitcherSheet({
  open,
  activePersonaId,
  customPersonas,
  elderMode,
  onClose,
  onSelectPersona,
  onCreateCustomUser,
  onDeleteCustomUser,
}: PersonaSwitcherSheetProps) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRelation, setNewRelation] = useState('主要照顧者');
  const [newBirthDate, setNewBirthDate] = useState('1988-05-15');
  const [newGender, setNewGender] = useState<Gender>('UNSPECIFIED');
  const [newAddress, setNewAddress] = useState('台北市大安區仁愛路四段 128 號');
  const [createSelfProfileNow, setCreateSelfProfileNow] = useState(true);
  const [defaultElderMode, setDefaultElderMode] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const familyPersonas = TEST_PERSONAS.filter((p) => p.portalRole === 'FAMILY');
  const partnerPersonas = TEST_PERSONAS.filter(
    (p) => p.portalRole === 'PHARMACY_PARTNER'
  );

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!newName.trim()) {
      setFormError('請輸入使用者姓名。');
      return;
    }
    if (!newAddress.trim()) {
      setFormError('請輸入居住地址，以便比對鄰近合作藥局。');
      return;
    }
    onCreateCustomUser({
      displayName: newName.trim(),
      relationLabel: newRelation.trim() || '主要照顧者',
      birthDate: newBirthDate,
      gender: newGender,
      address: newAddress.trim(),
      defaultElderMode,
      createSelfProfileNow,
    });
    setNewName('');
    setNewRelation('主要照顧者');
    setNewBirthDate('1988-05-15');
    setNewGender('UNSPECIFIED');
    setNewAddress('台北市大安區仁愛路四段 128 號');
    setCreateSelfProfileNow(true);
    setDefaultElderMode(false);
    setShowCreateForm(false);
    onClose();
  };

  const handleSelectRow = (persona: TestPersona) => {
    onSelectPersona(persona);
    onClose();
  };

  const renderAccountRow = (persona: TestPersona) => {
    const isActive = persona.personaId === activePersonaId;
    const isPartner = persona.portalRole === 'PHARMACY_PARTNER';
    const isCustom = Boolean(persona.isCustomUser);

    const rowButton = (
      <button
        type="button"
        data-testid={`account-row-${persona.personaId}`}
        onClick={() => handleSelectRow(persona)}
        className={`group flex-1 min-w-0 flex items-center justify-between gap-3 rounded-2xl border px-3.5 transition-all text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E07A38] ${
          elderMode ? 'min-h-[64px] py-2.5' : 'min-h-[58px] py-2'
        } ${
          isActive
            ? 'border-[#2A9D8F] bg-[#EBF8F6]/80'
            : 'border-[#EFE6DD] bg-[#FFFFFF] hover:border-[#F6D5BE] hover:bg-[#FFFBF7] active:scale-[0.99]'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span
            aria-hidden="true"
            className={`h-10 w-10 rounded-full flex items-center justify-center shrink-0 border ${
              isActive
                ? 'bg-[#FFFFFF] border-[#BBE5DF] text-[#1F7A6F]'
                : isPartner
                ? 'bg-[#FFF4EC] border-[#F6D5BE] text-[#E07A38]'
                : 'bg-[#FFF4EC] border-[#F6D5BE] text-[#C05621]'
            }`}
          >
            {isPartner ? (
              <Store className="h-5 w-5" />
            ) : (
              <UserRound className="h-5 w-5" />
            )}
          </span>

          <div className="min-w-0 flex-1">
            <p
              className={`font-bold text-[#2B2D42] truncate leading-snug ${
                elderMode ? 'text-lg' : 'text-base'
              }`}
            >
              {persona.name}
            </p>
            {isPartner && (
              <p
                className={`text-[#6B7280] font-medium truncate leading-tight mt-0.5 ${
                  elderMode ? 'text-sm' : 'text-xs'
                }`}
              >
                安康鄰里社區藥局
              </p>
            )}
          </div>
        </div>

        {isActive ? (
          <span
            className={`inline-flex items-center gap-1 rounded-xl bg-[#EBF8F6] border border-[#BBE5DF] text-[#1F7A6F] font-bold shrink-0 whitespace-nowrap ${
              elderMode ? 'px-3 py-1.5 text-sm' : 'px-2.5 py-1 text-xs sm:text-sm'
            }`}
          >
            <Check className="h-3.5 w-3.5 shrink-0" />
            <span>使用中</span>
          </span>
        ) : (
          <span
            className={`inline-flex items-center justify-center rounded-xl border border-[#EFE6DD] bg-[#FFFBF7] group-hover:border-[#E07A38] group-hover:bg-[#FFF4EC] group-hover:text-[#C05621] text-[#2B2D42] font-bold shrink-0 whitespace-nowrap transition-colors ${
              elderMode ? 'px-3.5 py-1.5 text-sm' : 'px-3 py-1 text-xs sm:text-sm'
            }`}
          >
            切換
          </span>
        )}
      </button>
    );

    if (!isCustom) {
      return (
        <div key={persona.personaId} className="flex items-center">
          {rowButton}
        </div>
      );
    }

    return (
      <div key={persona.personaId} className="flex items-center gap-2">
        {rowButton}
        <button
          type="button"
          onClick={() => onDeleteCustomUser(persona.personaId)}
          aria-label={`刪除使用者 ${persona.name}`}
          className={`inline-flex items-center justify-center rounded-2xl border border-[#F5C6C6] bg-[#FDF2F2] text-[#C53030] hover:bg-[#FCE2E2] shrink-0 ${
            elderMode ? 'min-h-[64px] w-12' : 'min-h-[58px] w-11'
          }`}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    );
  };

  return (
    <AccessibleBottomSheet open={open} title="切換帳號" onClose={onClose}>
      <div className="space-y-5">
        {/* 群組一：家庭成員 */}
        <section aria-label="家庭成員" className="space-y-2.5">
          <h4
            className={`font-bold text-[#6B7280] px-1 ${
              elderMode ? 'text-sm' : 'text-xs'
            }`}
          >
            家庭成員
          </h4>
          <div className="space-y-2">{familyPersonas.map(renderAccountRow)}</div>
        </section>

        {/* 群組二：合作藥局 */}
        <section aria-label="合作藥局" className="space-y-2.5">
          <h4
            className={`font-bold text-[#6B7280] px-1 ${
              elderMode ? 'text-sm' : 'text-xs'
            }`}
          >
            合作藥局
          </h4>
          <div className="space-y-2">{partnerPersonas.map(renderAccountRow)}</div>
        </section>

        {/* 已新增的自訂使用者（若有） */}
        {customPersonas.length > 0 && (
          <section aria-label="自訂使用者" className="space-y-2.5">
            <h4
              className={`font-bold text-[#6B7280] px-1 ${
                elderMode ? 'text-sm' : 'text-xs'
              }`}
            >
              其他使用者
            </h4>
            <div className="space-y-2">{customPersonas.map(renderAccountRow)}</div>
          </section>
        )}

        {/* 底部精簡新增使用者按鈕與展開表單 */}
        <div className="pt-2 border-t border-[#EFE6DD] space-y-3">
          <button
            type="button"
            data-testid="add-custom-user-toggle-btn"
            onClick={() => {
              setShowCreateForm((v) => !v);
              setFormError(null);
            }}
            className={`w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-[#F6D5BE] bg-[#FFF4EC]/75 hover:bg-[#FFF4EC] hover:border-[#E07A38] text-[#C05621] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E07A38] ${
              elderMode ? 'min-h-[54px] text-base' : 'min-h-[48px] text-sm'
            }`}
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>{showCreateForm ? '收合新增表單' : '新增使用者'}</span>
          </button>

          {showCreateForm && (
            <form
              onSubmit={handleCreateSubmit}
              className="space-y-3 rounded-2xl border border-[#EFE6DD] bg-[#FFFBF7] p-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs sm:text-sm font-bold text-[#2B2D42]">
                    使用者姓名 *
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="例：王小明"
                    className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3 min-h-[46px] text-base text-[#2B2D42]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs sm:text-sm font-bold text-[#2B2D42]">
                    身分稱謂
                  </label>
                  <input
                    type="text"
                    value={newRelation}
                    onChange={(e) => setNewRelation(e.target.value)}
                    placeholder="例：主要照顧者"
                    className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3 min-h-[46px] text-base text-[#2B2D42]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs sm:text-sm font-bold text-[#2B2D42]">
                    出生年月日
                  </label>
                  <input
                    type="date"
                    value={newBirthDate}
                    onChange={(e) => setNewBirthDate(e.target.value)}
                    className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3 min-h-[46px] text-sm font-mono text-[#2B2D42]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs sm:text-sm font-bold text-[#2B2D42]">
                    性別
                  </label>
                  <select
                    value={newGender}
                    onChange={(e) => setNewGender(e.target.value as Gender)}
                    className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3 min-h-[46px] text-base text-[#2B2D42]"
                  >
                    <option value="UNSPECIFIED">不提供</option>
                    <option value="FEMALE">女性</option>
                    <option value="MALE">男性</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs sm:text-sm font-bold text-[#2B2D42] break-words whitespace-normal">
                  居住地址 *
                </label>
                <input
                  type="text"
                  required
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  placeholder="例：台北市大安區仁愛路四段 128 號"
                  className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3 min-h-[46px] text-base text-[#2B2D42]"
                />
                <div className="flex flex-wrap gap-2">
                  {TAIPEI_DISTRICTS.slice(0, 6).map((dist) => (
                    <button
                      key={dist}
                      type="button"
                      onClick={() => setNewAddress(`${dist}`)}
                      className="rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] hover:bg-[#FFF4EC] px-3 min-h-[44px] text-xs sm:text-sm font-bold text-[#2B2D42]"
                    >
                      {dist.replace('台北市', '')}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] p-3 text-xs sm:text-sm text-[#2B2D42]">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createSelfProfileNow}
                    onChange={(e) => setCreateSelfProfileNow(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded"
                  />
                  <span className="font-medium text-[#2B2D42]">
                    同時建立本人健康檔案
                  </span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={defaultElderMode}
                    onChange={(e) => setDefaultElderMode(e.target.checked)}
                    className="h-4 w-4 rounded"
                  />
                  <span>預設開啟大字模式</span>
                </label>
              </div>

              {formError && (
                <p className="text-xs font-bold text-[#C53030] bg-[#FDF2F2] border border-[#F5C6C6] rounded-xl p-2.5">
                  {formError}
                </p>
              )}

              <AccessibleButton
                type="submit"
                variant="orange"
                fullWidth
                elderMode={elderMode}
              >
                <UserPlus className="h-4 w-4" />
                <span>建立並切換</span>
              </AccessibleButton>
            </form>
          )}
        </div>
      </div>
    </AccessibleBottomSheet>
  );
}
