import { checkRateLimit, jsonNoStore, parseJsonObject } from '@/lib/api-utils';
import {
  getAuthenticatedSession,
  isSameOriginRequest,
} from '@/lib/health-auth';
import {
  getPharmacyAnalytics,
  redeemPharmacyCoupon,
} from '@/lib/pharmacy-commerce-db';

export const dynamic = 'force-dynamic';

async function requirePharmacistSession(request: Request) {
  const session = await getAuthenticatedSession(request);
  if (!session) {
    return {
      ok: false as const,
      response: jsonNoStore(
        { error: '尚未登入合作藥師帳號，無法存取核銷與統計資料。' },
        { status: 401 }
      ),
    };
  }
  if (session.role !== 'PHARMACY_PARTNER' || !session.linkedPharmacyId) {
    return {
      ok: false as const,
      response: jsonNoStore(
        { error: '僅限已綁定門市之合作藥師帳號執行此操作。' },
        { status: 403 }
      ),
    };
  }
  return { ok: true as const, pharmacyId: session.linkedPharmacyId };
}

export async function GET(request: Request) {
  try {
    const auth = await requirePharmacistSession(request);
    if (!auth.ok) return auth.response;
    return jsonNoStore(await getPharmacyAnalytics(auth.pharmacyId));
  } catch (err) {
    console.error('[Redeem Analytics GET] failed:', err);
    return jsonNoStore(
      { error: '讀取藥局統計資料失敗，請稍後再試。' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: '不合法的跨來源請求。' }, { status: 403 });
  }

  const auth = await requirePharmacistSession(request);
  if (!auth.ok) return auth.response;

  const rl = checkRateLimit(`ads:redeem:${auth.pharmacyId}`, {
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (!rl.ok) return rl.response;

  const parsed = await parseJsonObject(request, 16 * 1024);
  if (!parsed.ok) return parsed.response;

  const couponCode = parsed.data.couponCode;
  if (typeof couponCode !== 'string' || !couponCode.trim()) {
    return jsonNoStore(
      { errorCode: 'CODE_INVALID', error: '請輸入專屬優惠碼進行核銷驗證。' },
      { status: 400 }
    );
  }

  try {
    const result = await redeemPharmacyCoupon(couponCode, auth.pharmacyId);
    if (!result.ok) {
      const statusMap: Record<typeof result.errorCode, number> = {
        CODE_INVALID: 404,
        PHARMACY_MISMATCH: 403,
        CODE_EXPIRED: 410,
        CODE_ALREADY_REDEEMED: 409,
      };
      return jsonNoStore(
        { errorCode: result.errorCode, error: result.message },
        { status: statusMap[result.errorCode] }
      );
    }

    return jsonNoStore({
      attribution: result.attribution,
      analytics: await getPharmacyAnalytics(auth.pharmacyId),
    });
  } catch (err) {
    console.error('[Redeem POST] failed:', err);
    return jsonNoStore(
      { error: '核銷作業發生錯誤，請稍後重試。' },
      { status: 500 }
    );
  }
}
