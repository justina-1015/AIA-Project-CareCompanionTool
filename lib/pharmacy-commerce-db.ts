import { env } from 'cloudflare:workers';
import type {
  AgeGroup,
  ClaimedAttribution,
  Gender,
  NonRxProduct,
  PharmacyAnalyticsSummary,
  PharmacyPartner,
} from './types';

/**
 * 嚴格資料隔離（PRD 6 & 8）：
 * 此模組對應獨立的 Cloudflare D1 資料庫「care-companion-commerce-db」（env.COMMERCE_DB），
 * 僅保存合作藥局資訊、經《藥事法》合規審核之非處方用品、
 * 去識別化導流事件與優惠碼核銷帳務。
 * 絕對禁止接觸任何 Sensitive Health DB（病史、過敏、病歷、慢箋藥品內容）。
 */

interface PharmacyRow {
  pharmacy_id: string;
  name: string;
  district: string;
  address: string;
  business_hours: string;
  phone: string;
  image_url: string;
  ad_disclosure_label: string;
  services_json: string;
  target_age_groups_json: string;
  compliance_approved: number;
  offer_headline: string;
  map_coords_json: string;
  promoted_products_json: string;
  impressions: number;
  clicks: number;
  redemptions: number;
  updated_at: string;
}

interface AttributionRow {
  coupon_code: string;
  attribution_id: string;
  owner_user_id: string | null;
  pharmacy_id: string;
  pharmacy_name: string;
  offer_headline: string;
  claimed_at: string;
  expires_at: string;
  status: 'ACTIVE' | 'REDEEMED' | 'EXPIRED';
  redeemed_at: string | null;
}

function getCommerceDb(): D1Database {
  if (!env.COMMERCE_DB) {
    throw new Error('D1 binding COMMERCE_DB is not configured.');
  }
  return env.COMMERCE_DB;
}

const PHARMACY_CACHE_TTL_MS = 30_000;
let cachedPharmacies: { data: PharmacyPartner[]; expiresAt: number } | null = null;

function invalidatePharmacyCache(): void {
  cachedPharmacies = null;
}

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapPharmacyRow(row: PharmacyRow): PharmacyPartner {
  return {
    pharmacyId: row.pharmacy_id,
    name: row.name,
    district: row.district,
    address: row.address,
    businessHours: row.business_hours,
    phone: row.phone,
    imageUrl: row.image_url,
    adDisclosureLabel: row.ad_disclosure_label as PharmacyPartner['adDisclosureLabel'],
    services: parseJson<PharmacyPartner['services']>(row.services_json, []),
    targetAgeGroups: parseJson<AgeGroup[]>(row.target_age_groups_json, []),
    complianceApproved: true,
    offerHeadline: row.offer_headline,
    mapCoords: parseJson<PharmacyPartner['mapCoords']>(row.map_coords_json, undefined),
    promotedNonRxProducts: parseJson<NonRxProduct[]>(row.promoted_products_json, []),
  };
}

function mapAttributionRow(row: AttributionRow): ClaimedAttribution {
  return {
    attributionId: row.attribution_id,
    ...(row.owner_user_id ? { ownerUserId: row.owner_user_id } : {}),
    pharmacyId: row.pharmacy_id,
    pharmacyName: row.pharmacy_name,
    couponCode: row.coupon_code,
    offerHeadline: row.offer_headline,
    claimedAt: row.claimed_at,
    expiresAt: row.expires_at,
    status: row.status,
    redeemedAt: row.redeemed_at,
  };
}

export class PharmacyNotFoundError extends Error {
  constructor(message = '找不到指定的合作藥局') {
    super(message);
    this.name = 'PharmacyNotFoundError';
  }
}

const COUPON_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function generateCouponSuffix(length = 6): string {
  const buf = new Uint8Array(length);
  crypto.getRandomValues(buf);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += COUPON_ALPHABET[buf[i] % COUPON_ALPHABET.length];
  }
  return out;
}

/**
 * 靜態示範藥局清單（僅供離線單元測試 lib/seed-data.test.ts 使用，執行期一律讀寫 D1）
 */
