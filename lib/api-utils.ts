import { NextResponse } from 'next/server';

export const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store',
} as const;

export const DEFAULT_MAX_JSON_BYTES = 16 * 1024 * 1024;

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * 移除零寬字元與 BOM 後執行 trim，避免使用者或惡意輸入以 \u200B 等字元繞過必填驗證
 */
export function sanitizeTrimmedText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u200B-\u200D\uFEFF\u2060]/g, '').trim();
}

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

export function jsonNoStore(data: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  headers.set('Cache-Control', 'no-store');
  return NextResponse.json(data, { ...init, headers });
}

export function getClientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const xff = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (xff) return xff;
  return 'unknown';
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();
const MAX_RATE_BUCKETS = 2000;

/**
 * 輕量 Isolate 層滑動視窗限流保護（搭配 Cloudflare WAF Rate Limiting Rule 可達全域防護）
 */
export function checkRateLimit(
  key: string,
  options: { maxRequests: number; windowMs: number }
): { ok: true } | { ok: false; retryAfterSeconds: number; response: NextResponse } {
  const now = Date.now();
  if (rateBuckets.size > MAX_RATE_BUCKETS) {
    for (const [k, b] of rateBuckets) {
      if (b.resetAt <= now) rateBuckets.delete(k);
    }
    if (rateBuckets.size > MAX_RATE_BUCKETS) {
      rateBuckets.clear();
    }
  }

  let bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + options.windowMs };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;

  if (bucket.count > options.maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    return {
      ok: false,
      retryAfterSeconds,
      response: jsonNoStore(
        {
          error: `請求過於頻繁，請於 ${retryAfterSeconds} 秒後再試。`,
          retryAfterSeconds,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(retryAfterSeconds) },
        }
      ),
    };
  }
  return { ok: true };
}

/**
 * 前置串流式 HTTP Body 容量檢查：
 * 1. 先檢查 Content-Length 標頭
 * 2. 再透過 ReadableStream 逐塊累加位元組數，一旦超標立即 cancel 並回傳 413
 */
export async function readBodyTextWithLimit(
  request: Request,
  maxBytes: number
): Promise<{ ok: true; text: string } | { ok: false; response: NextResponse }> {
  const clHeader = request.headers.get('content-length');
  if (clHeader) {
    const declared = Number(clHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        response: jsonNoStore(
          {
            error: `請求內容過大（超過 ${Math.round(maxBytes / (1024 * 1024) * 10) / 10} MB 上限），請縮減檔案後再試。`,
          },
          { status: 413 }
        ),
      };
    }
  }

  if (!request.body) {
    return { ok: true, text: '' };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return {
          ok: false,
          response: jsonNoStore(
            {
              error: `請求內容過大（超過 ${Math.round(maxBytes / (1024 * 1024) * 10) / 10} MB 上限），請縮減檔案後再試。`,
            },
            { status: 413 }
          ),
        };
      }
      chunks.push(value);
    }
  } catch {
    return {
      ok: false,
      response: jsonNoStore(
        { error: '讀取請求內容失敗，請檢查網路連線後重試。' },
        { status: 400 }
      ),
    };
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}

export async function parseJsonObject(
  request: Request,
  maxBytes: number = DEFAULT_MAX_JSON_BYTES
): Promise<
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; response: NextResponse }
> {
  const bodyRes = await readBodyTextWithLimit(request, maxBytes);
  if (!bodyRes.ok) return bodyRes;
  if (!bodyRes.text.trim()) {
    return {
      ok: false,
      response: jsonNoStore(
        { error: '無法解析請求 JSON 內容。' },
        { status: 400 }
      ),
    };
  }
  try {
    const raw: unknown = JSON.parse(bodyRes.text);
    if (!isPlainObject(raw)) {
      return {
        ok: false,
        response: jsonNoStore(
          { error: '請求格式錯誤，須為 JSON 物件。' },
          { status: 400 }
        ),
      };
    }
    return { ok: true, data: raw };
  } catch {
    return {
      ok: false,
      response: jsonNoStore(
        { error: '無法解析請求 JSON 內容。' },
        { status: 400 }
      ),
    };
  }
}

export function asOptionalTrimmedString(value: unknown): string | undefined {
  const trimmed = sanitizeTrimmedText(value);
  return trimmed || undefined;
}
