import {
  TAIPEI_DISTRICTS,
  type ClinicSubTab,
  type Prescription,
  type RefillPeriod,
  type VisitSchedule,
} from './types';
import { daysBetween } from './nhi-calculator';

export type VisitTrafficLight = 'red' | 'yellow' | 'green';

export interface TrafficLightMeta {
  light: VisitTrafficLight;
  label: string;
  shortLabel: string;
  description: string;
  defaultSubTab: ClinicSubTab;
  defaultSubTabLabel: string;
  dotClass: string;
  cellBgClass: string;
  cellTextClass: string;
  badgeClass: string;
}

export const TRAFFIC_LIGHT_META: Record<VisitTrafficLight, TrafficLightMeta> = {
  red: {
    light: 'red',
    label: '已預約門診',
    shortLabel: '已預約門診',
    description: '點選進入看診作業區，可直接紀錄看診結果或展開診前準備清單',
    defaultSubTab: 'visit-day',
    defaultSubTabLabel: '看診紀錄',
    dotClass: 'bg-[#E07A38]',
    cellBgClass: 'bg-[#FFF4EC] border-[#F6D5BE]',
    cellTextClass: 'text-[#C05621]',
    badgeClass: 'bg-[#FFF4EC] text-[#C05621] border border-[#F6D5BE]',
  },
  yellow: {
    light: 'yellow',
    label: '診前準備完成',
    shortLabel: '診前準備完成',
    description: '點選進入看診作業區，現場對照提問清單並同步錄音',
    defaultSubTab: 'visit-day',
    defaultSubTabLabel: '看診當日',
    dotClass: 'bg-[#E9A23B]',
    cellBgClass: 'bg-[#FFF9EB] border-[#F2DFB3]',
    cellTextClass: 'text-[#9C5B12]',
    badgeClass: 'bg-[#FFF9EB] text-[#9C5B12] border border-[#F2DFB3]',
  },
  green: {
    light: 'green',
    label: '已完成看診',
    shortLabel: '已完成看診',
    description: '點選檢視已分享給家人的看診重點與下次回診提醒',
    defaultSubTab: 'summaries',
    defaultSubTabLabel: '看診摘要',
    dotClass: 'bg-[#2A9D8F]',
    cellBgClass: 'bg-[#EBF8F6] border-[#BBE5DF]',
    cellTextClass: 'text-[#1F7A6F]',
    badgeClass: 'bg-[#EBF8F6] text-[#1F7A6F] border border-[#BBE5DF]',
  },
};

export type RefillVisualState = 'scheduled' | 'available' | 'completed' | 'overdue';

export interface RefillStateMeta {
  state: RefillVisualState;
  label: string;
  shortLabel: string;
  barClass: string;
  dotClass: string;
  cardClass: string;
  textClass: string;
}

export const REFILL_STATE_META: Record<RefillVisualState, RefillStateMeta> = {
  scheduled: {
    state: 'scheduled',
    label: '慢箋已預約',
    shortLabel: '已預約',
    barClass: 'bg-[#FFE8D6] border border-[#F4C29F]',
    dotClass: 'bg-[#F4A261] border border-[#E07A38]',
    cardClass: 'bg-[#FFF8F2] border-[#F6D5BE]',
    textClass: 'text-[#C05621]',
  },
  available: {
    state: 'available',
    label: '慢箋可領',
    shortLabel: '可領',
    barClass: 'bg-[#E07A38] border border-[#C9682A]',
    dotClass: 'bg-[#E07A38]',
    cardClass: 'bg-[#FFF4EC] border-[#F3B994]',
    textClass: 'text-[#C05621]',
  },
  completed: {
    state: 'completed',
    label: '慢箋已領',
    shortLabel: '已領',
    barClass: 'bg-[#2A9D8F] border border-[#21867A]',
    dotClass: 'bg-[#2A9D8F]',
    cardClass: 'bg-[#EBF8F6] border-[#BBE5DF]',
    textClass: 'text-[#1F7A6F]',
  },
  overdue: {
    state: 'overdue',
    label: '慢箋逾期未領',
    shortLabel: '逾期未領',
    barClass: 'bg-[#E5E7EB] border border-[#CBD5E1]',
    dotClass: 'bg-[#9CA3AF]',
    cardClass: 'bg-[#F9FAFB] border-[#E5E7EB]',
    textClass: 'text-[#6B7280]',
  },
};

