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
import { toTraditionalChinese } from '@/lib/zh-tw';
import { AI_DISCLAIMER, NO_API_KEY_MESSAGE } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await requireFamilyAiSession(request);
  if (!auth.ok) return auth.response;

  const rl = checkRateLimit(`ai:qgen:${auth.session.userId}`, {
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!rl.ok) return rl.response;

  const parsedBody = await parseJsonObject(request, MAX_TEXT_AI_JSON_BYTES);
  if (!parsedBody.ok) return parsedBody.response;

  const careeName = sanitizeTrimmedText(parsedBody.data.careeName).slice(0, 64);
  if (!careeName) {
    return jsonNoStore(
      { error: '缺少就醫者基本資訊，無法產出提問。' },
      { status: 400 }
    );
  }

  if (!hasConfiguredGeminiApiKey()) {
    return jsonNoStore(
      {
        aiConnected: false,
        apiKeyMissing: true,
        questions: [],
        message: NO_API_KEY_MESSAGE,
      },
      { status: 503 }
    );
  }

  const careeType =
    typeof parsedBody.data.careeType === 'string' ? parsedBody.data.careeType : '';
  const hospitalName =
    typeof parsedBody.data.hospitalName === 'string'
      ? parsedBody.data.hospitalName.trim().slice(0, 80)
      : '';
  const department =
    typeof parsedBody.data.department === 'string'
      ? parsedBody.data.department.trim().slice(0, 60)
      : '';
  const selfReported = isPlainObject(parsedBody.data.selfReported)
    ? parsedBody.data.selfReported
    : {};
  const recentObservations = Array.isArray(parsedBody.data.recentObservations)
    ? parsedBody.data.recentObservations.filter(isPlainObject).slice(0, 50)
    : [];
  const guidedPrompts = Array.isArray(parsedBody.data.guidedPrompts)
    ? parsedBody.data.guidedPrompts.filter(isPlainObject).slice(0, 20)
    : [];

  const careeTypeLabel =
    careeType === 'CHILD'
      ? '未成年兒童／青少年'
      : careeType === 'ADULT'
        ? '成年就醫者'
        : '65歲以上長者';

  try {
    const promptText = `你是一位專業且溫暖的台灣家庭陪診協作助理。請根據以下就醫者背景與近期觀察紀錄，為陪診家屬整理出「簡明、具體、可在診間直接詢問醫師」的列點式提問清單（3 至 6 題，每題不超過 65 字），並整合家屬已填寫之五項核心提問方向。

【就醫者類型】${careeTypeLabel}（稱呼：${careeName}）
【預定院所與科別】${hospitalName || '未指定院所'} ${department || '一般門診'}
【自述現況／過去病史】${String(selfReported.medicalHistory ?? '').trim().slice(0, 500) || '尚未填寫'}
【自述藥物過敏】${String(selfReported.drugAllergies ?? '').trim().slice(0, 300) || '尚未填寫'}
【自述食物過敏】${String(selfReported.foodAllergies ?? '').trim().slice(0, 300) || '尚未填寫'}
【近期日常觀察與口述紀錄（含日期）】
${
  recentObservations.length > 0
    ? recentObservations
        .map(
          (obs) =>
            `- [${String(obs.recordedDate ?? '').slice(0, 32)}]（${String(obs.authorName ?? '家人').slice(0, 32)}）：${String(obs.content ?? '').slice(0, 400)}`
        )
        .join('\n')
    : '暫無近期日常觀察紀錄'
}
【家屬已填寫之五項核心提問方向】
${
  guidedPrompts.length > 0
    ? guidedPrompts
        .map(
          (g) =>
            `- ${String(g.promptLabel ?? '').slice(0, 120)} => ${String(g.userResponse ?? '').trim().slice(0, 400) || '（尚未回覆）'}`
        )
        .join('\n')
    : '無'
}

注意事項：
1. 若有已知藥物或食物過敏，務必列入一題簡短的過敏用藥安全提醒。
2. 嚴禁下醫療診斷或建議自行停藥，只協助家屬提出清楚問題請醫師評估。
3. 使用親切、精準的台灣繁體中文醫療用語。`;

    const response = await generateContentWithRetry({
      contents: promptText,
      config: {
        systemInstruction:
          '你是好家在 CareCompanion 陪診準備助理，專門協助台灣三明治世代家庭整理看診前要問醫師的重點清單。絕不代替醫師診斷，一律以繁體中文輸出結構化 JSON。',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            questions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '整理給陪診人在診間詢問醫師的列點問題，3至6題。',
            },
            assistantNote: {
              type: Type.STRING,
              description: '一句簡短溫馨的整理說明，提醒家屬可透過對話框微調或逐一核對清單。',
            },
          },
          required: ['questions', 'assistantNote'],
        },
      },
    });

    let parsed: { questions?: unknown; assistantNote?: unknown } = {};
    try {
      const candidate: unknown = JSON.parse((response.text ?? '{}').trim());
      if (isPlainObject(candidate)) parsed = candidate;
    } catch {
      return jsonNoStore(
        {
          aiConnected: false,
          apiKeyMissing: false,
          questions: [],
          error: 'AI 回傳格式異常，請稍後再試一次。',
        },
        { status: 502 }
      );
    }

    const questions = (Array.isArray(parsed.questions) ? parsed.questions : [])
      .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
      .map((text, idx) => ({
        questionId: `q-ai-${Date.now()}-${idx + 1}`,
        order: idx + 1,
        text: toTraditionalChinese(text.trim()),
        source: 'AI_GENERATED' as const,
      }));

    if (questions.length === 0) {
      return jsonNoStore(
        {
          aiConnected: false,
          apiKeyMissing: false,
          questions: [],
          error: 'AI 此次未回傳有效提問內容，請補充一點引導說明後再試一次。',
        },
        { status: 502 }
      );
    }

    return jsonNoStore({
      aiConnected: true,
      questions,
      assistantNote: toTraditionalChinese(
        typeof parsed.assistantNote === 'string' && parsed.assistantNote.trim()
          ? parsed.assistantNote
          : '已依據自述基本資料、近期觀察與核心提問方向整理完成。'
      ),
      aiDisclaimer: AI_DISCLAIMER,
    });
  } catch (err) {
    const classified = classifyGeminiErrorStatus(
      err,
      'AI 提問產出暫時失敗，請稍後再試。'
    );
    return jsonNoStore(
      {
        aiConnected: false,
        apiKeyMissing: Boolean(classified.isApiKeyMissing),
        ...(classified.isTimeout ? { timedOut: true } : {}),
        ...(classified.retryAfterSeconds
          ? { retryAfterSeconds: classified.retryAfterSeconds }
          : {}),
        questions: [],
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
