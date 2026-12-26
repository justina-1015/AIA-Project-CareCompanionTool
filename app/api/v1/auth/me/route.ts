import { NextResponse } from 'next/server';
import { getAuthenticatedSession } from '@/lib/health-auth';
import { getFamilyMembers } from '@/lib/health-db';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await getAuthenticatedSession(request);
    if (!session) {
      return NextResponse.json(
        { authenticated: false },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const isPartner =
      session.role === 'PHARMACY_PARTNER' || !session.familyId;
    const members = isPartner ? [] : await getFamilyMembers(session.familyId!);
    return NextResponse.json(
      {
        authenticated: true,
        user: {
          userId: session.userId,
          email: session.email,
          displayName: session.displayName,
          role: session.role,
          linkedPharmacyId: session.linkedPharmacyId,
        },
        family: isPartner
          ? null
          : {
              familyId: session.familyId,
              name: session.familyName,
              inviteCode: session.familyInviteCode,
            },
        members,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'auth_me_error',
        message: err instanceof Error ? err.message : String(err),
      })
    );
    return NextResponse.json(
      { authenticated: false, error: '無法驗證登入狀態。' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
