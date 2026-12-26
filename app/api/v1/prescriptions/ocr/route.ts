import { Type } from '@google/genai';
import {
  MAX_IMAGE_BYTES,
  MAX_OCR_JSON_BYTES,
  MAX_TOTAL_OCR_BYTES,
  requireFamilyAiSession,
} from '@/lib/ai-route-guard';
import { checkRateLimit, jsonNoStore, parseJsonObject } from '@/lib/api-utils';
import {
  classifyGeminiErrorStatus,
  generateContentWithRetry,
  hasConfiguredGeminiApiKey,
} from '@/lib/gemini';
import {
  MAX_PRESCRIPTION_OCR_IMAGES,
  normalizeExtractedPrescription,
  normalizeImageMimeType,
  parseOcrRequestImagesFromJson,
  type OcrImageInput,
} from '@/lib/prescription-ocr';
import { AI_DISCLAIMER, NO_API_KEY_MESSAGE } from '@/lib/types';

export const dynamic = 'force-dynamic';

async function extractImagesFromRequest(
  request: Request
): Promise<
  | { ok: true; images: OcrImageInput[] }
  | { ok: false; status: number; error: string }
> {
  const contentType = request.headers.get('content-type') || '';

  if (contentType.includes('multipart/form-data')) {
    const clHeader = request.headers.get('content-length');
    if (clHeader && Number.isFinite(Number(clHeader)) && Number(clHeader) > MAX_OCR_JSON_BYTES) {
      return {
        ok: false,
        status: 413,
        error: '多張處方箋總容量超過上限（12 MB），請縮減張數或解析度後再上傳。',
      };
    }
    const formData = await request.formData();
    const rawEntries = [
      ...formData.getAll('files'),
      ...formData.getAll('file'),
      ...formData.getAll('images'),
    ];
    const images: OcrImageInput[] = [];
    let totalBytes = 0;
    for (const entry of rawEntries) {
      if (images.length >= MAX_PRESCRIPTION_OCR_IMAGES) break;
      if (!(entry instanceof File) || entry.size <= 0) continue;
      if (!entry.type || !entry.type.toLowerCase().startsWith('image/')) {
        continue;
      }
      if (entry.size > MAX_IMAGE_BYTES) {
        return {
          ok: false,
          status: 413,
          error: '單張處方箋圖片超過上限（6 MB），請壓縮後再上傳。',
        };
      }
      totalBytes += entry.size;
      if (totalBytes > MAX_TOTAL_OCR_BYTES) {
        return {
          ok: false,
          status: 413,
          error: '多張處方箋總容量超過上限（12 MB），請減少張數或壓縮後再試。',
        };
      }
      const buffer = Buffer.from(await entry.arrayBuffer());
      if (buffer.byteLength === 0) continue;
      images.push({
        imageBase64: buffer.toString('base64'),
        mimeType: normalizeImageMimeType(entry.type),
      });
    }
    return { ok: true, images };
  }

  const parsed = await parseJsonObject(request, MAX_OCR_JSON_BYTES);
  if (!parsed.ok) {
    return { ok: false, status: parsed.response.status, error: parsed.response.status === 413 ? '多張處方箋總容量超過上限（12 MB），請減少張數後再試。' : '無法解析請求 JSON 內容。' };
  }
  const images = parseOcrRequestImagesFromJson(
    parsed.data,
    MAX_PRESCRIPTION_OCR_IMAGES
  );
  let totalBytes = 0;
  for (const img of images) {
    const imgBytes = Buffer.from(img.imageBase64, 'base64').byteLength;
    if (imgBytes > MAX_IMAGE_BYTES) {
      return {
        ok: false,
        status: 413,
        error: '單張處方箋圖片超過上限（6 MB），請壓縮後再上傳。',
      };
    }
    totalBytes += imgBytes;
    if (totalBytes > MAX_TOTAL_OCR_BYTES) {
      return {
        ok: false,
        status: 413,
        error: '多張處方箋總容量超過上限（12 MB），請減少張數或壓縮後再試。',
      };
    }
  }
  return { ok: true, images };
}