/**
 * 單一職責：判斷門診「診後摘要」是否已完成（已完成看診或摘要已發布）
 */
export function isVisitSummaryCompleted(visit: VisitSchedule): boolean {
  return (
    visit.status === 'COMPLETED' ||
    visit.postVisitSummary?.publishStatus === 'PUBLISHED'
  );
}

/**
 * 單一職責：判斷該筆門診是否允許「取消此診」
 * 若已完成看診或已產出／完成診後摘要，即不可再取消
 */
export function canCancelVisit(visit: VisitSchedule): boolean {
  return !isVisitSummaryCompleted(visit) && !visit.postVisitSummary;
}

export interface VisitDayStatusMeta {
  code: 'completed' | 'ready' | 'skipped' | 'direct';
  label: string;
  badgeClass: string;
}

/**
 * 單一職責：依據看診狀態決定「看診當日」畫面的非干擾狀態標示（避免跳過診前準備後又反向催促）
 */
export function getVisitDayStatusMeta(visit: VisitSchedule): VisitDayStatusMeta {
  if (isVisitSummaryCompleted(visit)) {
    return {
      code: 'completed',
      label: '已完成看診',
      badgeClass: 'bg-[#EBF8F6] border border-[#BBE5DF] text-[#1F7A6F]',
    };
  }
  if (visit.status === 'READY_FOR_VISIT' || Boolean(visit.preVisitConfirmedAt)) {
    return {
      code: 'ready',
      label: '已行前就緒',
      badgeClass: 'bg-[#EBF8F6] border border-[#BBE5DF] text-[#1F7A6F]',
    };
  }
  if (visit.preVisitSkipped) {
    return {
      code: 'skipped',
      label: '已跳過診前',
      badgeClass: 'bg-[#FFF4EC] border border-[#F6D5BE] text-[#C05621]',
    };
  }
  return {
    code: 'direct',
    label: '直接看診模式',
    badgeClass: 'bg-[#F5EDE4] border border-[#EFE6DD] text-[#2B2D42]',
  };
}

/**
 * 單一職責：依據看診進度判斷門診紅黃綠燈狀態
 * - 綠燈：已完成看診（status === 'COMPLETED' 或摘要已發布）
 * - 黃燈：診前準備完成（status === 'READY_FOR_VISIT' 或已確認行前就緒）
 * - 紅燈：已預約門診（尚未完成診前準備）
 */
export function getVisitTrafficLight(visit: VisitSchedule): VisitTrafficLight {
  if (isVisitSummaryCompleted(visit)) {
    return 'green';
  }
  if (visit.status === 'READY_FOR_VISIT' || Boolean(visit.preVisitConfirmedAt)) {
    return 'yellow';
  }
  return 'red';
}

/**
 * 同一天有多筆門診時，優先顯示需要優先處理的燈號（紅 > 黃 > 綠）
 */
export function getDominantTrafficLight(
  dayVisits: VisitSchedule[]
): VisitTrafficLight | null {
  if (dayVisits.length === 0) return null;
  const lights = dayVisits.map(getVisitTrafficLight);
  if (lights.includes('red')) return 'red';
  if (lights.includes('yellow')) return 'yellow';
  return 'green';
}

/**
 * 依當下日期（支援測試模擬日期）判斷慢箋該期的視覺狀態：
 * - 淺藍 (completed)：已完成領藥
 * - 灰色 (overdue)：超過可領藥截止日仍未完成領藥
 * - 深橘 (available)：已到可領藥期間（today 介於 windowStartDate ~ windowEndDate）
 * - 淺橘 (scheduled)：已排程但尚未到達可領藥時間（today < windowStartDate）
 */
export function getRefillPeriodVisualState(
  period: RefillPeriod,
  todayDate: string
): RefillVisualState {
  if (period.status === 'COMPLETED') {
    return 'completed';
  }
  if (period.status === 'OVERDUE' || todayDate > period.windowEndDate) {
    return 'overdue';
  }
  if (todayDate >= period.windowStartDate && todayDate <= period.windowEndDate) {
    return 'available';
  }
  return 'scheduled';
}