const STATIC_SEED_PHARMACIES: PharmacyPartner[] = [
  {
    pharmacyId: 'ph-daan-01',
    name: '安康鄰里社區藥局（大安仁愛店）',
    district: '台北市大安區',
    address: '台北市大安區仁愛路四段 112 巷 18 號',
    businessHours: '週一至週六 08:30 – 21:30',
    phone: '02-2708-4512',
    imageUrl: '/images/pharmacy_daan_storefront.jpg',
    adDisclosureLabel: '合作推薦',
    services: [
      'CHRONIC_RX_RESERVATION',
      'ACCESSIBLE_ENTRANCE',
      'ELDER_CARE_SUPPLIES',
    ],
    targetAgeGroups: ['SENIOR_65_PLUS', 'ADULT_18_64'],
    complianceApproved: true,
    offerHeadline: '大字體分藥盒折價 50 元',
    mapCoords: { x: 52, y: 45, landmark: '仁愛圓環旁（駐店：秀秀藥師）' },
    promotedNonRxProducts: [
      {
        productId: 'prod-pill-02',
        title: '七日四時段大字體分藥盒（附防誤開卡榫）',
        category: 'ELDER_CARE',
        priceNote: '大字體分藥盒折價 50 元',
        isPrescriptionDrug: false,
      },
      {
        productId: 'prod-slipper-03',
        title: '長者防滑室內拖（加寬減震防跌設計）',
        category: 'ELDER_CARE',
        priceNote: '長者防滑室內拖折價 60 元',
        isPrescriptionDrug: false,
      },
      {
        productId: 'prod-bp-01',
        title: '上臂式大字體語音血壓計（居家健康監測）',
        category: 'HOME_HEALTH',
        priceNote: '門市合作價 $1,680',
        isPrescriptionDrug: false,
      },
    ],
  },
  {
    pharmacyId: 'ph-daan-02',
    name: '仁愛康健社區藥局（大安信義店）',
    district: '台北市大安區',
    address: '台北市大安區信義路四段 235 號 1 樓',
    businessHours: '每日 09:00 – 22:00',
    phone: '02-2705-8821',
    imageUrl: '/images/pharmacy_family_care_counter.jpg',
    adDisclosureLabel: '合作推薦',
    services: [
      'CHRONIC_RX_RESERVATION',
      'ELDER_CARE_SUPPLIES',
      'ACCESSIBLE_ENTRANCE',
    ],
    targetAgeGroups: ['SENIOR_65_PLUS', 'ADULT_18_64', 'CHILD_0_12'],
    complianceApproved: true,
    offerHeadline: '浴室防滑墊折價 80 元',
    mapCoords: { x: 56, y: 52, landmark: '信義安和站旁' },
    promotedNonRxProducts: [
      {
        productId: 'prod-bath-01',
        title: '高吸力長者浴室防滑墊（防霉快乾款）',
        category: 'ELDER_CARE',
        priceNote: '浴室防滑墊折價 80 元',
        isPrescriptionDrug: false,
      },
      {
        productId: 'prod-slipper-04',
        title: '長者防滑室內拖（透氣防跌護足款）',
        category: 'ELDER_CARE',
        priceNote: '長者防滑室內拖折價 60 元',
        isPrescriptionDrug: false,
      },
    ],
  },
];

export function getAllPartnerPharmacies(): PharmacyPartner[] {
  return STATIC_SEED_PHARMACIES;
}

export async function listPartnerPharmaciesFromDb(): Promise<PharmacyPartner[]> {
  const db = getCommerceDb();
  const { results } = await db
    .prepare('SELECT * FROM pharmacies WHERE compliance_approved = 1 ORDER BY pharmacy_id ASC')
    .all<PharmacyRow>();
  return results.map(mapPharmacyRow);
}

export async function getPharmacyById(
  pharmacyId: string
): Promise<PharmacyPartner | undefined> {
  const db = getCommerceDb();
  const row = await db
    .prepare('SELECT * FROM pharmacies WHERE pharmacy_id = ? AND compliance_approved = 1')
    .bind(pharmacyId)
    .first<PharmacyRow>();
  return row ? mapPharmacyRow(row) : undefined;
}

/**
 * 藥局端於知識庫上架最新合規非處方用品或優惠資訊時，
 * 同步寫入 D1 合作藥局推薦卡片，確保消費者端卡片與 RAG 問答保持一致。
 */