export async function POST(request: Request) {
  const auth = await requireFamilyAiSession(request);
  if (!auth.ok) return auth.response;

  const rl = checkRateLimit(`ai:ocr:${auth.session.userId}`, {
    maxRequests: 15,
    windowMs: 60_000,
  });
  if (!rl.ok) return rl.response;

  try {
    const extractedInput = await extractImagesFromRequest(request);
    if (!extractedInput.ok) {
      return jsonNoStore(
        { error: extractedInput.error },
        { status: extractedInput.status }
      );
    }

    const { images } = extractedInput;
    if (images.length === 0) {
      return jsonNoStore(
        { error: '請至少上傳 1 張有效的處方箋或藥袋照片（JPG / PNG / WebP）。' },
        { status: 400 }
      );
    }

    if (!hasConfiguredGeminiApiKey()) {
      return jsonNoStore(
        { apiKeyMissing: true, error: NO_API_KEY_MESSAGE },
        { status: 503 }
      );
    }

    const imageParts = images.map((img) => ({
      inlineData: {
        mimeType: img.mimeType,
        data: img.imageBase64,
      },
    }));

    const multiHint =
      images.length > 1
        ? `使用者共上傳了 ${images.length} 張同一次看診相關單據（可能是處方箋正反面、慢箋聯或多張藥袋），請交叉比對並合併整合所有照片中的資訊，輸出單一完整結構化結果。`
        : '請辨識這張台灣醫療處方箋、慢箋或藥袋上的關鍵排程資訊。';

    const response = await generateContentWithRetry({
      contents: {
        parts: [
          ...imageParts,
          {
            text: `${multiHint}
請擷取以下欄位並一律使用台灣繁體中文輸出：
1. title：處方或追蹤名稱（例如「降血壓慢性病連續處方箋」或主要科別／慢性病處方名稱）
2. hospitalOrClinic：開立醫療院所與科別（例如「台大醫院 心臟內科」）
3. issueDate：開立日期，請務必將民國年換算為西曆 YYYY-MM-DD 格式（例如民國 115 年 = 2026 年）；若所有照片皆未標示則回傳空字串
4. daysSupplyPerRefill：每次給藥天數（例如 28 或 30）
5. totalRefills：可調劑次數（1、2 或 3）
6. isChronicContinuous：是否為慢性病連續處方箋（true / false）
若照片中未標示某欄位，請留空或給出合理預設值供使用者覆核。`,
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            hospitalOrClinic: { type: Type.STRING },
            issueDate: {
              type: Type.STRING,
              description: '西曆 YYYY-MM-DD 格式，若無法辨識則留空字串',
            },
            daysSupplyPerRefill: { type: Type.INTEGER },
            totalRefills: { type: Type.INTEGER },
            isChronicContinuous: { type: Type.BOOLEAN },
          },
          required: [
            'title',
            'hospitalOrClinic',
            'issueDate',
            'daysSupplyPerRefill',
            'totalRefills',
            'isChronicContinuous',
          ],
        },
      },
    });

    let parsedJson: Record<string, unknown> = {};
    try {
      const candidate: unknown = JSON.parse((response.text ?? '{}').trim());
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        parsedJson = candidate as Record<string, unknown>;
      }
    } catch {
      return jsonNoStore(
        { error: 'AI 回傳格式異常，請重新拍攝或改以手動輸入。' },
        { status: 502 }
      );
    }

    const extracted = normalizeExtractedPrescription(parsedJson);

    return jsonNoStore({
      extracted,
      imageCount: images.length,
      aiDisclaimer: AI_DISCLAIMER,
    });
  } catch (err) {
    const classified = classifyGeminiErrorStatus(
      err,
      '單據辨識暫時失敗，請改以手動輸入。'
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