export interface CalendarCell {
  dateStr: string; // YYYY-MM-DD
  dayNumber: number;
  inCurrentMonth: boolean;
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function parseYearMonth(dateStr: string): { year: number; month: number } {
  const parts = dateStr.split('-').map(Number);
  if (parts.length >= 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
    return { year: parts[0], month: parts[1] };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export function shiftYearMonth(
  year: number,
  month: number,
  deltaMonths: number
): { year: number; month: number } {
  const d = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

/**
 * 產生標準 7 欄（日～六）月曆網格資料
 */
export function buildMonthCalendarGrid(year: number, month: number): CalendarCell[] {
  const firstDayOfMonth = new Date(Date.UTC(year, month - 1, 1));
  const startWeekday = firstDayOfMonth.getUTCDay(); // 0 = Sunday
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prevMonthDays = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();

  const cells: CalendarCell[] = [];

  // Leading days from previous month
  const prev = shiftYearMonth(year, month, -1);
  for (let i = startWeekday - 1; i >= 0; i--) {
    const day = prevMonthDays - i;
    cells.push({
      dateStr: `${prev.year}-${pad2(prev.month)}-${pad2(day)}`,
      dayNumber: day,
      inCurrentMonth: false,
    });
  }

  // Days in current month
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      dateStr: `${year}-${pad2(month)}-${pad2(day)}`,
      dayNumber: day,
      inCurrentMonth: true,
    });
  }

  // Trailing days to finish full weeks (35 or 42 cells)
  const next = shiftYearMonth(year, month, 1);
  const remainder = cells.length % 7;
  const trailingCount = remainder === 0 ? 0 : 7 - remainder;
  for (let day = 1; day <= trailingCount; day++) {
    cells.push({
      dateStr: `${next.year}-${pad2(next.month)}-${pad2(day)}`,
      dayNumber: day,
      inCurrentMonth: false,
    });
  }

  return cells;
}

/**
 * 產生包含指定日期（預設今日）的本週 7 天橫向日曆條資料（日～六）
 */
export function buildWeekStripCells(anchorDateStr: string): CalendarCell[] {
  const parts = anchorDateStr.split('-').map(Number);
  const baseDate =
    parts.length === 3 &&
    !Number.isNaN(parts[0]) &&
    !Number.isNaN(parts[1]) &&
    !Number.isNaN(parts[2])
      ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
      : new Date();

  const anchorMonth = baseDate.getUTCMonth() + 1;
  const weekday = baseDate.getUTCDay(); // 0 = Sunday
  const sunday = new Date(baseDate.getTime() - weekday * 86400000);

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(sunday.getTime() + i * 86400000);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    cells.push({
      dateStr: `${y}-${pad2(m)}-${pad2(day)}`,
      dayNumber: day,
      inCurrentMonth: m === anchorMonth,
    });
  }
  return cells;
}

/**
 * 挑選首頁「當期慢箋領藥」預設要顯示的那 1 期慢箋：
 * 優先序：可領 (available) > 即將可領 (scheduled) > 逾期未領 (overdue) > 最新已完成 (completed)
 */
export function pickFocalRefillPeriod(
  refills: RefillPeriod[],
  todayDate: string
): RefillPeriod | null {
  if (refills.length === 0) return null;

  const byState = (target: RefillVisualState) =>
    refills.find((p) => getRefillPeriodVisualState(p, todayDate) === target);

  return (
    byState('available') ??
    byState('scheduled') ??
    byState('overdue') ??
    refills[refills.length - 1] ??
    null
  );
}

export interface RefillDayEvent {
  prescription: Prescription;
  period: RefillPeriod;
  state: RefillVisualState;
}

/**
 * 找出特定日期對應的慢箋領藥事件（四態：慢箋已預約／慢箋可領／慢箋已領／慢箋逾期未領）
 */
export function getRefillEventsForDate(
  dateStr: string,
  prescriptions: Prescription[],
  todayDate: string
): RefillDayEvent[] {
  const results: RefillDayEvent[] = [];

  for (const rx of prescriptions) {
    for (const period of rx.refills) {
      const state = getRefillPeriodVisualState(period, todayDate);
      const inWindow =
        dateStr >= period.windowStartDate && dateStr <= period.windowEndDate;

      if (state === 'completed') {
        const fulfilledDate = period.fulfilledAt?.slice(0, 10);
        if (dateStr === fulfilledDate || inWindow) {
          results.push({ prescription: rx, period, state });
        }
      } else if (inWindow) {
        results.push({ prescription: rx, period, state });
      }
    }
  }

  return results;
}

