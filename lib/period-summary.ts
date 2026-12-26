import { addDays } from './nhi-calculator';
import { toTraditionalChineseList } from './zh-tw';
import type { DailyObservation, VisitSchedule } from './types';

export interface BetweenVisitPeriodWindow {
  hasCompletedVisit: boolean;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  headerRangeLabel: string;
}

export interface PeriodSummaryRecordInput {
  recordedDate: string;
  authorName: string;
  content: string;
  inputType?: 'TEXT' | 'VOICE_STT';
}

export interface PeriodSummaryResult {
  healthTrends: string[];
  medicationAndLifestyle: string[];
  suggestedQuestions: string[];
}

export function formatSlashDate(isoDate: string): string {
  return isoDate.replaceAll('-', '/');
}

/**
 * 自動計算「未看診期間」：
 * - 優先抓取該被照護者「最近一次已完成門診」的日期至今日（YYYY-MM-DD）
 * - 若尚無歷史已完成門診，則預設為「近 30 天未看診期間」
 */
export function computeBetweenVisitWindow(
  visits: VisitSchedule[],
  careeId: string,
  todayDate: string
): BetweenVisitPeriodWindow {
  const completedDates = visits
    .filter(
      (v) =>
        v.careeId === careeId &&
        v.scheduledDate <= todayDate &&
        (v.status === 'COMPLETED' ||
          v.postVisitSummary?.publishStatus === 'PUBLISHED')
    )
    .map((v) => v.scheduledDate)
    .sort((a, b) => b.localeCompare(a));

  if (completedDates.length > 0) {
    const periodStart = completedDates[0];
    return {
      hasCompletedVisit: true,
      periodStart,
      periodEnd: todayDate,
      headerRangeLabel: `${formatSlashDate(periodStart)} 至今`,
    };
  }

  return {
    hasCompletedVisit: false,
    periodStart: addDays(todayDate, -30),
    periodEnd: todayDate,
    headerRangeLabel: '近 30 天未看診期間',
  };
}

/**
 * 篩選落在 [periodStart, periodEnd] 區間內的所有日常紀錄（按日期時間由舊到新排序以利趨勢整理）
 */
export function filterRecordsInPeriod(
  observations: DailyObservation[],
  careeId: string,
  periodStart: string,
  periodEnd: string
): DailyObservation[] {
  return observations
    .filter(
      (o) =>
        o.careeId === careeId &&
        o.recordedDate >= periodStart &&
        o.recordedDate <= periodEnd &&
        o.content.trim().length > 0
    )
    .sort((a, b) => {
      const dateCmp = a.recordedDate.localeCompare(b.recordedDate);
      if (dateCmp !== 0) return dateCmp;
      return a.recordedAt.localeCompare(b.recordedAt);
    });
}

/**
 * 將模型回傳的三段式 JSON 清洗並轉為台灣繁體中文
 */
export function normalizePeriodSummaryPayload(raw: unknown): PeriodSummaryResult {
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const healthTrends = toTraditionalChineseList(obj.healthTrends);
  const medicationAndLifestyle = toTraditionalChineseList(
    obj.medicationAndLifestyle
  );
  const suggestedQuestions = toTraditionalChineseList(
    obj.suggestedQuestions
  ).slice(0, 3);

  return {
    healthTrends:
      healthTrends.length > 0
        ? healthTrends
        : ['此期間紀錄未提及特定身體不適或量測數值變化。'],
    medicationAndLifestyle:
      medicationAndLifestyle.length > 0
        ? medicationAndLifestyle
        : ['此期間紀錄未額外記載用藥或生活作息細節。'],
    suggestedQuestions:
      suggestedQuestions.length > 0
        ? suggestedQuestions
        : ['本次回診想請教醫師，目前的居家照護與用藥方式是否需要調整？'],
  };
}

/**
 * 產出可直接複製貼給家人或門診醫師檢視的純文字摘要
 */
export function formatPeriodSummaryPlainText(params: {
  careeName: string;
  periodStart: string;
  periodEnd: string;
  hasCompletedVisit: boolean;
  recordCount: number;
  summary: PeriodSummaryResult;
}): string {
  const {
    careeName,
    periodStart,
    periodEnd,
    hasCompletedVisit,
    recordCount,
    summary,
  } = params;

  const rangeText = hasCompletedVisit
    ? `${formatSlashDate(periodStart)} ～ ${formatSlashDate(periodEnd)}`
    : `近 30 天（${formatSlashDate(periodStart)} ～ ${formatSlashDate(periodEnd)}）`;

  const lines: string[] = [
    `【${careeName} 未看診期間狀態整理】`,
    `整理區間：${rangeText}（共 ${recordCount} 筆日常紀錄）`,
    '',
    '一、身體狀況與量測趨勢',
    ...summary.healthTrends.map((item) => `• ${item}`),
    '',
    '二、用藥與生活作息',
    ...summary.medicationAndLifestyle.map((item) => `• ${item}`),
    '',
    '三、建議回診可詢問醫師的重點',
    ...summary.suggestedQuestions.map((item, idx) => `${idx + 1}. ${item}`),
    '',
    '※ AI 輔助整理日常紀錄，不構成醫療診斷，請以醫師指示為準',
  ];

  return lines.join('\n');
}
