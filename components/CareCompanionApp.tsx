'use client';

import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Accessibility,
  Check,
  ChevronDown,
  Cloud,
  FileHeart,
  KeyRound,
  MessageCircleHeart,
  Moon,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  UserCog,
  UserPlus,
  Users,
  WifiOff,
} from 'lucide-react';
import AddVisitScheduleModal from './AddVisitScheduleModal';
import BottomTabBar from './BottomTabBar';
import HomeHubTab from './HomeHubTab';
import DailyRecordsTimelineView, {
  type DailyRecordsSubTab,
} from './DailyRecordsTimelineView';
import SelfReportedEditorSheet from './SelfReportedEditorSheet';
import CareeManagementSheet from './CareeManagementSheet';
import AddOrLinkCareeSheet from './AddOrLinkCareeSheet';
import VisitsTab from './VisitsTab';
import FamilyActivityTab from './FamilyActivityTab';
import PrescriptionsTab from './PrescriptionsTab';
import CloudAccountSheet, { type ActiveCloudSession } from './CloudAccountSheet';

// Lazy-load B2B pharmacy portal so consumer family users don't download it
const PharmacyPartnerPortal = lazy(() => import('./PharmacyPartnerPortal'));
import CloudAuthGate from './CloudAuthGate';
import FloatingPharmacyHelper from './FloatingPharmacyHelper';
import type {
  CloudFamilyBundle,
  CloudFamilyStatePayload,
} from '@/lib/health-db';
import {
  AccessibleBottomSheet,
  AccessibleButton,
  AccessibleCard,
} from './ui/AccessiblePrimitives';
import { createSeedData, SEED_CAREGIVERS } from '@/lib/seed-data';
import {
  TEST_PERSONAS,
  type TestPersona,
  type VerificationItem,
} from '@/lib/test-personas';
import {
  buildAdvancedKitForCustomUser,
  buildCustomUserBundle,
  isSelfCareeProfile,
  type CreateCustomUserInput,
} from '@/lib/custom-user-sandbox';
import {
  createEntityId,
  generateSixDigitLinkCode,
  getTodayDateStr,
  reconcileCareeSeniorStatus,
} from '@/lib/nhi-calculator';
import { fetchWithTimeout } from '@/lib/fetch-utils';
import { mergeFamilyStateThreeWay } from '@/lib/family-merge';
import {
  deleteOfflineAudio,
  getOfflineAudio,
  loadOfflineQueueFromIdb,
  putOfflineAudio,
  saveOfflineQueueToIdb,
} from '@/lib/offline-audio-db';
import {
  canCancelVisit,
  parseYearMonth,
} from '@/lib/calendar-utils';
import {
  countUnreadFamilyNotifications,
  removeVisitAndCleanReferences,
} from '@/lib/home-utils';
import type {
  AppTab,
  Caree,
  CareeType,
  CaregiverMember,
  ClaimedAttribution,
  DailyObservation,
  FamilyNotification,
  Gender,
  OfflineQueueItem,
  Prescription,
  PrescriptionsSubTab,
  ProfileManagementMode,
  SelfReportedContent,
  VisitSchedule,
} from '@/lib/types';
import {
  clearPersistedAppState,
  loadPersistedAppState,
  savePersistedAppState,
} from '@/lib/storage';

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function getOfflineSnapshot() {
  return !navigator.onLine;
}

function getServerOfflineSnapshot() {
  return false;
}

