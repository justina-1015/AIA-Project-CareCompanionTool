import {
  asOptionalTrimmedString,
  jsonNoStore,
  parseJsonObject,
} from '@/lib/api-utils';
import { retrieveRelevantKnowledge } from '@/lib/pharmacy-rag-db';
import type { PharmacyKnowledgeDoc, RagCitation, RagQaResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';

const MEDICAL_ADVICE_PATTERN =
  /(可以停藥|劑量怎麼調|吃兩顆|藥交互作用|幫我診斷|開什麼藥|吃什麼藥才會好|副作用是不是很嚴重|要換哪種處方藥|處方藥.*吃幾顆|停藥|加減藥)/;

function buildSuggestedFollowUps(
  question: string,
  audience?: 'FAMILY' | 'PHARMACY_PARTNER'
): string[] {
  if (audience === 'PHARMACY_PARTNER') {
    return ['最新上架商品或公告？', '慢箋代領要帶什麼？'];
  }

  if (/(無障礙|親子|輪椅|推車|空間|入口)/.test(question)) {
    return ['慢箋代領要帶什麼？', '優惠券怎麼使用？'];
  }

  if (/(營業|幾點|慢箋|代領|預約)/.test(question)) {
    return ['哪家有無障礙入口？', '優惠券怎麼使用？'];
  }

  return ['哪家有無障礙入口？', '慢箋代領要帶什麼？'];
}

function shortenText(raw: string, maxLen = 48): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const firstSentence = clean.split(/[。！？]/)[0]?.trim();
  if (firstSentence && firstSentence.length >= 10 && firstSentence.length <= maxLen) {
    return `${firstSentence}。`;
  }
  const cut = clean.slice(0, maxLen).replace(/[，、；：\s]+$/, '');
  return `${cut}…`;
}

function formatCompactDocLine(doc: PharmacyKnowledgeDoc): string {
  const shortStore = doc.pharmacyName.split('（')[0].trim();
  const newTag = doc.isNewlyUploaded ? '【最新】' : '';
  const phoneMatch = doc.content.match(/02-\d{4}-\d{4}/);

  if (doc.priceOrOfferNote) {
    const note = shortenText(doc.priceOrOfferNote, 36);
    const extraPhone =
      phoneMatch && !note.includes(phoneMatch[0]) && doc.category !== 'NON_RX_PRODUCTS'
        ? `（${phoneMatch[0]}）`
        : '';
    return `• ${newTag}${shortStore}：${note}${extraPhone}`;
  }

  return `• ${newTag}${shortStore}：${shortenText(doc.content, 48)}`;
}

/**
 * 即時、簡潔、零幻覺之知識庫檢索回答引擎（< 20ms 回應）：
 * 每則回覆最多列出 2 筆精簡重點，避免長篇文字洗版。
 */
function buildInstantGroundedRagResponse(
  question: string,
  retrieved: Array<{ doc: PharmacyKnowledgeDoc; score: number }>,
  isLikelyMedical: boolean,
  audience?: 'FAMILY' | 'PHARMACY_PARTNER'
): RagQaResponse {
  if (isLikelyMedical) {
    return {
      answer:
        '這題屬於用藥或診斷建議，小幫手無法回答。請直接洽詢主治醫師或現場藥師喔！',
      citations: [],
      isMedicalRedirect: true,
      groundedOnly: true,
      suggestedFollowUps: buildSuggestedFollowUps(question, audience),
    };
  }

  const matched = retrieved.filter((r) => r.score >= 2);
  const selected = (matched.length > 0 ? matched : retrieved).slice(0, 2);
  const topDocs = selected.map((r) => r.doc);

  if (topDocs.length === 0 || (matched.length === 0 && retrieved[0]?.score === 0)) {
    return {
      answer: '目前找不到相關資料，建議直接致電合作藥局向藥師確認。',
      citations: [],
      isMedicalRedirect: false,
      groundedOnly: true,
      suggestedFollowUps: buildSuggestedFollowUps(question, audience),
    };
  }

  const citations: RagCitation[] = topDocs.map((doc) => ({
    docId: doc.docId,
    title: doc.title,
    pharmacyName: doc.pharmacyName,
    category: doc.category,
    updatedAt: doc.updatedAt,
    isNewlyUploaded: doc.isNewlyUploaded,
    excerpt: shortenText(doc.priceOrOfferNote || doc.content, 36),
  }));

  const isFacilityQuery = /(無障礙|輪椅|斜坡|親子|尿布台|推車|空間|入口|設施)/.test(
    question
  );
  const isNewItemQuery = /(最新|新上架|新品|新活動|剛剛|公告)/.test(question);

  let intro = `查到 ${topDocs.length} 筆重點：`;
  if (isFacilityQuery) {
    intro = '有無障礙／親子友善的門市：';
  } else if (isNewItemQuery) {
    intro = topDocs.some((d) => d.isNewlyUploaded)
      ? '最新上架資訊：'
      : '目前相關服務與優惠：';
  }

  const lines = topDocs.map(formatCompactDocLine);

  return {
    answer: `${intro}\n${lines.join('\n')}`,
    citations,
    isMedicalRedirect: false,
    groundedOnly: true,
    suggestedFollowUps: buildSuggestedFollowUps(question, audience),
  };
}

export async function POST(request: Request) {
  const parsed = await parseJsonObject(request);
  if (!parsed.ok) return parsed.response;

  const rawQuestion = parsed.data.question;
  if (typeof rawQuestion !== 'string' || !rawQuestion.trim()) {
    return jsonNoStore(
      { error: '請輸入您想詢問的藥局服務、營業時間、設施或非處方照護用品問題。' },
      { status: 400 }
    );
  }
  const question = rawQuestion.trim().slice(0, 300);
  const audience =
    parsed.data.audience === 'PHARMACY_PARTNER' || parsed.data.audience === 'FAMILY'
      ? parsed.data.audience
      : undefined;

  try {
    const retrieved = await retrieveRelevantKnowledge(question, {
      pharmacyId: asOptionalTrimmedString(parsed.data.pharmacyId),
      district: asOptionalTrimmedString(parsed.data.district),
      topK: 5,
      strictPharmacyScope: audience === 'PHARMACY_PARTNER',
    });

    const isLikelyMedical = MEDICAL_ADVICE_PATTERN.test(question);

    const payload = buildInstantGroundedRagResponse(
      question,
      retrieved,
      isLikelyMedical,
      audience
    );

    return jsonNoStore(payload);
  } catch (err) {
    console.error('[RAG QA API] failed:', err);
    return jsonNoStore(
      { error: '知識庫問答服務暫時無法回應，請稍後再試。' },
      { status: 500 }
    );
  }
}
