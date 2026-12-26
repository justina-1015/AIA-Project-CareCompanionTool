import type { NextResponse } from 'next/server';
import { jsonNoStore } from './api-utils';
import {
  getAuthenticatedSession,
  isSameOriginRequest,
  type AuthenticatedSession,
} from './health-auth';

export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
export const MAX_TOTAL_OCR_BYTES = 12 * 1024 * 1024;
export const MAX_AUDIO_JSON_BYTES = 15 * 1024 * 1024;
export const MAX_OCR_JSON_BYTES = 18 * 1024 * 1024;
export const MAX_TEXT_AI_JSON_BYTES = 256 * 1024;

export function extractCleanBase64(raw: string): string {
  const trimmed = raw.trim();
  const commaIdx = trimmed.indexOf(',');
  if (trimmed.startsWith('data:') && commaIdx !== -1) {
    return trimmed.slice(commaIdx + 1).trim();
  }
  return trimmed;
}

export async function requireFamilyAiSession(
  request: Request
): Promise<
  | { ok: true; session: AuthenticatedSession }
  | { ok: false; response: NextResponse }
> {
  if (!isSameOriginRequest(request)) {
    return {
      ok: false,
      response: jsonNoStore({ error: '不合法的跨來源請求。' }, { status: 403 }),
    };
  }

  const session = await getAuthenticatedSession(request);
  if (!session) {
    return {
      ok: false,
      response: jsonNoStore(
        { error: '請先登入家庭帳號後再使用 AI 輔助功能。' },
        { status: 401 }
      ),
    };
  }
  if (session.role === 'PHARMACY_PARTNER') {
    return {
      ok: false,
      response: jsonNoStore(
        { error: '合作藥局帳號無權存取家庭 AI 照護端點。' },
        { status: 403 }
      ),
    };
  }
  return { ok: true, session };
}
