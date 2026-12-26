import { addDays, calculateNhiRefillPeriods, getTodayDateStr } from './nhi-calculator';
import type {
  Caree,
  CaregiverMember,
  ClaimedAttribution,
  DailyObservation,
  FamilyNotification,
  GuidedPromptItem,
  Prescription,
  VisitSchedule,
} from './types';

export const DEFAULT_GUIDED_PROMPTS: GuidedPromptItem[] = [
  {
    promptKey: 'PATIENT_MAIN_DISCOMFORT',
    promptLabel: '就醫者最在意的不舒服是什麼？',
    userResponse: '',
    reviewed: false,
  },
  {
    promptKey: 'FAMILY_CONCERNS',
    promptLabel: '家屬希望醫師說明哪些問題？',
    userResponse: '',
    reviewed: false,
  },
  {
    promptKey: 'MUST_ASK_QUESTIONS',
    promptLabel: '有沒有必問問題，我可以幫您列入清單中？',
    userResponse: '',
    reviewed: false,
  },
];

/**
 * 行動劇《好家在！豪門陪病風雲》5 位成員帳號：
 * 4 位林家成員（林雅婷、林志豪、陳美玲、林阿嬤）＋ 1 位合作藥師（秀秀藥師）。
 */
export const SEED_CAREGIVERS: CaregiverMember[] = [
  {
    userId: 'cg-yating',
    displayName: '林雅婷',
    realName: '林雅婷',
    relationLabel: '主照顧者｜大女兒',
    role: 'PRIMARY_CAREGIVER',
  },
  {
    userId: 'cg-zhihao',
    displayName: '林志豪',
    realName: '林志豪',
    relationLabel: '共同照顧者｜二兒子',
    role: 'CO_CAREGIVER',
  },
  {
    userId: 'cg-meiling',
    displayName: '陳美玲',
    realName: '陳美玲',
    relationLabel: '共同照顧者｜二媳婦',
    role: 'CO_CAREGIVER',
  },
  {
    userId: 'self-grandma',
    displayName: '林阿嬤',
    realName: '陳秀英',
    relationLabel: '就醫本人｜長輩協作（71歲）',
    role: 'SELF_CAREE',
    linkedCareeId: 'caree-grandma',
  },
  {
    userId: 'partner-pharmacist',
    displayName: '秀秀藥師',
    realName: '秀秀藥師',
    relationLabel: '合作藥師｜安康鄰里社區藥局 B2B',
    role: 'PHARMACY_PARTNER',
    linkedPharmacyId: 'ph-daan-01',
  },
];

