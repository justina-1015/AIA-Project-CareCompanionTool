import { env } from 'cloudflare:workers';
import {
  getPharmacyById,
  syncUploadedItemToPharmacyCard,
} from './pharmacy-commerce-db';
import type {
  NonRxProduct,
  PharmacyKnowledgeCategory,
  PharmacyKnowledgeDoc,
} from './types';

/**
 * Pharmacy & Service Knowledge RAG 知識庫（Cloudflare D1: env.COMMERCE_DB）
 * 僅收錄營業時間、慢箋預約代領規則、無障礙／親子設施、合法非處方照護用品與平台核銷說明。
 */

export const KNOWLEDGE_CATEGORY_LABELS: Record<PharmacyKnowledgeCategory, string> = {
  BUSINESS_HOURS: '營業時間與時段',
  CHRONIC_RX_RULES: '慢箋預約規則',
  FACILITIES: '無障礙／親子設施',
  NON_RX_PRODUCTS: '合法非處方照護用品',
  PROMO_AND_GUIDE: '優惠規則與操作指南',
};

const PROHIBITED_RX_AD_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern:
      /(處方藥|處方簽藥|慢箋藥品|管制藥品).{0,16}(特價|折扣|買一送一|優惠|促銷|下殺|免處方|代購|團購)|(特價|折扣|買一送一|優惠|促銷|下殺|免處方|代購|團購).{0,16}(處方藥|處方簽藥|慢箋藥品|管制藥品)/i,
    reason: '依據《藥事法》規定，禁止針對處方藥品進行廣告、促銷或折扣宣傳。',
  },
  {
    pattern:
      /(安眠藥|鎮定劑|抗生素|類固醇|降血壓藥|降血糖藥|降血脂藥|胰島素|抗凝血藥).{0,16}(特價|折扣|免處方|代購|團購|促銷|優惠|買一送一)|(特價|折扣|免處方|代購|團購|促銷|優惠|買一送一).{0,16}(安眠藥|鎮定劑|抗生素|類固醇|降血壓藥|降血糖藥|降血脂藥|胰島素|抗凝血藥)/i,
    reason: '涉及處方藥品推廣或促銷詞彙，本知識庫僅接受藥局服務與合法非處方照護用品上架。',
  },
  {
    pattern: /(保證根治|百分百治癒|停藥也沒關係|替代醫師處方|自行停藥)/i,
    reason: '內容包含誇大醫療療效或替代醫囑之字詞，不符合非醫療諮詢類知識庫合規規範。',
  },
];

function normalizeForComplianceCheck(raw: string): string {
  // Normalize fullwidth chars (NFKC) and collapse whitespace/punctuation so spaced evasion fails
  return raw.normalize('NFKC').replace(/[\s\p{P}\p{S}_]+/gu, '');
}

interface KnowledgeDocRow {
  doc_id: string;
  pharmacy_id: string;
  pharmacy_name: string;
  district: string;
  category: PharmacyKnowledgeCategory;
  title: string;
  content: string;
  price_or_offer_note: string | null;
  keywords_json: string;
  updated_at: string;
  updated_by: string;
  is_newly_uploaded: number;
  compliance_approved: number;
}

function getCommerceDb(): D1Database {
  if (!env.COMMERCE_DB) {
    throw new Error('D1 binding COMMERCE_DB is not configured.');
  }
  return env.COMMERCE_DB;
}

function mapDocRow(row: KnowledgeDocRow): PharmacyKnowledgeDoc {
  let keywords: string[] = [];
  try {
    keywords = JSON.parse(row.keywords_json) as string[];
  } catch {
    keywords = [];
  }

  return {
    docId: row.doc_id,
    pharmacyId: row.pharmacy_id,
    pharmacyName: row.pharmacy_name,
    district: row.district,
    category: row.category,
    title: row.title,
    content: row.content,
    ...(row.price_or_offer_note ? { priceOrOfferNote: row.price_or_offer_note } : {}),
    keywords,
    updatedAt: row.updated_at,
    updatedBy: row.updated_by,
    isNewlyUploaded: row.is_newly_uploaded === 1,
    complianceApproved: true,
  };
}

