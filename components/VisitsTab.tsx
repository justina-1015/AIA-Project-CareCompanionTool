'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Edit3,
  KeyRound,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Send,
  Sparkles,
  Trash2,
  WifiOff,
} from 'lucide-react';
import VoiceRecorderControl, {
  type RecordedAudioPayload,
  type TranscribedAudioResult,
} from './VoiceRecorderControl';
import {
  AccessibleAlert,
  AccessibleBottomSheet,
  AccessibleButton,
  AccessibleCard,
} from './ui/AccessiblePrimitives';
import {
  addDays,
  createEntityId,
  formatDateTimeTw,
  formatTimeSlotLabel,
  getTodayDateStr,
} from '@/lib/nhi-calculator';
import {
  canCancelVisit,
  getVisitTrafficLight,
  TRAFFIC_LIGHT_META,
} from '@/lib/calendar-utils';
import { buildAllergyInlineSummary } from '@/lib/home-utils';
import { DEFAULT_GUIDED_PROMPTS } from '@/lib/seed-data';
import { compressImageForUpload } from '@/lib/image-compress';
import { fetchWithTimeout, isAbortOrTimeoutError } from '@/lib/fetch-utils';
import {
  AI_DISCLAIMER,
  NO_API_KEY_MESSAGE,
  type Caree,
  type CaregiverMember,
  type ClinicSubTab,
  type DailyObservation,
  type DoctorQuestion,
  type GuidedPromptKey,
  type PostVisitSummary,
  type VisitSchedule,
} from '@/lib/types';

const ACTIVE_GUIDED_PROMPT_KEYS = new Set<GuidedPromptKey>([
  'PATIENT_MAIN_DISCOMFORT',
  'FAMILY_CONCERNS',
  'MUST_ASK_QUESTIONS',
]);

interface VisitsTabProps {
  activeCaree: Caree;
  currentUser: CaregiverMember;
  caregivers: CaregiverMember[];
  observations: DailyObservation[];
  visits: VisitSchedule[];
  selectedVisitId: string | null;
  initialPreVisitExpanded?: boolean;
  viewMode?: 'calendar' | 'detail';
  onChangeViewMode?: (view: 'calendar' | 'detail') => void;
  mode?: ClinicSubTab;
  onChangeMode?: (mode: ClinicSubTab) => void;
  onBackToHome: () => void;
  todayDate: string;
  isOffline: boolean;
  elderMode: boolean;
  onSelectVisit: (visitId: string) => void;
  onCreateVisit: (visit: VisitSchedule) => void;
  onUpdateVisit: (
    visitId: string,
    updater: (v: VisitSchedule) => VisitSchedule
  ) => void;
  onCancelVisit: (visitId: string) => void;
  onDeleteVisit?: (visitId: string) => void;
  onPreVisitReady: (visit: VisitSchedule) => void;
  onPublishSummary: (visitId: string, summaryOverride?: PostVisitSummary) => void;
  onOpenSelfReportedEditor?: (careeId: string) => void;
  onQueueOffline: (item: {
    type: 'PRE_VISIT_CONFIRM' | 'POST_VISIT_AUDIO';
    careeId: string;
    label: string;
    payload: Record<string, unknown>;
  }) => void;
}

/**
 * 第二階段 UX 反轉設計：
 * 點進任一門診預設直達單頁核心閉環：
 * 「1. 語音／文字紀錄看診重點 → 2. AI 整理重點與回診日 → 3. 一鍵發布分享給家人」
 * 原本的「診前準備引導與 AI 提問」預設收合於下方折疊區，有需要再點開即可。
 */
