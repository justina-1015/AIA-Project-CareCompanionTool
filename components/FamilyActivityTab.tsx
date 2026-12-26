'use client';

import React, { useMemo, useState } from 'react';
import {
  Bell,
  CalendarCheck2,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FileCheck2,
  Link2,
  MessageCircleHeart,
  Pill,
  ShieldCheck,
  UserMinus,
} from 'lucide-react';
import { AccessibleCard } from './ui/AccessiblePrimitives';
import { formatDateTimeTw } from '@/lib/nhi-calculator';
import type {
  AppTab,
  Caree,
  ClinicSubTab,
  FamilyNotification,
} from '@/lib/types';

interface FamilyActivityTabProps {
  activeCaree: Caree;
  notifications: FamilyNotification[];
  elderMode: boolean;
  onMarkRead?: (notificationId: string) => void;
  onMarkAllRead?: (careeId: string) => void;
  onNavigateRecord: (params: {
    careeId: string;
    tab: AppTab;
    visitId?: string;
    clinicSubTab?: ClinicSubTab;
  }) => void;
}

const CATEGORY_META: Record<
  FamilyNotification['category'],
  {
    label: string;
    textClass: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  SELF_CONFIRMED: {
    label: '病史已確認',
    textClass: 'text-[#1F7A6F]',
    icon: ShieldCheck,
  },
  REVISION_RESOLVED: {
    label: '病史已調整',
    textClass: 'text-[#1F7A6F]',
    icon: CheckCircle2,
  },
  SELF_CONFIRM_REQUEST: {
    label: '病史送審',
    textClass: 'text-[#C05621]',
    icon: ShieldCheck,
  },
  REVISION_REQUESTED: {
    label: '退回調整',
    textClass: 'text-[#C53030]',
    icon: ClipboardList,
  },
  PRE_VISIT_READY: {
    label: '行前已就緒',
    textClass: 'text-[#1F7A6F]',
    icon: CalendarCheck2,
  },
  VISIT_REMINDER_24H: {
    label: '門診排程',
    textClass: 'text-[#C05621]',
    icon: CalendarCheck2,
  },
  SUMMARY_PUBLISHED: {
    label: '看診結果分享',
    textClass: 'text-[#1F7A6F]',
    icon: FileCheck2,
  },
  REFILL_COMPLETED: {
    label: '領藥已完成',
    textClass: 'text-[#1F7A6F]',
    icon: Pill,
  },
  REFILL_REMINDER: {
    label: '領藥提醒',
    textClass: 'text-[#C05621]',
    icon: Pill,
  },
  DAILY_RECORD_ADDED: {
    label: '日常紀錄',
    textClass: 'text-[#C05621]',
    icon: MessageCircleHeart,
  },
  CAREE_LINKED: {
    label: '檔案串連',
    textClass: 'text-[#1F7A6F]',
    icon: Link2,
  },
  CAREE_LINK_REQUESTED: {
    label: '串連申請',
    textClass: 'text-[#C05621]',
    icon: Link2,
  },
  CAREE_UNLINKED: {
    label: '退出照護',
    textClass: 'text-[#C53030]',
    icon: UserMinus,
  },
};

/**
 * 單一職責：「家人動態」分頁，依目前正在照護對象顯示看診分享與領藥動態，支援未讀狀態與一鍵跳轉。
 */