/**
 * 一次建立多個日期的慢箋事件索引 Map，避免月曆網格每個儲存格重複掃描整份處方清單
 */
export function indexRefillEventsByDate(
  dates: Iterable<string>,
  prescriptions: Prescription[],
  todayDate: string
): Map<string, RefillDayEvent[]> {
  const index = new Map<string, RefillDayEvent[]>();
  const uniqueDates = new Set(dates);
  for (const dateStr of uniqueDates) {
    index.set(dateStr, getRefillEventsForDate(dateStr, prescriptions, todayDate));
  }
  return index;
}

/**
 * 統一格式化步行距離文案（支援 full 中文與 compact 地圖標籤）
 */
export function formatDistanceLabel(
  meters: number,
  style: 'full' | 'compact' = 'full'
): string {
  if (meters >= 1000) {
    const km = (meters / 1000).toFixed(1);
    return style === 'compact' ? `${km}km` : `${km} 公里`;
  }
  return style === 'compact' ? `${meters}m` : `${meters} 公尺`;
}

export interface RefillCountdownAlert {
  prescription: Prescription;
  period: RefillPeriod;
  state: 'scheduled' | 'available';
  daysRemaining: number;
  message: string;
}

/**
 * 慢箋倒數 3 天提醒：
 * 1. 「慢箋已預約（淺橘）」距開放領藥剩 1～3 天時，發出提醒準備領藥
 * 2. 「慢箋可領（深橘）」距領藥截止剩 0～3 天時，發出剩餘領藥期限提醒，避免逾期轉灰
 */
export function getRefillCountdownAlerts(
  prescriptions: Prescription[],
  todayDate: string
): RefillCountdownAlert[] {
  const alerts: RefillCountdownAlert[] = [];

  for (const rx of prescriptions) {
    for (const period of rx.refills) {
      const state = getRefillPeriodVisualState(period, todayDate);
      if (state === 'scheduled') {
        const daysToStart = daysBetween(todayDate, period.windowStartDate);
        if (daysToStart >= 1 && daysToStart <= 3) {
          alerts.push({
            prescription: rx,
            period,
            state: 'scheduled',
            daysRemaining: daysToStart,
            message: `剩 ${daysToStart} 天進入領藥期限（${period.windowStartDate.replaceAll(
              '-',
              '/'
            )} ～ ${period.windowEndDate.replaceAll('-', '/')} 可領第 ${
              period.refillSequence
            } 次）`,
          });
        }
      } else if (state === 'available') {
        const daysToEnd = daysBetween(todayDate, period.windowEndDate);
        if (daysToEnd >= 0 && daysToEnd <= 3) {
          alerts.push({
            prescription: rx,
            period,
            state: 'available',
            daysRemaining: daysToEnd,
            message:
              daysToEnd === 0
                ? `今日為第 ${period.refillSequence} 次慢箋最後領藥日，逾期未領將轉為灰色！`
                : `剩 ${daysToEnd} 天領藥期限（${period.windowEndDate.replaceAll(
                    '-',
                    '/'
                  )} 止），請儘早領藥以免逾期未領`,
          });
        }
      }
    }
  }

  return alerts.sort((a, b) => a.daysRemaining - b.daysRemaining);
}

export interface Upcoming24hVisitAlert {
  visit: VisitSchedule;
  daysUntil: 0 | 1;
}

/**
 * 取得今日（0天）或明日（1天，24h提醒）尚未完成的門診提醒清單
 */
export function getUpcoming24hVisits(
  visits: VisitSchedule[],
  todayDate: string
): Upcoming24hVisitAlert[] {
  return visits
    .filter((v) => v.status !== 'COMPLETED')
    .map((visit) => ({
      visit,
      daysUntil: daysBetween(todayDate, visit.scheduledDate),
    }))
    .filter(
      (item): item is Upcoming24hVisitAlert =>
        item.daysUntil === 0 || item.daysUntil === 1
    )
    .sort((a, b) => a.daysUntil - b.daysUntil);
}

