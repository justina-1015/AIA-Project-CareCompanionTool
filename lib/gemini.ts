import {
  GoogleGenAI,
  ThinkingLevel,
  type GenerateContentParameters,
  type GenerateContentResponse,
} from '@google/genai';

import { NO_API_KEY_MESSAGE } from './types';

const cachedClients = new Map<string, GoogleGenAI>();
const authCooldownUntil = new Map<string, number>();
const AUTH_COOLDOWN_MS = 2 * 60 * 1000;

function shortKeyFingerprint(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${value.length}:${(hash >>> 0).toString(16)}`;
}

function getCredentialKey(cred: GeminiCredentialCandidate): string {
  return `${cred.source}:${cred.vertexai ? 'vertex' : 'std'}:${shortKeyFingerprint(cred.apiKey)}`;
}

function markCredentialAuthFailed(cred: GeminiCredentialCandidate): void {
  authCooldownUntil.set(getCredentialKey(cred), Date.now() + AUTH_COOLDOWN_MS);
}

function isCredentialCoolingDown(cred: GeminiCredentialCandidate): boolean {
  const until = authCooldownUntil.get(getCredentialKey(cred));
  if (!until) return false;
  if (Date.now() >= until) {
    authCooldownUntil.delete(getCredentialKey(cred));
    return false;
  }
  return true;
}

export class NoApiKeyError extends Error {
  constructor() {
    super(NO_API_KEY_MESSAGE);
    this.name = 'NoApiKeyError';
  }
}

function isValidApiKeyValue(raw: string): boolean {
  if (!raw || raw.length < 10) return false;
  const upper = raw.toUpperCase();
  if (
    upper === 'MY_GEMINI_API_KEY' ||
    upper === 'MY_GEMINI_API_KEY01' ||
    upper === 'YOUR_GEMINI_API_KEY' ||
    upper === 'YOUR_GEMINI_API_KEY01' ||
    upper === 'REPLACE_ME' ||
    upper === 'NONE'
  ) {
    return false;
  }
  return true;
}

export type GeminiSecretSource = 'GEMINI_API_KEY';

export interface GeminiCredentialCandidate {
  source: GeminiSecretSource;
  apiKey: string;
  vertexai: boolean;
}

/**
 * 單一職責：從伺服器端 Secrets 環境變數讀取標準 GEMINI_API_KEY
 * - AQ.* 金鑰（包含 AI Studio 綁定服務帳戶核發者）優先走標準 Gemini API（vertexai: false），
 *   避免受組織政策限制的金鑰先打到 Vertex AI 回傳 403，同時保留 vertexai: true 作為備援
 * - 近期驗證失敗（401/403）的候選會暫時後移 2 分鐘，避免重複耗時
 */
export function resolveGeminiCredentials(): GeminiCredentialCandidate[] {
  const list: GeminiCredentialCandidate[] = [];
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? '';

  if (isValidApiKeyValue(apiKey)) {
    if (apiKey.startsWith('AQ.')) {
      list.push({ source: 'GEMINI_API_KEY', apiKey, vertexai: false });
      list.push({ source: 'GEMINI_API_KEY', apiKey, vertexai: true });
    } else {
      list.push({ source: 'GEMINI_API_KEY', apiKey, vertexai: false });
    }
  }

  // 將近期驗證失敗的憑證候選暫時後移，避免每次請求重複耗時等待 401/403
  const healthy = list.filter((c) => !isCredentialCoolingDown(c));
  const cooling = list.filter((c) => isCredentialCoolingDown(c));
  return [...healthy, ...cooling];
}

export function resolveGeminiApiKey(): string | null {
  return resolveGeminiCredentials()[0]?.apiKey ?? null;
}

export function hasConfiguredGeminiApiKey(): boolean {
  return resolveGeminiCredentials().length > 0;
}

export function isApiKeyError(err: unknown): boolean {
  if (err instanceof NoApiKeyError) return true;
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  return (
    raw.includes('API_KEY_INVALID') ||
    raw.includes('API_KEY_SERVICE_BLOCKED') ||
    raw.includes('API key not valid') ||
    raw.includes('API key must be set') ||
    raw.includes('API keys are not supported') ||
    raw.includes('GEMINI_API_KEY') ||
    raw.includes('UNAUTHENTICATED') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('"code":401') ||
    raw.includes('"code":403') ||
    raw.includes(NO_API_KEY_MESSAGE) ||
    (lower.includes('api key') &&
      (lower.includes('invalid') ||
        lower.includes('missing') ||
        lower.includes('not')))
  );
}

export function isVertexExpressMode(): boolean {
  return resolveGeminiCredentials()[0]?.vertexai ?? false;
}

function getGeminiClientForCredential(
  cred: GeminiCredentialCandidate,
  apiVersion?: 'v1beta'
): GoogleGenAI {
  const effectiveApiVersion = cred.vertexai ? undefined : apiVersion;
  const keyFingerprint = `${cred.apiKey.length}:${cred.apiKey.slice(-6)}`;
  const cacheKey = `${cred.source}:${cred.vertexai ? 'vertex' : 'aistudio'}:${effectiveApiVersion ?? 'default'}:${keyFingerprint}`;
  const existing = cachedClients.get(cacheKey);
  if (existing) return existing;

  const client = new GoogleGenAI({
    apiKey: cred.apiKey,
    ...(cred.vertexai ? { vertexai: true } : {}),
    ...(effectiveApiVersion ? { apiVersion: effectiveApiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  cachedClients.set(cacheKey, client);
  return client;
}

export function getGeminiClient(apiVersion?: 'v1beta'): GoogleGenAI {
  const primary = resolveGeminiCredentials()[0];
  if (!primary) {
    throw new NoApiKeyError();
  }
  return getGeminiClientForCredential(primary, apiVersion);
}

export const MAX_TOTAL_GEMINI_CALLS = 3;
export const DEFAULT_TEXT_TIMEOUT_MS = 22_000;

export function isRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return msg.includes('"code":429') || msg.includes('RESOURCE_EXHAUSTED');
}

export function isBillingOrPaymentError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('"code":402') ||
    msg.includes('PAYMENT_REQUIRED') ||
    /billing|quota.*hard|credits/i.test(msg)
  );
}

export function isInvalidArgumentError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return msg.includes('"code":400') || msg.includes('INVALID_ARGUMENT');
}

export function extractRetryAfterSeconds(err: unknown): number | undefined {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const retryMatch = msg.match(/retry[-_ ]?after["']?\s*[:=]\s*["']?(\d+)/i);
  if (retryMatch) {
    const val = Number(retryMatch[1]);
    if (Number.isFinite(val) && val > 0) return Math.min(val, 120);
  }
  const delayMatch = msg.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (delayMatch) {
    const val = Math.ceil(Number(delayMatch[1]));
    if (Number.isFinite(val) && val > 0) return Math.min(val, 120);
  }
  return undefined;
}

function isRetryableStatus(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('"code":503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('"code":500') ||
    msg.includes('INTERNAL') ||
    msg.includes('fetch failed')
  );
}

function isModelNotFoundOrUnsupported(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('"code":404') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('not found') ||
    msg.includes('not supported')
  );
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const VERTEX_EXPRESS_TEXT_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
] as const;

export const VERTEX_EXPRESS_STT_MODELS = [
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
] as const;

export function buildTextTargetsForCredential(
  cred: Pick<GeminiCredentialCandidate, 'vertexai'>,
  primaryModel: string,
  fallbackModels: string[],
  apiVersion?: 'v1beta'
): Array<{ model: string; ver?: 'v1beta'; lowThinking: boolean }> {
  const rawTargets: Array<{ model: string; ver?: 'v1beta' }> = cred.vertexai
    ? [
        // Vertex AI Express (AQ.*) 優先使用穩定 GA 模型，避免打到 AI Studio 專屬模型別名回傳 404
        ...VERTEX_EXPRESS_TEXT_MODELS.map((m) => ({ model: m })),
        { model: primaryModel },
        ...fallbackModels.map((m) => ({ model: m })),
      ]
    : [
        { model: primaryModel, ver: apiVersion },
        ...fallbackModels.map((m) => ({ model: m, ver: 'v1beta' as const })),
        ...fallbackModels.map((m) => ({ model: m, ver: undefined })),
        { model: 'gemini-2.5-flash', ver: undefined },
      ];

  const seen = new Set<string>();
  const deduped: Array<{ model: string; ver?: 'v1beta'; lowThinking: boolean }> = [];
  for (const t of rawTargets) {
    const effectiveVer = cred.vertexai ? undefined : t.ver;
    const key = `${t.model}::${effectiveVer ?? 'default'}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push({
      model: t.model,
      ver: effectiveVer,
      lowThinking: t.model.startsWith('gemini-4-'),
    });
  }
  return deduped;
}