export function createSeedData() {
  const today = getTodayDateStr();
  const yesterday = addDays(today, -1);
  const twoDaysAgo = addDays(today, -2);
  const lastVisitDate = addDays(today, -28);
  const futureVisitDate = addDays(today, 14);
  const rxIssueDate = addDays(today, -20);

  // 被照護者：林阿嬤（71歲，女性），含已生效病史過敏 ＋ 林雅婷編輯待本人確認之病史草稿
  const carees: Caree[] = [
    {
      careeId: 'caree-grandma',
      familyId: 'fam-lin-001',
      careeLinkCode: 'HJZ-1955-8821',
      authorizedUserIds: [
        'cg-yating',
        'cg-zhihao',
        'cg-meiling',
        'self-grandma',
      ],
      pendingLinkRequests: [],
      createdByUserId: 'cg-yating',
      selfOwnerUserId: 'self-grandma',
      type: 'ELDERLY',
      isSeniorTagged: true,
      displayName: '陳秀英',
      nickname: '林阿嬤',
      generalDemographics: {
        birthDate: '1955-05-18',
        birthYear: 1955,
        gender: 'FEMALE',
        district: '台北市大安區',
        address: '台北市大安區仁愛路四段 128 號 5 樓',
      },
      legalGuardianConsent: null,
      selfReportedProfile: {
        managementMode: 'SELF_CONFIRM_REQUIRED',
        medicalHistory: '高血壓（台大醫院心臟內科追蹤）',
        drugAllergies:
          '盤尼西林類抗生素（Penicillin / Amoxicillin）曾引發全身紅疹',
        foodAllergies: null,
        confirmationStatus: 'PENDING_CONFIRMATION',
        pendingDraft: {
          medicalHistory:
            '高血壓（台大醫院心臟內科追蹤）；近期早起偶爾有姿勢性頭暈，待回診詢問是否需調整血壓藥劑量',
          drugAllergies:
            '盤尼西林類抗生素（Penicillin / Amoxicillin）曾引發全身紅疹',
          foodAllergies: null,
        },
        lastModifiedByUserId: 'cg-yating',
        lastModifiedByName: '林雅婷',
        lastModifiedByRole: 'CAREGIVER',
        lastModifiedAt: `${yesterday}T19:40:00+08:00`,
        confirmedBySelfAt: `${lastVisitDate}T09:15:00+08:00`,
        reminder48hSentAt: `${today}T08:00:00+08:00`,
        revisionNote: null,
        version: 2,
      },
    },
  ];

  // 日常紀錄時間軸（3 則：涵蓋國台語語音轉繁中與文字紀錄）
  const observations: DailyObservation[] = [
    {
      observationId: 'obs-001',
      careeId: 'caree-grandma',
      recordedDate: today,
      recordedAt: `${today}T08:20:00+08:00`,
      inputType: 'VOICE_STT',
      authorUserId: 'self-grandma',
      authorName: '林阿嬤',
      content: '早起起床頭眩眩，量血壓 146/85 mmHg，休息一下有比較好。',
      synced: true,
      aiAssisted: true,
    },
    {
      observationId: 'obs-002',
      careeId: 'caree-grandma',
      recordedDate: yesterday,
      recordedAt: `${yesterday}T20:10:00+08:00`,
      inputType: 'TEXT',
      authorUserId: 'cg-meiling',
      authorName: '陳美玲',
      content: '晚餐後有按時吃降血壓藥，陪阿嬤下樓散步 20 分鐘，腳踝沒有水腫。',
      synced: true,
      aiAssisted: false,
    },
    {
      observationId: 'obs-003',
      careeId: 'caree-grandma',
      recordedDate: twoDaysAgo,
      recordedAt: `${twoDaysAgo}T19:00:00+08:00`,
      inputType: 'TEXT',
      authorUserId: 'cg-zhihao',
      authorName: '林志豪',
      content: '幫阿嬤把這週分藥盒排好了，提醒週六早上要帶健保卡去台大心臟內科。',
      synced: true,
      aiAssisted: false,
    },
  ];

  // 門診排程（3 筆：今日已預約、未來已預約、歷史已完成並已分享摘要鎖定）
  const visits: VisitSchedule[] = [
    {
      visitId: 'visit-grandma-next',
      careeId: 'caree-grandma',
      scheduledDate: today,
      timeSlot: 'MORNING',
      hospitalName: '台大醫院',
      department: '心臟內科',
      assignedCompanionUserId: 'cg-zhihao',
      assignedCompanionName: '林志豪',
      reminder24hScheduled: true,
      status: 'SCHEDULED',
      guidedPrompts: DEFAULT_GUIDED_PROMPTS.map((item) => {
        if (item.promptKey === 'PATIENT_MAIN_DISCOMFORT') {
          return {
            ...item,
            userResponse: '早起起床頭眩眩，量血壓 146/85 mmHg，休息一下有比較好',
            reviewed: true,
          };
        }
        if (item.promptKey === 'FAMILY_CONCERNS') {
          return {
            ...item,
            userResponse: '確認近期早起姿勢性頭暈是否需要調整降血壓藥劑量',
            reviewed: true,
          };
        }
        return { ...item };
      }),
      preVisitChecklist: {
        patientConditionSuitableToGo: true,
        healthCardAndDocumentsReady: true,
        medicationListAndReportsReady: false,
      },
      doctorQuestions: [
        {
          questionId: 'q-1',
          order: 1,
          text: '林阿嬤早起偶有姿勢性頭暈、量血壓 146/85 mmHg，目前的降血壓藥劑量或服藥時間是否需要調整？',
          source: 'AI_GENERATED',
        },
        {
          questionId: 'q-2',
          order: 2,
          text: '林阿嬤對盤尼西林類抗生素（Penicillin / Amoxicillin）曾引發全身紅疹，本次開藥請協助避開。',
          source: 'AI_GENERATED',
        },
      ],
      refinementHistory: [],
      preVisitConfirmedAt: null,
      postVisitSummary: null,
    },
    {
      visitId: 'visit-grandma-future',
      careeId: 'caree-grandma',
      scheduledDate: futureVisitDate,
      timeSlot: 'MORNING',
      hospitalName: '台大醫院',
      department: '骨科',
      assignedCompanionUserId: 'cg-yating',
      assignedCompanionName: '林雅婷',
      reminder24hScheduled: true,
      status: 'SCHEDULED',
      guidedPrompts: DEFAULT_GUIDED_PROMPTS.map((item) => {
        if (item.promptKey === 'FAMILY_CONCERNS') {
          return {
            ...item,
            userResponse: '追蹤骨密度與骨質保健慢性病連續處方箋續開需求',
            reviewed: true,
          };
        }
        return { ...item };
      }),
      preVisitChecklist: {
        patientConditionSuitableToGo: true,
        healthCardAndDocumentsReady: false,
        medicationListAndReportsReady: false,
      },
      doctorQuestions: [
        {
          questionId: 'q-future-1',
          order: 1,
          text: '目前骨質保健慢箋即將領完，下階段是否繼續原處方並需補充維生素 D？',
          source: 'AI_GENERATED',
        },
      ],
      refinementHistory: [],
      preVisitConfirmedAt: null,
      postVisitSummary: null,
    },
    {
      visitId: 'visit-grandma-past',
      careeId: 'caree-grandma',
      scheduledDate: lastVisitDate,
      timeSlot: 'MORNING',
      hospitalName: '台大醫院',
      department: '心臟內科',
      assignedCompanionUserId: 'cg-yating',
      assignedCompanionName: '林雅婷',
      reminder24hScheduled: false,
      status: 'COMPLETED',
      guidedPrompts: DEFAULT_GUIDED_PROMPTS.map((p) => ({ ...p, reviewed: true })),
      preVisitChecklist: {
        patientConditionSuitableToGo: true,
        healthCardAndDocumentsReady: true,
        medicationListAndReportsReady: true,
      },
      doctorQuestions: [
        {
          questionId: 'q-past-1',
          order: 1,
          text: '近期高血壓控制穩定，本次是否可續開三個月慢性病連續處方箋？',
          source: 'AI_GENERATED',
        },
      ],
      refinementHistory: [],
      preVisitConfirmedAt: `${addDays(lastVisitDate, -1)}T20:15:00+08:00`,
      postVisitSummary: {
        summaryId: 'sum-grandma-cardio-01',
        createdAt: `${lastVisitDate}T11:20:00+08:00`,
        publishStatus: 'PUBLISHED',
        publishedAt: `${lastVisitDate}T11:35:00+08:00`,
        publishedByName: '林雅婷',
        lastEditedByName: '林雅婷',
        lastEditedAt: `${lastVisitDate}T11:35:00+08:00`,
        transcript:
          '醫師表示林阿嬤高血壓控制大致穩定，開立 28 天 × 3 次降血壓慢性病連續處方箋，叮囑每天早上起床量血壓並記錄，若有早起頭暈情形請於下次回診帶紀錄討論；另再次確認病歷註記對盤尼西林類抗生素過敏。',
        audioDurationSeconds: 215,
        attachedPhotoName: 'ntuh_cardio_rx_slip.jpg',
        visitHighlights: [
          '高血壓長期追蹤大致穩定，開立降血壓慢性病連續處方箋（28 天 × 3 次）。',
          '再次向醫師核對「盤尼西林類抗生素」過敏史，維持原降血壓處方觀察。',
        ],
        doctorInstructions: [
          '每天早上起床未服藥前固定量測血壓並記錄，下次回診帶給醫師評估。',
          '晚餐後按時服藥，若出現早晨頭眩或收縮壓持續偏高，請於下次回診主動說明。',
        ],
        medicationAndFollowUpNotes: [
          '可持紙本慢性病連續處方箋與健保卡至住家附近「安康鄰里社區藥局」領藥。',
          '已排定今日台大醫院心臟內科上午診由林志豪陪同回診。',
        ],
        nextVisitDetection: {
          detected: true,
          dateExpressionType: 'EXACT_DATE',
          rawSpeechExcerpt: '四週後上午來台大心臟內科回診追蹤血壓',
          candidateDate: today,
          candidateTimeSlot: 'MORNING',
          actionRequired: 'CONFIRM_DETECTED_DATE',
          resolvedStatus: 'SCHEDULED',
          linkedNextVisitId: 'visit-grandma-next',
        },
        uploadedFromOfflineCache: false,
      },
    },
  ];

  // 慢箋 1：降血壓慢性病連續處方箋（28 天 × 3 次｜台大醫院 心臟內科｜綁定安康鄰里社區藥局）
  // 第 1 次：已領藥（陳美玲，12/12 12:15）
  // 第 2 次：可領藥（12/10～12/30）
  // 第 3 次：尚未開放（01/07～01/27）
  const baseRefills = calculateNhiRefillPeriods(
    rxIssueDate,
    28,
    3,
    true,
    '陳美玲',
    today
  );
  const grandmaBpRefills = baseRefills.map((r) =>
    r.refillSequence === 1
      ? {
          ...r,
          status: 'COMPLETED' as const,
          fulfilledByUserId: 'cg-meiling',
          fulfilledByDisplayName: '陳美玲',
          fulfilledAt: `${today}T12:15:00+08:00`,
          remindersCancelled: true,
          version: 2,
        }
      : r
  );

  // 慢箋 2：骨質保健慢性病連續處方箋（28 天 × 2 次｜台大醫院 骨科｜綁定安康鄰里社區藥局）
  // 第 1 次：已領藥（林雅婷，11/14 11:30）
  // 第 2 次：可領藥（12/12～12/28）
  const grandmaBoneRefills = [
    {
      refillId: 'refill-bone-1',
      refillSequence: 1 as const,
      windowStartDate: lastVisitDate,
      windowEndDate: addDays(lastVisitDate, 10),
      status: 'COMPLETED' as const,
      fulfilledByUserId: 'cg-yating',
      fulfilledByDisplayName: '林雅婷',
      fulfilledAt: `${lastVisitDate}T11:30:00+08:00`,
      remindersCancelled: true,
      version: 2,
    },
    {
      refillId: 'refill-bone-2',
      refillSequence: 2 as const,
      windowStartDate: today,
      windowEndDate: addDays(today, 16),
      status: 'PENDING' as const,
      fulfilledByUserId: null,
      fulfilledByDisplayName: null,
      fulfilledAt: null,
      remindersCancelled: false,
      version: 1,
    },
  ];

  const prescriptions: Prescription[] = [
    {
      prescriptionId: 'rx-grandma-001',
      careeId: 'caree-grandma',
      title: '降血壓慢性病連續處方箋（28 天 × 3 次）',
      hospitalOrClinic: '台大醫院 心臟內科',
      issueDate: rxIssueDate,
      daysSupplyPerRefill: 28,
      totalRefills: 3,
      isChronicContinuous: true,
      selectedPharmacyId: 'ph-daan-01',
      refills: grandmaBpRefills,
    },
    {
      prescriptionId: 'rx-grandma-002',
      careeId: 'caree-grandma',
      title: '骨質保健慢性病連續處方箋（28 天 × 2 次）',
      hospitalOrClinic: '台大醫院 骨科',
      issueDate: lastVisitDate,
      daysSupplyPerRefill: 28,
      totalRefills: 2,
      isChronicContinuous: true,
      selectedPharmacyId: 'ph-daan-01',
      refills: grandmaBoneRefills,
    },
  ];

  // 家人動態通知（4 則：3 則未讀 ＋ 1 則已讀，點擊分別跳轉慢箋、日常紀錄、病史確認、今日門診）
  const notifications: FamilyNotification[] = [
    {
      id: 'notif-refill-meiling',
      careeId: 'caree-grandma',
      category: 'REFILL_COMPLETED',
      title: '陳美玲已完成林阿嬤「降血壓慢箋第 1 次領藥」',
      body: '陳美玲已於安康鄰里社區藥局完成第 1 次慢箋領藥，系統已同步全家人並停止本期催領通知。',
      createdAt: `${today}T12:15:00+08:00`,
      read: false,
      targetTab: 'home',
    },
    {
      id: 'notif-daily-grandma',
      careeId: 'caree-grandma',
      category: 'DAILY_RECORD_ADDED',
      title: '林阿嬤新增 1 筆今日語音日常紀錄',
      body: '「早起起床頭眩眩，量血壓 146/85 mmHg，休息一下有比較好。」已自動轉為繁體中文並同步至家人共同時間軸。',
      createdAt: `${today}T08:22:00+08:00`,
      read: false,
      targetTab: 'records',
    },
    {
      id: 'notif-history-draft',
      careeId: 'caree-grandma',
      category: 'SELF_CONFIRM_REQUEST',
      title: '林雅婷更新了林阿嬤病史草稿，待本人確認',
      body: '已補充「近期早起偶爾有姿勢性頭暈，待回診詢問是否需調整血壓藥劑量」，請林阿嬤確認後正式生效。',
      createdAt: `${yesterday}T19:42:00+08:00`,
      read: false,
      targetTab: 'home',
    },
    {
      id: 'notif-visit-zhihao',
      careeId: 'caree-grandma',
      category: 'VISIT_REMINDER_24H',
      title: '今日上午「台大醫院 心臟內科」門診提醒，陪診人：林志豪',
      body: '請留意盤尼西林過敏警示並攜帶健保卡與血壓紀錄，看診後可直接錄音並由 AI 整理重點分享給全家人。',
      createdAt: `${today}T07:30:00+08:00`,
      read: true,
      targetTab: 'clinic-care',
      targetVisitId: 'visit-grandma-next',
      targetClinicSubTab: 'visit-day',
    },
  ];

  // 預設家庭端已有 1 張已領取待核銷「大字體分藥盒折價 50 元」（CARE-DAAN-8821）
  // 並附帶 1 筆歷史已核銷「長者防滑室內拖折價 60 元」（CARE-DAAN-6108），方便立即檢視與實測核銷流程
  const claimedCoupons: ClaimedAttribution[] = [
    {
      attributionId: 'attr-seed-001',
      ownerUserId: 'cg-yating',
      pharmacyId: 'ph-daan-01',
      pharmacyName: '安康鄰里社區藥局（大安仁愛店）',
      couponCode: 'CARE-DAAN-8821',
      offerHeadline: '大字體分藥盒折價 50 元',
      claimedAt: `${today}T09:15:00+08:00`,
      expiresAt: `${addDays(today, 14)}T23:59:59+08:00`,
      status: 'ACTIVE',
      redeemedAt: null,
    },
    {
      attributionId: 'attr-seed-hist-001',
      ownerUserId: 'cg-yating',
      pharmacyId: 'ph-daan-01',
      pharmacyName: '安康鄰里社區藥局（大安仁愛店）',
      couponCode: 'CARE-DAAN-6108',
      offerHeadline: '長者防滑室內拖折價 60 元',
      claimedAt: `${twoDaysAgo}T14:10:00+08:00`,
      expiresAt: `${addDays(today, 12)}T23:59:59+08:00`,
      status: 'REDEEMED',
      redeemedAt: `${yesterday}T15:20:00+08:00`,
    },
  ];

  return {
    carees,
    observations,
    visits,
    prescriptions,
    notifications,
    claimedCoupons,
  };
}
