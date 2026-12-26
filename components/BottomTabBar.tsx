'use client';

import React from 'react';
import { motion } from 'motion/react';
import { Bell, Home, MessageCircleHeart, Store } from 'lucide-react';
import type { AppTab } from '@/lib/types';

export type BottomNavTabId = 'home' | 'records' | 'activity' | 'prescriptions';

export interface BottomTabItem {
  id: BottomNavTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const CONSUMER_BOTTOM_TABS: BottomTabItem[] = [
  { id: 'home', label: '首頁', icon: Home },
  { id: 'records', label: '日常紀錄', icon: MessageCircleHeart },
  { id: 'activity', label: '家人動態', icon: Bell },
  { id: 'prescriptions', label: '藥局與優惠', icon: Store },
];

interface BottomTabBarProps {
  activeTab: AppTab;
  elderMode: boolean;
  reminderBadgeCount?: number;
  activityBadgeCount?: number;
  onSelectTab: (tab: BottomNavTabId) => void;
}

export default function BottomTabBar({
  activeTab,
  elderMode,
  reminderBadgeCount = 0,
  activityBadgeCount = 0,
  onSelectTab,
}: BottomTabBarProps) {
  const normalizedActiveTab: BottomNavTabId =
    activeTab === 'records'
      ? 'records'
      : activeTab === 'activity'
        ? 'activity'
        : activeTab === 'prescriptions'
          ? 'prescriptions'
          : 'home';

  return (
    <nav
      aria-label="主要功能導覽列"
      className="relative shrink-0 z-40 w-full bg-[#2B2D42] border-t border-[#3E415C] shadow-[0_-6px_20px_rgba(43,45,66,0.2)] pb-safe"
    >
      <div
        role="tablist"
        aria-label="四大主要功能切換"
        className="w-full max-w-4xl mx-auto grid grid-cols-4 min-h-[68px] md:min-h-[76px] items-stretch px-1.5 sm:px-4 pt-1.5 pb-1.5 gap-1 sm:gap-3"
      >
        {CONSUMER_BOTTOM_TABS.map((item) => {
          const Icon = item.icon;
          const isActive = normalizedActiveTab === item.id;

          const badge =
            item.id === 'home'
              ? reminderBadgeCount
              : item.id === 'activity'
                ? activityBadgeCount
                : 0;

          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              data-testid={`bottom-tab-${item.id}`}
              aria-selected={isActive}
              aria-current={isActive ? 'page' : undefined}
              aria-label={
                badge > 0
                  ? item.id === 'home'
                    ? `${item.label}（所有家人共有 ${badge} 項待確認提醒）`
                    : `${item.label}（目前照護對象有 ${badge} 則未讀動態）`
                  : item.label
              }
              onClick={() => onSelectTab(item.id)}
              className={`relative min-w-0 min-h-[56px] md:min-h-[62px] py-1.5 px-1 sm:px-3 rounded-xl flex flex-col items-center justify-center gap-1 transition-all duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#F4A261] ${
                isActive
                  ? 'bg-[#3B3E58] text-white font-extrabold ring-1 ring-[#F4A261]/35'
                  : 'text-[#D6D9E4] hover:bg-white/10 hover:text-white font-semibold'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="mobile-bottom-tab-indicator"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  aria-hidden="true"
                  className="absolute top-0 left-2 right-2 sm:left-5 sm:right-5 h-[3px] rounded-full bg-[#F4A261]"
                />
              )}

              <span className="relative flex items-center justify-center">
                <Icon
                  className={`h-[21px] w-[21px] sm:h-[22px] sm:w-[22px] shrink-0 transition-colors ${
                    isActive ? 'text-[#F4A261]' : 'text-[#C6C9D8]'
                  }`}
                />
                {badge > 0 && (
                  <span
                    aria-hidden="true"
                    data-testid={`tab-badge-${item.id}`}
                    className="absolute -top-1.5 -right-3 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E07A38] text-white text-[11px] font-mono font-bold tabular-nums flex items-center justify-center border border-[#2B2D42]"
                  >
                    {badge > 9 ? '9+' : badge}
                  </span>
                )}
              </span>

              <span
                className={`w-full text-center leading-tight tracking-tight whitespace-nowrap ${
                  elderMode
                    ? 'text-[13px] sm:text-[14px]'
                    : 'text-[12px] sm:text-[13px] md:text-[14px]'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