const KB_CACHE_TTL_MS = 30_000;
let allKbDocsCache: { data: PharmacyKnowledgeDoc[]; expiresAt: number } | null = null;

function invalidateKbCache(): void {
  allKbDocsCache = null;
}

export async function listKnowledgeDocs(filters?: {
  pharmacyId?: string;
  category?: PharmacyKnowledgeCategory;
  includePlatformGuide?: boolean;
}): Promise<PharmacyKnowledgeDoc[]> {
  const now = Date.now();
  let allDocs: PharmacyKnowledgeDoc[];
  if (allKbDocsCache && allKbDocsCache.expiresAt > now) {
    allDocs = allKbDocsCache.data;
  } else {
    const db = getCommerceDb();
    const { results } = await db
      .prepare(
        `SELECT * FROM pharmacy_knowledge_docs
         WHERE compliance_approved = 1
         ORDER BY is_newly_uploaded DESC, updated_at DESC`
      )
      .all<KnowledgeDocRow>();
    allDocs = results.map(mapDocRow);
    allKbDocsCache = { data: allDocs, expiresAt: now + KB_CACHE_TTL_MS };
  }

  const includeGuide = filters?.includePlatformGuide ?? true;
  return allDocs.filter((doc) => {
    if (filters?.pharmacyId && filters.pharmacyId !== 'ALL') {
      const matchPharmacy = doc.pharmacyId === filters.pharmacyId;
      const matchGuide = includeGuide && doc.pharmacyId === 'platform-guide';
      if (!matchPharmacy && !matchGuide) return false;
    }
    if (filters?.category && doc.category !== filters.category) return false;
    return true;
  });
}

export async function addKnowledgeDoc(input: {
  pharmacyId: string;
  category: PharmacyKnowledgeCategory;
  title: string;
  content: string;
  priceOrOfferNote?: string;
  keywords?: string[];
  updatedBy: string;
  syncToRecommendationCard?: boolean;
  productCategory?: NonRxProduct['category'];
}): Promise<
  | { ok: true; doc: PharmacyKnowledgeDoc }
  | { ok: false; error: string }
