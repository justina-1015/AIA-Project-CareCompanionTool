'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Loader2,
  MapPin,
  Phone,
  Store,
  Ticket,
} from 'lucide-react';
import { AccessibleButton, AccessibleCard } from './ui/AccessiblePrimitives';
import {
  getRefillPeriodVisualState,
  pickFocalRefillPeriod,
  REFILL_STATE_META,
  type RefillDayEvent,
} from '@/lib/calendar-utils';
import type { Caree, PharmacyPartner, Prescription, RefillPeriod } from '@/lib/types';

export interface RankedPharmacyInfo {
  pharmacy: PharmacyPartner;
  meters: number;
  walkMinutes: number;
}

interface PrescriptionRefillTriGridProps {
  prescriptions: Prescription[];
  selectedDayRefills: RefillDayEvent[];
  selectedDate: string;
  todayDate: string;
  elderMode: boolean;
  defaultCollapsedToCurrentPeriod?: boolean;
  careeMap?: Map<string, Caree>;
  rankedById?: Map<string, RankedPharmacyInfo>;
  claimingId?: string | null;
  isCouponClaimed?: (pharmacy: PharmacyPartner) => boolean;
  onPickPharmacy?: (prescriptionId: string) => void;
  onViewPharmacyOnMap?: (pharmacyId: string) => void;
  onClaimCoupon?: (pharmacy: PharmacyPartner) => void;
  onViewSavedVouchers?: () => void;
  onOpenManagePharmacies?: (careeId: string) => void;
  onOpenAddPrescription?: () => void;
  onMarkDone: (rx: Prescription, refill: RefillPeriod) => void;
  onSimulateConcurrentConflict?: (rx: Prescription, refill: RefillPeriod) => void;
}

function formatShortDateRange(start: string, end: string): string {
  const s = start.length >= 10 ? start.slice(5).replace('-', '/') : start;
  const e = end.length >= 10 ? end.slice(5).replace('-', '/') : end;
  return `${s}~${e}`;
}

