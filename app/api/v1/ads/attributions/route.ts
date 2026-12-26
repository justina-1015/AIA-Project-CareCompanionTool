import { checkRateLimit, jsonNoStore, parseJsonObject } from '@/lib/api-utils';
import {
  getAuthenticatedSession,
  isSameOriginRequest,
} from '@/lib/health-auth';
import {
  PharmacyNotFoundError,
  createPharmacyAttribution,
  createPharmacyAttributionsBatch,
} from '@/lib/pharmacy-commerce-db';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: '不合法的跨來源請求。' }, { status: 403 });
  }

  const session = await getAuthenticatedSession(request);
  if (!session) {
    return jsonNoStore(
      { error: '請先登入家庭帳號後再領取優惠券。' },
      { status: 401 }
    );
  }
  if (session.role === 'PHARMACY_PARTNER') {
    return jsonNoStore(
      { error: '合作藥局帳號不可領取消費者優惠券。' },
      { status: 403 }
    );
  }

  const rl = checkRateLimit(`ads:claim:${session.userId}`, {
    maxRequests: 25,
    windowMs: 60_000,
  });
  if (!rl.ok) return rl.response;

  const parsed = await parseJsonObject(request, 16 * 1024);
  if (!parsed.ok) return parsed.response;

  // 支援一鍵領取多張優惠券的單一 Batch 請求
  if (Array.isArray(parsed.data.pharmacyIds)) {
    const ids = parsed.data.pharmacyIds.filter(
      (id): id is string => typeof id === 'string' && id.trim().length > 0
    );
    if (ids.length === 0) {
      return jsonNoStore(
        { error: '請至少指定一間合作藥局。' },
        { status: 400 }
      );
    }
    try {
      const attributions = await createPharmacyAttributionsBatch(ids, session.userId);
      return jsonNoStore({ attributions });
    } catch (err) {
      console.error('[Ads Attribution BATCH POST] failed:', err);
      return jsonNoStore(
        { error: '一鍵領取優惠券失敗，請稍後再試。' },
        { status: 500 }
      );
    }
  }

  const pharmacyId = parsed.data.pharmacyId;
  if (typeof pharmacyId !== 'string' || !pharmacyId.trim()) {
    return jsonNoStore(
      { error: '請指定合作藥局識別碼。' },
      { status: 400 }
    );
  }

  try {
    // 嚴格以登入 Session 使用者作為領券歸屬，避免偽造 ownerUserId
    const attribution = await createPharmacyAttribution(
      pharmacyId.trim(),
      session.userId
    );
    return jsonNoStore({ attribution });
  } catch (err) {
    if (err instanceof PharmacyNotFoundError) {
      return jsonNoStore({ error: err.message }, { status: 404 });
    }
    console.error('[Ads Attribution POST] failed:', err);
    return jsonNoStore(
      { error: '產生專屬優惠碼失敗，請稍後再試。' },
      { status: 500 }
    );
  }
}