/**
 * 從使用者輸入的完整居住地址自動萃取出台北市行政區（供去識別化藥局媒合與地圖定位使用）
 */
export function extractDistrictFromAddress(
  address: string,
  fallbackDistrict = '台北市大安區'
): string {
  const normalized = address.replaceAll('臺', '台').trim();
  for (const dist of TAIPEI_DISTRICTS) {
    const shortDist = dist.replace('台北市', '');
    if (normalized.includes(dist) || normalized.includes(shortDist)) {
      return dist;
    }
  }
  return fallbackDistrict;
}

export interface SimulatedCoords {
  x: number; // 0..100 percentage fallback
  y: number; // 0..100 percentage fallback
}

export interface GeoLatLng {
  lat: number;
  lng: number;
}

const KNOWN_PHARMACY_LAT_LNG: Record<string, GeoLatLng> = {
  'ph-daan-01': { lat: 25.03605, lng: 121.54975 }, // 台北市大安區仁愛路四段 112 巷 18 號
  'ph-daan-02': { lat: 25.03338, lng: 121.55319 }, // 台北市大安區信義路四段 235 號 1 樓
  'ph-daan-03': { lat: 25.0228, lng: 121.5429 }, // 台北市大安區和平東路二段 118 巷 52 號 1 樓
  'ph-daan-04': { lat: 25.0422, lng: 121.5518 }, // 台北市大安區忠孝東路四段 181 巷 24 號
  'ph-xinyi-01': { lat: 25.036, lng: 121.575 }, // 台北市信義區松德路 128 號 1 樓
  'ph-zz-01': { lat: 25.0325, lng: 121.516 }, // 台北市中正區南昌路一段 48 號
  'ph-zs-01': { lat: 25.052, lng: 121.534 }, // 台北市中山區南京東路二段 116 號 1 樓
  'ph-songshan-01': { lat: 25.0582, lng: 121.5515 }, // 台北市松山區民生東路四段 80 巷 12 號 1 樓
  'ph-songshan-02': { lat: 25.0504, lng: 121.5762 }, // 台北市松山區八德路四段 618 號 1 樓
  'ph-neihu-01': { lat: 25.0801, lng: 121.5754 }, // 台北市內湖區內湖路一段 591 巷 16 號 1 樓
  'ph-neihu-02': { lat: 25.0695, lng: 121.6114 }, // 台北市內湖區康寧路三段 189 巷 22 號
  'ph-shilin-01': { lat: 25.1112, lng: 121.5318 }, // 台北市士林區忠誠路二段 54 號 1 樓
  'ph-beitou-01': { lat: 25.1173, lng: 121.5192 }, // 台北市北投區石牌路二段 97 巷 15 號
  'ph-wanhua-01': { lat: 25.0365, lng: 121.4986 }, // 台北市萬華區廣州街 182 號 1 樓
  'ph-datong-01': { lat: 25.0575, lng: 121.5162 }, // 台北市大同區民生西路 198 號 1 樓
  'ph-nangang-01': { lat: 25.0572, lng: 121.6152 }, // 台北市南港區三重路 46 號 1 樓
  'ph-wenshan-01': { lat: 24.9922, lng: 121.5416 }, // 台北市文山區景中街 30 巷 8 號 1 樓
};

/**
 * 依據居住地址或行政區取得真實 WGS84 經緯度（供 OpenStreetMap 地圖定位與距離計算）
 */
