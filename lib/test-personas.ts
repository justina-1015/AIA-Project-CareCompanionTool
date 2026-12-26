import type {
  AppTab,
  ClinicSubTab,
  PortalRole,
  PrescriptionsSubTab,
} from './types';

export type VerificationModuleKey =
  | 'GLOBAL_DATE_AND_MODE'
  | 'CAREE_CREATE_AND_LINK'
  | 'HOME_CALENDAR_AND_TRIGRID'
  | 'DAILY_RECORDS_ZH_TW_STT'
  | 'CLINIC_CALENDAR_AND_FLOW'
  | 'ACTIVITY_SCOPED_TIMELINE'
  | 'RX_CALENDAR_MAP_AND_MULTI_BIND'
  | 'COUPON_DEDUP_AND_VOUCHERS'
  | 'OFFLINE_QUEUE_SYNC'
  | 'PHARMACY_PARTNER_ISOLATION';

export interface VerificationItem {
  itemId: string;
  moduleKey: VerificationModuleKey;
  targetTab?: AppTab;
  targetClinicSubTab?: ClinicSubTab;
  targetPrescriptionsSubTab?: PrescriptionsSubTab;
  actionStep: string;
  successCriteria: string;
}

export interface TestPersona {
  personaId: string;
  code: string;
  name: string;
  age: number;
  roleTitle: string;
  portalRole: PortalRole;
  isCustomUser?: boolean;
  advancedKitApplied?: boolean;
  linkedPharmacyId?: string;
  scenarioCategory: string;
  scenarioSummary: string;
  verificationSteps: string[];
  verificationItems: VerificationItem[];
  linkedUserId: string;
  familyId: string;
  visibleCareeIds: string[];
  defaultCareeId: string;
  defaultTab: AppTab;
  defaultClinicSubTab?: ClinicSubTab;
  defaultPrescriptionsSubTab?: PrescriptionsSubTab;
  defaultElderMode: boolean;
  defaultOfflineMode: boolean;
}

/**
 * 任何「新增自訂驗證使用者」自動配發的精簡端到端驗收清單，
 * 對應最新 4 分頁核心閉環：首頁排程 → 國台語日常紀錄 → 家人動態同步 → 藥局領藥與優惠核銷。
 */
export const NEW_USER_UNIVERSAL_VERIFICATION_ITEMS: VerificationItem[] = [
  {
    itemId: 'custom-v-01',
    moduleKey: 'CAREE_CREATE_AND_LINK',
    targetTab: 'home',
    actionStep:
      '點頂部「正在照護」選單 →「＋新增／串連家人或本人檔案」，測試建立本人或未成年兒童檔案',
    successCriteria:
      '本人檔案直接生效免送審；未成年兒童未勾選法定代理人同意時應明確阻斷',
  },
  {
    itemId: 'custom-v-02',
    moduleKey: 'DAILY_RECORDS_ZH_TW_STT',
    targetTab: 'records',
    actionStep:
      '切至底部「日常紀錄」，測試國台語語音／文字記錄日常感受並切換檢視「家人共同紀錄」',
    successCriteria:
      '紀錄完成後立即同步顯示於「家人共同紀錄」與「家人動態」，且非問答機器人防誤存提醒正常運作',
  },
  {
    itemId: 'custom-v-03',
    moduleKey: 'CLINIC_CALENDAR_AND_FLOW',
    targetTab: 'home',
    actionStep:
      '點擊首頁焦點看診卡「紀錄看診結果與分享」，測試陪診錄音、AI 整理重點與一鍵發布給家人',
    successCriteria:
      '發布後自動寫入家人動態並鎖定禁止取消此診',
  },
  {
    itemId: 'custom-v-04',
    moduleKey: 'ACTIVITY_SCOPED_TIMELINE',
    targetTab: 'activity',
    actionStep:
      '切換至底部「家人動態」，確認未讀徽章與最新分享紀錄並點擊卡片直達詳情',
    successCriteria:
      '依頂部照護對象即時過濾動態，點擊卡片精準導向對應紀錄或門診摘要',
  },
  {
    itemId: 'custom-v-05',
    moduleKey: 'COUPON_DEDUP_AND_VOUCHERS',
    targetTab: 'prescriptions',
    targetPrescriptionsSubTab: 'pharmacies',
    actionStep:
      '於底部「藥局與優惠」領取安康鄰里社區藥局優惠券，再切換至「角色 05 秀秀藥師」測試掃碼核銷',
    successCriteria:
      '每間藥局限領 1 張且可切換 QR/條碼；合作藥局後台核銷成功並拒絕跨店代碼',
  },
];

