'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Calendar,
  Check,
  ClipboardList,
  Copy,
  HelpCircle,
  Loader2,
  Mic,
  PenLine,
  Pill,
  RefreshCw,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import DailyRecordHelperPanel from './DailyRecordHelperPanel';
import { AccessibleButton, AccessibleCard } from './ui/AccessiblePrimitives';
import {
  fetchWithTimeout,
  isAbortOrTimeoutError,
  parseJsonSafe,
} from '@/lib/fetch-utils';
import { formatDateTimeTw } from '@/lib/nhi-calculator';
import {
  computeBetweenVisitWindow,
  filterRecordsInPeriod,
  formatPeriodSummaryPlainText,
  type PeriodSummaryResult,
} from '@/lib/period-summary';
import type {
  Caree,
  CaregiverMember,
  DailyObservation,
  VisitSchedule,
} from '@/lib/types';

export type DailyRecordsSubTab = 'helper' | 'timeline';

interface DailyRecordsTimelineViewProps {
  activeCaree: Caree;
  currentUser: CaregiverMember;
  observations: DailyObservation[];
  visits?: VisitSchedule[];
  todayDate: string;
  isOffline: boolean;
  elderMode: boolean;
  subTab?: DailyRecordsSubTab;
  onChangeSubTab?: (nextSubTab: DailyRecordsSubTab) => void;
  onAddObservation: (obs: Omit<DailyObservation, 'observationId'>) => string;
  onDeleteObservation: (observationId: string) => void;
  onQueueOffline: (item: {
    type: 'OBSERVATION';
    careeId: string;
    label: string;
    payload: Record<string, unknown>;
  }) => void;
}

const TOUCH_SAFE =
  'touch-manipulation select-none [-webkit-tap-highlight-color:transparent]';

/**
 * 單一職責：「日常紀錄」主頁面
 * - 雙頁籤切換：〔語音記日常（DailyRecordHelperPanel）｜ 家人共同紀錄（DailyRecordsTimelineView）〕
 * - 家人共同紀錄頁籤頂部提供「✨ 一鍵整理未看診期間狀態」卡片（自動計算上次已完成門診至今區間）
 * - 直接遵循頂部全域正在照護對象，於 360px 與大字模式下維持零破版
 */
