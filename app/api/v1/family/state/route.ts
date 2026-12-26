import {
  checkRateLimit,
  isPlainObject,
  jsonNoStore,
  parseJsonObject,
} from '@/lib/api-utils';
import {
  getAuthenticatedSession,
  isSameOriginRequest,
} from '@/lib/health-auth';
import {
  InvalidFamilyStateError,
  PayloadTooLargeError,
  fulfillRefillAtomically,
  getFamilyBundle,
  isValidFamilyStateShape,
  saveFamilyStateWithVersion,
} from '@/lib/health-db';
import type { FamilyNotification } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await getAuthenticatedSession(request);
    if (!session) {
      return jsonNoStore(
        { error: '尚未登入正式家庭帳號，無法存取雲端健康資料。' },
        { status: 401 }
      );
    }

    if (session.role === 'PHARMACY_PARTNER' || !session.familyId) {
      return jsonNoStore(
        { error: '合作藥局帳號無權存取家庭健康資料。' },
        { status: 403 }
      );
    }

    const bundle = await getFamilyBundle({
      user: {
        userId: session.userId,
        email: session.email,
        displayName: session.displayName,
        role: session.role,
        linkedPharmacyId: session.linkedPharmacyId,
      },
      family: {
        familyId: session.familyId,
        name: session.familyName ?? '我的家庭',
        inviteCode: session.familyInviteCode ?? '',
      },
    });

    return jsonNoStore(bundle);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'family_state_get_error',
        message: err instanceof Error ? err.message : String(err),
      })
    );
    return jsonNoStore(
      { error: '讀取雲端家庭資料失敗，請稍後再試。' },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: '不合法的跨來源請求。' }, { status: 403 });
  }

  try {
    const session = await getAuthenticatedSession(request);
    if (!session) {
      return jsonNoStore(
        { error: '尚未登入正式家庭帳號，無法儲存雲端健康資料。' },
        { status: 401 }
      );
    }

    if (session.role === 'PHARMACY_PARTNER' || !session.familyId) {
      return jsonNoStore(
        { error: '合作藥局帳號無權修改家庭健康資料。' },
        { status: 403 }
      );
    }

    const parsed = await parseJsonObject(request, 1_200_000);
    if (!parsed.ok) return parsed.response;

    const rl = checkRateLimit(`family:put:${session.userId}`, {
      maxRequests: 60,
      windowMs: 60_000,
    });
    if (!rl.ok) return rl.response;

    const expectedVersion = parsed.data.expectedVersion;
    if (
      typeof expectedVersion !== 'number' ||
      !Number.isInteger(expectedVersion) ||
      expectedVersion < 1
    ) {
      return jsonNoStore(
        { error: '缺少有效的版本號（expectedVersion）。' },
        { status: 400 }
      );
    }

    if (!isValidFamilyStateShape(parsed.data.state)) {
      return jsonNoStore(
        { error: '缺少有效的家庭同步資料格式（state）。' },
        { status: 400 }
      );
    }

    const result = await saveFamilyStateWithVersion({
      familyId: session.familyId,
      userId: session.userId,
      displayName: session.displayName,
      state: parsed.data.state,
      expectedVersion,
    });

    if (!result.ok) {
      return jsonNoStore(
        {
          conflict: true,
          error: '偵測到其他家人剛更新資料，請載入最新雲端版本。',
          version: result.version,
          updatedAt: result.updatedAt,
          updatedByName: result.updatedByName,
          state: result.state,
        },
        { status: 409 }
      );
    }

    return jsonNoStore({
      saved: true,
      version: result.version,
      updatedAt: result.updatedAt,
      updatedByName: result.updatedByName,
    });
  } catch (err) {
    if (err instanceof InvalidFamilyStateError) {
      return jsonNoStore({ error: err.message }, { status: 400 });
    }
    if (err instanceof PayloadTooLargeError) {
      return jsonNoStore({ error: err.message }, { status: 413 });
    }
    console.error(
      JSON.stringify({
        event: 'family_state_put_error',
        message: err instanceof Error ? err.message : String(err),
      })
    );
    return jsonNoStore(
      { error: '儲存雲端家庭資料失敗，請稍後再試。' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: '不合法的跨來源請求。' }, { status: 403 });
  }

  try {
    const session = await getAuthenticatedSession(request);
    if (!session) {
      return jsonNoStore(
        { error: '尚未登入正式家庭帳號，無法更新領藥狀態。' },
        { status: 401 }
      );
    }
    if (session.role === 'PHARMACY_PARTNER' || !session.familyId) {
      return jsonNoStore(
        { error: '合作藥局帳號無權修改家庭健康資料。' },
        { status: 403 }
      );
    }

    const rl = checkRateLimit(`family:patch:${session.userId}`, {
      maxRequests: 30,
      windowMs: 60_000,
    });
    if (!rl.ok) return rl.response;

    const parsed = await parseJsonObject(request, 64 * 1024);
    if (!parsed.ok) return parsed.response;

    if (parsed.data.action !== 'FULFILL_REFILL') {
      return jsonNoStore({ error: '不支援的更新操作。' }, { status: 400 });
    }
    const prescriptionId =
      typeof parsed.data.prescriptionId === 'string'
        ? parsed.data.prescriptionId.trim()
        : '';
    const refillSequence = parsed.data.refillSequence;
    if (
      !prescriptionId ||
      (refillSequence !== 1 && refillSequence !== 2 && refillSequence !== 3)
    ) {
      return jsonNoStore(
        { error: '缺少有效的慢箋識別碼或領藥期次。' },
        { status: 400 }
      );
    }

    const rawNotif = isPlainObject(parsed.data.notification)
      ? (parsed.data.notification as unknown as FamilyNotification)
      : undefined;
    const validNotif =
      rawNotif && typeof rawNotif.id === 'string' && rawNotif.id.trim().length > 0
        ? rawNotif
        : undefined;

    const result = await fulfillRefillAtomically({
      familyId: session.familyId,
      userId: session.userId,
      displayName: session.displayName,
      prescriptionId,
      refillSequence,
      notification: validNotif,
    });

    if (!result.ok) {
      return jsonNoStore(
        {
          conflict: result.status === 409,
          error: result.error,
          version: result.version,
          updatedAt: result.updatedAt,
          updatedByName: result.updatedByName,
          state: result.state,
        },
        { status: result.status }
      );
    }

    return jsonNoStore({
      saved: true,
      version: result.version,
      updatedAt: result.updatedAt,
      updatedByName: result.updatedByName,
      state: result.state,
    });
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'family_state_patch_error',
        message: err instanceof Error ? err.message : String(err),
      })
    );
    return jsonNoStore(
      { error: '更新領藥狀態失敗，請稍後再試。' },
      { status: 500 }
    );
  }
}