/**
 * 行動劇《好家在！豪門陪病風雲》5 組專屬劇本驗證角色（4 位林家成員 ＋ 1 位合作藥師）
 */
export const TEST_PERSONAS: TestPersona[] = [
  {
    personaId: 'persona-01',
    code: '角色 01',
    name: '林雅婷',
    age: 42,
    roleTitle: '主照顧者｜大女兒',
    portalRole: 'FAMILY',
    scenarioCategory: '主照顧者總管：管理林阿嬤檔案、查看家人動態與 AI 看診摘要',
    scenarioSummary:
      '預設登入角色。負責統籌 71 歲母親「林阿嬤」的健康檔案、追蹤家人共同紀錄、查看 AI 看診摘要與慢箋領藥進度。',
    verificationSteps: [
      '於首頁檢視林阿嬤的今日門診、當期慢箋領藥進度與「語音記日常」快速入口',
      '點開已完成的台大醫院心臟內科歷史摘要，確認已發布狀態會鎖定禁止取消',
      '切至「家人動態」檢視陳美玲今日中午領藥與林志豪今日陪診排程通知',
    ],
    verificationItems: [
      {
        itemId: 'p01-1',
        moduleKey: 'HOME_CALENDAR_AND_TRIGRID',
        targetTab: 'home',
        actionStep:
          '於首頁展開林阿嬤 3 次慢箋期程，確認第 1 次已由陳美玲完成領藥、第 2 次為可領藥',
        successCriteria:
          '第 1 次顯示陳美玲今日中午已領藥；第 2 次可測試標記已領藥與 409 防重複警告',
      },
      {
        itemId: 'p01-2',
        moduleKey: 'ACTIVITY_SCOPED_TIMELINE',
        targetTab: 'activity',
        actionStep: '切至底部「家人動態」查看最新領藥與陪診通知，點擊前往詳情',
        successCriteria: '未讀通知即時同步且點擊可精準跳轉至對應門診或日常紀錄',
      },
    ],
    linkedUserId: 'cg-yating',
    familyId: 'fam-lin-001',
    visibleCareeIds: ['caree-grandma'],
    defaultCareeId: 'caree-grandma',
    defaultTab: 'home',
    defaultElderMode: false,
    defaultOfflineMode: false,
  },
  {
    personaId: 'persona-02',
    code: '角色 02',
    name: '林志豪',
    age: 38,
    roleTitle: '共同照顧者｜二兒子',
    portalRole: 'FAMILY',
    scenarioCategory: '本次陪診人：看診過敏警示、陪診錄音、AI 整理與慢箋領藥',
    scenarioSummary:
      '今日陪同林阿嬤赴台大醫院心臟內科看診，可展示盤尼西林紅色過敏警示、陪診錄音與 AI 整理重點；帳號內已預設領取安康鄰里社區藥局「大字體分藥盒折價 50 元」優惠券（CARE-DAAN-8821）。',
    verificationSteps: [
      '於首頁點擊今日台大醫院心臟內科卡片，檢視盤尼西林紅色過敏警示並操作陪診錄音與 AI 整理',
      '於首頁當期慢箋卡測試第 2 次「標記已領藥」與 409 Conflict 防重複領藥警告',
      '切至「藥局與優惠 → 已存優惠券」出示 CARE-DAAN-8821（大字體分藥盒折價 50 元）供秀秀藥師核銷',
    ],
    verificationItems: [
      {
        itemId: 'p02-1',
        moduleKey: 'CLINIC_CALENDAR_AND_FLOW',
        targetTab: 'home',
        actionStep:
          '點擊今日台大醫院心臟內科卡片，確認盤尼西林過敏紅框警示並測試陪診錄音、AI 整理與分享',
        successCriteria:
          '明確顯示盤尼西林過敏警示，AI 整理為台灣繁體中文並可一鍵發布至家人動態',
      },
      {
        itemId: 'p02-2',
        moduleKey: 'COUPON_DEDUP_AND_VOUCHERS',
        targetTab: 'prescriptions',
        targetPrescriptionsSubTab: 'vouchers',
        actionStep:
          '切至「藥局與優惠 → 已存優惠券」，確認已持有安康藥局 CARE-DAAN-8821 並可切換 QR/條碼',
        successCriteria:
          '顯示「大字體分藥盒折價 50 元」待核銷優惠券，切換至角色 05 秀秀藥師即可直接核銷',
      },
    ],
    linkedUserId: 'cg-zhihao',
    familyId: 'fam-lin-001',
    visibleCareeIds: ['caree-grandma'],
    defaultCareeId: 'caree-grandma',
    defaultTab: 'home',
    defaultElderMode: false,
    defaultOfflineMode: false,
  },
  {
    personaId: 'persona-03',
    code: '角色 03',
    name: '陳美玲',
    age: 36,
    roleTitle: '共同照顧者｜二媳婦',
    portalRole: 'FAMILY',
    scenarioCategory: '熱心協作：慢箋拍照 OCR、已完成領藥紀錄與日常關懷紀錄',
    scenarioSummary:
      '今日中午已先幫林阿嬤於安康鄰里社區藥局領完第 1 次慢箋，並協助記錄晚餐後按時服藥狀況；可展示「拍照建慢箋（OCR）」與已完成領藥紀錄。',
    verificationSteps: [
      '於首頁點擊「拍照建慢箋（OCR）」展示處方箋辨識與自動帶入三次領藥區間',
      '展開當期慢箋 3 次期程，確認第 1 次領藥標示為「已領藥｜陳美玲（今日中午）」',
      '切至「日常紀錄 → 家人共同紀錄」查看與新增林阿嬤居家用藥觀察',
    ],
    verificationItems: [
      {
        itemId: 'p03-1',
        moduleKey: 'RX_CALENDAR_MAP_AND_MULTI_BIND',
        targetTab: 'home',
        actionStep:
          '於首頁檢視第 1 次已完成領藥紀錄（陳美玲），並測試「拍照建慢箋（OCR）」流程',
        successCriteria:
          '清楚顯示第 1 次已由陳美玲於今日中午完成領藥，OCR 視窗可正常辨識與建檔',
      },
      {
        itemId: 'p03-2',
        moduleKey: 'DAILY_RECORDS_ZH_TW_STT',
        targetTab: 'records',
        actionStep: '切至底部「日常紀錄 → 家人共同紀錄」檢視陳美玲與林阿嬤共同記錄',
        successCriteria:
          '時間軸依最新到最舊呈現林阿嬤與陳美玲紀錄，新增紀錄同步推播至家人動態',
      },
    ],
    linkedUserId: 'cg-meiling',
    familyId: 'fam-lin-001',
    visibleCareeIds: ['caree-grandma'],
    defaultCareeId: 'caree-grandma',
    defaultTab: 'home',
    defaultElderMode: false,
    defaultOfflineMode: false,
  },
  {
    personaId: 'persona-04',
    code: '角色 04',
    name: '林阿嬤',
    age: 71,
    roleTitle: '就醫本人｜長輩協作',
    portalRole: 'FAMILY',
    scenarioCategory: '友善大字模式、國台語語音日常紀錄與自述病史本人確認',
    scenarioSummary:
      '71 歲高血壓定期追蹤長輩，切換後自動開啟「大字模式」，具備自述病史「本人確認」權限，可體驗 360px 手機零破版之國台語語音轉繁中日常紀錄。',
    verificationSteps: [
      '確認「大字模式」自動開啟，並於首頁頂部「待本人確認」卡片核准或退回林雅婷修改之病史草稿',
      '點擊首頁「語音記日常」或底部「日常紀錄」，體驗國台語錄音轉繁體中文與確認存檔',
      '切至「家人共同紀錄」確認新紀錄即時同步且可作為看診前參考',
    ],
    verificationItems: [
      {
        itemId: 'p04-1',
        moduleKey: 'GLOBAL_DATE_AND_MODE',
        targetTab: 'home',
        actionStep:
          '檢視自動開啟之高齡大字模式版面，並於首頁測試「本人確認無誤」核准自述病史',
        successCriteria:
          '字級放大清晰、360px 零水平溢位，點擊「本人確認無誤」後草稿立即生效',
      },
      {
        itemId: 'p04-2',
        moduleKey: 'DAILY_RECORDS_ZH_TW_STT',
        targetTab: 'records',
        actionStep:
          '於「日常紀錄 → 語音記日常」操作國台語錄音或點選範例轉繁中並確認存檔',
        successCriteria:
          '單欄大按鈕操作順手無擠壓，存檔後立即寫入「家人共同紀錄」與「家人動態」',
      },
    ],
    linkedUserId: 'self-grandma',
    familyId: 'fam-lin-001',
    visibleCareeIds: ['caree-grandma'],
    defaultCareeId: 'caree-grandma',
    defaultTab: 'home',
    defaultElderMode: true,
    defaultOfflineMode: false,
  },
  {
    personaId: 'persona-05',
    code: '角色 05',
    name: '秀秀藥師',
    age: 42,
    roleTitle: '合作藥師｜安康鄰里社區藥局 B2B',
    portalRole: 'PHARMACY_PARTNER',
    linkedPharmacyId: 'ph-daan-01',
    scenarioCategory: 'B2B 合作藥局後台：掃碼核銷與去識別化轉換漏斗',
    scenarioSummary:
      '安康鄰里社區藥局（大安仁愛店）駐店藥師後台，距離林阿嬤家僅 170 公尺（步行 2 分鐘）；可直接核銷林志豪持有的「大字體分藥盒折價 50 元」優惠碼 CARE-DAAN-8821，完全隔離病患病史。',
    verificationSteps: [
      '驗證後台僅顯示「安康鄰里社區藥局」去識別化曝光、領券與核銷轉換漏斗，零病患醫療個資外洩',
      '輸入或點選本店優惠碼 CARE-DAAN-8821 驗證核銷成功；輸入他店碼 CARE-RENA-5201 驗證拒絕核銷',
      '於 RAG 知識庫管理非處方照護用品並測試藥局合規問答',
    ],
    verificationItems: [
      {
        itemId: 'p05-1',
        moduleKey: 'PHARMACY_PARTNER_ISOLATION',
        actionStep:
          '核銷林志豪持有之本店優惠碼 CARE-DAAN-8821（大字體分藥盒折價 50 元）並測試跨店拒核',
        successCriteria:
          '本店券核銷成功且轉換漏斗核銷數 +1；跨店代碼 CARE-RENA-5201 明確阻斷拒絕核銷',
      },
      {
        itemId: 'p05-2',
        moduleKey: 'PHARMACY_PARTNER_ISOLATION',
        actionStep: '於知識庫上架合法非處方照護用品並測試藥局問答',
        successCriteria:
          '違反藥事法之處方藥促銷遭攔截；合規商品立即同步至問答引用',
      },
    ],
    linkedUserId: 'partner-pharmacist',
    familyId: 'partner-pharmacy-portal',
    visibleCareeIds: [],
    defaultCareeId: '',
    defaultTab: 'prescriptions',
    defaultElderMode: false,
    defaultOfflineMode: false,
  },
];
