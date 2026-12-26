import { NextResponse } from 'next/server';
import { checkRateLimit, getClientIp, parseJsonObject } from '@/lib/api-utils';
import { createPharmacyAttribution } from '@/lib/pharmacy-commerce-db';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const rl = checkRateLimit(`ads:claim:${getClientIp(request)}`, {
    maxRequests: 25,
    windowMs: 60_000,
  });
  if (!rl.ok) return rl.response;

  const parsed = await parseJsonObject(request, 16 * 1024);
  if (!parsed.ok) return parsed.response;

  try {
    // 支援一鍵領取多張優惠券的單一 Batch 請求
    if (Array.isArray(parsed.data.pharmacyIds)) {
      const uniqueIds = [
        ...new Set(
          parsed.data.pharmacyIds
            .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
            .map((id) => id.trim())
        ),
      ].slice(0, 25);
      if (uniqueIds.length === 0) {
        return NextResponse.json(
          { error: '請至少指定一間合作藥局。' },
          { status: 400 }
        );
      }
      const attributions = uniqueIds.map((id) => createPharmacyAttribution(id));
      return NextResponse.json({ attributions });
    }

    const pharmacyId = parsed.data.pharmacyId;
    if (!pharmacyId || typeof pharmacyId !== 'string') {
      return NextResponse.json(
        { error: '請指定合作藥局識別碼。' },
        { status: 400 }
      );
    }

    const attribution = createPharmacyAttribution(pharmacyId);
    return NextResponse.json({ attribution });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : '產生專屬導流優惠碼失敗。';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