function formatShortFulfilledTime(isoStr: string | null): string {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Taipei',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
    return `${get('month')}/${get('day')} ${get('hour')}:${get('minute')}`;
  } catch {
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${mm}/${dd} ${hh}:${min}`;
  }
}

function formatShortActorName(rawName: string | null): string {
  if (!rawName) return '尚未領藥';
  // 精簡掉「（院所當日領取）」等長括弧備註，保留完整姓名於 title 屬性
  return rawName.replace(/（[^）]*）/g, '').trim() || rawName;
}

/**
 * 單一職責元件：「預約領藥提醒」三分格呈現
 * 將同次門診開立的慢箋（共 1～3 次領藥）以橫向三分格並排顯示：
 * - 四態顏色比照月曆圖例（淺橘：已預約、深橘：可領、淺藍：已領、灰色：逾期未領）
 * - 每格呈現：日期、執行人、時間、領的狀態，未領藥可直接點選「標記已領藥」
 * - 若已綁定鄰近合作藥局，於三分格下方連動顯示藥局電話、地點、領慢箋注意事項與優惠
 */
export default function PrescriptionRefillTriGrid({
  prescriptions,
  selectedDayRefills,
  selectedDate,
  todayDate,
  elderMode,
  defaultCollapsedToCurrentPeriod = false,
  careeMap,
  rankedById,
  claimingId = null,
  isCouponClaimed,
  onPickPharmacy,
  onViewPharmacyOnMap,
  onClaimCoupon,
  onViewSavedVouchers,
  onOpenManagePharmacies,
  onOpenAddPrescription,
  onMarkDone,
}: PrescriptionRefillTriGridProps) {
  const [expandedRxIds, setExpandedRxIds] = useState<Record<string, boolean>>(
    {}
  );

  if (prescriptions.length === 0) {
    return (
      <AccessibleCard className="p-5 text-center space-y-2.5">
        <p className="text-base font-bold text-[#2B2D42]">
          尚無進行中的預約領藥排程
        </p>
        <p className="text-sm text-[#6B7280]">
          可拍照建立慢箋領藥排程，自動計算領藥區間並開啟提醒。
        </p>
        {onOpenAddPrescription && (
          <AccessibleButton
            type="button"
            variant="blue"
            elderMode={elderMode}
            onClick={onOpenAddPrescription}
          >
            拍照建慢箋
          </AccessibleButton>
        )}
      </AccessibleCard>
    );
  }

  // 若使用者點選月曆上的某一天，優先把當日對應的慢箋排在最前面並標示對應格
  const matchedRxIds = new Set(
    selectedDayRefills.map((evt) => evt.prescription.prescriptionId)
  );
  const matchedPeriodKeys = new Set(
    selectedDayRefills.map(
      (evt) => `${evt.prescription.prescriptionId}:${evt.period.refillSequence}`
    )
  );

  const orderedPrescriptions = [...prescriptions].sort((a, b) => {
    const aMatched = matchedRxIds.has(a.prescriptionId) ? 0 : 1;
    const bMatched = matchedRxIds.has(b.prescriptionId) ? 0 : 1;
    return aMatched - bMatched;
  });

  return (
    <section aria-label="預約領藥提醒" className="space-y-3">
      {orderedPrescriptions.map((rx) => {
        const chosenEntry =
          rx.selectedPharmacyId && rankedById
            ? rankedById.get(rx.selectedPharmacyId) ?? null
            : null;
        const chosenPharmacy = chosenEntry?.pharmacy ?? null;
        const caree = careeMap?.get(rx.careeId);

        const isExpanded = Boolean(expandedRxIds[rx.prescriptionId]);
        const canCollapsePeriods =
          defaultCollapsedToCurrentPeriod && rx.refills.length > 1;
        const focalRefill = pickFocalRefillPeriod(rx.refills, todayDate);
        const visibleRefills =
          canCollapsePeriods && !isExpanded && focalRefill
            ? [focalRefill]
            : rx.refills;

        // 單期精簡模式或高齡模式使用單欄；多期展開於 360px 窄螢幕改單欄避免擠壓
        const gridColsClass =
          elderMode || visibleRefills.length === 1
            ? 'grid-cols-1'
            : visibleRefills.length === 3
              ? 'grid-cols-1 sm:grid-cols-3'
              : visibleRefills.length === 2
                ? 'grid-cols-1 sm:grid-cols-2'
                : 'grid-cols-1';

        return (
          <AccessibleCard
            key={rx.prescriptionId}
            className="p-4 sm:p-5 space-y-3"
          >
            {/* Header Row: 簡潔處方標題 + 醫療院所 + 輕量藥局連結 */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-base font-extrabold text-[#2B2D42] break-words whitespace-normal leading-snug">
                  {rx.title}
                </p>
                <p className="text-xs sm:text-sm text-[#6B7280] break-words whitespace-normal">
                  {caree ? `${caree.nickname} · ` : ''}
                  {rx.hospitalOrClinic}
                </p>
              </div>

              {onPickPharmacy ? (
                <button
                  type="button"
                  onClick={() => onPickPharmacy(rx.prescriptionId)}
                  className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#EBF8F6] hover:bg-[#DDF2EE] px-3 min-h-[44px] text-xs sm:text-sm font-bold text-[#1F7A6F] shrink-0 transition-colors"
                >
                  <Store className="h-4 w-4 text-[#2A9D8F] shrink-0" />
                  <span>{chosenPharmacy ? '換藥局' : '選藥局'}</span>
                </button>
              ) : onOpenManagePharmacies ? (
                <button
                  type="button"
                  onClick={() => onOpenManagePharmacies(rx.careeId)}
                  className="inline-flex items-center justify-center gap-1 rounded-xl text-[#1F7A6F] hover:bg-[#EBF8F6] px-2.5 min-h-[44px] text-xs sm:text-sm font-bold shrink-0 transition-colors"
                >
                  <span>鄰近藥局</span>
                </button>
              ) : null}
            </div>

            {/* 領藥期別卡片：預設只顯示當期 1 期，可展開完整 3 期 */}
            <div
              data-testid="prescription-refill-grid"
              className={`grid ${gridColsClass} ${elderMode ? 'gap-3' : 'gap-2.5 sm:gap-3'}`}
            >
              {visibleRefills.map((refill) => {
                const visualState = getRefillPeriodVisualState(
                  refill,
                  todayDate
                );
                const meta = REFILL_STATE_META[visualState];
                const isDone = visualState === 'completed';
                const isSelectedDateMatch = matchedPeriodKeys.has(
                  `${rx.prescriptionId}:${refill.refillSequence}`
                );

                return (
                  <div
                    key={refill.refillSequence}
                    className={`min-w-0 rounded-2xl border ${
                      elderMode ? 'p-4 gap-3' : 'p-3 gap-2.5'
                    } flex flex-col justify-between transition-all ${
                      meta.cardClass
                    } ${
                      isSelectedDateMatch
                        ? 'ring-2 ring-[#2A9D8F] shadow-sm'
                        : ''
                    }`}
                    aria-label={`第 ${refill.refillSequence} 次領藥，狀態：${meta.shortLabel}`}
                  >
                    <div className="space-y-1.5 min-w-0">
                      {/* 次別 + 領的狀態（顏色比照月曆圖例） */}
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span
                          className={`font-extrabold text-[#2B2D42] break-words whitespace-normal ${
                            elderMode ? 'text-base' : 'text-xs sm:text-sm'
                          }`}
                        >
                          第 {refill.refillSequence} 次領藥
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-extrabold break-words whitespace-normal ${
                            elderMode ? 'text-sm' : 'text-xs'
                          } ${meta.textClass}`}
                        >
                          <span
                            aria-hidden="true"
                            className={`h-2.5 w-2.5 rounded-full shrink-0 ${meta.dotClass}`}
                          />
                          <span>{meta.shortLabel}</span>
                        </span>
                      </div>

                      {/* 日期、執行人、時間 */}
                      <dl
                        className={`space-y-1 leading-relaxed break-words whitespace-normal ${
                          elderMode ? 'text-sm' : 'text-xs'
                        }`}
                      >
                        <div className="min-w-0">
                          <dt className="sr-only">日期</dt>
                          <dd
                            className="font-mono font-bold text-[#2B2D42] tabular-nums break-words whitespace-normal"
                            title={`${refill.windowStartDate} ～ ${refill.windowEndDate}`}
                          >
                            {elderMode
                              ? `${refill.windowStartDate.replaceAll('-', '/')} ～ ${refill.windowEndDate.replaceAll('-', '/')}`
                              : formatShortDateRange(
                                  refill.windowStartDate,
                                  refill.windowEndDate
                                )}
                          </dd>
                        </div>

                        <div className="flex flex-wrap items-baseline gap-1 min-w-0">
                          <dt className="text-[#6B7280] shrink-0">領藥人：</dt>
                          <dd
                            className="font-semibold text-[#2B2D42] break-words whitespace-normal min-w-0"
                            title={refill.fulfilledByDisplayName ?? '尚未領藥'}
                          >
                            {isDone
                              ? formatShortActorName(
                                  refill.fulfilledByDisplayName
                                )
                              : '待領藥'}
                          </dd>
                        </div>

                        <div className="flex flex-wrap items-baseline gap-1 min-w-0">
                          <dt className="text-[#6B7280] shrink-0">時間：</dt>
                          <dd className="font-mono text-[#6B7280] tabular-nums break-words whitespace-normal min-w-0">
                            {isDone
                              ? formatShortFulfilledTime(refill.fulfilledAt)
                              : '—'}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {/* 直接點擊「標記已領藥」或顯示已完成（次要操作改用暖灰底，保留首頁單一橘色主按鈕） */}
                    {isDone ? (
                      <div className="pt-2 border-t border-black/5 flex items-center justify-center gap-1.5 min-h-[44px] text-xs sm:text-sm font-bold text-[#1F7A6F] break-words whitespace-normal">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2A9D8F]" />
                        <span>已領藥</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onMarkDone(rx, refill)}
                        className={`w-full rounded-xl bg-[#F5EDE4] hover:bg-[#ECE0D3] active:scale-[0.98] text-[#2B2D42] px-2.5 py-2 font-bold transition-all break-words whitespace-normal leading-snug ${
                          elderMode
                            ? 'min-h-[48px] text-base'
                            : 'min-h-[44px] text-xs sm:text-sm'
                        }`}
                      >
                        標記已領藥
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* 展開／收合完整 3 次領藥期程切換 */}
            {canCollapsePeriods && (
              <button
                type="button"
                data-testid="toggle-all-refills-btn"
                aria-expanded={isExpanded}
                onClick={() =>
                  setExpandedRxIds((prev) => ({
                    ...prev,
                    [rx.prescriptionId]: !prev[rx.prescriptionId],
                  }))
                }
                className="w-full min-h-[44px] rounded-xl text-sm font-semibold text-[#1F7A6F] hover:bg-[#EBF8F6] flex items-center justify-center gap-1.5 transition-colors"
              >
                {isExpanded ? (
                  <>
                    <span>收合為當期領藥</span>
                    <ChevronUp className="h-4 w-4 shrink-0" />
                  </>
                ) : (
                  <>
                    <span>查看完整 {rx.refills.length} 次領藥期程</span>
                    <ChevronDown className="h-4 w-4 shrink-0" />
                  </>
                )}
              </button>
            )}

            {/* Subtle footer: selected date context only */}
            {matchedRxIds.has(rx.prescriptionId) && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs sm:text-sm text-[#6B7280]">
                <span className="font-mono tabular-nums break-words whitespace-normal">
                  已對應選取日 {selectedDate.replaceAll('-', '/')}
                </span>
              </div>
            )}

            {/* Linked Selected Partner Pharmacy Info: 電話、地點、領慢箋注意事項、專屬優惠 */}
            {chosenPharmacy && chosenEntry && onViewPharmacyOnMap && onClaimCoupon && isCouponClaimed && onViewSavedVouchers && (
              <div className="rounded-2xl border border-[#BBE5DF] bg-[#EBF8F6]/70 p-3.5 space-y-3 mt-1">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs sm:text-sm font-extrabold text-[#1F7A6F] break-words whitespace-normal leading-relaxed">
                      已選定領藥合作藥局 · 距住家約{' '}
                      {chosenEntry.meters >= 1000
                        ? `${(chosenEntry.meters / 1000).toFixed(1)} 公里`
                        : `${chosenEntry.meters} 公尺`}
                      （步行約 {chosenEntry.walkMinutes} 分鐘）
                    </p>
                    <h3 className="text-base font-extrabold text-[#2B2D42] mt-0.5 break-words whitespace-normal">
                      {chosenPharmacy.name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onViewPharmacyOnMap(chosenPharmacy.pharmacyId)
                    }
                    className="min-h-[44px] px-3 rounded-xl border border-[#BBE5DF] bg-[#FFFFFF] text-sm font-bold text-[#1F7A6F] hover:bg-[#EBF8F6] inline-flex items-center shrink-0 break-words whitespace-normal"
                  >
                    在地圖查看
                  </button>
                </div>

                <div
                  className={`grid ${
                    elderMode ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
                  } gap-3 text-sm text-[#2B2D42]`}
                >
                  <div className="rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3 py-2.5 flex items-start gap-2.5 min-w-0">
                    <Phone className="h-4 w-4 text-[#2A9D8F] shrink-0 mt-1" />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-bold text-[#6B7280]">
                        藥局電話與營業時間
                      </p>
                      <p className="font-bold tabular-nums break-words whitespace-normal">
                        {chosenPharmacy.phone}
                      </p>
                      <p className="text-xs sm:text-sm text-[#6B7280] break-words whitespace-normal leading-relaxed">
                        {chosenPharmacy.businessHours}
                      </p>
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3 py-2.5 flex items-start gap-2.5 min-w-0">
                    <MapPin className="h-4 w-4 text-[#E07A38] shrink-0 mt-1" />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-bold text-[#6B7280]">
                        藥局地點
                      </p>
                      <p className="font-bold leading-relaxed break-words whitespace-normal">
                        {chosenPharmacy.address}
                      </p>
                      {chosenPharmacy.mapCoords?.landmark && (
                        <p className="text-xs sm:text-sm text-[#6B7280] break-words whitespace-normal leading-relaxed">
                          {chosenPharmacy.mapCoords.landmark}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-[#F6D5BE] bg-[#FFF4EC] px-3.5 py-2.5 space-y-1.5 text-sm text-[#C05621] leading-relaxed">
                  <p className="font-extrabold flex items-center gap-1.5">
                    <Info className="h-4 w-4 text-[#E07A38] shrink-0" />
                    <span>領慢箋注意事項</span>
                  </p>
                  <ul className="list-disc pl-5 space-y-1 leading-relaxed break-words whitespace-normal">
                    <li>
                      請攜帶就醫者「健保卡」與「慢性病連續處方箋正本」（免掛號費與部分負擔）。
                    </li>
                    <li>
                      家屬代領請一併攜帶代領人身分證件；請務必於各期可領藥截止日前完成領藥，避免逾期失效。
                    </li>
                    {chosenPharmacy.services.includes(
                      'CHRONIC_RX_RESERVATION'
                    ) && (
                      <li>
                        本門市提供「慢箋預約調劑」，建議出發前先撥打{' '}
                        <span className="font-mono font-bold">
                          {chosenPharmacy.phone}
                        </span>{' '}
                        確認備藥，現場免久候。
                      </li>
                    )}
                  </ul>
                </div>

                <div className="rounded-xl border border-[#F6D5BE] bg-[#FFF4EC] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs sm:text-sm font-extrabold text-[#C05621] break-words whitespace-normal">
                      本門市相關優惠（{chosenPharmacy.adDisclosureLabel}）
                    </p>
                    <p className="text-sm font-extrabold text-[#2B2D42] break-words whitespace-normal leading-relaxed">
                      {chosenPharmacy.offerHeadline}
                    </p>
                    {chosenPharmacy.promotedNonRxProducts[0] && (
                      <p className="text-xs sm:text-sm text-[#6B7280] break-words whitespace-normal leading-relaxed">
                        推薦照護用品：
                        {chosenPharmacy.promotedNonRxProducts[0].title}（
                        {chosenPharmacy.promotedNonRxProducts[0].priceNote}）
                      </p>
                    )}
                  </div>
                  {isCouponClaimed(chosenPharmacy) ? (
                    <AccessibleButton
                      type="button"
                      variant="secondary"
                      elderMode={elderMode}
                      onClick={onViewSavedVouchers}
                      className="min-h-[44px] px-4 text-sm shrink-0 whitespace-normal break-words h-auto py-2"
                    >
                      <CheckCircle2 className="h-4 w-4 text-[#2A9D8F] shrink-0" />
                      <span>已領取・查看已存優惠券</span>
                    </AccessibleButton>
                  ) : (
                    <AccessibleButton
                      type="button"
                      variant="orange"
                      elderMode={elderMode}
                      disabled={claimingId === chosenPharmacy.pharmacyId}
                      onClick={() => onClaimCoupon(chosenPharmacy)}
                      className="min-h-[44px] px-4 text-sm shrink-0 whitespace-normal break-words h-auto py-2"
                    >
                      {claimingId === chosenPharmacy.pharmacyId ? (
                        <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                      ) : (
                        <Ticket className="h-4 w-4 shrink-0" />
                      )}
                      <span>領取優惠券</span>
                    </AccessibleButton>
                  )}
                </div>
              </div>
            )}
          </AccessibleCard>
        );
      })}
    </section>
  );
}