/**
 * 具備整體時間預算（deadlineAt）與總呼叫上限（≤ 3 次）的文字／多模態生成函式：
 * - 預設優先呼叫標準 Gemini API 穩定快速模型 gemini-3.5-flash-lite，備援 gemini-4-hydrogen / gemini-2.5-flash
 * - 遇 429／402 立即快速失敗，不再展開所有端點與模型造成呼叫風暴
 * - 移除 INVALID_ARGUMENT 重試，避免無效音訊／圖片重複浪費配額
 */
export async function generateContentWithRetry(
  params: Omit<GenerateContentParameters, 'model'> & {
    primaryModel?: string;
    fallbackModels?: string[];
    apiVersion?: 'v1beta';
    timeoutMs?: number;
    maxTotalCalls?: number;
    deadlineAt?: number;
    abortSignal?: AbortSignal;
  }
): Promise<GenerateContentResponse> {
  const credentials = resolveGeminiCredentials();
  if (credentials.length === 0) {
    throw new NoApiKeyError();
  }

  const {
    primaryModel = 'gemini-3.5-flash-lite',
    fallbackModels = ['gemini-4-hydrogen'],
    apiVersion,
    timeoutMs = DEFAULT_TEXT_TIMEOUT_MS,
    maxTotalCalls = MAX_TOTAL_GEMINI_CALLS,
    deadlineAt = Date.now() + timeoutMs,
    abortSignal,
    config,
    ...rest
  } = params;

  let lastError: unknown;
  let totalCalls = 0;

  for (const cred of credentials) {
    if (totalCalls >= maxTotalCalls) break;
    const targets = buildTextTargetsForCredential(
      cred,
      primaryModel,
      fallbackModels,
      apiVersion
    );
    let shouldTryNextCredential = false;

    for (const target of targets) {
      if (totalCalls >= maxTotalCalls) break;
      if (abortSignal?.aborted || Date.now() >= deadlineAt) {
        throw lastError ?? new GeminiTimeoutError(timeoutMs);
      }

      const ai = getGeminiClientForCredential(cred, target.ver);
      const baseConfig = target.lowThinking
        ? {
            ...config,
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.LOW,
              ...(config?.thinkingConfig ?? {}),
            },
          }
        : config;

      const remainingBeforeCall = deadlineAt - Date.now();
      if (remainingBeforeCall <= 500) {
        throw lastError ?? new GeminiTimeoutError(timeoutMs);
      }

      const attemptController = new AbortController();
      const onCallerAbort = () => attemptController.abort();
      if (abortSignal) {
        abortSignal.addEventListener('abort', onCallerAbort, { once: true });
      }
      totalCalls += 1;

      try {
        return await withTimeout(
          ai.models.generateContent({
            ...rest,
            model: target.model,
            config: {
              ...baseConfig,
              abortSignal: attemptController.signal,
            },
          }),
          Math.min(timeoutMs, remainingBeforeCall),
          () => attemptController.abort()
        );
      } catch (err) {
        lastError = err;
        if (err instanceof GeminiTimeoutError || abortSignal?.aborted) {
          throw err instanceof GeminiTimeoutError
            ? err
            : new GeminiTimeoutError(timeoutMs);
        }
        console.error(
          `[Gemini generateContent] cred=${cred.source}(${cred.vertexai ? 'vertex' : 'std'}) model=${target.model} ver=${target.ver ?? 'default'} call=${totalCalls}/${maxTotalCalls} failed:`,
          err instanceof Error
            ? err.message.slice(0, 220)
            : String(err).slice(0, 220)
        );
        // 429 / 402 / 400(INVALID_ARGUMENT)：立即快速失敗，不扇出所有模型
        if (
          isRateLimitError(err) ||
          isBillingOrPaymentError(err) ||
          isInvalidArgumentError(err)
        ) {
          throw err;
        }
        if (isApiKeyError(err)) {
          markCredentialAuthFailed(cred);
          shouldTryNextCredential = true;
          break;
        }
        if (isModelNotFoundOrUnsupported(err)) {
          shouldTryNextCredential = true;
          continue;
        }
        if (isRetryableStatus(err)) {
          const left = deadlineAt - Date.now();
          if (totalCalls < maxTotalCalls && left > 1500) {
            await sleep(500);
            shouldTryNextCredential = true;
            continue;
          }
          throw err;
        }
        throw err;
      } finally {
        if (abortSignal) {
          abortSignal.removeEventListener('abort', onCallerAbort);
        }
      }
    }

    if (!shouldTryNextCredential) {
      break;
    }
  }

  throw lastError;
}