> {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const content = typeof input.content === 'string' ? input.content.trim() : '';
  const priceOrOfferNote =
    typeof input.priceOrOfferNote === 'string' && input.priceOrOfferNote.trim()
      ? input.priceOrOfferNote.trim()
      : undefined;

  if (title.length < 2 || content.length < 8) {
    return {
      ok: false,
      error: '請填寫完整的標題與詳細說明內容（至少 8 個字）。',
    };
  }
  if (title.length > 120 || content.length > 2000) {
    return {
      ok: false,
      error: '標題或內容超過長度上限，請精簡後再試。',
    };
  }

  const combinedText = normalizeForComplianceCheck(
    `${title}${content}${priceOrOfferNote ?? ''}`
  );
  for (const rule of PROHIBITED_RX_AD_PATTERNS) {
    if (rule.pattern.test(combinedText)) {
      return { ok: false, error: `合規審查攔截：${rule.reason}` };
    }
  }

  const partner = await getPharmacyById(input.pharmacyId);
  if (!partner) {
    return {
      ok: false,
      error: '找不到所屬的合作藥局，無法新增知識庫內容。',
    };
  }
  const pharmacyName = partner.name;
  const district = partner.district;
  const docId = `KB-NEW-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const updatedAt = new Date().toISOString();

  const safeKeywords = Array.isArray(input.keywords)
    ? input.keywords
        .filter((k): k is string => typeof k === 'string')
        .map((k) => k.trim())
        .filter(Boolean)
        .slice(0, 20)
    : [];

  const autoKeywords = [
    ...new Set(
      [
        ...safeKeywords,
        pharmacyName.slice(0, 4),
        district,
        KNOWLEDGE_CATEGORY_LABELS[input.category],
        ...title.split(/[\s｜、，,/／]+/).filter((w) => w.length >= 2),
      ].filter(Boolean)
    ),
  ];

  const db = getCommerceDb();
  await db
    .prepare(
      `INSERT INTO pharmacy_knowledge_docs (
        doc_id, pharmacy_id, pharmacy_name, district, category,
        title, content, price_or_offer_note, keywords_json,
        updated_at, updated_by, is_newly_uploaded, compliance_approved
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`
    )
    .bind(
      docId,
      input.pharmacyId,
      pharmacyName,
      district,
      input.category,
      title,
      content,
      priceOrOfferNote ?? null,
      JSON.stringify(autoKeywords),
      updatedAt,
      input.updatedBy
    )
    .run();

  invalidateKbCache();

  const doc: PharmacyKnowledgeDoc = {
    docId,
    pharmacyId: input.pharmacyId,
    pharmacyName,
    district,
    category: input.category,
    title,
    content,
    ...(priceOrOfferNote ? { priceOrOfferNote } : {}),
    keywords: autoKeywords,
    updatedAt,
    updatedBy: input.updatedBy,
    isNewlyUploaded: true,
    complianceApproved: true,
  };

  if (input.syncToRecommendationCard !== false && partner) {
    if (input.category === 'NON_RX_PRODUCTS') {
      await syncUploadedItemToPharmacyCard({
        pharmacyId: partner.pharmacyId,
        productTitle: title,
        priceNote: priceOrOfferNote || '最新上架推薦',
        productCategory: input.productCategory ?? 'ELDER_CARE',
      });
    } else if (input.category === 'PROMO_AND_GUIDE' && priceOrOfferNote) {
      await syncUploadedItemToPharmacyCard({
        pharmacyId: partner.pharmacyId,
        newOfferHeadline: `${title}・${priceOrOfferNote}`,
      });
    } else if (input.category === 'BUSINESS_HOURS' && priceOrOfferNote) {
      await syncUploadedItemToPharmacyCard({
        pharmacyId: partner.pharmacyId,
        newBusinessHours: priceOrOfferNote,
      });
    }
  }

  return { ok: true, doc };
}

export async function deleteKnowledgeDoc(
  docId: string,
  pharmacyId: string
): Promise<boolean> {
  const scopedPharmacyId = pharmacyId.trim();
  if (!scopedPharmacyId) return false;
  const db = getCommerceDb();
  const result = await db
    .prepare(
      `DELETE FROM pharmacy_knowledge_docs
       WHERE doc_id = ?
         AND is_newly_uploaded = 1
         AND pharmacy_id = ?`
    )
    .bind(docId, scopedPharmacyId)
    .run();

  if ((result.meta.changes ?? 0) > 0) {
    invalidateKbCache();
    return true;
  }
  return false;
}

/**
 * 中文雙字元 (bigram) + 英文詞彙混合檢索器
 */
function extractTokens(text: string): string[] {
  const normalized = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  const tokens = new Set<string>();

  for (const seg of normalized.split(/\s+/)) {
    if (!seg) continue;
    if (/^[a-z0-9]+$/.test(seg)) {
      if (seg.length >= 2) tokens.add(seg);
    } else {
      if (seg.length <= 3) {
        tokens.add(seg);
      }
      for (let i = 0; i < seg.length - 1; i++) {
        tokens.add(seg.slice(i, i + 2));
      }
      for (let i = 0; i < seg.length - 2; i++) {
        tokens.add(seg.slice(i, i + 3));
      }
    }
  }
  return Array.from(tokens);
}

export async function retrieveRelevantKnowledge(
  query: string,
  options?: {
    pharmacyId?: string;
    district?: string;
    topK?: number;
    strictPharmacyScope?: boolean;
  }
): Promise<Array<{ doc: PharmacyKnowledgeDoc; score: number }>> {
  const candidateDocs = await listKnowledgeDocs(
    options?.strictPharmacyScope && options?.pharmacyId
      ? { pharmacyId: options.pharmacyId, includePlatformGuide: true }
      : undefined
  );
  const topK = options?.topK ?? 5;
  const queryLower = query.toLowerCase();
  const queryTokens = extractTokens(query);

  const scored = candidateDocs.map((doc) => {
    const titleLower = doc.title.toLowerCase();
    const contentLower = doc.content.toLowerCase();
    const offerLower = (doc.priceOrOfferNote ?? '').toLowerCase();
    const kwLower = doc.keywords.join(' ').toLowerCase();
    const pharmacyLower = doc.pharmacyName.toLowerCase();

    let score = 0;

    for (const token of queryTokens) {
      if (titleLower.includes(token)) score += 4.5;
      if (kwLower.includes(token)) score += 3.5;
      if (offerLower.includes(token)) score += 3;
      if (pharmacyLower.includes(token)) score += 3;
      if (contentLower.includes(token)) score += 1.5;
    }

    if (
      /(無障礙|輪椅|斜坡|親子|尿布台|推車|空間|入口|設施)/.test(queryLower) &&
      (doc.category === 'FACILITIES' ||
        /(無障礙|輪椅|斜坡|親子|尿布台|推車)/.test(`${titleLower} ${contentLower}`))
    ) {
      score += 8;
    }
    if (
      /(營業|幾點|公休|週日|週六|假日|開門|打烊|電話|地址)/.test(queryLower) &&
      (doc.category === 'BUSINESS_HOURS' || /(營業|08:|09:|21:|22:)/.test(contentLower))
    ) {
      score += 6;
    }
    if (
      /(慢箋|處方箋|代領|預約|健保卡|領藥)/.test(queryLower) &&
      doc.category === 'CHRONIC_RX_RULES'
    ) {
      score += 7;
    }
    if (
      /(優惠碼|優惠券|折扣碼|折抵|折\s*\d+|滿額|免運|條碼|qr|barcode|核銷|怎麼用|操作|隱私|效期|划算|總共|多少錢|welcome100|health250|rest90|energy150|freeship)/.test(
        queryLower
      ) &&
      (doc.category === 'PROMO_AND_GUIDE' ||
        /(優惠代碼|優惠碼|折扣碼|welcome100|health250|rest90|energy150|freeship|不適用優惠)/.test(
          `${titleLower} ${offerLower} ${contentLower}`
        ))
    ) {
      score += 10;
    }
    if (
      /(血壓計|分藥盒|耳溫槍|鼻腔|用品|商品|輔具|保健|推薦|護膝|護腰|鈣|鎂|益生菌|酵素|b群|維骨力|芝麻素|薑黃|葉黃素|合購|組)/.test(
        queryLower
      ) &&
      doc.category === 'NON_RX_PRODUCTS'
    ) {
      score += 7;
    }
    // 精準命中英文優惠碼時給予最高加權，確保折扣規則一定進入 <context>
    const couponCodes = queryLower.match(/\b(welcome100|health250|rest90|energy150|freeship)\b/g);
    if (couponCodes) {
      for (const code of couponCodes) {
        if (`${titleLower} ${offerLower} ${kwLower} ${contentLower}`.includes(code)) {
          score += 20;
        }
      }
    }

    if (
      doc.isNewlyUploaded &&
      /(最新|新上架|新品|新活動|剛剛|公告|異動|優惠)/.test(queryLower)
    ) {
      score += 12;
    } else if (doc.isNewlyUploaded && score > 0) {
      score += 2.5;
    }

    if (
      options?.pharmacyId &&
      (doc.pharmacyId === options.pharmacyId || doc.pharmacyId === 'platform-guide')
    ) {
      score += 1.2;
    }

    if (
      options?.district &&
      options.district !== '全部行政區' &&
      doc.district === options.district
    ) {
      score += 0.8;
    }

    return { doc, score };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.doc.updatedAt.localeCompare(a.doc.updatedAt);
  });

  const positive = scored.filter((item) => item.score > 0).slice(0, topK);
  if (positive.length > 0) {
    return positive;
  }
  return scored.slice(0, Math.min(3, scored.length));
}