export async function syncUploadedItemToPharmacyCard(params: {
  pharmacyId: string;
  productTitle?: string;
  priceNote?: string;
  productCategory?: NonRxProduct['category'];
  newOfferHeadline?: string;
  newBusinessHours?: string;
}): Promise<void> {
  const db = getCommerceDb();
  const row = await db
    .prepare('SELECT * FROM pharmacies WHERE pharmacy_id = ?')
    .bind(params.pharmacyId)
    .first<PharmacyRow>();
  if (!row) return;

  let products = parseJson<NonRxProduct[]>(row.promoted_products_json, []);
  if (params.productTitle) {
    const newProduct: NonRxProduct = {
      productId: `prod-new-${crypto.randomUUID().slice(0, 8)}`,
      title: `【新上架】${params.productTitle}`,
      category: params.productCategory ?? 'HOME_HEALTH',
      priceNote: params.priceNote?.trim() || '門市最新推薦',
      isPrescriptionDrug: false,
    };
    products = [newProduct, ...products.slice(0, 4)];
  }

  const nextOfferHeadline = params.newOfferHeadline ?? row.offer_headline;
  const nextBusinessHours = params.newBusinessHours ?? row.business_hours;

  await db
    .prepare(
      `UPDATE pharmacies
       SET promoted_products_json = ?,
           offer_headline = ?,
           business_hours = ?,
           updated_at = ?
       WHERE pharmacy_id = ?`
    )
    .bind(
      JSON.stringify(products),
      nextOfferHeadline,
      nextBusinessHours,
      new Date().toISOString(),
      params.pharmacyId
    )
    .run();
  invalidatePharmacyCache();
}

export async function queryCompliantPharmacies(params: {
  district?: string;
  ageGroup?: AgeGroup;
  gender?: Gender;
}): Promise<PharmacyPartner[]> {
  const now = Date.now();
  let list: PharmacyPartner[];
  if (cachedPharmacies && cachedPharmacies.expiresAt > now) {
    list = cachedPharmacies.data;
  } else {
    const db = getCommerceDb();
    const { results } = await db
      .prepare(
        'SELECT * FROM pharmacies WHERE compliance_approved = 1 ORDER BY pharmacy_id ASC'
      )
      .all<PharmacyRow>();
    list = results.map(mapPharmacyRow);
    cachedPharmacies = { data: list, expiresAt: now + PHARMACY_CACHE_TTL_MS };
  }

  const normalizedDistrict = params.district?.trim();
  if (normalizedDistrict && normalizedDistrict !== '全部行政區') {
    const exact = list.filter((p) => p.district === normalizedDistrict);
    if (exact.length > 0) {
      list = exact;
    }
  }

  if (params.ageGroup) {
    list = [...list].sort((a, b) => {
      const aMatch = a.targetAgeGroups.includes(params.ageGroup!) ? 1 : 0;
      const bMatch = b.targetAgeGroups.includes(params.ageGroup!) ? 1 : 0;
      return bMatch - aMatch;
    });
  }

  // 移除原本未登入 GET 每次觸發 17 筆 D1 寫入之效能瓶頸，改為純讀取 + 30 秒快取
  return list;
}