export const STT_PRIMARY_MODEL = 'gemini-3.5-flash-lite';
export const STT_FALLBACK_MODEL = 'gemini-3.5-transcribe';
export const STT_REQUEST_TIMEOUT_MS = 15_000;

export class GeminiTimeoutError extends Error {
  public readonly timeoutMs: number;
  constructor(timeoutMs: number = STT_REQUEST_TIMEOUT_MS) {
    super(`GEMINI_REQUEST_TIMEOUT_${timeoutMs}MS`);
    this.name = 'GeminiTimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

export async function withTimeout<T>(
  task: Promise<T>,
  timeoutMs: number,
  onTimeout?: () => void
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      try {
        onTimeout?.();
      } catch {
        // Ignore abort callback errors
      }
      reject(new GeminiTimeoutError(timeoutMs));
    }, timeoutMs);
  });

  try {
    return await Promise.race([task, timeoutPromise]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export function isNoSpeechTranscript(rawText: string | undefined): boolean {
  const cleaned = (rawText ?? '')
    .trim()
    .replace(/^["「『]+|["」』]+$/g, '')
    .trim();
  if (!cleaned) return true;
  return /^\[?\s*(NO_SPEECH|無語音|沒有語音|無有效語音|靜音|無法辨識)\s*\]?$/i.test(
    cleaned
  );
}

/**
 * 台灣國語、台語（台灣閩南語）與國台語夾雜專用語音轉寫系統指令
 * 確保高齡長輩或家屬以台語口述身體感受與醫囑時，能正確語意理解並以道地台灣繁體中文輸出
 */
export const TAIWAN_SPEECH_SYSTEM_INSTRUCTION = `你是專業的台灣家庭醫療照護語音轉寫專家，專精聽懂：
1. 台灣國語（含台灣腔調與長輩口音）
2. 台灣台語／閩南語（Taiwanese Hokkien）
3. 國台語夾雜（Code-switching）與台灣日常醫療口語

【轉寫與語意轉換核心規則（極重要）】
1. **必須 100% 輸出台灣繁體中文（正體中文，zh-TW）**，嚴禁出現任何簡體字、中國大陸用語、漢語拼音或台羅拼音。
2. **台語語音處理**：當說話者講台語或國台語夾雜時，請依據發音與上下文準確理解語意，直接轉寫為自然、忠實原意的台灣繁體中文書面口語，例如：
   - 「頭殼暈／頭殼痛」→「頭暈／頭痛」
   - 「腹肚痛／胃槽無爽快」→「肚子痛／胃部不舒服」
   - 「跤水腫／跤酸痛」→「腳水腫／腳痠痛」
   - 「血壓懸／血壓傷懸」→「血壓高／血壓偏高」
   - 「食藥仔／食飽未」→「吃藥／飯後」
   - 「無元氣／真忝／睏袂去」→「沒精神／很累／睡不著」
   - 「嗽／流鼻水／燒」→「咳嗽／流鼻水／發燒」
   - 「透早／暗時／規工」→「早上／晚上／整天」
   - 「兩禮拜後／下個月轉去複診」→「兩週後／下個月回診」
3. **忠實保留關鍵數值與事實**：完整保留說話者親口提及的數值、體溫、藥物名稱、劑量與日期時間，嚴禁臆測或杜撰未提及的內容。
4. **純文字輸出**：只輸出轉寫後的繁體中文內容本身，不要加上前綴說明、引號或額外評論。
5. **無語音防幻覺規則**：如果音訊內容完全是靜音、純環境雜音、單音訊號，或聽不出任何清晰的人類說話聲，請**只輸出** [NO_SPEECH]，絕對不可依據範例或情境提示編造虛構語句。`;

export function buildSttTargetsForCredential(
  cred: Pick<GeminiCredentialCandidate, 'vertexai'>
): Array<{ model: string; apiVersion?: 'v1beta' }> {
  const ordered = cred.vertexai
    ? [...VERTEX_EXPRESS_STT_MODELS, STT_PRIMARY_MODEL, STT_FALLBACK_MODEL]
    : [STT_PRIMARY_MODEL, STT_FALLBACK_MODEL, ...VERTEX_EXPRESS_STT_MODELS];

  const seen = new Set<string>();
  const deduped: Array<{ model: string; apiVersion?: 'v1beta' }> = [];
  for (const model of ordered) {
    if (seen.has(model)) continue;
    seen.add(model);
    deduped.push({ model });
  }
  return deduped;
}

/**
 * 語音轉文字（STT）極速轉寫函式（目標 10 秒內完成）：
 * 1. 標準 AI Studio 金鑰優先使用 gemini-3.5-flash-lite / gemini-3.5-transcribe
 * 2. Vertex AI Express 金鑰（AQ.*）優先使用穩定 GA 輕量模型 gemini-2.5-flash-lite / gemini-2.5-flash，避免模型 404
 * 3. 單次 API 請求強制加上 15 秒 Timeout（逾時立即中止並回報，避免乾等超過 2 分鐘）
 * 4. 若某一憑證或端點模式全數 401/403/404，自動繼續嘗試下一個憑證候選
 */
export async function transcribeAudioWithRetry(options: {
  audioBase64: string;
  mimeType: string;
  prompt: string;
  timeoutMs?: number;
  maxTotalCalls?: number;
  deadlineAt?: number;
}): Promise<GenerateContentResponse> {
  const credentials = resolveGeminiCredentials();
  if (credentials.length === 0) {
    throw new NoApiKeyError();
  }

  const {
    audioBase64,
    mimeType,
    prompt,
    timeoutMs = STT_REQUEST_TIMEOUT_MS,
    maxTotalCalls = MAX_TOTAL_GEMINI_CALLS,
    deadlineAt = Date.now() + timeoutMs,
  } = options;
  const normalizedMime = normalizeAudioMimeType(mimeType);

  const contents = {
    parts: [
      {
        inlineData: {
          mimeType: normalizedMime,
          data: audioBase64,
        },
      },
      { text: prompt },
    ],
  };

  let lastError: unknown;
  let lastEmptyResponse: GenerateContentResponse | null = null;
  let totalCalls = 0;

  for (const cred of credentials) {
    if (totalCalls >= maxTotalCalls) break;
    const targets = buildSttTargetsForCredential(cred);
    let shouldTryNextCredential = false;

    for (const target of targets) {
      if (totalCalls >= maxTotalCalls) break;
      const remainingMs = deadlineAt - Date.now();
      if (remainingMs <= 500) {
        throw lastError ?? new GeminiTimeoutError(timeoutMs);
      }

      const ai = getGeminiClientForCredential(cred, target.apiVersion);
      const controller = new AbortController();
      totalCalls += 1;

      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model: target.model,
            contents,
            config: {
              systemInstruction: TAIWAN_SPEECH_SYSTEM_INSTRUCTION,
              abortSignal: controller.signal,
            },
          }),
          Math.min(timeoutMs, remainingMs),
          () => controller.abort()
        );

        if (response.text && response.text.trim().length > 0) {
          return response;
        }
        lastEmptyResponse = response;
        break;
      } catch (err) {
        lastError = err;
        console.error(
          `[Gemini transcribeAudio] cred=${cred.source}(${cred.vertexai ? 'vertex' : 'std'}) model=${target.model} call=${totalCalls}/${maxTotalCalls} failed:`,
          err instanceof Error
            ? err.message.slice(0, 220)
            : String(err).slice(0, 220)
        );

        if (err instanceof GeminiTimeoutError) {
          throw err;
        }
        // 429 / 402 / INVALID_ARGUMENT：立即快速失敗
        if (
          isRateLimitError(err) ||
          isBillingOrPaymentError(err) ||
          isInvalidArgumentError(err)
        ) {
          throw err;
        }
        if (isApiKeyError(err)) {
          markCredentialAuthFailed(cred);
          shouldTryNextCredential = true;
          break;
        }
        if (isModelNotFoundOrUnsupported(err)) {
          shouldTryNextCredential = true;
          continue;
        }
        throw err;
      }
    }

    if (!shouldTryNextCredential) {
      break;
    }
  }

  if (lastEmptyResponse) {
    return lastEmptyResponse;
  }

  throw lastError;
}

