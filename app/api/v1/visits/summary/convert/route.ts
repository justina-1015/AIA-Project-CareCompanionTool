import { Type } from '@google/genai';
import {
  MAX_AUDIO_BYTES,
  MAX_IMAGE_BYTES,
  MAX_OCR_JSON_BYTES,
  extractCleanBase64,
  requireFamilyAiSession,
} from '@/lib/ai-route-guard';
import {
  checkRateLimit,
  isPlainObject,
  jsonNoStore,
  parseJsonObject,
  sanitizeTrimmedText,
} from '@/lib/api-utils';
import {
  classifyGeminiErrorStatus,
  generateContentWithRetry,
  hasConfiguredGeminiApiKey,
  normalizeAudioMimeType,
  transcribeAudioToTraditionalText,
} from '@/lib/gemini';
import { getTodayDateStr } from '@/lib/nhi-calculator';
import { normalizeImageMimeType } from '@/lib/prescription-ocr';
import { MIN_RECORDED_AUDIO_BYTES } from '@/lib/voice-browser';
import { toTraditionalChinese, toTraditionalChineseList } from '@/lib/zh-tw';
import { AI_DISCLAIMER, NO_API_KEY_MESSAGE } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await requireFamilyAiSession(request);
  if (!auth.ok) return auth.response;

  const rl = checkRateLimit(`ai:convert:${auth.session.userId}`, {
    maxRequests: 15,
    windowMs: 60_000,
  });
  if (!rl.ok) return rl.response;

  const parsedBody = await parseJsonObject(request, MAX_OCR_JSON_BYTES + MAX_AUDIO_BYTES);
  if (!parsedBody.ok) return parsedBody.response;

  const rawAudio =
    typeof parsedBody.data.audioBase64 === 'string'
      ? parsedBody.data.audioBase64
      : '';
  const rawTranscript = sanitizeTrimmedText(parsedBody.data.transcriptText).slice(
    0,
    15_000
  );
  const rawPhoto =
    typeof parsedBody.data.photoBase64 === 'string'
      ? parsedBody.data.photoBase64
      : '';
  const rawPhotoMime =
    typeof parsedBody.data.photoMimeType === 'string'
      ? parsedBody.data.photoMimeType.trim().toLowerCase()
      : '';
  const rawAudioMime =
    typeof parsedBody.data.audioMimeType === 'string'
      ? parsedBody.data.audioMimeType
      : undefined;

  if (!rawAudio && !rawTranscript) {
    return jsonNoStore(
      { error: '請先錄製陪診語音或輸入門診紀錄內容，再執行一鍵轉摘要。' },
      { status: 400 }
    );
  }

  const cleanAudio = rawAudio ? extractCleanBase64(rawAudio) : '';
  if (cleanAudio) {
    const audioBytes = Buffer.from(cleanAudio, 'base64').byteLength;
    if (audioBytes > MAX_AUDIO_BYTES) {
      return jsonNoStore(
        { error: '錄音檔案超過上限（10 MB），請縮短錄音後再試。' },
        { status: 413 }
      );
    }
    if (audioBytes < MIN_RECORDED_AUDIO_BYTES && !rawTranscript) {
      return jsonNoStore(
        { error: '錄音時間過短，請重新錄製或改以文字輸入重點。' },
        { status: 422 }
      );
    }
  }

  const cleanPhoto = rawPhoto ? extractCleanBase64(rawPhoto) : '';
  if (cleanPhoto && Buffer.from(cleanPhoto, 'base64').byteLength > MAX_IMAGE_BYTES) {
    return jsonNoStore(
      { error: '單據照片超過上限（6 MB），請壓縮後再上傳。' },
      { status: 413 }
    );
  }

  if (!hasConfiguredGeminiApiKey()) {
    return jsonNoStore(
      {
        aiConnected: false,
        apiKeyMissing: true,
        message: NO_API_KEY_MESSAGE,
      },
      { status: 503 }
    );
  }

  const visitDate =
    typeof parsedBody.data.visitDate === 'string'
      ? parsedBody.data.visitDate.trim().slice(0, 20)
      : '';
  const careeName =
    typeof parsedBody.data.careeName === 'string'
      ? parsedBody.data.careeName.trim().slice(0, 64)
      : '就醫者';
  const hospitalName =
    typeof parsedBody.data.hospitalName === 'string'
      ? parsedBody.data.hospitalName.trim().slice(0, 80)
      : '';
  const department =
    typeof parsedBody.data.department === 'string'
      ? parsedBody.data.department.trim().slice(0, 60)
      : '';

  try {
    const sharedDeadlineAt = Date.now() + 24_000;
    let finalTranscript = toTraditionalChinese(rawTranscript);

    if (cleanAudio) {
      const sttText = await transcribeAudioToTraditionalText({
        audioBase64: cleanAudio,
        mimeType: normalizeAudioMimeType(rawAudioMime),
        timeoutMs: 14_000,
        maxTotalCalls: 2,
        deadlineAt: sharedDeadlineAt,
        prompt:
          '請仔細聆聽這段台灣門診陪診錄音（包含台灣國語、台語／閩南語或國台語夾雜），準確理解語意並忠實轉寫為「台灣繁體中文（正體中文）」，保留醫師交代、用藥名稱、劑量調整與任何提及的下次回診日期或相對時間（如兩週後、下個月同天）。嚴禁輸出任何簡體字。',
      });
      if (sttText) {
        finalTranscript = finalTranscript
          ? `${finalTranscript}\n${sttText}`
          : sttText;
      }
    }

    if (!finalTranscript) {
      return jsonNoStore(
        { error: '無法從錄音中擷取有效文字，請重新錄製或手動補充重點。' },
        { status: 422 }
      );
    }

    const anchorDate = visitDate || getTodayDateStr();
    const extractionPrompt = `你是台灣家庭陪診摘要與回診日偵測助理。請根據以下陪診紀錄文字（及若有檢附單據照片），產出清楚、讓未到場家人一眼看懂的結構化陪診摘要，並精準偵測是否提及「下次回診日期」。

【本次看診基準日期】${anchorDate}
【就醫者】${careeName || '就醫者'}
【院所科別】${hospitalName} ${department}
【陪診逐字紀錄】
${finalTranscript}

【下次回診日期偵測規則（極重要）】
1. 若內容明確提到具體日期（如「12月15日上午回診」），設定 detected=true、dateExpressionType="EXACT_DATE"、candidateDate="YYYY-MM-DD"。
2. 若內容提到相對時間（如「兩週後回診」、「四週後回來拿藥」、「下個月同天」），請嚴格以基準日期 ${anchorDate} 精準換算成西曆 YYYY-MM-DD（考慮大小月天數），設定 detected=true、dateExpressionType="RELATIVE_DATE_CONVERTED"，並於 rawSpeechExcerpt 填入原文片段。
3. 若未提及任何下次回診安排，設定 detected=false、dateExpressionType=null、candidateDate=null。
4. 所有摘要條目不可自行編造錄音未提及的藥名或劑量，使用清楚台灣繁體中文。`;

    const parts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [{ text: extractionPrompt }];

    if (cleanPhoto && rawPhotoMime.startsWith('image/')) {
      parts.unshift({
        inlineData: {
          mimeType: normalizeImageMimeType(rawPhotoMime),
          data: cleanPhoto,
        },
      });
    }

    const summaryResponse = await generateContentWithRetry({
      timeoutMs: 18_000,
      maxTotalCalls: 2,
      deadlineAt: sharedDeadlineAt,
      contents: { parts },
      config: {
        systemInstruction:
          '你是好家在 CareCompanion 陪診摘要萃取引擎，負責將陪診錄音與單據整理為家庭共享摘要，並偵測下次回診日期。僅回傳符合 Schema 的繁體中文 JSON。',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            visitHighlights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '就診重點（2至4點）',
            },
            doctorInstructions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '醫師交代事項與用藥／生活注意事項（2至4點）',
            },
            medicationAndFollowUpNotes: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '後續領藥、慢箋或追蹤提醒（1至3點）',
            },
            nextVisitDetected: {
              type: Type.BOOLEAN,
              description: '語音或單據中是否偵測到下次回診日期',
            },
            dateExpressionType: {
              type: Type.STRING,
              description: 'EXACT_DATE、RELATIVE_DATE_CONVERTED 或 NONE',
            },
            rawSpeechExcerpt: {
              type: Type.STRING,
              description: '提及下次回診的原文片段，若無則為空字串',
            },
            candidateDate: {
              type: Type.STRING,
              description: '換算後的西曆 YYYY-MM-DD 日期，若無則為空字串',
            },
            candidateTimeSlot: {
              type: Type.STRING,
              description: 'MORNING、AFTERNOON、EVENING 或 UNSPECIFIED',
            },
          },
          required: [
            'visitHighlights',
            'doctorInstructions',
            'medicationAndFollowUpNotes',
            'nextVisitDetected',
            'dateExpressionType',
            'rawSpeechExcerpt',
            'candidateDate',
            'candidateTimeSlot',
          ],
        },
      },
    });

    let parsed: Record<string, unknown> = {};
    try {
      const candidate: unknown = JSON.parse((summaryResponse.text ?? '{}').trim());
      if (isPlainObject(candidate)) parsed = candidate;
    } catch {
      return jsonNoStore(
        {
          aiConnected: false,
          apiKeyMissing: false,
          error: 'AI 回傳格式異常，請稍後再試一次。',
        },
        { status: 502 }
      );
    }

    const candidateDate =
      typeof parsed.candidateDate === 'string' ? parsed.candidateDate.trim() : '';
    const detected = Boolean(parsed.nextVisitDetected && candidateDate);
    const normalizedExpr =
      parsed.dateExpressionType === 'EXACT_DATE' ||
      parsed.dateExpressionType === 'RELATIVE_DATE_CONVERTED'
        ? parsed.dateExpressionType
        : null;
    const validSlot =
      typeof parsed.candidateTimeSlot === 'string' &&
      ['MORNING', 'AFTERNOON', 'EVENING', 'UNSPECIFIED'].includes(
        parsed.candidateTimeSlot
      )
        ? parsed.candidateTimeSlot
        : 'UNSPECIFIED';

    return jsonNoStore({
      aiConnected: true,
      transcript: toTraditionalChinese(finalTranscript),
      structuredSummary: {
        visitHighlights: toTraditionalChineseList(
          Array.isArray(parsed.visitHighlights) ? parsed.visitHighlights : []
        ),
        doctorInstructions: toTraditionalChineseList(
          Array.isArray(parsed.doctorInstructions) ? parsed.doctorInstructions : []
        ),
        medicationAndFollowUpNotes: toTraditionalChineseList(
          Array.isArray(parsed.medicationAndFollowUpNotes)
            ? parsed.medicationAndFollowUpNotes
            : []
        ),
      },
      nextVisitDetection: {
        detected,
        dateExpressionType: detected ? normalizedExpr : null,
        rawSpeechExcerpt:
          detected && parsed.rawSpeechExcerpt
            ? toTraditionalChinese(String(parsed.rawSpeechExcerpt))
            : null,
        candidateDate: detected ? candidateDate : null,
        candidateTimeSlot: detected ? validSlot : null,
        actionRequired: detected
          ? 'CONFIRM_DETECTED_DATE'
          : 'PROMPT_MANUAL_INPUT_OR_SKIP',
        resolvedStatus: 'UNRESOLVED',
      },
      aiDisclaimer: AI_DISCLAIMER,
    });
  } catch (err) {
    const classified = classifyGeminiErrorStatus(
      err,
      'AI 看診重點整理暫時無法回應，請稍後再試一次。'
    );
    return jsonNoStore(
      {
        aiConnected: false,
        apiKeyMissing: Boolean(classified.isApiKeyMissing),
        ...(classified.isTimeout ? { timedOut: true } : {}),
        ...(classified.retryAfterSeconds
          ? { retryAfterSeconds: classified.retryAfterSeconds }
          : {}),
        error: classified.message,
        ...(classified.isApiKeyMissing ? { message: classified.message } : {}),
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
