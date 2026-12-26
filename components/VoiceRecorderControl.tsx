'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { AccessibleButton } from './ui/AccessiblePrimitives';
import {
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
import { NO_API_KEY_MESSAGE } from '@/lib/types';

export interface RecordedAudioPayload {
  audioBase64: string;
  mimeType: string;
  durationSeconds: number;
  objectUrl: string;
  byteLength: number;
}

export interface TranscribedAudioResult {
  transcript: string;
  payload: RecordedAudioPayload;
}

interface VoiceRecorderControlProps {
  label?: string;
  helperText?: string;
  elderMode?: boolean;
  autoTranscribe?: boolean;
  contextHint?: string;
  isOffline?: boolean;
  isProcessing?: boolean;
  processingLabel?: string;
  idleButtonLabel?: string;
  stopButtonLabel?: string;
  disabled?: boolean;
  flat?: boolean;
  hero?: boolean;
  onRecordingComplete?: (payload: RecordedAudioPayload) => void;
  onTranscribed?: (result: TranscribedAudioResult) => void;
  onTranscribeError?: (message: string) => void;
  onTranscribingChange?: (transcribing: boolean) => void;
  onClear?: () => void;
}

const TOUCH_SAFE_BTN =
  'touch-manipulation select-none [-webkit-tap-highlight-color:transparent]';

export default function VoiceRecorderControl({
  label = '語音錄製',
  helperText = '支援台灣國語、台語（閩南語）及國台語夾雜，停止錄音後自動轉為繁體中文',
  elderMode = false,
  autoTranscribe = true,
  contextHint,
  isOffline = false,
  isProcessing = false,
  processingLabel = '✨ AI 一鍵整理重點中...',
  idleButtonLabel = '🎙️ 開始語音輸入',
  stopButtonLabel = '⏹️ 停止並自動轉文字',
  disabled = false,
  flat = false,
  hero = false,
  onRecordingComplete,
  onTranscribed,
  onTranscribeError,
  onTranscribingChange,
  onClear,
}: VoiceRecorderControlProps) {
  const [status, setStatus] = useState<
    'idle' | 'recording' | 'paused' | 'recorded'
  >('idle');
  const [seconds, setSeconds] = useState(0);
  const [isEncoding, setIsEncoding] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [processingSeconds, setProcessingSeconds] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [environmentWarning, setEnvironmentWarning] = useState<string | null>(
    null
  );
  const [canRetryTranscribe, setCanRetryTranscribe] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [lastPayload, setLastPayload] = useState<RecordedAudioPayload | null>(
    null
  );

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const secondsRef = useRef(0);
  const previewUrlRef = useRef<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const fileReaderRef = useRef<FileReader | null>(null);
  const startingRef = useRef(false);
  const mountedRef = useRef(true);

  const isBusy = isProcessing || isTranscribing || isEncoding;
  const controlsLocked = isBusy || disabled;

  useEffect(() => {
    onTranscribingChange?.(isTranscribing || isEncoding);
  }, [isTranscribing, isEncoding, onTranscribingChange]);

  const checkEnvironmentSupport = useCallback((): string | null => {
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
      checkEnvironmentSupport();
    }, 0);
    return () => window.clearTimeout(id);
  }, [checkEnvironmentSupport]);

  useEffect(() => {
    if (!isBusy) return;
    const startedAt = Date.now();
    const resetId = window.setTimeout(() => {
      setProcessingSeconds(1);
    }, 0);
    const intervalId = window.setInterval(() => {
      setProcessingSeconds(
        Math.max(1, Math.floor((Date.now() - startedAt) / 1000) + 1)
      );
    }, 1000);
    return () => {
      window.clearTimeout(resetId);
      window.clearInterval(intervalId);
    };
  }, [isBusy]);

  const releaseMicrophoneTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore already-stopped track errors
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
          // Ignore FileReader abort errors
        }
        fileReaderRef.current = null;
      }
      const rec = mediaRecorderRef.current;
      if (rec && rec.state !== 'inactive') {
        try {
          rec.onstop = null;
          rec.onerror = null;
          rec.stop();
        } catch {
          // Ignore recorder stop errors on unmount
        }
      }
      mediaRecorderRef.current = null;
      chunksRef.current = [];
      releaseMicrophoneTracks();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, [releaseMicrophoneTracks]);

  const startTimer = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      secondsRef.current += 1;
      setSeconds(secondsRef.current);
    }, 1000);
  };

  const stopTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const runAutoTranscribe = useCallback(
    async (payload: RecordedAudioPayload) => {
      if (isOffline) return;

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 18_000);

      setError(null);
      setCanRetryTranscribe(false);
      setIsTranscribing(true);

      try {
        const res = await fetch('/api/v1/audio/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            audioBase64: payload.audioBase64,
            mimeType: payload.mimeType,
            contextHint:
              contextHint ||
              '台灣家庭醫療陪診與照護語音（支援國語、台語及國台語夾雜，統一轉為繁體中文）',
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          apiKeyMissing?: boolean;
          tooShort?: boolean;
          error?: string;
          transcript?: string;
        };
        if (!mountedRef.current || abortControllerRef.current !== controller) return;

        if (data.apiKeyMissing) {
          const msg = data.error || NO_API_KEY_MESSAGE;
          setError(msg);
          setCanRetryTranscribe(true);
          onTranscribeError?.(msg);
          return;
        }

        if (res.status === 422) {
          const msg = data.tooShort
            ? data.error || SHORT_AUDIO_ERROR_MESSAGE
            : NO_SPEECH_ERROR_MESSAGE;
          setError(msg);
          setCanRetryTranscribe(!data.tooShort);
          onTranscribeError?.(msg);
          return;
        }

        if (!res.ok || !data.transcript) {
          const msg =
            data.error ||
            '語音轉文字暫時無法完成，您可點「重新轉寫」或改以文字輸入。';
          setError(msg);
          setCanRetryTranscribe(true);
          onTranscribeError?.(msg);
          return;
        }

        setCanRetryTranscribe(false);
        // 轉寫成功後釋放暫存 Base64 音訊引用以降低 Android 記憶體佔用
        setLastPayload(null);
        onTranscribed?.({
          transcript: String(data.transcript).trim(),
          payload,
        });
      } catch (err) {
        if (!mountedRef.current || abortControllerRef.current !== controller) return;
        const isAbort =
          err instanceof DOMException && err.name === 'AbortError';
        const msg = isAbort
          ? VOICE_TIMEOUT_MESSAGE
          : '語音轉文字連線異常，請確認網路後點「重新轉寫」或改以文字輸入。';
        setError(msg);
        setCanRetryTranscribe(true);
        onTranscribeError?.(msg);
      } finally {
        window.clearTimeout(timeoutId);
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          if (mountedRef.current) {
            setIsTranscribing(false);
          }
        }
      }
    },
    [contextHint, isOffline, onTranscribeError, onTranscribed]
  );

  const handleStart = async () => {
    if (controlsLocked || startingRef.current || status === 'recording' || status === 'paused') return;
    startingRef.current = true;
    setError(null);
    setCanRetryTranscribe(false);

    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    const supportIssue = checkEnvironmentSupport();
    if (supportIssue) {
      startingRef.current = false;
      setError(supportIssue);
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
        // Fallback without explicit mimeType to prevent NotSupportedError on Android WebViews
        recorder = new MediaRecorder(stream);
      }

      chunksRef.current = [];
      secondsRef.current = 0;
      setSeconds(0);

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      recorder.onerror = () => {
        releaseMicrophoneTracks();
        chunksRef.current = [];
        mediaRecorderRef.current = null;
        stopTimer();
        if (!mountedRef.current) return;
        setIsEncoding(false);
        setStatus('idle');
        setError('麥克風錄音過程發生異常，請重新錄製或改用文字輸入。');
      };

      recorder.onstop = () => {
        // 停止錄音立即釋放 Android 麥克風佔用
        releaseMicrophoneTracks();
        const savedChunks = chunksRef.current;
        chunksRef.current = [];
        mediaRecorderRef.current = null;

        try {
          const rawMime = recorder.mimeType || supportedType || 'audio/webm';
          const cleanMime = stripAudioMimeCodecs(rawMime);
          const blob = new Blob(savedChunks, { type: cleanMime });

          if (!mountedRef.current) return;

          if (blob.size === 0 || blob.size < MIN_RECORDED_AUDIO_BYTES) {
            setIsEncoding(false);
            setStatus('idle');
            setLastPayload(null);
            setCanRetryTranscribe(false);
            setError(SHORT_AUDIO_ERROR_MESSAGE);
            onTranscribeError?.(SHORT_AUDIO_ERROR_MESSAGE);
            return;
          }

          const url = URL.createObjectURL(blob);
          if (previewUrlRef.current) {
            URL.revokeObjectURL(previewUrlRef.current);
          }
          previewUrlRef.current = url;
          setPreviewUrl(url);

          setIsEncoding(true);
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
            setError('音訊檔案轉換失敗，請重新錄製或改用文字輸入。');
          };
          reader.onloadend = () => {
            if (fileReaderRef.current === reader) fileReaderRef.current = null;
            if (!mountedRef.current) return;
            setIsEncoding(false);
            const result = typeof reader.result === 'string' ? reader.result : '';
            const base64 = result.includes(',') ? result.split(',')[1] : result;
            if (!base64) {
              setError('音訊檔案轉換失敗，請重新錄製或改用文字輸入。');
              return;
            }
            const payload: RecordedAudioPayload = {
              audioBase64: base64,
              mimeType: cleanMime,
              durationSeconds: Math.max(1, secondsRef.current),
              objectUrl: url,
              byteLength: blob.size,
            };
            setLastPayload(payload);
            onRecordingComplete?.(payload);

            if (autoTranscribe && !isOffline) {
              void runAutoTranscribe(payload);
            }
          };
          reader.readAsDataURL(blob);
        } catch {
          if (!mountedRef.current) return;
          setIsEncoding(false);
          setStatus('idle');
          setError('處理錄音檔案時發生錯誤，請重新錄製或改用文字輸入。');
        }
      };

      mediaRecorderRef.current = recorder;
      // 使用 250ms 分段寫入，防止 Android 產生 0KB 空檔
      recorder.start(250);
      setStatus('recording');
      startTimer();
    } catch (err) {
      releaseMicrophoneTracks();
      if (isInAppBrowserUserAgent(ua)) {
        setError(getInAppBrowserErrorMessage(ua));
      } else if (isPermissionOrInAppError(err, ua)) {
        setError(MIC_PERMISSION_DENIED_MESSAGE);
      } else {
        setError(
          '無法啟用麥克風錄音，請確認裝置麥克風權限，或直接使用下方文字輸入。'
        );
      }
    } finally {
      startingRef.current = false;
    }
  };

  const handlePauseResume = () => {
    if (controlsLocked) return;
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    try {
      if (status === 'recording' && rec.state === 'recording') {
        rec.pause();
        stopTimer();
        setStatus('paused');
      } else if (status === 'paused' && rec.state === 'paused') {
        rec.resume();
        startTimer();
        setStatus('recording');
      }
    } catch {
      // Some Android WebViews do not implement pause/resume cleanly
    }
  };

  const handleStop = () => {
    if (controlsLocked) return;
    stopTimer();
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
    setStatus('recorded');
  };

  const handleRetryTranscribe = () => {
    if (controlsLocked || !lastPayload) return;
    void runAutoTranscribe(lastPayload);
  };

  const handleReset = () => {
    if (controlsLocked) return;
    stopTimer();
    releaseMicrophoneTracks();
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
    setLastPayload(null);
    setCanRetryTranscribe(false);
    secondsRef.current = 0;
    setSeconds(0);
    setStatus('idle');
    setError(null);
    onClear?.();
  };

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');
  const progressPercent = Math.min(92, Math.max(12, processingSeconds * 9));

  const activeStageLabel = isEncoding
    ? '⏳ 正在封裝錄音檔，即將自動轉繁體中文...'
    : isTranscribing
      ? '⏳ 國台語語音轉繁體中文中...'
      : processingLabel;

  const displayError = error || environmentWarning;

  return (
    <div
      data-testid="voice-recorder-control"
      className={
        flat
          ? 'space-y-3.5 min-w-0'
          : 'rounded-2xl border border-[#EFE6DD] bg-[#FFFBF7] p-4 space-y-3 min-w-0'
      }
      aria-busy={isBusy}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p
            className={`${
              hero ? 'text-base sm:text-lg font-extrabold' : 'font-bold'
            } text-[#2B2D42] break-words whitespace-normal leading-snug`}
          >
            {label}
          </p>
          {helperText && (
            <p className="text-xs sm:text-sm text-[#6B7280] mt-0.5 leading-relaxed break-words whitespace-normal">
              {helperText}
            </p>
          )}
        </div>
        <div className="font-mono text-base font-bold tabular-nums text-[#2B2D42] flex items-center gap-2 shrink-0">
          {status === 'recording' && (
            <span
              className="inline-block h-2.5 w-2.5 rounded-full bg-[#E07A38] animate-pulse"
              aria-label="錄音中"
            />
          )}
          <span>
            {mm}:{ss}
          </span>
        </div>
      </div>

      {/* Stage 3 & Stage 4 live progress banner */}
      {isBusy && (
        <div
          role="status"
          aria-live="polite"
          data-testid="voice-recorder-busy-banner"
          className="rounded-xl border border-[#BBE5DF] bg-[#EBF8F6] p-3.5 space-y-2.5"
        >
          <div className="flex items-start gap-2.5 text-sm font-bold text-[#1F7A6F]">
            <Loader2 className="h-5 w-5 animate-spin text-[#2A9D8F] shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="break-words whitespace-normal leading-relaxed">
                {activeStageLabel}
              </p>
              <p className="text-xs font-mono tabular-nums text-[#1F7A6F]">
                已等待 {processingSeconds} 秒 · 處理期間已鎖定按鈕防止重複觸發
              </p>
            </div>
          </div>
          <div className="h-2 w-full rounded-full bg-[#D1EFEA] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#2A9D8F] transition-all duration-700 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Error / In-App Browser Guard Banner (keeps manual input & retry usable) */}
      {displayError && (
        <div
          role="alert"
          data-testid="voice-recorder-error"
          className="rounded-xl border border-[#F5C6C6] bg-[#FDF2F2] p-3.5 text-sm text-[#C53030] leading-relaxed space-y-2.5"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-1 text-[#C53030]" />
            <span className="break-words whitespace-normal font-semibold">
              {displayError}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            {canRetryTranscribe && lastPayload && (
              <AccessibleButton
                type="button"
                variant="orange"
                elderMode={elderMode}
                disabled={controlsLocked}
                onClick={handleRetryTranscribe}
                data-testid="voice-retry-transcribe-btn"
                className={`w-full sm:w-auto min-h-[44px] ${TOUCH_SAFE_BTN}`}
              >
                <RefreshCw className="h-4 w-4 shrink-0" />
                <span>重新轉寫</span>
              </AccessibleButton>
            )}
            {status === 'idle' && (
              <button
                type="button"
                disabled={controlsLocked}
                onClick={() => {
                  setError(null);
                  checkEnvironmentSupport();
                }}
                className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#F5C6C6] bg-[#FFFFFF] hover:bg-[#FFF5F5] px-3.5 min-h-[44px] text-xs sm:text-sm font-bold text-[#C53030] ${TOUCH_SAFE_BTN}`}
              >
                <RotateCcw className="h-4 w-4 shrink-0" />
                <span>重新檢查並重試</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Primary Action Controls (Single-column friendly on 360px Elder Mode) */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
        {status === 'idle' && (
          <AccessibleButton
            type="button"
            variant="orange"
            fullWidth={hero || elderMode}
            elderMode={elderMode}
            disabled={controlsLocked}
            onClick={handleStart}
            data-testid="voice-start-btn"
            className={`${hero ? 'min-h-[54px] text-base font-extrabold' : 'min-h-[48px]'} ${TOUCH_SAFE_BTN}`}
          >
            <span>{idleButtonLabel}</span>
          </AccessibleButton>
        )}

        {(status === 'recording' || status === 'paused') && (
          <>
            <AccessibleButton
              type="button"
              variant="danger"
              fullWidth={elderMode}
              elderMode={elderMode}
              disabled={controlsLocked}
              onClick={handleStop}
              data-testid="voice-stop-btn"
              className={`min-h-[52px] sm:flex-1 font-extrabold ${TOUCH_SAFE_BTN}`}
            >
              <span>
                {stopButtonLabel}（{mm}:{ss}）
              </span>
            </AccessibleButton>

            <AccessibleButton
              type="button"
              variant="secondary"
              fullWidth={elderMode}
              elderMode={elderMode}
              disabled={controlsLocked}
              onClick={handlePauseResume}
              className={`min-h-[48px] ${TOUCH_SAFE_BTN}`}
            >
              {status === 'recording' ? (
                <>
                  <Pause className="h-4 w-4 shrink-0" />
                  <span>暫停</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 shrink-0" />
                  <span>繼續錄音</span>
                </>
              )}
            </AccessibleButton>
          </>
        )}

        {status === 'recorded' && (
          <>
            {canRetryTranscribe && lastPayload && (
              <AccessibleButton
                type="button"
                variant="orange"
                fullWidth={elderMode}
                elderMode={elderMode}
                disabled={controlsLocked}
                onClick={handleRetryTranscribe}
                className={`min-h-[48px] ${TOUCH_SAFE_BTN}`}
              >
                <RefreshCw className="h-4 w-4 shrink-0" />
                <span>重新轉寫</span>
              </AccessibleButton>
            )}
            <AccessibleButton
              type="button"
              variant="secondary"
              fullWidth={elderMode}
              elderMode={elderMode}
              disabled={controlsLocked}
              onClick={handleReset}
              data-testid="voice-reset-btn"
              className={`min-h-[48px] ${TOUCH_SAFE_BTN}`}
            >
              <RotateCcw className="h-4 w-4 shrink-0" />
              <span>{isBusy ? '語音處理中...' : '重新錄音'}</span>
            </AccessibleButton>
          </>
        )}
      </div>

      {previewUrl && status === 'recorded' && (
        <div className="pt-1">
          <audio controls src={previewUrl} className="w-full h-11" />
        </div>
      )}
    </div>
  );
}
