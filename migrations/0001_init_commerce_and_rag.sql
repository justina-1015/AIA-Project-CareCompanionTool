-- 好家在 CareCompanion — Commerce & Pharmacy RAG D1 Schema (v1)
-- 嚴格資料隔離（PDPA 第 2/6 條）：僅儲存合作藥局、非處方照護商品、去識別化統計、優惠碼核銷與知識庫，
-- 絕對不儲存任何病史、過敏、診斷或慢箋藥品內容。

CREATE TABLE IF NOT EXISTS pharmacies (
  pharmacy_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  district TEXT NOT NULL,
  address TEXT NOT NULL,
  business_hours TEXT NOT NULL,
  phone TEXT NOT NULL,
  image_url TEXT NOT NULL,
  ad_disclosure_label TEXT NOT NULL DEFAULT '合作推薦',
  services_json TEXT NOT NULL,
  target_age_groups_json TEXT NOT NULL,
  compliance_approved INTEGER NOT NULL DEFAULT 1,
  offer_headline TEXT NOT NULL,
  map_coords_json TEXT NOT NULL,
  promoted_products_json TEXT NOT NULL,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  redemptions INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS coupon_attributions (
  coupon_code TEXT PRIMARY KEY,
  attribution_id TEXT NOT NULL UNIQUE,
  owner_user_id TEXT,
  pharmacy_id TEXT NOT NULL REFERENCES pharmacies(pharmacy_id),
  pharmacy_name TEXT NOT NULL,
  offer_headline TEXT NOT NULL,
  claimed_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'REDEEMED', 'EXPIRED')),
  redeemed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_coupon_attributions_pharmacy_claimed
  ON coupon_attributions (pharmacy_id, claimed_at DESC);

CREATE TABLE IF NOT EXISTS pharmacy_knowledge_docs (
  doc_id TEXT PRIMARY KEY,
  pharmacy_id TEXT NOT NULL,
  pharmacy_name TEXT NOT NULL,
  district TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'BUSINESS_HOURS',
    'CHRONIC_RX_RULES',
    'FACILITIES',
    'NON_RX_PRODUCTS',
    'PROMO_AND_GUIDE'
  )),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  price_or_offer_note TEXT,
  keywords_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  is_newly_uploaded INTEGER NOT NULL DEFAULT 0,
  compliance_approved INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_pharmacy_knowledge_scope
  ON pharmacy_knowledge_docs (pharmacy_id, category, updated_at DESC);

-- Seed: 2 間示範合作藥局
INSERT OR IGNORE INTO pharmacies (
  pharmacy_id, name, district, address, business_hours, phone,
  image_url, ad_disclosure_label, services_json, target_age_groups_json,
  compliance_approved, offer_headline, map_coords_json, promoted_products_json,
  impressions, clicks, redemptions, updated_at
) VALUES
(
  'ph-daan-01',
  '安康鄰里社區藥局（大安仁愛店）',
  '台北市大安區',
  '台北市大安區仁愛路四段 112 巷 18 號',
  '週一至週六 08:30 – 21:30',
  '02-2708-4512',
  '/images/pharmacy_daan_storefront.jpg',
  '合作推薦',
  '["CHRONIC_RX_RESERVATION","ACCESSIBLE_ENTRANCE","ELDER_CARE_SUPPLIES"]',
  '["SENIOR_65_PLUS","ADULT_18_64"]',
  1,
  '大字體分藥盒折價 50 元',
  '{"x":52,"y":45,"landmark":"仁愛圓環旁（駐店：秀秀藥師）"}',
  '[{"productId":"prod-pill-02","title":"七日四時段大字體分藥盒（附防誤開卡榫）","category":"ELDER_CARE","priceNote":"大字體分藥盒折價 50 元","isPrescriptionDrug":false},{"productId":"prod-slipper-03","title":"長者防滑室內拖（加寬減震防跌設計）","category":"ELDER_CARE","priceNote":"長者防滑室內拖折價 60 元","isPrescriptionDrug":false},{"productId":"prod-bp-01","title":"上臂式大字體語音血壓計（居家健康監測）","category":"HOME_HEALTH","priceNote":"門市合作價 $1,680","isPrescriptionDrug":false}]',
  186, 22, 8,
  '2026-11-20T09:00:00+08:00'
),
(
  'ph-daan-02',
  '仁愛康健社區藥局（大安信義店）',
  '台北市大安區',
  '台北市大安區信義路四段 235 號 1 樓',
  '每日 09:00 – 22:00',
  '02-2705-8821',
  '/images/pharmacy_family_care_counter.jpg',
  '合作推薦',
  '["CHRONIC_RX_RESERVATION","ELDER_CARE_SUPPLIES","ACCESSIBLE_ENTRANCE"]',
  '["SENIOR_65_PLUS","ADULT_18_64","CHILD_0_12"]',
  1,
  '浴室防滑墊折價 80 元',
  '{"x":56,"y":52,"landmark":"信義安和站旁"}',
  '[{"productId":"prod-bath-01","title":"高吸力長者浴室防滑墊（防霉快乾款）","category":"ELDER_CARE","priceNote":"浴室防滑墊折價 80 元","isPrescriptionDrug":false},{"productId":"prod-slipper-04","title":"長者防滑室內拖（透氣防跌護足款）","category":"ELDER_CARE","priceNote":"長者防滑室內拖折價 60 元","isPrescriptionDrug":false}]',
  142, 17, 5,
  '2026-11-20T09:00:00+08:00'
);

