'use client';

import React from 'react';
import { Store, Ticket } from 'lucide-react';
import CouponCodeDisplay from './CouponCodeDisplay';
import { AccessibleButton, AccessibleCard } from './ui/AccessiblePrimitives';
import type { ClaimedAttribution } from '@/lib/types';

interface SavedVouchersTabViewProps {
  claimedCoupons: ClaimedAttribution[];
  elderMode: boolean;
  onGoToPharmacies: () => void;
}

/**
 * 單一職責元件：「已存優惠券」分頁視圖
 * 統一收納於首頁與「鄰近健保藥局」所領取的門市掃碼優惠券（QR Code / 條碼）
 */
export default function SavedVouchersTabView({
  claimedCoupons,
  elderMode,
  onGoToPharmacies,
}: SavedVouchersTabViewProps) {
  if (claimedCoupons.length === 0) {
    return (
      <section aria-label="已存優惠券">
        <AccessibleCard className="p-6 sm:p-8 text-center space-y-3">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-[#FFF4EC] border border-[#F6D5BE] flex items-center justify-center text-[#E07A38]">
            <Ticket className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-extrabold text-[#2B2D42]">
              尚未領取合作藥局優惠券
            </h2>
            <p className="text-xs sm:text-sm text-[#6B7280] leading-relaxed">
              在「鄰近健保藥局」領取的優惠券都會保存在這裡，結帳時直接出示 QR Code 或條碼供藥師掃描。
            </p>
          </div>
          <div className="pt-1 flex justify-center">
            <AccessibleButton
              type="button"
              variant="orange"
              elderMode={elderMode}
              onClick={onGoToPharmacies}
              className="whitespace-normal h-auto py-2.5"
            >
              <Store className="h-4 w-4 shrink-0" />
              <span>前往鄰近健保藥局領取優惠券</span>
            </AccessibleButton>
          </div>
        </AccessibleCard>
      </section>
    );
  }

  const sortedCoupons = [...claimedCoupons].sort((a, b) => {
    if (a.status === b.status) return b.claimedAt.localeCompare(a.claimedAt);
    return a.status === 'ACTIVE' ? -1 : 1;
  });
  const activeCount = claimedCoupons.filter((c) => c.status === 'ACTIVE').length;
  const redeemedCount = claimedCoupons.length - activeCount;

  return (
    <section aria-label="已存優惠券" className="space-y-3.5">
      <div className="flex items-center justify-between gap-2 px-1">
        <h2 className="text-sm font-extrabold text-[#2B2D42] flex items-center gap-1.5">
          <Ticket className="h-4 w-4 text-[#E07A38] shrink-0" />
          <span>已存優惠券</span>
        </h2>
        <span className="text-xs font-bold text-[#1F7A6F] tabular-nums">
          可用 {activeCount} 張{redeemedCount > 0 ? ` · 已使用 ${redeemedCount} 張` : ''}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5">
        {sortedCoupons.map((coupon) => (
          <CouponCodeDisplay
            key={coupon.attributionId}
            coupon={coupon}
            elderMode={elderMode}
          />
        ))}
      </div>
    </section>
  );
}
