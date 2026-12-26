import { NextResponse } from 'next/server';
import {
  formatGeminiError,
  GeminiTimeoutError,
  hasConfiguredGeminiApiKey,
  isApiKeyError,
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

function extractCleanBase64(raw: string): string {
  const trimmed = raw.trim();
  const commaIdx = trimmed.indexOf(',');
  if (trimmed.startsWith('data:') && commaIdx !== -1) {
    return trimmed.slice(commaIdx + 1).trim();
  }
  return trimmed;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { audioBase64, mimeType, contextHint } = body as {
      audioBase64?: string;
      mimeType?: string;
      contextHint?: string;
    };

    if (!audioBase64 || typeof audioBase64 !== 'string') {
      return NextResponse.json(
        { tooShort: true, error: SHORT_AUDIO_ERROR_MESSAGE },
        { status: 422 }
      );
    }

    const cleanBase64 = extractCleanBase64(audioBase64);
    const decodedByteLength = Buffer.from(cleanBase64, 'base64').byteLength;

    if (decodedByteLength < MIN_RECORDED_AUDIO_BYTES) {
      return NextResponse.json(
        {
          tooShort: true,
          byteLength: decodedByteLength,
          error: SHORT_AUDIO_ERROR_MESSAGE,
        },
        { status: 422 }
      );
    }

    if (!hasConfiguredGeminiApiKey()) {
      return NextResponse.json(
        { apiKeyMissing: true, error: NO_API_KEY_MESSAGE },
        { status: 503 }
      );
    }

    // 標準化 Android / iOS 錄音 MIME Type（移除 ;codecs=opus、;codecs=mp4a.40.2 等後綴）
    const normalizedMimeType = normalizeAudioMimeType(mimeType);

    const transcript = await transcribeAudioToTraditionalText({
      audioBase64: cleanBase64,
      mimeType: normalizedMimeType,
      timeoutMs: STT_REQUEST_TIMEOUT_MS,
      prompt: `請仔細聆聽這段台灣家庭照護語音（可能是台灣國語、純台語／台灣閩南語、或國台語夾雜），準確理解語意並轉寫為自然通順的「台灣繁體中文（正體中文）」。
- 若說話者講台語，請將台語語意直接轉寫為清楚易懂的繁體中文描述。
- 若音訊內沒有清晰人類說話聲（例如靜音、雜音或嗶聲），請只回傳 [NO_SPEECH]，切勿自行編造內容。
- 嚴禁輸出任何簡體字、拼音或額外解釋，只回傳轉寫後的繁體中文文字。${
        contextHint ? `\n情境提示：${contextHint}` : ''
      }`,
    });

    if (!transcript) {
      return NextResponse.json(
        { noSpeech: true, error: NO_SPEECH_ERROR_MESSAGE },
        { status: 422 }
      );
    }

    return NextResponse.json({
      transcript,
      normalizedMimeType,
      supportedLanguages: ['台灣國語', '台語（台灣閩南語）', '國台語夾雜'],
      outputScript: 'zh-TW',
      aiDisclaimer: AI_DISCLAIMER,
    });
  } catch (err) {
    if (err instanceof GeminiTimeoutError) {
      return NextResponse.json(
        {
          timedOut: true,
          error: formatGeminiError(
            err,
            '語音辨識逾時（超過 15 秒），請稍後再試或改以打字記錄。'
          ),
        },
        { status: 504 }
      );
    }
    if (isApiKeyError(err)) {
      return NextResponse.json(
        { apiKeyMissing: true, error: NO_API_KEY_MESSAGE },
        { status: 503 }
      );
    }
    return NextResponse.json(
      {
        error: formatGeminiError(
          err,
          '語音轉文字服務暫時異常，請稍後再試或改以打字記錄。'
        ),
      },
      { status: 500 }
    );
  }
}