-- Seed: 3 筆預設優惠券歸因紀錄（含待核銷與歷史已核銷範例）
INSERT OR IGNORE INTO coupon_attributions (
  coupon_code, attribution_id, owner_user_id, pharmacy_id, pharmacy_name,
  offer_headline, claimed_at, expires_at, status, redeemed_at
) VALUES
(
  'CARE-DAAN-8821',
  'attr-seed-001',
  'cg-yating',
  'ph-daan-01',
  '安康鄰里社區藥局（大安仁愛店）',
  '大字體分藥盒折價 50 元',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 hours'),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+14 days'),
  'ACTIVE',
  NULL
),
(
  'CARE-DAAN-6108',
  'attr-seed-hist-001',
  'cg-yating',
  'ph-daan-01',
  '安康鄰里社區藥局（大安仁愛店）',
  '長者防滑室內拖折價 60 元',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-48 hours'),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+12 days'),
  'REDEEMED',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-20 hours')
),
(
  'CARE-RENA-5201',
  'attr-seed-002',
  NULL,
  'ph-daan-02',
  '仁愛康健社區藥局（大安信義店）',
  '浴室防滑墊折價 80 元',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-12 hours'),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+14 days'),
  'ACTIVE',
  NULL
);

-- Seed: 6 筆預設藥局知識庫條目
INSERT OR IGNORE INTO pharmacy_knowledge_docs (
  doc_id, pharmacy_id, pharmacy_name, district, category,
  title, content, price_or_offer_note, keywords_json,
  updated_at, updated_by, is_newly_uploaded, compliance_approved
) VALUES
(
  'KB-001',
  'ph-daan-01',
  '安康鄰里社區藥局（大安仁愛店）',
  '台北市大安區',
  'BUSINESS_HOURS',
  '安康鄰里社區藥局｜營業時間與無障礙動線',
  '地址：台北市大安區仁愛路四段 112 巷 18 號，電話：02-2708-4512。營業時間為週一至週六 08:30–21:30，週日公休。門市入口設有 1:12 平緩無障礙斜坡與電動感應門，店內提供高背候藥座椅與老花放大鏡，週六上午提供雙藥師快速調劑時段。',
  NULL,
  '["安康","大安區","營業時間","週六","週日","電話","無障礙","輪椅","斜坡"]',
  '2026-11-20T09:00:00+08:00',
  '秀秀藥師',
  0,
  1
),
(
  'KB-002',
  'ph-daan-01',
  '安康鄰里社區藥局（大安仁愛店）',
  '台北市大安區',
  'CHRONIC_RX_RULES',
  '安康鄰里社區藥局｜慢箋預約與家屬代領規則',
  '可於健保慢箋可領藥區間（期滿前 10 日至後 10 日）前 3 天致電 02-2708-4512 預約備藥；現場領藥請攜帶「就醫者健保卡」與「紙本慢性病連續處方箋正本」。家屬代領無須長輩親自到場，憑健保卡與紙本處方箋即可核對領取，平均等待時間約 5 分鐘。',
  NULL,
  '["慢箋","預約","代領","健保卡","處方箋","10天","安康","備藥"]',
  '2026-11-20T09:00:00+08:00',
  '秀秀藥師',
  0,
  1
),
(
  'KB-004',
  'ph-daan-01',
  '安康鄰里社區藥局（大安仁愛店）',
  '台北市大安區',
  'NON_RX_PRODUCTS',
  '安康鄰里｜合法非處方居家照護用品（大字體分藥盒折價 50 元、防滑室內拖折價 60 元）',
  '本店駐店秀秀藥師精選合規非處方長者照護用品：1) 七日四時段大字體分藥盒（附防誤開卡榫，憑好家在專屬優惠碼折價 50 元）；2) 長者防滑室內拖（加寬減震防跌設計，憑碼折價 60 元）；3) 上臂式大字體語音血壓計（門市合作價 $1,680，支援國台語語音播報，免費協助校準教學）。以上均為合法一般照護器材與用品，不含處方藥促銷。',
  '大字體分藥盒折價 50 元｜長者防滑室內拖折價 60 元',
  '["血壓計","分藥盒","折價50元","室內拖","防滑","語音","長者用品","非處方","秀秀藥師","安康"]',
  '2026-11-20T09:00:00+08:00',
  '秀秀藥師',
  0,
  1
),
(
  'KB-005',
  'ph-daan-02',
  '仁愛康健社區藥局（大安信義店）',
  '台北市大安區',
  'FACILITIES',
  '仁愛康健社區藥局｜營業時間與長者居家防跌照護用品',
  '地址：台北市大安區信義路四段 235 號 1 樓，電話：02-2705-8821，每日 09:00–22:00 全年無休。店內設有無障礙入口與長者休息座椅，提供合法非處方防跌用品：高吸力長者浴室防滑墊（憑好家在優惠碼折價 80 元）、長者防滑室內拖（憑碼折價 60 元）。',
  '浴室防滑墊折價 80 元｜長者防滑室內拖折價 60 元',
  '["仁愛康健","信義店","浴室防滑墊","折價80元","室內拖","防跌","無障礙","週日營業"]',
  '2026-11-20T09:00:00+08:00',
  '仁愛康健藥局團隊',
  0,
  1
),
(
  'KB-005B',
  'ph-daan-02',
  '仁愛康健社區藥局（大安信義店）',
  '台北市大安區',
  'CHRONIC_RX_RULES',
  '仁愛康健社區藥局｜夜間與週末慢箋預約領藥說明',
  '本店週一至週日皆營業至晚間 22:00，適合家屬下班或週末幫長輩順路領藥。提前 2 天來電 02-2705-8821 預約備藥，現場憑就醫者健保卡與處方箋正本即可快速核對領取。',
  '每日營業至 22:00｜下班週末皆可領藥',
  '["仁愛康健","夜間","週末","慢箋","預約","大安信義"]',
  '2026-11-20T09:00:00+08:00',
  '仁愛康健藥局團隊',
  0,
  1
),
(
  'KB-007',
  'platform-guide',
  '好家在 CareCompanion 服務說明',
  '全區適用',
  'PROMO_AND_GUIDE',
  '優惠碼 QR Code / 條碼核銷規則與好家在領藥協作流程',
  '1) 優惠碼規則：家屬在「藥局與優惠」頁面領取附近合作藥局專屬優惠券後，可自由切換顯示「QR Code」或「條碼（Barcode）」出示給藥局掃描核銷；每組代碼自領取日起 14 天內有效、僅限指定合作藥局單次核銷，且僅適用於非處方照護用品或門市預約服務禮遇，不適用於健保處方藥。2) 隱私保護：合作藥局端僅能掃描優惠碼核銷並查看去識別化統計，完全無法看到任何家庭成員姓名、病史或處方內容。3) 多人領藥協作：任一家庭成員點擊「標記已領藥」後，系統會即時同步全家人並停止本期催領通知，同時以樂觀鎖防止重複領藥。',
  NULL,
  '["優惠碼","QR Code","條碼","Barcode","核銷","效期","14天","隱私","重複領藥","操作","怎麼用"]',
  '2026-11-20T09:00:00+08:00',
  '好家在系統營運團隊',
  0,
  1
);
