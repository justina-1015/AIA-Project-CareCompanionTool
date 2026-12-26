import { jsonNoStore } from '@/lib/api-utils';
import {
  buildClearSessionCookie,
  getAuthenticatedSession,
  isSameOriginRequest,
} from '@/lib/health-auth';
import { revokeSession } from '@/lib/health-db';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: '不合法的跨來源請求。' }, { status: 403 });
  }

  try {
    const session = await getAuthenticatedSession(request);
    if (session) {
      await revokeSession({
        tokenHash: session.tokenHash,
        userId: session.userId,
        familyId: session.familyId,
      });
    }
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'auth_logout_error',
        message: err instanceof Error ? err.message : String(err),
      })
    );
  }

  const response = jsonNoStore({ authenticated: false });
  response.headers.set('Set-Cookie', buildClearSessionCookie(request));
  return response;
}