export function estimateHomeLatLng(address: string, district: string): GeoLatLng {
  const clean = `${address} ${district}`.replaceAll('臺', '台');

  if (clean.includes('仁愛路四段') && clean.includes('128')) {
    return { lat: 25.0373, lng: 121.5502 };
  }
  if (clean.includes('仁愛路')) return { lat: 25.0373, lng: 121.5502 };
  if (clean.includes('信義路四段')) return { lat: 25.0333, lng: 121.552 };
  if (clean.includes('和平東路') || clean.includes('師大')) {
    return { lat: 25.0265, lng: 121.5318 };
  }
  if (clean.includes('光復南路')) return { lat: 25.0378, lng: 121.5576 };
  if (clean.includes('忠孝東路四段')) return { lat: 25.0418, lng: 121.5515 };
  if (clean.includes('敦化南路')) return { lat: 25.0342, lng: 121.549 };
  if (clean.includes('南昌路') || clean.includes('中正')) {
    return { lat: 25.0298, lng: 121.5198 };
  }
  if (clean.includes('信義區')) return { lat: 25.033, lng: 121.5654 };
  if (clean.includes('民生東路') || clean.includes('松山')) {
    return { lat: 25.0586, lng: 121.5528 };
  }
  if (clean.includes('中山')) return { lat: 25.0642, lng: 121.526 };
  if (clean.includes('內湖')) return { lat: 25.069, lng: 121.588 };
  if (clean.includes('士林')) return { lat: 25.0928, lng: 121.526 };
  if (clean.includes('北投')) return { lat: 25.132, lng: 121.4985 };
  if (clean.includes('文山')) return { lat: 24.9896, lng: 121.57 };
  if (clean.includes('萬華')) return { lat: 25.0342, lng: 121.499 };
  if (clean.includes('南港')) return { lat: 25.0553, lng: 121.607 };
  if (clean.includes('大同')) return { lat: 25.063, lng: 121.513 };
  return { lat: 25.0368, lng: 121.5488 };
}

/**
 * 取得合作藥局的真實 WGS84 經緯度
 */
export function getPharmacyLatLng(pharmacy: {
  pharmacyId: string;
  address: string;
  district: string;
}): GeoLatLng {
  if (KNOWN_PHARMACY_LAT_LNG[pharmacy.pharmacyId]) {
    return KNOWN_PHARMACY_LAT_LNG[pharmacy.pharmacyId];
  }
  return estimateHomeLatLng(pharmacy.address, pharmacy.district);
}

/**
 * 使用 Haversine 公式計算兩組真實經緯度間之距離（公尺）與預估步行時間（分鐘）
 */
export function haversineDistanceMeters(
  a: GeoLatLng,
  b: GeoLatLng
): { meters: number; walkMinutes: number } {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  const rawMeters = 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  // 步行距離約為直線距離 1.15 倍，四捨五入至 10 公尺
  const meters = Math.max(50, Math.round((rawMeters * 1.15) / 10) * 10);
  const walkMinutes = Math.max(1, Math.round(meters / 75));
  return { meters, walkMinutes };
}

/**
 * 依據居住地址關鍵字推算地圖錨點座標（保留向後相容）
 */
export function estimateHomeMapCoords(address: string, district: string): SimulatedCoords {
  const clean = `${address} ${district}`.replaceAll('臺', '台');

  if (clean.includes('仁愛路')) return { x: 48, y: 46 };
  if (clean.includes('和平東路') || clean.includes('師大')) return { x: 35, y: 66 };
  if (clean.includes('光復南路') || clean.includes('信義')) return { x: 74, y: 52 };
  if (clean.includes('忠孝東路')) return { x: 58, y: 38 };
  if (clean.includes('敦化南路')) return { x: 54, y: 55 };
  if (clean.includes('南昌路') || clean.includes('中正')) return { x: 24, y: 56 };
  if (clean.includes('民生東路') || clean.includes('松山')) return { x: 66, y: 24 };
  if (clean.includes('中山')) return { x: 42, y: 26 };
  if (clean.includes('內湖')) return { x: 82, y: 20 };
  if (clean.includes('士林') || clean.includes('北投')) return { x: 34, y: 16 };
  if (clean.includes('文山')) return { x: 52, y: 82 };
  if (clean.includes('萬華')) return { x: 18, y: 68 };
  if (clean.includes('南港')) return { x: 86, y: 42 };
  if (clean.includes('大同')) return { x: 26, y: 28 };
  return { x: 46, y: 50 };
}

/**
 * 計算住家與合作藥局的距離（保留向後相容）
 */
export function estimateDistanceMeters(
  home: SimulatedCoords,
  pharmacy: SimulatedCoords
): { meters: number; walkMinutes: number } {
  const dx = (home.x - pharmacy.x) * 42;
  const dy = (home.y - pharmacy.y) * 42;
  const rawMeters = Math.round(Math.hypot(dx, dy));
  const meters = Math.max(120, Math.round(rawMeters / 10) * 10);
  const walkMinutes = Math.max(2, Math.round(meters / 75));
  return { meters, walkMinutes };
}
