'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  MessageCircleHeart,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import { AccessibleButton } from './ui/AccessiblePrimitives';
import { getTodayDateStr } from '@/lib/nhi-calculator';
import {
  formatDailyObservationDraft,
  getDetailedVoiceSupportIssue,
  getInAppBrowserErrorMessage,
  isInAppBrowserUserAgent,
  isPermissionOrInAppError,
  MIC_PERMISSION_DENIED_MESSAGE,
  MIN_RECORDED_AUDIO_BYTES,
  NO_SPEECH_ERROR_MESSAGE,
  pickSupportedRecorderMimeType,
  SHORT_AUDIO_ERROR_MESSAGE,
  stripAudioMimeCodecs,
  VOICE_TIMEOUT_MESSAGE,
} from '@/lib/voice-browser';
import {
  NO_API_KEY_MESSAGE,
  type Caree,
  type CaregiverMember,
  type DailyObservation,
} from '@/lib/types';

export interface DailyRecordHelperPanelProps {
  activeCaree: Caree;
  currentUser: CaregiverMember;
  todayDate?: string;
  isOffline: boolean;
  elderMode: boolean;
  onAddObservation: (obs: Omit<DailyObservation, 'observationId'>) => string;
  onDeleteObservation: (observationId: string) => void;
  onQueueOffline: (item: {
    type: 'OBSERVATION';
    careeId: string;
    label: string;
    payload: Record<string, unknown>;
  }) => void;
  onViewFamilyRecords?: () => void;
}

interface ChatBubble {
  id: string;
  sender: 'helper' | 'user';
  text: string;
  timeLabel: string;
  badge?: string;
  savedObservationId?: string;
  deleted?: boolean;
  interceptedText?: string;
  interceptResolved?: 'DISMISSED' | 'FORCE_SAVED';
}

interface LastRecordedDailyAudio {
  audioBase64: string;
  mimeType: string;
}

const HELPER_WELCOME_TEXT =
  '點上方大按鈕直接講話，或直接在下方打字即可存入今日紀錄。';

const TOUCH_SAFE =
  'touch-manipulation select-none [-webkit-tap-highlight-color:transparent]';

/**
 * 偵測使用者是否誤將「日常紀錄小幫手」當作聊天／問答／摘要機器人使用
 */
function detectLikelyChatOrQuestion(text: string): {
  isLikelyChatOrQuery: boolean;
  reason: string;
} {
  const clean = text.trim();
  if (!clean) return { isLikelyChatOrQuery: false, reason: '' };

  if (
    /(幫我摘要|幫我整理|幫我查|幫我找|幫我看|幫我總結|摘要一下|整理一下|查詢|查一下|列出|告訴我|最近狀況|整體狀況|狀況如何)/.test(
      clean
    )
  ) {
    return {
      isLikelyChatOrQuery: true,
      reason: '指令或摘要查詢',
    };
  }

  if (
    /(請問|為什麼|怎麼辦|該怎麼|要不要|可不可以|能不能|可以吃|吃什麼|建議|診斷|藥怎麼吃|哪裡有|有沒有)/.test(
      clean
    ) ||
    /[?？]$/.test(clean) ||
    /(嗎|呢)[!！。]?$/.test(clean)
  ) {
    return {
      isLikelyChatOrQuery: true,
      reason: '提問或尋求回覆',
    };
  }

  if (
    /^(你好|您好|哈囉|嗨|hi|hello|早安|午安|晚安|謝謝|感謝|測試|test|在嗎)[!！。~～]*$/i.test(
      clean
    )
  ) {
    return {
      isLikelyChatOrQuery: true,
      reason: '打招呼語句',
    };
  }

  return { isLikelyChatOrQuery: false, reason: '' };
}

function nowTimeStr() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * 單一職責元件：「語音記日常」（高齡友善一鍵語音記日常・Android/iOS 全相容・防問答攔截）
 * 專為 360px 手機與「大字模式」設計單欄大字按鈕與高亮儲存確認區
 */