export default function FamilyActivityTab({
  activeCaree,
  notifications,
  elderMode,
  onMarkRead,
  onMarkAllRead,
  onNavigateRecord,
}: FamilyActivityTabProps) {
  const [visibleCount, setVisibleCount] = useState(20);
  const careeRecords = useMemo(
    () =>
      notifications
        .filter((n) => n.careeId === activeCaree.careeId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [notifications, activeCaree.careeId]
  );

  const unreadCount = useMemo(
    () => careeRecords.filter((n) => !n.read).length,
    [careeRecords]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <Bell className="h-5 w-5 text-[#E07A38] shrink-0" aria-hidden="true" />
          <h1 className="text-lg font-extrabold text-[#2B2D42] break-words whitespace-normal">
            {activeCaree.nickname} 的家人動態
          </h1>
          {unreadCount > 0 && (
            <span className="rounded-lg bg-[#E07A38] text-white text-xs font-bold px-2.5 py-0.5 tabular-nums shrink-0">
              {unreadCount} 則未讀
            </span>
          )}
        </div>

        {unreadCount > 0 && onMarkAllRead && (
          <button
            type="button"
            onClick={() => onMarkAllRead(activeCaree.careeId)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#BBE5DF] bg-[#EBF8F6] hover:bg-[#DDF2EE] px-3.5 min-h-[44px] text-sm font-bold text-[#1F7A6F] shrink-0 transition-colors"
          >
            <CheckCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>全部標為已讀</span>
          </button>
        )}
      </div>

      <AccessibleCard className="p-4 sm:p-5">
        {careeRecords.length === 0 ? (
          <div className="py-8 px-2 text-center space-y-3">
            <div className="mx-auto h-12 w-12 rounded-2xl bg-[#FFF4EC] border border-[#F6D5BE] flex items-center justify-center">
              <Bell className="h-6 w-6 text-[#E07A38]" aria-hidden="true" />
            </div>
            <p className="text-base font-bold text-[#2B2D42]">
              「{activeCaree.nickname}」目前尚無家人分享動態
            </p>
            <p className="text-sm text-[#6B7280] max-w-md mx-auto break-words whitespace-normal leading-relaxed">
              在首頁完成看診紀錄發布或標記領藥後，會自動同步顯示在這裡。
            </p>
            <button
              type="button"
              onClick={() =>
                onNavigateRecord({ careeId: activeCaree.careeId, tab: 'home' })
              }
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E07A38] hover:bg-[#C9682A] text-white px-5 min-h-[44px] text-sm font-bold transition-colors active:scale-[0.98]"
            >
              <span>回首頁紀錄看診</span>
              <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#EFE6DD]">
            {careeRecords.slice(0, visibleCount).map((item) => {
              const meta =
                CATEGORY_META[item.category] ?? CATEGORY_META.SUMMARY_PUBLISHED;
              const Icon = meta.icon;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onMarkRead?.(item.id);
                    onNavigateRecord({
                      careeId: item.careeId,
                      tab: item.targetTab,
                      visitId: item.targetVisitId,
                      clinicSubTab: item.targetClinicSubTab,
                    });
                  }}
                  className={`w-full text-left py-4 first:pt-1.5 last:pb-1.5 hover:bg-[#FFFBF7] rounded-xl px-3 -mx-3 transition-colors flex items-start justify-between gap-3 min-h-[56px] ${
                    !item.read ? 'bg-[#FFF4EC]/65' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm">
                      {!item.read && (
                        <span
                          aria-label="未讀"
                          className="h-2.5 w-2.5 rounded-full bg-[#E07A38] shrink-0"
                        />
                      )}
                      <span
                        className={`inline-flex items-center gap-1 font-bold ${meta.textClass}`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{meta.label}</span>
                      </span>
                      <span aria-hidden="true" className="text-[#D6C7B8]">
                        ·
                      </span>
                      <span className="text-xs text-[#6B7280] font-mono tabular-nums">
                        {formatDateTimeTw(item.createdAt)}
                      </span>
                    </div>
                    <p
                      className={`font-extrabold text-[#2B2D42] leading-relaxed break-words whitespace-normal ${
                        elderMode ? 'text-base' : 'text-sm sm:text-base'
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="text-xs sm:text-sm text-[#6B7280] leading-relaxed break-words whitespace-normal">
                      {item.body}
                    </p>
                  </div>
                  <ChevronRight className="h-5 w-5 text-[#9CA3AF] shrink-0 mt-1" />
                </button>
              );
            })}
            {careeRecords.length > visibleCount && (
              <div className="pt-3">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + 20)}
                  className="w-full min-h-[44px] rounded-xl border border-[#EFE6DD] bg-[#FFFBF7] hover:bg-[#F5EDE4] text-sm font-bold text-[#2B2D42] transition-colors"
                >
                  顯示更多動態（尚有 {careeRecords.length - visibleCount} 則）
                </button>
              </div>
            )}
          </div>
        )}
      </AccessibleCard>
    </div>
  );
}