export default function CareCompanionApp() {
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [carees, setCarees] = useState<Caree[]>([]);
  const [activeCareeId, setActiveCareeId] = useState<string>('caree-grandma');
  const [observations, setObservations] = useState<DailyObservation[]>([]);
  const [visits, setVisits] = useState<VisitSchedule[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [notifications, setNotifications] = useState<FamilyNotification[]>([]);
  const [claimedCoupons, setClaimedCoupons] = useState<ClaimedAttribution[]>([]);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>([]);
  const [customCaregivers, setCustomCaregivers] = useState<CaregiverMember[]>(
    []
  );
  const [customPersonas, setCustomPersonas] = useState<TestPersona[]>([]);
  const [checklistProgress, setChecklistProgress] = useState<
    Record<string, boolean>
  >({});

  // Sub-view & modal states
  const [selectedVisitId, setSelectedVisitId] = useState<string | null>(null);
  const [recordsSubTab, setRecordsSubTab] =
    useState<DailyRecordsSubTab>('helper');
  const [prescriptionsSubTab, setPrescriptionsSubTab] =
    useState<PrescriptionsSubTab>('pharmacies');
  const [homeAddVisitDate, setHomeAddVisitDate] = useState<string | null>(null);
  const [homeCalendarExpanded, setHomeCalendarExpanded] = useState(false);
  const [homeCalendarMonthCursor, setHomeCalendarMonthCursor] = useState<{
    year: number;
    month: number;
  } | null>(null);
  const [homeCalendarPickedDate, setHomeCalendarPickedDate] = useState<
    string | null
  >(null);
  const [knowledgeRevision, setKnowledgeRevision] = useState(0);
  const [selfReportedEditorCareeId, setSelfReportedEditorCareeId] = useState<
    string | null
  >(null);

  // Active Test Persona & accessibility modes
  const [activePersonaId, setActivePersonaId] = useState<string>(
    TEST_PERSONAS[0].personaId
  );
  const [currentUserId, setCurrentUserId] = useState<string>(
    SEED_CAREGIVERS[0].userId
  );
  const [elderMode, setElderMode] = useState(false);
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    try {
      return window.localStorage.getItem('carecompanion_theme_mode') === 'dark'
        ? 'dark'
        : 'light';
    } catch {
      return 'light';
    }
  });
  const browserOffline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOfflineSnapshot,
    getServerOfflineSnapshot
  );
  const [simulatedWeakNet, setSimulatedWeakNet] = useState(false);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    tone: 'mist' | 'apricot' | 'rose';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [visitPreVisitJumpId, setVisitPreVisitJumpId] = useState<string | null>(null);

  // Bottom Sheets & Interactive Helpers
  const [showCareePickerSheet, setShowCareePickerSheet] = useState(false);
  const [showAddCareeModal, setShowAddCareeModal] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [addCareeInitialMode, setAddCareeInitialMode] = useState<'create' | 'link'>('create');
  const [managingCareeId, setManagingCareeId] = useState<string | null>(null);
  const [showAppSettingsSheet, setShowAppSettingsSheet] = useState(false);
  const [showCloudAccountSheet, setShowCloudAccountSheet] = useState(false);
  const [cloudSession, setCloudSession] = useState<ActiveCloudSession | null>(null);
  const cloudReadyRef = useRef(false);
  const cloudReadyTimerRef = useRef<number | null>(null);
  const sessionEpochRef = useRef(0);
  const flushCloudStateSaveRef = useRef<(() => Promise<void>) | null>(null);
  const visitsRef = useRef<VisitSchedule[]>(visits);
  const prescriptionsRef = useRef<Prescription[]>(prescriptions);
  const notificationsRef = useRef<FamilyNotification[]>(notifications);
  const offlineQueueRef = useRef<OfflineQueueItem[]>(offlineQueue);
  const syncingQueueRef = useRef(false);
  const fulfillingRefillKeysRef = useRef<Set<string>>(new Set());
  const cloudVersionRef = useRef(1);
  const cloudSavingRef = useRef(false);
  const cloudDirtyRef = useRef(false);
  const cloudSaveAttemptsRef = useRef(0);
  const cloudSaveRetryTimerRef = useRef<number | null>(null);
  const offlineRetryTimerRef = useRef<number | null>(null);
  const skipNextCloudSaveRef = useRef(false);
  const quotaWarnedRef = useRef(false);
  const lastDemoSavedJsonRef = useRef<string>('');
  const lastSavedCloudJsonRef = useRef<string>('');
  const lastSavedCloudStateRef = useRef<CloudFamilyStatePayload | null>(null);
  const latestCloudPayloadRef = useRef<CloudFamilyStatePayload | null>(null);

  useEffect(() => {
    visitsRef.current = visits;
  }, [visits]);

  useEffect(() => {
    prescriptionsRef.current = prescriptions;
  }, [prescriptions]);

  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);

  useEffect(() => {
    offlineQueueRef.current = offlineQueue;
  }, [offlineQueue]);
  const [simulatedToday, setSimulatedToday] = useState<string>(() =>
    getTodayDateStr()
  );
  const [pharmacyHelperOpen, setPharmacyHelperOpen] = useState(false);
  const mainScrollRef = useRef<HTMLElement | null>(null);

  const resetMainScrollTop = useCallback(() => {
    const el = mainScrollRef.current;
    if (!el) return;
    el.scrollTop = 0;
  }, []);

  const isOffline = browserOffline || simulatedWeakNet;

  const showToast = useCallback(
    (msg: string, tone: 'mist' | 'apricot' | 'rose' = 'mist') => {
      setToast({ message: msg, tone });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setToast((prev) => (prev?.message === msg ? null : prev));
        toastTimerRef.current = null;
      }, tone === 'rose' ? 6000 : 4200);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleNavigateTab = useCallback(
    (nextTab: AppTab) => {
      if (nextTab === 'clinic-care') {
        setActiveTab('home');
        setPharmacyHelperOpen(false);
        resetMainScrollTop();
        return;
      }

      setActiveTab(nextTab);
      if (nextTab === 'home') {
        setSelectedVisitId(null);
      }
      if (nextTab === 'prescriptions') {
        setPrescriptionsSubTab((prev) =>
          prev === 'vouchers' ? 'vouchers' : 'pharmacies'
        );
        setPharmacyHelperOpen(false);
      } else {
        setPharmacyHelperOpen(false);
      }
      resetMainScrollTop();
    },
    [resetMainScrollTop, setPharmacyHelperOpen]
  );

  const handleMarkNotificationRead = useCallback((notificationId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n))
    );
  }, []);

  const handleMarkAllNotificationsRead = useCallback((careeId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.careeId === careeId ? { ...n, read: true } : n))
    );
  }, []);

  // Always reset scrollable canvas to top when switching tabs, sub-tabs, carees, or clinic views
  useEffect(() => {
    resetMainScrollTop();
    const rafId = window.requestAnimationFrame(() => {
      resetMainScrollTop();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [
    activeTab,
    activeCareeId,
    recordsSubTab,
    prescriptionsSubTab,
    selectedVisitId,
    resetMainScrollTop,
  ]);

  // Sync 友善大字模式 to root <html> so Tailwind rem typography scales clearly larger
  useEffect(() => {
    document.documentElement.classList.toggle('elder-mode', elderMode);
    return () => {
      document.documentElement.classList.remove('elder-mode');
    };
  }, [elderMode]);

  // Sync 明亮 / 深色模式 to root <html> and persist per device
  useEffect(() => {
    document.documentElement.classList.toggle('dark-mode', themeMode === 'dark');
    try {
      window.localStorage.setItem('carecompanion_theme_mode', themeMode);
    } catch {
      // Ignore storage errors
    }
  }, [themeMode]);

  const toggleThemeMode = useCallback(() => {
    setThemeMode((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const restoreLocalDemoState = useCallback(() => {
    const persisted = loadPersistedAppState();
    if (persisted) {
      setCarees(persisted.carees);
      setActiveCareeId(persisted.activeCareeId ?? persisted.carees[0].careeId);
      setObservations(persisted.observations);
      setVisits(persisted.visits);
      setPrescriptions(persisted.prescriptions);
      setNotifications(persisted.notifications);
      setClaimedCoupons(persisted.claimedCoupons);
      setOfflineQueue(persisted.offlineQueue);
      setCustomCaregivers(persisted.customCaregivers);
      setCustomPersonas(persisted.customPersonas);
      setChecklistProgress(persisted.checklistProgress);

      const availablePersonas = [...persisted.customPersonas, ...TEST_PERSONAS];
      const matchedPersona = persisted.activePersonaId
        ? availablePersonas.find((p) => p.personaId === persisted.activePersonaId)
        : undefined;
      if (matchedPersona) {
        setActivePersonaId(matchedPersona.personaId);
        setCurrentUserId(matchedPersona.linkedUserId);
      } else if (persisted.currentUserId) {
        setCurrentUserId(persisted.currentUserId);
      }

      if (typeof persisted.elderMode === 'boolean') {
        setElderMode(persisted.elderMode);
      }
      return;
    }

    const seed = createSeedData();
    const today = getTodayDateStr();
    const reconciledSeedCarees = seed.carees.map((c) =>
      reconcileCareeSeniorStatus(c, today)
    );
    setCarees(reconciledSeedCarees);
    setActiveCareeId(reconciledSeedCarees[0].careeId);
    setObservations(seed.observations);
    setVisits(seed.visits);
    setPrescriptions(seed.prescriptions);
    setNotifications(seed.notifications);
    setClaimedCoupons(seed.claimedCoupons);
    setActivePersonaId(TEST_PERSONAS[0].personaId);
    setCurrentUserId(SEED_CAREGIVERS[0].userId);
    setElderMode(false);
  }, []);

  const applyCloudBundle = useCallback((bundle: CloudFamilyBundle) => {
    sessionEpochRef.current += 1;
    if (cloudReadyTimerRef.current !== null) {
      window.clearTimeout(cloudReadyTimerRef.current);
      cloudReadyTimerRef.current = null;
    }
    skipNextCloudSaveRef.current = true;
    cloudReadyRef.current = false;
    cloudVersionRef.current = bundle.version;
    cloudDirtyRef.current = false;

    const state = bundle.state;
    const isPartner = bundle.user.role === 'PHARMACY_PARTNER' || !state;
    if (isPartner) {
      lastSavedCloudJsonRef.current = '';
      latestCloudPayloadRef.current = null;
      setCurrentUserId(bundle.user.userId);
      setCloudSession({
        user: bundle.user,
        family: null,
        members: [],
        version: 0,
        updatedAt: bundle.updatedAt,
        updatedByName: bundle.updatedByName,
      });
      return;
    }

    const nextCarees = state.carees ?? [];
    const nextActiveCareeId =
      state.activeCareeId ?? nextCarees[0]?.careeId ?? '';
    const nextElderMode =
      typeof state.elderMode === 'boolean' ? state.elderMode : false;
    const normalizedPayload: CloudFamilyStatePayload = {
      carees: nextCarees,
      observations: state.observations ?? [],
      visits: state.visits ?? [],
      prescriptions: state.prescriptions ?? [],
      notifications: state.notifications ?? [],
      claimedCoupons: state.claimedCoupons ?? [],
      activeCareeId: nextActiveCareeId,
      elderMode: nextElderMode,
    };
    lastSavedCloudJsonRef.current = JSON.stringify(normalizedPayload);
    lastSavedCloudStateRef.current = normalizedPayload;
    latestCloudPayloadRef.current = normalizedPayload;
    cloudSaveAttemptsRef.current = 0;
    if (cloudSaveRetryTimerRef.current !== null) {
      window.clearTimeout(cloudSaveRetryTimerRef.current);
      cloudSaveRetryTimerRef.current = null;
    }

    setCarees(normalizedPayload.carees);
    setActiveCareeId(nextActiveCareeId);
    setObservations(normalizedPayload.observations);
    setVisits(normalizedPayload.visits);
    setPrescriptions(normalizedPayload.prescriptions);
    setNotifications(normalizedPayload.notifications);
    setClaimedCoupons(normalizedPayload.claimedCoupons);
    setOfflineQueue([]);
    if (typeof state.elderMode === 'boolean') {
      setElderMode(state.elderMode);
    }
    setCurrentUserId(bundle.user.userId);
    setSelectedVisitId(null);
    setActiveTab('home');
    setCloudSession({
      user: bundle.user,
      family: bundle.family,
      members: bundle.members,
      version: bundle.version,
      updatedAt: bundle.updatedAt,
      updatedByName: bundle.updatedByName,
    });
    const epochAtApply = sessionEpochRef.current;
    // 從 IndexedDB 載入屬於此帳號的離線佇列（重整頁面不遺失）
    void loadOfflineQueueFromIdb(`user:${bundle.user.userId}`).then((items) => {
      if (sessionEpochRef.current !== epochAtApply || items.length === 0) return;
      setOfflineQueue(items);
    });
    cloudReadyTimerRef.current = window.setTimeout(() => {
      cloudReadyTimerRef.current = null;
      if (sessionEpochRef.current === epochAtApply) {
        cloudReadyRef.current = true;
      }
    }, 0);
  }, []);

  const cloudUserId = cloudSession?.user.userId ?? null;
  const cloudRole = cloudSession?.user.role ?? null;

  const flushCloudStateSave = useCallback(async () => {
    if (
      !cloudReadyRef.current ||
      !latestCloudPayloadRef.current ||
      cloudRole === 'PHARMACY_PARTNER'
    ) {
      return;
    }
    const payloadToSave = latestCloudPayloadRef.current;
    const nextJson = JSON.stringify(payloadToSave);
    if (nextJson === lastSavedCloudJsonRef.current) return;

    if (cloudSavingRef.current) {
      cloudDirtyRef.current = true;
      return;
    }

    const requestEpoch = sessionEpochRef.current;
    cloudSavingRef.current = true;
    try {
      const res = await fetchWithTimeout(
        '/api/v1/family/state',
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            state: payloadToSave,
            expectedVersion: cloudVersionRef.current,
          }),
        },
        15_000
      );

      // Ignore responses from a previous signed-in session (prevents cross-account overwrite)
      if (sessionEpochRef.current !== requestEpoch) return;

      if (res.status === 401) {
        setCloudSyncError('登入已過期，請重新登入以繼續同步雲端資料。');
        showToast('登入已過期，請重新登入以繼續同步雲端資料。', 'rose');
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        saved?: boolean;
        conflict?: boolean;
        version?: number;
        updatedAt?: string;
        updatedByName?: string;
        state?: CloudFamilyStatePayload;
        error?: string;
      };

      if (sessionEpochRef.current !== requestEpoch) return;

      if (res.status === 409 && data.conflict && data.state && data.version) {
        // 依紀錄 ID 進行三方合併，保留其他家人新增紀錄與本機未衝突異動
        const { merged, conflicts, hasLocalUnsynced } = mergeFamilyStateThreeWay(
          lastSavedCloudStateRef.current,
          payloadToSave,
          data.state
        );
        skipNextCloudSaveRef.current = true;
        cloudVersionRef.current = data.version;
        cloudSaveAttemptsRef.current = 0;

        const remoteSnapshot: CloudFamilyStatePayload = {
          carees: data.state.carees ?? [],
          observations: data.state.observations ?? [],
          visits: data.state.visits ?? [],
          prescriptions: data.state.prescriptions ?? [],
          notifications: data.state.notifications ?? [],
          claimedCoupons: data.state.claimedCoupons ?? [],
          activeCareeId:
            data.state.activeCareeId ?? data.state.carees?.[0]?.careeId ?? '',
          elderMode:
            typeof data.state.elderMode === 'boolean'
              ? data.state.elderMode
              : payloadToSave.elderMode ?? false,
        };
        lastSavedCloudJsonRef.current = JSON.stringify(remoteSnapshot);
        lastSavedCloudStateRef.current = remoteSnapshot;
        latestCloudPayloadRef.current = merged;

        setCarees(merged.carees);
        setActiveCareeId(merged.activeCareeId ?? merged.carees[0]?.careeId ?? '');
        setObservations(merged.observations);
        setVisits(merged.visits);
        setPrescriptions(merged.prescriptions);
        setNotifications(merged.notifications);
        setClaimedCoupons(merged.claimedCoupons);
        if (typeof merged.elderMode === 'boolean') {
          setElderMode(merged.elderMode);
        }
        setCloudSession((prev) =>
          prev
            ? {
                ...prev,
                version: data.version!,
                updatedAt: data.updatedAt ?? new Date().toISOString(),
                updatedByName: data.updatedByName ?? prev.updatedByName,
              }
            : prev
        );
        if (hasLocalUnsynced) {
          cloudDirtyRef.current = true;
          showToast(
            conflicts > 0
              ? `偵測到 ${conflicts} 筆資料同時更新，已合併保留雙方未衝突項目並重新同步。`
              : '偵測到其他家人剛更新資料，已自動合併雙方紀錄並重新同步！',
            'apricot'
          );
        } else {
          cloudDirtyRef.current = false;
          showToast('偵測到其他家人剛更新資料，已自動為您載入最新雲端版本。', 'apricot');
        }
        return;
      }

      if (!res.ok || !data.saved || !data.version) {
        const msg =
          data.error || '雲端自動儲存暫時失敗，資料仍保留於此裝置，請稍後重試。';
        setCloudSyncError(msg);
        const attempt = Math.min(cloudSaveAttemptsRef.current + 1, 5);
        cloudSaveAttemptsRef.current = attempt;
        const backoffMs = Math.min(60_000, 2000 * 2 ** (attempt - 1));
        if (cloudSaveRetryTimerRef.current !== null) {
          window.clearTimeout(cloudSaveRetryTimerRef.current);
        }
        cloudSaveRetryTimerRef.current = window.setTimeout(() => {
          cloudSaveRetryTimerRef.current = null;
          if (sessionEpochRef.current === requestEpoch) {
            void flushCloudStateSaveRef.current?.();
          }
        }, backoffMs);
        return;
      }

      setCloudSyncError(null);
      cloudSaveAttemptsRef.current = 0;
      lastSavedCloudJsonRef.current = nextJson;
      lastSavedCloudStateRef.current = payloadToSave;
      cloudVersionRef.current = data.version;
      setCloudSession((prev) =>
        prev
          ? {
              ...prev,
              version: data.version!,
              updatedAt: data.updatedAt ?? new Date().toISOString(),
              updatedByName: data.updatedByName ?? prev.updatedByName,
            }
          : prev
      );
    } catch {
      if (sessionEpochRef.current !== requestEpoch) return;
      setCloudSyncError('目前無法連線至雲端儲存，資料仍保留於此裝置，恢復網路後將自動重試。');
      const attempt = Math.min(cloudSaveAttemptsRef.current + 1, 5);
      cloudSaveAttemptsRef.current = attempt;
      const backoffMs = Math.min(60_000, 3000 * 2 ** (attempt - 1));
      if (cloudSaveRetryTimerRef.current !== null) {
        window.clearTimeout(cloudSaveRetryTimerRef.current);
      }
      cloudSaveRetryTimerRef.current = window.setTimeout(() => {
        cloudSaveRetryTimerRef.current = null;
        if (sessionEpochRef.current === requestEpoch && navigator.onLine) {
          void flushCloudStateSaveRef.current?.();
        }
      }, backoffMs);
    } finally {
      if (sessionEpochRef.current === requestEpoch) {
        cloudSavingRef.current = false;
        if (cloudDirtyRef.current) {
          cloudDirtyRef.current = false;
          void flushCloudStateSaveRef.current?.();
        }
      }
    }
  }, [cloudRole, showToast]);

  useEffect(() => {
    flushCloudStateSaveRef.current = flushCloudStateSave;
  }, [flushCloudStateSave]);

  const refreshCloudFamily = useCallback(async () => {
    const reqEpoch = sessionEpochRef.current;
    const res = await fetchWithTimeout(
      '/api/v1/family/state',
      {
        credentials: 'same-origin',
        cache: 'no-store',
      },
      15_000
    );
    if (sessionEpochRef.current !== reqEpoch) return;
    if (!res.ok) {
      throw new Error('Failed to refresh cloud family state.');
    }
    const bundle = (await res.json()) as CloudFamilyBundle;
    if (sessionEpochRef.current !== reqEpoch) return;
    applyCloudBundle(bundle);
    showToast('已同步最新雲端家庭資料。');
  }, [applyCloudBundle, showToast]);

  const handleLogoutCloud = useCallback(async () => {
    sessionEpochRef.current += 1;
    if (cloudReadyTimerRef.current !== null) {
      window.clearTimeout(cloudReadyTimerRef.current);
      cloudReadyTimerRef.current = null;
    }
    if (cloudSaveRetryTimerRef.current !== null) {
      window.clearTimeout(cloudSaveRetryTimerRef.current);
      cloudSaveRetryTimerRef.current = null;
    }
    if (offlineRetryTimerRef.current !== null) {
      window.clearTimeout(offlineRetryTimerRef.current);
      offlineRetryTimerRef.current = null;
    }
    cloudReadyRef.current = false;
    cloudSavingRef.current = false;
    cloudDirtyRef.current = false;
    cloudSaveAttemptsRef.current = 0;
    skipNextCloudSaveRef.current = true;
    lastSavedCloudJsonRef.current = '';
    lastSavedCloudStateRef.current = null;
    latestCloudPayloadRef.current = null;
    // 清空記憶體中的離線佇列（A 帳號的佇列仍隔離保存於 user:A IndexedDB，絕不會寫入 B 帳號）
    setOfflineQueue([]);

    try {
      await fetchWithTimeout(
        '/api/v1/auth/logout',
        {
          method: 'POST',
          credentials: 'same-origin',
        },
        10_000
      );
    } catch {
      // Always clear local session even if network logout fails
    } finally {
      setCloudSession(null);
      setCloudSyncError(null);
      setHomeCalendarExpanded(false);
      setHomeCalendarMonthCursor(null);
      setHomeCalendarPickedDate(null);
      restoreLocalDemoState();
      showToast('已登出帳號。');
    }
  }, [restoreLocalDemoState, showToast]);

  const getCurrentDemoSnapshot = useCallback((): CloudFamilyStatePayload => ({
    carees,
    observations,
    visits,
    prescriptions,
    notifications,
    claimedCoupons,
    activeCareeId,
    elderMode,
  }), [
    carees,
    observations,
    visits,
    prescriptions,
    notifications,
    claimedCoupons,
    activeCareeId,
    elderMode,
  ]);

  // Load persisted/seed demo state, then check if an authenticated cloud session exists
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      restoreLocalDemoState();
      setHydrated(true);

      void (async () => {
        try {
          const meRes = await fetch('/api/v1/auth/me', {
            credentials: 'same-origin',
            cache: 'no-store',
          });
          if (!meRes.ok || cancelled) return;
          const meData = (await meRes.json()) as {
            authenticated?: boolean;
            user?: CloudFamilyBundle['user'];
          };
          if (!meData.authenticated || cancelled) return;

          if (meData.user?.role === 'PHARMACY_PARTNER') {
            if (!cancelled) {
              applyCloudBundle({
                user: meData.user,
                family: null,
                members: [],
                state: null,
                version: 0,
                updatedAt: new Date().toISOString(),
                updatedByName: meData.user.displayName,
              });
            }
            return;
          }

          const stateRes = await fetch('/api/v1/family/state', {
            credentials: 'same-origin',
            cache: 'no-store',
          });
          if (!stateRes.ok || cancelled) return;
          const bundle = (await stateRes.json()) as CloudFamilyBundle;
          if (!cancelled) {
            applyCloudBundle(bundle);
          }
        } catch {
          // Stay on login gate if session probe fails
        } finally {
          if (!cancelled) setAuthChecked(true);
        }
      })();
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [restoreLocalDemoState, applyCloudBundle]);

  // Save Demo state to localStorage (debounced + cached JSON + quota alert) ONLY when NOT signed in
  useEffect(() => {
    if (!hydrated || cloudSession) return;
    const timer = window.setTimeout(() => {
      const compactQueue = offlineQueue.map((item) => {
        if (item.audioBlobKey && item.payload.audioBase64) {
          const rest = { ...item.payload };
          delete rest.audioBase64;
          return { ...item, payload: rest };
        }
        return item;
      });
      const snapshot = {
        carees,
        observations,
        visits,
        prescriptions,
        notifications,
        claimedCoupons,
        offlineQueue: compactQueue,
        customCaregivers,
        customPersonas,
        checklistProgress,
        activePersonaId,
        currentUserId,
        activeCareeId,
        elderMode,
      };
      const serialized = JSON.stringify(snapshot);
      if (serialized === lastDemoSavedJsonRef.current) return;
      const result = savePersistedAppState(snapshot, serialized);
      if (result.ok) {
        lastDemoSavedJsonRef.current = serialized;
        quotaWarnedRef.current = false;
      } else if (result.quotaExceeded && !quotaWarnedRef.current) {
        quotaWarnedRef.current = true;
        showToast(result.error || '本機儲存空間已滿，請清理暫存項目。', 'rose');
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    hydrated,
    cloudSession,
    carees,
    observations,
    visits,
    prescriptions,
    notifications,
    claimedCoupons,
    offlineQueue,
    customCaregivers,
    customPersonas,
    checklistProgress,
    activePersonaId,
    currentUserId,
    activeCareeId,
    elderMode,
    showToast,
  ]);

  // Persist cloud-mode offline queue in IndexedDB scoped per user so reload never loses offline recordings
  useEffect(() => {
    if (!hydrated || !cloudUserId || cloudRole === 'PHARMACY_PARTNER') return;
    void saveOfflineQueueToIdb(`user:${cloudUserId}`, offlineQueue);
  }, [hydrated, cloudUserId, cloudRole, offlineQueue]);

  // Auto-retry cloud save when browser transitions back online
  useEffect(() => {
    if (!isOffline && cloudReadyRef.current && cloudSyncError && cloudRole !== 'PHARMACY_PARTNER') {
      const id = window.setTimeout(() => {
        void flushCloudStateSaveRef.current?.();
      }, 400);
      return () => window.clearTimeout(id);
    }
  }, [isOffline, cloudSyncError, cloudRole]);

  // Debounced sync to care-companion-health-db ONLY when family data actually changes
  useEffect(() => {
    if (!hydrated || !cloudUserId || cloudRole === 'PHARMACY_PARTNER') return;
    const nextPayload: CloudFamilyStatePayload = {
      carees,
      observations,
      visits,
      prescriptions,
      notifications,
      claimedCoupons,
      activeCareeId,
      elderMode,
    };
    latestCloudPayloadRef.current = nextPayload;
    if (skipNextCloudSaveRef.current) {
      skipNextCloudSaveRef.current = false;
      return;
    }
    if (!cloudReadyRef.current) return;

    // Defer JSON.stringify inside debounce so rapid UI updates never stall the main thread
    const timer = window.setTimeout(() => {
      if (JSON.stringify(nextPayload) === lastSavedCloudJsonRef.current) return;
      void flushCloudStateSave();
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    hydrated,
    cloudUserId,
    cloudRole,
    carees,
    observations,
    visits,
    prescriptions,
    notifications,
    claimedCoupons,
    activeCareeId,
    elderMode,
    flushCloudStateSave,
  ]);

  const flushOfflineQueue = useCallback(async (forceManual = false) => {
    if (isOffline || syncingQueueRef.current) return;
    const now = Date.now();
    const activeOwnerId = cloudUserId ?? null;
    const snapshot = offlineQueueRef.current;
    const eligible = snapshot.filter((item) => {
      if (item.failedPermanent && !forceManual) return false;
      if (!forceManual && item.nextRetryAt && item.nextRetryAt > now) return false;
      if (activeOwnerId && item.ownerUserId && item.ownerUserId !== activeOwnerId) {
        return false;
      }
      return true;
    });
    if (eligible.length === 0) return;

    syncingQueueRef.current = true;
    setSyncingQueue(true);
    const requestEpoch = sessionEpochRef.current;
    const succeededIds = new Set<string>();
    const updates = new Map<string, Partial<OfflineQueueItem>>();
    let permanentFailCount = 0;

    try {
      for (const item of eligible) {
        if (sessionEpochRef.current !== requestEpoch) break;

        try {
          if (item.type === 'OBSERVATION') {
            const p = item.payload;
            let content = typeof p.content === 'string' ? p.content : '';
            let aiAssisted = Boolean(p.aiAssisted);
            let audioBase64 = typeof p.audioBase64 === 'string' ? p.audioBase64 : '';
            let mimeType = typeof p.mimeType === 'string' ? p.mimeType : 'audio/webm';

            if (!content && item.audioBlobKey) {
              const storedAudio = await getOfflineAudio(item.audioBlobKey);
              if (storedAudio) {
                audioBase64 = storedAudio.base64;
                mimeType = storedAudio.mimeType;
              }
            }

            if (!content && audioBase64) {
              const res = await fetchWithTimeout(
                '/api/v1/audio/transcribe',
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ audioBase64, mimeType }),
                },
                22_000
              );
              if (sessionEpochRef.current !== requestEpoch) break;
              if (!res.ok) {
                const errData = (await res.json().catch(() => ({}))) as { error?: string };
                const isPermanent = res.status === 400 || res.status === 413 || res.status === 422;
                const nextAttempts = (item.attempts ?? 0) + 1;
                const permanent = isPermanent || nextAttempts >= 5;
                if (permanent) permanentFailCount += 1;
                updates.set(item.queueId, {
                  attempts: nextAttempts,
                  failedPermanent: permanent,
                  nextRetryAt: permanent
                    ? undefined
                    : Date.now() + Math.min(120_000, 2000 * 2 ** (nextAttempts - 1)),
                  lastError:
                    errData.error ||
                    (isPermanent ? '音檔內容無法辨識，請改用文字記錄。' : '語音服務暫時忙碌'),
                });
                continue;
              }
              const data = (await res.json().catch(() => ({}))) as {
                transcript?: string;
              };
              if (data.transcript) {
                content = data.transcript;
                aiAssisted = true;
              }
            }

            if (content) {
              setObservations((prev) => [
                {
                  observationId: createEntityId('obs-sync'),
                  careeId: item.careeId,
                  recordedDate: (p.recordedDate as string) || getTodayDateStr(),
                  recordedAt: (p.recordedAt as string) || new Date().toISOString(),
                  inputType: (p.inputType as 'VOICE_STT' | 'TEXT') || 'VOICE_STT',
                  authorUserId: (p.authorUserId as string) || currentUserId,
                  authorName: (p.authorName as string) || '家庭成員',
                  content,
                  synced: true,
                  aiAssisted,
                },
                ...prev,
              ]);
            }
            if (item.audioBlobKey) {
              void deleteOfflineAudio(item.audioBlobKey);
            }
            succeededIds.add(item.queueId);
          } else if (item.type === 'POST_VISIT_AUDIO') {
            const p = item.payload;
            let audioBase64 = typeof p.audioBase64 === 'string' ? p.audioBase64 : '';
            let audioMimeType =
              typeof p.audioMimeType === 'string' ? p.audioMimeType : 'audio/webm';
            if (!audioBase64 && item.audioBlobKey) {
              const storedAudio = await getOfflineAudio(item.audioBlobKey);
              if (storedAudio) {
                audioBase64 = storedAudio.base64;
                audioMimeType = storedAudio.mimeType;
              }
            }
            const res = await fetchWithTimeout(
              '/api/v1/visits/summary/convert',
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  audioBase64: audioBase64 || undefined,
                  audioMimeType: audioBase64 ? audioMimeType : undefined,
                  transcriptText: p.transcriptText || undefined,
                  visitDate: p.visitDate,
                }),
              },
              26_000
            );
            if (sessionEpochRef.current !== requestEpoch) break;
            if (!res.ok) {
              const errData = (await res.json().catch(() => ({}))) as { error?: string };
              const isPermanent = res.status === 400 || res.status === 413 || res.status === 422;
              const nextAttempts = (item.attempts ?? 0) + 1;
              const permanent = isPermanent || nextAttempts >= 5;
              if (permanent) permanentFailCount += 1;
              updates.set(item.queueId, {
                attempts: nextAttempts,
                failedPermanent: permanent,
                nextRetryAt: permanent
                  ? undefined
                  : Date.now() + Math.min(120_000, 2000 * 2 ** (nextAttempts - 1)),
                lastError:
                  errData.error ||
                  (isPermanent ? '錄音格式或內容無法處理，請手動補充重點。' : '摘要服務暫時忙碌'),
              });
              continue;
            }
            const data = (await res.json().catch(() => ({}))) as {
              aiConnected?: boolean;
              transcript?: string;
              structuredSummary?: {
                visitHighlights: string[];
                doctorInstructions: string[];
                medicationAndFollowUpNotes: string[];
              };
              nextVisitDetection?: VisitSchedule['postVisitSummary'] extends infer S
                ? S extends { nextVisitDetection: infer N }
                  ? N
                  : never
                : never;
            };
            const structuredSummary = data.structuredSummary;
            const nextVisitDetection = data.nextVisitDetection;
            if (data.aiConnected && structuredSummary && nextVisitDetection) {
              const visitId = p.visitId as string;
              setVisits((prev) =>
                prev.map((v) =>
                  v.visitId === visitId
                    ? {
                        ...v,
                        postVisitSummary: {
                          summaryId: createEntityId('sum-sync'),
                          createdAt: new Date().toISOString(),
                          publishStatus: 'DRAFT_PENDING_REVIEW',
                          publishedAt: null,
                          publishedByName: null,
                          transcript: data.transcript ?? '',
                          audioDurationSeconds: 120,
                          attachedPhotoName: null,
                          visitHighlights: structuredSummary.visitHighlights,
                          doctorInstructions: structuredSummary.doctorInstructions,
                          medicationAndFollowUpNotes:
                            structuredSummary.medicationAndFollowUpNotes,
                          nextVisitDetection,
                          uploadedFromOfflineCache: true,
                        },
                      }
                    : v
                )
              );
            }
            if (item.audioBlobKey) {
              void deleteOfflineAudio(item.audioBlobKey);
            }
            succeededIds.add(item.queueId);
          } else if (item.type === 'PRE_VISIT_CONFIRM') {
            // 明確套用離線診前確認狀態，不再靜默丟棄
            const visitId = item.payload.visitId as string | undefined;
            const confirmedAt =
              (item.payload.preVisitConfirmedAt as string) || new Date().toISOString();
            if (visitId) {
              setVisits((prev) =>
                prev.map((v) =>
                  v.visitId === visitId
                    ? {
                        ...v,
                        status: v.status === 'COMPLETED' ? 'COMPLETED' : 'READY_FOR_VISIT',
                        preVisitConfirmedAt: v.preVisitConfirmedAt ?? confirmedAt,
                      }
                    : v
                )
              );
            }
            succeededIds.add(item.queueId);
          }
        } catch {
          const nextAttempts = (item.attempts ?? 0) + 1;
          const permanent = nextAttempts >= 5;
          if (permanent) permanentFailCount += 1;
          updates.set(item.queueId, {
            attempts: nextAttempts,
            failedPermanent: permanent,
            nextRetryAt: permanent
              ? undefined
              : Date.now() + Math.min(120_000, 2000 * 2 ** (nextAttempts - 1)),
            lastError: '連線逾時或網路不穩，稍後將自動重試。',
          });
        }
      }

      if (sessionEpochRef.current === requestEpoch) {
        // 使用 functional updater 僅移除成功項與更新失敗退避資訊，絕不覆蓋同期新增的離線項目
        setOfflineQueue((prev) =>
          prev
            .filter((item) => !succeededIds.has(item.queueId))
            .map((item) => {
              const patch = updates.get(item.queueId);
              return patch ? { ...item, ...patch } : item;
            })
        );
        const syncedCount = succeededIds.size;
        if (syncedCount > 0 && updates.size === 0) {
          showToast(`網路已恢復，已自動背景同步 ${syncedCount} 筆本機暫存紀錄。`);
        } else if (permanentFailCount > 0) {
          showToast(
            `已同步 ${syncedCount} 筆，另有 ${permanentFailCount} 筆無法自動處理，已停止重試並保留待您手動查看。`,
            'rose'
          );
        } else if (updates.size > 0) {
          showToast(
            `已同步 ${syncedCount} 筆，另有 ${updates.size} 筆將稍後自動重試。`,
            'apricot'
          );
        }
      }
    } finally {
      syncingQueueRef.current = false;
      if (sessionEpochRef.current === requestEpoch) {
        setSyncingQueue(false);
      }
    }
  }, [isOffline, cloudUserId, currentUserId, showToast]);

  // 僅針對尚未永久失敗且到達退避時間的離線項目排程同步（徹底根除 0ms 無限迴圈）
  useEffect(() => {
    if (offlineRetryTimerRef.current !== null) {
      window.clearTimeout(offlineRetryTimerRef.current);
      offlineRetryTimerRef.current = null;
    }
    if (isOffline || !hydrated || offlineQueue.length === 0) return;
    const retryable = offlineQueue.filter(
      (i) => !i.failedPermanent && (!cloudUserId || !i.ownerUserId || i.ownerUserId === cloudUserId)
    );
    if (retryable.length === 0) return;

    const now = Date.now();
    const soonest = retryable.reduce(
      (min, item) => Math.min(min, item.nextRetryAt ?? now),
      Infinity
    );
    const delayMs = Math.max(250, soonest - now);
    offlineRetryTimerRef.current = window.setTimeout(() => {
      offlineRetryTimerRef.current = null;
      void flushOfflineQueue(false);
    }, delayMs);

    return () => {
      if (offlineRetryTimerRef.current !== null) {
        window.clearTimeout(offlineRetryTimerRef.current);
        offlineRetryTimerRef.current = null;
      }
    };
  }, [isOffline, offlineQueue, hydrated, cloudUserId, flushOfflineQueue]);

  const cloudCaregivers: CaregiverMember[] = cloudSession
    ? cloudSession.user.role === 'PHARMACY_PARTNER'
      ? [
          {
            userId: cloudSession.user.userId,
            displayName: cloudSession.user.displayName,
            realName: cloudSession.user.displayName,
            relationLabel: '合作藥師',
            role: 'PHARMACY_PARTNER',
            linkedPharmacyId: cloudSession.user.linkedPharmacyId ?? 'ph-daan-01',
          },
        ]
      : cloudSession.members.map((m) => ({
          userId: m.userId,
          displayName: m.displayName,
          realName: m.displayName,
          relationLabel:
            m.role === 'PRIMARY_CAREGIVER'
              ? '主照顧者'
              : m.role === 'SELF_CAREE'
                ? '就醫本人'
                : m.role === 'GRANDPARENT_CO_CAREGIVER'
                  ? '長輩協作'
                  : '共同照顧者',
          role: m.role,
        }))
    : [];

  const allCaregivers: CaregiverMember[] = cloudSession
    ? cloudCaregivers
    : [...SEED_CAREGIVERS, ...customCaregivers];
  const allPersonas: TestPersona[] = [...customPersonas, ...TEST_PERSONAS];

  const currentUser: CaregiverMember =
    allCaregivers.find((c) => c.userId === currentUserId) ??
    allCaregivers[0] ??
    SEED_CAREGIVERS[0];

  const activePersona: TestPersona =
    allPersonas.find((p) => p.personaId === activePersonaId) ?? TEST_PERSONAS[0];

  // Dynamically compare each member's birthDate against current/simulated date
  // so anyone turning 65 automatically receives the「長者」tag for pharmacy matching.
  const reconciledCarees: Caree[] = carees.map((c) =>
    reconcileCareeSeniorStatus(c, simulatedToday)
  );

  const visibleCarees: Caree[] = cloudSession
    ? reconciledCarees
    : reconciledCarees.filter((c) =>
        Array.isArray(c.authorizedUserIds)
          ? c.authorizedUserIds.includes(currentUser.userId)
          : activePersona.visibleCareeIds.includes(c.careeId) ||
            c.createdByUserId === currentUser.userId
      );

  const activeCaree: Caree | null =
    visibleCarees.find((c) => c.careeId === activeCareeId) ??
    visibleCarees[0] ??
    null;

  const visibleCareeIdSet = new Set(visibleCarees.map((c) => c.careeId));
  const visibleNotifications = notifications.filter((n) =>
    visibleCareeIdSet.has(n.careeId)
  );

  // Per-role strict coupon isolation: each role sees only their own claimed vouchers
  const userScopedCoupons = claimedCoupons.filter(
    (c) => c.ownerUserId === currentUser.userId
  );

  const isPharmacyPartner = cloudSession
    ? cloudSession.user.role === 'PHARMACY_PARTNER'
    : activePersona.portalRole === 'PHARMACY_PARTNER' ||
      currentUser.role === 'PHARMACY_PARTNER';

  const handleApplyPersona = (persona: TestPersona) => {
    setActivePersonaId(persona.personaId);
    setCurrentUserId(persona.linkedUserId);
    // Reset simulated date to baseline today when switching personas to prevent cross-role date drift
    setSimulatedToday(getTodayDateStr());
    if (persona.defaultCareeId) {
      setActiveCareeId(persona.defaultCareeId);
    } else {
      setActiveCareeId('');
    }
    setSelectedVisitId(null);
    setRecordsSubTab('helper');
    if (persona.defaultTab === 'clinic-care') {
      setActiveTab('home');
      setPharmacyHelperOpen(false);
    } else if (persona.defaultTab === 'records') {
      setActiveTab('records');
      setRecordsSubTab('helper');
      setPharmacyHelperOpen(false);
    } else if (persona.defaultTab === 'prescriptions') {
      if (persona.defaultPrescriptionsSubTab === 'calendar') {
        setActiveTab('home');
      } else {
        setActiveTab('prescriptions');
        setPrescriptionsSubTab(
          persona.defaultPrescriptionsSubTab ?? 'pharmacies'
        );
      }
      setPharmacyHelperOpen(false);
    } else {
      setActiveTab(persona.defaultTab);
      setPharmacyHelperOpen(false);
    }
    setElderMode(persona.defaultElderMode);
    setSimulatedWeakNet(persona.defaultOfflineMode);
    setSelfReportedEditorCareeId(null);
    showToast(`已切換帳號：${persona.name}`);
  };

  const handleSwitchCurrentUser = (userId: string) => {
    const matchedPersona = allPersonas.find((p) => p.linkedUserId === userId);
    if (matchedPersona) {
      handleApplyPersona(matchedPersona);
      return;
    }
    setCurrentUserId(userId);
    setSimulatedToday(getTodayDateStr());
  };

  const handleCreateCustomUser = (input: CreateCustomUserInput) => {
    const baselineToday = getTodayDateStr();
    const bundle = buildCustomUserBundle(
      input,
      customPersonas.length,
      baselineToday
    );
    setCustomCaregivers((prev) => [bundle.caregiver, ...prev]);
    setCustomPersonas((prev) => [bundle.persona, ...prev]);
    if (bundle.initialCaree) {
      setCarees((prev) => [...prev, bundle.initialCaree!]);
    }
    if (bundle.initialNotification) {
      setNotifications((prev) => [bundle.initialNotification!, ...prev]);
    }
    // Automatically log in as the newly created custom user
    setActivePersonaId(bundle.persona.personaId);
    setCurrentUserId(bundle.caregiver.userId);
    setActiveCareeId(bundle.initialCaree?.careeId ?? '');
    setSelectedVisitId(null);
    setActiveTab('home');
    setPrescriptionsSubTab('pharmacies');
    setPharmacyHelperOpen(false);
    setSimulatedToday(baselineToday);
    setElderMode(bundle.persona.defaultElderMode);
    setSimulatedWeakNet(false);
    setSelfReportedEditorCareeId(null);
    showToast(
      bundle.initialCaree
        ? `已新增並切換為「${bundle.persona.name}」，並建立本人健康檔案。`
        : `已新增並切換為「${bundle.persona.name}」，請點「新增／串連」建立本人或家人檔案。`
    );
  };

  const handleDeleteCustomUser = (personaId: string) => {
    const target = customPersonas.find((p) => p.personaId === personaId);
    if (!target) return;

    const targetCareeIds = new Set(
      carees
        .filter((c) => c.familyId === target.familyId)
        .map((c) => c.careeId)
    );

    setCustomPersonas((prev) => prev.filter((p) => p.personaId !== personaId));
    setCustomCaregivers((prev) =>
      prev.filter((cg) => cg.userId !== target.linkedUserId)
    );
    setCarees((prev) => prev.filter((c) => c.familyId !== target.familyId));
    setVisits((prev) => prev.filter((v) => !targetCareeIds.has(v.careeId)));
    setPrescriptions((prev) =>
      prev.filter((rx) => !targetCareeIds.has(rx.careeId))
    );
    setObservations((prev) =>
      prev.filter((o) => !targetCareeIds.has(o.careeId))
    );
    setNotifications((prev) =>
      prev.filter((n) => !targetCareeIds.has(n.careeId))
    );
    setClaimedCoupons((prev) =>
      prev.filter((c) => c.ownerUserId !== target.linkedUserId)
    );

    if (activePersonaId === personaId) {
      handleApplyPersona(TEST_PERSONAS[0]);
    }
    showToast(`已刪除使用者「${target.name}」的資料。`);
  };

  const handleApplyAdvancedKit = (personaId: string) => {
    const targetPersona = customPersonas.find((p) => p.personaId === personaId);
    const targetCaregiver = customCaregivers.find(
      (c) => c.userId === targetPersona?.linkedUserId
    );
    if (!targetPersona || !targetCaregiver || targetPersona.advancedKitApplied) {
      return;
    }

    const baselineToday = getTodayDateStr();
    const kit = buildAdvancedKitForCustomUser({
      persona: targetPersona,
      caregiver: targetCaregiver,
      existingCarees: carees,
      todayDate: baselineToday,
    });

    const nowIso = new Date().toISOString();
    setCarees((prev) => {
      const merged = [...prev, ...kit.newCarees];
      return merged.map((c) =>
        c.careeId === kit.selfDraftPatch.careeId
          ? {
              ...c,
              selfReportedProfile: {
                ...c.selfReportedProfile,
                managementMode: 'SELF_CONFIRM_REQUIRED',
                confirmationStatus: 'PENDING_CONFIRMATION',
                pendingDraft: kit.selfDraftPatch.pendingDraft,
                lastModifiedByUserId: 'cg-sim-family',
                lastModifiedByName: '共同照護家人',
                lastModifiedByRole: 'CAREGIVER',
                lastModifiedAt: nowIso,
              },
            }
          : c
      );
    });
    setCustomCaregivers((prev) =>
      prev.map((cg) =>
        cg.userId === targetCaregiver.userId
          ? { ...cg, linkedCareeId: kit.updatedSelfCareeId }
          : cg
      )
    );
    setCustomPersonas((prev) =>
      prev.map((p) =>
        p.personaId === personaId
          ? {
              ...p,
              advancedKitApplied: true,
              defaultCareeId: kit.updatedSelfCareeId,
              visibleCareeIds: Array.from(
                new Set([
                  ...p.visibleCareeIds,
                  kit.updatedSelfCareeId,
                  ...kit.newCarees.map((c) => c.careeId),
                ])
              ),
            }
          : p
      )
    );
    setVisits((prev) => [...kit.newVisits, ...prev]);
    setPrescriptions((prev) => [...kit.newPrescriptions, ...prev]);
    setObservations((prev) => [...kit.newObservations, ...prev]);
    setNotifications((prev) => [...kit.newNotifications, ...prev]);
    setActiveCareeId(kit.updatedSelfCareeId);
    setSimulatedToday(baselineToday);
    setActiveTab('home');
    showToast(`已為「${targetPersona.name}」套用預設家庭情境資料。`);
  };

  const handleToggleChecklistItem = (personaId: string, itemId: string) => {
    const key = `${personaId}:${itemId}`;
    setChecklistProgress((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleJumpToVerificationItem = (item: VerificationItem) => {
    if (!item.targetTab) return;
    if (item.targetTab === 'clinic-care') {
      setActiveTab('home');
      setSelectedVisitId(null);
      setPharmacyHelperOpen(false);
      return;
    }
    if (item.targetTab === 'records') {
      setActiveTab('records');
      setRecordsSubTab('helper');
      setPharmacyHelperOpen(false);
      return;
    }
    if (item.targetTab === 'prescriptions') {
      if (item.targetPrescriptionsSubTab === 'calendar') {
        setActiveTab('home');
        setSelectedVisitId(null);
      } else {
        setActiveTab('prescriptions');
        setPrescriptionsSubTab(item.targetPrescriptionsSubTab ?? 'pharmacies');
      }
      setPharmacyHelperOpen(false);
      return;
    }
    setActiveTab(item.targetTab);
    setPharmacyHelperOpen(false);
  };

  const handleCreateNewCaree = (input: {
    type: CareeType;
    isSelfProfile: boolean;
    isSeniorTagged: boolean;
    displayName: string;
    nickname: string;
    birthDate: string;
    birthYear: number;
    gender: Gender;
    district: string;
    address: string;
    managementMode: ProfileManagementMode;
    medicalHistory: string;
    drugAllergies: string;
    foodAllergies: string;
  }) => {
    const nowIso = new Date().toISOString();
    const isSelf = input.isSelfProfile;
    const isManagedByFamily =
      !isSelf &&
      (input.type === 'CHILD' ||
        input.managementMode === 'FULL_FAMILY_MANAGED');
    const codeSuffix = generateSixDigitLinkCode().slice(-4);
    const careeLinkCode = `HJZ-${input.birthYear}-${codeSuffix}`;
    const guardianRealName = currentUser.realName || currentUser.displayName;

    const rawCreated: Caree = {
      careeId: createEntityId(isSelf ? 'caree-self' : 'caree'),
      familyId: activePersona.familyId,
      careeLinkCode,
      authorizedUserIds: [currentUser.userId],
      pendingLinkRequests: [],
      createdByUserId: currentUser.userId,
      selfOwnerUserId: isSelf ? currentUser.userId : null,
      type: input.isSeniorTagged ? 'ELDERLY' : input.type,
      isSeniorTagged: input.isSeniorTagged,
      displayName: input.displayName,
      nickname: input.nickname,
      generalDemographics: {
        birthYear: input.birthYear,
        birthDate: input.birthDate,
        gender: input.gender,
        district: input.district,
        address: input.address,
      },
      legalGuardianConsent:
        !isSelf && input.type === 'CHILD'
          ? {
              guardianUserId: currentUser.userId,
              guardianName: guardianRealName,
              consentedAt: nowIso,
              policyVersion: 'PDPA-MINOR-v1.0',
            }
          : null,
      selfReportedProfile: {
        managementMode: isManagedByFamily
          ? 'FULL_FAMILY_MANAGED'
          : 'SELF_CONFIRM_REQUIRED',
        medicalHistory: input.medicalHistory.trim() || null,
        drugAllergies: input.drugAllergies.trim() || null,
        foodAllergies: input.foodAllergies.trim() || null,
        confirmationStatus: isSelf
          ? 'CONFIRMED'
          : isManagedByFamily
            ? 'NOT_REQUIRED'
            : 'CONFIRMED',
        pendingDraft: null,
        lastModifiedByUserId: currentUser.userId,
        lastModifiedByName: currentUser.displayName,
        lastModifiedByRole: isSelf ? 'SELF' : 'CAREGIVER',
        lastModifiedAt: nowIso,
        confirmedBySelfAt: isSelf ? nowIso : null,
        reminder48hSentAt: null,
        revisionNote: null,
        version: 1,
      },
    };
    const created = reconcileCareeSeniorStatus(rawCreated, simulatedToday);

    setCarees((prev) => [...prev, created]);
    if (isSelf) {
      setCustomCaregivers((prev) =>
        prev.map((cg) =>
          cg.userId === currentUser.userId
            ? { ...cg, linkedCareeId: created.careeId }
            : cg
        )
      );
    }
    setActiveCareeId(created.careeId);
    setSelectedVisitId(null);
    setNotifications((prev) => [
      {
        id: createEntityId('notif'),
        careeId: created.careeId,
        category: 'CAREE_LINKED',
        title: isSelf
          ? `已建立本人健康檔案「${created.nickname}」${created.isSeniorTagged ? '（長者註記）' : ''}`
          : `已建立被照護者檔案「${created.nickname}」${created.isSeniorTagged ? '（長者註記）' : ''}`,
        body: isSelf
          ? `由 ${currentUser.displayName} 建立本人檔案（自管直接生效），專屬單人共用碼為 ${created.careeLinkCode}，日後亦可分享給家人協作。`
          : `由 ${currentUser.displayName} 建檔完成，專屬單人共用碼為 ${created.careeLinkCode}，可分享給其他家人共用同一份檔案。`,
        createdAt: nowIso,
        read: false,
        targetTab: 'home',
      },
      ...prev,
    ]);
    showToast(
      isSelf
        ? `已建立「${created.nickname}（本人）」健康檔案${created.isSeniorTagged ? '（滿 65 歲已自動加上長者註記）' : ''}！單人共用碼：${created.careeLinkCode}`
        : `已建立「${created.nickname}」檔案${created.isSeniorTagged ? '（滿 65 歲已自動加上長者註記）' : ''}！單人共用碼：${created.careeLinkCode}`
    );
  };

  const handleUnlinkCaree = (careeId: string) => {
    const target = carees.find((c) => c.careeId === careeId);
    if (!target) return;

    const nowIso = new Date().toISOString();
    setCarees((prev) =>
      prev.map((c) =>
        c.careeId === careeId
          ? {
              ...c,
              authorizedUserIds: c.authorizedUserIds.filter(
                (uid) => uid !== currentUser.userId
              ),
            }
          : c
      )
    );

    setNotifications((prev) => [
      {
        id: createEntityId('notif'),
        careeId,
        category: 'CAREE_UNLINKED',
        title: `${currentUser.displayName} 已退出「${target.nickname}」的照護追蹤`,
        body: `${currentUser.displayName} 已解除綁定此被照護者，其他家人的歷史紀錄不受影響；日後可透過單人共用碼（${target.careeLinkCode}）或身分比對重新串連。`,
        createdAt: nowIso,
        read: false,
        targetTab: 'activity',
      },
      ...prev,
    ]);

    const remaining = visibleCarees.filter((c) => c.careeId !== careeId);
    setActiveCareeId(remaining[0]?.careeId ?? '');
    setSelectedVisitId(null);
    setManagingCareeId(null);
    showToast(
      `已取消追蹤「${target.nickname}」，您將不再看到先前紀錄。日後可透過單人共用碼或重新建檔身分比對串連復原。`
    );
  };

  const handleLinkCareeByCode = (
    careeId: string,
    inviteCode: string
  ): { ok: boolean; message: string } => {
    const target = carees.find((c) => c.careeId === careeId);
    if (!target) {
      return { ok: false, message: '找不到對應的家庭檔案。' };
    }
    if (target.careeLinkCode.toUpperCase() !== inviteCode.trim().toUpperCase()) {
      return {
        ok: false,
        message: '單人共用碼不符，請向已建檔家人或法定代理人確認正確代碼。',
      };
    }

    const nowIso = new Date().toISOString();
    setCarees((prev) =>
      prev.map((c) =>
        c.careeId === careeId
          ? {
              ...c,
              authorizedUserIds: Array.from(
                new Set([...c.authorizedUserIds, currentUser.userId])
              ),
              pendingLinkRequests: (c.pendingLinkRequests ?? []).filter(
                (r) => r.requesterUserId !== currentUser.userId
              ),
            }
          : c
      )
    );
    setActiveCareeId(careeId);
    setSelectedVisitId(null);
    setNotifications((prev) => [
      {
        id: createEntityId('notif'),
        careeId,
        category: 'CAREE_LINKED',
        title: `${currentUser.displayName} 已透過單人共用碼串連加入「${target.nickname}」`,
        body: `已確認為同一位被照護者（${target.displayName}）並同步歷史日常紀錄、看診摘要與慢箋排程。`,
        createdAt: nowIso,
        read: false,
        targetTab: 'home',
      },
      ...prev,
    ]);
    showToast(
      `串連成功！已將「${target.nickname}」歸戶至同一份家庭檔案並同步歷史紀錄。`
    );
    return { ok: true, message: '串連成功' };
  };

  const handleRequestCareeLink = (careeId: string) => {
    const target = carees.find((c) => c.careeId === careeId);
    if (!target) return;

    const nowIso = new Date().toISOString();
    const isChild = target.type === 'CHILD';
    const approverLabel = isChild
      ? `法定代理人（${target.legalGuardianConsent?.guardianName ?? '原建檔家長'}）`
      : '長者本人或既有主要照顧者';

    setCarees((prev) =>
      prev.map((c) => {
        if (c.careeId !== careeId) return c;
        const existing = c.pendingLinkRequests ?? [];
        if (existing.some((r) => r.requesterUserId === currentUser.userId)) {
          return c;
        }
        return {
          ...c,
          pendingLinkRequests: [
            {
              requestId: createEntityId('linkreq'),
              requesterUserId: currentUser.userId,
              requesterName: currentUser.displayName,
              requesterRelation: currentUser.relationLabel,
              requestedAt: nowIso,
              approverType: isChild
                ? 'LEGAL_GUARDIAN'
                : 'SELF_OR_PRIMARY_CAREGIVER',
              approverLabel,
            },
            ...existing,
          ],
        };
      })
    );

    setNotifications((prev) => [
      {
        id: createEntityId('notif'),
        careeId,
        category: 'CAREE_LINK_REQUESTED',
        title: `${currentUser.displayName} 申請串連「${target.nickname}」家庭檔案`,
        body: `待 ${approverLabel} 於首頁「待您確認提醒」核准後，即可共享同一份健康照護紀錄。`,
        createdAt: nowIso,
        read: false,
        targetTab: 'home',
      },
      ...prev,
    ]);
    showToast(`已送出串連申請給${approverLabel}，對方於首頁「待您確認提醒」核准後即可共用檔案！`);
  };

  const handleRespondCareeLinkRequest = (
    careeId: string,
    requestId: string,
    approve: boolean
  ) => {
    const target = carees.find((c) => c.careeId === careeId);
    const req = target?.pendingLinkRequests?.find(
      (r) => r.requestId === requestId
    );
    if (!target || !req) return;

    const nowIso = new Date().toISOString();
    setCarees((prev) =>
      prev.map((c) => {
        if (c.careeId !== careeId) return c;
        return {
          ...c,
          authorizedUserIds: approve
            ? Array.from(new Set([...c.authorizedUserIds, req.requesterUserId]))
            : c.authorizedUserIds,
          pendingLinkRequests: (c.pendingLinkRequests ?? []).filter(
            (r) => r.requestId !== requestId
          ),
        };
      })
    );

    setNotifications((prev) => [
      {
        id: createEntityId('notif'),
        careeId,
        category: approve ? 'CAREE_LINKED' : 'CAREE_UNLINKED',
        title: approve
          ? `${currentUser.displayName} 已核准 ${req.requesterName} 加入「${target.nickname}」`
          : `${currentUser.displayName} 已婉拒 ${req.requesterName} 的檔案串連申請`,
        body: approve
          ? `${req.requesterName} 現已與全家人共用「${target.nickname}（${target.displayName}）」的同一份照護檔案與歷史紀錄。`
          : `未授予「${target.nickname}」檔案存取權限。`,
        createdAt: nowIso,
        read: false,
        targetTab: 'activity',
      },
      ...prev,
    ]);
    showToast(
      approve
        ? `已核准 ${req.requesterName} 加入「${target.nickname}」，歸檔至「家人動態」！`
        : `已婉拒 ${req.requesterName} 的串連申請。`
    );
  };

  const handleUpdateSelfReported = (
    careeId: string,
    content: SelfReportedContent,
    sendForConfirmation: boolean
  ) => {
    const nowIso = new Date().toISOString();
    const target = carees.find((c) => c.careeId === careeId);
    const wasRevisionRequested =
      target?.selfReportedProfile.confirmationStatus === 'REVISION_REQUESTED';

    setCarees((prev) =>
      prev.map((c) => {
        if (c.careeId !== careeId) return c;
        if (sendForConfirmation) {
          return {
            ...c,
            selfReportedProfile: {
              ...c.selfReportedProfile,
              pendingDraft: content,
              confirmationStatus: 'PENDING_CONFIRMATION',
              lastModifiedByUserId: currentUser.userId,
              lastModifiedByName: currentUser.displayName,
              lastModifiedByRole: 'CAREGIVER',
              lastModifiedAt: nowIso,
              reminder48hSentAt: null,
              revisionNote: null,
              version: c.selfReportedProfile.version + 1,
            },
          };
        }
        const isSelfOwner = isSelfCareeProfile(c, currentUser);
        return {
          ...c,
          selfReportedProfile: {
            ...c.selfReportedProfile,
            ...content,
            pendingDraft: null,
            confirmationStatus:
              c.selfReportedProfile.managementMode === 'FULL_FAMILY_MANAGED'
                ? 'NOT_REQUIRED'
                : 'CONFIRMED',
            lastModifiedByUserId: currentUser.userId,
            lastModifiedByName: currentUser.displayName,
            lastModifiedByRole: isSelfOwner ? 'SELF' : 'CAREGIVER',
            lastModifiedAt: nowIso,
            confirmedBySelfAt: isSelfOwner
              ? nowIso
              : c.selfReportedProfile.confirmedBySelfAt,
            revisionNote: null,
            version: c.selfReportedProfile.version + 1,
          },
        };
      })
    );

    if (wasRevisionRequested) {
      setNotifications((prev) => [
        {
          id: createEntityId('notif'),
          careeId,
          category: 'REVISION_RESOLVED',
          title: `${currentUser.displayName} 已完成「${target?.nickname ?? '成員'}」自述資料調整`,
          body: sendForConfirmation
            ? `已依 ${target?.nickname ?? '本人'} 建議修正病史與過敏史，並重新送出給本人確認。`
            : `已依建議完成自述病史與過敏史更新並正式生效。`,
          createdAt: nowIso,
          read: false,
          targetTab: 'activity',
        },
        ...prev,
      ]);
      showToast('已完成調整並歸入「家人動態」，將待本人再次確認。');
    } else if (sendForConfirmation) {
      setNotifications((prev) => [
        {
          id: createEntityId('notif'),
          careeId,
          category: 'SELF_CONFIRM_REQUEST',
          title: `${target?.nickname ?? '成員'}自述資料已送交本人確認`,
          body: `${currentUser.displayName} 已送出病史與過敏史修改草稿，將於 ${target?.nickname ?? '本人'} 首頁「待您確認提醒」顯示確認項目。`,
          createdAt: nowIso,
          read: false,
          targetTab: 'home',
        },
        ...prev,
      ]);
      showToast('已送交本人確認，將於本人首頁「待您確認提醒」跳出確認卡。');
    } else {
      setNotifications((prev) => [
        {
          id: createEntityId('notif'),
          careeId,
          category: 'SELF_CONFIRMED',
          title: `${target?.nickname ?? '成員'}自述基本資料已更新`,
          body: `由 ${currentUser.displayName} 完成更新自述病史與過敏史。`,
          createdAt: nowIso,
          read: false,
          targetTab: 'activity',
        },
        ...prev,
      ]);
      showToast('已更新自述基本資料並記錄於家人動態。');
    }
  };

  const handleChangeManagementMode = (
    careeId: string,
    mode: ProfileManagementMode
  ) => {
    setCarees((prev) =>
      prev.map((c) => {
        if (c.careeId !== careeId) return c;
        if (mode === 'FULL_FAMILY_MANAGED') {
          const merged = c.selfReportedProfile.pendingDraft ?? {
            medicalHistory: c.selfReportedProfile.medicalHistory,
            drugAllergies: c.selfReportedProfile.drugAllergies,
            foodAllergies: c.selfReportedProfile.foodAllergies,
          };
          return {
            ...c,
            selfReportedProfile: {
              ...c.selfReportedProfile,
              ...merged,
              managementMode: mode,
              confirmationStatus: 'NOT_REQUIRED',
              pendingDraft: null,
              revisionNote: null,
            },
          };
        }
        return {
          ...c,
          selfReportedProfile: {
            ...c.selfReportedProfile,
            managementMode: mode,
            confirmationStatus: 'CONFIRMED',
          },
        };
      })
    );
    showToast(
      mode === 'FULL_FAMILY_MANAGED'
        ? '已切換為「全權家屬代管模式」（免送本人確認）。'
        : '已切換為「須本人確認模式」。'
    );
  };

  const handleSelfConfirmAction = (
    careeId: string,
    action: 'APPROVE' | 'REQUEST_REVISION',
    revisionNote?: string
  ) => {
    const nowIso = new Date().toISOString();
    const target = carees.find((c) => c.careeId === careeId);
    const editorName = target?.selfReportedProfile.lastModifiedByName ?? '原修改家屬';

    setCarees((prev) =>
      prev.map((c) => {
        if (c.careeId !== careeId) return c;
        if (action === 'APPROVE') {
          const draft = c.selfReportedProfile.pendingDraft;
          return {
            ...c,
            selfReportedProfile: {
              ...c.selfReportedProfile,
              medicalHistory:
                draft?.medicalHistory ?? c.selfReportedProfile.medicalHistory,
              drugAllergies:
                draft?.drugAllergies ?? c.selfReportedProfile.drugAllergies,
              foodAllergies:
                draft?.foodAllergies ?? c.selfReportedProfile.foodAllergies,
              pendingDraft: null,
              confirmationStatus: 'CONFIRMED',
              confirmedBySelfAt: nowIso,
              revisionNote: null,
            },
          };
        }
        return {
          ...c,
          selfReportedProfile: {
            ...c.selfReportedProfile,
            confirmationStatus: 'REVISION_REQUESTED',
            revisionNote: revisionNote ?? '請家人協助再調整內容',
          },
        };
      })
    );

    if (action === 'APPROVE') {
      setNotifications((prev) => [
        {
          id: createEntityId('notif'),
          careeId,
          category: 'SELF_CONFIRMED',
          title: `${target?.nickname ?? '本人'}已確認自述基本資料無誤`,
          body: `由 ${editorName} 修改之自述病史與過敏史已獲本人同意並正式生效，同步給全體家庭成員。`,
          createdAt: nowIso,
          read: false,
          targetTab: 'activity',
        },
        ...prev,
      ]);
      showToast('本人已確認無誤！該待辦已移除並發布至「家人動態」。');
    } else {
      setNotifications((prev) => [
        {
          id: createEntityId('notif'),
          careeId,
          category: 'REVISION_REQUESTED',
          title: `${target?.nickname ?? '本人'}退回自述資料修改，請 ${editorName} 協助調整`,
          body: `本人回饋：${revisionNote ?? '請家人協助再確認內容'}（已於 ${editorName} 主畫面最上方顯示待處理提醒）`,
          createdAt: nowIso,
          read: false,
          targetTab: 'home',
        },
        ...prev,
      ]);
      showToast(`已退回給 ${editorName}，對方主畫面最上方將跳出待處理提醒。`);
    }
  };

  const handleAddObservation = (
    obs: Omit<DailyObservation, 'observationId'>
  ): string => {
    const newId = createEntityId('obs');
    setObservations((prev) => [{ ...obs, observationId: newId }, ...prev]);
    const target = carees.find((c) => c.careeId === obs.careeId);
    setNotifications((prev) => [
      {
        id: createEntityId('notif'),
        careeId: obs.careeId,
        category: 'DAILY_RECORD_ADDED',
        title: `${obs.authorName} 新增了${target?.nickname ?? ''}的${
          obs.inputType === 'VOICE_STT' ? '語音' : '文字'
        }日常紀錄`,
        body:
          obs.content.length > 120
            ? `${obs.content.slice(0, 120)}…`
            : obs.content,
        createdAt: obs.recordedAt || new Date().toISOString(),
        read: false,
        targetTab: 'records',
      },
      ...prev,
    ]);
    return newId;
  };

  const handleDeleteObservation = (observationId: string) => {
    setObservations((prev) =>
      prev.filter((o) => o.observationId !== observationId)
    );
    showToast('已從日常紀錄時間軸刪除該筆紀錄。');
  };

  const handleCreateVisit = (visit: VisitSchedule) => {
    setVisits((prev) => [visit, ...prev]);
    // Immediately focus the Home calendar on the newly added visit's month & date
    setHomeCalendarPickedDate(visit.scheduledDate);
    setHomeCalendarMonthCursor(parseYearMonth(visit.scheduledDate));
    const target = carees.find((c) => c.careeId === visit.careeId);
    setNotifications((prev) => [
      {
        id: createEntityId('notif'),
        careeId: visit.careeId,
        category: 'VISIT_REMINDER_24H',
        title: `已排入看診行程：${visit.hospitalName} ${visit.department}`,
        body: `${target?.nickname ?? ''} 預定 ${visit.scheduledDate.replaceAll(
          '-',
          '/'
        )} 看診（陪診人：${visit.assignedCompanionName}），系統已排程前 24 小時提醒。`,
        createdAt: new Date().toISOString(),
        read: false,
        targetTab: 'clinic-care',
        targetVisitId: visit.visitId,
        targetClinicSubTab: 'pre-visit',
      },
      ...prev,
    ]);
    showToast(`已新增 ${visit.scheduledDate.replaceAll('-', '/')} ${visit.hospitalName} 看診行程。`);
  };

  const handleUpdateVisit = (
    visitId: string,
    updater: (v: VisitSchedule) => VisitSchedule
  ) => {
    setVisits((prev) => prev.map((v) => (v.visitId === visitId ? updater(v) : v)));
  };

  const handleCancelVisit = (visitId: string) => {
    const currentVisits = visitsRef.current;
    const targetVisit = currentVisits.find((v) => v.visitId === visitId);
    if (!targetVisit || !canCancelVisit(targetVisit)) return;
    const remaining = currentVisits.filter((v) => v.visitId !== visitId);
    visitsRef.current = remaining;
    setVisits(remaining);

    if (selectedVisitId === visitId) {
      const nextForCaree = remaining.find((v) => v.careeId === targetVisit.careeId);
      setSelectedVisitId(nextForCaree?.visitId ?? null);
    }

    const targetCaree = carees.find((c) => c.careeId === targetVisit.careeId);
    const cleanedNotifications = notificationsRef.current.filter(
      (n) => n.targetVisitId !== visitId
    );
    const nextNotifications: FamilyNotification[] = [
      {
        id: createEntityId('notif'),
        careeId: targetVisit.careeId,
        category: 'VISIT_REMINDER_24H',
        title: `已取消看診行程：${targetVisit.hospitalName} ${targetVisit.department}`,
        body: `${currentUser.displayName} 已取消 ${targetCaree?.nickname ?? ''} 原訂 ${targetVisit.scheduledDate.replaceAll(
          '-',
          '/'
        )} 看診行程，並關閉前 24 小時提醒。`,
        createdAt: new Date().toISOString(),
        read: false,
        targetTab: 'activity',
      },
      ...cleanedNotifications,
    ];
    notificationsRef.current = nextNotifications;
    setNotifications(nextNotifications);
    showToast(
      `已取消 ${targetVisit.scheduledDate.replaceAll('-', '/')} ${targetVisit.hospitalName} 看診行程。`
    );
  };

  const handleDeleteVisit = (visitId: string) => {
    const currentVisits = visitsRef.current;
    const targetVisit = currentVisits.find((v) => v.visitId === visitId);
    if (!targetVisit) return;
    const targetCaree = carees.find((c) => c.careeId === targetVisit.careeId);
    const cleaned = removeVisitAndCleanReferences({
      visits: currentVisits,
      notifications: notificationsRef.current,
      visitId,
      careeNickname: targetCaree?.nickname ?? '',
      actorName: currentUser.displayName,
      createNotifId: () => createEntityId('notif'),
    });
    visitsRef.current = cleaned.visits;
    notificationsRef.current = cleaned.notifications;
    setVisits(cleaned.visits);
    setNotifications(cleaned.notifications);

    if (selectedVisitId === visitId) {
      setSelectedVisitId(null);
    }

    showToast(
      `已刪除 ${targetVisit.scheduledDate.replaceAll('-', '/')} ${targetVisit.hospitalName} ${targetVisit.department} 看診紀錄。`
    );
  };

  const handlePreVisitReady = (visit: VisitSchedule) => {
    const target = carees.find((c) => c.careeId === visit.careeId);
    setNotifications((prev) => [
      {
        id: createEntityId('notif'),
        careeId: visit.careeId,
        category: 'PRE_VISIT_READY',
        title: `${target?.nickname ?? ''} 行前就緒：${visit.hospitalName} ${visit.department}`,
        body: `${currentUser.displayName} 已完成 ${visit.scheduledDate.replaceAll(
          '-',
          '/'
        )} 診前準備與醫師提問清單（共 ${visit.doctorQuestions.length} 項），已更新為行前就緒狀態。`,
        createdAt: new Date().toISOString(),
        read: false,
        targetTab: 'clinic-care',
        targetVisitId: visit.visitId,
        targetClinicSubTab: 'visit-day',
      },
      ...prev,
    ]);
    showToast('已標記行前就緒！提問清單已同步儲存至看診頁。');
  };

  const handlePublishSummary = (
    visitId: string,
    summaryOverride?: VisitSchedule['postVisitSummary']
  ) => {
    const nowIso = new Date().toISOString();
    const visit = visitsRef.current.find((v) => v.visitId === visitId);
    const effectiveSummary = summaryOverride ?? visit?.postVisitSummary;
    if (!visit || !effectiveSummary) return;

    const publishedSummary = {
      ...effectiveSummary,
      publishStatus: 'PUBLISHED' as const,
      publishedAt: nowIso,
      publishedByName: currentUser.displayName,
    };

    setVisits((prev) =>
      prev.map((v) =>
        v.visitId === visitId
          ? {
              ...v,
              status: 'COMPLETED',
              postVisitSummary: publishedSummary,
            }
          : v
      )
    );

    const target = carees.find((c) => c.careeId === visit.careeId);
    const visitDateLabel = visit.scheduledDate.replaceAll('-', '/');
    setNotifications((prev) => [
      {
        id: createEntityId('notif'),
        careeId: visit.careeId,
        category: 'SUMMARY_PUBLISHED',
        title: `${visitDateLabel} 診後摘要已發布：${target?.nickname ?? ''}（${visit.hospitalName} ${visit.department}）`,
        body: `${currentUser.displayName} 已發布／更新結構化看診摘要：${
          publishedSummary.visitHighlights[0] ?? '點擊查看完整醫囑與回診資訊'
        }`,
        createdAt: nowIso,
        read: false,
        targetTab: 'home',
        targetVisitId: visitId,
        targetClinicSubTab: 'summaries',
        targetSubView: 'post',
      },
      ...prev,
    ]);
    showToast('已分享看診結果至「家人動態」，全家人都能立即查看！');
  };

  const handleFulfillRefill = (
    prescriptionId: string,
    refillSequence: 1 | 2 | 3,
    expectedVersion: number,
    actorName?: string,
    actorId?: string
  ):
    | { ok: true }
    | { ok: false; alreadyFulfilledBy: string; alreadyFulfilledAt: string } => {
    const lockKey = `${prescriptionId}:${refillSequence}`;
    const rx = prescriptionsRef.current.find(
      (p) => p.prescriptionId === prescriptionId
    );
    const period = rx?.refills.find((r) => r.refillSequence === refillSequence);
    if (!rx || !period) {
      return {
        ok: false,
        alreadyFulfilledBy: '系統',
        alreadyFulfilledAt: new Date().toISOString(),
      };
    }

    if (
      fulfillingRefillKeysRef.current.has(lockKey) ||
      period.version !== expectedVersion ||
      period.status === 'COMPLETED'
    ) {
      return {
        ok: false,
        alreadyFulfilledBy: period.fulfilledByDisplayName ?? '其他家庭成員',
        alreadyFulfilledAt: period.fulfilledAt ?? new Date().toISOString(),
      };
    }

    fulfillingRefillKeysRef.current.add(lockKey);
    const nowIso = new Date().toISOString();
    const whoName = actorName ?? currentUser.displayName;
    const whoId = actorId ?? currentUser.userId;
    const notification: FamilyNotification = {
      id: createEntityId('notif'),
      careeId: rx.careeId,
      category: 'REFILL_COMPLETED',
      title: `慢箋第 ${refillSequence} 次領藥已完成核銷`,
      body: `由 ${whoName} 標記完成「${rx.title}」，系統已移除提醒並停止本期催領通知。`,
      createdAt: nowIso,
      read: false,
      targetTab: 'home',
    };

    // 同步更新 Ref 防止同一 tick 連點重複核銷或版本跳 2 號
    prescriptionsRef.current = prescriptionsRef.current.map((item) => {
      if (item.prescriptionId !== prescriptionId) return item;
      return {
        ...item,
        refills: item.refills.map((r) =>
          r.refillSequence === refillSequence
            ? {
                ...r,
                status: 'COMPLETED',
                fulfilledByUserId: whoId,
                fulfilledByDisplayName: whoName,
                fulfilledAt: nowIso,
                remindersCancelled: true,
                version: r.version + 1,
              }
            : r
        ),
      };
    });

    setPrescriptions(prescriptionsRef.current);
    setNotifications((prev) => [notification, ...prev]);

    // 登入雲端帳號時同步呼叫原子 PATCH 端點，避免併發雙人同時標記領藥相互覆蓋
    if (cloudReadyRef.current && cloudRole !== 'PHARMACY_PARTNER' && !isOffline) {
      const reqEpoch = sessionEpochRef.current;
      void fetchWithTimeout(
        '/api/v1/family/state',
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            action: 'FULFILL_REFILL',
            prescriptionId,
            refillSequence,
            notification,
          }),
        },
        12_000
      )
        .then(async (res) => {
          if (sessionEpochRef.current !== reqEpoch) return;
          const data = (await res.json().catch(() => ({}))) as {
            saved?: boolean;
            conflict?: boolean;
            version?: number;
            updatedAt?: string;
            updatedByName?: string;
            state?: CloudFamilyStatePayload;
            error?: string;
          };
          if (res.status === 409 && data.state && data.version) {
            skipNextCloudSaveRef.current = true;
            cloudVersionRef.current = data.version;
            lastSavedCloudJsonRef.current = JSON.stringify(data.state);
            lastSavedCloudStateRef.current = data.state;
            setPrescriptions(data.state.prescriptions ?? []);
            setNotifications(data.state.notifications ?? []);
            showToast(data.error || '其他家人已完成此期領藥，已為您更新狀態。', 'apricot');
          } else if (res.ok && data.saved && data.version && data.state) {
            cloudVersionRef.current = data.version;
            lastSavedCloudJsonRef.current = JSON.stringify(data.state);
            lastSavedCloudStateRef.current = data.state;
            setCloudSession((prev) =>
              prev
                ? {
                    ...prev,
                    version: data.version!,
                    updatedAt: data.updatedAt ?? nowIso,
                    updatedByName: data.updatedByName ?? whoName,
                  }
                : prev
            );
          }
        })
        .catch(() => {
          // Offline/transient failure will be reconciled by debounced PUT
        })
        .finally(() => {
          fulfillingRefillKeysRef.current.delete(lockKey);
        });
    } else {
      window.setTimeout(() => {
        fulfillingRefillKeysRef.current.delete(lockKey);
      }, 300);
    }

    return { ok: true };
  };

  const handleSelectPrescriptionPharmacy = (
    prescriptionId: string,
    pharmacyId: string
  ) => {
    setPrescriptions((prev) =>
      prev.map((rx) =>
        rx.prescriptionId === prescriptionId
          ? { ...rx, selectedPharmacyId: pharmacyId }
          : rx
      )
    );
  };

  const handleQueueOffline = (item: {
    type: 'OBSERVATION' | 'PRE_VISIT_CONFIRM' | 'POST_VISIT_AUDIO';
    careeId: string;
    label: string;
    payload: Record<string, unknown>;
  }) => {
    const queueId = createEntityId('q');
    const rawAudio =
      typeof item.payload.audioBase64 === 'string'
        ? item.payload.audioBase64
        : '';
    const mimeType =
      typeof item.payload.mimeType === 'string'
        ? item.payload.mimeType
        : typeof item.payload.audioMimeType === 'string'
          ? item.payload.audioMimeType
          : 'audio/webm';

    const compactPayload = { ...item.payload };
    let audioBlobKey: string | undefined;
    if (rawAudio) {
      audioBlobKey = `audio-${queueId}`;
      delete compactPayload.audioBase64;
      void putOfflineAudio(audioBlobKey, { base64: rawAudio, mimeType });
    }

    setOfflineQueue((prev) => [
      ...prev,
      {
        queueId,
        createdAt: new Date().toISOString(),
        ownerUserId: cloudUserId ?? undefined,
        type: item.type,
        careeId: item.careeId,
        label: item.label,
        payload: compactPayload,
        ...(audioBlobKey ? { audioBlobKey } : {}),
        attempts: 0,
      },
    ]);
  };

  const handleResetDemo = () => {
    clearPersistedAppState();
    const seed = createSeedData();
    setCarees(seed.carees);
    setActiveCareeId(seed.carees[0].careeId);
    setObservations(seed.observations);
    setVisits(seed.visits);
    setPrescriptions(seed.prescriptions);
    setNotifications(seed.notifications);
    setClaimedCoupons(seed.claimedCoupons);
    setOfflineQueue([]);
    setCustomCaregivers([]);
    setCustomPersonas([]);
    setChecklistProgress({});
    setSimulatedWeakNet(false);
    setSimulatedToday(getTodayDateStr());
    setElderMode(false);
    setHomeCalendarExpanded(false);
    setHomeCalendarMonthCursor(null);
    setHomeCalendarPickedDate(null);
    setActivePersonaId(TEST_PERSONAS[0].personaId);
    setCurrentUserId(TEST_PERSONAS[0].linkedUserId);
    handleNavigateTab('home');
    setShowAppSettingsSheet(false);
    setSelfReportedEditorCareeId(null);
    showToast('已還原預設家庭資料。');
  };

  if (!hydrated || !authChecked) {
    return (
      <div className="h-[100dvh] flex flex-col items-center justify-center gap-3 bg-[#FFFBF7] text-sm font-bold text-[#2B2D42]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/app-icon.png"
          alt="好家在 CareCompanion"
          className="h-14 w-14 rounded-2xl object-cover shadow-md"
        />
        <span>正在載入好家在 CareCompanion...</span>
      </div>
    );
  }

  if (!cloudSession) {
    return (
      <CloudAuthGate
        themeMode={themeMode}
        onToggleThemeMode={toggleThemeMode}
        onAuthenticated={(bundle) => {
          applyCloudBundle(bundle);
          showToast(
            bundle.user.role === 'PHARMACY_PARTNER'
              ? `已登入合作藥局帳號「${bundle.user.displayName}」`
              : `已登入家庭帳號「${bundle.user.displayName}」`
          );
        }}
      />
    );
  }

  const editingCaree = selfReportedEditorCareeId
    ? reconciledCarees.find((c) => c.careeId === selfReportedEditorCareeId) ?? null
    : null;
  const managingCaree = managingCareeId
    ? reconciledCarees.find((c) => c.careeId === managingCareeId) ?? null
    : null;

  const sharedOverlaySheets = (
    <>
      <CloudAccountSheet
        open={showCloudAccountSheet}
        onClose={() => setShowCloudAccountSheet(false)}
        session={cloudSession}
        elderMode={elderMode}
        getCurrentDemoSnapshot={getCurrentDemoSnapshot}
        onAuthenticated={(bundle) => {
          applyCloudBundle(bundle);
          showToast(
            bundle.user.role === 'PHARMACY_PARTNER'
              ? `已登入合作藥局帳號「${bundle.user.displayName}」`
              : `已登入家庭帳號「${bundle.user.displayName}」`
          );
        }}
        onRefreshCloud={refreshCloudFamily}
        onLogout={handleLogoutCloud}
      />

        <AccessibleBottomSheet
        open={showAppSettingsSheet}
        title={isPharmacyPartner ? '顯示與帳號設定' : '設定'}
        subtitle={
          isPharmacyPartner
            ? '調整字級與管理帳號'
            : '調整字級、家人檔案與帳號'
        }
        onClose={() => setShowAppSettingsSheet(false)}
      >
        <div className="space-y-4">
          {/* 1. 顯示設定 */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-[#6B7280] px-1">顯示設定</p>
            <button
              type="button"
              onClick={() => setElderMode((v) => !v)}
              className={`w-full flex items-center justify-between px-4 min-h-[54px] rounded-2xl text-sm font-bold border transition-colors ${
                elderMode
                  ? 'border-[#2A9D8F] bg-[#EBF8F6] text-[#1F7A6F]'
                  : 'border-[#EFE6DD] bg-[#FFFFFF] text-[#2B2D42]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Accessibility className="h-5 w-5 text-[#2A9D8F] shrink-0" />
                <span>友善大字模式</span>
              </span>
              <span className="text-xs font-bold shrink-0">
                {elderMode ? '已開啟' : '關閉'}
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={themeMode === 'dark'}
              data-testid="settings-theme-toggle-btn"
              onClick={toggleThemeMode}
              className={`w-full flex items-center justify-between px-4 min-h-[54px] rounded-2xl text-sm font-bold border transition-colors ${
                themeMode === 'dark'
                  ? 'border-[#2A9D8F] bg-[#EBF8F6] text-[#1F7A6F]'
                  : 'border-[#EFE6DD] bg-[#FFFFFF] text-[#2B2D42]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                {themeMode === 'dark' ? (
                  <Moon className="h-5 w-5 text-[#2A9D8F] shrink-0" />
                ) : (
                  <Sun className="h-5 w-5 text-[#E07A38] shrink-0" />
                )}
                <span>外觀模式（深色／明亮）</span>
              </span>
              <span className="text-xs font-bold shrink-0">
                {themeMode === 'dark' ? '深色模式' : '明亮模式'}
              </span>
            </button>
          </div>

          {/* 2. 家人檔案管理（僅家庭端顯示） */}
          {!isPharmacyPartner && activeCaree && (
            <div className="space-y-2 pt-2 border-t border-[#EFE6DD]">
              <p className="text-xs font-bold text-[#6B7280] px-1">
                家人檔案管理（{activeCaree.nickname}）
              </p>
              <button
                type="button"
                onClick={() => {
                  setShowAppSettingsSheet(false);
                  setSelfReportedEditorCareeId(activeCaree.careeId);
                }}
                className="w-full flex items-center justify-between px-4 min-h-[54px] rounded-2xl text-sm font-bold border border-[#F6D5BE] bg-[#FFF4EC] text-[#C05621] hover:bg-[#FFEAD9] transition-colors text-left"
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <FileHeart className="h-5 w-5 text-[#E07A38] shrink-0" />
                  <span className="truncate">健康與過敏史</span>
                </span>
                <span className="text-xs font-bold shrink-0 text-[#C05621]">
                  編輯
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowAppSettingsSheet(false);
                  setManagingCareeId(activeCaree.careeId);
                }}
                className="w-full flex items-center justify-between px-4 min-h-[54px] rounded-2xl text-sm font-bold border border-[#BBE5DF] bg-[#EBF8F6] text-[#1F7A6F] hover:bg-[#DDF2EE] transition-colors text-left"
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <UserCog className="h-5 w-5 text-[#2A9D8F] shrink-0" />
                  <span className="truncate">管理成員與單人共用碼</span>
                </span>
                <span className="text-xs font-bold shrink-0 text-[#1F7A6F]">
                  管理
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowAppSettingsSheet(false);
                  setAddCareeInitialMode('create');
                  setShowAddCareeModal(true);
                }}
                className="w-full flex items-center justify-between px-4 min-h-[54px] rounded-2xl text-sm font-bold border border-[#EFE6DD] bg-[#FFFFFF] text-[#2B2D42] hover:bg-[#FFFBF7] transition-colors text-left"
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <Plus className="h-5 w-5 text-[#E07A38] shrink-0" />
                  <span className="truncate">新增家人檔案</span>
                </span>
                <span className="text-xs font-bold shrink-0 text-[#6B7280]">
                  新增
                </span>
              </button>
            </div>
          )}

          {/* 3. 帳號 */}
          <div className="space-y-2 pt-2 border-t border-[#EFE6DD]">
            <p className="text-xs font-bold text-[#6B7280] px-1">帳號</p>
            <AccessibleButton
              type="button"
              variant="blue"
              fullWidth
              elderMode={elderMode}
              onClick={() => {
                setShowAppSettingsSheet(false);
                setShowCloudAccountSheet(true);
              }}
            >
              <Cloud className="h-4 w-4 shrink-0" />
              <span>管理帳號與登出切換（{cloudSession.user.displayName}）</span>
            </AccessibleButton>
          </div>
        </div>
      </AccessibleBottomSheet>
    </>
  );

  // =========================================================================
  // B2B PARTNER PORTAL (Strictly Isolated Per-Pharmacy + Zero Patient Names)
  // =========================================================================
  if (isPharmacyPartner) {
    return (
      <Suspense
        fallback={
          <div className="h-[100dvh] flex items-center justify-center bg-[#FFFBF7] text-sm font-bold text-[#2B2D42]">
            正在載入合作藥局端…
          </div>
        }
      >
        <PharmacyPartnerPortal
          key={currentUser.linkedPharmacyId ?? 'ph-daan-01'}
          currentUser={currentUser}
          activePersona={activePersona}
          claimedCoupons={claimedCoupons}
          elderMode={elderMode}
          themeMode={themeMode}
          onToggleThemeMode={toggleThemeMode}
          onCouponRedeemed={(updated) => {
            setClaimedCoupons((prev) =>
              prev.map((c) =>
                c.couponCode === updated.couponCode
                  ? { ...updated, ownerUserId: c.ownerUserId }
                  : c
              )
            );
          }}
          onOpenPersonaSheet={() => setShowCloudAccountSheet(true)}
          onOpenSettingsSheet={() => setShowAppSettingsSheet(true)}
          onKnowledgeMutated={() => setKnowledgeRevision((n) => n + 1)}
        >
          {sharedOverlaySheets}
        </PharmacyPartnerPortal>
      </Suspense>
    );
  }

  // =========================================================================
  // CONSUMER FAMILY APP (Simplified 2-Button Header + 5 Bottom Tabs)
  // =========================================================================
  const currentCaree = activeCaree;
  const pendingLinkReqCount = visibleCarees.reduce((sum, c) => {
    const canApprove =
      c.type === 'CHILD'
        ? c.legalGuardianConsent?.guardianUserId === currentUser.userId ||
          c.createdByUserId === currentUser.userId
        : isSelfCareeProfile(c, currentUser) ||
          c.authorizedUserIds.includes(currentUser.userId);
    return sum + (canApprove ? (c.pendingLinkRequests?.length ?? 0) : 0);
  }, 0);
  const pendingReminderCount =
    pendingLinkReqCount +
    visibleCarees.filter(
      (c) =>
        (isSelfCareeProfile(c, currentUser) &&
          c.selfReportedProfile.managementMode === 'SELF_CONFIRM_REQUIRED' &&
          c.selfReportedProfile.confirmationStatus === 'PENDING_CONFIRMATION') ||
        (c.selfReportedProfile.confirmationStatus === 'REVISION_REQUESTED' &&
          (c.selfReportedProfile.lastModifiedByUserId === currentUser.userId ||
            currentUser.role === 'PRIMARY_CAREGIVER'))
    ).length;

  const unreadActivityCount = countUnreadFamilyNotifications(
    visibleNotifications,
    currentCaree?.careeId
  );

  const normalizedMainTab: 'home' | 'records' | 'activity' | 'prescriptions' =
    activeTab === 'records'
      ? 'records'
      : activeTab === 'activity'
        ? 'activity'
        : activeTab === 'prescriptions'
          ? 'prescriptions'
          : 'home';

  const activeHomeVisit =
    currentCaree && selectedVisitId
      ? visits.find(
          (v) =>
            v.visitId === selectedVisitId && v.careeId === currentCaree.careeId
        ) ?? null
      : null;

  return (
    <div
      className={`fixed inset-0 h-[100dvh] w-full bg-[#F5EDE4] xl:py-4 xl:px-4 flex items-center justify-center overflow-hidden ${
        elderMode ? 'elder-mode' : ''
      }`}
    >
      {/* Responsive App Shell: Full-bleed Mobile (<768px) + Full-bleed Tablet (768px–1279px) + Framed Desktop (>=1280px) */}
      <div className="relative w-full h-full xl:max-w-[1160px] xl:h-[calc(100dvh-2rem)] xl:max-h-[920px] xl:rounded-[28px] xl:border xl:border-[#EFE6DD] xl:shadow-[0_20px_56px_rgba(43,45,66,0.12)] flex flex-col overflow-hidden bg-[#FFFBF7] text-[#2B2D42]">
        {/* 1. Minimal Single-Row Top Bar: Brand App Icon + Caree Picker + Elder Mode Toggle + Subtle Demo Role Switch Icon */}
        <header className="shrink-0 z-30 bg-[#FFFFFF]/95 backdrop-blur-sm border-b border-[#EFE6DD]">
          <div className="max-w-5xl mx-auto px-2.5 sm:px-4 md:px-6 py-2 flex items-center justify-between gap-1.5 sm:gap-2.5">
            {/* Brand App Icon (32x32 rounded square) */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/app-icon.png"
              alt="好家在 CareCompanion"
              className="h-8 w-8 rounded-xl object-cover shadow-xs shrink-0"
            />

            {/* Button 1: 正在照護：[被照護者姓名] ▾ */}
            <button
              type="button"
              onClick={() => setShowCareePickerSheet(true)}
              aria-haspopup="dialog"
              aria-expanded={showCareePickerSheet}
              aria-label={`正在照護：${currentCaree ? currentCaree.nickname : '尚未建立'}，點擊切換或管理被照護者`}
              className="flex-1 min-w-0 inline-flex items-center justify-between gap-1 rounded-xl bg-[#FFF4EC] hover:bg-[#FFEAD9] active:scale-[0.99] px-2.5 sm:px-3.5 min-h-[44px] text-left transition-all border border-[#F6D5BE]/70"
            >
              <span className="min-w-0 flex-1 truncate text-sm sm:text-base font-bold text-[#2B2D42] header-single-line">
                <span className="hidden sm:inline">正在照護：</span>
                {currentCaree ? currentCaree.nickname : '尚未建立'}
              </span>
              <ChevronDown
                className="h-4 w-4 text-[#E07A38] shrink-0"
                aria-hidden="true"
              />
            </button>

            {/* Button 2: 大字模式開關 */}
            <button
              type="button"
              role="switch"
              aria-checked={elderMode}
              onClick={() => setElderMode((v) => !v)}
              aria-label={elderMode ? '關閉高齡大字模式' : '開啟高齡大字模式'}
              className={`inline-flex items-center justify-center gap-1 rounded-xl px-2.5 sm:px-3.5 min-h-[44px] text-sm font-bold shrink-0 whitespace-nowrap transition-all active:scale-[0.98] header-single-line ${
                elderMode
                  ? 'bg-[#2A9D8F] text-white'
                  : 'bg-[#F5EDE4] text-[#2B2D42] hover:bg-[#ECE0D3]'
              }`}
            >
              <Accessibility className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">{elderMode ? '大字開' : '大字'}</span>
              <span className="hidden sm:inline">
                {elderMode ? '大字：開' : '大字模式'}
              </span>
            </button>

            {/* Button 2.2: 深色／明亮模式切換（手機版收納於設定頁，避免 360px 大字模式擠出設定鈕） */}
            <button
              type="button"
              data-testid="header-theme-toggle-btn"
              onClick={toggleThemeMode}
              aria-label={themeMode === 'dark' ? '切換為明亮模式' : '切換為深色模式'}
              title={themeMode === 'dark' ? '切換為明亮模式' : '切換為深色模式'}
              className={`hidden sm:inline-flex items-center justify-center rounded-xl min-h-[44px] min-w-[44px] shrink-0 transition-colors active:scale-95 ${
                themeMode === 'dark'
                  ? 'bg-[#2A9D8F]/20 text-[#5CD6C8]'
                  : 'text-[#6B7280] hover:text-[#2B2D42] hover:bg-[#F5EDE4]'
              }`}
            >
              {themeMode === 'dark' ? (
                <Sun className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Moon className="h-5 w-5" aria-hidden="true" />
              )}
            </button>

            {/* Button 2.5: 家庭雲端帳號同步按鈕（手機版收納於設定頁） */}
            <button
              type="button"
              data-testid="header-cloud-account-btn"
              onClick={() => setShowCloudAccountSheet(true)}
              aria-label={
                cloudSession
                  ? `管理雲端帳號：${cloudSession.user.displayName}`
                  : '登入家庭帳號啟用雲端同步'
              }
              title={
                cloudSession
                  ? `雲端帳號：${cloudSession.user.displayName}`
                  : '點擊登入家庭帳號啟用雲端同步'
              }
              className={`hidden sm:inline-flex items-center justify-center rounded-xl min-h-[44px] min-w-[44px] shrink-0 transition-colors active:scale-95 ${
                cloudSession
                  ? 'bg-[#EBF8F6] text-[#1F7A6F] border border-[#BBE5DF]'
                  : 'text-[#6B7280] hover:text-[#2B2D42] hover:bg-[#F5EDE4]'
              }`}
            >
              <Cloud className="h-5 w-5" aria-hidden="true" />
            </button>

            {/* Button 3: 功能設定與個人資料 */}
            <button
              type="button"
              data-testid="header-demo-role-btn"
              onClick={() => setShowAppSettingsSheet(true)}
              aria-label="開啟功能設定"
              title="功能設定"
              className="inline-flex items-center justify-center rounded-xl text-[#6B7280] hover:text-[#2B2D42] hover:bg-[#F5EDE4] min-h-[44px] min-w-[44px] shrink-0 transition-colors active:scale-95"
            >
              <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* 3. Scrollable App Canvas */}
        <main
          ref={mainScrollRef}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain scroll-auto"
        >
          <div
            className={`max-w-5xl mx-auto px-3.5 sm:px-5 md:px-6 py-4 md:py-6 space-y-5 ${
              activeTab === 'prescriptions' &&
              prescriptionsSubTab === 'pharmacies'
                ? 'pb-28 md:pb-28'
                : 'pb-24 md:pb-24'
            }`}
          >
            {/* Offline Queue Banner */}
            {(isOffline || offlineQueue.length > 0) && (
              <div className="rounded-2xl border border-[#F6D5BE] bg-[#FFF4EC] px-3.5 py-2.5 text-xs text-[#C05621] flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <WifiOff className="h-4 w-4 text-[#E07A38] shrink-0" />
                  <span>
                    {isOffline
                      ? `弱網離線中（本機暫存 ${offlineQueue.length} 筆）`
                      : `待同步 ${offlineQueue.length} 筆本機暫存`}
                  </span>
                </span>
                <div className="flex items-center gap-2.5">
                  {simulatedWeakNet && (
                    <button
                      type="button"
                      onClick={() => setSimulatedWeakNet(false)}
                      className="min-h-[44px] px-2 font-bold text-[#1F7A6F] underline"
                    >
                      恢復網路
                    </button>
                  )}
                  {!isOffline && offlineQueue.length > 0 && (
                    <button
                      type="button"
                      disabled={syncingQueue}
                      onClick={() => void flushOfflineQueue(true)}
                      className="inline-flex items-center gap-1 min-h-[44px] px-2 font-bold text-[#1F7A6F] underline disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          syncingQueue ? 'animate-spin' : ''
                        }`}
                      />
                      <span>{syncingQueue ? '同步中...' : '立即同步'}</span>
                    </button>
                  )}
                  {offlineQueue.some((i) => i.failedPermanent) && (
                    <button
                      type="button"
                      onClick={() => {
                        offlineQueue
                          .filter((i) => i.failedPermanent && i.audioBlobKey)
                          .forEach((i) => void deleteOfflineAudio(i.audioBlobKey!));
                        setOfflineQueue((prev) =>
                          prev.filter((i) => !i.failedPermanent)
                        );
                      }}
                      className="min-h-[44px] px-2 font-bold text-[#C53030] underline"
                    >
                      清除失敗項
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Cloud Sync Error Banner */}
            {cloudSyncError && (
              <div
                role="alert"
                className="rounded-2xl border border-[#F5C6C6] bg-[#FDF2F2] px-3.5 py-2 text-xs text-[#C53030] flex flex-wrap items-center justify-between gap-2"
              >
                <span className="font-semibold leading-relaxed">
                  {cloudSyncError}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setCloudSyncError(null);
                      void flushCloudStateSave();
                    }}
                    className="min-h-[44px] px-2.5 font-extrabold text-[#1F7A6F] underline"
                  >
                    重試儲存
                  </button>
                  <button
                    type="button"
                    onClick={() => setCloudSyncError(null)}
                    className="min-h-[44px] px-2 font-bold text-[#C53030] underline"
                  >
                    關閉
                  </button>
                </div>
              </div>
            )}

            {/* Main Animated Tab Content OR Empty Caree State */}
            {!currentCaree ? (
              <AccessibleCard className="p-6 md:p-8 text-center space-y-4">
                <div className="mx-auto h-14 w-14 rounded-2xl bg-[#FFF4EC] border border-[#F6D5BE] flex items-center justify-center">
                  <Users className="h-7 w-7 text-[#E07A38]" />
                </div>
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h1 className="text-lg font-extrabold text-[#2B2D42]">
                    尚未建立或追蹤任何健康檔案
                  </h1>
                  <p className="text-xs sm:text-sm text-[#6B7280] leading-relaxed">
                    您可以立即建立「我自己（本人）」、成年家人或未成年兒童的健康檔案，或透過「輸入單人共用碼」串連既有的家人紀錄。
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5 justify-center max-w-md mx-auto pt-1">
                  <AccessibleButton
                    type="button"
                    variant="orange"
                    elderMode={elderMode}
                    className="flex-1"
                    onClick={() => {
                      setAddCareeInitialMode('create');
                      setShowAddCareeModal(true);
                    }}
                  >
                    <UserPlus className="h-4 w-4" />
                    <span>建立本人／家人檔案</span>
                  </AccessibleButton>
                  <AccessibleButton
                    type="button"
                    variant="blue"
                    elderMode={elderMode}
                    className="flex-1"
                    onClick={() => {
                      setAddCareeInitialMode('link');
                      setShowAddCareeModal(true);
                    }}
                  >
                    <KeyRound className="h-4 w-4" />
                    <span>輸入共用碼串連</span>
                  </AccessibleButton>
                </div>
              </AccessibleCard>
            ) : (
              <AnimatePresence mode="wait" onExitComplete={resetMainScrollTop}>
                <motion.div
                  key={`${normalizedMainTab}-${currentCaree.careeId}-${activeHomeVisit?.visitId ?? 'hub'}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                >
                  {normalizedMainTab === 'home' &&
                    (activeHomeVisit ? (
                      <VisitsTab
                        key={`${activeHomeVisit.visitId}-${visitPreVisitJumpId === activeHomeVisit.visitId ? 'pre' : 'main'}`}
                        activeCaree={currentCaree}
                        currentUser={currentUser}
                        caregivers={allCaregivers.filter(
                          (c) => c.role !== 'PHARMACY_PARTNER'
                        )}
                        observations={observations}
                        visits={visits}
                        selectedVisitId={activeHomeVisit.visitId}
                        initialPreVisitExpanded={
                          visitPreVisitJumpId === activeHomeVisit.visitId
                        }
                        onBackToHome={() => {
                          setVisitPreVisitJumpId(null);
                          setSelectedVisitId(null);
                        }}
                        todayDate={simulatedToday}
                        isOffline={isOffline}
                        elderMode={elderMode}
                        onSelectVisit={setSelectedVisitId}
                        onCreateVisit={handleCreateVisit}
                        onUpdateVisit={handleUpdateVisit}
                        onCancelVisit={handleCancelVisit}
                        onDeleteVisit={handleDeleteVisit}
                        onPreVisitReady={handlePreVisitReady}
                        onPublishSummary={handlePublishSummary}
                        onOpenSelfReportedEditor={(careeId) =>
                          setSelfReportedEditorCareeId(careeId)
                        }
                        onQueueOffline={handleQueueOffline}
                      />
                    ) : (
                      <HomeHubTab
                        activeCaree={currentCaree}
                        visibleCarees={visibleCarees}
                        currentUser={currentUser}
                        visits={visits}
                        prescriptions={prescriptions}
                        todayDate={simulatedToday}
                        elderMode={elderMode}
                        onOpenPharmacyTab={(careeId) => {
                          setActiveCareeId(careeId);
                          setPrescriptionsSubTab('pharmacies');
                          handleNavigateTab('prescriptions');
                        }}
                        onOpenVoiceDailyRecord={() => {
                          setRecordsSubTab('helper');
                          handleNavigateTab('records');
                        }}
                        onOpenVisit={(careeId, visitId) => {
                          setActiveCareeId(careeId);
                          setSelectedVisitId(visitId);
                          setActiveTab('home');
                          setPharmacyHelperOpen(false);
                        }}
                        onOpenAddVisit={(dateStr) =>
                          setHomeAddVisitDate(dateStr)
                        }
                        onDeleteVisit={handleDeleteVisit}
                        calendarExpanded={homeCalendarExpanded}
                        onChangeCalendarExpanded={setHomeCalendarExpanded}
                        calendarMonthCursor={homeCalendarMonthCursor}
                        onChangeCalendarMonthCursor={setHomeCalendarMonthCursor}
                        calendarPickedDate={homeCalendarPickedDate}
                        onChangeCalendarPickedDate={setHomeCalendarPickedDate}
                        onAddPrescription={(rx) =>
                          setPrescriptions((prev) => [rx, ...prev])
                        }
                        onOpenSelfReportedEditor={(careeId) => {
                          setActiveCareeId(careeId);
                          setSelfReportedEditorCareeId(careeId);
                        }}
                        onSelfConfirmAction={handleSelfConfirmAction}
                        onRespondCareeLinkRequest={handleRespondCareeLinkRequest}
                        onFulfillRefill={handleFulfillRefill}
                      />
                    ))}

                  {normalizedMainTab === 'records' && (
                    <DailyRecordsTimelineView
                      activeCaree={currentCaree}
                      currentUser={currentUser}
                      observations={observations}
                      visits={visits}
                      todayDate={simulatedToday}
                      isOffline={isOffline}
                      elderMode={elderMode}
                      subTab={recordsSubTab}
                      onChangeSubTab={setRecordsSubTab}
                      onAddObservation={handleAddObservation}
                      onDeleteObservation={handleDeleteObservation}
                      onQueueOffline={handleQueueOffline}
                    />
                  )}

                  {normalizedMainTab === 'activity' && (
                    <FamilyActivityTab
                      activeCaree={currentCaree}
                      notifications={visibleNotifications}
                      elderMode={elderMode}
                      onMarkRead={handleMarkNotificationRead}
                      onMarkAllRead={handleMarkAllNotificationsRead}
                      onNavigateRecord={({ careeId, tab, visitId, clinicSubTab }) => {
                        setActiveCareeId(careeId);
                        if (visitId) {
                          const exists = visitsRef.current.some(
                            (v) => v.visitId === visitId && v.careeId === careeId
                          );
                          if (!exists) {
                            showToast('該筆看診紀錄可能已取消或刪除。', 'apricot');
                            return;
                          }
                          setVisitPreVisitJumpId(
                            clinicSubTab === 'pre-visit' || clinicSubTab === 'visit-day'
                              ? visitId
                              : null
                          );
                          setSelectedVisitId(visitId);
                          setActiveTab('home');
                          setPharmacyHelperOpen(false);
                          return;
                        }
                        if (tab === 'activity') {
                          setActiveTab('activity');
                          setPharmacyHelperOpen(false);
                          return;
                        }
                        if (tab === 'records') {
                          setRecordsSubTab('timeline');
                          handleNavigateTab('records');
                          return;
                        }
                        if (tab === 'prescriptions') {
                          setPrescriptionsSubTab('pharmacies');
                          handleNavigateTab('prescriptions');
                          return;
                        }
                        handleNavigateTab('home');
                      }}
                    />
                  )}

                  {normalizedMainTab === 'prescriptions' && (
                    <PrescriptionsTab
                      activeCaree={currentCaree}
                      prescriptions={prescriptions}
                      claimedCoupons={userScopedCoupons}
                      knowledgeRevision={knowledgeRevision}
                      todayDate={simulatedToday}
                      elderMode={elderMode}
                      subTab={prescriptionsSubTab}
                      onChangeSubTab={(nextSub) => {
                        setPrescriptionsSubTab(nextSub);
                        if (nextSub !== 'pharmacies') {
                          setPharmacyHelperOpen(false);
                        }
                      }}
                      onOpenPharmacyHelper={() => setPharmacyHelperOpen(true)}
                      onSelectPrescriptionPharmacy={
                        handleSelectPrescriptionPharmacy
                      }
                      onJumpToHome={() => handleNavigateTab('home')}
                      onCouponClaimed={(attr) => {
                        const scopedAttr: ClaimedAttribution = {
                          ...attr,
                          ownerUserId: currentUser.userId,
                        };
                        setClaimedCoupons((prev) => {
                          const exists = prev.some(
                            (item) =>
                              item.ownerUserId === currentUser.userId &&
                              item.pharmacyId === scopedAttr.pharmacyId
                          );
                          return exists ? prev : [scopedAttr, ...prev];
                        });
                        showToast(
                          '已領取優惠券，已存入「已存優惠券」！'
                        );
                      }}
                      onCouponsClaimedBatch={(attrs) => {
                        setClaimedCoupons((prev) => {
                          const existingPharmacyIds = new Set(
                            prev
                              .filter((item) => item.ownerUserId === currentUser.userId)
                              .map((item) => item.pharmacyId)
                          );
                          const toAdd: ClaimedAttribution[] = [];
                          for (const attr of attrs) {
                            if (!existingPharmacyIds.has(attr.pharmacyId)) {
                              existingPharmacyIds.add(attr.pharmacyId);
                              toAdd.push({
                                ...attr,
                                ownerUserId: currentUser.userId,
                              });
                            }
                          }
                          return toAdd.length > 0 ? [...toAdd, ...prev] : prev;
                        });
                        showToast(
                          `已一鍵領取 ${attrs.length} 張優惠券，全數存入「已存優惠券」！`
                        );
                      }}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </div>
        </main>

        {/* 3.5 Fixed Floating Toast above BottomTabBar (never hidden by scroll) */}
        {toast && (
          <div
            role={toast.tone === 'rose' ? 'alert' : 'status'}
            aria-live="polite"
            className={`absolute bottom-[86px] md:bottom-[94px] left-3 right-3 sm:left-auto sm:right-5 sm:max-w-md z-50 rounded-2xl border px-3.5 py-2 text-xs sm:text-sm font-semibold shadow-lg flex items-center justify-between gap-2 ${
              toast.tone === 'rose'
                ? 'border-[#F5C6C6] bg-[#FDF2F2] text-[#C53030]'
                : toast.tone === 'apricot'
                  ? 'border-[#F6D5BE] bg-[#FFF4EC] text-[#C05621]'
                  : 'border-[#BBE5DF] bg-[#EBF8F6] text-[#1F7A6F]'
            }`}
          >
            <span className="leading-relaxed min-w-0 break-words">
              {toast.message}
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="min-h-[44px] px-2 text-xs font-extrabold hover:underline shrink-0"
            >
              關閉
            </button>
          </div>
        )}

        {/* 4. Simplified 4-Tab Bottom Navigation Bar */}
        <BottomTabBar
          activeTab={normalizedMainTab}
          elderMode={elderMode}
          reminderBadgeCount={pendingReminderCount}
          activityBadgeCount={unreadActivityCount}
          onSelectTab={handleNavigateTab}
        />

        {/* 5. 藥局小幫手僅於「慢箋/藥局」→「鄰近健保藥局」（顯示模擬 Google 地圖）時出現 */}
        {activeTab === 'prescriptions' &&
          prescriptionsSubTab === 'pharmacies' &&
          currentCaree && (
            <FloatingPharmacyHelper
              open={pharmacyHelperOpen}
              onOpenChange={setPharmacyHelperOpen}
              district={
                currentCaree.generalDemographics.district || '台北市大安區'
              }
              elderMode={elderMode}
            />
          )}

        {/* 5B. Active Caree Switcher & Caree Actions Sheet (Triggered by top header "正在照護：姓名 ▾") */}
        <AccessibleBottomSheet
          open={showCareePickerSheet}
          title="選擇照護的家人"
          onClose={() => setShowCareePickerSheet(false)}
        >
          <div className="space-y-4">
            <div className="space-y-3">
              {visibleCarees.map((c) => {
                const isSelected = c.careeId === currentCaree?.careeId;
                const isSelfProfile = isSelfCareeProfile(c, currentUser);
                const pendingSelf =
                  c.selfReportedProfile.managementMode ===
                    'SELF_CONFIRM_REQUIRED' &&
                  c.selfReportedProfile.confirmationStatus ===
                    'PENDING_CONFIRMATION';
                const careeUnreadCount = countUnreadFamilyNotifications(
                  visibleNotifications,
                  c.careeId
                );
                const roleLabel = isSelfProfile
                  ? '本人'
                  : c.isSeniorTagged
                    ? '長者'
                    : c.type === 'CHILD'
                      ? '兒童'
                      : '成年人';
                return (
                  <button
                    key={c.careeId}
                    type="button"
                    onClick={() => {
                      setActiveCareeId(c.careeId);
                      setSelectedVisitId(null);
                      setShowCareePickerSheet(false);
                    }}
                    className={`w-full min-h-[56px] rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors ${
                      isSelected
                        ? 'border-[#2A9D8F] bg-[#EBF8F6] text-[#2B2D42]'
                        : 'border-[#EFE6DD] bg-[#FFFFFF] text-[#2B2D42] hover:bg-[#FFFBF7]'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-base font-extrabold break-words whitespace-normal leading-snug flex flex-wrap items-center gap-2">
                        <span>
                          {c.nickname}
                          <span className="ml-2 text-xs font-semibold text-[#6B7280]">
                            {roleLabel}
                          </span>
                        </span>
                        {careeUnreadCount > 0 && (
                          <span className="rounded-full bg-[#E07A38] text-white text-xs font-bold px-2 py-0.5 tabular-nums">
                            {careeUnreadCount} 則未讀
                          </span>
                        )}
                      </p>
                      {pendingSelf && (
                        <p className="text-xs font-bold text-[#E07A38] break-words whitespace-normal">
                          有待本人確認的自述病史修改
                        </p>
                      )}
                    </div>
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#1F7A6F] shrink-0">
                        <Check className="h-5 w-5" />
                        <span>目前照護中</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="pt-4 border-t border-[#EFE6DD] space-y-3">
              <AccessibleButton
                type="button"
                variant="orange"
                fullWidth
                elderMode={elderMode}
                data-testid="caree-sheet-add-family-btn"
                onClick={() => {
                  setShowCareePickerSheet(false);
                  setAddCareeInitialMode('create');
                  setShowAddCareeModal(true);
                }}
              >
                <Plus className="h-4 w-4 shrink-0" />
                <span>新增家人</span>
              </AccessibleButton>

              {currentCaree && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <AccessibleButton
                    type="button"
                    variant="secondary"
                    fullWidth
                    elderMode={elderMode}
                    data-testid="caree-sheet-edit-health-btn"
                    onClick={() => {
                      setShowCareePickerSheet(false);
                      setSelfReportedEditorCareeId(currentCaree.careeId);
                    }}
                  >
                    <FileHeart className="h-4 w-4 text-[#E07A38] shrink-0" />
                    <span>健康與過敏史</span>
                  </AccessibleButton>

                  <AccessibleButton
                    type="button"
                    variant="secondary"
                    fullWidth
                    elderMode={elderMode}
                    data-testid="caree-sheet-invite-family-btn"
                    onClick={() => {
                      setShowCareePickerSheet(false);
                      setManagingCareeId(currentCaree.careeId);
                    }}
                  >
                    <UserCog className="h-4 w-4 text-[#2A9D8F] shrink-0" />
                    <span>管理成員與單人共用碼</span>
                  </AccessibleButton>
                </div>
              )}

              <div className="pt-1">
                <button
                  type="button"
                  data-testid="caree-sheet-switch-account-btn"
                  onClick={() => {
                    setShowCareePickerSheet(false);
                    setShowCloudAccountSheet(true);
                  }}
                  className="w-full min-h-[44px] flex items-center justify-center gap-1.5 text-sm font-semibold text-[#6B7280] hover:text-[#2B2D42] underline underline-offset-4 transition-colors"
                >
                  <Users className="h-4 w-4 text-[#E07A38] shrink-0" />
                  <span>切換帳號（目前：{cloudSession.user.displayName}）</span>
                </button>
              </div>
            </div>
          </div>
        </AccessibleBottomSheet>

        {/* 6. Self-Reported Medical History & Allergies Editor Sheet */}
        {editingCaree && (
          <SelfReportedEditorSheet
            key={editingCaree.careeId}
            open={Boolean(editingCaree)}
            onClose={() => setSelfReportedEditorCareeId(null)}
            caree={editingCaree}
            currentUser={currentUser}
            elderMode={elderMode}
            onSaveSelfReported={handleUpdateSelfReported}
            onChangeManagementMode={handleChangeManagementMode}
          />
        )}

        {/* 8. Caree Management Sheet (Invite Code + Cancel/Unlink Caree) */}
        <CareeManagementSheet
          key={managingCaree?.careeId ?? 'none'}
          open={Boolean(managingCaree)}
          caree={managingCaree}
          currentUser={currentUser}
          allCaregivers={allCaregivers}
          todayDate={simulatedToday}
          elderMode={elderMode}
          onClose={() => setManagingCareeId(null)}
          onUnlinkCaree={handleUnlinkCaree}
        />

        {/* 9. Shared Overlays (Persona Switcher + Settings Sheet) */}
        {sharedOverlaySheets}

        {/* 10. Add or Link Caree Bottom Sheet (Self + Adult + Child + Duplicate Identity Detection) */}
        <AddOrLinkCareeSheet
          key={`${showAddCareeModal}-${addCareeInitialMode}-${currentUser.userId}`}
          open={showAddCareeModal}
          initialMode={addCareeInitialMode}
          allCarees={reconciledCarees}
          allCaregivers={allCaregivers}
          currentUser={currentUser}
          todayDate={simulatedToday}
          elderMode={elderMode}
          onClose={() => setShowAddCareeModal(false)}
          onCreateNewCaree={handleCreateNewCaree}
          onLinkCareeByCode={handleLinkCareeByCode}
          onRequestCareeLink={handleRequestCareeLink}
          onSwitchToCaree={(careeId) => {
            setActiveCareeId(careeId);
            setSelectedVisitId(null);
          }}
        />

        {/* 11. Add Visit Schedule Modal for Home Family Care Calendar */}
        {currentCaree && (
          <AddVisitScheduleModal
            key={`home-add-${currentCaree.careeId}-${homeAddVisitDate ?? 'closed'}`}
            open={Boolean(homeAddVisitDate)}
            initialDate={homeAddVisitDate ?? simulatedToday}
            activeCaree={currentCaree}
            currentUser={currentUser}
            caregivers={allCaregivers.filter(
              (c) => c.role !== 'PHARMACY_PARTNER'
            )}
            allVisits={visits}
            todayDate={simulatedToday}
            elderMode={elderMode}
            onClose={() => setHomeAddVisitDate(null)}
            onCreateVisit={handleCreateVisit}
          />
        )}
      </div>
    </div>
  );
}
