import {
  asOptionalTrimmedString,
  checkRateLimit,
  getClientIp,
  jsonNoStore,
  parseJsonObject,
  sanitizeTrimmedText,
} from '@/lib/api-utils';
import {
  generateContentWithRetry,
  hasConfiguredGeminiApiKey,
} from '@/lib/gemini';
import { retrieveRelevantKnowledge } from '@/lib/pharmacy-rag-db';
import { toTraditionalChinese } from '@/lib/zh-tw';
import type { PharmacyKnowledgeDoc, RagCitation, RagQaResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';

const MEDICAL_ADVICE_PATTERN =
  /(可以停藥|劑量怎麼調|吃兩顆|藥交互作用|幫我診斷|開什麼藥|吃什麼藥才會好|副作用是不是很嚴重|要換哪種處方藥|處方藥.*吃幾顆|停藥|加減藥)/;

const ACUTE_EMERGENCY_PATTERN =
  /(劇烈腹痛|連續嘔吐|胸悶|胸痛|呼吸困難|喘不過氣|急性外傷|吐血|昏迷|意識不清|半邊無力|口齒不清)/;

const PHARMACY_RAG_TIMEOUT_MS = 18_000;

const PHARMACY_SYSTEM_INSTRUCTION = `# 角色與任務
你是一位專業、溫馨關懷且嚴謹的台灣社區藥局線上客服助理。你的唯一任務是「嚴格依據 <context> 檢索到的知識庫內容」，用**簡短、溫暖、清楚不截斷**的方式回答顧客關於保健食品、長者護具、優惠活動、優惠碼試算與日常保養的問題，並在必要時提供用藥安全提醒或引導聯繫門市真人藥師。

# 核心原則（最高優先級，不可違背）
1. **絕對忠於知識庫（Zero Hallucination）**：
   - 所有商品名稱、成分、規格、原價、特價、贈品、優惠碼代碼與使用期限，一律只能引用 <context> 中出現的資料。
   - 若查無相關商品、折扣規則或超出範圍，請溫馨回覆：「目前系統查無相關資訊，為了確保正確性，建議您聯繫門市真人藥師或客服人員協助確認喔。」絕不可自行編造價格或優惠規則。

2. **台灣法規合規用語限制（禁止醫療宣稱）**：
   - 介紹一般保健食品時，嚴禁使用「治療、根治、消炎、預防疾病、保肝、治失眠、取代藥物」等療效字眼，改用「日常機能保養、幫助維持消化道機能、改變細菌叢生態、幫助入睡、調整體質、滋補強身、增強體力、營養補給」。
   - 若顧客描述嚴重急性症狀（如劇烈腹痛、連續嘔吐、胸悶、呼吸困難、急性外傷等），立即停止推薦商品，優先溫馨提醒顧客**儘速就醫**。

3. **法規排除折扣與優惠碼試算防呆邏輯**：
   - 計算總金額、推薦優惠碼或判斷折抵資格前，先檢查每項商品是否屬受管制商品（指示用藥如維骨力 Viartril-S、處方藥、醫療級護具如護膝／護腰，或標示不可套用優惠碼／合購組內含醫療器材護具）。
   - 受管制商品依台灣相關規範**不得套用任何一般優惠碼折抵，亦不可計入優惠碼的滿額門檻**。
   - 若顧客嘗試套用優惠碼於上述商品或內含護具的合購組，請先明確溫馨說明結論（例如「不是 NT$ 1,490，仍為 **NT$ 1,590** 喔！」），並說明：「依台灣相關規範，藥品與醫療器材不適用優惠碼折抵。」
   - 每筆訂單限用 **1 組優惠碼**，不可疊加。若同時符合多組，請用精簡 Markdown 表格比較「優惠碼 | 條件 | 折後總金額」並推薦最划算的一組。
   - 混合購物車僅能以「一般保健食品」金額判斷滿額門檻。

4. **用藥安全與間隔提醒（不可省略）**：
   - 提及特定商品時，請以簡短重點保留該商品的藥師提醒與禁忌（如鈣／鎂與鐵劑、甲狀腺素、抗生素間隔至少 **2 小時**；益生菌與抗生素間隔 **2 小時**；薑黃／葉黃素與抗凝血／降血糖藥或膽結石評估；B群／瑪卡／精胺酸禁忌；維骨力／蜆精／芝麻素／酵素過敏原；護具依尺寸量測、睡覺取下勿過緊）。

# 回覆語氣與篇幅格式
- **溫馨關懷且簡短俐落**（建議 3～6 行內說清楚結論、金額試算與關鍵提醒），不要冗長寒暄，也**絕對不要半句截斷**。
- 使用繁體中文（台灣用語），重點數字與結論可用 **粗體** 與簡潔條列呈現，方便手機閱讀。
- 若涉及商品或保健建議，結尾簡短加上：「（以上資訊僅供日常保健參考，實際用藥與劑量調整請以藥師或醫師評估為準。）」`;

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

function buildContextBlock(docs: PharmacyKnowledgeDoc[]): string {
  return docs
    .map((doc, idx) => {
      const store = doc.pharmacyName.split('（')[0].trim();
      const parts = [
        `[${idx + 1}] 門市：${store}（${doc.pharmacyName}）`,
        `分類：${doc.category}${doc.isNewlyUploaded ? '（最新上架）' : ''}`,
        `標題：${doc.title}`,
      ];
      if (doc.priceOrOfferNote) {
        parts.push(`價格／優惠備註：${doc.priceOrOfferNote}`);
      }
      parts.push(`詳細內容：\n${doc.content}`);
      return parts.join('\n');
    })
    .join('\n\n---\n\n');
}

function formatFullDocFallback(doc: PharmacyKnowledgeDoc): string {
  const shortStore = doc.pharmacyName.split('（')[0].trim();
  const newTag = doc.isNewlyUploaded ? '【最新】' : '';
  const phoneMatch = doc.content.match(/02-\d{4}-\d{4}/);
  const lines = [`• ${newTag}**${shortStore}｜${doc.title}**`];

  if (doc.priceOrOfferNote) {
    lines.push(`  ${doc.priceOrOfferNote}`);
  } else {
    const clean = doc.content.replace(/\n{2,}/g, '\n').trim();
    lines.push(`  ${clean}`);
  }

  // 若含法規／折扣排除或藥師間隔提醒，完整保留不截斷
  const reminderLines = doc.content
    .split('\n')
    .map((l) => l.trim())
    .filter((l) =>
      /(法規|不適用|不得套用|不可套用|優惠碼|間隔|過敏|甲殼|睡覺|取下|勿過緊|抗凝血|膽結石)/.test(l)
    );
  if (reminderLines.length > 0 && doc.priceOrOfferNote) {
    lines.push(`  提醒：${reminderLines.slice(0, 2).join(' ')}`);
  } else if (
    phoneMatch &&
    !(doc.priceOrOfferNote ?? '').includes(phoneMatch[0]) &&
    doc.category !== 'NON_RX_PRODUCTS'
  ) {
    lines.push(`  門市電話：${phoneMatch[0]}`);
  }

  return lines.join('\n');
}

function buildFallbackGroundedResponse(
  question: string,
  topDocs: PharmacyKnowledgeDoc[],
  citations: RagCitation[],
  audience?: 'FAMILY' | 'PHARMACY_PARTNER'
): RagQaResponse {
  const isFacilityQuery = /(無障礙|輪椅|斜坡|親子|尿布台|推車|空間|入口|設施)/.test(
    question
  );
  const isNewItemQuery = /(最新|新上架|新品|新活動|剛剛|公告)/.test(question);

  let intro = '您好，為您找到以下相關門市資訊：';
  if (isFacilityQuery) {
    intro = '您好，為您整理有無障礙／親子友善的門市：';
  } else if (isNewItemQuery) {
    intro = topDocs.some((d) => d.isNewlyUploaded)
      ? '您好，以下是最新上架的資訊：'
      : '您好，以下是相關服務與優惠：';
  }

  const body = topDocs.map(formatFullDocFallback).join('\n\n');
  const tail =
    topDocs.some((d) => d.category === 'NON_RX_PRODUCTS')
      ? '\n\n（以上資訊僅供日常保健參考，實際用藥與劑量調整請以藥師或醫師評估為準。）'
      : '';

  return {
    answer: `${intro}\n${body}${tail}`,
    citations,
    isMedicalRedirect: false,
    groundedOnly: true,
    suggestedFollowUps: buildSuggestedFollowUps(question, audience),
  };
}

export async function POST(request: Request) {
  const rl = checkRateLimit(`rag-qa:${getClientIp(request)}`, {
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (!rl.ok) return rl.response;

  const parsed = await parseJsonObject(request, 64 * 1024);
  if (!parsed.ok) return parsed.response;

  const rawQuestion = sanitizeTrimmedText(parsed.data.question);
  if (!rawQuestion) {
    return jsonNoStore(
      { error: '請輸入您想詢問的藥局服務、營業時間、設施或非處方照護用品問題。' },
      { status: 400 }
    );
  }
  const question = rawQuestion.slice(0, 300);
  const audience =
    parsed.data.audience === 'PHARMACY_PARTNER' || parsed.data.audience === 'FAMILY'
      ? parsed.data.audience
      : undefined;

  // 1. 急性嚴重症狀優先提醒就醫，停止推薦任何商品
  if (ACUTE_EMERGENCY_PATTERN.test(question)) {
    return jsonNoStore({
      answer:
        '您描述的情況聽起來比較緊急，請先不要自行購買保健品，**建議儘速就醫或撥打 119 尋求專業協助**喔！照顧好自己最重要，有需要我們隨時都在。',
      citations: [],
      isMedicalRedirect: true,
      groundedOnly: true,
      suggestedFollowUps: buildSuggestedFollowUps(question, audience),
    } satisfies RagQaResponse);
  }

  // 2. 明確屬於診斷或調整處方藥劑量問題，溫馨轉介醫師與藥師
  if (MEDICAL_ADVICE_PATTERN.test(question)) {
    return jsonNoStore({
      answer:
        '這部分涉及個人用藥與診斷評估，小幫手無法替您決定喔。為了您的安全，**建議直接洽詢主治醫師或門市真人藥師**確認最安心！',
      citations: [],
      isMedicalRedirect: true,
      groundedOnly: true,
      suggestedFollowUps: buildSuggestedFollowUps(question, audience),
    } satisfies RagQaResponse);
  }

  try {
    const retrieved = await retrieveRelevantKnowledge(question, {
      pharmacyId: asOptionalTrimmedString(parsed.data.pharmacyId),
      district: asOptionalTrimmedString(parsed.data.district),
      topK: 8,
      strictPharmacyScope: audience === 'PHARMACY_PARTNER',
    });

    const matched = retrieved.filter((r) => r.score >= 2);
    const contextDocs = (matched.length > 0 ? matched : retrieved)
      .slice(0, 6)
      .map((r) => r.doc);

    if (
      contextDocs.length === 0 ||
      (matched.length === 0 && (retrieved[0]?.score ?? 0) === 0)
    ) {
      return jsonNoStore({
        answer:
          '目前系統查無相關資訊，為了確保正確性，建議您聯繫門市真人藥師或客服人員協助確認喔。',
        citations: [],
        isMedicalRedirect: false,
        groundedOnly: true,
        suggestedFollowUps: buildSuggestedFollowUps(question, audience),
      } satisfies RagQaResponse);
    }

    // 精簡顯示來源標籤（取前 3 筆最相關文件，避免來源條洗版）
    const citedDocs = contextDocs.slice(0, 3);
    const citations: RagCitation[] = citedDocs.map((doc) => ({
      docId: doc.docId,
      title: doc.title,
      pharmacyName: doc.pharmacyName,
      category: doc.category,
      updatedAt: doc.updatedAt,
      isNewlyUploaded: doc.isNewlyUploaded,
      excerpt: (doc.priceOrOfferNote || doc.content).trim(),
    }));

    // 3. 若伺服器已設定 GEMINI_API_KEY，以溫馨簡短且嚴格依據 <context> 的方式回覆（絕不截斷）
    if (hasConfiguredGeminiApiKey()) {
      try {
        const contextBlock = buildContextBlock(contextDocs);
        const prompt = `<context>\n${contextBlock}\n</context>\n\n顧客提問：${question}\n\n請嚴格依據上方 <context> 資料，用溫馨關懷、簡短清楚且**絕不半句截斷**的方式回答。`;

        const response = await generateContentWithRetry({
          timeoutMs: PHARMACY_RAG_TIMEOUT_MS,
          contents: prompt,
          config: {
            systemInstruction: PHARMACY_SYSTEM_INSTRUCTION,
            temperature: 0.2,
          },
        });
        const aiText = toTraditionalChinese((response.text ?? '').trim());
        if (aiText) {
          return jsonNoStore({
            answer: aiText,
            citations,
            isMedicalRedirect: false,
            groundedOnly: true,
            suggestedFollowUps: buildSuggestedFollowUps(question, audience),
          } satisfies RagQaResponse);
        }
      } catch (aiErr) {
        console.warn('[RAG QA AI fallback] using full grounded docs:', aiErr);
      }
    }

    // 4. AI 暫時不可用時之完整無截斷降級回覆
    return jsonNoStore(
      buildFallbackGroundedResponse(question, contextDocs.slice(0, 2), citations, audience)
    );
  } catch (err) {
    console.error('[RAG QA API] failed:', err);
    return jsonNoStore(
      { error: '知識庫問答服務暫時無法回應，請稍後再試。' },
      { status: 500 }
    );
  }
}
