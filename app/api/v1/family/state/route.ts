import { NextResponse } from 'next/server';
import {
  getAuthenticatedSession,
  isSameOriginRequest,
} from '@/lib/health-auth';
import { getFamilyBundle, saveFamilyStateWithVersion } from '@/lib/health-db';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await getAuthenticatedSession(request);
    if (!session) {
      return NextResponse.json(
        { error: '尚未登入正式家庭帳號，無法存取雲端健康資料。' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (session.role === 'PHARMACY_PARTNER' || !session.familyId) {
      return NextResponse.json(
        { error: '合作藥局帳號無權存取家庭健康資料。' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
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

    return NextResponse.json(bundle, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'family_state_get_error',
        message: err instanceof Error ? err.message : String(err),
      })
    );
    return NextResponse.json(
      { error: '讀取雲端家庭資料失敗，請稍後再試。' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function PUT(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: '不合法的跨來源請求。' }, { status: 403 });
  }

  try {
    const session = await getAuthenticatedSession(request);
    if (!session) {
      return NextResponse.json(
        { error: '尚未登入正式家庭帳號，無法儲存雲端健康資料。' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (session.role === 'PHARMACY_PARTNER' || !session.familyId) {
      return NextResponse.json(
        { error: '合作藥局帳號無權修改家庭健康資料。' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const body = (await request.json()) as {
      state?: unknown;
      expectedVersion?: number;
    };

    if (
      typeof body.expectedVersion !== 'number' ||
      !Number.isInteger(body.expectedVersion) ||
      body.expectedVersion < 1
    ) {
      return NextResponse.json(
        { error: '缺少有效的版本號（expectedVersion）。' },
        { status: 400 }
      );
    }

    const result = await saveFamilyStateWithVersion({
      familyId: session.familyId,
      userId: session.userId,
      displayName: session.displayName,
      state: body.state,
      expectedVersion: body.expectedVersion,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          conflict: true,
          error: '偵測到其他家人剛更新資料，請載入最新雲端版本。',
          version: result.version,
          updatedAt: result.updatedAt,
          updatedByName: result.updatedByName,
          state: result.state,
        },
        { status: 409, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      {
        saved: true,
        version: result.version,
        updatedAt: result.updatedAt,
        updatedByName: result.updatedByName,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'family_state_put_error',
        message: err instanceof Error ? err.message : String(err),
      })
    );
    const message =
      err instanceof Error ? err.message : '儲存雲端家庭資料失敗，請稍後再試。';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
