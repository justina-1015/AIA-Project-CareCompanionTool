import { NextResponse } from 'next/server';

export const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store',
} as const;

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

export function jsonNoStore(data: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  headers.set('Cache-Control', 'no-store');
  return NextResponse.json(data, { ...init, headers });
}

export async function parseJsonObject(
  request: Request
): Promise<
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; response: NextResponse }
> {
  try {
    const raw: unknown = await request.json();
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
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}
