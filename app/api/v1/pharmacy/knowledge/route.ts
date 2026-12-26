import {
  asOptionalTrimmedString,
  jsonNoStore,
  parseJsonObject,
} from '@/lib/api-utils';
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

const VALID_CATEGORIES = new Set<PharmacyKnowledgeCategory>([
  'BUSINESS_HOURS',
  'CHRONIC_RX_RULES',
  'FACILITIES',
  'NON_RX_PRODUCTS',
  'PROMO_AND_GUIDE',
]);

const VALID_PRODUCT_CATEGORIES = new Set<NonRxProduct['category']>(
  NON_RX_PRODUCT_CATEGORY_OPTIONS.map((opt) => opt.value)
);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const pharmacyId = searchParams.get('pharmacyId') ?? undefined;
    const includePlatformGuide = searchParams.get('includePlatformGuide') !== 'false';
    const categoryParam = searchParams.get('category') as PharmacyKnowledgeCategory | null;
    const category =
      categoryParam && VALID_CATEGORIES.has(categoryParam) ? categoryParam : undefined;

    const docs = listKnowledgeDocs({ pharmacyId, category, includePlatformGuide });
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
  const parsed = await parseJsonObject(request);
  if (!parsed.ok) return parsed.response;

  const category = parsed.data.category;
  if (
    typeof category !== 'string' ||
    !VALID_CATEGORIES.has(category as PharmacyKnowledgeCategory)
  ) {
    return jsonNoStore({ error: '請選擇有效的知識庫分類。' }, { status: 400 });
  }

  const title = parsed.data.title;
  const content = parsed.data.content;
  if (typeof title !== 'string' || typeof content !== 'string') {
    return jsonNoStore({ error: '請填寫有效的標題與說明內容。' }, { status: 400 });
  }

  try {
    const scopedPharmacyId = asOptionalTrimmedString(parsed.data.pharmacyId) ?? 'ph-daan-01';
    const result = addKnowledgeDoc({
      pharmacyId: scopedPharmacyId,
      category: category as PharmacyKnowledgeCategory,
      title,
      content,
      priceOrOfferNote: asOptionalTrimmedString(parsed.data.priceOrOfferNote),
      keywords: Array.isArray(parsed.data.keywords)
        ? parsed.data.keywords.filter((k): k is string => typeof k === 'string')
        : [],
      updatedBy: asOptionalTrimmedString(parsed.data.updatedBy) ?? '合作藥局藥師',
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
      docs: listKnowledgeDocs({ pharmacyId: scopedPharmacyId, includePlatformGuide: false }),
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
  const { searchParams } = new URL(request.url);
  const docId = searchParams.get('docId')?.trim();
  const pharmacyId = searchParams.get('pharmacyId')?.trim() || undefined;
  if (!docId) {
    return jsonNoStore({ error: '缺少 docId 參數。' }, { status: 400 });
  }

  try {
    const deleted = deleteKnowledgeDoc(docId, pharmacyId);
    if (!deleted) {
      return jsonNoStore(
        { error: '找不到該條目，或僅能刪除所屬藥局自行最新上架的自訂條目。' },
        { status: 404 }
      );
    }

    return jsonNoStore({
      deletedDocId: docId,
      docs: listKnowledgeDocs({ pharmacyId, includePlatformGuide: false }),
    });
  } catch (err) {
    console.error('[Knowledge DELETE] failed:', err);
    return jsonNoStore(
      { error: '刪除知識庫條目失敗，請稍後再試。' },
      { status: 500 }
    );
  }
}
