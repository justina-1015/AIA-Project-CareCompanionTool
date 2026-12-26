import { getTodayDateStr, reconcileCareeSeniorStatus } from './nhi-calculator';
import type { TestPersona } from './test-personas';
import type {
  Caree,
  CaregiverMember,
  ClaimedAttribution,
  DailyObservation,
  FamilyNotification,
  OfflineQueueItem,
  Prescription,
  VisitSchedule,
} from './types';

export const STORAGE_KEY = 'carecompanion_app_state_v14';
export const LEGACY_STORAGE_KEYS = [
  'carecompanion_app_state_v13',
  'carecompanion_app_state_v12',
  'carecompanion_app_state_v11',
  'carecompanion_app_state_v10',
  'carecompanion_app_state_v9',
];

export interface PersistedAppState {
  carees: Caree[];
  observations: DailyObservation[];
  visits: VisitSchedule[];
  prescriptions: Prescription[];
  notifications: FamilyNotification[];
  claimedCoupons: ClaimedAttribution[];
  offlineQueue: OfflineQueueItem[];
  customCaregivers?: CaregiverMember[];
  customPersonas?: TestPersona[];
  checklistProgress?: Record<string, boolean>;
  activePersonaId?: string;
  currentUserId?: string;
  activeCareeId?: string;
  elderMode?: boolean;
}

export interface HydratedAppState {
  carees: Caree[];
  observations: DailyObservation[];
  visits: VisitSchedule[];
  prescriptions: Prescription[];
  notifications: FamilyNotification[];
  claimedCoupons: ClaimedAttribution[];
  offlineQueue: OfflineQueueItem[];
  customCaregivers: CaregiverMember[];
  customPersonas: TestPersona[];
  checklistProgress: Record<string, boolean>;
  activePersonaId?: string;
  currentUserId?: string;
  activeCareeId?: string;
  elderMode?: boolean;
}

/**
 * 單一職責：從瀏覽器 localStorage 載入好家在 CareCompanion v14 劇本驗證狀態
 * 不回溯載入舊版 v13/v12/v11/v10/v9 快取，確保改版重整後立即載入全新 3 色月曆、極簡日常紀錄介面與完整測試資料。
 */
export function loadPersistedAppState(): HydratedAppState | null {
  if (typeof window === 'undefined') return null;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<PersistedAppState> | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.carees) ||
      parsed.carees.length < 1
    ) {
      return null;
    }

    const today = getTodayDateStr();
    const validCarees = parsed.carees.filter(
      (c): c is Caree => Boolean(c) && typeof c === 'object' && !Array.isArray(c)
    );
    if (validCarees.length < 1) return null;

    const reconciledCarees = validCarees.map((c) => {
      const birthDate =
        c.generalDemographics?.birthDate ||
        `${c.generalDemographics?.birthYear ?? 1955}-01-01`;
      const district = c.generalDemographics?.district || '台北市大安區';
      const address = c.generalDemographics?.address || district;

      return reconcileCareeSeniorStatus(
        {
          ...c,
          generalDemographics: {
            ...c.generalDemographics,
            birthDate,
            district,
            address,
          },
        },
        today
      );
    });

    const fallbackOwner =
      typeof parsed.currentUserId === 'string' && parsed.currentUserId
        ? parsed.currentUserId
        : 'cg-yating';
    const rawCoupons = Array.isArray(parsed.claimedCoupons)
      ? parsed.claimedCoupons
      : [];
    const migratedCoupons = rawCoupons.map((item) =>
      item.ownerUserId ? item : { ...item, ownerUserId: fallbackOwner }
    );

    const validCareeIds = new Set(reconciledCarees.map((c) => c.careeId));
    const safeActiveCareeId =
      parsed.activeCareeId && validCareeIds.has(parsed.activeCareeId)
        ? parsed.activeCareeId
        : reconciledCarees[0].careeId;

    const safeChecklist =
      parsed.checklistProgress &&
      typeof parsed.checklistProgress === 'object' &&
      !Array.isArray(parsed.checklistProgress)
        ? parsed.checklistProgress
        : {};

    return {
      carees: reconciledCarees,
      observations: Array.isArray(parsed.observations) ? parsed.observations : [],
      visits: Array.isArray(parsed.visits) ? parsed.visits : [],
      prescriptions: Array.isArray(parsed.prescriptions) ? parsed.prescriptions : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      claimedCoupons: migratedCoupons,
      offlineQueue: Array.isArray(parsed.offlineQueue) ? parsed.offlineQueue : [],
      customCaregivers: Array.isArray(parsed.customCaregivers)
        ? parsed.customCaregivers
        : [],
      customPersonas: Array.isArray(parsed.customPersonas)
        ? parsed.customPersonas
        : [],
      checklistProgress: safeChecklist,
      activePersonaId: parsed.activePersonaId,
      currentUserId: parsed.currentUserId,
      activeCareeId: safeActiveCareeId,
      elderMode:
        typeof parsed.elderMode === 'boolean' ? parsed.elderMode : undefined,
    };
  } catch {
    return null;
  }
}

export interface SaveStorageResult {
  ok: boolean;
  quotaExceeded?: boolean;
  error?: string;
}

/**
 * 單一職責：將應用程式狀態安全寫入瀏覽器 localStorage，並回報空間不足或寫入失敗
 */
export function savePersistedAppState(
  snapshot: PersistedAppState,
  preSerialized?: string
): SaveStorageResult {
  if (typeof window === 'undefined') return { ok: true };
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      preSerialized ?? JSON.stringify(snapshot)
    );
    return { ok: true };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' ||
        err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        err.code === 22 ||
        err.code === 1014);
    return {
      ok: false,
      quotaExceeded: isQuota,
      error: isQuota
        ? '瀏覽器本機儲存空間已滿（約 5 MB），部分紀錄可能無法暫存在此裝置，請清理舊離線項目或同步至雲端。'
        : '本機儲存暫時失敗（可能是無痕模式限制）。',
    };
  }
}

/**
 * 清除所有本地快取（供重置示範資料使用）
 */
export function clearPersistedAppState(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    for (const key of LEGACY_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors
  }
}