export async function createPharmacyAttribution(
  pharmacyId: string,
  ownerUserId?: string
): Promise<ClaimedAttribution> {
  const db = getCommerceDb();
  const partnerRow = await db
    .prepare('SELECT * FROM pharmacies WHERE pharmacy_id = ?')
    .bind(pharmacyId)
    .first<PharmacyRow>();
  if (!partnerRow || partnerRow.compliance_approved !== 1) {
    throw new PharmacyNotFoundError();
  }

  const prefixMap: Record<string, string> = {
    'ph-daan-01': 'DAAN',
    'ph-daan-02': 'RENA',
    'ph-daan-03': 'DUNN',
    'ph-daan-04': 'ZHXO',
    'ph-xinyi-01': 'XINY',
    'ph-zz-01': 'ZZNM',
    'ph-zs-01': 'ZSJL',
    'ph-songshan-01': 'SSMS',
    'ph-songshan-02': 'SSBD',
    'ph-neihu-01': 'NHRG',
    'ph-neihu-02': 'NHDH',
    'ph-shilin-01': 'SLTM',
    'ph-beitou-01': 'BTSP',
    'ph-wanhua-01': 'WHLS',
    'ph-datong-01': 'DTSL',
    'ph-nangang-01': 'NGCY',
    'ph-wenshan-01': 'WSJM',
  };
  const prefix = prefixMap[pharmacyId] ?? 'CARE';
  const now = new Date();
  const claimedAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + 14 * 86400000).toISOString();
  const normalizedOwner =
    typeof ownerUserId === 'string' && ownerUserId.trim()
      ? ownerUserId.trim()
      : null;

  // 若已有未過期之有效優惠券，直接回傳同一張（冪等防護，配合 uq_coupon_owner_pharmacy_active）
  if (normalizedOwner) {
    const existingActive = await db
      .prepare(
        `SELECT * FROM coupon_attributions
         WHERE owner_user_id = ? AND pharmacy_id = ? AND status = 'ACTIVE'
           AND unixepoch(expires_at) >= unixepoch('now')
         LIMIT 1`
      )
      .bind(normalizedOwner, partnerRow.pharmacy_id)
      .first<AttributionRow>();
    if (existingActive) {
      return mapAttributionRow(existingActive);
    }
  }

  for (let attempt = 0; attempt < 20; attempt++) {
    const suffix = generateCouponSuffix(6);
    const couponCode = `CARE-${prefix}-${suffix}`;
    const attributionId = `attr-${crypto.randomUUID().slice(0, 12)}`;

    try {
      await db.batch([
        db
          .prepare(
            `INSERT INTO coupon_attributions (
              coupon_code, attribution_id, owner_user_id, pharmacy_id, pharmacy_name,
              offer_headline, claimed_at, expires_at, status, redeemed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', NULL)`
          )
          .bind(
            couponCode,
            attributionId,
            normalizedOwner,
            partnerRow.pharmacy_id,
            partnerRow.name,
            partnerRow.offer_headline,
            claimedAt,
            expiresAt
          ),
        db
          .prepare(
            'UPDATE pharmacies SET clicks = clicks + 1, updated_at = ? WHERE pharmacy_id = ?'
          )
          .bind(claimedAt, partnerRow.pharmacy_id),
      ]);

      return {
        attributionId,
        ...(normalizedOwner ? { ownerUserId: normalizedOwner } : {}),
        pharmacyId: partnerRow.pharmacy_id,
        pharmacyName: partnerRow.name,
        couponCode,
        offerHeadline: partnerRow.offer_headline,
        claimedAt,
        expiresAt,
        status: 'ACTIVE',
        redeemedAt: null,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        normalizedOwner &&
        msg.includes('owner_user_id') &&
        msg.includes('pharmacy_id')
      ) {
        const existingActive = await db
          .prepare(
            `SELECT * FROM coupon_attributions
             WHERE owner_user_id = ? AND pharmacy_id = ? AND status = 'ACTIVE'
             LIMIT 1`
          )
          .bind(normalizedOwner, partnerRow.pharmacy_id)
          .first<AttributionRow>();
        if (existingActive) return mapAttributionRow(existingActive);
      }
      if (msg.includes('UNIQUE') || msg.includes('PRIMARY KEY')) {
        continue;
      }
      throw err;
    }
  }

  throw new Error('優惠碼產生衝突次數過多，請稍後再試。');
}

export async function createPharmacyAttributionsBatch(
  pharmacyIds: string[],
  ownerUserId: string
): Promise<ClaimedAttribution[]> {
  const uniqueIds = [...new Set(pharmacyIds.map((id) => id.trim()).filter(Boolean))].slice(
    0,
    25
  );
  const results: ClaimedAttribution[] = [];
  for (const id of uniqueIds) {
    try {
      results.push(await createPharmacyAttribution(id, ownerUserId));
    } catch (err) {
      if (err instanceof PharmacyNotFoundError) continue;
      throw err;
    }
  }
  return results;
}

export async function redeemPharmacyCoupon(
  couponCode: string,
  pharmacyId?: string
): Promise<
  | { ok: true; attribution: ClaimedAttribution }
  | {
      ok: false;
      errorCode:
        | 'CODE_INVALID'
        | 'CODE_EXPIRED'
        | 'CODE_ALREADY_REDEEMED'
        | 'PHARMACY_MISMATCH';
      message: string;
    }
