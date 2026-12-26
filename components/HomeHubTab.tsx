'use client';

import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Baby,
  BellRing,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardEdit,
  Link2,
  Mic,
  Pill,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import {
  AccessibleAlert,
  AccessibleBottomSheet,
  AccessibleButton,
  AccessibleCard,
} from './ui/AccessiblePrimitives';
import AddPrescriptionModal from './AddPrescriptionModal';
import PrescriptionRefillTriGrid from './PrescriptionRefillTriGrid';
import {
  buildMonthCalendarGrid,
  buildWeekStripCells,
  getVisitTrafficLight,
  indexRefillEventsByDate,
  pad2,
  parseYearMonth,
  REFILL_STATE_META,
  shiftYearMonth,
  TRAFFIC_LIGHT_META,
} from '@/lib/calendar-utils';
import { partitionHomeVisits } from '@/lib/home-utils';
import {
  formatDateTimeTw,
  formatTimeSlotLabel,
  getTodayDateStr,
} from '@/lib/nhi-calculator';
import { isSelfCareeProfile } from '@/lib/custom-user-sandbox';
import type {
  Caree,
  CaregiverMember,
  Prescription,
  RefillPeriod,
  VisitSchedule,
} from '@/lib/types';

interface HomeHubTabProps {
  activeCaree: Caree;
  visibleCarees: Caree[];
  currentUser: CaregiverMember;
  visits: VisitSchedule[];
  prescriptions: Prescription[];
  todayDate: string;
  elderMode: boolean;
  onOpenPharmacyTab: (careeId: string) => void;
  onOpenVoiceDailyRecord: () => void;
  onOpenVisit: (careeId: string, visitId: string) => void;
  onOpenAddVisit: (dateStr: string) => void;
  onDeleteVisit?: (visitId: string) => void;
  calendarExpanded?: boolean;
  onChangeCalendarExpanded?: (expanded: boolean) => void;
  calendarMonthCursor?: { year: number; month: number } | null;
  onChangeCalendarMonthCursor?: (
    cursor: { year: number; month: number } | null
  ) => void;
  calendarPickedDate?: string | null;
  onChangeCalendarPickedDate?: (dateStr: string | null) => void;
  onAddPrescription: (rx: Prescription) => void;
  onOpenSelfReportedEditor: (careeId: string) => void;
  onSelfConfirmAction: (
    careeId: string,
    action: 'APPROVE' | 'REQUEST_REVISION',
    revisionNote?: string
  ) => void;
  onRespondCareeLinkRequest: (
    careeId: string,
    requestId: string,
    approve: boolean
  ) => void;
  onFulfillRefill: (
    prescriptionId: string,
    refillSequence: 1 | 2 | 3,
    expectedVersion: number,
    actorName?: string,
    actorId?: string
  ) =>
    | { ok: true }
    | {
        ok: false;
        alreadyFulfilledBy: string;
        alreadyFulfilledAt: string;
      };
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

function isCompletedRefillMatchDate(
  dateStr: string,
  fulfilledAt: string | null,
  windowStartDate: string
): boolean {
  const fulfilledDay =
    fulfilledAt && fulfilledAt.length >= 10 ? fulfilledAt.slice(0, 10) : null;
  if (fulfilledDay) return dateStr === fulfilledDay;
  return dateStr === windowStartDate;
}

function formatDateSlash(isoOrDate: string): string {
  return isoOrDate.slice(0, 10).replaceAll('-', '/');
}

export default function HomeHubTab({
  activeCaree,
  visibleCarees,
  currentUser,
  visits,
  prescriptions,
  todayDate,
  elderMode,
  onOpenPharmacyTab,
  onOpenVoiceDailyRecord,
  onOpenVisit,
  onOpenAddVisit,
  onDeleteVisit,
  calendarExpanded: controlledCalendarExpanded,
  onChangeCalendarExpanded,
  calendarMonthCursor: controlledMonthCursor,
  onChangeCalendarMonthCursor,
  calendarPickedDate: controlledPickedDate,
  onChangeCalendarPickedDate,
  onAddPrescription,
  onOpenSelfReportedEditor,
  onSelfConfirmAction,
  onRespondCareeLinkRequest,
  onFulfillRefill,
}: HomeHubTabProps) {
  const effectiveToday = todayDate || getTodayDateStr();
  const [showRevisionFormFor, setShowRevisionFormFor] = useState<string | null>(
    null
  );
  const [revisionReason, setRevisionReason] = useState('');
  const [refillFeedback, setRefillFeedback] = useState<{
    tone: 'mist' | 'honey';
    message: string;
  } | null>(null);

  // Calendar state supports controlled persistence from CareCompanionApp so adding/deleting visits stays synced in view
  const [localCalendarExpanded, setLocalCalendarExpanded] = useState(false);
  const [showAllVisitsCareeId, setShowAllVisitsCareeId] = useState<string | null>(
    null
  );
  const showAllVisits = showAllVisitsCareeId === activeCaree.careeId;
  const [showAddRxModal, setShowAddRxModal] = useState(false);
  const [pendingDeleteVisit, setPendingDeleteVisit] =
    useState<VisitSchedule | null>(null);

  const initialYm = parseYearMonth(effectiveToday);
  const [localMonthCursor, setLocalMonthCursor] = useState<{
    year: number;
    month: number;
  } | null>(null);
  const [localPickedDate, setLocalPickedDate] = useState<string | null>(null);
  const [dayModalOpen, setDayModalOpen] = useState(false);

  const calendarExpanded = controlledCalendarExpanded ?? localCalendarExpanded;
  const setCalendarExpanded = (next: boolean | ((prev: boolean) => boolean)) => {
    const value = typeof next === 'function' ? next(calendarExpanded) : next;
    if (onChangeCalendarExpanded) onChangeCalendarExpanded(value);
    else setLocalCalendarExpanded(value);
  };

  const monthCursor =
    controlledMonthCursor !== undefined ? controlledMonthCursor : localMonthCursor;
  const setMonthCursor = (next: { year: number; month: number } | null) => {
    if (onChangeCalendarMonthCursor) onChangeCalendarMonthCursor(next);
    else setLocalMonthCursor(next);
  };

  const pickedDate =
    controlledPickedDate !== undefined ? controlledPickedDate : localPickedDate;
  const setPickedDate = (next: string | null) => {
    if (onChangeCalendarPickedDate) onChangeCalendarPickedDate(next);
    else setLocalPickedDate(next);
  };
  const isClient = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  const viewYear = monthCursor?.year ?? initialYm.year;
  const viewMonth = monthCursor?.month ?? initialYm.month;
  const selectedDate = pickedDate ?? effectiveToday;

  useEffect(() => {
    if (!dayModalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDayModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dayModalOpen]);

  const visibleIds = useMemo(
    () => new Set(visibleCarees.map((c) => c.careeId)),
    [visibleCarees]
  );
  const careeMap = useMemo(
    () => new Map(visibleCarees.map((c) => [c.careeId, c])),
    [visibleCarees]
  );

  const activeCareeVisits = useMemo(
    () => visits.filter((v) => v.careeId === activeCaree.careeId),
    [visits, activeCaree.careeId]
  );

  const {
    primaryVisit,
    secondaryVisits,
    visibleSecondaryVisits,
    hiddenCount,
  } = useMemo(
    () => partitionHomeVisits(activeCareeVisits, effectiveToday, 2),
    [activeCareeVisits, effectiveToday]
  );
  const compactListVisits = showAllVisits
    ? secondaryVisits
    : visibleSecondaryVisits;

  const familyVisits = useMemo(
    () => visits.filter((v) => visibleIds.has(v.careeId)),
    [visits, visibleIds]
  );
  const familyPrescriptions = useMemo(
    () => prescriptions.filter((rx) => visibleIds.has(rx.careeId)),
    [prescriptions, visibleIds]
  );
  const activeCareePrescriptions = useMemo(
    () =>
      familyPrescriptions.filter((rx) => rx.careeId === activeCaree.careeId),
    [familyPrescriptions, activeCaree.careeId]
  );

  // Urgent confirmations requiring immediate action
  const selfPendingConfirmCarees = visibleCarees.filter(
    (c) =>
      isSelfCareeProfile(c, currentUser) &&
      c.selfReportedProfile.managementMode === 'SELF_CONFIRM_REQUIRED' &&
      c.selfReportedProfile.confirmationStatus === 'PENDING_CONFIRMATION' &&
      c.selfReportedProfile.pendingDraft !== null
  );
  const editorRevisionTodos = visibleCarees.filter(
    (c) =>
      currentUser.role !== 'SELF_CAREE' &&
      c.selfReportedProfile.confirmationStatus === 'REVISION_REQUESTED' &&
      (c.selfReportedProfile.lastModifiedByUserId === currentUser.userId ||
        currentUser.role === 'PRIMARY_CAREGIVER')
  );
  const pendingLinkRequestCards = visibleCarees.flatMap((c) => {
    const reqs = c.pendingLinkRequests ?? [];
    const canApprove =
      c.type === 'CHILD'
        ? c.legalGuardianConsent?.guardianUserId === currentUser.userId ||
          c.createdByUserId === currentUser.userId
        : currentUser.linkedCareeId === c.careeId ||
          c.authorizedUserIds.includes(currentUser.userId);
    if (!canApprove) return [];
    return reqs.map((req) => ({ caree: c, req }));
  });

  const highPriorityCount =
    pendingLinkRequestCards.length +
    editorRevisionTodos.length +
    selfPendingConfirmCarees.length;

  // Memoized calendar grid, week strip, and O(1) visit/refill lookup maps
  const cells = useMemo(
    () => buildMonthCalendarGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );
  const weekAnchor = selectedDate || effectiveToday;
  const weekCells = useMemo(() => buildWeekStripCells(weekAnchor), [weekAnchor]);
  const weekAnchorYm = useMemo(() => parseYearMonth(weekAnchor), [weekAnchor]);
  const monthPrefix = `${viewYear}-${pad2(viewMonth)}`;

  const visitsByDate = useMemo(() => {
    const map = new Map<string, VisitSchedule[]>();
    for (const v of familyVisits) {
      const arr = map.get(v.scheduledDate) ?? [];
      arr.push(v);
      map.set(v.scheduledDate, arr);
    }
    return map;
  }, [familyVisits]);

  const refillsByDate = useMemo(() => {
    const allDates: string[] = [selectedDate];
    for (const c of cells) allDates.push(c.dateStr);
    for (const c of weekCells) allDates.push(c.dateStr);
    return indexRefillEventsByDate(allDates, familyPrescriptions, effectiveToday);
  }, [cells, weekCells, selectedDate, familyPrescriptions, effectiveToday]);

  const selectedDayVisits = useMemo(
    () =>
      [...(visitsByDate.get(selectedDate) ?? [])].sort((a, b) =>
        a.timeSlot.localeCompare(b.timeSlot)
      ),
    [visitsByDate, selectedDate]
  );
  const selectedDayRefills = useMemo(
    () => refillsByDate.get(selectedDate) ?? [],
    [refillsByDate, selectedDate]
  );
  const selectedTotalCount =
    selectedDayVisits.length + selectedDayRefills.length;

  const allMonthEventDates = useMemo(
    () =>
      Array.from(
        new Set(
          cells
            .filter((c) => c.inCurrentMonth)
            .filter(
              (c) =>
                (visitsByDate.get(c.dateStr)?.length ?? 0) > 0 ||
                (refillsByDate.get(c.dateStr)?.length ?? 0) > 0
            )
            .map((c) => c.dateStr)
        )
      ),
    [cells, visitsByDate, refillsByDate]
  );
  const monthEventDates = useMemo(
    () => allMonthEventDates.slice(0, 6),
    [allMonthEventDates]
  );
  const extraMonthEventCount = Math.max(0, allMonthEventDates.length - 6);

  const handleShiftMonth = (delta: number) => {
    setMonthCursor(shiftYearMonth(viewYear, viewMonth, delta));
  };

  const handleJumpToday = () => {
    setMonthCursor(null);
    setPickedDate(effectiveToday);
  };

  const handleMarkRefillDone = (rx: Prescription, refill: RefillPeriod) => {
    const result = onFulfillRefill(
      rx.prescriptionId,
      refill.refillSequence,
      refill.version
    );
    if (result.ok) {
      setRefillFeedback({
        tone: 'mist',
        message: `已由 ${currentUser.displayName} 核銷「${rx.title}」第 ${refill.refillSequence} 次領藥，並自動停止該期後續催領提醒。`,
      });
    } else {
      setRefillFeedback({
        tone: 'honey',
        message: `此期慢箋已由 ${result.alreadyFulfilledBy} 於 ${formatDateTimeTw(
          result.alreadyFulfilledAt
        )} 完成領藥，已為您攔截重複領藥。`,
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* 0. 僅於存在即時待確認項目時顯示（病史本人確認／串連申請） */}
      {highPriorityCount > 0 && (
        <section aria-label="優先待處理提醒" className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-base font-extrabold text-[#2B2D42] flex items-center gap-2">
              <BellRing className="h-5 w-5 text-[#E07A38]" />
              <span>待您確認提醒</span>
              <span className="rounded-lg bg-[#E07A38] text-white text-xs font-bold px-2 py-0.5 tabular-nums">
                {highPriorityCount} 項
              </span>
            </h2>
          </div>

          {pendingLinkRequestCards.map(({ caree, req }) => (
            <AccessibleCard
              key={`linkreq-${caree.careeId}-${req.requestId}`}
              tone="mist"
              className="p-4 border-[#BBE5DF] space-y-3"
            >
              <div className="flex items-start gap-2.5">
                {caree.type === 'CHILD' ? (
                  <Baby className="h-5 w-5 text-[#2A9D8F] shrink-0 mt-0.5" />
                ) : (
                  <Link2 className="h-5 w-5 text-[#2A9D8F] shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-extrabold text-[#2B2D42] break-words whitespace-normal">
                    家庭檔案串連申請：{req.requesterName} 申請加入「{caree.nickname}」
                  </p>
                  <p className="text-xs sm:text-sm text-[#1F7A6F] leading-relaxed break-words whitespace-normal">
                    {caree.type === 'CHILD'
                      ? `系統比對為同一位兒童（${caree.displayName}·${caree.generalDemographics.birthYear}年生）。請由法定代理人確認核准共用同一份檔案。`
                      : `系統比對為同一位家人（${caree.displayName}·${caree.generalDemographics.birthYear}年生）。同意後將共享看診紀錄與慢箋排程。`}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <AccessibleButton
                  type="button"
                  variant="blue"
                  elderMode={elderMode}
                  onClick={() =>
                    onRespondCareeLinkRequest(caree.careeId, req.requestId, true)
                  }
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>同意加入共用</span>
                </AccessibleButton>
                <AccessibleButton
                  type="button"
                  variant="secondary"
                  elderMode={elderMode}
                  onClick={() =>
                    onRespondCareeLinkRequest(caree.careeId, req.requestId, false)
                  }
                >
                  <span>婉拒申請</span>
                </AccessibleButton>
              </div>
            </AccessibleCard>
          ))}

          {editorRevisionTodos.map((c) => (
            <AccessibleCard
              key={`rev-${c.careeId}`}
              tone="apricot"
              className="p-4 border-[#F6D5BE] space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-5 w-5 text-[#E07A38] shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-extrabold text-[#C05621] break-words whitespace-normal">
                    待處理：{c.nickname}退回自述病史修改，請協助調整
                  </p>
                  <p className="text-xs sm:text-sm text-[#C05621]/90 leading-relaxed break-words whitespace-normal">
                    本人回饋：「{c.selfReportedProfile.revisionNote || '請家人協助再核對內容'}」
                  </p>
                </div>
              </div>
              <AccessibleButton
                type="button"
                variant="secondary"
                fullWidth
                elderMode={elderMode}
                onClick={() => onOpenSelfReportedEditor(c.careeId)}
              >
                <span>立即前往處理調整</span>
                <ChevronRight className="h-4 w-4 shrink-0" />
              </AccessibleButton>
            </AccessibleCard>
          ))}

          {selfPendingConfirmCarees.map((c) => {
            const p = c.selfReportedProfile;
            const draft = p.pendingDraft!;
            const isRevising = showRevisionFormFor === c.careeId;

            return (
              <AccessibleCard
                key={`confirm-${c.careeId}`}
                tone="honey"
                className="p-4 border-[#F6D5BE] space-y-3.5"
              >
                <div className="space-y-1">
                  <h3 className="text-base font-extrabold text-[#C05621] flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-[#E07A38] shrink-0" />
                    <span>請確認下面資料</span>
                  </h3>
                  <p className="text-xs sm:text-sm font-semibold text-[#C05621] leading-relaxed break-words whitespace-normal">
                    由 {p.lastModifiedByName} {formatDateSlash(p.lastModifiedAt)}{' '}
                    幫您修改；確認前仍保留原生效版本
                  </p>
                </div>

                <div className="space-y-2.5 text-sm">
                  {[
                    {
                      label: '自述現況／過去病史',
                      before: p.medicalHistory,
                      after: draft.medicalHistory,
                    },
                    {
                      label: '自述藥物過敏',
                      before: p.drugAllergies,
                      after: draft.drugAllergies,
                    },
                    {
                      label: '自述食物過敏',
                      before: p.foodAllergies,
                      after: draft.foodAllergies,
                    },
                  ].map((row) => {
                    const changed = (row.before ?? '') !== (row.after ?? '');
                    return (
                      <div
                        key={row.label}
                        className="rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] p-3 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[#1F7A6F]">
                            {row.label}
                          </span>
                          {changed && (
                            <span className="text-xs font-bold text-[#E07A38]">
                              本次有更新
                            </span>
                          )}
                        </div>
                        {changed && (
                          <p className="text-xs text-[#6B7280] line-through leading-relaxed break-words whitespace-normal">
                            原版：{row.before || '尚未填寫'}
                          </p>
                        )}
                        <p className="font-semibold text-[#2B2D42] leading-relaxed break-words whitespace-normal">
                          新內容：{row.after || '尚未填寫'}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {isRevising ? (
                  <div className="space-y-3 pt-1">
                    <textarea
                      rows={2}
                      value={revisionReason}
                      onChange={(e) => setRevisionReason(e.target.value)}
                      placeholder="請簡短說明需要調整的地方（例：止痛藥不是過敏，只是胃會不太舒服）"
                      className="w-full rounded-xl border border-[#F6D5BE] bg-[#FFFFFF] px-3 py-2 text-sm text-[#2B2D42]"
                    />
                    <div className="flex flex-col sm:flex-row gap-3">
                      <AccessibleButton
                        type="button"
                        variant="blue"
                        elderMode={elderMode}
                        className="flex-1"
                        onClick={() => {
                          onSelfConfirmAction(
                            c.careeId,
                            'REQUEST_REVISION',
                            revisionReason.trim() || '請家屬協助再核對修改內容'
                          );
                          setShowRevisionFormFor(null);
                          setRevisionReason('');
                        }}
                      >
                        送出退回給{p.lastModifiedByName}
                      </AccessibleButton>
                      <AccessibleButton
                        type="button"
                        variant="secondary"
                        elderMode={elderMode}
                        onClick={() => setShowRevisionFormFor(null)}
                      >
                        取消
                      </AccessibleButton>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <AccessibleButton
                      type="button"
                      variant="blue"
                      elderMode={elderMode}
                      onClick={() => onSelfConfirmAction(c.careeId, 'APPROVE')}
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>本人確認無誤</span>
                    </AccessibleButton>
                    <AccessibleButton
                      type="button"
                      variant="secondary"
                      elderMode={elderMode}
                      onClick={() => setShowRevisionFormFor(c.careeId)}
                    >
                      <span>需調整</span>
                    </AccessibleButton>
                  </div>
                )}
              </AccessibleCard>
            );
          })}
        </section>
      )}

      {refillFeedback && (
        <AccessibleAlert
          tone={refillFeedback.tone}
          icon={
            refillFeedback.tone === 'mist' ? (
              <CheckCircle2 className="h-5 w-5 text-[#2A9D8F]" />
            ) : (
              <ShieldAlert className="h-5 w-5 text-[#E07A38]" />
            )
          }
          onDismiss={() => setRefillFeedback(null)}
          dismissLabel="關閉領藥提示"
        >
          {refillFeedback.message}
        </AccessibleAlert>
      )}

      {/* ================================================================= */}
      {/* 頂部精簡日曆：預設「本週 7 天橫向日曆條」，可一鍵「展開整月 ▾」 */}
      {/* ================================================================= */}
      <section aria-label="照護日曆" data-testid="home-calendar-section">
        <AccessibleCard className="p-2.5 sm:p-4 space-y-3">
          {/* 日曆標題列：左側年月（展開時附月切換），右側「展開整月 / 收合為本週」 */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {calendarExpanded ? (
              <div className="flex items-center gap-1 min-w-0 shrink-0">
                <button
                  type="button"
                  onClick={() => handleShiftMonth(-1)}
                  aria-label="上個月"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-[#FFFBF7] hover:bg-[#F5EDE4] flex items-center justify-center text-[#2B2D42] shrink-0 transition-colors"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <h1 className="px-1 text-base sm:text-lg font-extrabold text-[#2B2D42] font-mono tabular-nums whitespace-nowrap">
                  {viewYear}年{pad2(viewMonth)}月
                </h1>
                <button
                  type="button"
                  onClick={() => handleShiftMonth(1)}
                  aria-label="下個月"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-[#FFFBF7] hover:bg-[#F5EDE4] flex items-center justify-center text-[#2B2D42] shrink-0 transition-colors"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 min-w-0 pl-0.5">
                <Calendar
                  className="h-4 w-4 text-[#E07A38] shrink-0"
                  aria-hidden="true"
                />
                <h1 className="text-sm sm:text-base font-extrabold text-[#2B2D42] font-mono tabular-nums whitespace-nowrap">
                  {weekAnchorYm.year}年{pad2(weekAnchorYm.month)}月
                </h1>
              </div>
            )}

            <div className="flex items-center gap-2 shrink-0">
              {calendarExpanded && (
                <button
                  type="button"
                  onClick={handleJumpToday}
                  className="rounded-xl bg-[#F5EDE4] hover:bg-[#ECE0D3] px-3 min-h-[44px] text-xs sm:text-sm font-bold text-[#2B2D42] whitespace-nowrap transition-colors"
                >
                  今日
                </button>
              )}
              <button
                type="button"
                data-testid="toggle-home-calendar-btn"
                aria-expanded={calendarExpanded}
                onClick={() => setCalendarExpanded((v) => !v)}
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#F5EDE4] hover:bg-[#ECE0D3] text-[#2B2D42] px-3 min-h-[44px] text-xs sm:text-sm font-bold whitespace-nowrap transition-colors"
              >
                <span>{calendarExpanded ? '收合為本週' : '展開整月'}</span>
                {calendarExpanded ? (
                  <ChevronUp className="h-4 w-4 text-[#E07A38] shrink-0" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#E07A38] shrink-0" />
                )}
              </button>
            </div>
          </div>

          {!calendarExpanded ? (
            /* 預設收合：本週 7 天橫向日曆條（無圖例、無多餘大按鈕，360px 大字版單排不換行） */
            <div
              data-testid="home-week-strip"
              className="grid grid-cols-7 gap-1"
            >
              {weekCells.map((cell, idx) => {
                const dayVisits = visitsByDate.get(cell.dateStr) ?? [];
                const dayRefills = refillsByDate.get(cell.dateStr) ?? [];
                const hasVisit = dayVisits.length > 0;
                const availableRefills = dayRefills.filter(
                  (r) => r.state === 'available'
                );
                const completedTodayRefills = dayRefills.filter(
                  (r) =>
                    r.state === 'completed' &&
                    isCompletedRefillMatchDate(
                      cell.dateStr,
                      r.period.fulfilledAt,
                      r.period.windowStartDate
                    )
                );
                const scheduledBoundary = dayRefills.some(
                  (r) =>
                    r.state === 'scheduled' &&
                    (cell.dateStr === r.period.windowStartDate ||
                      cell.dateStr === r.period.windowEndDate)
                );
                const hasAvailable = availableRefills.length > 0;
                const hasCompletedMark = completedTodayRefills.length > 0;
                const showAvailablePillIcon = availableRefills.some(
                  (r) =>
                    cell.dateStr === effectiveToday ||
                    cell.dateStr === r.period.windowStartDate ||
                    cell.dateStr === r.period.windowEndDate
                );
                const isSelected = selectedDate === cell.dateStr;
                const isToday = cell.dateStr === effectiveToday;

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => {
                      setPickedDate(cell.dateStr);
                      setDayModalOpen(true);
                    }}
                    aria-pressed={isSelected}
                    aria-label={`${cell.dateStr} 星期${WEEKDAYS[idx]}${
                      isToday ? '（今日）' : ''
                    }${hasVisit ? `，${dayVisits.length} 筆看診` : ''}${
                      hasAvailable ? '，可領藥' : ''
                    }${hasCompletedMark ? '，已領藥' : ''}`}
                    className={`min-w-0 min-h-[64px] rounded-xl px-0.5 py-1.5 flex flex-col items-center justify-between transition-all active:scale-[0.97] ${
                      isSelected
                        ? 'bg-[#FFF4EC] ring-1.5 ring-[#E07A38]'
                        : isToday
                          ? 'bg-[#FFF4EC]/80 ring-1 ring-[#F6D5BE]'
                          : 'bg-[#FFFBF7] hover:bg-[#F5EDE4]/70'
                    }`}
                  >
                    <span
                      className={`text-[11px] font-bold leading-none week-strip-weekday ${
                        idx === 0 || idx === 6
                          ? 'text-[#E07A38]'
                          : 'text-[#6B7280]'
                      }`}
                    >
                      {WEEKDAYS[idx]}
                    </span>

                    <span
                      className={`font-mono text-sm font-extrabold tabular-nums leading-none week-strip-day ${
                        isToday
                          ? 'text-[#E07A38]'
                          : cell.inCurrentMonth
                            ? 'text-[#2B2D42]'
                            : 'text-[#9CA3AF]'
                      }`}
                    >
                      {cell.dayNumber}
                    </span>

                    {/* 直覺三色圖示化指示：看診(醫療藍) / 可領藥(暖陽橘) / 已領藥(薄荷青) */}
                    <div className="min-h-[16px] flex flex-col items-center justify-end gap-0.5 w-full px-0.5">
                      {(hasVisit || showAvailablePillIcon || hasCompletedMark) && (
                        <div className="flex items-center justify-center gap-[2px] sm:gap-1 max-w-full">
                          {hasVisit && (
                            <Stethoscope
                              aria-hidden="true"
                              className="h-[11px] w-[11px] sm:h-3.5 sm:w-3.5 text-[#2563EB] shrink-0"
                            />
                          )}
                          {showAvailablePillIcon && (
                            <Pill
                              aria-hidden="true"
                              className="h-[11px] w-[11px] sm:h-3.5 sm:w-3.5 text-[#E07A38] shrink-0"
                            />
                          )}
                          {hasCompletedMark && (
                            <CheckCircle2
                              aria-hidden="true"
                              className={`h-[11px] w-[11px] sm:h-3.5 sm:w-3.5 text-[#2A9D8F] shrink-0 ${
                                hasVisit && showAvailablePillIcon ? 'hidden sm:block' : ''
                              }`}
                            />
                          )}
                        </div>
                      )}
                      {hasAvailable ? (
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-full max-w-[26px] rounded-full bg-[#FDBA8C] border border-[#E07A38]"
                        />
                      ) : hasCompletedMark ? (
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-full max-w-[26px] rounded-full bg-[#2A9D8F]"
                        />
                      ) : hasVisit ? (
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-[#2563EB]"
                        />
                      ) : scheduledBoundary ? (
                        <span
                          aria-hidden="true"
                          className="h-0 w-full max-w-[22px] border-t-2 border-dashed border-[#D8CEC2]"
                        />
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            /* 展開整月：極簡 3 項圖示圖例 + 完整月曆網格 */
            <div className="space-y-2.5 pt-2 border-t border-[#EFE6DD]">
              {/* 極簡 3 項高對比圖示圖例：看診(醫療藍) / 可領藥(暖陽橘) / 已領藥(薄荷青) */}
              <div
                data-testid="calendar-icon-legend"
                className="flex flex-wrap items-center gap-2 text-xs px-0.5"
              >
                <span className="inline-flex items-center gap-1 rounded-lg bg-[#EFF6FF] border border-[#93C5FD] px-2 py-1 font-bold text-[#1D4ED8] whitespace-nowrap">
                  <Stethoscope
                    aria-hidden="true"
                    className="h-3.5 w-3.5 text-[#2563EB] shrink-0"
                  />
                  <span>看診</span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg bg-[#FFF3E8] border border-[#F4B183] px-2 py-1 font-bold text-[#C25E1A] whitespace-nowrap">
                  <Pill
                    aria-hidden="true"
                    className="h-3.5 w-3.5 text-[#E07A38] shrink-0"
                  />
                  <span>可領藥</span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg bg-[#E8F6F3] border border-[#8ED5CB] px-2 py-1 font-bold text-[#1E7E72] whitespace-nowrap">
                  <CheckCircle2
                    aria-hidden="true"
                    className="h-3.5 w-3.5 text-[#2A9D8F] shrink-0"
                  />
                  <span>已領藥</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFFBF7] border border-[#EFE6DD] px-2 py-1 font-semibold text-[#6B7280] whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="inline-block w-3.5 border-t-2 border-dashed border-[#D8CEC2]"
                  />
                  <span>待領區間</span>
                </span>
              </div>

              {/* Weekday Headers */}
              <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold text-[#6B7280] pb-1 border-b border-[#EFE6DD]">
                {WEEKDAYS.map((day, idx) => (
                  <div
                    key={day}
                    className={`min-w-0 week-strip-weekday ${
                      idx === 0 || idx === 6 ? 'text-[#E07A38]' : ''
                    }`}
                  >
                    {day}
                  </div>
                ))}
              </div>

              {/* Full-Month Calendar Grid */}
              <div
                data-testid="home-month-grid"
                className="grid grid-cols-7 gap-1"
              >
                {cells.map((cell) => {
                  const dayVisits = visitsByDate.get(cell.dateStr) ?? [];
                  const dayRefills = refillsByDate.get(cell.dateStr) ?? [];
                  const refillStates = Array.from(
                    new Set(dayRefills.map((r) => r.state))
                  );
                  const hasVisit = dayVisits.length > 0;
                  const availableRefills = dayRefills.filter(
                    (r) => r.state === 'available'
                  );
                  const completedDayRefills = dayRefills.filter(
                    (r) =>
                      r.state === 'completed' &&
                      isCompletedRefillMatchDate(
                        cell.dateStr,
                        r.period.fulfilledAt,
                        r.period.windowStartDate
                      )
                  );
                  const scheduledBoundary = dayRefills.some(
                    (r) =>
                      r.state === 'scheduled' &&
                      (cell.dateStr === r.period.windowStartDate ||
                        cell.dateStr === r.period.windowEndDate)
                  );
                  const hasAvailable = availableRefills.length > 0;
                  const hasCompletedMark = completedDayRefills.length > 0;
                  const showAvailablePillIcon = availableRefills.some(
                    (r) =>
                      cell.dateStr === effectiveToday ||
                      cell.dateStr === r.period.windowStartDate ||
                      cell.dateStr === r.period.windowEndDate
                  );
                  const isSelected = selectedDate === cell.dateStr;
                  const isToday = cell.dateStr === effectiveToday;

                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      onClick={() => {
                        setPickedDate(cell.dateStr);
                        setDayModalOpen(true);
                      }}
                      aria-pressed={isSelected}
                      aria-label={`${cell.dateStr}${
                        hasVisit ? `，${dayVisits.length} 筆看診` : ''
                      }${
                        refillStates.length > 0
                          ? `，${refillStates
                              .map((s) => REFILL_STATE_META[s].label)
                              .join('、')}`
                          : ''
                      }`}
                      className={`relative min-w-0 overflow-hidden min-h-[52px] rounded-xl border px-0.5 py-1 flex flex-col justify-between items-stretch transition-all active:scale-[0.97] ${
                        isSelected
                          ? 'border-[#E07A38] bg-[#FFF4EC] ring-1.5 ring-[#E07A38]/40'
                          : cell.inCurrentMonth
                            ? 'border-[#EFE6DD] bg-[#FFFFFF] hover:bg-[#FFFBF7]'
                            : 'border-transparent bg-[#FFFBF7]/60 text-[#7A7168]'
                      }`}
                    >
                      <div className="flex items-center justify-center sm:justify-between w-full leading-none px-0.5">
                        <span
                          className={`font-mono text-xs font-extrabold tabular-nums week-strip-day ${
                            isToday
                              ? 'inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#E07A38] text-white sm:h-auto sm:w-auto sm:bg-transparent sm:text-[#E07A38]'
                              : cell.inCurrentMonth
                                ? 'text-[#2B2D42]'
                                : 'text-[#7A7168]'
                          }`}
                        >
                          {cell.dayNumber}
                        </span>
                        {isToday && (
                          <span className="hidden sm:inline text-[10px] font-extrabold text-[#E07A38] shrink-0">
                            今
                          </span>
                        )}
                      </div>

                      <div className="w-full space-y-0.5 px-[1px] sm:px-0.5 flex flex-col items-center">
                        {(hasVisit || showAvailablePillIcon || hasCompletedMark) && (
                          <div className="flex items-center justify-center gap-[2px] sm:gap-1 max-w-full">
                            {hasVisit && (
                              <Stethoscope
                                aria-hidden="true"
                                className="h-[11px] w-[11px] sm:h-3.5 sm:w-3.5 text-[#2563EB] shrink-0"
                              />
                            )}
                            {showAvailablePillIcon && (
                              <Pill
                                aria-hidden="true"
                                className="h-[11px] w-[11px] sm:h-3.5 sm:w-3.5 text-[#E07A38] shrink-0"
                              />
                            )}
                            {hasCompletedMark && (
                              <CheckCircle2
                                aria-hidden="true"
                                className={`h-[11px] w-[11px] sm:h-3.5 sm:w-3.5 text-[#2A9D8F] shrink-0 ${
                                  hasVisit && showAvailablePillIcon ? 'hidden sm:block' : ''
                                }`}
                              />
                            )}
                          </div>
                        )}

                        {hasAvailable ? (
                          <div
                            aria-hidden="true"
                            className="w-full h-1.5 rounded-full bg-[#FDBA8C] border border-[#E07A38]"
                          />
                        ) : hasCompletedMark ? (
                          <div
                            aria-hidden="true"
                            className="w-full h-1.5 rounded-full bg-[#2A9D8F]"
                          />
                        ) : hasVisit ? (
                          <div
                            aria-hidden="true"
                            className="h-1.5 w-1.5 rounded-full bg-[#2563EB]"
                          />
                        ) : scheduledBoundary ? (
                          <div
                            aria-hidden="true"
                            className="w-full border-t-2 border-dashed border-[#D8CEC2]"
                          />
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </AccessibleCard>
      </section>

      {/* ================================================================= */}
      {/* 第一順位：單一「焦點待辦主卡片」（全頁唯一橘色主按鈕） */}
      {/* ================================================================= */}
      <section aria-label="焦點待辦看診" data-testid="home-focal-visit-section">
        {!primaryVisit ? (
          <AccessibleCard className="p-6 text-center space-y-3.5">
            <p className="text-base font-bold text-[#2B2D42]">
              {activeCaree.nickname} 目前尚未排定看診
            </p>
            <p className="text-sm text-[#6B7280] leading-relaxed">
              新增看診後，即可直接用錄音或文字紀錄醫囑並一鍵分享給家人。
            </p>
            <AccessibleButton
              type="button"
              variant="orange"
              elderMode={elderMode}
              onClick={() => onOpenAddVisit(effectiveToday)}
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>新增第一筆看診</span>
            </AccessibleButton>
          </AccessibleCard>
        ) : (
          (() => {
            const v = primaryVisit;
            const light = getVisitTrafficLight(v);
            const meta = TRAFFIC_LIGHT_META[light];
            const isPublished =
              v.postVisitSummary?.publishStatus === 'PUBLISHED';

            return (
              <div
                data-testid={`home-visit-card-${v.visitId}`}
                className="rounded-2xl bg-[#FFFFFF] border border-[#EFE6DD] shadow-[0_3px_14px_rgba(43,45,66,0.05)] p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-[#6B7280]">
                      <span className="inline-flex items-center gap-1.5 font-bold text-[#2B2D42]">
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 rounded-full shrink-0 ${meta.dotClass}`}
                        />
                        <span>
                          {isPublished ? '已分享看診結果' : meta.shortLabel}
                        </span>
                      </span>
                      <span className="font-mono font-semibold text-[#1F7A6F] tabular-nums">
                        {v.scheduledDate.replaceAll('-', '/')} ·{' '}
                        {formatTimeSlotLabel(v.timeSlot)}
                      </span>
                    </div>

                    <h2 className="text-lg sm:text-xl font-extrabold text-[#2B2D42] break-words whitespace-normal leading-snug">
                      {v.hospitalName} {v.department}
                    </h2>

                    <p className="text-sm text-[#6B7280] break-words whitespace-normal">
                      陪診人：{v.assignedCompanionName}
                      {v.postVisitSummary?.visitHighlights?.[0]
                        ? ` · ${v.postVisitSummary.visitHighlights[0]}`
                        : ''}
                    </p>
                  </div>
                  {onDeleteVisit && (
                    <button
                      type="button"
                      data-testid={`home-delete-visit-btn-${v.visitId}`}
                      aria-label={`刪除 ${v.scheduledDate.slice(5).replace('-', '/')} ${v.hospitalName} ${v.department}`}
                      title="刪除看診"
                      onClick={() => setPendingDeleteVisit(v)}
                      className="min-h-[44px] min-w-[44px] -mr-1.5 -mt-1.5 rounded-xl flex items-center justify-center text-[#6B7280] hover:text-[#C53030] hover:bg-[#FDF2F2] transition-colors shrink-0"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {/* 首頁唯一一顆實心橘色 Primary CTA */}
                <AccessibleButton
                  type="button"
                  variant="orange"
                  fullWidth
                  elderMode={elderMode}
                  data-testid="home-primary-record-visit-btn"
                  onClick={() => onOpenVisit(v.careeId, v.visitId)}
                >
                  <ClipboardEdit className="h-4 w-4 shrink-0" />
                  <span>
                    {isPublished ? '檢視或編輯看診紀錄' : '紀錄看診結果與分享'}
                  </span>
                </AccessibleButton>
              </div>
            );
          })()
        )}
      </section>

      {/* ================================================================= */}
      {/* 第二順位：快速操作列（🎙️ 語音記日常 ｜ ＋新增看診 ｜ 📷 拍照建慢箋 OCR） */}
      {/* ================================================================= */}
      <section
        aria-label="快速新增與語音紀錄"
        data-testid="home-quick-add-bar"
        className="grid grid-cols-2 sm:grid-cols-3 gap-3"
      >
        <button
          type="button"
          data-testid="home-quick-voice-record-btn"
          onClick={onOpenVoiceDailyRecord}
          className={`col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-[#FFF4EC] border border-[#F6D5BE] hover:bg-[#FFEAD9] hover:border-[#E07A38] active:scale-[0.98] text-[#C05621] font-extrabold transition-all whitespace-normal break-words text-center px-3 py-2.5 shadow-[0_1px_4px_rgba(224,122,56,0.12)] ${
            elderMode
              ? 'min-h-[54px] text-base'
              : 'min-h-[48px] text-sm sm:text-base'
          }`}
        >
          <Mic className="h-4 w-4 shrink-0 text-[#E07A38]" />
          <span>語音記日常</span>
        </button>

        <button
          type="button"
          data-testid="home-quick-add-visit-btn"
          onClick={() => onOpenAddVisit(selectedDate || effectiveToday)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#FFFFFF] border border-[#EFE6DD] hover:bg-[#FFF4EC] hover:border-[#F6D5BE] active:scale-[0.98] text-[#2B2D42] font-bold transition-all whitespace-normal break-words text-center px-3 py-2.5 shadow-[0_1px_4px_rgba(43,45,66,0.03)] ${
            elderMode
              ? 'min-h-[54px] text-sm sm:text-base'
              : 'min-h-[48px] text-sm sm:text-base'
          }`}
        >
          <Plus className="h-4 w-4 shrink-0 text-[#E07A38]" />
          <span>新增看診</span>
        </button>

        <button
          type="button"
          data-testid="home-add-rx-btn"
          onClick={() => setShowAddRxModal(true)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#FFFFFF] border border-[#EFE6DD] hover:bg-[#EBF8F6] hover:border-[#BBE5DF] active:scale-[0.98] text-[#2B2D42] font-bold transition-all whitespace-normal break-words text-center px-3 py-2.5 shadow-[0_1px_4px_rgba(43,45,66,0.03)] ${
            elderMode
              ? 'min-h-[54px] text-sm sm:text-base'
              : 'min-h-[48px] text-sm sm:text-base'
          }`}
        >
          <Camera className="h-4 w-4 shrink-0 text-[#2A9D8F]" />
          <span>拍照建慢箋</span>
        </button>
      </section>

      {/* ================================================================= */}
      {/* 第三順位：「當期慢箋領藥」精簡卡（預設僅顯示當期 1 期，可展開完整 3 期） */}
      {/* ================================================================= */}
      <section
        aria-label="當期慢箋領藥"
        data-testid="home-refill-section"
        className="space-y-3"
      >
        <h2 className="text-base sm:text-lg font-extrabold text-[#2B2D42] tracking-tight px-0.5">
          當期慢箋領藥
        </h2>

        {activeCareePrescriptions.length === 0 ? (
          <AccessibleCard className="p-5 text-center space-y-3">
            <p className="text-base font-bold text-[#2B2D42]">
              {activeCaree.nickname} 目前尚無慢箋領藥排程
            </p>
            <p className="text-sm text-[#6B7280] leading-relaxed">
              拍照上傳慢箋處方箋即可自動辨識領藥日期並開啟提醒。
            </p>
            <AccessibleButton
              type="button"
              variant="blue"
              elderMode={elderMode}
              onClick={() => setShowAddRxModal(true)}
            >
              <Camera className="h-4 w-4 shrink-0" />
              <span>拍照建慢箋</span>
            </AccessibleButton>
          </AccessibleCard>
        ) : (
          <PrescriptionRefillTriGrid
            prescriptions={activeCareePrescriptions}
            selectedDayRefills={selectedDayRefills}
            selectedDate={selectedDate}
            todayDate={effectiveToday}
            elderMode={elderMode}
            defaultCollapsedToCurrentPeriod
            careeMap={careeMap}
            onOpenManagePharmacies={(careeId) => onOpenPharmacyTab(careeId)}
            onMarkDone={handleMarkRefillDone}
          />
        )}
      </section>

      {/* ================================================================= */}
      {/* 第四順位：「後續門診與歷史紀錄」單行緊湊列表（預設 2 筆 + 顯示全部） */}
      {/* ================================================================= */}
      {secondaryVisits.length > 0 && (
        <section
          aria-label="後續門診與歷史紀錄"
          data-testid="home-secondary-visits-section"
          className="space-y-3"
        >
          <h2 className="text-base sm:text-lg font-extrabold text-[#2B2D42] tracking-tight px-0.5">
            後續門診與歷史紀錄
          </h2>

          <div className="rounded-2xl bg-[#FFFFFF] border border-[#EFE6DD] divide-y divide-[#EFE6DD] overflow-hidden shadow-[0_1px_4px_rgba(43,45,66,0.03)]">
            {compactListVisits.map((v) => {
              const light = getVisitTrafficLight(v);
              const meta = TRAFFIC_LIGHT_META[light];
              const isPublished =
                v.postVisitSummary?.publishStatus === 'PUBLISHED';

              return (
                <div
                  key={v.visitId}
                  className="flex items-center hover:bg-[#FFFBF7] transition-colors"
                >
                  <button
                    type="button"
                    data-testid={`home-visit-card-${v.visitId}`}
                    onClick={() => onOpenVisit(v.careeId, v.visitId)}
                    className="flex-1 min-w-0 min-h-[50px] pl-4 pr-2 py-2.5 flex items-center justify-between gap-3 text-left active:bg-[#F5EDE4] transition-colors"
                  >
                    <div className="min-w-0 flex-1 flex items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        title={isPublished ? '已分享' : meta.shortLabel}
                        className={`h-2 w-2 rounded-full shrink-0 ${meta.dotClass}`}
                      />
                      <span className="font-mono text-xs sm:text-sm font-semibold text-[#6B7280] tabular-nums shrink-0">
                        {v.scheduledDate.slice(5).replace('-', '/')}
                      </span>
                      <span className="text-sm sm:text-base font-bold text-[#2B2D42] truncate">
                        {v.hospitalName} {v.department}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs font-semibold text-[#6B7280] whitespace-nowrap">
                        {isPublished
                          ? '已分享'
                          : light === 'yellow'
                            ? '已準備'
                            : light === 'green'
                              ? '已完成'
                              : '已預約'}
                      </span>
                      <ChevronRight
                        className="h-4 w-4 text-[#9CA3AF]"
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                  {onDeleteVisit && (
                    <button
                      type="button"
                      data-testid={`home-delete-visit-btn-${v.visitId}`}
                      aria-label={`刪除 ${v.scheduledDate.slice(5).replace('-', '/')} ${v.hospitalName} ${v.department}`}
                      title="刪除看診"
                      onClick={() => setPendingDeleteVisit(v)}
                      className="min-h-[44px] min-w-[44px] mr-1.5 rounded-xl flex items-center justify-center text-[#6B7280] hover:text-[#C53030] hover:bg-[#FDF2F2] transition-colors shrink-0"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {hiddenCount > 0 && (
            <button
              type="button"
              data-testid="toggle-all-visits-btn"
              aria-expanded={showAllVisits}
              onClick={() =>
                setShowAllVisitsCareeId((prev) =>
                  prev === activeCaree.careeId ? null : activeCaree.careeId
                )
              }
              className="w-full min-h-[44px] text-sm font-semibold text-[#1F7A6F] hover:text-[#2B2D42] flex items-center justify-center gap-1 transition-colors"
            >
              {showAllVisits ? (
                <>
                  <span>收合列表</span>
                  <ChevronUp className="h-4 w-4 shrink-0" />
                </>
              ) : (
                <>
                  <span>顯示全部（另有 {hiddenCount} 筆）</span>
                  <ChevronDown className="h-4 w-4 shrink-0" />
                </>
              )}
            </button>
          )}
        </section>
      )}

      {/* Add Prescription + OCR Modal directly accessible from Home */}
      <AddPrescriptionModal
        key={`${activeCaree.careeId}-${effectiveToday}-${showAddRxModal}`}
        open={showAddRxModal}
        activeCaree={activeCaree}
        currentUser={currentUser}
        todayDate={effectiveToday}
        elderMode={elderMode}
        onClose={() => setShowAddRxModal(false)}
        onAddPrescription={(rx) => {
          onAddPrescription(rx);
          setRefillFeedback({
            tone: 'mist',
            message: `已建立「${rx.title}」慢箋排程，系統將於領藥區間到期前自動提醒。`,
          });
        }}
      />

      {/* Day Detail Modal when picking a date inside expanded calendar */}
      {isClient &&
        createPortal(
          <AnimatePresence>
            {dayModalOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2A33]/55 backdrop-blur-[2px] p-4"
                role="dialog"
                aria-modal="true"
                aria-labelledby="home-day-modal-title"
                onClick={(e) => {
                  if (e.target === e.currentTarget) {
                    setDayModalOpen(false);
                  }
                }}
              >
                <motion.div
                  initial={{ scale: 0.96, y: 12, opacity: 0 }}
                  animate={{ scale: 1, y: 0, opacity: 1 }}
                  exit={{ scale: 0.96, y: 12, opacity: 0 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="w-full max-w-lg rounded-3xl bg-[#FFFFFF] border border-[#EFE6DD] shadow-2xl flex flex-col max-h-[84dvh] overflow-hidden"
                >
                  <div className="px-5 py-4 border-b border-[#EFE6DD] flex items-start justify-between gap-3 shrink-0 bg-[#FFFBF7]">
                    <div className="min-w-0 space-y-1">
                      <h3
                        id="home-day-modal-title"
                        className="text-base sm:text-lg font-extrabold text-[#2B2D42] font-mono tabular-nums flex items-center gap-2"
                      >
                        <Calendar className="h-5 w-5 text-[#E07A38] shrink-0" />
                        <span>
                          {selectedDate.replaceAll('-', '/')}
                          {selectedDate === effectiveToday ? '（今日）' : ''}
                        </span>
                      </h3>
                      <p className="text-xs sm:text-sm font-bold text-[#1F7A6F] tabular-nums">
                        {selectedTotalCount === 0
                          ? '當日尚無排定看診或領藥提醒'
                          : `${selectedDayVisits.length} 筆看診 · ${selectedDayRefills.length} 筆慢箋領藥`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDayModalOpen(false)}
                      aria-label="關閉當日提示框"
                      className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 flex items-center justify-center rounded-xl text-[#6B7280] hover:bg-[#F5EDE4] hover:text-[#2B2D42] transition-colors shrink-0"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>

                  <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain flex-1 space-y-4">
                    {refillFeedback && (
                      <AccessibleAlert
                        tone={refillFeedback.tone}
                        icon={
                          refillFeedback.tone === 'mist' ? (
                            <CheckCircle2 className="h-5 w-5 text-[#2A9D8F]" />
                          ) : (
                            <ShieldAlert className="h-5 w-5 text-[#E07A38]" />
                          )
                        }
                        onDismiss={() => setRefillFeedback(null)}
                        dismissLabel="關閉領藥提示"
                      >
                        {refillFeedback.message}
                      </AccessibleAlert>
                    )}
                    {selectedTotalCount === 0 ? (
                      <div className="rounded-2xl border border-[#EFE6DD] bg-[#FFFBF7] p-4 space-y-3">
                        <p className="text-sm font-semibold text-[#6B7280] leading-relaxed">
                          這一天沒有排定的看診或慢箋領藥項目。
                        </p>
                        {monthEventDates.length > 0 && (
                          <div className="space-y-2 pt-2 border-t border-[#EFE6DD]">
                            <p className="text-xs font-bold text-[#6B7280]">
                              快速切換本月有排程的日期：
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              {monthEventDates.map((d) => (
                                <button
                                  key={`modal-jump-${d}`}
                                  type="button"
                                  onClick={() => {
                                    setPickedDate(d);
                                    if (!d.startsWith(monthPrefix)) {
                                      setMonthCursor(parseYearMonth(d));
                                    }
                                  }}
                                  className="rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] hover:bg-[#FFF4EC] hover:border-[#F6D5BE] px-3 min-h-[44px] font-mono text-xs font-bold text-[#2B2D42]"
                                >
                                  {d.slice(5).replace('-', '/')}
                                </button>
                              ))}
                            </div>
                            {extraMonthEventCount > 0 && (
                              <p className="text-xs text-[#6B7280]">
                                本月另有 {extraMonthEventCount} 個日期有排程，可回到月曆點選查看。
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <>
                        {selectedDayVisits.length > 0 && (
                          <div className="space-y-2.5">
                            <p className="text-xs sm:text-sm font-extrabold text-[#1D4ED8] flex items-center gap-1.5">
                              <Stethoscope className="h-4 w-4 text-[#2563EB]" />
                              <span>當日看診（{selectedDayVisits.length} 筆）</span>
                            </p>
                            <div className="space-y-2.5">
                              {selectedDayVisits.map((v) => {
                                const caree = careeMap.get(v.careeId);
                                const light = getVisitTrafficLight(v);
                                const meta = TRAFFIC_LIGHT_META[light];
                                return (
                                  <div
                                    key={`modal-visit-${v.visitId}`}
                                    className={`w-full rounded-2xl border transition-all flex items-center gap-1.5 pr-1.5 ${
                                      light === 'red'
                                        ? 'bg-[#EFF6FF] border-[#93C5FD]'
                                        : meta.cellBgClass
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDayModalOpen(false);
                                        onOpenVisit(v.careeId, v.visitId);
                                      }}
                                      className="flex-1 min-w-0 text-left p-3.5 hover:brightness-[0.98] flex items-center justify-between gap-2 min-h-[52px]"
                                    >
                                      <div className="min-w-0 space-y-1">
                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                                          <span
                                            className={`inline-flex items-center gap-1 font-bold ${
                                              light === 'red'
                                                ? 'text-[#1D4ED8]'
                                                : meta.cellTextClass
                                            }`}
                                          >
                                            <span
                                              className={`h-2 w-2 rounded-full ${
                                                light === 'red'
                                                  ? 'bg-[#2563EB]'
                                                  : meta.dotClass
                                              }`}
                                            />
                                            <span>{meta.shortLabel}</span>
                                          </span>
                                          {caree && (
                                            <span className="font-extrabold text-[#2B2D42]">
                                              · {caree.nickname}
                                            </span>
                                          )}
                                        </div>
                                        <p className="font-extrabold text-[#2B2D42] text-sm sm:text-base break-words whitespace-normal">
                                          {formatTimeSlotLabel(v.timeSlot)} ·{' '}
                                          {v.hospitalName} {v.department}
                                        </p>
                                        <p className="text-xs text-[#6B7280] break-words whitespace-normal">
                                          陪診人：{v.assignedCompanionName} · 點選直接紀錄結果與分享
                                        </p>
                                      </div>
                                      <ChevronRight className="h-5 w-5 text-[#6B7280] shrink-0" />
                                    </button>
                                    {onDeleteVisit && (
                                      <button
                                        type="button"
                                        aria-label={`刪除 ${v.hospitalName} ${v.department}`}
                                        title="刪除看診"
                                        onClick={() => {
                                          setDayModalOpen(false);
                                          setPendingDeleteVisit(v);
                                        }}
                                        className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#6B7280] hover:text-[#C53030] hover:bg-[#FDF2F2] transition-colors shrink-0"
                                      >
                                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {selectedDayRefills.length > 0 && (
                          <div className="space-y-2.5">
                            <p className="text-xs sm:text-sm font-extrabold text-[#C05621] flex items-center gap-1.5">
                              <Pill className="h-4 w-4 text-[#E07A38]" />
                              <span>
                                當日慢箋領藥（{selectedDayRefills.length} 筆）
                              </span>
                            </p>
                            <div className="space-y-2.5">
                              {selectedDayRefills.map((evt) => {
                                const caree = careeMap.get(
                                  evt.prescription.careeId
                                );
                                const meta = REFILL_STATE_META[evt.state];
                                const isDone = evt.state === 'completed';

                                return (
                                  <div
                                    key={`modal-refill-${evt.prescription.prescriptionId}-${evt.period.refillSequence}`}
                                    className={`rounded-2xl border p-3.5 space-y-2.5 ${meta.cardClass}`}
                                  >
                                    <div className="space-y-1">
                                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                                        <span
                                          className={`inline-flex items-center gap-1 font-extrabold ${meta.textClass}`}
                                        >
                                          <span
                                            className={`h-2 w-2 rounded-full ${meta.dotClass}`}
                                          />
                                          <span>{meta.label}</span>
                                        </span>
                                        <span className="font-extrabold text-[#2B2D42]">
                                          · 第 {evt.period.refillSequence} 次領藥
                                          {caree ? ` · ${caree.nickname}` : ''}
                                        </span>
                                      </div>
                                      <p className="font-extrabold text-[#2B2D42] text-sm sm:text-base break-words whitespace-normal">
                                        {evt.prescription.title}
                                      </p>
                                      <p className="text-xs text-[#6B7280] font-mono tabular-nums break-words whitespace-normal">
                                        {evt.prescription.hospitalOrClinic} · 區間{' '}
                                        {evt.period.windowStartDate.replaceAll(
                                          '-',
                                          '/'
                                        )}{' '}
                                        ～{' '}
                                        {evt.period.windowEndDate.replaceAll(
                                          '-',
                                          '/'
                                        )}
                                      </p>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-3 pt-1">
                                      {!isDone && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleMarkRefillDone(
                                              evt.prescription,
                                              evt.period
                                            )
                                          }
                                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E07A38] hover:bg-[#C9682A] text-white px-4 min-h-[44px] text-sm font-extrabold transition-colors"
                                        >
                                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                                          <span>標記已領藥</span>
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDayModalOpen(false);
                                          onOpenPharmacyTab(
                                            evt.prescription.careeId
                                          );
                                        }}
                                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#BBE5DF] bg-[#FFFFFF] hover:bg-[#EBF8F6] text-[#1F7A6F] px-4 min-h-[44px] text-sm font-bold transition-colors"
                                      >
                                        <Store className="h-4 w-4 text-[#2A9D8F] shrink-0" />
                                        <span>查看藥局與優惠</span>
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  <div className="px-4 sm:px-5 py-3.5 border-t border-[#EFE6DD] bg-[#FFFBF7] flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setDayModalOpen(false);
                        onOpenAddVisit(selectedDate);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#E07A38] hover:bg-[#C9682A] text-white px-4 min-h-[44px] text-sm font-bold transition-colors"
                    >
                      <Plus className="h-4 w-4 shrink-0" />
                      <span>新增此日看診</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDayModalOpen(false)}
                      className="rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] hover:bg-[#F5EDE4] text-[#2B2D42] px-4 min-h-[44px] text-sm font-bold"
                    >
                      關閉
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Confirm Delete Visit Sheet from Home list / calendar modal */}
      <AccessibleBottomSheet
        open={Boolean(pendingDeleteVisit && onDeleteVisit)}
        title="確認刪除此看診紀錄？"
        subtitle="刪除後將自家庭月曆與紀錄中移除，無法復原"
        onClose={() => setPendingDeleteVisit(null)}
      >
        {pendingDeleteVisit && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#F5C6C6] bg-[#FDF2F2] p-4 space-y-1.5 text-sm text-[#C53030]">
              <p className="font-bold">
                {careeMap.get(pendingDeleteVisit.careeId)?.nickname ?? ''} ·{' '}
                {pendingDeleteVisit.hospitalName} {pendingDeleteVisit.department}
              </p>
              <p className="font-mono text-xs tabular-nums">
                時間：{pendingDeleteVisit.scheduledDate.replaceAll('-', '/')}{' '}
                {formatTimeSlotLabel(pendingDeleteVisit.timeSlot)} · 陪診人：
                {pendingDeleteVisit.assignedCompanionName}
              </p>
              {(pendingDeleteVisit.status === 'COMPLETED' ||
                Boolean(pendingDeleteVisit.postVisitSummary)) && (
                <p className="text-xs font-semibold pt-1">
                  注意：此筆紀錄已完成或包含診後摘要，確定要一併刪除嗎？
                </p>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <AccessibleButton
                type="button"
                variant="danger"
                elderMode={elderMode}
                data-testid="home-confirm-delete-visit-btn"
                className="w-full sm:flex-1"
                onClick={() => {
                  onDeleteVisit?.(pendingDeleteVisit.visitId);
                  setPendingDeleteVisit(null);
                }}
              >
                <Trash2 className="h-4 w-4 shrink-0" />
                <span>確定刪除看診</span>
              </AccessibleButton>
              <AccessibleButton
                type="button"
                variant="secondary"
                elderMode={elderMode}
                className="w-full sm:w-auto"
                onClick={() => setPendingDeleteVisit(null)}
              >
                返回保留
              </AccessibleButton>
            </div>
          </div>
        )}
      </AccessibleBottomSheet>
    </div>
  );
}