export default function DailyRecordHelperPanel({
  activeCaree,
  currentUser,
  todayDate,
  isOffline,
  elderMode,
  onAddObservation,
  onDeleteObservation,
  onQueueOffline,
  onViewFamilyRecords,
}: DailyRecordHelperPanelProps) {
  const effectiveToday = todayDate || getTodayDateStr();
  const [messages, setMessages] = useState<ChatBubble[]>([
    {
      id: 'welcome-daily',
      sender: 'helper',
      text: HELPER_WELCOME_TEXT,
      timeLabel: nowTimeStr(),
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isEncoding, setIsEncoding] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [organizingDraft, setOrganizingDraft] = useState(false);
  const [transcribingSeconds, setTranscribingSeconds] = useState(1);
  const [pendingVoiceDraft, setPendingVoiceDraft] = useState<string | null>(
    null
  );
  const [pendingCategoryTag, setPendingCategoryTag] = useState<string | null>(
    null
  );
  const [voiceNoteError, setVoiceNoteError] = useState<string | null>(null);
  const [environmentWarning, setEnvironmentWarning] = useState<string | null>(
    null
  );
  const [lastAudio, setLastAudio] = useState<LastRecordedDailyAudio | null>(
    null
  );
  const [canRetryTranscribe, setCanRetryTranscribe] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const chatStreamRef = useRef<HTMLDivElement | null>(null);
  const draftCardRef = useRef<HTMLDivElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const fileReaderRef = useRef<FileReader | null>(null);
  const startingRef = useRef(false);
  const sendingTextRef = useRef(false);
  const committingDraftRef = useRef(false);
  const didMountRef = useRef(false);
  const mountedRef = useRef(true);
  const msgSeqRef = useRef(1);

  const isBusy = isEncoding || transcribing || organizingDraft;

  const checkEnvironment = useCallback((): string | null => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
      return null;
    }
    const issue = getDetailedVoiceSupportIssue({
      userAgent: navigator.userAgent || '',
      hasMediaDevices: Boolean(navigator.mediaDevices?.getUserMedia),
      hasMediaRecorder: typeof MediaRecorder !== 'undefined',
    });
    setEnvironmentWarning(issue);
    return issue;
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      checkEnvironment();
    }, 0);
    return () => window.clearTimeout(id);
  }, [checkEnvironment]);

  useEffect(() => {
    if (!isBusy) return;
    const startedAt = Date.now();
    const resetId = window.setTimeout(() => {
      setTranscribingSeconds(1);
    }, 0);
    const id = window.setInterval(() => {
      setTranscribingSeconds(
        Math.max(1, Math.floor((Date.now() - startedAt) / 1000) + 1)
      );
    }, 1000);
    return () => {
      window.clearTimeout(resetId);
      window.clearInterval(id);
    };
  }, [isBusy]);

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    const container = chatStreamRef.current;
    if (container) {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, [messages.length, pendingVoiceDraft, isBusy]);

  const releaseMicrophoneTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      if (fileReaderRef.current) {
        try {
          fileReaderRef.current.abort();
        } catch {
          // Ignore
        }
        fileReaderRef.current = null;
      }
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== 'inactive'
      ) {
        try {
          mediaRecorderRef.current.onstop = null;
          mediaRecorderRef.current.onerror = null;
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore stop errors on unmount
        }
      }
      mediaRecorderRef.current = null;
      chunksRef.current = [];
      releaseMicrophoneTracks();
    };
  }, [releaseMicrophoneTracks]);

  const appendBubble = useCallback(
    (bubble: Omit<ChatBubble, 'id' | 'timeLabel'>) => {
      setMessages((prev) => [
        ...prev,
        {
          ...bubble,
          id: `dmsg-${msgSeqRef.current++}`,
          timeLabel: nowTimeStr(),
        },
      ]);
    },
    []
  );

  const applyTranscriptToDraft = useCallback((rawTranscript: string) => {
    setOrganizingDraft(true);
    const formatted = formatDailyObservationDraft(rawTranscript);
    setPendingVoiceDraft(formatted.cleanedText);
    setPendingCategoryTag(formatted.categoryTag);
    setOrganizingDraft(false);
    window.setTimeout(() => {
      draftCardRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }, 80);
  }, []);

  const commitObservation = (
    content: string,
    inputType: 'TEXT' | 'VOICE_STT',
    aiAssisted: boolean
  ) => {
    const clean = content.trim();
    if (!clean) return;
    const nowIso = new Date().toISOString();

    if (isOffline) {
      onQueueOffline({
        type: 'OBSERVATION',
        careeId: activeCaree.careeId,
        label: `日常紀錄暫存（${activeCaree.nickname}）`,
        payload: {
          recordedDate: effectiveToday,
          recordedAt: nowIso,
          inputType,
          authorUserId: currentUser.userId,
          authorName: currentUser.displayName,
          content: clean,
          aiAssisted,
        },
      });
      appendBubble({
        sender: 'helper',
        text: `目前處於離線狀態，已先幫您把這則紀錄暫存在本機，恢復網路後就會自動同步到「${activeCaree.nickname}」的家人共同紀錄喔！`,
      });
      return;
    }

    const createdId = onAddObservation({
      careeId: activeCaree.careeId,
      recordedDate: effectiveToday,
      recordedAt: nowIso,
      inputType,
      authorUserId: currentUser.userId,
      authorName: currentUser.displayName,
      content: clean,
      synced: true,
      aiAssisted,
    });

    appendBubble({
      sender: 'helper',
      text: `已幫您記錄完成並同步給家人！這則${
        inputType === 'VOICE_STT' ? '語音' : '文字'
      }紀錄已壓上日期 ${effectiveToday.replaceAll('-', '/')} 並存入「${
        activeCaree.nickname
      }」的家人共同紀錄與家人動態（看診前也會自動帶入參考）。`,
      savedObservationId: createdId,
    });
  };

  const handleUndoSavedBubble = (bubbleId: string, observationId: string) => {
    onDeleteObservation(observationId);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === bubbleId
          ? {
              ...m,
              deleted: true,
              text: '已為您從家人共同紀錄刪除此筆紀錄！',
            }
          : m
      )
    );
  };

  const handleResolveIntercept = (
    bubbleId: string,
    action: 'DISMISSED' | 'FORCE_SAVED',
    text: string
  ) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === bubbleId ? { ...m, interceptResolved: action } : m
      )
    );
    if (action === 'FORCE_SAVED') {
      commitObservation(text, 'TEXT', false);
    } else {
      appendBubble({
        sender: 'helper',
        text: '好的，這句沒有存入日常紀錄喔！有身體感受或照護觀察需要記下來時，再直接講話或傳給我就可以了。',
      });
    }
  };

  const handleSendText = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isBusy || sendingTextRef.current) return;
    const trimmed = inputText.replace(/[\u200B-\u200D\uFEFF\u2060]/g, '').trim();
    if (!trimmed) return;
    sendingTextRef.current = true;
    try {
      setVoiceNoteError(null);
      appendBubble({ sender: 'user', text: trimmed, badge: '文字訊息' });
      setInputText('');

      const check = detectLikelyChatOrQuestion(trimmed);
      if (check.isLikelyChatOrQuery) {
        appendBubble({
          sender: 'helper',
          badge: '未存入提醒 · 非對話問答機器人',
          text: `提醒您：我不是對話或問答軟體，無法回答問題或幫您即時產出摘要喔！我只能單純幫您把「日常身體感受與觀察」存進時間軸。\n\n您剛剛輸入的內容偵測為「${check.reason}」，因此【尚未存入】「${activeCaree.nickname}」的日常紀錄。\n• 若想回顧歷次紀錄，請切換上方「家人共同紀錄」分頁。\n• 若這確實是您想保留的觀察筆記，請再點下方「仍要存入這筆紀錄」。`,
          interceptedText: trimmed,
        });
        return;
      }

      commitObservation(trimmed, 'TEXT', false);
    } finally {
      window.setTimeout(() => {
        sendingTextRef.current = false;
      }, 150);
    }
  };

  const transcribeDailyAudio = useCallback(
    async (audio: LastRecordedDailyAudio) => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const fetchController = new AbortController();
      abortControllerRef.current = fetchController;
      const fetchTimeoutId = window.setTimeout(
        () => fetchController.abort(),
        18_000
      );

      setVoiceNoteError(null);
      setCanRetryTranscribe(false);
      setTranscribing(true);

      try {
        const res = await fetch('/api/v1/audio/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: fetchController.signal,
          body: JSON.stringify({
            audioBase64: audio.audioBase64,
            mimeType: audio.mimeType,
            contextHint: `被照護者：${activeCaree.nickname}，高齡長輩與家庭日常身體感受口述紀錄（支援國語、台語與國台語夾雜，請轉寫為台灣繁體中文）`,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          apiKeyMissing?: boolean;
          tooShort?: boolean;
          error?: string;
          transcript?: string;
        };
        if (!mountedRef.current || abortControllerRef.current !== fetchController) return;

        if (data.apiKeyMissing) {
          setVoiceNoteError(NO_API_KEY_MESSAGE);
          setCanRetryTranscribe(true);
          return;
        }

        if (res.status === 422) {
          setVoiceNoteError(
            data.tooShort
              ? data.error || SHORT_AUDIO_ERROR_MESSAGE
              : NO_SPEECH_ERROR_MESSAGE
          );
          setCanRetryTranscribe(!data.tooShort);
          return;
        }

        if (!res.ok || !data.transcript) {
          setVoiceNoteError(
            data.error || '語音辨識暫時無法完成，請點「重新轉寫」或改以文字傳送。'
          );
          setCanRetryTranscribe(true);
          return;
        }

        appendBubble({
          sender: 'user',
          text: '（已完成國台語語音錄製，自動轉寫繁體中文）',
          badge: '國台語語音',
        });
        setCanRetryTranscribe(false);
        // 轉寫成功後釋放暫存 Base64 音訊
        setLastAudio(null);
        applyTranscriptToDraft(String(data.transcript));
      } catch (err) {
        if (!mountedRef.current || abortControllerRef.current !== fetchController) return;
        const isAbort =
          err instanceof DOMException && err.name === 'AbortError';
        setVoiceNoteError(
          isAbort
            ? VOICE_TIMEOUT_MESSAGE
            : '語音轉文字服務暫時無法連線，請稍後點「重新轉寫」或改以文字傳送。'
        );
        setCanRetryTranscribe(true);
      } finally {
        window.clearTimeout(fetchTimeoutId);
        if (abortControllerRef.current === fetchController) {
          abortControllerRef.current = null;
          if (mountedRef.current) {
            setTranscribing(false);
          }
        }
      }
    },
    [activeCaree.nickname, appendBubble, applyTranscriptToDraft]
  );

  const startVoiceRecording = async () => {
    if (isBusy || recording || startingRef.current) return;
    startingRef.current = true;
    setVoiceNoteError(null);
    setCanRetryTranscribe(false);
    setPendingVoiceDraft(null);
    setPendingCategoryTag(null);

    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    const supportIssue = checkEnvironment();
    if (supportIssue) {
      startingRef.current = false;
      setVoiceNoteError(supportIssue);
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (constraintErr) {
        if (
          constraintErr instanceof DOMException &&
          constraintErr.name === 'OverconstrainedError'
        ) {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } else {
          throw constraintErr;
        }
      }

      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;

      const supportedType = pickSupportedRecorderMimeType((t) =>
        typeof MediaRecorder !== 'undefined' &&
        typeof MediaRecorder.isTypeSupported === 'function'
          ? MediaRecorder.isTypeSupported(t)
          : false
      );

      let recorder: MediaRecorder;
      try {
        recorder = supportedType
          ? new MediaRecorder(stream, { mimeType: supportedType })
          : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onerror = () => {
        releaseMicrophoneTracks();
        chunksRef.current = [];
        mediaRecorderRef.current = null;
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        if (!mountedRef.current) return;
        setRecording(false);
        setIsEncoding(false);
        setVoiceNoteError('麥克風錄音發生異常，請重新錄音或改用文字傳訊。');
      };

      recorder.onstop = () => {
        releaseMicrophoneTracks();
        const savedChunks = chunksRef.current;
        chunksRef.current = [];
        mediaRecorderRef.current = null;
        if (!mountedRef.current) return;

        try {
          const rawMime = recorder.mimeType || supportedType || 'audio/webm';
          const cleanMime = stripAudioMimeCodecs(rawMime);
          const blob = new Blob(savedChunks, { type: cleanMime });

          if (blob.size === 0 || blob.size < MIN_RECORDED_AUDIO_BYTES) {
            setIsEncoding(false);
            setVoiceNoteError(SHORT_AUDIO_ERROR_MESSAGE);
            setLastAudio(null);
            setCanRetryTranscribe(false);
            return;
          }

          if (fileReaderRef.current) {
            try {
              fileReaderRef.current.abort();
            } catch {
              // Ignore
            }
          }
          const reader = new FileReader();
          fileReaderRef.current = reader;
          reader.onerror = () => {
            if (fileReaderRef.current === reader) fileReaderRef.current = null;
            if (!mountedRef.current) return;
            setIsEncoding(false);
            setTranscribing(false);
            setVoiceNoteError('音訊檔案讀取失敗，請重新錄音或改用文字輸入。');
          };
          reader.onloadend = () => {
            if (fileReaderRef.current === reader) fileReaderRef.current = null;
            if (!mountedRef.current) return;
            setIsEncoding(false);
            const dataUrl = typeof reader.result === 'string' ? reader.result : '';
            const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';

            if (!base64) {
              setVoiceNoteError('未能取得錄音內容，請再試一次或改用文字傳訊。');
              return;
            }

            if (isOffline) {
              onQueueOffline({
                type: 'OBSERVATION',
                careeId: activeCaree.careeId,
                label: `離線語音紀錄（${activeCaree.nickname}）`,
                payload: {
                  recordedDate: effectiveToday,
                  recordedAt: new Date().toISOString(),
                  inputType: 'VOICE_STT',
                  authorUserId: currentUser.userId,
                  authorName: currentUser.displayName,
                  audioBase64: base64,
                  mimeType: cleanMime,
                },
              });
              appendBubble({
                sender: 'user',
                text: '（已傳送一段語音訊息）',
                badge: '離線語音',
              });
              appendBubble({
                sender: 'helper',
                text: '已將您的語音先暫存於本機，等恢復網路後將自動轉成繁體中文並歸檔至家人共同紀錄！',
              });
              return;
            }

            const audioPayload: LastRecordedDailyAudio = {
              audioBase64: base64,
              mimeType: cleanMime,
            };
            setLastAudio(audioPayload);
            void transcribeDailyAudio(audioPayload);
          };
          reader.readAsDataURL(blob);
        } catch {
          if (!mountedRef.current) return;
          setIsEncoding(false);
          setVoiceNoteError('處理錄音檔案失敗，請重新錄音或改用文字傳訊。');
        }
      };

      mediaRecorderRef.current = recorder;
      // 250ms 分段寫入，防止 Android 產生 0KB 空檔
      recorder.start(250);
      setRecording(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      releaseMicrophoneTracks();
      if (isInAppBrowserUserAgent(ua)) {
        setVoiceNoteError(getInAppBrowserErrorMessage(ua));
      } else if (isPermissionOrInAppError(err, ua)) {
        setVoiceNoteError(MIC_PERMISSION_DENIED_MESSAGE);
      } else {
        setVoiceNoteError(
          '無法開啟裝置麥克風（可能未授權或無麥克風），請確認瀏覽器麥克風權限，或直接於下方輸入框改傳文字訊息！'
        );
      }
    } finally {
      startingRef.current = false;
    }
  };

  const stopVoiceRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      setIsEncoding(true);
      try {
        if (rec.state === 'recording') {
          rec.requestData();
        }
      } catch {
        // Ignore browsers where requestData is unsupported
      }
      rec.stop();
    } else {
      releaseMicrophoneTracks();
    }
    setRecording(false);
  };

  const handleConfirmVoiceDraft = () => {
    if (isBusy || committingDraftRef.current) return;
    const confirmed = (pendingVoiceDraft ?? '')
      .replace(/[\u200B-\u200D\uFEFF\u2060]/g, '')
      .trim();
    if (!confirmed) return;
    committingDraftRef.current = true;
    try {
      setPendingVoiceDraft(null);
      setPendingCategoryTag(null);
      setLastAudio(null);
      commitObservation(confirmed, 'VOICE_STT', true);
    } finally {
      window.setTimeout(() => {
        committingDraftRef.current = false;
      }, 200);
    }
  };

  const displayVoiceError = voiceNoteError || environmentWarning;

  return (
    <section
      data-testid="daily-record-helper-panel"
      className="rounded-3xl border border-[#EFE6DD] bg-[#FFFFFF] overflow-hidden shadow-[0_3px_14px_rgba(43,45,66,0.05)] flex flex-col min-w-0"
    >
      {/* Compact Warm Header */}
      <div className="bg-gradient-to-r from-[#FFF4EC] via-[#FFEAD9] to-[#FDE2CC] px-3.5 sm:px-4 py-3 border-b border-[#F6D5BE]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="relative h-10 w-10 rounded-2xl bg-[#FFFFFF] border border-[#F6D5BE] flex items-center justify-center shadow-xs shrink-0">
            <MessageCircleHeart className="h-5 w-5 text-[#E07A38]" />
            <Sparkles className="h-3 w-3 text-[#2A9D8F] absolute -top-1 -right-1" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-sm sm:text-base font-extrabold text-[#2B2D42] break-words whitespace-normal leading-snug">
              記下今日感受（{effectiveToday.replaceAll('-', '/')}）
            </h1>
          </div>
        </div>
      </div>

      {/* Non-Medical + Non-Chatbot Disclaimer Strip */}
      <div className="bg-[#FFF9F2] border-b border-[#EFE6DD] px-3.5 py-2 flex items-start gap-2 text-xs font-bold text-[#9A4A18]">
        <ShieldAlert className="h-4 w-4 text-[#E07A38] shrink-0 mt-0.5" />
        <span className="min-w-0 flex-1 break-words whitespace-normal leading-relaxed">
          非醫療諮詢・非問答機器人｜僅協助儲存日常身體感受，不提供對話摘要或醫療建議
        </span>
      </div>

      {/* Above-the-Fold Elder-Friendly Voice Hero Dock (Immediately visible at 360px Elder Mode) */}
      <div className="bg-[#FFFFFF] border-b border-[#EFE6DD] px-3 sm:px-4 py-3 space-y-2.5">
        {recording ? (
          <div className="flex flex-col gap-2.5 rounded-2xl bg-[#FFF4EC] border-2 border-[#E07A38] px-3.5 py-3">
            <div className="flex items-center gap-2 text-sm sm:text-base font-extrabold text-[#C05621] min-w-0">
              <span className="h-3 w-3 rounded-full bg-[#E07A38] animate-pulse shrink-0" />
              <span className="break-words whitespace-normal tabular-nums">
                國台語收音中（{recordingSeconds} 秒）...請自然說出今天的感受
              </span>
            </div>
            <AccessibleButton
              type="button"
              variant="danger"
              fullWidth
              elderMode={elderMode}
              data-testid="daily-voice-stop-btn"
              className={`min-h-[52px] font-extrabold ${TOUCH_SAFE}`}
              onClick={stopVoiceRecording}
            >
              <span>⏹️ 講完了，自動轉文字（{recordingSeconds} 秒）</span>
            </AccessibleButton>
          </div>
        ) : (
          <AccessibleButton
            type="button"
            variant="orange"
            fullWidth
            elderMode={elderMode}
            data-testid="daily-voice-record-btn"
            disabled={isBusy}
            onClick={startVoiceRecording}
            className={`min-h-[54px] font-extrabold ${TOUCH_SAFE}`}
          >
            {isBusy ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin shrink-0" />
                <span>
                  {isEncoding
                    ? '⏳ 正在準備音檔...'
                    : transcribing
                      ? '⏳ 國台語語音轉繁體中文中...'
                      : '正在整理文字...'}
                </span>
              </>
            ) : (
              <span>🎙️ 按這裡開始講話</span>
            )}
          </AccessibleButton>
        )}

        {/* Stage 3 & 4 Transcribing / Auto-Organizing Indicator */}
        {isBusy && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-2xl border border-[#BBE5DF] bg-[#EBF8F6] px-4 py-3 space-y-2 max-w-full"
          >
            <div className="flex items-start gap-2.5 text-sm font-bold text-[#1F7A6F]">
              <Loader2 className="h-4 w-4 animate-spin text-[#2A9D8F] shrink-0 mt-1" />
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="break-words whitespace-normal leading-relaxed">
                  {isEncoding
                    ? '⏳ 正在準備音檔，即將轉成文字...'
                    : transcribing
                      ? `⏳ 國台語語音轉繁體中文中...（已等待 ${transcribingSeconds} 秒）`
                      : '正在整理文字...'}
                </p>
                <p className="text-xs font-medium text-[#1F7A6F]">
                  處理期間已鎖定錄音與送出按鈕，請稍候片刻
                </p>
              </div>
            </div>
            <div className="h-2 w-full rounded-full bg-[#D2EEEA] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#2A9D8F] transition-all duration-700 ease-out"
                style={{
                  width: `${Math.min(92, Math.max(12, transcribingSeconds * 9))}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Voice-to-Text Auto-Formatted Daily Observation Confirmation Card */}
        {pendingVoiceDraft !== null && (
          <div
            ref={draftCardRef}
            data-testid="voice-draft-preview-card"
            className="rounded-2xl border border-[#2A9D8F] bg-[#FFFFFF] p-4 shadow-sm space-y-3 min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs sm:text-sm font-extrabold text-[#1F7A6F] flex items-start gap-1.5 break-words whitespace-normal leading-snug">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#2A9D8F]" />
                <span>已轉成繁體中文並整理好日常紀錄：</span>
              </p>
              {pendingCategoryTag && (
                <span
                  data-testid="voice-draft-category-tag"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#BBE5DF] bg-[#EBF8F6] px-2.5 py-1 text-xs font-extrabold text-[#1F7A6F] shrink-0"
                >
                  <Tag className="h-3 w-3 shrink-0" />
                  <span>{pendingCategoryTag}</span>
                </span>
              )}
            </div>

            <textarea
              data-testid="voice-draft-textarea"
              rows={3}
              maxLength={1000}
              disabled={isBusy}
              value={pendingVoiceDraft}
              onChange={(e) => setPendingVoiceDraft(e.target.value)}
              className={`w-full rounded-xl border border-[#BBE5DF] bg-[#FFFBF7] px-3 py-2.5 text-[#2B2D42] leading-relaxed ${
                elderMode ? 'text-base' : 'text-sm sm:text-base'
              }`}
            />
            <div className="flex flex-col sm:flex-row gap-2.5">
              <AccessibleButton
                type="button"
                variant="blue"
                elderMode={elderMode}
                disabled={isBusy || !pendingVoiceDraft.trim()}
                data-testid="confirm-voice-draft-btn"
                className={`w-full sm:flex-1 min-h-[52px] font-extrabold shadow-[0_4px_14px_rgba(42,157,143,0.3)] ${TOUCH_SAFE}`}
                onClick={handleConfirmVoiceDraft}
              >
                <span>✅ 確認儲存並同步給家人</span>
              </AccessibleButton>
              <AccessibleButton
                type="button"
                variant="secondary"
                elderMode={elderMode}
                disabled={isBusy}
                data-testid="cancel-voice-draft-btn"
                className={`w-full sm:w-auto min-h-[48px] px-4 ${TOUCH_SAFE}`}
                onClick={() => {
                  setPendingVoiceDraft(null);
                  setPendingCategoryTag(null);
                }}
              >
                <RotateCcw className="h-4 w-4 shrink-0" />
                <span>取消重錄</span>
              </AccessibleButton>
            </div>
          </div>
        )}

        {/* Voice Error / In-App Browser Guard Feedback */}
        {displayVoiceError && (
          <div
            role="alert"
            data-testid="daily-voice-error"
            className="rounded-2xl border border-[#F5C6C6] bg-[#FDF2F2] p-3.5 text-xs sm:text-sm font-semibold text-[#C53030] leading-relaxed break-words whitespace-normal space-y-2.5"
          >
            <p>{displayVoiceError}</p>
            <div className="flex flex-col sm:flex-row gap-2">
              {canRetryTranscribe && lastAudio && (
                <AccessibleButton
                  type="button"
                  variant="orange"
                  elderMode={elderMode}
                  disabled={isBusy}
                  data-testid="daily-retry-transcribe-btn"
                  className={`w-full sm:w-auto min-h-[44px] ${TOUCH_SAFE}`}
                  onClick={() => void transcribeDailyAudio(lastAudio)}
                >
                  <RefreshCw className="h-4 w-4 shrink-0" />
                  <span>重新轉寫</span>
                </AccessibleButton>
              )}
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  textInputRef.current?.focus();
                  textInputRef.current?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'center',
                  });
                }}
                className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#2A9D8F] bg-[#EBF8F6] hover:bg-[#DDF2EE] px-3.5 min-h-[44px] text-xs sm:text-sm font-bold text-[#1F7A6F] ${TOUCH_SAFE}`}
              >
                <span>改用文字輸入</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setVoiceNoteError(null);
                  checkEnvironment();
                }}
                className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#F5C6C6] bg-[#FFFFFF] hover:bg-[#FFF5F5] px-3.5 min-h-[44px] text-xs sm:text-sm font-bold text-[#C53030] ${TOUCH_SAFE}`}
              >
                <RotateCcw className="h-4 w-4 shrink-0" />
                <span>重新檢查並重試</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Recording Stream & Samples */}
      <div
        ref={chatStreamRef}
        className="max-h-[340px] sm:max-h-[380px] overflow-y-auto overflow-x-hidden px-3 sm:px-4 py-3.5 space-y-3 bg-[#FFFBF7]"
      >
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex items-end gap-2 min-w-0 ${
              m.sender === 'user' ? 'justify-end' : 'justify-start'
            }`}
          >
            {m.sender === 'helper' && (
              <span className="h-8 w-8 rounded-full bg-[#FFF4EC] border border-[#F6D5BE] flex items-center justify-center shrink-0">
                {m.interceptedText ? (
                  <AlertTriangle className="h-4 w-4 text-[#E07A38]" />
                ) : (
                  <MessageCircleHeart className="h-4 w-4 text-[#E07A38]" />
                )}
              </span>
            )}
            <div
              className={`min-w-0 max-w-[88%] rounded-2xl px-3.5 py-2.5 shadow-xs space-y-2 ${
                m.sender === 'user'
                  ? 'bg-[#EBF8F6] text-[#1D3B38] rounded-br-sm border border-[#BBE5DF]'
                  : m.interceptedText
                    ? 'bg-[#FFFDF6] text-[#5C3A0F] rounded-bl-sm border-2 border-[#F4A261]'
                    : 'bg-[#FFFFFF] text-[#2B2D42] rounded-bl-sm border border-[#EFE6DD]'
              }`}
            >
              {m.badge && (
                <span
                  className={`block text-xs font-bold break-words whitespace-normal ${
                    m.interceptedText ? 'text-[#C05621]' : 'text-[#1F7A6F]'
                  }`}
                >
                  {m.badge}
                </span>
              )}
              <p
                className={`leading-relaxed whitespace-pre-line break-words ${
                  elderMode ? 'text-base' : 'text-sm'
                }`}
              >
                {m.text}
              </p>

              {/* Intercepted Question/Command Action Buttons (Single-column on mobile) */}
              {m.interceptedText && !m.interceptResolved && (
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      handleResolveIntercept(m.id, 'DISMISSED', m.interceptedText!)
                    }
                    className={`w-full sm:w-auto rounded-xl bg-[#2A9D8F] hover:bg-[#1F7A6F] text-white px-3.5 min-h-[44px] text-xs sm:text-sm font-bold transition-colors ${TOUCH_SAFE}`}
                  >
                    好的，不用存檔
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleResolveIntercept(
                        m.id,
                        'FORCE_SAVED',
                        m.interceptedText!
                      )
                    }
                    className={`w-full sm:w-auto rounded-xl border border-[#F6D5BE] bg-[#FFFFFF] hover:bg-[#FFF4EC] text-[#C05621] px-3.5 min-h-[44px] text-xs sm:text-sm font-bold transition-colors ${TOUCH_SAFE}`}
                  >
                    仍要存入這筆紀錄
                  </button>
                </div>
              )}

              {/* Instant Undo + Quick Jump to Family Records */}
              {m.savedObservationId && !m.deleted && (
                <div className="pt-2 border-t border-[#F5EDE4] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleUndoSavedBubble(m.id, m.savedObservationId!)
                    }
                    className={`inline-flex items-center gap-1.5 min-h-[44px] text-xs sm:text-sm font-bold text-[#C53030] hover:underline ${TOUCH_SAFE}`}
                  >
                    <Trash2 className="h-3.5 w-3.5 shrink-0" />
                    <span>誤記了？立即刪除</span>
                  </button>
                  {onViewFamilyRecords && (
                    <button
                      type="button"
                      onClick={onViewFamilyRecords}
                      className={`inline-flex items-center gap-1.5 min-h-[44px] text-xs sm:text-sm font-bold text-[#1F7A6F] hover:underline ${TOUCH_SAFE}`}
                    >
                      <span>查看家人共同紀錄</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                    </button>
                  )}
                </div>
              )}

              <p className="text-xs text-[#6B7280] text-right font-mono tabular-nums">
                {m.timeLabel}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Bottom Secondary Text Input Composer */}
      <div className="bg-[#FFFFFF] border-t border-[#EFE6DD] px-3 sm:px-4 py-3 space-y-2">
        <form onSubmit={handleSendText} className="flex items-center gap-2">
          <input
            ref={textInputRef}
            type="text"
            maxLength={1000}
            data-testid="daily-text-input"
            value={inputText}
            disabled={isBusy}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="或直接輸入文字感受（純紀錄）..."
            className="flex-1 min-w-0 rounded-xl border border-[#EFE6DD] bg-[#FFFBF7] px-3 min-h-[46px] text-base text-[#2B2D42] disabled:opacity-50"
          />
          <button
            type="submit"
            data-testid="daily-text-submit-btn"
            disabled={isBusy || !inputText.trim()}
            aria-label="傳送文字紀錄"
            className={`min-h-[46px] min-w-[48px] px-3 rounded-xl bg-[#2A9D8F] text-white hover:bg-[#1F7A6F] disabled:opacity-40 flex items-center justify-center shrink-0 transition-colors ${TOUCH_SAFE}`}
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </section>
  );
}
