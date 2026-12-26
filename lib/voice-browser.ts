/**
 * 跨平台（Android Chrome / Samsung Internet / iOS Safari / LINE & FB 內建瀏覽器）語音錄製與日常觀察整理純函式
 */

export const PREFERRED_RECORDER_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
] as const;

export const MIN_RECORDED_AUDIO_BYTES = 500;

export const IN_APP_BROWSER_ERROR_MESSAGE =
  '偵測到 LINE 內建瀏覽器或未開啟麥克風權限，請點選右上角『以預設瀏覽器（Chrome）開啟』即可使用語音輸入';

export const MIC_PERMISSION_DENIED_MESSAGE =
  '未取得麥克風權限。請點網址列左側的設定圖示 → 允許「麥克風」，或改用下方文字輸入。';

export const VOICE_TIMEOUT_MESSAGE =
  '語音轉文字等待較久已逾時，請確認網路後點「重新轉寫」，或改用下方文字輸入。';

export function getInAppBrowserName(userAgent: string): string | null {
  if (!userAgent) return null;
  if (/Line\//i.test(userAgent)) return 'LINE';
  if (/FBAV\/|FBAN\//i.test(userAgent)) return 'Facebook';
  if (/Instagram/i.test(userAgent)) return 'Instagram';
  return null;
}

export function getInAppBrowserErrorMessage(userAgent: string): string {
  const appName = getInAppBrowserName(userAgent);
  if (appName) {
    return `偵測到 ${appName} 內建瀏覽器，無法穩定啟用麥克風。請點右上角選單選擇「以預設瀏覽器（Chrome／Safari）開啟」，或直接改用下方文字輸入。`;
  }
  return '目前瀏覽器不支援語音錄音功能，建議改用 Chrome 或 Safari 開啟，或直接改用下方文字輸入。';
}

export const SHORT_AUDIO_ERROR_MESSAGE =
  '錄音時間過短，請說話至少 1 秒再停止';

export const NO_SPEECH_ERROR_MESSAGE =
  '未偵測到清晰人聲，請靠近麥克風再試一次';

export function isInAppBrowserUserAgent(userAgent: string): boolean {
  if (!userAgent) return false;
  return /Line\/|FBAV\/|FBAN\/|Instagram/i.test(userAgent);
}

export function getVoiceRecorderSupportIssue(env: {
  userAgent: string;
  hasMediaDevices: boolean;
  hasMediaRecorder: boolean;
}): string | null {
  if (isInAppBrowserUserAgent(env.userAgent)) {
    return IN_APP_BROWSER_ERROR_MESSAGE;
  }
  if (!env.hasMediaDevices || !env.hasMediaRecorder) {
    return IN_APP_BROWSER_ERROR_MESSAGE;
  }
  return null;
}

export function getDetailedVoiceSupportIssue(env: {
  userAgent: string;
  hasMediaDevices: boolean;
  hasMediaRecorder: boolean;
}): string | null {
  if (isInAppBrowserUserAgent(env.userAgent) || !env.hasMediaDevices || !env.hasMediaRecorder) {
    return getInAppBrowserErrorMessage(env.userAgent);
  }
  return null;
}

export function pickSupportedRecorderMimeType(
  isTypeSupported?: (mime: string) => boolean
): string | undefined {
  if (!isTypeSupported) return undefined;
  for (const mime of PREFERRED_RECORDER_MIME_TYPES) {
    try {
      if (isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // Ignore browser errors on unsupported codec strings
    }
  }
  return undefined;
}

export function stripAudioMimeCodecs(rawMime?: string): string {
  if (!rawMime) return 'audio/webm';
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (base === 'audio/x-m4a' || base === 'audio/m4a') return 'audio/mp4';
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base.startsWith('audio/')) return base;
  return 'audio/webm';
}

export function isPermissionOrInAppError(err: unknown, userAgent: string): boolean {
  if (isInAppBrowserUserAgent(userAgent)) return true;
  if (err instanceof DOMException) {
    return (
      err.name === 'NotAllowedError' ||
      err.name === 'PermissionDeniedError' ||
      err.name === 'SecurityError' ||
      err.name === 'NotSupportedError'
    );
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /NotAllowedError|PermissionDenied|permission|denied/i.test(msg);
}

export interface FormattedDailyObservation {
  cleanedText: string;
  categoryTag: string;
}

/**
 * 將國台語轉寫後的日常口述整理為乾淨、高齡易讀的日常觀察條目與分類標籤
 */
export function formatDailyObservationDraft(
  rawTranscript: string
): FormattedDailyObservation {
  let text = rawTranscript
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*([，。！？、；：])\s*/g, '$1')
    .trim();

  if (text && !/[。！？!?]$/.test(text)) {
    text = `${text}。`;
  }

  let categoryTag = '日常觀察';
  if (
    /(mmHg|\d{2,3}\s*\/\s*\d{2,3}|量血壓|血壓\s*\d|血壓[偏高低懸]|心跳|脈搏|血糖|體溫|量起來)/i.test(
      text
    )
  ) {
    categoryTag = '血壓與量測';
  } else if (
    /(吃藥|服藥|降血壓藥|慢箋|藥包|忘記吃|飯後吃|睡前吃)/.test(text)
  ) {
    categoryTag = '用藥紀錄';
  } else if (
    /(頭暈|頭眩|頭痛|不舒服|痛|水腫|咳嗽|發燒|沒睡好|睡不著|累|喘)/.test(text)
  ) {
    categoryTag = '身體感受';
  } else if (/(散步|運動|吃飯|食慾|胃口|精神|喝水|睡覺)/.test(text)) {
    categoryTag = '生活作息';
  }

  return {
    cleanedText: text,
    categoryTag,
  };
}
