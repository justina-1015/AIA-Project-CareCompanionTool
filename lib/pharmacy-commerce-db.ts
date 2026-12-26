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
 * 此模組代表獨立的「General Profile & Commerce/Ad DB」，
 * 僅保存 2 間合作示範藥局資訊、經《藥事法》合規審核之非處方用品、
 * 去識別化導流事件與優惠碼核銷帳務。
 * 絕對禁止接觸任何 Sensitive Health DB（病史、過敏、病歷、慢箋藥品內容）。
 */

function createInitialPartnerPharmacies(): PharmacyPartner[] {
  return [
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
}

interface CommerceState {
  pharmacies: PharmacyPartner[];
  attributions: Map<string, ClaimedAttribution>;
  impressions: Map<string, number>;
  clicks: Map<string, number>;
  redemptions: Map<string, number>;
}

const globalForCommerce = globalThis as unknown as {
  __careCompanionCommerceV14?: CommerceState;
};

function getCommerceState(): CommerceState {
  if (!globalForCommerce.__careCompanionCommerceV14) {
    const impressions = new Map<string, number>([
      ['ph-daan-01', 186],
      ['ph-daan-02', 142],
    ]);
    const clicks = new Map<string, number>([
      ['ph-daan-01', 22],
      ['ph-daan-02', 17],
    ]);
    const redemptions = new Map<string, number>([
      ['ph-daan-01', 8],
      ['ph-daan-02', 5],
    ]);

    const attributions = new Map<string, ClaimedAttribution>();
    attributions.set('CARE-DAAN-8821', {
      attributionId: 'attr-seed-001',
      ownerUserId: 'cg-yating',
      pharmacyId: 'ph-daan-01',
      pharmacyName: '安康鄰里社區藥局（大安仁愛店）',
      couponCode: 'CARE-DAAN-8821',
      offerHeadline: '大字體分藥盒折價 50 元',
      claimedAt: new Date(Date.now() - 3 * 3600000).toISOString(),
      expiresAt: new Date(Date.now() + 14 * 86400000).toISOString(),
      status: 'ACTIVE',
      redeemedAt: null,
    });
    attributions.set('CARE-DAAN-6108', {
      attributionId: 'attr-seed-hist-001',
      ownerUserId: 'cg-yating',
      pharmacyId: 'ph-daan-01',
      pharmacyName: '安康鄰里社區藥局（大安仁愛店）',
      couponCode: 'CARE-DAAN-6108',
      offerHeadline: '長者防滑室內拖折價 60 元',
      claimedAt: new Date(Date.now() - 48 * 3600000).toISOString(),
      expiresAt: new Date(Date.now() + 12 * 86400000).toISOString(),
      status: 'REDEEMED',
      redeemedAt: new Date(Date.now() - 20 * 3600000).toISOString(),
    });
    attributions.set('CARE-RENA-5201', {
      attributionId: 'attr-seed-002',
      pharmacyId: 'ph-daan-02',
      pharmacyName: '仁愛康健社區藥局（大安信義店）',
      couponCode: 'CARE-RENA-5201',
      offerHeadline: '浴室防滑墊折價 80 元',
      claimedAt: new Date(Date.now() - 12 * 3600000).toISOString(),
      expiresAt: new Date(Date.now() + 14 * 86400000).toISOString(),
      status: 'ACTIVE',
      redeemedAt: null,
    });

    globalForCommerce.__careCompanionCommerceV14 = {
      pharmacies: createInitialPartnerPharmacies(),
      attributions,
      impressions,
      clicks,
      redemptions,
    };
  }
  return globalForCommerce.__careCompanionCommerceV14;
}

export function getAllPartnerPharmacies(): PharmacyPartner[] {
  return getCommerceState().pharmacies;
}

export function getPharmacyById(pharmacyId: string): PharmacyPartner | undefined {
  return getCommerceState().pharmacies.find((p) => p.pharmacyId === pharmacyId);
}

/**
 * 藥局端於知識庫上架最新合規非處方用品或優惠資訊時，
 * 即時同步更新合作藥局推薦卡片，確保消費者端卡片與 RAG 問答保持一致。
 */
export function syncUploadedItemToPharmacyCard(params: {
  pharmacyId: string;
  productTitle?: string;
  priceNote?: string;
  productCategory?: NonRxProduct['category'];
  newOfferHeadline?: string;
  newBusinessHours?: string;
}): void {
  const state = getCommerceState();
  const partner = state.pharmacies.find((p) => p.pharmacyId === params.pharmacyId);
  if (!partner) return;

  if (params.productTitle) {
    const newProduct: NonRxProduct = {
      productId: `prod-new-${Date.now()}`,
      title: `【新上架】${params.productTitle}`,
      category: params.productCategory ?? 'HOME_HEALTH',
      priceNote: params.priceNote?.trim() || '門市最新推薦',
      isPrescriptionDrug: false,
    };
    partner.promotedNonRxProducts = [
      newProduct,
      ...partner.promotedNonRxProducts.slice(0, 4),
    ];
  }

  if (params.newOfferHeadline) {
    partner.offerHeadline = params.newOfferHeadline;
  }

  if (params.newBusinessHours) {
    partner.businessHours = params.newBusinessHours;
  }
}

export function queryCompliantPharmacies(params: {
  district?: string;
  ageGroup?: AgeGroup;
  gender?: Gender;
}): PharmacyPartner[] {
  const state = getCommerceState();
  const normalizedDistrict = params.district?.trim();

  let list = state.pharmacies.filter((p) => p.complianceApproved);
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

  // Record de-identified impressions
  for (const p of list) {
    state.impressions.set(p.pharmacyId, (state.impressions.get(p.pharmacyId) ?? 0) + 1);
  }

  return list;
}

export function createPharmacyAttribution(pharmacyId: string): ClaimedAttribution {
  const state = getCommerceState();
  const partner = state.pharmacies.find((p) => p.pharmacyId === pharmacyId);
  if (!partner) {
    throw new Error('找不到指定的合作藥局');
  }

  const prefix = pharmacyId === 'ph-daan-01' ? 'DAAN' : 'RENA';
  let randomDigits = Math.floor(1000 + Math.random() * 9000);
  let couponCode = `CARE-${prefix}-${randomDigits}`;
  let attempts = 0;
  while (state.attributions.has(couponCode) && attempts < 20) {
    randomDigits = Math.floor(1000 + Math.random() * 9000);
    couponCode = `CARE-${prefix}-${randomDigits}`;
    attempts += 1;
  }
  const now = new Date();
  const expires = new Date(now.getTime() + 14 * 86400000);

  const attribution: ClaimedAttribution = {
    attributionId: `attr-${Date.now()}-${randomDigits}`,
    pharmacyId: partner.pharmacyId,
    pharmacyName: partner.name,
    couponCode,
    offerHeadline: partner.offerHeadline,
    claimedAt: now.toISOString(),
    expiresAt: expires.toISOString(),
    status: 'ACTIVE',
    redeemedAt: null,
  };

  state.attributions.set(couponCode, attribution);
  state.clicks.set(pharmacyId, (state.clicks.get(pharmacyId) ?? 0) + 1);
  return attribution;
}

export function redeemPharmacyCoupon(
  couponCode: string,
  pharmacyId?: string
):
  | { ok: true; attribution: ClaimedAttribution }
  | {
      ok: false;
      errorCode:
        | 'CODE_INVALID'
        | 'CODE_EXPIRED'
        | 'CODE_ALREADY_REDEEMED'
        | 'PHARMACY_MISMATCH';
      message: string;
    } {
  const state = getCommerceState();
  const normalized = couponCode.trim().toUpperCase();
  const record = state.attributions.get(normalized);

  if (!record) {
    return {
      ok: false,
      errorCode: 'CODE_INVALID',
      message: '查無此專屬優惠碼，請確認掃描條碼或輸入字元是否正確。',
    };
  }
  if (pharmacyId && record.pharmacyId !== pharmacyId) {
    return {
      ok: false,
      errorCode: 'PHARMACY_MISMATCH',
      message: '非本店優惠碼',
    };
  }
  if (record.status === 'REDEEMED') {
    return {
      ok: false,
      errorCode: 'CODE_ALREADY_REDEEMED',
      message: `此優惠碼已於 ${new Date(record.redeemedAt!).toLocaleString('zh-TW')} 核銷完成，不可重複使用。`,
    };
  }
  if (new Date(record.expiresAt).getTime() < Date.now()) {
    record.status = 'EXPIRED';
    return {
      ok: false,
      errorCode: 'CODE_EXPIRED',
      message: '此優惠碼已超過有效期限。',
    };
  }

  record.status = 'REDEEMED';
  record.redeemedAt = new Date().toISOString();
  state.redemptions.set(
    record.pharmacyId,
    (state.redemptions.get(record.pharmacyId) ?? 0) + 1
  );

  return { ok: true, attribution: record };
}

export function getPharmacyAnalytics(pharmacyId?: string): {
  pharmacy: PharmacyPartner | null;
  metrics: PharmacyAnalyticsSummary[];
  recentAttributions: ClaimedAttribution[];
} {
  const state = getCommerceState();
  const scopedPharmacies = pharmacyId
    ? state.pharmacies.filter((p) => p.pharmacyId === pharmacyId)
    : state.pharmacies;

  const metrics: PharmacyAnalyticsSummary[] = scopedPharmacies.map((p) => {
    const impressions = state.impressions.get(p.pharmacyId) ?? 0;
    const clicksAndClaims = state.clicks.get(p.pharmacyId) ?? 0;
    const redemptions = state.redemptions.get(p.pharmacyId) ?? 0;
    const conversionRatePercent =
      clicksAndClaims > 0
        ? Math.round((redemptions / clicksAndClaims) * 1000) / 10
        : 0;
    return {
      pharmacyId: p.pharmacyId,
      pharmacyName: p.name,
      impressions,
      clicksAndClaims,
      redemptions,
      conversionRatePercent,
    };
  });

  const allAttributions = Array.from(state.attributions.values());
  const scopedAttributions = pharmacyId
    ? allAttributions.filter((a) => a.pharmacyId === pharmacyId)
    : allAttributions;

  return {
    pharmacy: pharmacyId
      ? state.pharmacies.find((p) => p.pharmacyId === pharmacyId) ?? null
      : null,
    metrics,
    recentAttributions: scopedAttributions.sort(
      (a, b) => new Date(b.claimedAt).getTime() - new Date(a.claimedAt).getTime()
    ),
  };
}
