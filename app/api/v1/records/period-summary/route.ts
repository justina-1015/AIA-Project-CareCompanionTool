import { Type } from '@google/genai';
import { MAX_TEXT_AI_JSON_BYTES, requireFamilyAiSession } from '@/lib/ai-route-guard';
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
} from '@/lib/gemini';
import { normalizePeriodSummaryPayload } from '@/lib/period-summary';
import { NO_API_KEY_MESSAGE } from '@/lib/types';

export const dynamic = 'force-dynamic';

const PERIOD_SUMMARY_TIMEOUT_MS = 25_000;
const MAX_RECORDS = 100;

export async function POST(request: Request) {
  const auth = await requireFamilyAiSession(request);
  if (!auth.ok) return auth.response;

  const rl = checkRateLimit(`ai:period-summary:${auth.session.userId}`, {
    maxRequests: 15,
    windowMs: 60_000,
  });
  if (!rl.ok) return rl.response;

  const parsedBody = await parseJsonObject(request, MAX_TEXT_AI_JSON_BYTES);
  if (!parsedBody.ok) return parsedBody.response;

  const careeName = sanitizeTrimmedText(parsedBody.data.careeName).slice(0, 64) || '被照護者';
  const periodStart =
    typeof parsedBody.data.periodStart === 'string'
      ? parsedBody.data.periodStart.trim().slice(0, 32)
      : '';
  const periodEnd =
    typeof parsedBody.data.periodEnd === 'string'
      ? parsedBody.data.periodEnd.trim().slice(0, 32)
      : '';

  const rawRecords = Array.isArray(parsedBody.data.records)
    ? parsedBody.data.records.slice(0, MAX_RECORDS)
    : [];
  const validRecords = rawRecords
    .filter(isPlainObject)
    .map((raw) => ({
      recordedDate: String(raw.recordedDate ?? raw.date ?? '')
        .trim()
        .slice(0, 32),
      authorName:
        String(raw.authorName ?? raw.author ?? '家人')
          .trim()
          .slice(0, 32) || '家人',
      content: String(raw.content ?? '').trim().slice(0, 1000),
    }))
    .filter((r) => r.content.length > 0);

  if (validRecords.length === 0) {
    return jsonNoStore(
      { error: '這段期間尚無日常紀錄可供整理' },
      { status: 400 }
    );
  }

  if (!hasConfiguredGeminiApiKey()) {
    return jsonNoStore(
      {
        aiConnected: false,
        apiKeyMissing: true,
        error: NO_API_KEY_MESSAGE,
      },
      { status: 503 }
    );
  }

  const controller = new AbortController();
  try {
    const formattedLines = validRecords
      .map(
        (r, idx) =>
          `${idx + 1}. [${r.recordedDate || '未標註日期'}｜紀錄人：${r.authorName}] ${r.content}`
      )
      .join('\n');

    const prompt = `你是台灣家庭照護紀錄整理助手。請根據以下「${careeName}」於未看診期間（${periodStart || '近 30 天'} 至 ${periodEnd || '今日'}）內家人與本人留下的日常紀錄，產出結構化、客觀、容易給門診醫師與家人閱讀的三段式狀態整理。

【原始日常紀錄（共 ${validRecords.length} 筆）】
${formattedLines}

【嚴格遵守規則】
1. 必須 100% 使用台灣繁體中文（正體中文，zh-TW），嚴禁簡體字或中國大陸用語。
2. 僅客觀整理原始紀錄中實際出現的事實、日期、次數與數值，**嚴禁編造任何未出現的血壓數值、症狀、藥名或劑量**。
3. **嚴禁給予醫療診斷、停藥或調藥建議**；僅整理觀察到的現象，並提出可向門診醫師請教的具體問題。
4. 條目簡潔明瞭、口語自然，方便高齡長輩與家屬閱讀。`;

    const response = await generateContentWithRetry({
      timeoutMs: PERIOD_SUMMARY_TIMEOUT_MS,
      abortSignal: controller.signal,
      contents: prompt,
      config: {
        systemInstruction:
          '你是好家在 CareCompanion 日常照護紀錄整理引擎，只做客觀彙整與回診提問建議，絕不提供醫療診斷，且僅輸出符合 Schema 的台灣繁體中文 JSON。',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            healthTrends: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                '身體狀況與量測趨勢：彙整期間內出現的症狀、血壓或其他身體感受，標註日期與頻率（1至4點）',
            },
            medicationAndLifestyle: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                '用藥與生活作息：彙整服藥規律性、運動、飲食或照護觀察（1至4點）',
            },
            suggestedQuestions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                '建議回診可詢問醫師的重點：依上述紀錄列出 2 至 3 條具體、簡短的門診提問',
            },
          },
          required: [
            'healthTrends',
            'medicationAndLifestyle',
            'suggestedQuestions',
          ],
        },
      },
    });

    let parsed: unknown = {};
    try {
      parsed = JSON.parse((response.text ?? '{}').trim());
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
    const summary = normalizePeriodSummaryPayload(parsed);

    return jsonNoStore({
      aiConnected: true,
      periodStart,
      periodEnd,
      recordCount: validRecords.length,
      summary,
      aiDisclaimer: '※ AI 輔助整理日常紀錄，不構成醫療診斷，請以醫師指示為準',
    });
  } catch (err) {
    controller.abort();
    const classified = classifyGeminiErrorStatus(
      err,
      'AI 期間狀態整理暫時無法回應，請稍後再試一次。'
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
