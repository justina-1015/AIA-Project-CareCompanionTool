import { checkRateLimit, getClientIp, jsonNoStore, parseJsonObject } from '@/lib/api-utils';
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
    return jsonNoStore({ error: '不合法的跨來源請求。' }, { status: 403 });
  }

  const rl = checkRateLimit(`auth:register:${getClientIp(request)}`, {
    maxRequests: 10,
    windowMs: 60_000,
  });
  if (!rl.ok) return rl.response;

  const parsed = await parseJsonObject(request, 1_200_000);
  if (!parsed.ok) return parsed.response;

  try {
    const rawRole = parsed.data.role;
    const role =
      typeof rawRole === 'string' && VALID_ROLES.has(rawRole as FamilyMemberRole)
        ? (rawRole as FamilyMemberRole)
        : undefined;
    const result = await registerUserAndFamily({
      email: typeof parsed.data.email === 'string' ? parsed.data.email : '',
      password:
        typeof parsed.data.password === 'string' ? parsed.data.password : '',
      displayName:
        typeof parsed.data.displayName === 'string'
          ? parsed.data.displayName
          : '',
      familyName:
        typeof parsed.data.familyName === 'string'
          ? parsed.data.familyName
          : undefined,
      inviteCode:
        typeof parsed.data.inviteCode === 'string'
          ? parsed.data.inviteCode
          : undefined,
      role,
      initialState: parsed.data.initialState,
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
        event: 'auth_register_error',
        message: err instanceof Error ? err.message : String(err),
      })
    );
    return jsonNoStore({ error: '註冊失敗，請稍後再試。' }, { status: 500 });
  }
}
