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
 * Pharmacy & Service Knowledge RAG 精簡知識庫（對應 2 間示範合作藥局）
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
    pattern: /(處方藥.{0,6}(特價|折扣|買一送一|優惠|促銷|下殺)|買一送一.{0,6}處方)/i,
    reason: '依據《藥事法》規定，禁止針對處方藥品進行廣告、促銷或折扣宣傳。',
  },
  {
    pattern: /(安眠藥|鎮定劑|抗生素|類固醇|降血壓藥|降血糖藥).{0,8}(特價|折扣|免處方|代購|團購|促銷)/i,
    reason: '涉及處方藥品推廣或促銷詞彙，本知識庫僅接受藥局服務與合法非處方照護用品上架。',
  },
  {
    pattern: /(保證根治|百分百治癒|停藥也沒關係|替代醫師處方)/i,
    reason: '內容包含誇大醫療療效或替代醫囑之字詞，不符合非醫療諮詢類知識庫合規規範。',
  },
];

function createInitialKnowledgeDocs(): PharmacyKnowledgeDoc[] {
  const baseDate = '2026-11-20T09:00:00+08:00';
  return [
    {
      docId: 'KB-001',
      pharmacyId: 'ph-daan-01',
      pharmacyName: '安康鄰里社區藥局（大安仁愛店）',
      district: '台北市大安區',
      category: 'BUSINESS_HOURS',
      title: '安康鄰里社區藥局｜營業時間與無障礙動線',
      content:
        '地址：台北市大安區仁愛路四段 112 巷 18 號，電話：02-2708-4512。營業時間為週一至週六 08:30–21:30，週日公休。門市入口設有 1:12 平緩無障礙斜坡與電動感應門，店內提供高背候藥座椅與老花放大鏡，週六上午提供雙藥師快速調劑時段。',
      keywords: ['安康', '大安區', '營業時間', '週六', '週日', '電話', '無障礙', '輪椅', '斜坡'],
      updatedAt: baseDate,
      updatedBy: '秀秀藥師',
      isNewlyUploaded: false,
      complianceApproved: true,
    },
    {
      docId: 'KB-002',
      pharmacyId: 'ph-daan-01',
      pharmacyName: '安康鄰里社區藥局（大安仁愛店）',
      district: '台北市大安區',
      category: 'CHRONIC_RX_RULES',
      title: '安康鄰里社區藥局｜慢箋預約與家屬代領規則',
      content:
        '可於健保慢箋可領藥區間（期滿前 10 日至後 10 日）前 3 天致電 02-2708-4512 預約備藥；現場領藥請攜帶「就醫者健保卡」與「紙本慢性病連續處方箋正本」。家屬代領無須長輩親自到場，憑健保卡與紙本處方箋即可核對領取，平均等待時間約 5 分鐘。',
      keywords: ['慢箋', '預約', '代領', '健保卡', '處方箋', '10天', '安康', '備藥'],
      updatedAt: baseDate,
      updatedBy: '秀秀藥師',
      isNewlyUploaded: false,
      complianceApproved: true,
    },
    {
      docId: 'KB-004',
      pharmacyId: 'ph-daan-01',
      pharmacyName: '安康鄰里社區藥局（大安仁愛店）',
      district: '台北市大安區',
      category: 'NON_RX_PRODUCTS',
      title: '安康鄰里｜合法非處方居家照護用品（大字體分藥盒折價 50 元、防滑室內拖折價 60 元）',
      content:
        '本店駐店秀秀藥師精選合規非處方長者照護用品：1) 七日四時段大字體分藥盒（附防誤開卡榫，憑好家在專屬優惠碼折價 50 元）；2) 長者防滑室內拖（加寬減震防跌設計，憑碼折價 60 元）；3) 上臂式大字體語音血壓計（門市合作價 $1,680，支援國台語語音播報，免費協助校準教學）。以上均為合法一般照護器材與用品，不含處方藥促銷。',
      priceOrOfferNote: '大字體分藥盒折價 50 元｜長者防滑室內拖折價 60 元',
      keywords: ['血壓計', '分藥盒', '折價50元', '室內拖', '防滑', '語音', '長者用品', '非處方', '秀秀藥師', '安康'],
      updatedAt: baseDate,
      updatedBy: '秀秀藥師',
      isNewlyUploaded: false,
      complianceApproved: true,
    },
    {
      docId: 'KB-005',
      pharmacyId: 'ph-daan-02',
      pharmacyName: '仁愛康健社區藥局（大安信義店）',
      district: '台北市大安區',
      category: 'FACILITIES',
      title: '仁愛康健社區藥局｜營業時間與長者居家防跌照護用品',
      content:
        '地址：台北市大安區信義路四段 235 號 1 樓，電話：02-2705-8821，每日 09:00–22:00 全年無休。店內設有無障礙入口與長者休息座椅，提供合法非處方防跌用品：高吸力長者浴室防滑墊（憑好家在優惠碼折價 80 元）、長者防滑室內拖（憑碼折價 60 元）。',
      priceOrOfferNote: '浴室防滑墊折價 80 元｜長者防滑室內拖折價 60 元',
      keywords: ['仁愛康健', '信義店', '浴室防滑墊', '折價80元', '室內拖', '防跌', '無障礙', '週日營業'],
      updatedAt: baseDate,
      updatedBy: '仁愛康健藥局團隊',
      isNewlyUploaded: false,
      complianceApproved: true,
    },
    {
      docId: 'KB-005B',
      pharmacyId: 'ph-daan-02',
      pharmacyName: '仁愛康健社區藥局（大安信義店）',
      district: '台北市大安區',
      category: 'CHRONIC_RX_RULES',
      title: '仁愛康健社區藥局｜夜間與週末慢箋預約領藥說明',
      content:
        '本店週一至週日皆營業至晚間 22:00，適合家屬下班或週末幫長輩順路領藥。提前 2 天來電 02-2705-8821 預約備藥，現場憑就醫者健保卡與處方箋正本即可快速核對領取。',
      priceOrOfferNote: '每日營業至 22:00｜下班週末皆可領藥',
      keywords: ['仁愛康健', '夜間', '週末', '慢箋', '預約', '大安信義'],
      updatedAt: baseDate,
      updatedBy: '仁愛康健藥局團隊',
      isNewlyUploaded: false,
      complianceApproved: true,
    },
    {
      docId: 'KB-007',
      pharmacyId: 'platform-guide',
      pharmacyName: '好家在 CareCompanion 服務說明',
      district: '全區適用',
      category: 'PROMO_AND_GUIDE',
      title: '優惠碼 QR Code / 條碼核銷規則與好家在領藥協作流程',
      content:
        '1) 優惠碼規則：家屬在「藥局與優惠」頁面領取附近合作藥局專屬優惠券後，可自由切換顯示「QR Code」或「條碼（Barcode）」出示給藥局掃描核銷；每組代碼自領取日起 14 天內有效、僅限指定合作藥局單次核銷，且僅適用於非處方照護用品或門市預約服務禮遇，不適用於健保處方藥。2) 隱私保護：合作藥局端僅能掃描優惠碼核銷並查看去識別化統計，完全無法看到任何家庭成員姓名、病史或處方內容。3) 多人領藥協作：任一家庭成員點擊「標記已領藥」後，系統會即時同步全家人並停止本期催領通知，同時以樂觀鎖防止重複領藥。',
      keywords: ['優惠碼', 'QR Code', '條碼', 'Barcode', '核銷', '效期', '14天', '隱私', '重複領藥', '操作', '怎麼用'],
      updatedAt: baseDate,
      updatedBy: '好家在系統營運團隊',
      isNewlyUploaded: false,
      complianceApproved: true,
    },
  ];
}