/**
 * 全站統一語音轉繁體中文入口：
 * 結合輕量極速國台語轉寫 + [NO_SPEECH] 防幻覺檢查 + OpenCC（cn -> tw）決定性後處理
 */
export async function transcribeAudioToTraditionalText(options: {
  audioBase64: string;
  mimeType: string;
  prompt: string;
  timeoutMs?: number;
  maxTotalCalls?: number;
  deadlineAt?: number;
}): Promise<string> {
  const { toTraditionalChinese } = await import('./zh-tw');
  const response = await transcribeAudioWithRetry(options);
  const raw = (response.text ?? '')
    .trim()
    .replace(/^["「『]+|["」』]+$/g, '')
    .trim();
  if (isNoSpeechTranscript(raw)) {
    return '';
  }
  return toTraditionalChinese(raw);
}

export function normalizeAudioMimeType(rawMime?: string): string {
  if (!rawMime) return 'audio/webm';
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (base === 'audio/x-m4a' || base === 'audio/m4a') return 'audio/mp4';
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base.startsWith('audio/')) return base;
  return 'audio/webm';
}

export interface ClassifiedGeminiError {
  status: 400 | 429 | 502 | 503 | 504;
  retryAfterSeconds?: number;
  isApiKeyMissing?: boolean;
  isTimeout?: boolean;
  message: string;
}