export default function DailyRecordsTimelineView({
  activeCaree,
  currentUser,
  observations,
  visits = [],
  todayDate,
  isOffline,
  elderMode,
  subTab: controlledSubTab,
  onChangeSubTab,
  onAddObservation,
  onDeleteObservation,
  onQueueOffline,
}: DailyRecordsTimelineViewProps) {
  const [internalSubTab, setInternalSubTab] =
    useState<DailyRecordsSubTab>('helper');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Period Summary state scoped by careeId so switching caree automatically resets view
  const [summaryState, setSummaryState] = useState<{
    careeId: string;
    summary: PeriodSummaryResult;
    recordCount: number;
  } | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryErrorState, setSummaryErrorState] = useState<{
    careeId: string;
    message: string;
  } | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [paginationState, setPaginationState] = useState<{
    careeId: string;
    count: number;
  }>({ careeId: activeCaree.careeId, count: 20 });
  const summaryAbortRef = useRef<AbortController | null>(null);
  const summaryBusyRef = useRef(false);
  const copyTimerRef = useRef<number | null>(null);

  const summaryError =
    summaryErrorState?.careeId === activeCaree.careeId
      ? summaryErrorState.message
      : null;
  const setSummaryError = (msg: string | null) => {
    setSummaryErrorState(msg ? { careeId: activeCaree.careeId, message: msg } : null);
  };
  const visibleCount =
    paginationState.careeId === activeCaree.careeId
      ? paginationState.count
      : 20;
  const setVisibleCount = (updater: (prev: number) => number) => {
    setPaginationState((prev) => ({
      careeId: activeCaree.careeId,
      count: updater(prev.careeId === activeCaree.careeId ? prev.count : 20),
    }));
  };

  useEffect(() => {
    return () => {
      summaryAbortRef.current?.abort();
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    summaryAbortRef.current?.abort();
    summaryBusyRef.current = false;
  }, [activeCaree.careeId]);

  const subTab = controlledSubTab ?? internalSubTab;
  const setSubTab = (next: DailyRecordsSubTab) => {
    if (onChangeSubTab) {
      onChangeSubTab(next);
    } else {
      setInternalSubTab(next);
    }
  };

  const timelineItems = useMemo(
    () =>
      observations
        .filter((o) => o.careeId === activeCaree.careeId)
        .sort((a, b) => {
          const dateCmp = b.recordedDate.localeCompare(a.recordedDate);
          if (dateCmp !== 0) return dateCmp;
          return b.recordedAt.localeCompare(a.recordedAt);
        }),
    [observations, activeCaree.careeId]
  );

  const periodWindow = useMemo(
    () => computeBetweenVisitWindow(visits, activeCaree.careeId, todayDate),
    [visits, activeCaree.careeId, todayDate]
  );

  const periodRecords = useMemo(
    () =>
      filterRecordsInPeriod(
        observations,
        activeCaree.careeId,
        periodWindow.periodStart,
        periodWindow.periodEnd
      ),
    [
      observations,
      activeCaree.careeId,
      periodWindow.periodStart,
      periodWindow.periodEnd,
    ]
  );

  const activeSummary =
    summaryState && summaryState.careeId === activeCaree.careeId
      ? summaryState
      : null;

  const handleGeneratePeriodSummary = async () => {
    if (summaryLoading || summaryBusyRef.current) return;
    setSummaryError(null);
    setCopiedSummary(false);

    if (periodRecords.length === 0) {
      setSummaryError('這段期間尚無日常紀錄可供整理');
      return;
    }

    if (isOffline) {
      setSummaryError('目前處於離線狀態，恢復網路連線後即可一鍵整理期間狀態。');
      return;
    }

    summaryAbortRef.current?.abort();
    const controller = new AbortController();
    summaryAbortRef.current = controller;
    summaryBusyRef.current = true;
    const reqCareeId = activeCaree.careeId;
    setSummaryLoading(true);
    try {
      const res = await fetchWithTimeout(
        '/api/v1/records/period-summary',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            careeName: activeCaree.nickname,
            periodStart: periodWindow.periodStart,
            periodEnd: periodWindow.periodEnd,
            records: periodRecords.map((r) => ({
              recordedDate: r.recordedDate,
              authorName: r.authorName,
              content: r.content,
              inputType: r.inputType,
            })),
          }),
        },
        25_000
      );
      if (summaryAbortRef.current !== controller) return;
      const data = await parseJsonSafe<{
        summary?: PeriodSummaryResult;
        error?: string;
        message?: string;
      }>(res);
      if (summaryAbortRef.current !== controller) return;
      if (!res.ok || !data.summary) {
        setSummaryError(
          data.error ||
            data.message ||
            'AI 期間狀態整理暫時無法完成，請稍後再試一次。'
        );
        return;
      }

      setSummaryState({
        careeId: reqCareeId,
        summary: data.summary as PeriodSummaryResult,
        recordCount: periodRecords.length,
      });
    } catch (err) {
      if (summaryAbortRef.current !== controller) return;
      setSummaryError(
        isAbortOrTimeoutError(err)
          ? '整理等待較久已逾時，請確認網路後再試一次。'
          : '無法連線至 AI 整理服務，請稍後再試一次。'
      );
    } finally {
      if (summaryAbortRef.current === controller) {
        summaryAbortRef.current = null;
        summaryBusyRef.current = false;
        setSummaryLoading(false);
      }
    }
  };

  const handleCopySummary = async () => {
    if (!activeSummary) return;
    const plainText = formatPeriodSummaryPlainText({
      careeName: activeCaree.nickname,
      periodStart: periodWindow.periodStart,
      periodEnd: periodWindow.periodEnd,
      hasCompletedVisit: periodWindow.hasCompletedVisit,
      recordCount: activeSummary.recordCount,
      summary: activeSummary.summary,
    });

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(plainText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = plainText;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
    } catch {
      // Clipboard API may be restricted in preview iframes; still surface feedback
    }

    setCopiedSummary(true);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopiedSummary(false);
    }, 2200);
  };

  return (
    <div className="space-y-4 min-w-0 pb-6">
      {/* Top 2-Tab Bar: 語音記日常 | 家人共同紀錄 */}
      <div
        role="tablist"
        aria-label="日常紀錄雙頁籤切換"
        className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-[#F5EDE4] border border-[#EFE6DD]"
      >
        <button
          type="button"
          role="tab"
          data-testid="records-subtab-helper"
          aria-selected={subTab === 'helper'}
          onClick={() => setSubTab('helper')}
          className={`min-w-0 min-h-[46px] rounded-xl px-2 sm:px-3 py-2 flex items-center justify-center gap-1.5 font-extrabold transition-all whitespace-nowrap ${TOUCH_SAFE} ${
            elderMode ? 'text-[14px] sm:text-base' : 'text-[13px] sm:text-sm'
          } ${
            subTab === 'helper'
              ? 'bg-[#FFFFFF] text-[#C05621] shadow-sm border border-[#F6D5BE]'
              : 'text-[#4B5563] hover:text-[#2B2D42]'
          }`}
        >
          <Mic
            className={`hidden sm:inline-block h-4 w-4 shrink-0 ${
              subTab === 'helper' ? 'text-[#E07A38]' : 'text-[#6B7280]'
            }`}
          />
          <span>語音記日常</span>
        </button>

        <button
          type="button"
          role="tab"
          data-testid="records-subtab-timeline"
          aria-selected={subTab === 'timeline'}
          onClick={() => setSubTab('timeline')}
          className={`min-w-0 min-h-[46px] rounded-xl px-2 sm:px-3 py-2 flex items-center justify-center gap-1 sm:gap-1.5 font-extrabold transition-all whitespace-nowrap ${TOUCH_SAFE} ${
            elderMode ? 'text-[14px] sm:text-base' : 'text-[13px] sm:text-sm'
          } ${
            subTab === 'timeline'
              ? 'bg-[#FFFFFF] text-[#1F7A6F] shadow-sm border border-[#BBE5DF]'
              : 'text-[#4B5563] hover:text-[#2B2D42]'
          }`}
        >
          <ClipboardList
            className={`hidden sm:inline-block h-4 w-4 shrink-0 ${
              subTab === 'timeline' ? 'text-[#2A9D8F]' : 'text-[#6B7280]'
            }`}
          />
          <span>家人共同紀錄</span>
          <span
            data-testid="records-timeline-count"
            className={`font-mono text-xs font-bold px-1.5 py-0.5 rounded-md tabular-nums shrink-0 ${
              subTab === 'timeline'
                ? 'bg-[#EBF8F6] text-[#1F7A6F]'
                : 'bg-[#E9DFD3] text-[#4B5563]'
            }`}
          >
            {timelineItems.length}
          </span>
        </button>
      </div>

      {/* Tab 1: 語音記日常 (維持原貌不變，不增加額外干擾) */}
      {subTab === 'helper' ? (
        <DailyRecordHelperPanel
          key={activeCaree.careeId}
          activeCaree={activeCaree}
          currentUser={currentUser}
          todayDate={todayDate}
          isOffline={isOffline}
          elderMode={elderMode}
          onAddObservation={onAddObservation}
          onDeleteObservation={onDeleteObservation}
          onQueueOffline={onQueueOffline}
          onViewFamilyRecords={() => setSubTab('timeline')}
        />
      ) : (
        /* Tab 2: 家人共同紀錄 (頂部期間狀態整理卡片 ＋ 時間軸清單) */
        <div className="space-y-4 min-w-0" data-testid="daily-records-timeline">
          {/* ✨ 一鍵整理未看診期間狀態卡片 */}
          <section
            aria-label="未看診期間狀態整理"
            data-testid="period-summary-card"
            className="rounded-3xl border-2 border-[#F4B183] bg-[#FFFBF7] p-4 sm:p-5 shadow-[0_3px_12px_rgba(224,122,56,0.08)] space-y-3.5 min-w-0"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <span className="h-9 w-9 rounded-2xl bg-[#FFF3E8] border border-[#F4B183] flex items-center justify-center shrink-0">
                <Sparkles className="h-4 w-4 text-[#E07A38]" />
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <h2
                  data-testid="period-summary-heading"
                  className={`font-extrabold text-[#2B2D42] leading-snug break-words whitespace-normal ${
                    elderMode ? 'text-base sm:text-lg' : 'text-sm sm:text-base'
                  }`}
                >
                  看診前重點整理
                </h2>
                <p className="text-xs font-semibold text-[#C05621] tabular-nums">
                  {periodWindow.headerRangeLabel} · 共 {periodRecords.length} 筆紀錄
                </p>
                <p className="text-xs text-[#6B7280] leading-relaxed break-words whitespace-normal pt-0.5">
                  彙整這段期間的身體變化、用藥作息與建議回診提問，看診時可直接給醫師參考。
                </p>
              </div>
            </div>

            {!activeSummary && (
              periodRecords.length === 0 ? (
                <div className="rounded-2xl border border-[#EFE6DD] bg-[#FFFFFF] p-3.5 text-center space-y-2.5">
                  <p className="text-xs sm:text-sm font-semibold text-[#6B7280] leading-relaxed">
                    這段期間尚無日常紀錄，先到「語音記日常」新增 1 筆即可一鍵整理。
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubTab('helper')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E07A38] hover:bg-[#C9682A] text-white px-4 min-h-[44px] text-sm font-bold transition-colors active:scale-[0.98]"
                  >
                    <Mic className="h-4 w-4 shrink-0" />
                    <span>前往語音記日常</span>
                  </button>
                </div>
              ) : (
                <AccessibleButton
                  type="button"
                  variant="orange"
                  fullWidth
                  elderMode={elderMode}
                  disabled={summaryLoading}
                  data-testid="generate-period-summary-btn"
                  className={`min-h-[48px] font-extrabold whitespace-nowrap ${
                    elderMode ? '!px-3 sm:!px-5 !text-[15px] sm:!text-lg' : ''
                  } ${TOUCH_SAFE}`}
                  onClick={() => void handleGeneratePeriodSummary()}
                >
                  {summaryLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                      <span>AI 整理中...</span>
                    </>
                  ) : (
                    <span>✨ 一鍵生成這段期間狀態</span>
                  )}
                </AccessibleButton>
              )
            )}

            {summaryError && (
              <div
                role="alert"
                data-testid="period-summary-error"
                className="rounded-2xl border border-[#F5C6C6] bg-[#FDF2F2] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#C53030] leading-relaxed break-words whitespace-normal"
              >
                {summaryError}
              </div>
            )}

            {activeSummary && (
              <div
                data-testid="period-summary-result"
                className="rounded-2xl border border-[#EFE6DD] bg-[#FFFFFF] p-4 space-y-3.5 min-w-0"
              >
                {/* 1. 身體狀況與量測趨勢 */}
                <div className="space-y-1.5 min-w-0">
                  <p className="text-xs sm:text-sm font-extrabold text-[#1D4ED8] flex items-center gap-1.5">
                    <Activity className="h-4 w-4 text-[#2563EB] shrink-0" />
                    <span>身體狀況與量測趨勢</span>
                  </p>
                  <ul className="space-y-1.5 pl-1">
                    {activeSummary.summary.healthTrends.map((item, idx) => (
                      <li
                        key={`trend-${idx}`}
                        className={`text-[#2B2D42] leading-relaxed flex items-start gap-2 break-words whitespace-normal ${
                          elderMode ? 'text-base' : 'text-sm'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="mt-2 h-1.5 w-1.5 rounded-full bg-[#2563EB] shrink-0"
                        />
                        <span className="min-w-0 flex-1">{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* 2. 用藥與生活作息 */}
                <div className="space-y-1.5 pt-3 border-t border-[#F5EDE4] min-w-0">
                  <p className="text-xs sm:text-sm font-extrabold text-[#1E7E72] flex items-center gap-1.5">
                    <Pill className="h-4 w-4 text-[#2A9D8F] shrink-0" />
                    <span>用藥與生活作息</span>
                  </p>
                  <ul className="space-y-1.5 pl-1">
                    {activeSummary.summary.medicationAndLifestyle.map(
                      (item, idx) => (
                        <li
                          key={`life-${idx}`}
                          className={`text-[#2B2D42] leading-relaxed flex items-start gap-2 break-words whitespace-normal ${
                            elderMode ? 'text-base' : 'text-sm'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className="mt-2 h-1.5 w-1.5 rounded-full bg-[#2A9D8F] shrink-0"
                          />
                          <span className="min-w-0 flex-1">{item}</span>
                        </li>
                      )
                    )}
                  </ul>
                </div>

                {/* 3. 建議回診可詢問醫師的重點 */}
                <div className="space-y-1.5 pt-3 border-t border-[#F5EDE4] min-w-0">
                  <p className="text-xs sm:text-sm font-extrabold text-[#C25E1A] flex items-center gap-1.5">
                    <HelpCircle className="h-4 w-4 text-[#E07A38] shrink-0" />
                    <span>建議回診可詢問醫師的重點</span>
                  </p>
                  <ol className="space-y-1.5 pl-1">
                    {activeSummary.summary.suggestedQuestions.map(
                      (item, idx) => (
                        <li
                          key={`q-${idx}`}
                          className={`text-[#2B2D42] leading-relaxed flex items-start gap-2 break-words whitespace-normal ${
                            elderMode ? 'text-base' : 'text-sm'
                          }`}
                        >
                          <span className="font-mono font-extrabold text-[#E07A38] shrink-0">
                            {idx + 1}.
                          </span>
                          <span className="min-w-0 flex-1">{item}</span>
                        </li>
                      )
                    )}
                  </ol>
                </div>

                {/* 極小灰字免責聲明 */}
                <p className="pt-2 border-t border-[#F5EDE4] text-xs text-[#6B7280] leading-relaxed break-words whitespace-normal">
                  ※ AI 輔助整理日常紀錄，不構成醫療診斷，請以醫師指示為準
                </p>

                {/* 複製摘要 ＋ 重新整理 快捷按鈕（360px 單欄好點擊、桌面雙欄） */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    data-testid="copy-period-summary-btn"
                    onClick={() => void handleCopySummary()}
                    className={`w-full min-h-[46px] rounded-xl bg-[#2A9D8F] hover:bg-[#1F7A6F] text-white px-4 py-2.5 font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] ${
                      elderMode ? 'text-base' : 'text-sm'
                    } ${TOUCH_SAFE}`}
                  >
                    {copiedSummary ? (
                      <>
                        <Check className="h-4 w-4 shrink-0" />
                        <span>已複製摘要</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4 shrink-0" />
                        <span>複製摘要</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    data-testid="refresh-period-summary-btn"
                    disabled={summaryLoading}
                    onClick={() => void handleGeneratePeriodSummary()}
                    className={`w-full min-h-[46px] rounded-xl border border-[#F4B183] bg-[#FFF3E8] hover:bg-[#FFE4CC] text-[#C25E1A] px-4 py-2.5 font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 active:scale-[0.98] ${
                      elderMode ? 'text-base' : 'text-sm'
                    } ${TOUCH_SAFE}`}
                  >
                    {summaryLoading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                        <span>AI 整理中...</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw className="h-4 w-4 shrink-0" />
                        <span>重新整理</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </section>

          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <h1 className="text-base sm:text-lg font-extrabold text-[#2B2D42] break-words whitespace-normal">
              {activeCaree.nickname} 的家人共同紀錄（共 {timelineItems.length}{' '}
              則）
            </h1>
            <button
              type="button"
              onClick={() => setSubTab('helper')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFF4EC] border border-[#F6D5BE] hover:bg-[#FFEAD9] px-3 min-h-[44px] text-xs sm:text-sm font-bold text-[#C05621] shrink-0 transition-colors"
            >
              <Mic className="h-4 w-4 text-[#E07A38] shrink-0" />
              <span>新增語音紀錄</span>
            </button>
          </div>

          {timelineItems.length === 0 ? (
            <AccessibleCard className="text-center py-8 px-4 space-y-3">
              <p className="text-base font-bold text-[#2B2D42]">
                「{activeCaree.nickname}」目前尚無日常紀錄
              </p>
              <p className="text-sm text-[#6B7280] leading-relaxed">
                前往「語音記日常」，用文字或國台語語音就能輕鬆記下每日身體感受，看診前也會自動帶入參考。
              </p>
              <AccessibleButton
                type="button"
                variant="orange"
                elderMode={elderMode}
                onClick={() => setSubTab('helper')}
              >
                <Mic className="h-4 w-4 shrink-0" />
                <span>前往語音記日常</span>
              </AccessibleButton>
            </AccessibleCard>
          ) : (
            <div className="relative pl-4 border-l-2 border-[#E9D7C5] space-y-3 ml-1.5">
              {timelineItems.slice(0, visibleCount).map((obs) => (
                <article
                  key={obs.observationId}
                  data-testid={`timeline-record-${obs.observationId}`}
                  className="relative rounded-2xl border border-[#EFE6DD] bg-[#FFFFFF] p-4 shadow-[0_2px_8px_rgba(43,45,66,0.04)] space-y-2.5 min-w-0"
                >
                  <span
                    aria-hidden="true"
                    className="absolute -left-[23px] top-5 h-3 w-3 rounded-full bg-[#E07A38] border-2 border-[#FFFBF7]"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
                      <span className="inline-flex items-center gap-1 font-mono font-bold tabular-nums text-[#2B2D42]">
                        <Calendar className="h-3.5 w-3.5 text-[#2A9D8F] shrink-0" />
                        <span>{obs.recordedDate.replaceAll('-', '/')}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#4B5563] font-bold">
                        <User className="h-3.5 w-3.5 shrink-0 text-[#6B7280]" />
                        <span>{obs.authorName}</span>
                      </span>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-bold shrink-0 ${
                        obs.inputType === 'VOICE_STT'
                          ? 'bg-[#FFF4EC] text-[#C05621] border border-[#F6D5BE]'
                          : 'bg-[#EBF8F6] text-[#1F7A6F] border border-[#BBE5DF]'
                      }`}
                    >
                      {obs.inputType === 'VOICE_STT' ? (
                        <Mic className="h-3 w-3 shrink-0" />
                      ) : (
                        <PenLine className="h-3 w-3 shrink-0" />
                      )}
                      <span>
                        {obs.inputType === 'VOICE_STT'
                          ? '語音轉繁中'
                          : '文字紀錄'}
                      </span>
                    </span>
                  </div>

                  <p
                    className={`text-[#2B2D42] leading-relaxed break-words whitespace-normal ${
                      elderMode ? 'text-base font-medium' : 'text-sm sm:text-base'
                    }`}
                  >
                    {obs.content}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F5EDE4]">
                    <p className="text-xs text-[#6B7280] font-mono tabular-nums break-words whitespace-normal">
                      紀錄時間：{formatDateTimeTw(obs.recordedAt)}
                    </p>

                    {confirmDeleteId === obs.observationId ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-[#C53030]">
                          確定刪除？
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteObservation(obs.observationId);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded-xl bg-[#C53030] hover:bg-[#9B2C2C] text-white px-3 min-h-[44px] text-xs font-bold"
                        >
                          確認刪除
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] text-[#4B5563] px-3 min-h-[44px] text-xs font-bold"
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(obs.observationId)}
                        aria-label="刪除此筆日常紀錄"
                        className="inline-flex items-center gap-1 rounded-xl px-2.5 min-h-[44px] text-xs sm:text-sm font-bold text-[#C53030] hover:bg-[#FDF2F2] transition-colors shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
                        <span>刪除</span>
                      </button>
                    )}
                  </div>
                </article>
              ))}
              {timelineItems.length > visibleCount && (
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + 20)}
                  className="w-full min-h-[44px] rounded-xl border border-[#EFE6DD] bg-[#FFFBF7] hover:bg-[#F5EDE4] text-sm font-bold text-[#2B2D42] transition-colors"
                >
                  顯示更多紀錄（尚有 {timelineItems.length - visibleCount} 筆）
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