interface RagKbState {
  docs: PharmacyKnowledgeDoc[];
}

const globalForRag = globalThis as unknown as {
  __careCompanionRagKbV14?: RagKbState;
};

function getRagState(): RagKbState {
  if (!globalForRag.__careCompanionRagKbV14) {
    globalForRag.__careCompanionRagKbV14 = {
      docs: createInitialKnowledgeDocs(),
    };
  }
  return globalForRag.__careCompanionRagKbV14;
}

export function listKnowledgeDocs(filters?: {
  pharmacyId?: string;
  category?: PharmacyKnowledgeCategory;
  includePlatformGuide?: boolean;
}): PharmacyKnowledgeDoc[] {
  const { docs } = getRagState();
  const includeGuide = filters?.includePlatformGuide ?? true;
  return docs
    .filter((doc) => {
      if (filters?.pharmacyId && filters.pharmacyId !== 'ALL') {
        const isOwn = doc.pharmacyId === filters.pharmacyId;
        const isGuide = includeGuide && doc.pharmacyId === 'platform-guide';
        if (!isOwn && !isGuide) {
          return false;
        }
      }
      if (filters?.category && doc.category !== filters.category) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.isNewlyUploaded !== b.isNewlyUploaded) {
        return a.isNewlyUploaded ? -1 : 1;
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
}

export function addKnowledgeDoc(input: {
  pharmacyId: string;
  category: PharmacyKnowledgeCategory;
  title: string;
  content: string;
  priceOrOfferNote?: string;
  keywords?: string[];
  updatedBy: string;
  syncToRecommendationCard?: boolean;
  productCategory?: NonRxProduct['category'];
}):
  | { ok: true; doc: PharmacyKnowledgeDoc }
  | { ok: false; error: string } {
  const title = input.title.trim();
  const content = input.content.trim();
  const priceOrOfferNote = input.priceOrOfferNote?.trim() || undefined;

  if (title.length < 2 || content.length < 8) {
    return {
      ok: false,
      error: '請填寫完整的標題與詳細說明內容（至少 8 個字），以便 RAG 精準引用。',
    };
  }

  const combinedText = `${title} ${content} ${priceOrOfferNote ?? ''}`;
  for (const rule of PROHIBITED_RX_AD_PATTERNS) {
    if (rule.pattern.test(combinedText)) {
      return { ok: false, error: `合規審查攔截：${rule.reason}` };
    }
  }

  const partner = getPharmacyById(input.pharmacyId);
  const pharmacyName = partner?.name ?? '安康鄰里社區藥局（大安仁愛店）';
  const district = partner?.district ?? '台北市大安區';

  const state = getRagState();
  const newSeq = state.docs.length + 1;
  const docId = `KB-NEW-${String(newSeq).padStart(3, '0')}`;

  const autoKeywords = [
    ...new Set(
      [
        ...(input.keywords ?? []),
        pharmacyName.slice(0, 4),
        district,
        KNOWLEDGE_CATEGORY_LABELS[input.category],
        ...title.split(/[\s｜、，,/／]+/).filter((w) => w.length >= 2),
      ].filter(Boolean)
    ),
  ];

  const doc: PharmacyKnowledgeDoc = {
    docId,
    pharmacyId: input.pharmacyId,
    pharmacyName,
    district,
    category: input.category,
    title,
    content,
    priceOrOfferNote,
    keywords: autoKeywords,
    updatedAt: new Date().toISOString(),
    updatedBy: input.updatedBy,
    isNewlyUploaded: true,
    complianceApproved: true,
  };

  state.docs = [doc, ...state.docs];

  // 同步更新合作藥局推薦卡片，讓消費者端與 RAG 對話即時看到最新上架內容
  if (input.syncToRecommendationCard !== false && partner) {
    if (input.category === 'NON_RX_PRODUCTS') {
      syncUploadedItemToPharmacyCard({
        pharmacyId: partner.pharmacyId,
        productTitle: title,
        priceNote: priceOrOfferNote || '最新上架推薦',
        productCategory: input.productCategory ?? 'ELDER_CARE',
      });
    } else if (input.category === 'PROMO_AND_GUIDE' && priceOrOfferNote) {
      syncUploadedItemToPharmacyCard({
        pharmacyId: partner.pharmacyId,
        newOfferHeadline: `${title}・${priceOrOfferNote}`,
      });
    } else if (input.category === 'BUSINESS_HOURS' && priceOrOfferNote) {
      syncUploadedItemToPharmacyCard({
        pharmacyId: partner.pharmacyId,
        newBusinessHours: priceOrOfferNote,
      });
    }
  }

  return { ok: true, doc };
}

export function deleteKnowledgeDoc(docId: string, pharmacyId?: string): boolean {
  const state = getRagState();
  const target = state.docs.find((d) => d.docId === docId);
  if (!target || !target.isNewlyUploaded) return false;
  if (pharmacyId && target.pharmacyId !== pharmacyId) return false;
  state.docs = state.docs.filter((d) => d.docId !== docId);
  return true;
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

export function retrieveRelevantKnowledge(
  query: string,
  options?: {
    pharmacyId?: string;
    district?: string;
    topK?: number;
    strictPharmacyScope?: boolean;
  }
): Array<{ doc: PharmacyKnowledgeDoc; score: number }> {
  const { docs } = getRagState();
  const topK = options?.topK ?? 5;
  const queryLower = query.toLowerCase();
  const queryTokens = extractTokens(query);

  const candidateDocs =
    options?.strictPharmacyScope && options?.pharmacyId
      ? docs.filter(
          (doc) =>
            doc.pharmacyId === options.pharmacyId ||
            doc.pharmacyId === 'platform-guide'
        )
      : docs;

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
      /(優惠碼|優惠券|條碼|qr|barcode|核銷|怎麼用|操作|隱私|效期)/.test(queryLower) &&
      doc.category === 'PROMO_AND_GUIDE'
    ) {
      score += 8;
    }
    if (
      /(血壓計|分藥盒|耳溫槍|鼻腔|用品|商品|輔具|保健|推薦)/.test(queryLower) &&
      doc.category === 'NON_RX_PRODUCTS'
    ) {
      score += 6;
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
