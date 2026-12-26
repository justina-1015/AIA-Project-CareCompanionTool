import {
  asOptionalTrimmedString,
  checkRateLimit,
  jsonNoStore,
  parseJsonObject,
} from '@/lib/api-utils';
import {
  getAuthenticatedSession,
  isSameOriginRequest,
} from '@/lib/health-auth';
import {
  addKnowledgeDoc,
  deleteKnowledgeDoc,
  listKnowledgeDocs,
} from '@/lib/pharmacy-rag-db';
import {
  NON_RX_PRODUCT_CATEGORY_OPTIONS,
  type NonRxProduct,
  type PharmacyKnowledgeCategory,
} from '@/lib/types';

export const dynamic = 'force-dynamic';

const VALID_PRODUCT_CATEGORIES = new Set<NonRxProduct['category']>(
  NON_RX_PRODUCT_CATEGORY_OPTIONS.map((opt) => opt.value)
);

const VALID_CATEGORIES = new Set<PharmacyKnowledgeCategory>([
  'BUSINESS_HOURS',
  'CHRONIC_RX_RULES',
  'FACILITIES',
  'NON_RX_PRODUCTS',
  'PROMO_AND_GUIDE',
]);

async function requirePharmacistSession(request: Request) {
  const session = await getAuthenticatedSession(request);
  if (!session) {
    return {
      ok: false as const,
      response: jsonNoStore(
        { error: '尚未登入合作藥師帳號，無法管理知識庫。' },
        { status: 401 }
      ),
    };
  }
  if (session.role !== 'PHARMACY_PARTNER' || !session.linkedPharmacyId) {
    return {
      ok: false as const,
      response: jsonNoStore(
        { error: '僅限已綁定門市之合作藥師帳號管理門市知識庫。' },
        { status: 403 }
      ),
    };
  }
  return {
    ok: true as const,
    pharmacyId: session.linkedPharmacyId,
    displayName: session.displayName,
  };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const pharmacyId = searchParams.get('pharmacyId') ?? undefined;
    const includePlatformGuide = searchParams.get('includePlatformGuide') !== 'false';
    const categoryParam = searchParams.get('category') as PharmacyKnowledgeCategory | null;
    const category =
      categoryParam && VALID_CATEGORIES.has(categoryParam) ? categoryParam : undefined;

    const docs = await listKnowledgeDocs({ pharmacyId, category, includePlatformGuide });
    return jsonNoStore({ docs });
  } catch (err) {
    console.error('[Knowledge GET] failed:', err);
    return jsonNoStore(
      { error: '讀取藥局知識庫失敗，請稍後再試。' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: '不合法的跨來源請求。' }, { status: 403 });
  }

  const auth = await requirePharmacistSession(request);
  if (!auth.ok) return auth.response;

  const rl = checkRateLimit(`kb:post:${auth.pharmacyId}`, {
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (!rl.ok) return rl.response;

  const parsed = await parseJsonObject(request, 64 * 1024);
  if (!parsed.ok) return parsed.response;

  const category = parsed.data.category;
  if (typeof category !== 'string' || !VALID_CATEGORIES.has(category as PharmacyKnowledgeCategory)) {
    return jsonNoStore(
      { error: '請選擇有效的知識庫分類。' },
      { status: 400 }
    );
  }

  const title = parsed.data.title;
  const content = parsed.data.content;
  if (typeof title !== 'string' || typeof content !== 'string') {
    return jsonNoStore(
      { error: '請填寫有效的標題與說明內容。' },
      { status: 400 }
    );
  }

  try {
    const result = await addKnowledgeDoc({
      pharmacyId: auth.pharmacyId,
      category: category as PharmacyKnowledgeCategory,
      title,
      content,
      priceOrOfferNote: asOptionalTrimmedString(parsed.data.priceOrOfferNote),
      keywords: Array.isArray(parsed.data.keywords)
        ? parsed.data.keywords.filter((k): k is string => typeof k === 'string')
        : [],
      updatedBy: asOptionalTrimmedString(parsed.data.updatedBy) ?? auth.displayName,
      syncToRecommendationCard:
        typeof parsed.data.syncToRecommendationCard === 'boolean'
          ? parsed.data.syncToRecommendationCard
          : true,
      productCategory:
        typeof parsed.data.productCategory === 'string' &&
        VALID_PRODUCT_CATEGORIES.has(
          parsed.data.productCategory as NonRxProduct['category']
        )
          ? (parsed.data.productCategory as NonRxProduct['category'])
          : undefined,
    });

    if (!result.ok) {
      return jsonNoStore({ error: result.error }, { status: 400 });
    }

    return jsonNoStore({
      doc: result.doc,
      docs: await listKnowledgeDocs({ pharmacyId: auth.pharmacyId, includePlatformGuide: false }),
    });
  } catch (err) {
    console.error('[Knowledge POST] failed:', err);
    return jsonNoStore(
      { error: '新增知識庫資訊失敗，請稍後再試。' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: '不合法的跨來源請求。' }, { status: 403 });
  }

  const auth = await requirePharmacistSession(request);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const docId = searchParams.get('docId')?.trim();
  if (!docId) {
    return jsonNoStore({ error: '缺少 docId 參數。' }, { status: 400 });
  }

  try {
    const deleted = await deleteKnowledgeDoc(docId, auth.pharmacyId);
    if (!deleted) {
      return jsonNoStore(
        { error: '找不到該條目，或僅能刪除所屬藥局自行最新上架的自訂條目。' },
        { status: 404 }
      );
    }

    return jsonNoStore({
      deletedDocId: docId,
      docs: await listKnowledgeDocs({ pharmacyId: auth.pharmacyId, includePlatformGuide: false }),
    });
  } catch (err) {
    console.error('[Knowledge DELETE] failed:', err);
    return jsonNoStore(
      { error: '刪除知識庫條目失敗，請稍後再試。' },
      { status: 500 }
    );
  }
}
