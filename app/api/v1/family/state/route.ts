import { jsonNoStore, parseJsonObject } from '@/lib/api-utils';
import {
  getAuthenticatedSession,
  isSameOriginRequest,
} from '@/lib/health-auth';
import {
  InvalidFamilyStateError,
  PayloadTooLargeError,
  getFamilyBundle,
  isValidFamilyStateShape,
  saveFamilyStateWithVersion,
} from '@/lib/health-db';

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

    const parsed = await parseJsonObject(request);
    if (!parsed.ok) return parsed.response;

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
