import { NextResponse } from 'next/server';
import {
  buildSessionSetCookie,
  isSameOriginRequest,
  type FamilyMemberRole,
} from '@/lib/health-auth';
import { registerUserAndFamily } from '@/lib/health-db';

export const dynamic = 'force-dynamic';

const VALID_ROLES = new Set<FamilyMemberRole>([
  'PRIMARY_CAREGIVER',
  'CO_CAREGIVER',
  'GRANDPARENT_CO_CAREGIVER',
  'SELF_CAREE',
]);

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: '不合法的跨來源請求。' }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      email?: string;
      password?: string;
      displayName?: string;
      familyName?: string;
      inviteCode?: string;
      role?: FamilyMemberRole;
      initialState?: unknown;
    };

    const role = body.role && VALID_ROLES.has(body.role) ? body.role : undefined;
    const result = await registerUserAndFamily({
      email: body.email ?? '',
      password: body.password ?? '',
      displayName: body.displayName ?? '',
      familyName: body.familyName,
      inviteCode: body.inviteCode,
      role,
      initialState: body.initialState,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const response = NextResponse.json({
      authenticated: true,
      ...result.bundle,
    });
    response.headers.set(
      'Set-Cookie',
      buildSessionSetCookie(request, result.sessionToken)
    );
    return response;
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'auth_register_error',
        message: err instanceof Error ? err.message : String(err),
      })
    );
    return NextResponse.json(
      { error: '註冊失敗，請稍後再試。' },
      { status: 500 }
    );
  }
}
