import {
  MAX_AUDIO_BYTES,
  MAX_AUDIO_JSON_BYTES,
  extractCleanBase64,
  requireFamilyAiSession,
} from '@/lib/ai-route-guard';
import { checkRateLimit, jsonNoStore, parseJsonObject } from '@/lib/api-utils';
import {
  classifyGeminiErrorStatus,
  hasConfiguredGeminiApiKey,
  normalizeAudioMimeType,
  STT_REQUEST_TIMEOUT_MS,
  transcribeAudioToTraditionalText,
} from '@/lib/gemini';
import {
  MIN_RECORDED_AUDIO_BYTES,
  NO_SPEECH_ERROR_MESSAGE,
  SHORT_AUDIO_ERROR_MESSAGE,
} from '@/lib/voice-browser';
import { AI_DISCLAIMER, NO_API_KEY_MESSAGE } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await requireFamilyAiSession(request);
  if (!auth.ok) return auth.response;

  const rl = checkRateLimit(`ai:transcribe:${auth.session.userId}`, {
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!rl.ok) return rl.response;

  const parsedBody = await parseJsonObject(request, MAX_AUDIO_JSON_BYTES);
  if (!parsedBody.ok) return parsedBody.response;

  try {
    const { audioBase64, mimeType, contextHint } = parsedBody.data;

    if (!audioBase64 || typeof audioBase64 !== 'string') {
      return jsonNoStore(
        { tooShort: true, error: SHORT_AUDIO_ERROR_MESSAGE },
        { status: 422 }
      );
    }

    const cleanBase64 = extractCleanBase64(audioBase64);
    const decodedByteLength = Buffer.from(cleanBase64, 'base64').byteLength;

    if (decodedByteLength > MAX_AUDIO_BYTES) {
      return jsonNoStore(
        { error: '音訊檔案超過上限（10 MB），請縮短錄音後再試。' },
        { status: 413 }
      );
    }

    if (decodedByteLength < MIN_RECORDED_AUDIO_BYTES) {
      return jsonNoStore(
        {
          tooShort: true,
          byteLength: decodedByteLength,
          error: SHORT_AUDIO_ERROR_MESSAGE,
        },
        { status: 422 }
      );
    }

    if (!hasConfiguredGeminiApiKey()) {
      return jsonNoStore(
        { apiKeyMissing: true, error: NO_API_KEY_MESSAGE },
        { status: 503 }
      );
    }

    const normalizedMimeType = normalizeAudioMimeType(
      typeof mimeType === 'string' ? mimeType : undefined
    );
    const safeHint =
      typeof contextHint === 'string' ? contextHint.trim().slice(0, 500) : '';

    const transcript = await transcribeAudioToTraditionalText({
      audioBase64: cleanBase64,
      mimeType: normalizedMimeType,
      timeoutMs: STT_REQUEST_TIMEOUT_MS,
      prompt: `請仔細聆聽這段台灣家庭照護語音（可能是台灣國語、純台語／台灣閩南語、或國台語夾雜），準確理解語意並轉寫為自然通順的「台灣繁體中文（正體中文）」。
- 若說話者講台語，請將台語語意直接轉寫為清楚易懂的繁體中文描述。
- 若音訊內沒有清晰人類說話聲（例如靜音、雜音或嗶聲），請只回傳 [NO_SPEECH]，切勿自行編造內容。
- 嚴禁輸出任何簡體字、拼音或額外解釋，只回傳轉寫後的繁體中文文字。${
        safeHint ? `\n情境提示：${safeHint}` : ''
      }`,
    });

    if (!transcript) {
      return jsonNoStore(
        { noSpeech: true, error: NO_SPEECH_ERROR_MESSAGE },
        { status: 422 }
      );
    }

    return jsonNoStore({
      transcript,
      normalizedMimeType,
      supportedLanguages: ['台灣國語', '台語（台灣閩南語）', '國台語夾雜'],
      outputScript: 'zh-TW',
      aiDisclaimer: AI_DISCLAIMER,
    });
  } catch (err) {
    const classified = classifyGeminiErrorStatus(
      err,
      '語音轉文字服務暫時異常，請稍後再試或改以打字記錄。'
    );
    return jsonNoStore(
      {
        ...(classified.isTimeout ? { timedOut: true } : {}),
        ...(classified.isApiKeyMissing ? { apiKeyMissing: true } : {}),
        ...(classified.retryAfterSeconds
          ? { retryAfterSeconds: classified.retryAfterSeconds }
          : {}),
        error: classified.message,
      },
      {
        status: classified.status,
        ...(classified.retryAfterSeconds
          ? { headers: { 'Retry-After': String(classified.retryAfterSeconds) } }
          : {}),
      }
    );
  }
}