> {
  const db = getCommerceDb();
  const normalized = couponCode.trim().toUpperCase();
  const scopedPharmacyId =
    typeof pharmacyId === 'string' && pharmacyId.trim()
      ? pharmacyId.trim()
      : null;
  const nowIso = new Date().toISOString();

  // 原子批次交易：以 unixepoch() 精確比對到期時間，並在同一 D1 batch 內同步核銷狀態與真實 COUNT(*) 核銷數
  const [redeemResult] = await db.batch<AttributionRow>([
    db
      .prepare(
        `UPDATE coupon_attributions
         SET status = 'REDEEMED', redeemed_at = ?
         WHERE coupon_code = ?
           AND status = 'ACTIVE'
           AND (? IS NULL OR pharmacy_id = ?)
           AND unixepoch(expires_at) >= unixepoch('now')
         RETURNING *`
      )
      .bind(nowIso, normalized, scopedPharmacyId, scopedPharmacyId),
    db
      .prepare(
        `UPDATE pharmacies
         SET redemptions = (
           SELECT COUNT(*) FROM coupon_attributions
           WHERE pharmacy_id = pharmacies.pharmacy_id AND status = 'REDEEMED'
         ),
         updated_at = ?
         WHERE pharmacy_id = (
           SELECT pharmacy_id FROM coupon_attributions WHERE coupon_code = ? LIMIT 1
         )`
      )
      .bind(nowIso, normalized),
  ]);

  const redeemedRow = redeemResult?.results?.[0];
  if (redeemedRow) {
    return { ok: true, attribution: mapAttributionRow(redeemedRow) };
  }

  const existing = await db
    .prepare('SELECT * FROM coupon_attributions WHERE coupon_code = ?')
    .bind(normalized)
    .first<AttributionRow>();

  if (!existing) {
    return {
      ok: false,
      errorCode: 'CODE_INVALID',
      message: '查無此專屬優惠碼，請確認掃描條碼或輸入字元是否正確。',
    };
  }
  if (scopedPharmacyId && existing.pharmacy_id !== scopedPharmacyId) {
    return {
      ok: false,
      errorCode: 'PHARMACY_MISMATCH',
      message: '非本店優惠碼',
    };
  }
  if (existing.status === 'REDEEMED') {
    const redeemedAtLabel = existing.redeemed_at
      ? new Date(existing.redeemed_at).toLocaleString('zh-TW')
      : '先前';
    return {
      ok: false,
      errorCode: 'CODE_ALREADY_REDEEMED',
      message: `此優惠碼已於 ${redeemedAtLabel} 核銷完成，不可重複使用。`,
    };
  }
  if (new Date(existing.expires_at).getTime() < Date.now()) {
    if (existing.status !== 'EXPIRED') {
      await db
        .prepare(
          "UPDATE coupon_attributions SET status = 'EXPIRED' WHERE coupon_code = ? AND status = 'ACTIVE'"
        )
        .bind(normalized)
        .run();
    }
    return {
      ok: false,
      errorCode: 'CODE_EXPIRED',
      message: '此優惠碼已超過有效期限。',
    };
  }

  return {
    ok: false,
    errorCode: 'CODE_ALREADY_REDEEMED',
    message: '此優惠碼目前無法重複核銷，請重新整理確認狀態。',
  };
}

export async function getPharmacyAnalytics(pharmacyId?: string): Promise<{
  pharmacy: PharmacyPartner | null;
  metrics: PharmacyAnalyticsSummary[];
  recentAttributions: ClaimedAttribution[];
}> {
  const db = getCommerceDb();
  const scopedId = pharmacyId?.trim() || null;

  const pharmacyResult = scopedId
    ? await db
        .prepare('SELECT * FROM pharmacies WHERE pharmacy_id = ?')
        .bind(scopedId)
        .all<PharmacyRow>()
    : await db
        .prepare('SELECT * FROM pharmacies ORDER BY pharmacy_id ASC')
        .all<PharmacyRow>();

  const attributionResult = scopedId
    ? await db
        .prepare(
          'SELECT * FROM coupon_attributions WHERE pharmacy_id = ? ORDER BY claimed_at DESC'
        )
        .bind(scopedId)
        .all<AttributionRow>()
    : await db
        .prepare('SELECT * FROM coupon_attributions ORDER BY claimed_at DESC')
        .all<AttributionRow>();

  const metrics: PharmacyAnalyticsSummary[] = pharmacyResult.results.map((row) => {
    const impressions = row.impressions;
    const clicksAndClaims = row.clicks;
    const redemptions = row.redemptions;
    const conversionRatePercent =
      clicksAndClaims > 0
        ? Math.round((redemptions / clicksAndClaims) * 1000) / 10
        : 0;

    return {
      pharmacyId: row.pharmacy_id,
      pharmacyName: row.name,
      impressions,
      clicksAndClaims,
      redemptions,
      conversionRatePercent,
    };
  });

  const pharmacy =
    scopedId && pharmacyResult.results[0]
      ? mapPharmacyRow(pharmacyResult.results[0])
      : null;

  return {
    pharmacy,
    metrics,
    recentAttributions: attributionResult.results.map(mapAttributionRow),
  };
}
