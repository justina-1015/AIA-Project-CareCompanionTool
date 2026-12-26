import { Type } from '@google/genai';
import { requireFamilyAiSession } from '@/lib/ai-route-guard';
import { isPlainObject, jsonNoStore, parseJsonObject } from '@/lib/api-utils';
import {
  formatGeminiError,
  GeminiTimeoutError,
  generateContentWithRetry,
  hasConfiguredGeminiApiKey,
  isApiKeyError,
} from '@/lib/gemini';
import { toTraditionalChinese } from '@/lib/zh-tw';
import { AI_DISCLAIMER, NO_API_KEY_MESSAGE } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await requireFamilyAiSession(request);
  if (!auth.ok) return auth.response;

  const parsedBody = await parseJsonObject(request);
  if (!parsedBody.ok) return parsedBody.response;

  const instruction =
    typeof parsedBody.data.instruction === 'string'
      ? parsedBody.data.instruction.trim().slice(0, 1000)
      : '';
  if (!instruction) {
    return jsonNoStore(
      { error: '請輸入您希望調整提問清單的指示。' },
      { status: 400 }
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

  const careeName =
    typeof parsedBody.data.careeName === 'string'
      ? parsedBody.data.careeName.trim().slice(0, 64)
      : '就醫者';
  const currentQuestions = Array.isArray(parsedBody.data.currentQuestions)
    ? parsedBody.data.currentQuestions.filter(isPlainObject).slice(0, 30)
    : [];
  const selfReported = isPlainObject(parsedBody.data.selfReported)
    ? parsedBody.data.selfReported
    : {};

  try {
    const prompt = `你正在協助家屬微調就醫者「${careeName || '就醫者'}」看診前要問醫師的列點清單。

【目前醫師詢問清單】
${
  currentQuestions.length > 0
    ? currentQuestions
        .map((q, i) => `${i + 1}. ${String(q.text ?? '').slice(0, 300)}`)
        .join('\n')
    : '（目前為空）'
}

【就醫者自述過敏與病史背景（供參考）】
- 病史：${String(selfReported.medicalHistory ?? '').trim().slice(0, 500) || '尚未填寫'}
- 藥物過敏：${String(selfReported.drugAllergies ?? '').trim().slice(0, 300) || '尚未填寫'}
- 食物過敏：${String(selfReported.foodAllergies ?? '').trim().slice(0, 300) || '尚未填寫'}

【家屬最新調整指令】
「${instruction}」

請嚴格依照家屬指令新增、刪除、合併或改寫提問項目，保持每題清楚口語、適合在門診直接向醫師發問，並以簡短一句話回覆已完成的調整內容。`;

    const response = await generateContentWithRetry({
      contents: prompt,
      config: {
        systemInstruction:
          '你是台灣家庭陪診提問微調助手，僅協助調整問診問題清單，絕不提供醫療診斷。回覆必須為繁體中文 JSON。',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            updatedQuestions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '調整後的完整列點式醫師詢問清單。',
            },
            replyMessage: {
              type: Type.STRING,
              description: '給家屬的簡短對話回覆，說明已依指示調整哪些內容。',
            },
          },
          required: ['updatedQuestions', 'replyMessage'],
        },
      },
    });

    let parsed: { updatedQuestions?: unknown; replyMessage?: unknown } = {};
    try {
      const candidate: unknown = JSON.parse((response.text ?? '{}').trim());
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

    const questions = (
      Array.isArray(parsed.updatedQuestions) ? parsed.updatedQuestions : []
    )
      .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
      .map((text, idx) => ({
        questionId: `q-ref-${Date.now()}-${idx + 1}`,
        order: idx + 1,
        text: toTraditionalChinese(text.trim()),
        source: 'DIALOG_REFINED' as const,
      }));

    return jsonNoStore({
      aiConnected: true,
      questions,
      replyMessage: toTraditionalChinese(
        typeof parsed.replyMessage === 'string' && parsed.replyMessage.trim()
          ? parsed.replyMessage
          : '已為您更新醫師詢問項目清單。'
      ),
      aiDisclaimer: AI_DISCLAIMER,
    });
  } catch (err) {
    if (err instanceof GeminiTimeoutError) {
      return jsonNoStore(
        {
          aiConnected: false,
          apiKeyMissing: false,
          error: '提問清單微調逾時，請稍後再試一次。',
        },
        { status: 504 }
      );
    }
    if (isApiKeyError(err)) {
      return jsonNoStore(
        {
          aiConnected: false,
          apiKeyMissing: true,
          message: NO_API_KEY_MESSAGE,
        },
        { status: 503 }
      );
    }
    return jsonNoStore(
      {
        aiConnected: false,
        apiKeyMissing: false,
        error: formatGeminiError(err, '提問清單微調暫時無法回應，請稍後再試一次。'),
      },
      { status: 502 }
    );
  }
}