export default function VisitsTab({
  activeCaree,
  currentUser,
  observations,
  visits,
  selectedVisitId,
  initialPreVisitExpanded = false,
  onBackToHome,
  todayDate,
  isOffline,
  elderMode,
  onSelectVisit,
  onCreateVisit,
  onUpdateVisit,
  onCancelVisit,
  onDeleteVisit,
  onPreVisitReady,
  onPublishSummary,
  onOpenSelfReportedEditor,
  onQueueOffline,
}: VisitsTabProps) {
  const effectiveToday = todayDate || getTodayDateStr();
  const careeVisits = visits
    .filter((v) => v.careeId === activeCaree.careeId)
    .sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate));

  const activeVisit =
    careeVisits.find((v) => v.visitId === selectedVisitId) ??
    careeVisits.find((v) => v.status !== 'COMPLETED') ??
    careeVisits[0] ??
    null;

  // Collapsible sections (COLLAPSED BY DEFAULT to keep Start Recording above the fold)
  const [preVisitExpanded, setPreVisitExpanded] = useState(
    initialPreVisitExpanded
  );
  const [allergyExpanded, setAllergyExpanded] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [showLeaveDraftConfirm, setShowLeaveDraftConfirm] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        moreMenuRef.current &&
        e.target instanceof Node &&
        !moreMenuRef.current.contains(e.target)
      ) {
        setMoreMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('touchstart', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('touchstart', onPointerDown);
    };
  }, [moreMenuOpen]);

  // Pre-visit optional states
  const [generatingQuestions, setGeneratingQuestions] = useState(false);
  const [preVisitError, setPreVisitError] = useState<string | null>(null);
  const [preVisitNoApiNotice, setPreVisitNoApiNotice] = useState<string | null>(
    null
  );
  const [preVisitMessage, setPreVisitMessage] = useState<string | null>(null);
  const [refineInput, setRefineInput] = useState('');
  const [refining, setRefining] = useState(false);
  const [manualQuestionInput, setManualQuestionInput] = useState('');
  const [checklistError, setChecklistError] = useState<string | null>(null);

  // Core post-visit result & sharing states
  const [recordedAudio, setRecordedAudio] =
    useState<RecordedAudioPayload | null>(null);
  const [manualTranscript, setManualTranscript] = useState('');
  const [autoGenerateSummary, setAutoGenerateSummary] = useState(true);
  const [isVoiceTranscribing, setIsVoiceTranscribing] = useState(false);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [photoMimeType, setPhotoMimeType] = useState<string | null>(null);
  const [photoFileName, setPhotoFileName] = useState<string | null>(null);
  const [convertingSummary, setConvertingSummary] = useState(false);
  const [postVisitError, setPostVisitError] = useState<string | null>(null);
  const [postVisitNoApiNotice, setPostVisitNoApiNotice] = useState<
    string | null
  >(null);
  const [postVisitNotice, setPostVisitNotice] = useState<string | null>(null);
  const summaryDraftRef = useRef<HTMLDivElement | null>(null);
  const mountedRef = useRef(true);
  const convertAbortRef = useRef<AbortController | null>(null);
  const qGenAbortRef = useRef<AbortController | null>(null);
  const qRefAbortRef = useRef<AbortController | null>(null);
  const convertingRef = useRef(false);
  const publishingRef = useRef(false);
  const confirmingNextRef = useRef(false);
  const generatingRef = useRef(false);
  const refiningRef = useRef(false);
  const voicePipelineBusy = isVoiceTranscribing || convertingSummary;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      convertAbortRef.current?.abort();
      qGenAbortRef.current?.abort();
      qRefAbortRef.current?.abort();
    };
  }, []);

  // 切換看診對象或行程時中止尚未完成之 AI 請求，避免舊回覆污染新對象
  useEffect(() => {
    convertAbortRef.current?.abort();
    qGenAbortRef.current?.abort();
    qRefAbortRef.current?.abort();
    convertingRef.current = false;
    generatingRef.current = false;
    refiningRef.current = false;
  }, [activeCaree.careeId, activeVisit?.visitId]);

  // Inline collaborative editing state for summary
  const [isEditingSummary, setIsEditingSummary] = useState(false);
  const [editHighlightsText, setEditHighlightsText] = useState('');
  const [editInstructionsText, setEditInstructionsText] = useState('');
  const [editMedNotesText, setEditMedNotesText] = useState('');

  const [manualNextDate, setManualNextDate] = useState(() => {
    const candidate = activeVisit?.postVisitSummary?.nextVisitDetection?.candidateDate;
    return candidate || addDays(effectiveToday, 14);
  });
  const [manualNextSlot, setManualNextSlot] = useState<
    'MORNING' | 'AFTERNOON' | 'EVENING'
  >('MORNING');

  const careeObservations = observations
    .filter((o) => o.careeId === activeCaree.careeId)
    .sort((a, b) => b.recordedDate.localeCompare(a.recordedDate));

  const startCollaborativeEdit = (visit: VisitSchedule) => {
    if (!visit.postVisitSummary) return;
    setIsEditingSummary(true);
    setEditHighlightsText(visit.postVisitSummary.visitHighlights.join('\n'));
    setEditInstructionsText(
      visit.postVisitSummary.doctorInstructions.join('\n')
    );
    setEditMedNotesText(
      visit.postVisitSummary.medicationAndFollowUpNotes.join('\n')
    );
  };

  const handleSaveCollaborativeSummary = (
    visitId: string,
    republish: boolean
  ) => {
    const parseLines = (raw: string) =>
      raw
        .split('\n')
        .map((line) => line.replace(/^(?:[•\-*]\s*|\d+[.、)]\s*)/, '').trim())
        .filter(Boolean);

    const highlights = parseLines(editHighlightsText);
    const instructions = parseLines(editInstructionsText);
    const medNotes = parseLines(editMedNotesText);
    const nowIso = new Date().toISOString();

    const targetVisit = visits.find((v) => v.visitId === visitId);
    if (!targetVisit?.postVisitSummary) return;
    const updatedSummary: PostVisitSummary = {
      ...targetVisit.postVisitSummary,
      visitHighlights:
        highlights.length > 0
          ? highlights
          : targetVisit.postVisitSummary.visitHighlights,
      doctorInstructions:
        instructions.length > 0
          ? instructions
          : targetVisit.postVisitSummary.doctorInstructions,
      medicationAndFollowUpNotes:
        medNotes.length > 0
          ? medNotes
          : targetVisit.postVisitSummary.medicationAndFollowUpNotes,
      lastEditedByName: currentUser.displayName,
      lastEditedAt: nowIso,
    };

    setIsEditingSummary(false);
    if (republish) {
      // Pass updatedSummary directly so publish never reads stale closure state
      onPublishSummary(visitId, updatedSummary);
      setPostVisitNotice(
        `已由「${currentUser.displayName}」更新看診重點並分享至「家人動態」！`
      );
    } else {
      onUpdateVisit(visitId, (v) =>
        v.postVisitSummary ? { ...v, postVisitSummary: updatedSummary } : v
      );
      setPostVisitNotice(`已儲存「${currentUser.displayName}」的修改內容。`);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type && !file.type.toLowerCase().startsWith('image/')) {
      setPostVisitError('請選擇有效的圖片檔案（JPG / PNG / WebP）。');
      return;
    }
    setPostVisitError(null);
    try {
      const compressed = await compressImageForUpload(file, {
        maxDimension: 1400,
        quality: 0.82,
        isCancelled: () => !mountedRef.current,
      });
      if (!mountedRef.current) return;
      setPhotoBase64(compressed.base64);
      setPhotoMimeType(compressed.mimeType);
      setPhotoFileName(file.name || '單據照片');
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof Error && err.message === 'UPLOAD_CANCELLED') return;
      setPostVisitError(
        err instanceof Error
          ? err.message
          : '讀取照片失敗，請重新選擇或改以文字紀錄。'
      );
    }
  };

  const handleRemovePhoto = () => {
    setPhotoBase64(null);
    setPhotoMimeType(null);
    setPhotoFileName(null);
  };

  const handleConvertSummary = async (
    overrideTranscript?: string,
    overrideAudio?: RecordedAudioPayload | null,
    options?: { skipAudioStt?: boolean; scrollToDraft?: boolean }
  ) => {
    if (!activeVisit || convertingSummary || convertingRef.current) return;
    const effectiveTranscript = (
      overrideTranscript !== undefined ? overrideTranscript : manualTranscript
    ).trim();
    const effectiveAudio =
      overrideAudio !== undefined ? overrideAudio : recordedAudio;
    const shouldSendAudio = Boolean(effectiveAudio && !options?.skipAudioStt);

    if (!shouldSendAudio && !effectiveTranscript) {
      setPostVisitError(
        '請先錄音，或輸入看診內容後，再點擊「AI 整理重點與回診日」。'
      );
      return;
    }

    setPostVisitError(null);
    setPostVisitNoApiNotice(null);
    setPostVisitNotice(null);

    if (isOffline) {
      onQueueOffline({
        type: 'POST_VISIT_AUDIO',
        careeId: activeCaree.careeId,
        label: `${activeCaree.nickname} 陪診錄音摘要（${activeVisit.hospitalName}）`,
        payload: {
          visitId: activeVisit.visitId,
          audioBase64: effectiveAudio?.audioBase64 ?? null,
          audioMimeType: effectiveAudio?.mimeType ?? null,
          transcriptText: effectiveTranscript,
          visitDate: activeVisit.scheduledDate,
        },
      });
      setPostVisitNotice(
        '目前為離線／弱網狀態：錄音與文字已暫存本機，恢復網路後將自動整理摘要與下次回診日。'
      );
      return;
    }

    convertAbortRef.current?.abort();
    const controller = new AbortController();
    convertAbortRef.current = controller;
    convertingRef.current = true;
    setConvertingSummary(true);
    try {
      const res = await fetchWithTimeout(
        '/api/v1/visits/summary/convert',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            audioBase64: shouldSendAudio ? effectiveAudio?.audioBase64 : undefined,
            audioMimeType: shouldSendAudio ? effectiveAudio?.mimeType : undefined,
            transcriptText: effectiveTranscript || undefined,
            photoBase64: photoBase64 ?? undefined,
            photoMimeType: photoMimeType ?? undefined,
            visitDate: activeVisit.scheduledDate,
            careeName: activeCaree.nickname,
            hospitalName: activeVisit.hospitalName,
            department: activeVisit.department,
          }),
        },
        28_000
      );
      if (!mountedRef.current || convertAbortRef.current !== controller) return;
      const data = (await res.json().catch(() => ({}))) as {
        apiKeyMissing?: boolean;
        message?: string;
        error?: string;
        transcript?: string;
        structuredSummary?: {
          visitHighlights: string[];
          doctorInstructions: string[];
          medicationAndFollowUpNotes: string[];
        };
        nextVisitDetection?: PostVisitSummary['nextVisitDetection'];
      };
      if (!mountedRef.current || convertAbortRef.current !== controller) return;
      if (data.apiKeyMissing) {
        setPostVisitNoApiNotice(data.message || NO_API_KEY_MESSAGE);
        return;
      }
      if (!res.ok || !data.structuredSummary || !data.nextVisitDetection) {
        throw new Error(data.error || '陪診摘要轉換失敗');
      }

      const summary: PostVisitSummary = {
        summaryId: createEntityId('sum'),
        createdAt: new Date().toISOString(),
        publishStatus: 'DRAFT_PENDING_REVIEW',
        publishedAt: null,
        publishedByName: null,
        lastEditedByName: currentUser.displayName,
        lastEditedAt: new Date().toISOString(),
        transcript: data.transcript ?? '',
        audioDurationSeconds: effectiveAudio?.durationSeconds ?? 185,
        attachedPhotoName: photoFileName,
        visitHighlights: data.structuredSummary.visitHighlights,
        doctorInstructions: data.structuredSummary.doctorInstructions,
        medicationAndFollowUpNotes:
          data.structuredSummary.medicationAndFollowUpNotes,
        nextVisitDetection: data.nextVisitDetection,
        uploadedFromOfflineCache: false,
      };

      onUpdateVisit(activeVisit.visitId, (v) => ({
        ...v,
        postVisitSummary: summary,
      }));
      if (data.nextVisitDetection?.candidateDate) {
        setManualNextDate(data.nextVisitDetection.candidateDate);
      }
      setPostVisitNotice(
        '已完成三段式摘要草稿！請覆核下方就診重點、醫師交代與回診日，確認沒問題即可一鍵發布給家人。'
      );

      if (options?.scrollToDraft !== false) {
        window.setTimeout(() => {
          summaryDraftRef.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        }, 100);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '產出摘要過程發生錯誤';
      if (msg.includes(NO_API_KEY_MESSAGE) || msg.includes('API_KEY')) {
        setPostVisitNoApiNotice(NO_API_KEY_MESSAGE);
      } else {
        setPostVisitError(msg);
      }
    } finally {
      setConvertingSummary(false);
    }
  };

  const handleVoiceTranscribed = ({
    transcript,
    payload,
  }: TranscribedAudioResult) => {
    const clean = transcript.trim();
    if (!clean) return;

    const nextTranscript = manualTranscript.trim()
      ? `${manualTranscript.trim()}\n${clean}`
      : clean;

    setRecordedAudio(payload);
    setManualTranscript(nextTranscript);
    setPostVisitError(null);
    setPostVisitNoApiNotice(null);

    if (autoGenerateSummary) {
      void handleConvertSummary(nextTranscript, payload, {
        skipAudioStt: true,
        scrollToDraft: true,
      });
    } else {
      setPostVisitNotice(
        '已完成國台語語音轉繁體中文！您可先確認或編輯上方文字，再點「AI 整理重點與回診日」。'
      );
    }
  };

  const handleConfirmNextVisitFor = (
    targetVisit: VisitSchedule,
    dateStr: string,
    slot: 'MORNING' | 'AFTERNOON' | 'EVENING'
  ) => {
    if (
      !targetVisit.postVisitSummary ||
      confirmingNextRef.current ||
      targetVisit.postVisitSummary.nextVisitDetection.resolvedStatus === 'SCHEDULED'
    ) {
      return;
    }
    if (!dateStr.trim()) {
      setPostVisitError('請先選擇下次回診日期後再點擊確認。');
      return;
    }

    confirmingNextRef.current = true;
    try {
      const newVisit: VisitSchedule = {
        visitId: createEntityId('visit-next'),
        careeId: activeCaree.careeId,
        scheduledDate: dateStr,
        timeSlot: slot,
        hospitalName: targetVisit.hospitalName,
        department: targetVisit.department,
        assignedCompanionUserId: targetVisit.assignedCompanionUserId,
        assignedCompanionName: targetVisit.assignedCompanionName,
        reminder24hScheduled: true,
        status: 'SCHEDULED',
        guidedPrompts: DEFAULT_GUIDED_PROMPTS.map((p) => ({ ...p })),
        preVisitChecklist: {
          patientConditionSuitableToGo: false,
          healthCardAndDocumentsReady: false,
          medicationListAndReportsReady: false,
        },
        doctorQuestions: [],
        refinementHistory: [],
        preVisitConfirmedAt: null,
        postVisitSummary: null,
      };

      onCreateVisit(newVisit);
      onUpdateVisit(targetVisit.visitId, (v) => {
        if (!v.postVisitSummary) return v;
        return {
          ...v,
          postVisitSummary: {
            ...v.postVisitSummary,
            nextVisitDetection: {
              ...v.postVisitSummary.nextVisitDetection,
              candidateDate: dateStr,
              candidateTimeSlot: slot,
              resolvedStatus: 'SCHEDULED',
              linkedNextVisitId: newVisit.visitId,
            },
          },
        };
      });
      setPostVisitNotice(
        `已自動建立下次回診行程：${dateStr.replaceAll('-', '/')} ${formatTimeSlotLabel(
          slot
        )}（${targetVisit.hospitalName} ${targetVisit.department}）！`
      );
    } finally {
      window.setTimeout(() => {
        confirmingNextRef.current = false;
      }, 300);
    }
  };

  const handleMarkNextVisitStatusFor = (
    visitId: string,
    status: 'NO_FOLLOW_UP' | 'DEFERRED'
  ) => {
    onUpdateVisit(visitId, (v) => {
      if (!v.postVisitSummary) return v;
      return {
        ...v,
        postVisitSummary: {
          ...v.postVisitSummary,
          nextVisitDetection: {
            ...v.postVisitSummary.nextVisitDetection,
            resolvedStatus: status,
          },
        },
      };
    });
  };

  const handlePublishNow = () => {
    if (!activeVisit || publishingRef.current) return;
    publishingRef.current = true;
    try {
      let summaryOverride: PostVisitSummary | undefined;
      if (!activeVisit.postVisitSummary) {
        if (manualTranscript.trim()) {
          // Build summary and pass atomically into onPublishSummary to avoid stale closure drop
          const nowIso = new Date().toISOString();
          const lines = manualTranscript
            .split(/[。\n]+/)
            .map((s) => s.trim())
            .filter(Boolean);
          summaryOverride = {
            summaryId: createEntityId('sum-direct'),
            createdAt: nowIso,
            publishStatus: 'DRAFT_PENDING_REVIEW',
            publishedAt: null,
            publishedByName: null,
            lastEditedByName: currentUser.displayName,
            lastEditedAt: nowIso,
            transcript: manualTranscript.trim(),
            audioDurationSeconds: recordedAudio?.durationSeconds ?? 0,
            attachedPhotoName: photoFileName,
            visitHighlights: lines.slice(0, 3),
            doctorInstructions: lines.slice(0, 2),
            medicationAndFollowUpNotes: ['請依醫囑按時用藥並追蹤回診。'],
            nextVisitDetection: {
              detected: false,
              dateExpressionType: null,
              rawSpeechExcerpt: null,
              candidateDate: null,
              candidateTimeSlot: null,
              actionRequired: 'PROMPT_MANUAL_INPUT_OR_SKIP',
              resolvedStatus: 'UNRESOLVED',
            },
            uploadedFromOfflineCache: false,
          };
        } else {
          setPostVisitError(
            '請先在步驟 1 錄音或輸入看診重點，再點步驟 2 整理後發布給家人。'
          );
          return;
        }
      }

      onPublishSummary(activeVisit.visitId, summaryOverride);
      setPostVisitNotice(
        `已將「${activeVisit.hospitalName} ${activeVisit.department}」看診結果分享至「家人動態」，全家人都能立即看到！`
      );
    } finally {
      window.setTimeout(() => {
        publishingRef.current = false;
      }, 300);
    }
  };

  // Optional Pre-Visit handlers
  const handleGenerateQuestions = async () => {
    if (!activeVisit || generatingQuestions || generatingRef.current) return;
    qGenAbortRef.current?.abort();
    const controller = new AbortController();
    qGenAbortRef.current = controller;
    generatingRef.current = true;
    setPreVisitError(null);
    setPreVisitNoApiNotice(null);
    setPreVisitMessage(null);
    setGeneratingQuestions(true);

    try {
      const res = await fetchWithTimeout(
        '/api/v1/visits/questions/generate',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            careeName: activeCaree.nickname,
            careeType: activeCaree.type,
            hospitalName: activeVisit.hospitalName,
            department: activeVisit.department,
            selfReported: {
              medicalHistory: activeCaree.selfReportedProfile.medicalHistory,
              drugAllergies: activeCaree.selfReportedProfile.drugAllergies,
              foodAllergies: activeCaree.selfReportedProfile.foodAllergies,
            },
            recentObservations: careeObservations.slice(0, 6),
            guidedPrompts: activeVisit.guidedPrompts,
          }),
        },
        22_000
      );
      if (!mountedRef.current || qGenAbortRef.current !== controller) return;
      const data = (await res.json().catch(() => ({}))) as {
        apiKeyMissing?: boolean;
        aiConnected?: boolean;
        questions?: DoctorQuestion[];
        assistantNote?: string;
        error?: string;
        message?: string;
      };
      if (!mountedRef.current || qGenAbortRef.current !== controller) return;
      if (data.apiKeyMissing) {
        setPreVisitNoApiNotice(data.message || NO_API_KEY_MESSAGE);
        return;
      }
      if (
        !res.ok ||
        data.aiConnected === false ||
        !Array.isArray(data.questions) ||
        data.questions.length === 0
      ) {
        setPreVisitError(
          data.error || data.message || 'AI 提問產出暫時失敗，請稍後再試。'
        );
        return;
      }

      const generatedQuestions = data.questions;
      const assistantNote = data.assistantNote ?? '已為您整理醫師詢問清單。';
      onUpdateVisit(activeVisit.visitId, (v) => ({
        ...v,
        doctorQuestions: generatedQuestions,
        refinementHistory: [
          ...v.refinementHistory,
          {
            id: createEntityId('msg'),
            role: 'assistant',
            text: assistantNote,
            timestamp: new Date().toISOString(),
          },
        ],
      }));
      setPreVisitMessage(assistantNote);
    } catch (err) {
      if (!mountedRef.current || qGenAbortRef.current !== controller) return;
      setPreVisitError(
        isAbortOrTimeoutError(err)
          ? 'AI 提問產出逾時，請稍後再試一次。'
          : '網路連線或 AI 服務暫時無回應，請稍後再試一次。'
      );
    } finally {
      if (qGenAbortRef.current === controller) {
        qGenAbortRef.current = null;
        generatingRef.current = false;
        if (mountedRef.current) {
          setGeneratingQuestions(false);
        }
      }
    }
  };

  const handleRefineQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVisit || !refineInput.trim() || refining || refiningRef.current) return;
    const instruction = refineInput.trim();
    qRefAbortRef.current?.abort();
    const controller = new AbortController();
    qRefAbortRef.current = controller;
    refiningRef.current = true;
    setPreVisitError(null);
    setPreVisitNoApiNotice(null);
    setRefining(true);

    try {
      const res = await fetchWithTimeout(
        '/api/v1/visits/questions/refine',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            careeName: activeCaree.nickname,
            currentQuestions: activeVisit.doctorQuestions,
            instruction,
            selfReported: {
              medicalHistory: activeCaree.selfReportedProfile.medicalHistory,
              drugAllergies: activeCaree.selfReportedProfile.drugAllergies,
              foodAllergies: activeCaree.selfReportedProfile.foodAllergies,
            },
          }),
        },
        22_000
      );
      if (!mountedRef.current || qRefAbortRef.current !== controller) return;
      const data = (await res.json().catch(() => ({}))) as {
        apiKeyMissing?: boolean;
        aiConnected?: boolean;
        questions?: DoctorQuestion[];
        replyMessage?: string;
        error?: string;
        message?: string;
      };
      if (!mountedRef.current || qRefAbortRef.current !== controller) return;
      if (data.apiKeyMissing) {
        setPreVisitNoApiNotice(data.message || NO_API_KEY_MESSAGE);
        return;
      }
      if (!res.ok || data.aiConnected === false || !Array.isArray(data.questions)) {
        setPreVisitError(
          data.error || data.message || '提問清單微調暫時失敗，請稍後再試。'
        );
        return;
      }

      setRefineInput('');
      const refinedQuestions = data.questions;
      const replyMessage = data.replyMessage ?? '已為您更新醫師詢問清單。';
      onUpdateVisit(activeVisit.visitId, (v) => ({
        ...v,
        doctorQuestions: refinedQuestions,
        refinementHistory: [
          ...v.refinementHistory,
          {
            id: createEntityId('u'),
            role: 'user',
            text: instruction,
            timestamp: new Date().toISOString(),
          },
          {
            id: createEntityId('a'),
            role: 'assistant',
            text: replyMessage,
            timestamp: new Date().toISOString(),
          },
        ],
      }));
    } catch (err) {
      if (!mountedRef.current || qRefAbortRef.current !== controller) return;
      setPreVisitError(
        isAbortOrTimeoutError(err)
          ? '提問清單微調逾時，請稍後再試一次。'
          : '網路連線異常，提問清單微調暫時無法回應，請稍後再試。'
      );
    } finally {
      if (qRefAbortRef.current === controller) {
        qRefAbortRef.current = null;
        refiningRef.current = false;
        if (mountedRef.current) {
          setRefining(false);
        }
      }
    }
  };

  const handleUpdateGuidedPrompt = (
    key: GuidedPromptKey,
    userResponse: string,
    reviewed: boolean
  ) => {
    if (!activeVisit) return;
    onUpdateVisit(activeVisit.visitId, (v) => ({
      ...v,
      guidedPrompts: v.guidedPrompts.map((g) =>
        g.promptKey === key ? { ...g, userResponse, reviewed } : g
      ),
    }));
  };

  const handleAddManualQuestion = () => {
    if (!activeVisit || !manualQuestionInput.trim()) return;
    const text = manualQuestionInput.trim();
    onUpdateVisit(activeVisit.visitId, (v) => ({
      ...v,
      doctorQuestions: [
        ...v.doctorQuestions,
        {
          questionId: createEntityId('q-man'),
          order: v.doctorQuestions.length + 1,
          text,
          source: 'USER_MANUAL',
        },
      ],
    }));
    setManualQuestionInput('');
  };

  const handleDeleteQuestion = (questionId: string) => {
    if (!activeVisit) return;
    onUpdateVisit(activeVisit.visitId, (v) => ({
      ...v,
      doctorQuestions: v.doctorQuestions
        .filter((q) => q.questionId !== questionId)
        .map((q, idx) => ({ ...q, order: idx + 1 })),
    }));
  };

  const handleToggleQuestionChecked = (questionId: string) => {
    if (!activeVisit) return;
    onUpdateVisit(activeVisit.visitId, (v) => ({
      ...v,
      doctorQuestions: v.doctorQuestions.map((q) =>
        q.questionId === questionId ? { ...q, checked: !q.checked } : q
      ),
    }));
  };

  const handleConfirmPreVisit = () => {
    if (!activeVisit) return;
    const c = activeVisit.preVisitChecklist;
    if (
      !c.patientConditionSuitableToGo ||
      !c.healthCardAndDocumentsReady ||
      !c.medicationListAndReportsReady
    ) {
      setChecklistError(
        '請先勾選全部 3 項行前確認清單，確認就醫者狀態、證件與藥單齊備。'
      );
      return;
    }
    setChecklistError(null);
    const nowIso = new Date().toISOString();

    if (isOffline) {
      onQueueOffline({
        type: 'PRE_VISIT_CONFIRM',
        careeId: activeCaree.careeId,
        label: `${activeCaree.nickname} 行前清單確認（${activeVisit.hospitalName}）`,
        payload: { visitId: activeVisit.visitId, confirmedAt: nowIso },
      });
    }

    onUpdateVisit(activeVisit.visitId, (v) => ({
      ...v,
      status: v.status === 'COMPLETED' ? 'COMPLETED' : 'READY_FOR_VISIT',
      preVisitConfirmedAt: nowIso,
      preVisitSkipped: false,
    }));
    onPreVisitReady(activeVisit);
    setPreVisitMessage('已完成行前確認，並同步至「家人動態」。');
  };

  const profile = activeCaree.selfReportedProfile;
  const activeTrafficLight = activeVisit
    ? getVisitTrafficLight(activeVisit)
    : null;
  const activeTrafficMeta = activeTrafficLight
    ? TRAFFIC_LIGHT_META[activeTrafficLight]
    : null;
  const allowCancelVisit = activeVisit ? canCancelVisit(activeVisit) : false;

  const sameDayVisits = activeVisit
    ? careeVisits
        .filter((v) => v.scheduledDate === activeVisit.scheduledDate)
        .sort((a, b) => a.timeSlot.localeCompare(b.timeSlot))
    : [];

  if (!activeVisit) {
    return (
      <AccessibleCard className="p-8 text-center space-y-4">
        <p className="text-base font-bold text-[#2B2D42]">
          {activeCaree.nickname} 目前尚無選取的看診紀錄
        </p>
        <AccessibleButton
          type="button"
          variant="blue"
          elderMode={elderMode}
          onClick={onBackToHome}
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          <span>返回首頁</span>
        </AccessibleButton>
      </AccessibleCard>
    );
  }

  const summary = activeVisit.postVisitSummary;
  const det = summary?.nextVisitDetection ?? null;
  const allergySummary = buildAllergyInlineSummary(
    profile.drugAllergies,
    profile.foodAllergies
  );

  const hasUnsavedDraft =
    isEditingSummary ||
    (Boolean(manualTranscript.trim() || recordedAudio) &&
      activeVisit?.postVisitSummary?.publishStatus !== 'PUBLISHED');

  const handleBackClick = () => {
    if (hasUnsavedDraft) {
      setShowLeaveDraftConfirm(true);
      return;
    }
    onBackToHome();
  };

  return (
    <div className="space-y-5 pb-6">
      {/* Flattened Top Bar + Visit Heading + 1-Line Collapsible Allergy Bar (Directly on Cream Canvas) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            data-testid="visit-back-home-btn"
            onClick={handleBackClick}
            className="inline-flex items-center gap-1.5 -ml-2 px-2.5 min-h-[44px] rounded-xl text-sm font-bold text-[#1F7A6F] hover:bg-[#EBF8F6] transition-colors"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            <span>返回</span>
          </button>

          <div className="flex items-center gap-2 shrink-0 relative">
            {activeTrafficMeta && (
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#6B7280]">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full shrink-0 ${activeTrafficMeta.dotClass}`}
                />
                <span>
                  {summary?.publishStatus === 'PUBLISHED'
                    ? '已分享'
                    : activeTrafficMeta.shortLabel}
                </span>
              </span>
            )}

            {(allowCancelVisit || Boolean(onDeleteVisit)) && (
              <div ref={moreMenuRef} className="relative">
                <button
                  type="button"
                  data-testid="visit-more-menu-btn"
                  aria-haspopup="menu"
                  aria-expanded={moreMenuOpen}
                  aria-label="更多看診操作"
                  onClick={() => setMoreMenuOpen((v) => !v)}
                  className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl flex items-center justify-center text-[#6B7280] hover:text-[#2B2D42] hover:bg-[#F5EDE4] transition-colors"
                >
                  <MoreHorizontal className="h-5 w-5" />
                </button>
                {moreMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-12 z-30 min-w-[160px] rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] shadow-md py-1"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="visit-delete-menu-item"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setShowCancelConfirm(true);
                      }}
                      className="w-full min-h-[44px] px-3.5 text-left text-sm font-semibold text-[#C53030] hover:bg-[#FDF2F2] flex items-center gap-2 whitespace-nowrap"
                    >
                      <Trash2 className="h-4 w-4 shrink-0" />
                      <span>{allowCancelVisit ? '取消此診' : '刪除看診紀錄'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Same-day visit switcher if multiple visits on same date */}
        {sameDayVisits.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            {sameDayVisits.map((v) => {
              const isCurrent = v.visitId === activeVisit.visitId;
              return (
                <button
                  key={v.visitId}
                  type="button"
                  onClick={() => onSelectVisit(v.visitId)}
                  className={`rounded-xl px-3.5 min-h-[44px] text-xs font-bold transition-all active:scale-[0.98] ${
                    isCurrent
                      ? 'bg-[#2A9D8F] text-white'
                      : 'bg-[#F5EDE4] text-[#2B2D42] hover:bg-[#ECE0D3]'
                  }`}
                >
                  {formatTimeSlotLabel(v.timeSlot)} · {v.department}
                </button>
              );
            })}
          </div>
        )}

        {/* Unboxed Visit Title Block */}
        <div className="space-y-0.5 px-0.5">
          <p className="font-mono text-xs sm:text-sm font-semibold text-[#6B7280] tabular-nums">
            {activeVisit.scheduledDate.replaceAll('-', '/')} ·{' '}
            {formatTimeSlotLabel(activeVisit.timeSlot)} · 陪診人：
            {activeVisit.assignedCompanionName}
          </p>
          <h1 className="text-xl font-extrabold text-[#2B2D42] break-words whitespace-normal leading-snug">
            {activeVisit.hospitalName} {activeVisit.department}
          </h1>
        </div>

        {/* Single-Line Collapsible Allergy Warning Strip */}
        {allergySummary && (
          <div className="rounded-xl border border-[#F5C6C6] bg-[#FDF2F2] overflow-hidden">
            <button
              type="button"
              data-testid="visit-allergy-toggle-btn"
              aria-expanded={allergyExpanded}
              onClick={() => setAllergyExpanded((v) => !v)}
              className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-left text-xs sm:text-sm text-[#C53030] hover:bg-[#FCE8E8]/80 transition-colors"
            >
              <span className="min-w-0 flex-1 flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[#C53030]" />
                <span className="truncate font-bold">
                  過敏史：{allergySummary}
                </span>
                {!allergyExpanded && (
                  <span className="text-xs font-medium text-[#C53030]/80 shrink-0 hidden sm:inline">
                    （點此展開詳情）
                  </span>
                )}
              </span>
              {allergyExpanded ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-[#C53030]" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-[#C53030]" />
              )}
            </button>

            {allergyExpanded && (
              <div className="px-3.5 pb-3 pt-1 border-t border-[#F5C6C6] text-sm text-[#C53030] space-y-1">
                {profile.drugAllergies && (
                  <p className="break-words whitespace-normal">
                    藥物過敏：{profile.drugAllergies}
                  </p>
                )}
                {profile.foodAllergies && (
                  <p className="break-words whitespace-normal">
                    食物過敏：{profile.foodAllergies}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {isOffline && (
        <AccessibleAlert
          tone="apricot"
          icon={<WifiOff className="h-5 w-5 text-[#E07A38]" />}
        >
          診間離線模式：錄音與紀錄將暫存本機，待恢復連線後自動同步。
        </AccessibleAlert>
      )}

      {postVisitNotice && (
        <AccessibleAlert
          tone="mist"
          icon={<CheckCircle2 className="h-5 w-5 text-[#2A9D8F]" />}
          onDismiss={() => setPostVisitNotice(null)}
        >
          {postVisitNotice}
        </AccessibleAlert>
      )}

      {/* Crisp 3-Step Guided Progress Bar */}
      {(() => {
        const hasInput = Boolean(recordedAudio || manualTranscript.trim());
        const step1Done = Boolean(summary || hasInput);
        const step2Done = Boolean(summary);
        const step3Done = summary?.publishStatus === 'PUBLISHED';
        const steps = [
          {
            num: '1',
            shortLabel: '記錄',
            fullLabel: '錄音／輸入',
            done: step1Done,
            active: !step1Done,
          },
          {
            num: '2',
            shortLabel: '確認',
            fullLabel: '確認重點',
            done: step2Done,
            active: step1Done && !step2Done,
          },
          {
            num: '3',
            shortLabel: '分享',
            fullLabel: '分享家人',
            done: step3Done,
            active: step2Done && !step3Done,
          },
        ];
        return (
          <div
            aria-label="紀錄看診結果步驟進度"
            className="grid grid-cols-3 gap-1.5 sm:gap-2 rounded-2xl bg-[#F5EDE4] p-1.5 sm:p-2 border border-[#EFE6DD]"
          >
            {steps.map((s) => (
              <div
                key={s.num}
                className={`rounded-xl px-1.5 sm:px-2 py-2 flex items-center justify-center gap-1 sm:gap-1.5 text-xs sm:text-sm font-extrabold transition-colors ${
                  s.done
                    ? 'bg-[#EBF8F6] text-[#1F7A6F] border border-[#BBE5DF]'
                    : s.active
                      ? 'bg-[#FFFFFF] text-[#C05621] border border-[#F6D5BE] shadow-xs'
                      : 'text-[#6B7280]'
                }`}
              >
                <span
                  className={`h-5 w-5 rounded-full text-xs flex items-center justify-center shrink-0 font-mono ${
                    s.done
                      ? 'bg-[#2A9D8F] text-white'
                      : s.active
                        ? 'bg-[#E07A38] text-white'
                        : 'bg-[#E5DDD5] text-[#6B7280]'
                  }`}
                >
                  {s.done ? '✓' : s.num}
                </span>
                <span className="sm:hidden whitespace-nowrap">{s.shortLabel}</span>
                <span className="hidden sm:inline truncate">{s.fullLabel}</span>
              </div>
            ))}
          </div>
        );
      })()}

      {/* ================================================================= */}
      {/* 步驟 1：錄音或寫下醫師交代（整合 AI 整理按鈕，一條龍操作不迷路） */}
      {/* ================================================================= */}
      <AccessibleCard className="space-y-4">
        <div className="space-y-0.5">
          <h2 className="text-base sm:text-lg font-extrabold text-[#2B2D42]">
            步驟 1｜錄音或寫下醫師交代
          </h2>
          <p className="text-xs sm:text-sm text-[#6B7280] leading-relaxed">
            二選一即可：直接錄下看診內容，或在下方打字補充（支援國台語）。
          </p>
        </div>

        <VoiceRecorderControl
          flat
          hero
          label="開始看診錄音"
          helperText={
            autoGenerateSummary
              ? '按「停止錄音」後會自動整理重點'
              : '按「停止錄音」後會先轉成文字，方便修改'
          }
          elderMode={elderMode}
          autoTranscribe={!isOffline}
          isOffline={isOffline}
          contextHint={`門診陪診錄音：${activeCaree.nickname}於${activeVisit.hospitalName}${activeVisit.department}看診，保留醫囑、用藥調整與下次回診時間`}
          isProcessing={convertingSummary}
          processingLabel="AI 整理重點中..."
          onRecordingComplete={(p) => setRecordedAudio(p)}
          onTranscribed={handleVoiceTranscribed}
          onTranscribeError={(msg) => setPostVisitError(msg)}
          onTranscribingChange={setIsVoiceTranscribing}
          onClear={() => setRecordedAudio(null)}
        />

        {/* Compact Auto-Summary Switch */}
        <label
          htmlFor="visit-auto-generate-toggle"
          className="flex items-center justify-between gap-3 rounded-xl bg-[#EBF8F6]/70 border border-[#BBE5DF] px-3.5 py-2 min-h-[44px] cursor-pointer touch-manipulation select-none [-webkit-tap-highlight-color:transparent]"
        >
          <span className="text-xs sm:text-sm font-bold text-[#1F7A6F]">
            錄完自動用 AI 整理重點
          </span>
          <span className="relative inline-flex items-center shrink-0">
            <input
              id="visit-auto-generate-toggle"
              data-testid="visit-auto-generate-toggle"
              type="checkbox"
              checked={autoGenerateSummary}
              disabled={voicePipelineBusy}
              onChange={(e) => setAutoGenerateSummary(e.target.checked)}
              className="sr-only peer"
            />
            <span
              aria-hidden="true"
              className="w-11 h-6 rounded-full bg-[#D1D5DB] peer-checked:bg-[#2A9D8F] peer-disabled:opacity-50 transition-colors flex items-center px-0.5"
            >
              <span
                className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                  autoGenerateSummary ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </span>
          </span>
        </label>

        {/* Clean Divider: Or Type Manually */}
        <div className="flex items-center gap-3 pt-1">
          <div className="h-px flex-1 bg-[#EFE6DD]" />
          <span className="text-xs font-bold text-[#6B7280] shrink-0">
            或直接打字補充
          </span>
          <div className="h-px flex-1 bg-[#EFE6DD]" />
        </div>

        <div className="space-y-2.5">
          <label
            htmlFor="visit-manual-transcript"
            className="text-sm font-bold text-[#2B2D42] block"
          >
            文字補充或醫師交代
          </label>

          <textarea
            id="visit-manual-transcript"
            value={manualTranscript}
            onChange={(e) => setManualTranscript(e.target.value)}
            maxLength={4000}
            rows={3}
            placeholder="例：醫師說最近早上血壓偏高，降血壓藥改成早上飯後吃半顆；開立三個月慢箋，交代兩週後上午回診追蹤。"
            className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFBF7] focus:bg-[#FFFFFF] px-3.5 py-2.5 text-base text-[#2B2D42] placeholder:text-[#9CA3AF] leading-relaxed transition-colors"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-xs text-[#6B7280] break-all">
              {photoFileName
                ? `已附加單據：${photoFileName}`
                : '選填：藥袋或預約單照片（自動壓縮）'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {photoFileName && (
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#F5C6C6] bg-[#FDF2F2] hover:bg-[#FCE8E8] px-3 min-h-[44px] text-xs font-bold text-[#C53030] transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <span>移除照片</span>
                </button>
              )}
              <label className="inline-flex items-center gap-1.5 rounded-xl bg-[#F5EDE4] hover:bg-[#ECE0D3] px-3 min-h-[44px] text-xs sm:text-sm font-bold text-[#2B2D42] cursor-pointer shrink-0 transition-colors">
                <Camera className="h-4 w-4 text-[#2A9D8F] shrink-0" />
                <span>{photoFileName ? '更換照片' : '附加單據照片'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => void handlePhotoUpload(e)}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        </div>

        {postVisitError && (
          <AccessibleAlert tone="rose" onDismiss={() => setPostVisitError(null)}>
            {postVisitError}
          </AccessibleAlert>
        )}

        {postVisitNoApiNotice && (
          <div
            role="status"
            className="rounded-xl border border-[#F6D5BE] bg-[#FFF4EC] p-3.5 flex items-center gap-2.5 text-sm font-bold text-[#C05621]"
          >
            <KeyRound className="h-5 w-5 text-[#E07A38] shrink-0" />
            <span className="break-words whitespace-normal">
              {postVisitNoApiNotice}
            </span>
          </div>
        )}

        <AccessibleButton
          type="button"
          variant={manualTranscript.trim() || recordedAudio ? 'blue' : 'secondary'}
          fullWidth
          elderMode={elderMode}
          onClick={() => void handleConvertSummary()}
          disabled={voicePipelineBusy || isEditingSummary}
        >
          {convertingSummary ? (
            <Loader2 className="h-5 w-5 animate-spin shrink-0" />
          ) : (
            <Sparkles className="h-5 w-5 shrink-0" />
          )}
          <span>
            {isEditingSummary
              ? '請先儲存或取消步驟 2 的編輯'
              : convertingSummary
                ? 'AI 整理重點中...'
                : isVoiceTranscribing
                  ? '語音轉文字中...'
                  : summary
                    ? '重新整理看診重點'
                    : '用 AI 整理看診重點'}
          </span>
        </AccessibleButton>
      </AccessibleCard>

      {/* ================================================================= */}
      {/* 步驟 2：確認重點與下次回診（有資料才展開，空白時精簡提示） */}
      {/* ================================================================= */}
      <div ref={summaryDraftRef} className="scroll-mt-4">
      <AccessibleCard className="space-y-4">
        <div className="space-y-0.5">
          <h2 className="text-base sm:text-lg font-extrabold text-[#2B2D42]">
            步驟 2｜確認重點與下次回診
          </h2>
          <p className="text-xs sm:text-sm text-[#6B7280] leading-relaxed">
            {summary
              ? '請確認內容是否正確，有需要可點「修改重點」。'
              : '完成步驟 1 後，整理好的「就診重點、醫師交代、回診日」會顯示在這裡。'}
          </p>
        </div>

        {/* Inline Structured Summary & Next Visit Detection */}
        {summary && (
          <div className="space-y-4 pt-2 border-t border-[#EFE6DD]">
            {/* Next Visit Detection Card */}
            {det && (
              <div className="rounded-2xl border border-[#F6D5BE] bg-[#FFF4EC] p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <Calendar className="h-5 w-5 text-[#E07A38] shrink-0 mt-0.5" />
                  <div className="space-y-1 text-sm min-w-0">
                    {det.resolvedStatus === 'SCHEDULED' ? (
                      <>
                        <p className="font-extrabold text-[#1F7A6F] break-words whitespace-normal">
                          已建立下次回診：
                          {det.candidateDate?.replaceAll('-', '/')}{' '}
                          {formatTimeSlotLabel(det.candidateTimeSlot)}
                        </p>
                        <p className="text-[#1F7A6F]/90 break-words whitespace-normal">
                          已加入 {activeCaree.nickname} 首頁近期看診清單並排程提醒。
                        </p>
                      </>
                    ) : det.resolvedStatus === 'NO_FOLLOW_UP' ? (
                      <p className="font-bold text-[#2B2D42] break-words whitespace-normal">
                        已標記本次就診「暫無下次回診安排」。
                      </p>
                    ) : det.resolvedStatus === 'DEFERRED' ? (
                      <div className="space-y-2">
                        <p className="font-bold text-[#2B2D42] break-words whitespace-normal">
                          已標記「稍後補登」，需要時可隨時回來補填下次回診日。
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateVisit(activeVisit.visitId, (v) =>
                              v.postVisitSummary
                                ? {
                                    ...v,
                                    postVisitSummary: {
                                      ...v.postVisitSummary,
                                      nextVisitDetection: {
                                        ...v.postVisitSummary.nextVisitDetection,
                                        resolvedStatus: 'UNRESOLVED',
                                      },
                                    },
                                  }
                                : v
                            )
                          }
                          className="inline-flex items-center justify-center rounded-xl border border-[#F6D5BE] bg-[#FFFFFF] hover:bg-[#FFEAD9] px-3.5 min-h-[44px] text-sm font-bold text-[#C05621] transition-colors"
                        >
                          立即補登回診日
                        </button>
                      </div>
                    ) : det.detected && det.candidateDate ? (
                      <>
                        <p className="font-extrabold text-[#C05621] break-words whitespace-normal">
                          偵測到下次回診：{det.candidateDate.replaceAll('-', '/')}{' '}
                          {formatTimeSlotLabel(det.candidateTimeSlot)}，是否直接建立？
                        </p>
                        {det.dateExpressionType ===
                          'RELATIVE_DATE_CONVERTED' && (
                          <p className="text-xs sm:text-sm text-[#C05621]/90 break-words whitespace-normal">
                            原文「{det.rawSpeechExcerpt}」已自動換算西曆，請核對後確認。
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="font-bold text-[#C05621] break-words whitespace-normal">
                        未偵測到下次回診時間，可手動補登或選擇暫無回診。
                      </p>
                    )}
                  </div>
                </div>

                {det.resolvedStatus === 'UNRESOLVED' && (
                  <div className="space-y-3 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                      <input
                        type="date"
                        value={manualNextDate}
                        onChange={(e) => setManualNextDate(e.target.value)}
                        className="block w-full max-w-full min-w-0 box-border appearance-none rounded-xl border border-[#F6D5BE] bg-[#FFFFFF] px-3 min-h-[46px] text-sm font-mono font-bold text-[#2B2D42]"
                      />
                      <select
                        value={manualNextSlot}
                        onChange={(e) =>
                          setManualNextSlot(
                            e.target.value as
                              | 'MORNING'
                              | 'AFTERNOON'
                              | 'EVENING'
                          )
                        }
                        className="block w-full max-w-full min-w-0 box-border rounded-xl border border-[#F6D5BE] bg-[#FFFFFF] px-3 min-h-[46px] text-sm text-[#2B2D42]"
                      >
                        <option value="MORNING">上午診</option>
                        <option value="AFTERNOON">下午診</option>
                        <option value="EVENING">夜間診</option>
                      </select>
                    </div>
                    <AccessibleButton
                      type="button"
                      variant="blue"
                      fullWidth
                      elderMode={elderMode}
                      onClick={() =>
                        handleConfirmNextVisitFor(
                          activeVisit,
                          manualNextDate,
                          manualNextSlot
                        )
                      }
                    >
                      確認並建立下次回診
                    </AccessibleButton>
                    <div className="flex flex-wrap gap-4 text-sm">
                      <button
                        type="button"
                        onClick={() =>
                          handleMarkNextVisitStatusFor(
                            activeVisit.visitId,
                            'NO_FOLLOW_UP'
                          )
                        }
                        className="text-[#C05621] font-bold hover:underline min-h-[44px]"
                      >
                        暫無下次回診
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleMarkNextVisitStatusFor(
                            activeVisit.visitId,
                            'DEFERRED'
                          )
                        }
                        className="text-[#C05621] font-bold hover:underline min-h-[44px]"
                      >
                        稍後補登
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Structured Summary Display or Collaborative Editor */}
            {isEditingSummary ? (
              <div className="space-y-3.5 rounded-2xl border border-[#BBE5DF] bg-[#EBF8F6]/60 p-4">
                <p className="text-sm font-bold text-[#1F7A6F]">
                  編輯看診重點（每行一點，由 {currentUser.displayName} 編修）
                </p>
                <div className="space-y-1.5">
                  <label
                    htmlFor="visit-edit-highlights"
                    className="text-sm font-bold text-[#1F7A6F]"
                  >
                    就診重點
                  </label>
                  <textarea
                    id="visit-edit-highlights"
                    value={editHighlightsText}
                    onChange={(e) => setEditHighlightsText(e.target.value)}
                    rows={3}
                    className="w-full rounded-xl border border-[#BBE5DF] bg-[#FFFFFF] px-3 py-2 text-base text-[#2B2D42]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="visit-edit-instructions"
                    className="text-sm font-bold text-[#1F7A6F]"
                  >
                    醫師交代事項
                  </label>
                  <textarea
                    id="visit-edit-instructions"
                    value={editInstructionsText}
                    onChange={(e) => setEditInstructionsText(e.target.value)}
                    rows={3}
                    className="w-full rounded-xl border border-[#BBE5DF] bg-[#FFFFFF] px-3 py-2 text-base text-[#2B2D42]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="visit-edit-mednotes"
                    className="text-sm font-bold text-[#1F7A6F]"
                  >
                    後續領藥與追蹤提醒
                  </label>
                  <textarea
                    id="visit-edit-mednotes"
                    value={editMedNotesText}
                    onChange={(e) => setEditMedNotesText(e.target.value)}
                    rows={2}
                    className="w-full rounded-xl border border-[#BBE5DF] bg-[#FFFFFF] px-3 py-2 text-base text-[#2B2D42]"
                  />
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <AccessibleButton
                    type="button"
                    variant="blue"
                    elderMode={elderMode}
                    className="flex-1"
                    onClick={() =>
                      handleSaveCollaborativeSummary(activeVisit.visitId, true)
                    }
                  >
                    <Send className="h-4 w-4 shrink-0" />
                    <span>儲存並分享給家人</span>
                  </AccessibleButton>
                  <AccessibleButton
                    type="button"
                    variant="secondary"
                    elderMode={elderMode}
                    onClick={() => setIsEditingSummary(false)}
                  >
                    取消
                  </AccessibleButton>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#EFE6DD] bg-[#FFFBF7] p-4 space-y-3.5 text-base">
                <div>
                  <p className="text-sm font-extrabold text-[#1F7A6F] mb-1">
                    就診重點
                  </p>
                  <ul className="list-disc pl-5 space-y-1.5 text-[#2B2D42] leading-relaxed break-words whitespace-normal">
                    {summary.visitHighlights.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
                <div className="border-t border-[#EFE6DD] pt-3">
                  <p className="text-sm font-extrabold text-[#1F7A6F] mb-1">
                    醫師交代事項
                  </p>
                  <ul className="list-disc pl-5 space-y-1.5 text-[#2B2D42] leading-relaxed break-words whitespace-normal">
                    {summary.doctorInstructions.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
                <div className="border-t border-[#EFE6DD] pt-3">
                  <p className="text-sm font-extrabold text-[#1F7A6F] mb-1">
                    後續領藥與追蹤提醒
                  </p>
                  <ul className="list-disc pl-5 space-y-1.5 text-[#2B2D42] leading-relaxed break-words whitespace-normal">
                    {summary.medicationAndFollowUpNotes.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="pt-2 border-t border-[#EFE6DD] flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[#6B7280] break-words whitespace-normal">
                    {AI_DISCLAIMER}
                  </p>
                  <button
                    type="button"
                    onClick={() => startCollaborativeEdit(activeVisit)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#BBE5DF] bg-[#FFFFFF] hover:bg-[#EBF8F6] px-3.5 min-h-[44px] text-sm font-bold text-[#1F7A6F]"
                  >
                    <Edit3 className="h-4 w-4 text-[#2A9D8F] shrink-0" />
                    <span>修改重點</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </AccessibleCard>
      </div>

      {/* ================================================================= */}
      {/* 步驟 3：分享給家人 */}
      {/* ================================================================= */}
      <AccessibleCard className="space-y-3.5">
        <div className="space-y-0.5">
          <h2 className="text-base sm:text-lg font-extrabold text-[#2B2D42]">
            步驟 3｜分享給家人
          </h2>
          <p className="text-xs sm:text-sm text-[#6B7280] leading-relaxed">
            {summary?.publishStatus === 'PUBLISHED'
              ? '已同步到「家人動態」；若剛修改內容，可點下方按鈕重新分享。'
              : summary || manualTranscript.trim()
                ? '確認上方內容無誤後，點擊下方按鈕即可通知全家人。'
                : '整理好重點或輸入文字後，就可以一鍵分享到「家人動態」。'}
          </p>
        </div>

        {summary?.publishedAt && (
          <p className="text-xs font-semibold text-[#1F7A6F] tabular-nums">
            已由 {summary.publishedByName} 分享於{' '}
            {formatDateTimeTw(summary.publishedAt)}
          </p>
        )}

        <AccessibleButton
          type="button"
          variant={summary || manualTranscript.trim() ? 'orange' : 'secondary'}
          fullWidth
          elderMode={elderMode}
          onClick={handlePublishNow}
          disabled={voicePipelineBusy || (!summary && !manualTranscript.trim())}
        >
          <Send className="h-4 w-4 shrink-0" />
          <span>
            {summary?.publishStatus === 'PUBLISHED'
              ? '更新並重新分享'
              : '分享給家人'}
          </span>
        </AccessibleButton>
      </AccessibleCard>

      {/* ================================================================= */}
      {/* 預設收合之「看診前準備清單」折疊區 */}
      {/* ================================================================= */}
      <section aria-label="看診前準備清單折疊區">
        <AccessibleCard className="p-3.5 sm:p-4 space-y-4">
          <button
            type="button"
            data-testid="toggle-previsit-accordion-btn"
            aria-expanded={preVisitExpanded}
            onClick={() => setPreVisitExpanded((v) => !v)}
            className="w-full min-h-[52px] flex items-center justify-between gap-3 text-left rounded-2xl px-2 py-1 hover:bg-[#FFFBF7] transition-colors"
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <ClipboardList
                className="h-5 w-5 text-[#2A9D8F] shrink-0"
                aria-hidden="true"
              />
              <span className="min-w-0">
                <span className="block text-base font-extrabold text-[#2B2D42] break-words whitespace-normal">
                  看診前準備（提問清單與證件確認）
                </span>
                <span className="block text-xs sm:text-sm text-[#6B7280] break-words whitespace-normal">
                  {activeVisit.doctorQuestions.length > 0
                    ? `已準備 ${activeVisit.doctorQuestions.length} 題醫師提問，點此${preVisitExpanded ? '收合' : '查看'}`
                    : `尚未看診可點此${preVisitExpanded ? '收合' : '展開'}準備`}
                </span>
              </span>
            </span>
            {preVisitExpanded ? (
              <ChevronUp className="h-5 w-5 text-[#2A9D8F] shrink-0" />
            ) : (
              <ChevronDown className="h-5 w-5 text-[#2A9D8F] shrink-0" />
            )}
          </button>

          {preVisitExpanded && (
            <div className="space-y-5 pt-3 border-t border-[#EFE6DD]">
              {/* Guided Prompts */}
              <div className="space-y-3">
                <h3 className="text-base font-extrabold text-[#2B2D42]">
                  三項核心提問方向（選填）
                </h3>
                {activeVisit.guidedPrompts
                  .filter((p) => ACTIVE_GUIDED_PROMPT_KEYS.has(p.promptKey))
                  .map((prompt, index) => (
                    <div
                      key={prompt.promptKey}
                      className="rounded-2xl border border-[#EFE6DD] bg-[#FFFBF7] p-3.5 space-y-2"
                    >
                      <label className="flex items-start gap-2.5 min-h-[44px] py-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={prompt.reviewed}
                          onChange={(e) =>
                            handleUpdateGuidedPrompt(
                              prompt.promptKey,
                              prompt.userResponse,
                              e.target.checked
                            )
                          }
                          className="mt-1 h-5 w-5 rounded border-[#D6C7B8] text-[#2A9D8F] shrink-0"
                        />
                        <span className="text-sm font-bold text-[#2B2D42] break-words whitespace-normal">
                          {index + 1}. {prompt.promptLabel}
                        </span>
                      </label>
                      <input
                        type="text"
                        value={prompt.userResponse}
                        onChange={(e) =>
                          handleUpdateGuidedPrompt(
                            prompt.promptKey,
                            e.target.value,
                            e.target.value.trim().length > 0 || prompt.reviewed
                          )
                        }
                        placeholder="補充想請醫師說明或關注的細節（選填）"
                        className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3.5 min-h-[44px] text-sm text-[#2B2D42]"
                      />
                    </div>
                  ))}

                {preVisitError && (
                  <AccessibleAlert tone="rose">{preVisitError}</AccessibleAlert>
                )}

                <AccessibleButton
                  type="button"
                  variant="secondary"
                  fullWidth
                  elderMode={elderMode}
                  onClick={handleGenerateQuestions}
                  disabled={generatingQuestions}
                >
                  {generatingQuestions ? (
                    <Loader2 className="h-4 w-4 animate-spin shrink-0 text-[#2A9D8F]" />
                  ) : (
                    <Sparkles className="h-4 w-4 shrink-0 text-[#2A9D8F]" />
                  )}
                  <span>
                    {generatingQuestions
                      ? '正在產出 AI 醫師提問清單...'
                      : 'AI 一鍵產出醫師提問清單'}
                  </span>
                </AccessibleButton>

                {preVisitNoApiNotice && (
                  <div
                    role="status"
                    className="rounded-2xl border border-[#F6D5BE] bg-[#FFF4EC] p-4 flex items-center gap-2.5 text-sm font-extrabold text-[#C05621]"
                  >
                    <KeyRound className="h-5 w-5 text-[#E07A38] shrink-0" />
                    <span>{preVisitNoApiNotice}</span>
                  </div>
                )}
              </div>

              {/* Background Reference */}
              {onOpenSelfReportedEditor && (
                <div className="rounded-2xl border border-[#EFE6DD] bg-[#FFFBF7] p-3.5 flex flex-wrap items-center justify-between gap-3 text-sm">
                  <span className="text-[#6B7280] break-words whitespace-normal">
                    已自動帶入 {activeCaree.nickname} 的病史與過敏紀錄
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenSelfReportedEditor(activeCaree.careeId)}
                    className="font-bold text-[#1F7A6F] underline min-h-[44px]"
                  >
                    檢視／補充病史
                  </button>
                </div>
              )}

              {/* Doctor Questions List (checkable in clinic) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-extrabold text-[#2B2D42]">
                    預計詢問醫師清單（問完可直接打勾）
                  </h3>
                  <span className="text-xs font-bold text-[#1F7A6F] tabular-nums">
                    共 {activeVisit.doctorQuestions.length} 項
                  </span>
                </div>

                {activeVisit.doctorQuestions.length === 0 ? (
                  <p className="text-sm text-[#6B7280]">
                    尚無提問項目，可點上方 AI 產出或在下方手動新增。
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {activeVisit.doctorQuestions.map(
                      (q: DoctorQuestion, idx) => (
                        <li
                          key={q.questionId}
                          className="flex items-start justify-between gap-3 rounded-xl border border-[#BBE5DF] bg-[#FFFFFF] p-3.5 text-sm text-[#2B2D42]"
                        >
                          <label className="flex items-start gap-2.5 min-h-[44px] py-1.5 cursor-pointer flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={Boolean(q.checked)}
                              onChange={() =>
                                handleToggleQuestionChecked(q.questionId)
                              }
                              className="mt-0.5 h-5 w-5 rounded border-[#BBE5DF] text-[#2A9D8F] shrink-0"
                            />
                            <span
                              className={`leading-relaxed break-words whitespace-normal ${
                                q.checked ? 'line-through text-[#6B7280]' : ''
                              }`}
                            >
                              <span className="font-mono font-bold text-[#1F7A6F] mr-1">
                                {idx + 1}.
                              </span>
                              {q.text}
                            </span>
                          </label>
                          <button
                            type="button"
                            aria-label="刪除此提問"
                            onClick={() => handleDeleteQuestion(q.questionId)}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#6B7280] hover:text-[#C53030] shrink-0"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </li>
                      )
                    )}
                  </ul>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAddManualQuestion();
                  }}
                  className="flex flex-col sm:flex-row gap-3"
                >
                  <input
                    type="text"
                    value={manualQuestionInput}
                    onChange={(e) => setManualQuestionInput(e.target.value)}
                    placeholder="手動補充一項必問問題..."
                    className="flex-1 min-w-0 rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] px-3.5 min-h-[46px] text-sm text-[#2B2D42]"
                  />
                  <AccessibleButton
                    type="submit"
                    variant="secondary"
                    elderMode={elderMode}
                    disabled={!manualQuestionInput.trim()}
                    className="w-full sm:w-auto shrink-0"
                  >
                    新增
                  </AccessibleButton>
                </form>

                {/* Conversational Refinement */}
                {preVisitError && (
                  <AccessibleAlert
                    tone="rose"
                    onDismiss={() => setPreVisitError(null)}
                  >
                    {preVisitError}
                  </AccessibleAlert>
                )}
                <form
                  onSubmit={handleRefineQuestions}
                  className="flex flex-col sm:flex-row gap-3 pt-1"
                >
                  <div className="flex-1 min-w-0 relative flex items-center">
                    <MessageSquare className="h-4 w-4 text-[#2A9D8F] absolute left-3.5 pointer-events-none" />
                    <input
                      type="text"
                      value={refineInput}
                      onChange={(e) => setRefineInput(e.target.value)}
                      placeholder="微調提問（例：加上詢問抽血檢查）"
                      className="w-full rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] pl-10 pr-3.5 min-h-[46px] text-sm text-[#2B2D42]"
                    />
                  </div>
                  <AccessibleButton
                    type="submit"
                    variant="blue"
                    elderMode={elderMode}
                    disabled={refining || !refineInput.trim()}
                    className="w-full sm:w-auto shrink-0"
                  >
                    {refining ? (
                      <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    ) : (
                      <Send className="h-4 w-4 shrink-0" />
                    )}
                    <span>調整</span>
                  </AccessibleButton>
                </form>
              </div>

              {/* 3-Item Departure Checklist */}
              <div className="rounded-2xl border border-[#F6D5BE] bg-[#FFF4EC] p-4 space-y-3">
                <p className="text-sm font-extrabold text-[#C05621]">
                  出發前行前確認（3 項）
                </p>
                {[
                  {
                    key: 'patientConditionSuitableToGo' as const,
                    label: '已確認就醫者身體狀況適合依原計畫出發',
                  },
                  {
                    key: 'healthCardAndDocumentsReady' as const,
                    label: '已確認健保卡及相關證件',
                  },
                  {
                    key: 'medicationListAndReportsReady' as const,
                    label: '已確認藥物清單及相關檢查資料',
                  },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex items-start gap-3 min-h-[44px] rounded-xl p-2.5 cursor-pointer hover:bg-[#FFFFFF]/70 transition-colors text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={activeVisit.preVisitChecklist[item.key]}
                      onChange={(e) => {
                        setChecklistError(null);
                        onUpdateVisit(activeVisit.visitId, (v) => ({
                          ...v,
                          preVisitChecklist: {
                            ...v.preVisitChecklist,
                            [item.key]: e.target.checked,
                          },
                        }));
                      }}
                      className="mt-0.5 h-5 w-5 rounded border-[#F6D5BE] text-[#2A9D8F] shrink-0"
                    />
                    <span className="text-[#2B2D42] font-semibold leading-relaxed break-words whitespace-normal">
                      {item.label}
                    </span>
                  </label>
                ))}

                {checklistError && (
                  <AccessibleAlert tone="rose">{checklistError}</AccessibleAlert>
                )}
                {preVisitMessage && (
                  <AccessibleAlert tone="mist">{preVisitMessage}</AccessibleAlert>
                )}

                <AccessibleButton
                  type="button"
                  variant="blue"
                  fullWidth
                  elderMode={elderMode}
                  onClick={handleConfirmPreVisit}
                >
                  <Check className="h-4 w-4 shrink-0" />
                  <span>
                    {activeVisit.preVisitConfirmedAt
                      ? '更新行前確認'
                      : '完成行前確認並儲存提問'}
                  </span>
                </AccessibleButton>
              </div>
            </div>
          )}
        </AccessibleCard>
      </section>

      {/* Leave Unsaved Draft Confirmation Sheet */}
      <AccessibleBottomSheet
        open={showLeaveDraftConfirm}
        title="尚有未儲存或未分享的內容"
        subtitle="現在離開將遺失剛輸入或修改中的草稿"
        onClose={() => setShowLeaveDraftConfirm(false)}
      >
        <div className="flex flex-col sm:flex-row gap-3 pt-1">
          <AccessibleButton
            type="button"
            variant="danger"
            elderMode={elderMode}
            className="w-full sm:flex-1"
            onClick={() => {
              setShowLeaveDraftConfirm(false);
              onBackToHome();
            }}
          >
            確認離開
          </AccessibleButton>
          <AccessibleButton
            type="button"
            variant="secondary"
            elderMode={elderMode}
            className="w-full sm:w-auto"
            onClick={() => setShowLeaveDraftConfirm(false)}
          >
            留下繼續編輯
          </AccessibleButton>
        </div>
      </AccessibleBottomSheet>

      {/* Cancel / Delete Visit Confirmation Bottom Sheet */}
      <AccessibleBottomSheet
        open={showCancelConfirm && (allowCancelVisit || Boolean(onDeleteVisit))}
        title={allowCancelVisit ? '確認取消此看診行程？' : '確認刪除此看診紀錄？'}
        subtitle={
          allowCancelVisit
            ? '取消後將從看診清單移除，並同步取消該筆提醒'
            : '刪除後將自家庭月曆與紀錄中永久移除，無法復原'
        }
        onClose={() => setShowCancelConfirm(false)}
      >
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#F5C6C6] bg-[#FDF2F2] p-4 space-y-1.5 text-sm text-[#C53030]">
            <p className="font-bold">
              {activeCaree.nickname} · {activeVisit.hospitalName}{' '}
              {activeVisit.department}
            </p>
            <p className="font-mono text-xs tabular-nums">
              預定時間：{activeVisit.scheduledDate.replaceAll('-', '/')}{' '}
              {formatTimeSlotLabel(activeVisit.timeSlot)} · 陪診人：
              {activeVisit.assignedCompanionName}
            </p>
            {!allowCancelVisit && (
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
              data-testid="confirm-delete-visit-btn"
              className="w-full sm:flex-1"
              onClick={() => {
                if (allowCancelVisit) {
                  onCancelVisit(activeVisit.visitId);
                } else if (onDeleteVisit) {
                  onDeleteVisit(activeVisit.visitId);
                }
                setShowCancelConfirm(false);
                onBackToHome();
              }}
            >
              <Trash2 className="h-4 w-4 shrink-0" />
              <span>{allowCancelVisit ? '確定取消看診' : '確定刪除紀錄'}</span>
            </AccessibleButton>
            <AccessibleButton
              type="button"
              variant="secondary"
              elderMode={elderMode}
              className="w-full sm:w-auto"
              onClick={() => setShowCancelConfirm(false)}
            >
              返回保留
            </AccessibleButton>
          </div>
        </div>
      </AccessibleBottomSheet>
    </div>
  );
}
