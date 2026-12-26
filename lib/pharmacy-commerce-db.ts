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
    {
      pharmacyId: 'ph-daan-03',
      name: '敦南樂齡健康藥局（大安科技店）',
      district: '台北市大安區',
      address: '台北市大安區和平東路二段 118 巷 52 號 1 樓',
      businessHours: '週一至週日 08:30 – 21:00',
      phone: '02-2736-3318',
      imageUrl: '/images/pharmacy_elder_mobility_aids.jpg',
      adDisclosureLabel: '合作推薦',
      services: ['CHRONIC_RX_RESERVATION', 'ACCESSIBLE_ENTRANCE', 'ELDER_CARE_SUPPLIES'],
      targetAgeGroups: ['SENIOR_65_PLUS', 'ADULT_18_64'],
      complianceApproved: true,
      offerHeadline: '透氣護腰與行動輔具折價 120 元',
      mapCoords: { x: 42, y: 68, landmark: '科技大樓站步行 4 分鐘' },
      promotedNonRxProducts: [
        { productId: 'prod-brace-01', title: '透氣減壓護腰帶（銀髮族日常支撐款）', category: 'ELDER_CARE', priceNote: '折價 120 元', isPrescriptionDrug: false },
        { productId: 'prod-cane-01', title: '鋁合金四腳防滑拐杖（可調高度）', category: 'ELDER_CARE', priceNote: '折價 100 元', isPrescriptionDrug: false },
      ],
    },
    {
      pharmacyId: 'ph-daan-04',
      name: '忠孝長青社區藥局（東區敦化店）',
      district: '台北市大安區',
      address: '台北市大安區忠孝東路四段 181 巷 24 號',
      businessHours: '週一至週六 09:00 – 22:00',
      phone: '02-2771-9045',
      imageUrl: '/images/pharmacy_zhongxiao_storefront.jpg',
      adDisclosureLabel: '合作推薦',
      services: ['CHRONIC_RX_RESERVATION', 'ELDER_CARE_SUPPLIES'],
      targetAgeGroups: ['SENIOR_65_PLUS', 'ADULT_18_64', 'CHILD_0_12'],
      complianceApproved: true,
      offerHeadline: '電子血壓計折價 150 元',
      mapCoords: { x: 58, y: 36, landmark: '忠孝敦化站 2 號出口旁' },
      promotedNonRxProducts: [
        { productId: 'prod-bp-03', title: '大螢幕背光電子血壓計（含語音播報）', category: 'HOME_HEALTH', priceNote: '憑券折價 150 元', isPrescriptionDrug: false },
        { productId: 'prod-temp-01', title: '非接觸紅外線額溫槍（家庭常備）', category: 'HOME_HEALTH', priceNote: '憑券折價 80 元', isPrescriptionDrug: false },
      ],
    },
    {
      pharmacyId: 'ph-xinyi-01',
      name: '松德安心藥局（信義松德店）',
      district: '台北市信義區',
      address: '台北市信義區松德路 128 號 1 樓',
      businessHours: '每日 09:00 – 21:30',
      phone: '02-2727-6180',
      imageUrl: '/images/pharmacy_xinyi_family.jpg',
      adDisclosureLabel: '合作推薦',
      services: ['CHRONIC_RX_RESERVATION', 'ACCESSIBLE_ENTRANCE', 'ELDER_CARE_SUPPLIES', 'FAMILY_CHILD_FRIENDLY'],
      targetAgeGroups: ['SENIOR_65_PLUS', 'ADULT_18_64', 'CHILD_0_12'],
      complianceApproved: true,
      offerHeadline: '居家防滑條貼組折價 60 元',
      mapCoords: { x: 78, y: 50, landmark: '松德公園旁' },
      promotedNonRxProducts: [
        { productId: 'prod-strip-01', title: '浴室透明止滑貼組（12 入）', category: 'ELDER_CARE', priceNote: '憑券折價 60 元', isPrescriptionDrug: false },
        { productId: 'prod-skin-01', title: '無香精溫和乳霜（長輩乾癢保濕）', category: 'ELDER_CARE', priceNote: '憑券折價 50 元', isPrescriptionDrug: false },
      ],
    },
    {
      pharmacyId: 'ph-zz-01',
      name: '南門仁和健保藥局（中正紀念堂店）',
      district: '台北市中正區',
      address: '台北市中正區南昌路一段 48 號',
      businessHours: '週一至週六 08:00 – 21:00',
      phone: '02-2392-5520',
      imageUrl: '/images/pharmacy_zhongzheng_rehab.jpg',
      adDisclosureLabel: '合作推薦',
      services: ['CHRONIC_RX_RESERVATION', 'ACCESSIBLE_ENTRANCE', 'ELDER_CARE_SUPPLIES'],
      targetAgeGroups: ['SENIOR_65_PLUS', 'ADULT_18_64'],
      complianceApproved: true,
      offerHeadline: '折疊拐杖與防滑腳墊折價 100 元',
      mapCoords: { x: 24, y: 54, landmark: '中正紀念堂站 2 號出口' },
      promotedNonRxProducts: [
        { productId: 'prod-foldcane-01', title: '輕量折疊伸縮手杖（附收納袋）', category: 'ELDER_CARE', priceNote: '憑券折價 100 元', isPrescriptionDrug: false },
      ],
    },
    {
      pharmacyId: 'ph-zs-01',
      name: '松江好鄰居藥局（中山南京店）',
      district: '台北市中山區',
      address: '台北市中山區南京東路二段 116 號 1 樓',
      businessHours: '週一至週日 09:00 – 22:00',
      phone: '02-2541-7290',
      imageUrl: '/images/pharmacy_zhongshan_corner.jpg',
      adDisclosureLabel: '合作推薦',
      services: ['CHRONIC_RX_RESERVATION', 'ELDER_CARE_SUPPLIES', 'FAMILY_CHILD_FRIENDLY'],
      targetAgeGroups: ['SENIOR_65_PLUS', 'ADULT_18_64', 'CHILD_0_12'],
      complianceApproved: true,
      offerHeadline: '週份分藥盒與溫感舒緩貼組折價 70 元',
      mapCoords: { x: 44, y: 24, landmark: '松江南京站 1 號出口' },
      promotedNonRxProducts: [
        { productId: 'prod-pill-09', title: '七日早晚磁吸防潑水分藥盒', category: 'ELDER_CARE', priceNote: '憑券折價 70 元', isPrescriptionDrug: false },
      ],
    },
    {
      pharmacyId: 'ph-songshan-01',
      name: '民生幸福社區藥局（松山民生店）',
      district: '台北市松山區',
      address: '台北市松山區民生東路四段 80 巷 12 號 1 樓',
      businessHours: '週一至週日 08:30 – 21:30',
      phone: '02-2715-6620',
      imageUrl: '/images/pharmacy_songshan_minsheng.jpg',
      adDisclosureLabel: '合作推薦',
      services: ['CHRONIC_RX_RESERVATION', 'ACCESSIBLE_ENTRANCE', 'ELDER_CARE_SUPPLIES', 'FAMILY_CHILD_FRIENDLY'],
      targetAgeGroups: ['SENIOR_65_PLUS', 'ADULT_18_64', 'CHILD_0_12'],
      complianceApproved: true,
      offerHeadline: '防滑室內襪與溫熱敷墊折價 80 元',
      mapCoords: { x: 65, y: 28, landmark: '民生社區圓環步行 3 分鐘' },
      promotedNonRxProducts: [
        { productId: 'prod-sock-01', title: '銀髮加厚止滑棉襪（3雙組）', category: 'ELDER_CARE', priceNote: '憑券折價 80 元', isPrescriptionDrug: false },
      ],
    },
    {
      pharmacyId: 'ph-songshan-02',
      name: '八德康平健保藥局（松山饒河店）',
      district: '台北市松山區',
      address: '台北市松山區八德路四段 618 號 1 樓',
      businessHours: '週一至週六 09:00 – 22:00',
      phone: '02-2763-4188',
      imageUrl: '/images/pharmacy_songshan_bade.jpg',
      adDisclosureLabel: '合作推薦',
      services: ['CHRONIC_RX_RESERVATION', 'ACCESSIBLE_ENTRANCE', 'ELDER_CARE_SUPPLIES'],
      targetAgeGroups: ['SENIOR_65_PLUS', 'ADULT_18_64'],
      complianceApproved: true,
      offerHeadline: '血氧機與額溫槍組合折價 150 元',
      mapCoords: { x: 74, y: 36, landmark: '松山站 5 號出口步行 4 分鐘' },
      promotedNonRxProducts: [
        { productId: 'prod-oximeter-01', title: '大螢幕指夾式血氧濃度計（居家監測）', category: 'HOME_HEALTH', priceNote: '憑券折價 150 元', isPrescriptionDrug: false },
      ],
    },
    {
      pharmacyId: 'ph-neihu-01',
      name: '瑞光樂活社區藥局（內湖港墘店）',
      district: '台北市內湖區',
      address: '台北市內湖區內湖路一段 591 巷 16 號 1 樓',
      businessHours: '週一至週日 09:00 – 21:30',
      phone: '02-2658-3092',
      imageUrl: '/images/pharmacy_neihu_ruiguang.jpg',
      adDisclosureLabel: '合作推薦',
      services: ['CHRONIC_RX_RESERVATION', 'ACCESSIBLE_ENTRANCE', 'ELDER_CARE_SUPPLIES'],
      targetAgeGroups: ['ADULT_18_64', 'SENIOR_65_PLUS'],
      complianceApproved: true,
      offerHeadline: '人體工學護腕與護膝折價 100 元',
      mapCoords: { x: 80, y: 18, landmark: '港墘站 1 號出口旁' },
      promotedNonRxProducts: [
        { productId: 'prod-wrist-01', title: '透氣固定式辦公護腕（左右通用）', category: 'HOME_HEALTH', priceNote: '憑券折價 100 元', isPrescriptionDrug: false },
      ],
    },
    {
      pharmacyId: 'ph-neihu-02',
      name: '東湖安心健保藥局（內湖康寧店）',
      district: '台北市內湖區',
      address: '台北市內湖區康寧路三段 189 巷 22 號',
      businessHours: '每日 08:30 – 21:00',
      phone: '02-2631-7750',
      imageUrl: '/images/pharmacy_neihu_donghu.jpg',
      adDisclosureLabel: '合作推薦',
      services: ['CHRONIC_RX_RESERVATION', 'FAMILY_CHILD_FRIENDLY', 'ELDER_CARE_SUPPLIES'],
      targetAgeGroups: ['CHILD_0_12', 'ADULT_18_64', 'SENIOR_65_PLUS'],
      complianceApproved: true,
      offerHeadline: '兒童防蚊貼與電子耳溫槍套折價 60 元',
      mapCoords: { x: 90, y: 24, landmark: '東湖站 3 號出口步行 5 分鐘' },
      promotedNonRxProducts: [
        { productId: 'prod-patch-child-01', title: '草本兒童溫和防蚊貼（24片）', category: 'FAMILY_CHILD', priceNote: '憑券折價 60 元', isPrescriptionDrug: false },
      ],
    },
    {
      pharmacyId: 'ph-shilin-01',
      name: '天母和風社區藥局（士林忠誠店）',
      district: '台北市士林區',
      address: '台北市士林區忠誠路二段 54 號 1 樓',
      businessHours: '週一至週日 09:00 – 21:30',
      phone: '02-2834-5210',
      imageUrl: '/images/pharmacy_shilin_tianmu.jpg',
      adDisclosureLabel: '合作推薦',
      services: ['CHRONIC_RX_RESERVATION', 'ACCESSIBLE_ENTRANCE', 'ELDER_CARE_SUPPLIES', 'FAMILY_CHILD_FRIENDLY'],
      targetAgeGroups: ['SENIOR_65_PLUS', 'CHILD_0_12', 'ADULT_18_64'],
      complianceApproved: true,
      offerHeadline: '溫和潔膚乳霜與防滑浴室扶手折價 120 元',
      mapCoords: { x: 36, y: 12, landmark: '蘭雅公園正對面' },
      promotedNonRxProducts: [
        { productId: 'prod-grab-01', title: '免鑽孔強力吸盤浴室防滑扶手', category: 'ELDER_CARE', priceNote: '憑券折價 120 元', isPrescriptionDrug: false },
      ],
    },
    {
      pharmacyId: 'ph-beitou-01',
      name: '石牌仁心健保藥局（北投榮總店）',
      district: '台北市北投區',
      address: '台北市北投區石牌路二段 97 巷 15 號',
      businessHours: '週一至週六 08:00 – 21:30',
      phone: '02-2820-6933',
      imageUrl: '/images/pharmacy_beitou_shipai.jpg',
      adDisclosureLabel: '合作推薦',
      services: ['CHRONIC_RX_RESERVATION', 'ACCESSIBLE_ENTRANCE', 'ELDER_CARE_SUPPLIES'],
      targetAgeGroups: ['SENIOR_65_PLUS', 'ADULT_18_64'],
      complianceApproved: true,
      offerHeadline: '銀髮行動手杖與居家血壓計折價 130 元',
      mapCoords: { x: 28, y: 8, landmark: '石牌站 1 號出口步行 6 分鐘' },
      promotedNonRxProducts: [
        { productId: 'prod-cane-bt-01', title: '可調式防滑避震健走手杖', category: 'ELDER_CARE', priceNote: '憑券折價 130 元', isPrescriptionDrug: false },
      ],
    },
    {
      pharmacyId: 'ph-wanhua-01',
      name: '龍山護康社區藥局（萬華廣州店）',
      district: '台北市萬華區',
      address: '台北市萬華區廣州街 182 號 1 樓',
      businessHours: '週一至週日 08:00 – 21:00',
      phone: '02-2308-4461',
      imageUrl: '/images/pharmacy_wanhua_longshan.jpg',
      adDisclosureLabel: '合作推薦',
      services: ['CHRONIC_RX_RESERVATION', 'ACCESSIBLE_ENTRANCE', 'ELDER_CARE_SUPPLIES'],
      targetAgeGroups: ['SENIOR_65_PLUS', 'ADULT_18_64'],
      complianceApproved: true,
      offerHeadline: '草本舒緩貼布與放大字分藥盒折價 60 元',
      mapCoords: { x: 18, y: 58, landmark: '龍山寺站 1 號出口步行 3 分鐘' },
      promotedNonRxProducts: [
        { productId: 'prod-patch-wh-01', title: '草本涼感肩頸舒緩貼布（非處方，12片）', category: 'HOME_HEALTH', priceNote: '憑券折價 60 元', isPrescriptionDrug: false },
      ],
    },
    {
      pharmacyId: 'ph-datong-01',
      name: '雙連日安健保藥局（大同民生店）',
      district: '台北市大同區',
      address: '台北市大同區民生西路 198 號 1 樓',
      businessHours: '週一至週六 08:30 – 21:30',
      phone: '02-2557-3312',
      imageUrl: '/images/pharmacy_datong_shuanglian.jpg',
      adDisclosureLabel: '合作推薦',
      services: ['CHRONIC_RX_RESERVATION', 'ACCESSIBLE_ENTRANCE', 'ELDER_CARE_SUPPLIES'],
      targetAgeGroups: ['SENIOR_65_PLUS', 'ADULT_18_64'],
      complianceApproved: true,
      offerHeadline: '防溢漏吸管水杯與防滑餐墊折價 70 元',
      mapCoords: { x: 24, y: 28, landmark: '雙連站 2 號出口步行 4 分鐘' },
      promotedNonRxProducts: [
        { productId: 'prod-cup-dt-01', title: '防溢漏雙耳長輩護口飲水杯', category: 'ELDER_CARE', priceNote: '憑券折價 70 元', isPrescriptionDrug: false },
      ],
    },
    {
      pharmacyId: 'ph-nangang-01',
      name: '南港春陽社區藥局（南港軟體店）',
      district: '台北市南港區',
      address: '台北市南港區三重路 46 號 1 樓',
      businessHours: '週一至週六 09:00 – 21:30',
      phone: '02-2655-8129',
      imageUrl: '/images/pharmacy_nangang_software.jpg',
      adDisclosureLabel: '合作推薦',
      services: ['CHRONIC_RX_RESERVATION', 'ACCESSIBLE_ENTRANCE', 'ELDER_CARE_SUPPLIES', 'FAMILY_CHILD_FRIENDLY'],
      targetAgeGroups: ['ADULT_18_64', 'CHILD_0_12', 'SENIOR_65_PLUS'],
      complianceApproved: true,
      offerHeadline: '居家急救包與護眼蒸氣眼罩折價 80 元',
      mapCoords: { x: 92, y: 38, landmark: '南港軟體園區站 2 號出口' },
      promotedNonRxProducts: [
        { productId: 'prod-firstaid-01', title: '家庭常備輕量急救箱（18件組）', category: 'HOME_HEALTH', priceNote: '憑券折價 80 元', isPrescriptionDrug: false },
      ],
    },
    {
      pharmacyId: 'ph-wenshan-01',
      name: '景美家安健保藥局（文山景中店）',
      district: '台北市文山區',
      address: '台北市文山區景中街 30 巷 8 號 1 樓',
      businessHours: '週一至週日 08:30 – 21:00',
      phone: '02-2932-5584',
      imageUrl: '/images/pharmacy_wenshan_jingmei.jpg',
      adDisclosureLabel: '合作推薦',
      services: ['CHRONIC_RX_RESERVATION', 'ACCESSIBLE_ENTRANCE', 'ELDER_CARE_SUPPLIES', 'FAMILY_CHILD_FRIENDLY'],
      targetAgeGroups: ['SENIOR_65_PLUS', 'CHILD_0_12', 'ADULT_18_64'],
      complianceApproved: true,
      offerHeadline: '床邊防滑踏墊與夜間感應燈折價 90 元',
      mapCoords: { x: 46, y: 86, landmark: '景美站 2 號出口步行 3 分鐘' },
      promotedNonRxProducts: [
        { productId: 'prod-rug-ws-01', title: '銀髮臥室防絆防滑床邊墊', category: 'ELDER_CARE', priceNote: '憑券折價 90 元', isPrescriptionDrug: false },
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
