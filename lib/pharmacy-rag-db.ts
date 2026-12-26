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
  return raw.normalize('NFKC').replace(/[\s\p{P}\p{S}_]+/gu, '');
}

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
    { docId: 'KB-EXP-001', pharmacyId: 'ph-daan-03', pharmacyName: '敦南樂齡健康藥局（大安科技店）', district: '台北市大安區', category: 'BUSINESS_HOURS', title: '敦南樂齡健康藥局｜營業時間與無障礙動線', content: '週一至週日 08:30–21:00，電話 02-2736-3318，設無障礙坡道與輔具諮詢。', priceOrOfferNote: '全年週一至週日營業', keywords: ['敦南樂齡', '科技大樓', '營業時間', '無障礙', '輔具'], updatedAt: baseDate, updatedBy: '敦南樂齡藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-002', pharmacyId: 'ph-daan-03', pharmacyName: '敦南樂齡健康藥局（大安科技店）', district: '台北市大安區', category: 'NON_RX_PRODUCTS', title: '敦南樂齡｜護腰與行動輔具優惠', content: '提供透氣減壓護腰帶與四腳防滑拐杖（非處方），憑券折價 120 元。', priceOrOfferNote: '護腰與輔具折價 120 元', keywords: ['護腰', '拐杖', '輔具', '敦南樂齡'], updatedAt: baseDate, updatedBy: '敦南樂齡藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-003', pharmacyId: 'ph-daan-04', pharmacyName: '忠孝長青社區藥局（東區敦化店）', district: '台北市大安區', category: 'BUSINESS_HOURS', title: '忠孝長青社區藥局｜晚間慢箋預約代領', content: '週一至週六 09:00–22:00，電話 02-2771-9045，方便晚間代領慢箋。', priceOrOfferNote: '週一至週六營業至 22:00', keywords: ['忠孝長青', '忠孝敦化', '慢箋', '代領', '夜間營業'], updatedAt: baseDate, updatedBy: '忠孝長青藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-004', pharmacyId: 'ph-daan-04', pharmacyName: '忠孝長青社區藥局（東區敦化店）', district: '台北市大安區', category: 'NON_RX_PRODUCTS', title: '忠孝長青｜電子血壓計優惠', content: '大螢幕背光電子血壓計與額溫槍（非處方），憑券折價 150 元。', priceOrOfferNote: '電子血壓計折價 150 元', keywords: ['血壓計', '額溫槍', '忠孝長青'], updatedAt: baseDate, updatedBy: '忠孝長青藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-005', pharmacyId: 'ph-xinyi-01', pharmacyName: '松德安心藥局（信義松德店）', district: '台北市信義區', category: 'FACILITIES', title: '松德安心藥局｜無障礙與親子友善空間', content: '每日 09:00–21:30，電話 02-2727-6180，設無障礙坡道與親子尿布台。', priceOrOfferNote: '每日 09:00–21:30｜親子與無障礙友善', keywords: ['松德安心', '信義區', '親子', '尿布台', '無障礙'], updatedAt: baseDate, updatedBy: '松德安心藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-006', pharmacyId: 'ph-xinyi-01', pharmacyName: '松德安心藥局（信義松德店）', district: '台北市信義區', category: 'NON_RX_PRODUCTS', title: '松德安心｜居家防滑貼與乳霜', content: '浴室透明止滑貼組與無香精乳霜，憑券折價 60 元。', priceOrOfferNote: '防滑貼組折價 60 元', keywords: ['防滑貼', '乳霜', '松德安心'], updatedAt: baseDate, updatedBy: '松德安心藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-007', pharmacyId: 'ph-zz-01', pharmacyName: '南門仁和健保藥局（中正紀念堂店）', district: '台北市中正區', category: 'BUSINESS_HOURS', title: '南門仁和健保藥局｜早班調劑與無障礙', content: '週一至週六 08:00–21:00，電話 02-2392-5520，設有輪椅斜坡。', priceOrOfferNote: '早晨 08:00 起營業', keywords: ['南門仁和', '中正區', '早班', '無障礙', '慢箋'], updatedAt: baseDate, updatedBy: '南門仁和藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-008', pharmacyId: 'ph-zz-01', pharmacyName: '南門仁和健保藥局（中正紀念堂店）', district: '台北市中正區', category: 'NON_RX_PRODUCTS', title: '南門仁和｜折疊手杖優惠', content: '輕量折疊伸縮手杖與輪椅座墊，憑券折價 100 元。', priceOrOfferNote: '折疊手杖折價 100 元', keywords: ['折疊手杖', '拐杖', '南門仁和'], updatedAt: baseDate, updatedBy: '南門仁和藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-009', pharmacyId: 'ph-zs-01', pharmacyName: '松江好鄰居藥局（中山南京店）', district: '台北市中山區', category: 'BUSINESS_HOURS', title: '松江好鄰居藥局｜週日照常營業', content: '週一至週日 09:00–22:00，電話 02-2541-7290，可預約慢箋。', priceOrOfferNote: '週日照常營業至 22:00', keywords: ['松江好鄰居', '中山區', '週日營業', '慢箋'], updatedAt: baseDate, updatedBy: '松江好鄰居藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-010', pharmacyId: 'ph-zs-01', pharmacyName: '松江好鄰居藥局（中山南京店）', district: '台北市中山區', category: 'NON_RX_PRODUCTS', title: '松江好鄰居｜分藥盒與貼布優惠', content: '七日早晚磁吸分藥盒與草本溫感貼布（非處方），憑券折價 70 元。', priceOrOfferNote: '分藥盒與貼布組折價 70 元', keywords: ['分藥盒', '貼布', '松江好鄰居'], updatedAt: baseDate, updatedBy: '松江好鄰居藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-011', pharmacyId: 'ph-songshan-01', pharmacyName: '民生幸福社區藥局（松山民生店）', district: '台北市松山區', category: 'BUSINESS_HOURS', title: '民生幸福社區藥局｜營業時間與設施', content: '週一至週日 08:30–21:30，電話 02-2715-6620，設有無障礙斜坡與親子推車通道。', priceOrOfferNote: '每日 08:30–21:30', keywords: ['民生幸福', '松山區', '營業時間', '無障礙', '親子'], updatedAt: baseDate, updatedBy: '民生幸福藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-012', pharmacyId: 'ph-songshan-01', pharmacyName: '民生幸福社區藥局（松山民生店）', district: '台北市松山區', category: 'NON_RX_PRODUCTS', title: '民生幸福｜止滑棉襪與溫熱敷墊', content: '銀髮止滑棉襪與恆溫熱敷墊（非處方），憑券折價 80 元。', priceOrOfferNote: '防滑襪與熱敷墊折價 80 元', keywords: ['止滑襪', '熱敷墊', '民生幸福'], updatedAt: baseDate, updatedBy: '民生幸福藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-013', pharmacyId: 'ph-songshan-02', pharmacyName: '八德康平健保藥局（松山饒河店）', district: '台北市松山區', category: 'BUSINESS_HOURS', title: '八德康平健保藥局｜營業時間與慢箋', content: '週一至週六 09:00–22:00，電話 02-2763-4188，提供晚間慢箋領藥。', priceOrOfferNote: '週一至週六至 22:00', keywords: ['八德康平', '松山站', '慢箋', '營業時間'], updatedAt: baseDate, updatedBy: '八德康平藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-014', pharmacyId: 'ph-songshan-02', pharmacyName: '八德康平健保藥局（松山饒河店）', district: '台北市松山區', category: 'NON_RX_PRODUCTS', title: '八德康平｜血氧機與額溫槍優惠', content: '指夾式血氧濃度計與單日防潮分藥盒，憑券折價 150 元。', priceOrOfferNote: '血氧機組合折價 150 元', keywords: ['血氧機', '額溫槍', '八德康平'], updatedAt: baseDate, updatedBy: '八德康平藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-015', pharmacyId: 'ph-neihu-01', pharmacyName: '瑞光樂活社區藥局（內湖港墘店）', district: '台北市內湖區', category: 'BUSINESS_HOURS', title: '瑞光樂活社區藥局｜營業時間與無障礙', content: '週一至週日 09:00–21:30，電話 02-2658-3092，港墘站旁，設無障礙入口。', priceOrOfferNote: '每日 09:00–21:30', keywords: ['瑞光樂活', '內湖區', '無障礙', '營業時間'], updatedAt: baseDate, updatedBy: '瑞光樂活藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-016', pharmacyId: 'ph-neihu-01', pharmacyName: '瑞光樂活社區藥局（內湖港墘店）', district: '台北市內湖區', category: 'NON_RX_PRODUCTS', title: '瑞光樂活｜護腕與護膝優惠', content: '透氣護腕與銀髮散步護膝（非處方），憑券折價 100 元。', priceOrOfferNote: '護腕護膝折價 100 元', keywords: ['護腕', '護膝', '瑞光樂活'], updatedAt: baseDate, updatedBy: '瑞光樂活藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-017', pharmacyId: 'ph-neihu-02', pharmacyName: '東湖安心健保藥局（內湖康寧店）', district: '台北市內湖區', category: 'FACILITIES', title: '東湖安心健保藥局｜親子友善空間', content: '每日 08:30–21:00，電話 02-2631-7750，設休憩座椅與親子友善候藥區。', priceOrOfferNote: '每日 08:30–21:00｜親子友善', keywords: ['東湖安心', '內湖區', '親子', '營業時間'], updatedAt: baseDate, updatedBy: '東湖安心藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-018', pharmacyId: 'ph-neihu-02', pharmacyName: '東湖安心健保藥局（內湖康寧店）', district: '台北市內湖區', category: 'NON_RX_PRODUCTS', title: '東湖安心｜兒童防蚊貼與耳溫槍套', content: '草本兒童防蚊貼與耳溫槍耳套（非處方），憑券折價 60 元。', priceOrOfferNote: '兒童用品折價 60 元', keywords: ['防蚊貼', '耳溫槍', '兒童', '東湖安心'], updatedAt: baseDate, updatedBy: '東湖安心藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-019', pharmacyId: 'ph-shilin-01', pharmacyName: '天母和風社區藥局（士林忠誠店）', district: '台北市士林區', category: 'FACILITIES', title: '天母和風社區藥局｜無障礙與親子設施', content: '週一至週日 09:00–21:30，電話 02-2834-5210，設輪椅坡道與寬敞推車動線。', priceOrOfferNote: '每日 09:00–21:30｜無障礙', keywords: ['天母和風', '士林區', '無障礙', '親子'], updatedAt: baseDate, updatedBy: '天母和風藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-020', pharmacyId: 'ph-shilin-01', pharmacyName: '天母和風社區藥局（士林忠誠店）', district: '台北市士林區', category: 'NON_RX_PRODUCTS', title: '天母和風｜浴室防滑扶手與乳霜', content: '免鑽孔防滑扶手與無香修護乳霜，憑券折價 120 元。', priceOrOfferNote: '防滑扶手折價 120 元', keywords: ['浴室扶手', '乳霜', '天母和風'], updatedAt: baseDate, updatedBy: '天母和風藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-021', pharmacyId: 'ph-beitou-01', pharmacyName: '石牌仁心健保藥局（北投榮總店）', district: '台北市北投區', category: 'BUSINESS_HOURS', title: '石牌仁心健保藥局｜早班服務與慢箋', content: '週一至週六 08:00–21:30，電話 02-2820-6933，08:00 即開放代領。', priceOrOfferNote: '早晨 08:00 起營業', keywords: ['石牌仁心', '北投區', '石牌', '早班', '慢箋'], updatedAt: baseDate, updatedBy: '石牌仁心藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-022', pharmacyId: 'ph-beitou-01', pharmacyName: '石牌仁心健保藥局（北投榮總店）', district: '台北市北投區', category: 'NON_RX_PRODUCTS', title: '石牌仁心｜健走手杖與血壓計優惠', content: '防滑避震手杖與語音血壓計，憑券折價 130 元。', priceOrOfferNote: '手杖與血壓計折價 130 元', keywords: ['手杖', '血壓計', '石牌仁心'], updatedAt: baseDate, updatedBy: '石牌仁心藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-023', pharmacyId: 'ph-wanhua-01', pharmacyName: '龍山護康社區藥局（萬華廣州店）', district: '台北市萬華區', category: 'BUSINESS_HOURS', title: '龍山護康社區藥局｜台語友善早班', content: '週一至週日 08:00–21:00，電話 02-2308-4461，提供台語諮詢與輪椅斜坡。', priceOrOfferNote: '每日 08:00–21:00｜台語友善', keywords: ['龍山護康', '萬華區', '台語', '無障礙', '營業時間'], updatedAt: baseDate, updatedBy: '龍山護康藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-024', pharmacyId: 'ph-wanhua-01', pharmacyName: '龍山護康社區藥局（萬華廣州店）', district: '台北市萬華區', category: 'NON_RX_PRODUCTS', title: '龍山護康｜舒緩貼布與分藥盒', content: '草本舒緩貼布與色彩分藥盒（非處方），憑券折價 60 元。', priceOrOfferNote: '貼布與分藥盒折價 60 元', keywords: ['舒緩貼布', '分藥盒', '龍山護康'], updatedAt: baseDate, updatedBy: '龍山護康藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-025', pharmacyId: 'ph-datong-01', pharmacyName: '雙連日安健保藥局（大同民生店）', district: '台北市大同區', category: 'BUSINESS_HOURS', title: '雙連日安健保藥局｜營業時間與設施', content: '週一至週六 08:30–21:30，電話 02-2557-3312，近雙連站，有無障礙入口。', priceOrOfferNote: '週一至週六 08:30–21:30', keywords: ['雙連日安', '大同區', '無障礙', '營業時間'], updatedAt: baseDate, updatedBy: '雙連日安藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-026', pharmacyId: 'ph-datong-01', pharmacyName: '雙連日安健保藥局（大同民生店）', district: '台北市大同區', category: 'NON_RX_PRODUCTS', title: '雙連日安｜長輩飲水杯與防滑餐墊', content: '防溢漏吸管杯與矽膠防滑餐墊，憑券折價 70 元。', priceOrOfferNote: '飲水杯折價 70 元', keywords: ['飲水杯', '防滑餐墊', '雙連日安'], updatedAt: baseDate, updatedBy: '雙連日安藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-027', pharmacyId: 'ph-nangang-01', pharmacyName: '南港春陽社區藥局（南港軟體店）', district: '台北市南港區', category: 'BUSINESS_HOURS', title: '南港春陽社區藥局｜營業時間與慢箋', content: '週一至週六 09:00–21:30，電話 02-2655-8129，近南港軟體園區站，可預約慢箋。', priceOrOfferNote: '週一至週六 09:00–21:30', keywords: ['南港春陽', '南港區', '慢箋', '營業時間'], updatedAt: baseDate, updatedBy: '南港春陽藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-028', pharmacyId: 'ph-nangang-01', pharmacyName: '南港春陽社區藥局（南港軟體店）', district: '台北市南港區', category: 'NON_RX_PRODUCTS', title: '南港春陽｜急救包與蒸氣眼罩', content: '家庭常備急救箱與溫熱眼罩（非處方），憑券折價 80 元。', priceOrOfferNote: '急救包折價 80 元', keywords: ['急救包', '蒸氣眼罩', '南港春陽'], updatedAt: baseDate, updatedBy: '南港春陽藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-029', pharmacyId: 'ph-wenshan-01', pharmacyName: '景美家安健保藥局（文山景中店）', district: '台北市文山區', category: 'FACILITIES', title: '景美家安健保藥局｜營業時間與設施', content: '週一至週日 08:30–21:00，電話 02-2932-5584，近景美站，設無障礙與親子空間。', priceOrOfferNote: '每日 08:30–21:00｜無障礙', keywords: ['景美家安', '文山區', '無障礙', '親子', '營業時間'], updatedAt: baseDate, updatedBy: '景美家安藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-EXP-030', pharmacyId: 'ph-wenshan-01', pharmacyName: '景美家安健保藥局（文山景中店）', district: '台北市文山區', category: 'NON_RX_PRODUCTS', title: '景美家安｜防滑床邊墊與小夜燈', content: '臥室防絆防滑墊與感應起夜燈（非處方），憑券折價 90 元。', priceOrOfferNote: '防滑墊折價 90 元', keywords: ['防滑墊', '小夜燈', '景美家安'], updatedAt: baseDate, updatedBy: '景美家安藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-001', pharmacyId: 'platform-guide', pharmacyName: '好家在平台服務中心', district: '台北市全區', category: 'CHRONIC_RX_RULES', title: '健保慢箋「提前 10 天」領藥區間怎麼計算？', content: '慢性病連續處方箋第 2 次與第 3 次領藥，可在上次給藥天數屆滿前 10 天內前往任一健保特約社區藥局調劑。例如 28 天期程於第 18 天至第 28 天（緩衝期至第 38 天）皆可領藥；好家在首頁「當期慢箋領藥」會自動幫您算出區間並提醒。', priceOrOfferNote: '可提前 10 天領藥，避免臨時斷藥', keywords: ['慢箋', '提前10天', '提前領藥', '領藥區間', '處方箋', '計算', '第2次', '第3次'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '系統知識庫維護', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-002', pharmacyId: 'ph-daan-03', pharmacyName: '敦南樂齡健康藥局（大安科技店）', district: '台北市大安區', category: 'CHRONIC_RX_RULES', title: '家人代領慢箋需要帶哪些證件？', content: '家屬代領慢性病連續處方箋時，請攜帶「就醫本人健保卡」、「有效慢箋紙本處方箋」，建議同時攜帶代領家屬身分證或健保卡以備藥局核對領藥紀錄（02-2736-3318）。', priceOrOfferNote: '攜帶本人健保卡與紙本慢箋（02-2736-3318）', keywords: ['代領', '家人代領', '慢箋', '證件', '健保卡', '身分證', '要帶什麼', '敦南'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '敦南藥局團隊', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-003', pharmacyId: 'ph-zz-01', pharmacyName: '南門仁和健保藥局（中正紀念堂店）', district: '台北市中正區', category: 'CHRONIC_RX_RULES', title: '出國或遠行需要一次領取慢箋怎麼辦？', content: '預計出國超過一個月、返回離島或遠行，依健保規定可持機票證明、船票或訂位憑證，至藥局填寫切結書一次領取該張慢箋總量（最多 90 天內合理量）。建議提前一週致電南門仁和（02-2392-5520）確認庫存。', priceOrOfferNote: '憑機票等證明可依規定辦理一次領取（02-2392-5520）', keywords: ['出國', '遠行', '一次領', '機票', '切結書', '慢箋', '提前', '南門仁和'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '南門仁和藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-004', pharmacyId: 'ph-daan-04', pharmacyName: '忠孝長青社區藥局（東區敦化店）', district: '台北市大安區', category: 'CHRONIC_RX_RULES', title: '慢性病處方箋遺失或毀損怎麼補發？', content: '紙本慢箋遺失、破損或逾期無法憑照片調劑，須回到原開立醫院或診所掛號，由原看診醫師重新開立處方（忠孝長青諮詢：02-2771-9045）。', priceOrOfferNote: '遺失須回原院所重新開立處方（02-2771-9045）', keywords: ['遺失', '不見', '破損', '毀損', '逾期', '補發', '慢箋', '重開'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '忠孝長青藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-005', pharmacyId: 'ph-zs-01', pharmacyName: '松江好鄰居藥局（中山南京店）', district: '台北市中山區', category: 'CHRONIC_RX_RULES', title: '忘記帶健保卡可以先去藥局領藥嗎？', content: '健保特約藥局辦理慢箋調劑須讀卡確認身分，忘記帶健保卡無法當場完成健保申報，部分門市可協助預約留貨待補帶健保卡後領取（松江好鄰居：02-2541-7290）。', priceOrOfferNote: '須帶健保卡讀卡領藥，可先來電留貨（02-2541-7290）', keywords: ['健保卡', '忘記帶', '沒帶', '讀卡', '慢箋', '領藥', '松江'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '松江好鄰居藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-006', pharmacyId: 'ph-beitou-01', pharmacyName: '石牌仁心健保藥局（北投榮總店）', district: '台北市北投區', category: 'CHRONIC_RX_RULES', title: '大醫院開的慢箋可以跨院到社區藥局領藥嗎？', content: '可以！只要處方箋註明「慢性病連續處方箋」且無特殊限院領取標註，第 2 次與第 3 次皆可持健保卡與紙本處方箋至任一健保特約社區藥局調劑（石牌仁心：02-2820-6933）。', priceOrOfferNote: '第 2、3 次可跨院至社區藥局調劑（02-2820-6933）', keywords: ['跨院', '社區藥局', '醫院', '慢箋', '第2次', '第3次', '領藥', '石牌仁心'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '石牌仁心藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-007', pharmacyId: 'ph-songshan-02', pharmacyName: '八德康平健保藥局（松山饒河店）', district: '台北市松山區', category: 'CHRONIC_RX_RULES', title: '先來電預約慢箋可以省下等待時間嗎？', content: '建議提前 1 至 2 天致電八德康平（02-2763-4188）確認常備用量並預約取件時段，到店出示健保卡與紙本慢箋即可快速領取。', priceOrOfferNote: '提前 1–2 天電話預約，到店免久候（02-2763-4188）', keywords: ['預約', '先打電話', '等很久', '缺貨', '白跑', '慢箋', '八德康平'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '八德康平藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-008', pharmacyId: 'ph-datong-01', pharmacyName: '雙連日安健保藥局（大同民生店）', district: '台北市大同區', category: 'CHRONIC_RX_RULES', title: '如果錯過慢箋領藥截止日怎麼辦？', content: '若超過最後可調劑日期，藥局電腦系統無法受理健保過卡，建議直接聯繫原開立院所重新預約回診評估（雙連日安：02-2557-3312）。', priceOrOfferNote: '超過期限須回原院所重新評估開立（02-2557-3312）', keywords: ['錯過', '過期', '截止日', '逾期', '慢箋', '來不及', '雙連日安'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '雙連日安藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-009', pharmacyId: 'platform-guide', pharmacyName: '好家在平台服務中心', district: '台北市全區', category: 'PROMO_AND_GUIDE', title: '「一鍵領取全部優惠券」功能怎麼使用？', content: '前往底部「藥局與優惠 → 鄰近健保藥局」，點擊「一鍵領取全部」按鈕，系統會自動略過已領門市，將其餘合作藥局優惠券一次存入「已存優惠券」。', priceOrOfferNote: '自動略過已領門市，全部收進「已存優惠券」', keywords: ['一鍵領取', '全部優惠券', '領取', '優惠券', '怎麼用', '操作', '教學'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '系統知識庫維護', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-010', pharmacyId: 'platform-guide', pharmacyName: '好家在平台服務中心', district: '台北市全區', category: 'PROMO_AND_GUIDE', title: '每間藥局優惠券限領幾張？有效期多久？', content: '每位家庭成員帳號於每間合作藥局限領 1 張專屬優惠券，效期 14 天、限本店核銷，可用券自動排在「已存優惠券」最上方。', priceOrOfferNote: '每店限領 1 張，效期 14 天、限本店核銷', keywords: ['限領', '幾張', '效期', '過期', '幾天', '跨店', '重複核銷', '優惠券'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '系統知識庫維護', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-011', pharmacyId: 'platform-guide', pharmacyName: '好家在平台服務中心', district: '台北市全區', category: 'PROMO_AND_GUIDE', title: '藥局看得到家人的病史、過敏或處方藥嗎？', content: '看不到！好家在採用「零病史隱私防火牆」與雙資料庫實體隔離設計，查詢藥局僅傳送行政區、年齡層與性別，嚴格阻擋病史、過敏與處方藥名。', priceOrOfferNote: '雙庫實體隔離，藥局端完全看不到病史與藥名', keywords: ['隱私', '病史', '過敏', '看得到', '個資', '防火牆', '安全', '藥局'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '系統知識庫維護', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-012', pharmacyId: 'platform-guide', pharmacyName: '好家在平台服務中心', district: '台北市全區', category: 'PROMO_AND_GUIDE', title: '怎麼開啟高齡大字模式或深色模式？', content: '家庭端頂部固定列可直接點擊「大字」按鈕切換高齡大字模式，點擊月亮／太陽圖示切換深色／明亮模式，系統會自動記住偏好。', priceOrOfferNote: '頂部一鍵切換「大字」與「深色／明亮」模式', keywords: ['大字', '高齡', '深色', '夜間', '明亮', '主題', '字體太小', '設定'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '系統知識庫維護', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-013', pharmacyId: 'platform-guide', pharmacyName: '好家在平台服務中心', district: '台北市全區', category: 'PROMO_AND_GUIDE', title: '家人兩台手機同時操作會不會重複領藥？', content: '系統內建版本檢查樂觀鎖防護！若兩位家人同時標記同一張慢箋已領藥，先完成者版本加 1，另一位將被阻擋並提示已由誰領取。', priceOrOfferNote: '樂觀鎖防重複領藥，同步更新家人動態', keywords: ['重複領藥', '同時', '兩支手機', '同步', '衝突', '樂觀鎖', '版本'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '系統知識庫維護', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-014', pharmacyId: 'platform-guide', pharmacyName: '好家在平台服務中心', district: '台北市全區', category: 'PROMO_AND_GUIDE', title: '建錯或重複的看診紀錄要怎麼刪除？', content: '可從首頁焦點看診卡、歷史紀錄清單、月曆日期彈窗或看診內頁「⋯」選單點選「取消此診」或「刪除看診紀錄」，具紅色確認視窗防誤刪。', priceOrOfferNote: '多處皆可刪除並具二次確認防誤刪', keywords: ['刪除', '看診', '取消此診', '建錯', '行事曆', '不同步', '教學'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '系統知識庫維護', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-015', pharmacyId: 'platform-guide', pharmacyName: '好家在平台服務中心', district: '台北市全區', category: 'PROMO_AND_GUIDE', title: '系統上的合作藥局與優惠是真的嗎？', content: '目前專案展示環境內建的 17 家合作藥局名稱、電話、營業時間、門市圖片、優惠券與知識庫條目皆為虛構示範資料，僅供產品流程展示。', priceOrOfferNote: '目前為虛構示範資料，僅供功能驗證展示', keywords: ['真的', '假的', '虛構', '示範', '測試', '合作藥局', '優惠'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '系統知識庫維護', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-016', pharmacyId: 'ph-wanhua-01', pharmacyName: '龍山護康社區藥局（萬華廣州店）', district: '台北市萬華區', category: 'FACILITIES', title: '龍山護康社區藥局｜台語友善與大字體說明牌', content: '提供全程台語溝通衛教與放大字體標籤輔助，門口為平緩無階梯出入口（週一至週日 08:00–21:00，02-2308-4461）。', priceOrOfferNote: '台語友善溝通＋平緩入口（02-2308-4461）', keywords: ['台語', '講台語', '閩南語', '長輩', '大字體', '無階梯', '萬華', '龍山護康'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '龍山護康藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-017', pharmacyId: 'ph-daan-03', pharmacyName: '敦南樂齡健康藥局（大安科技店）', district: '台北市大安區', category: 'FACILITIES', title: '敦南樂齡健康藥局｜輪椅斜坡與低矮諮詢櫃檯', content: '設有標準防滑輪椅斜坡與自動門，室內提供寬敞輪椅迴轉空間及有扶手候藥椅，並備有老花眼鏡（02-2736-3318）。', priceOrOfferNote: '電動門斜坡＋扶手座椅＋備老花眼鏡（02-2736-3318）', keywords: ['輪椅', '斜坡', '無障礙', '扶手', '老花眼鏡', '座椅', '敦南'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '敦南樂齡藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-018', pharmacyId: 'ph-nangang-01', pharmacyName: '南港春陽社區藥局（南港軟體店）', district: '台北市南港區', category: 'FACILITIES', title: '南港春陽社區藥局｜親子推車與尿布台設施', content: '設有親子友善寬敞走道、簡易哺乳與尿布整理角及獨立衛教諮詢區，方便家長推嬰兒車前來（02-2655-8129）。', priceOrOfferNote: '寬走道推車＋尿布整理角（02-2655-8129）', keywords: ['親子', '尿布台', '推車', '嬰兒車', '哺乳', '小孩', '南港', '南港春陽'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '南港春陽藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-019', pharmacyId: 'ph-shilin-01', pharmacyName: '天母和風社區藥局（士林忠誠店）', district: '台北市士林區', category: 'FACILITIES', title: '天母和風社區藥局｜獨立衛教諮詢與隱私隔間', content: '備有安靜座位區與簡易隔間，提供非處方照護用品選擇與量測技巧一對一說明（02-2834-5210）。', priceOrOfferNote: '一對一衛教座位區（02-2834-5210）', keywords: ['諮詢', '隱私', '隔間', '座位', '量血壓', '天母', '士林', '天母和風'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '天母和風藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-020', pharmacyId: 'ph-datong-01', pharmacyName: '雙連日安健保藥局（大同民生店）', district: '台北市大同區', category: 'FACILITIES', title: '雙連日安健保藥局｜捷運鄰近與騎樓無障礙動線', content: '距離雙連捷運站步行約 5 分鐘，平坦騎樓雨天可遮蔽進出並附設協助開門門鈴（02-2557-3312）。', priceOrOfferNote: '捷運步行約 5 分鐘＋雨天騎樓平坦入口（02-2557-3312）', keywords: ['捷運', '雙連', '雨天', '騎樓', '門鈴', '無障礙', '大同', '雙連日安'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '雙連日安藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-021', pharmacyId: 'ph-neihu-01', pharmacyName: '瑞光樂活社區藥局（內湖港墘店）', district: '台北市內湖區', category: 'FACILITIES', title: '瑞光樂活社區藥局｜下班快速取件與臨停提醒', content: '週一至週日營業至 21:30，晚間尖峰提供電話預約快速核對窗口（02-2658-3092）。', priceOrOfferNote: '晚間營業至 21:30＋預約快速窗口（02-2658-3092）', keywords: ['內湖', '港墘', '下班', '臨停', '快速取件', '預約', '瑞光樂活'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '瑞光樂活藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-022', pharmacyId: 'ph-nangang-01', pharmacyName: '南港春陽社區藥局（南港軟體店）', district: '台北市南港區', category: 'NON_RX_PRODUCTS', title: '【外傷照護與家庭急救】防水透氣 OK 繃與無菌生理食鹽水組', content: '常備防水 OK 繃、透氣紙膠、無菌棉棒與單支生理食鹽水，提供輕量急救 18 件組選購與效期檢查（02-2655-8129）。', priceOrOfferNote: '憑券急救箱折價 80 元（非處方）', keywords: ['外傷', '急救包', '急救箱', 'OK繃', '紗布', '生理食鹽水', '傷口', '割傷'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '南港春陽藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-023', pharmacyId: 'ph-neihu-01', pharmacyName: '瑞光樂活社區藥局（內湖港墘店）', district: '台北市內湖區', category: 'NON_RX_PRODUCTS', title: '【復健護具與行動輔助】透氣護腕、支撐護膝與尺寸挑選提醒', content: '建議於白天水腫較輕時現場量測關節圍度並留意透氣度，提供多尺寸試套參考（02-2658-3092，非處方）。', priceOrOfferNote: '憑券護腕／護膝各折價 100 元', keywords: ['護膝', '護腕', '護腰', '復健', '護具', '尺寸', '試套', '行動輔助'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '瑞光樂活藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-024', pharmacyId: 'ph-songshan-01', pharmacyName: '民生幸福社區藥局（松山民生店）', district: '台北市松山區', category: 'NON_RX_PRODUCTS', title: '【日常營養保健與補充品】維他命 D、鈣質與益生菌日常保存', content: '建議置於陰涼乾燥處並避開浴室與廚房熱源，提供咀嚼型鈣質與益生菌諮詢（非處方，02-2715-6620）。', priceOrOfferNote: '保健補充品保存諮詢＋會員常備推薦', keywords: ['營養', '保健', '維他命', '鈣片', '益生菌', '補充品', '保存', '民生幸福'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '民生幸福藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-025', pharmacyId: 'ph-datong-01', pharmacyName: '雙連日安健保藥局（大同民生店）', district: '台北市大同區', category: 'NON_RX_PRODUCTS', title: '【口腔清潔與個人衛生】長輩護口飲水杯與假牙清潔照護', content: '提供防溢漏雙耳護口飲水杯、軟毛護齦牙刷、假牙清潔錠與低酒精乾洗手（02-2557-3312）。', priceOrOfferNote: '憑券護口飲水杯折價 70 元', keywords: ['口腔', '假牙', '飲水杯', '刷牙', '個人衛生', '紙尿褲', '乾洗手', '嗆咳'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '雙連日安藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-026', pharmacyId: 'ph-shilin-01', pharmacyName: '天母和風社區藥局（士林忠誠店）', district: '台北市士林區', category: 'NON_RX_PRODUCTS', title: '【肌膚修護與舒緩護理】換季低敏無香乳霜與防乾癢日常保養', content: '沐浴後 3 分鐘內塗抹低敏無香保濕乳霜鎖水，另有涼感與溫熱舒緩貼布可供選購（02-2834-5210，非處方）。', priceOrOfferNote: '憑券低敏修護乳霜折價 70 元', keywords: ['乳霜', '保濕', '乾癢', '肌膚', '皮膚', '修護', '低敏', '舒緩貼布'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '天母和風藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-027', pharmacyId: 'ph-neihu-02', pharmacyName: '東湖安心健保藥局（內湖康寧店）', district: '台北市內湖區', category: 'NON_RX_PRODUCTS', title: '【婦幼親子日常照護】兒童耳溫槍衛生套與溫和防蚊貼', content: '提供一次性耳溫槍保護套、嬰幼兒濕紙巾、植萃防蚊貼與物理退熱貼（02-2631-7750）。', priceOrOfferNote: '婦幼親子常備用品齊全（02-2631-7750）', keywords: ['婦幼', '親子', '兒童', '耳溫槍', '防蚊貼', '退熱貼', '寶寶', '東湖安心'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '東湖安心藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-028', pharmacyId: 'ph-songshan-02', pharmacyName: '八德康平健保藥局（松山饒河店）', district: '台北市松山區', category: 'NON_RX_PRODUCTS', title: '【居家健康量測用品】上臂式血壓計正確測量 3 步驟', content: '靜坐 5 分鐘、壓脈帶與心臟同高、連續量兩次取平均並於好家在留存紀錄（02-2763-4188）。', priceOrOfferNote: '憑券血氧計折價 150 元（可現場教學）', keywords: ['血壓計', '血氧機', '量測', '血壓怎麼量', '上臂式', '額溫槍', '居家健康'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '八德康平藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-029', pharmacyId: 'ph-wenshan-01', pharmacyName: '景美家安健保藥局（文山景中店）', district: '台北市文山區', category: 'NON_RX_PRODUCTS', title: '【其他非處方日常照護用品】感應起夜小夜燈與臥室防絆地墊', content: '柔光人體感應小夜燈與低厚度斜邊防絆床邊墊，改善夜間視線並減少滑倒風險（02-2932-5584）。', priceOrOfferNote: '憑券防滑床邊墊折價 90 元', keywords: ['其他', '小夜燈', '防跌', '防絆', '床邊墊', '夜間', '如廁', '景美家安'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '景美家安藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-030', pharmacyId: 'ph-xinyi-01', pharmacyName: '松德安心藥局（信義松德店）', district: '台北市信義區', category: 'BUSINESS_HOURS', title: '週日有開的台北市合作社區藥局有哪些？', content: '週日照常營業門市含仁愛康健、敦南樂齡、松德安心、松江好鄰居、民生幸福、瑞光樂活、東湖安心、天母和風、龍山護康、景美家安（松德：02-2727-6180）。', priceOrOfferNote: '共 10 間合作藥局週日照常營業', keywords: ['週日', '星期日', '禮拜天', '假日', '有開', '營業', '週末', '哪家有開'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '松德安心藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-031', pharmacyId: 'ph-daan-02', pharmacyName: '仁愛康健社區藥局（大安信義店）', district: '台北市大安區', category: 'BUSINESS_HOURS', title: '晚上 21:30 後還有營業的合作藥局', content: '營業至 22:00 的門市：仁愛康健（02-2705-8821）、忠孝長青（02-2771-9045）、松江好鄰居（02-2541-7290）、八德康平（02-2763-4188）。', priceOrOfferNote: '4 間門市營業至 22:00', keywords: ['晚上', '最晚', '22:00', '九點半', '加班', '下班', '營業到幾點'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '仁愛康健藥師', isNewlyUploaded: false, complianceApproved: true },
    { docId: 'KB-RAG-032', pharmacyId: 'ph-zz-01', pharmacyName: '南門仁和健保藥局（中正紀念堂店）', district: '台北市中正區', category: 'BUSINESS_HOURS', title: '早上 08:00 就開門的早班合作藥局', content: '早上 08:00 營業之早班門市：南門仁和（02-2392-5520）、石牌仁心（02-2820-6933）、龍山護康（02-2308-4461）。', priceOrOfferNote: '3 間早班門市 08:00 開門服務', keywords: ['早上', '早班', '08:00', '八點', '最早', '開門', '營業'], updatedAt: '2026-12-26T15:56:00.000Z', updatedBy: '南門仁和藥師', isNewlyUploaded: false, complianceApproved: true },
  ];
}

interface RagKbState {
  docs: PharmacyKnowledgeDoc[];
}

const globalForRag = globalThis as unknown as {
  __careCompanionRagKbV15?: RagKbState;
};

function getRagState(): RagKbState {
  if (!globalForRag.__careCompanionRagKbV15) {
    globalForRag.__careCompanionRagKbV15 = {
      docs: createInitialKnowledgeDocs(),
    };
  }
  return globalForRag.__careCompanionRagKbV15;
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
      error: '請填寫完整的標題與詳細說明內容（至少 8 個字）。',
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
