import { checkRateLimit, getClientIp, jsonNoStore, parseJsonObject } from '@/lib/api-utils';
import { buildSessionSetCookie, isSameOriginRequest } from '@/lib/health-auth';
import { authenticateUser } from '@/lib/health-db';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: '不合法的跨來源請求。' }, { status: 403 });
  }

  const rl = checkRateLimit(`auth:login:${getClientIp(request)}`, {
    maxRequests: 15,
    windowMs: 60_000,
  });
  if (!rl.ok) return rl.response;

  const parsed = await parseJsonObject(request, 16 * 1024);
  if (!parsed.ok) return parsed.response;

  try {
    const result = await authenticateUser({
      email: typeof parsed.data.email === 'string' ? parsed.data.email : '',
      password:
        typeof parsed.data.password === 'string' ? parsed.data.password : '',
    });

    if (!result.ok) {
      return jsonNoStore({ error: result.error }, { status: result.status });
    }

    const response = jsonNoStore({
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
    return jsonNoStore({ error: '登入失敗，請稍後再試。' }, { status: 500 });
  }
}
