import { NextResponse } from 'next/server';
import { buildSessionSetCookie, isSameOriginRequest } from '@/lib/health-auth';
import { authenticateUser } from '@/lib/health-db';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: '不合法的跨來源請求。' }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      email?: string;
      password?: string;
    };

    const result = await authenticateUser({
      email: body.email ?? '',
      password: body.password ?? '',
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
        event: 'auth_login_error',
        message: err instanceof Error ? err.message : String(err),
      })
    );
    return NextResponse.json(
      { error: '登入失敗，請稍後再試。' },
      { status: 500 }
    );
  }
}