/**
 * 統一將 Gemini API 錯誤對應至正確 HTTP 狀態碼，避免 429／503／400 全部錯轉成 500／502
 */
export function classifyGeminiErrorStatus(
  err: unknown,
  fallbackMessage: string
): ClassifiedGeminiError {
  if (err instanceof GeminiTimeoutError) {
    const secs = Math.round(err.timeoutMs / 1000);
    return {
      status: 504,
      isTimeout: true,
      message: `AI 服務處理逾時（超過 ${secs} 秒），請稍後再試或改以文字輸入。`,
    };
  }
  if (isApiKeyError(err)) {
    return {
      status: 503,
      isApiKeyMissing: true,
      message: NO_API_KEY_MESSAGE,
    };
  }
  if (isRateLimitError(err) || isBillingOrPaymentError(err)) {
    return {
      status: 429,
      retryAfterSeconds: extractRetryAfterSeconds(err) ?? 15,
      message: 'AI 服務目前配額繁忙，請稍候幾秒再試一次。',
    };
  }
  if (isInvalidArgumentError(err)) {
    return {
      status: 400,
      message: '送出的語音或圖片格式無法辨識，請重新拍攝／錄音或改以文字輸入。',
    };
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (
    msg.includes('UNAVAILABLE') ||
    msg.includes('"code":503') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('"code":404')
  ) {
    return {
      status: 503,
      message: 'AI 模型目前正值高峰忙碌中，請稍候幾秒後再試一次。',
    };
  }
  return {
    status: 502,
    message: formatGeminiError(err, fallbackMessage),
  };
}

export function formatGeminiError(err: unknown, fallbackMessage: string): string {
  if (err instanceof GeminiTimeoutError) {
    const secs = Math.round(err.timeoutMs / 1000);
    return `語音辨識逾時（超過 ${secs} 秒），請確認網路連線或縮短錄音後再試，亦可改以文字輸入。`;
  }
  if (isApiKeyError(err)) {
    return NO_API_KEY_MESSAGE;
  }
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('"code":429')) {
    return 'AI 服務目前配額繁忙，請稍候幾秒再試一次。';
  }
  if (raw.includes('UNAVAILABLE') || raw.includes('"code":503')) {
    return 'AI 模型目前正值高峰忙碌中，請稍候 3 秒後再點一次。';
  }
  if (raw.includes('NOT_FOUND') || raw.includes('"code":404')) {
    return '語音／文字模型端點暫時無法回應，請稍後再試。';
  }
  if (raw.startsWith('{') && raw.includes('"error"')) {
    return fallbackMessage;
  }
  return fallbackMessage;
}
