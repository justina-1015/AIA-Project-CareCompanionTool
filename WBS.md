# 好家在 CareCompanion｜WBS 工作分解結構與架構規格書

- **文件版本**：v2.0（藥局 RAG 問答零截斷溫馨 AI 助理改版＋全面壓力測試與併發韌性加固：新增工作包 **1.9** 涵蓋全部高／中／低風險修復與 `0008` D1 唯一索引）
- **專案名稱**：好家在 CareCompanion（全齡家庭陪診與用藥領藥協作服務）
- **技術棧**：Next.js 15（App Router / Standalone）、React 19、TypeScript 5.9、Tailwind CSS v4、Motion、Leaflet + OpenStreetMap、`@google/genai`（預設 `gemini-3.5-flash-lite`）、`opencc-js`、Lucide Icons、`qrcode.react`；Cloudflare Workers 分支採用 `vinext`、`@vinext/cloudflare`、`@cloudflare/vite-plugin`、`cf` 與雙隔離 **Cloudflare D1** 資料庫
- **盤點日期**：2026-12-26
- **線上展示網址**：https://care-companion-tool.wangyuxiu233.workers.dev/

---

## 1. 專案範圍基準（Scope Baseline）

本系統提供 **雙入口（Dual-Portal）** 協作平台：
1. **家庭照護端（Consumer Portal）**：串聯全齡被照護者（本人、長輩、成年家人、未成年子女）之病史自述確認、國台語日常語音紀錄、未看診期間狀態整理、門診照護（診前準備 → 看診當日 → 診後摘要）、家人動態、當期慢箋三次領藥追蹤、鄰近健保合作藥局媒合與角色專屬優惠券。
2. **合作藥局端（B2B Pharmacy Partner Portal）**：提供藥局門市優惠券核銷（QR Code / 條碼 / 序號）、去識別化轉換漏斗分析、門市知識庫合規管理與即時 Grounded-Only RAG 檢索問答測試。

---

## 2. PMP WBS 工作分解結構（Work Breakdown Structure）

### 2.1 WBS 總覽樹

```text
0.0 好家在 CareCompanion 全齡家庭陪診與用藥領藥協作服務
├── 1.0 系統基礎架構、雙隔離資料庫與雙分支部署
│   ├── 1.1 雙分支部署架構（main: Standalone server.js / cloudflare-deploy: vinext Workers）
│   ├── 1.2 全站暖色無障礙設計系統、深色／明亮模式（Dark / Bright Mode）與高齡大字模式（Elder Mode）
│   ├── 1.3 四分頁深色底部導覽列、分組設定選單與捲動歸零控制
│   ├── 1.4 雙隔離 Cloudflare D1 持久化（health-db / commerce-db）、防重複寫入與離線佇列
│   ├── 1.5 單一來源 PRD 下載端點（?raw / asset/source 打包相容 Workers）
│   ├── 1.6 前端效能最佳化與 Clean Code 重構（React.lazy 拆分、useMemo / Map 索引、純函式抽離）
│   ├── 1.7 全面全端 QA 稽核與資安強化（API Auth/CSRF、容量上限、型別/ESLint 歸零、深色對比與資源回收）
│   ├── 1.8 全面 UI/UX 健檢修復與無障礙細節打磨（11 嚴重＋12 中等＋全部輕微項目、逾時防護、焦點鎖定）
│   └── 1.9 壓力測試與併發韌性加固（離線退避／IndexedDB、Gemini 呼叫上限、限流、原子核銷、Mutex 與快取）
├── 2.0 身分認證、權限治理與被照護者檔案管理
│   ├── 2.1 五類角色 RBAC、密碼登入閘門（CloudAuthGate）與 5 組 D1 雲端帳號
│   ├── 2.2 雙邀請碼區分（家庭群組邀請碼／家人共用檔案碼）與 AI Studio 單機切換器
│   ├── 2.3 三類被照護者建檔（我自己本人／成年家人／未成年兒童）與跨家人串連核准
│   └── 2.4 自述病史與過敏史精簡編輯表單與「本人確認／退回修改」雙向治理流程
├── 3.0 首頁儀表板與全家庭排程總覽
│   ├── 3.1 優先待辦提醒區（檔案串連申請、退回待修、本人待確認）
│   ├── 3.2 家庭月曆與焦點看診卡／快速操作三分入口
│   ├── 3.3 點選日期彈出式提示框（當日門診＋慢箋領藥＋多重關閉機制）
│   └── 3.4 當期慢箋領藥三分格、後續門診／歷史紀錄與提醒橫幅
├── 4.0 日常照護紀錄、國台語語音轉寫與期間狀態整理模組
│   ├── 4.1 雙頁籤介面（語音記日常／家人共同紀錄）
│   ├── 4.2 瀏覽器錄音元件與 Gemini 國台語語音轉寫（STT）
│   ├── 4.3 OpenCC（cn→tw）決定性繁體中文後處理管線
│   └── 4.4 未看診期間狀態整理 AI 摘要（period-summary）
├── 5.0 門診照護全生命週期模組
│   ├── 5.1 門診月曆與同日多筆門診狀態原色切換器
│   ├── 5.2 診前準備（5 題引導、行前清單、AI 生成／對話微調提問、跳過機制）
│   ├── 5.3 看診當日模式（提問勾選、過敏紅框警示、現場錄音與單據上傳）
│   ├── 5.4 記錄看診結果與分享（3 步驟引導介面：錄音／輸入 → 確認重點 → 分享家人）
│   └── 5.5 門診建立、取消鎖定與刪除看診紀錄（內頁 ⋯／首頁清單／月曆彈窗＋防誤刪確認）
├── 6.0 家人動態與通知中心
│   ├── 6.1 跨角色家庭協作事件稽核軌跡與未讀計數
│   └── 6.2 通知深層導航（一鍵跳轉目標被照護者、分頁、診次與子頁籤）
├── 7.0 慢箋 OCR、健保社區藥局媒合與優惠券模組
│   ├── 7.1 雙頁籤架構（鄰近健保藥局／已存優惠券）
│   ├── 7.2 健保慢箋期程計算、慢箋 OCR 建檔與前端 expectedVersion 樂觀鎖防重複領藥
│   ├── 7.3 住址距離排序、真實 Leaflet + OpenStreetMap 地圖（17 門市全區覆蓋）、固定高度列表與 17 張圖片
│   └── 7.4 合規廣告防火牆、動態優惠碼前綴、通知去代碼、可用優先排序與 28 筆歸因優惠券
└── 8.0 B2B 合作藥局後台、知識庫與合規 RAG 問答
    ├── 8.1 藥局優惠券核銷作業（unixepoch()＋batch COUNT(*)＋409 防重）與轉換漏斗儀表板
    ├── 8.2 藥局門市知識庫 CRUD（SQL 預設 78 筆／線上 91 筆、main 68 筆、9 大分類、30s 快取）與非處方合規過濾
    └── 8.3 Grounded-Only 溫馨簡短無截斷 AI 問答（FormattedRagMessage、急症轉介與優惠碼試算）
```

---

### 2.2 WBS 詳細工作包字典（WBS Dictionary）

| WBS 編碼 | 工作包名稱 | 核心功能與交付物（Deliverables） | 對應程式碼模組 | 驗收基準（Acceptance Criteria） |
| :--- | :--- | :--- | :--- | :--- |
| **1.1** | 雙分支部署架構與可觀測性 | `main` 保留 Next.js Standalone（`output: 'standalone'` + `server.js`）供 Google AI Studio / Cloud Run；`cloudflare-deploy` 使用 `vinext` + `@cloudflare/vite-plugin` + `cf` 部署至 Cloudflare Workers，並啟用 Logs／Traces（`0.05`）／Issues 監控 | `next.config.ts`<br>`server.js`<br>`vite.config.ts`（deploy 分支）<br>`cloudflare.config.ts`（deploy 分支） | `main` 可穩定運行 `node server.js`；Cloudflare 線上版回傳 HTTP 200 且觀測設定生效 |
| **1.2** | 高對比無障礙設計系統、深色／明亮模式與高齡大字模式 | 符合 WCAG AA/AAA 對比暖色系與 `html.dark-mode` 暖炭深色主題（`localStorage` 記憶＋防閃白腳本＋地圖柔化濾鏡），統一 `rounded-2xl` 卡片／`rounded-xl` 按鈕／柔和 `shadow-sm`、`tabular-nums` 數字對齊、`active:scale-[0.98]` 按壓回饋與平滑 Sheet 遮罩；支援 360px 窄螢幕與全站 ≥ 44px 觸控熱區（Elder Mode） | `app/layout.tsx`<br>`app/globals.css`<br>`components/ui/AccessiblePrimitives.tsx`<br>`components/BottomTabBar.tsx`<br>`components/HomeHubTab.tsx`<br>`components/CareCompanionApp.tsx`<br>`components/CloudAuthGate.tsx`<br>`components/PharmacyPartnerPortal.tsx` | 明亮／深色與大字模式即時切換、360px 無破版、主要互動元件皆 ≥ 44px |
| **1.3** | 四分頁深色導覽與捲動歸零 | 深色高對比底部 Tab Bar（`首頁`、`日常紀錄`、`家人動態`、`藥局與優惠`）；切換分頁與子頁籤自動捲動至頂端 | `components/BottomTabBar.tsx`<br>`components/CareCompanionApp.tsx` | 切換任一分頁皆由頂端顯示，無頁首裁切 |
| **1.4** | 雙隔離 D1 資料庫與狀態同步 | Cloudflare Workers 版以 `care-companion-health-db`（`families`, `users`, `sessions`, `family_states`, `auth_audit_logs`）與 `care-companion-commerce-db`（`pharmacies`, `coupon_attributions`, `pharmacy_knowledge_docs`）實體隔離，並透過 JSON 內容比對防止重複寫入；`main` 維持 `localStorage`（`v14`） | `migrations/*.sql`<br>`migrations-health/*.sql`<br>`lib/health-db.ts`<br>`lib/pharmacy-commerce-db.ts`<br>`lib/storage.ts` | 藥師存取家庭 API 回傳 `403`；未變更狀態不重複寫入 D1 |
| **1.5** | 單一來源 PRD 下載端點 | 透過 Vite `?raw`（Next.js webpack `asset/source`）直接打包根目錄 `PRD.md`，相容無檔案系統的 Workers 環境 | `app/api/docs/prd/route.ts`<br>`types/raw.d.ts`<br>`next.config.ts` | `GET /api/docs/prd` 回傳 HTTP 200（`text/markdown; charset=utf-8`）且與 `PRD.md` 一致 |
| **1.6** | 前端效能最佳化與 Clean Code 重構 | 以 `React.lazy` + `<Suspense>` 拆分 `PharmacyPartnerPortal`（`30.55 kB`）與 `RealPharmacyLeafletMap` + `leaflet-src`（`6.75 kB` + `148.16 kB` + CSS `10.30 kB`），首次載入減少 `185.46 kB` JS（gzip `55.15 kB`）；`HomeHubTab` / `PrescriptionsTab` / `SimulatedPharmacyMap` 導入 `useMemo` 與 `Map` $O(1)$ 索引並共用預排序陣列；雲端存檔 `JSON.stringify` 移入 `600ms` debounce 回呼；抽離 `formatDistanceLabel`、`indexRefillEventsByDate`、`removeVisitAndCleanReferences` 純函式 | `lib/calendar-utils.ts`<br>`lib/home-utils.ts`<br>`lib/home-utils.test.ts`<br>`components/CareCompanionApp.tsx`<br>`components/HomeHubTab.tsx`<br>`components/PrescriptionsTab.tsx`<br>`components/SimulatedPharmacyMap.tsx`<br>`components/RealPharmacyLeafletMap.tsx` | 建置 manifest 驗證動態拆分生效；當時 `main` 40/40 單元測試通過、0 TS 錯誤；Workers 部署成功 |
| **1.7** | 全面全端 QA 稽核與資安強化 | B2B／領券／6 支 AI 端點強制 Session＋同源 CSRF 與容量上限（10 MB 音訊／6 MB 圖片）；`PUT /api/v1/family/state` `isValidFamilyStateShape`＋UTF-8 900 KB 檢查；`0002` 安全重建表與 `0006` 服務代碼正規化；修復手動摘要發布 stale closure、跨帳號存檔競態、離線佇列保留失敗項、麥克風與照片 URL 回收、深色模式對比、`<html suppressHydrationWarning>`、`Asia/Taipei` 時區、早午晚排序、曆法驗證與 `localStorage` 陣列防呆；統一 `503`/`504` 與 `tsc`/`eslint` 歸零 | `lib/api-utils.ts`<br>`lib/ai-route-guard.ts`<br>`lib/health-db.ts`<br>`lib/storage.ts`<br>`lib/nhi-calculator.ts`<br>`lib/prescription-ocr.ts`<br>`eslint.config.mjs`<br>`migrations-health/0002_add_pharmacist_role.sql`<br>`migrations/0006_normalize_family_child_friendly.sql` | `tsc --noEmit` 0 錯誤、`eslint .` 0 錯誤、線上 API 安全煙霧測試 10/10 通過 |
| **1.8** | 全面 UI/UX 健檢修復與無障礙細節打磨 | 新增共用 `lib/fetch-utils.ts`（`fetchWithTimeout` / `parseJsonSafe`）；修復 360px 頂部列與月曆防裁切、深色模式透明度／舊色票／焦點外框與 QR 白底 `.qr-light-surface` 豁免、藥局錯誤紅框與空狀態重試、`DEFERRED` 補登閉環、固定底部 Toast 與雲端重試列、語音逾時／內建瀏覽器／權限三段式文案與 `isEncoding` 過渡態、`帳號群組碼 (FAM-...)` 與 `單人共用碼 (HJZ-...)` 統一、`AccessibleBottomSheet` 焦點鎖定、全站 `htmlFor`/`id`、密碼顯示切換、行內中文驗證與確認框、Leaflet `44×44` 圖釘、以及 `pb-6` 去重複留白與預設欄位改 placeholder | `lib/fetch-utils.ts`<br>`lib/voice-browser.ts`<br>`app/globals.css`<br>`components/ui/AccessiblePrimitives.tsx`<br>`components/CareCompanionApp.tsx`<br>`components/HomeHubTab.tsx`<br>`components/VisitsTab.tsx`<br>`components/PrescriptionsTab.tsx`<br>`components/DailyRecordHelperPanel.tsx`<br>`components/DailyRecordsTimelineView.tsx`<br>`components/AddPrescriptionModal.tsx`<br>`components/AddVisitScheduleModal.tsx`<br>`components/AddOrLinkCareeSheet.tsx`<br>`components/CareeManagementSheet.tsx`<br>`components/CloudAuthGate.tsx`<br>`components/CloudAccountSheet.tsx`<br>`components/PharmacyPartnerPortal.tsx` | 11 嚴重＋12 中等＋全部輕微項目完成；雙分支 `tsc`、`eslint`、單元測試與建置全數通過 |
| **1.9** | 壓力測試與併發韌性加固 | 修復全部高／中／低風險項目：`flushOfflineQueue` 同步鎖／指數退避／`PRE_VISIT_CONFIRM`／IndexedDB（`offline-audio-db.ts`）；Gemini `maxTotalCalls ≤ 3`、deadline、`429/402` 快速失敗與 `classifyGeminiErrorStatus`；滑動視窗限流、串流 Body 上限、零寬字元清理、PBKDF2 驗證後置與 `SQLITE_CONSTRAINT` `409`；`PATCH /api/v1/family/state` 原子核銷與 `family-merge.ts` 三方合併；13 元件同步 Mutex；`image-compress.ts` `≤ 5 MB` 與 Blob URL／Canvas／麥克風／計時器回收；`parseLines` 劑量數字正規式；藥局／知識庫 30s TTL 快取；Batch 領券、`Intl` 快取、高熵 6 位碼、20 筆分頁與 50 則對話上限 | `lib/api-utils.ts`<br>`lib/gemini.ts`<br>`lib/family-merge.ts`<br>`lib/image-compress.ts`<br>`lib/offline-audio-db.ts`<br>`lib/resilience.test.ts`<br>`lib/health-db.ts`<br>`lib/pharmacy-commerce-db.ts`<br>`lib/pharmacy-rag-db.ts`<br>`migrations/0008_unique_active_coupon_index.sql`<br>`components/CareCompanionApp.tsx`<br>`components/VisitsTab.tsx`<br>`components/AddPrescriptionModal.tsx`<br>`components/VoiceRecorderControl.tsx`<br>`components/DailyRecordHelperPanel.tsx`<br>`components/RealPharmacyLeafletMap.tsx` | D1 `0008` 套用成功；`GET /api/v1/ads/pharmacies` 12 併發 P95 `913 ms`；Workers `37/37`、`main` `44/44` 測試全數通過 |
| **2.1** | 密碼登入閘門與 5 組 D1 帳號 | `CloudAuthGate` 攔截未登入存取；PBKDF2-SHA256（100,000 次）雜湊密碼＋HttpOnly Cookie Session；已預置 4 位林家成員（共用 `fam-lin-001`）與 1 位合作藥師（`PHARMACY_PARTNER` 綁定 `ph-daan-01`）；切換帳號一律須登出並重輸密碼 | `components/CloudAuthGate.tsx`<br>`components/CloudAccountSheet.tsx`<br>`lib/health-auth.ts`<br>`app/api/v1/auth/*/route.ts`<br>`app/api/v1/family/state/route.ts` | 未登入與錯誤密碼回傳 `401`；5 組帳號登入全數通過且藥師遭 `403` 隔離 |
| **2.2** | 雙代碼命名統一與分組設定 | 區分「帳號群組碼」（`FAM-...`）與「單人共用碼」（`HJZ-...`）；設定彈窗分組為「顯示設定／家人檔案管理／帳號」並統一命名；`main` 保留 AI Studio 單機切換器 | `components/CloudAccountSheet.tsx`<br>`components/CareeManagementSheet.tsx`<br>`components/CareCompanionApp.tsx` | 兩組邀請碼說明清晰；無免密碼切換漏洞（Cloudflare 版） |
| **2.3** | 三類被照護者建檔與串連核准 | 支援「我自己（本人）」、「成年家人」、「未成年兒童」；重複本人防呆；`careeLinkCode` 或同名同生年觸發串連核准與法定代理人同意 | `components/AddOrLinkCareeSheet.tsx`<br>`components/CareeManagementSheet.tsx` | 每位使用者限建 1 筆本人檔案；未成年強制法定代理人同意 |
| **2.4** | 自述病史本人確認與退回修正 | 代填病史／過敏史先入 `pendingDraft`，保留原正式版；本人於首頁「確認無誤」或「退回並附註理由」 | `components/SelfReportedEditorSheet.tsx`<br>`components/HomeHubTab.tsx` | 未經本人確認不覆蓋正式版；退回後推播原編輯者修正 |
| **3.1** | 首頁優先待辦提醒區 | 彙整檔案串連申請、自述病史退回待修、本人待確認更新三類高優先待辦並置頂呈現 | `components/HomeHubTab.tsx` | 有待處理事項時置頂顯示並可直接操作 |
| **3.2** | 家庭月曆與焦點看診卡／快速操作（跨頁同步） | 年月切換、門診狀態色點、慢箋期程標記、焦點看診卡（含刪除按鈕）與快速操作入口；行事曆展開態／檢視月份／選取日期提升至 `CareCompanionApp` 統一管理，新增跨月看診自動跳轉且刪除或切換分頁返回不重置 | `components/CareCompanionApp.tsx`<br>`components/HomeHubTab.tsx`<br>`lib/calendar-utils.ts`<br>`lib/home-utils.ts` | 新增跨月看診即刻顯現於日曆；刪除後停留在原月份即時更新 |
| **3.3** | 點選日期彈出式提示框 | Modal 同步呈現當日門診與慢箋領藥，支援直接進診、標記已領藥、前往藥局、新增看診；支援 `×`／關閉／遮罩／`Esc` | `components/HomeHubTab.tsx` | 點選日期即彈出提示框且四種關閉方式皆正常 |
| **3.4** | 當期慢箋三分格與提醒橫幅 | 呈現第 1/2/3 次領藥三分格（日期／執行人／時間／狀態／標記已領藥）、後續門診／歷史紀錄與提醒橫幅 | `components/PrescriptionRefillTriGrid.tsx`<br>`components/CalendarReminderBanners.tsx` | 任一期未領可直接核銷並同步停止該期催領 |
| **4.1** | 日常紀錄雙頁籤介面 | 頂部雙頁籤切換「語音記日常」與「家人共同紀錄」，支援檢視與刪除誤記 | `components/DailyRecordHelperPanel.tsx`<br>`components/DailyRecordsTimelineView.tsx` | 切換頁籤由頂部顯示，時間軸依最新到最舊排序 |
| **4.2** | 國台語語音錄製與 Gemini STT | 瀏覽器 `MediaRecorder` 錄音送至 `/api/v1/audio/transcribe`；標準金鑰優先 `gemini-3.5-flash-lite` → `gemini-3.5-transcribe`（15 秒逾時、`[NO_SPEECH]` 回傳 422） | `components/VoiceRecorderControl.tsx`<br>`app/api/v1/audio/transcribe/route.ts`<br>`lib/gemini.ts`<br>`lib/voice-browser.ts` | 支援跨平台 MIME 標準化與防靜音幻覺，10 秒級轉寫 |
| **4.3** | 全站繁體中文決定性後處理 | 以 `opencc-js`（`cn → tw`）轉換全站語音轉文字、AI 提問、摘要、期間整理與 OCR 輸出 | `lib/zh-tw.ts`<br>`lib/gemini.ts` | AI 與語音文字 100% 台灣繁體中文，零簡體字 |
| **4.4** | 未看診期間狀態整理 AI 摘要 | 於「家人共同紀錄」頂部一鍵彙整上次門診至今之日常紀錄（身體趨勢／用藥作息／回診提問建議），25 秒逾時保護 | `components/DailyRecordsTimelineView.tsx`<br>`app/api/v1/records/period-summary/route.ts`<br>`lib/period-summary.ts` | 無紀錄回傳 400；有紀錄回傳結構化三段式繁中摘要且絕不編造數值 |
| **5.1** | 門診月曆與同日多診次切換器 | 門診月曆與同日多診橫向切換，選取態維持紅／黃／綠狀態色點原色 | `components/ClinicCareCalendar.tsx`<br>`components/VisitsTab.tsx` | 同日多診切換狀態圓點清晰可辨 |
| **5.2** | 診前準備與跳過流程邏輯 | 5 題引導、行前清單、AI 生成提問（預設 `gemini-3.5-flash-lite`）與對話微調；支援 `preVisitSkipped=true` 跳過機制 | `components/VisitsTab.tsx`<br>`app/api/v1/visits/questions/generate/route.ts`<br>`app/api/v1/visits/questions/refine/route.ts` | 跳過診前準備進入看診當日不重複跳警告 |
| **5.3** | 看診當日陪診工作區 | 顯示定稿提問勾選清單、過敏紅框警示、自述病史速查、現場陪診錄音與單據上傳 | `components/VisitsTab.tsx` | 陪診人於診間可單手勾選並即時錄音留存 |
| **5.4** | 記錄看診結果與分享（3 步驟引導介面） | `VisitsTab` 頂部新增 `1 錄音／輸入` → `2 確認重點` → `3 分享家人` 進度條；整合錄音、文字與 AI 整理按鈕於步驟 1；空白狀態精簡提示、完成後提供「`修改重點`」；步驟 3 動態切換分享引導文案 | `components/VisitsTab.tsx`<br>`app/api/v1/visits/summary/convert/route.ts` | 三步驟視覺引導清楚，產出待覆核草稿並發布同步家人動態 |
| **5.5** | 門診新建、取消鎖定與刪除看診紀錄 | 新增看診提供 17 個常用科別下拉選單＋「其他（自行輸入）」；已完成／已發布診次鎖定「`取消此診`」；另於 `VisitsTab` `⋯` 選單（支援 `Esc` 關閉）、`HomeHubTab` 焦點看診卡／清單／月曆彈窗提供「`刪除看診紀錄`」紅色確認彈窗，刪除後同步清除 `linkedNextVisitId` 與失效通知 | `components/AddVisitScheduleModal.tsx`<br>`components/VisitsTab.tsx`<br>`components/HomeHubTab.tsx`<br>`components/CareCompanionApp.tsx` | 確認彈窗明確區分取消／刪除警示，刪除後即時同步 D1 與行事曆 |
| **6.1** | 家人動態與未讀徽章 | 記錄家庭協作事件（病史確認、看診提醒、摘要發布、領藥核銷、檔案串連等），支援篩選與已讀 | `components/FamilyActivityTab.tsx` | 每次異動即時寫入並更新未讀徽章數 |
| **6.2** | 通知深層導航 | 點擊任一通知自動切換對應被照護者、分頁、特定診次與子頁籤 | `components/FamilyActivityTab.tsx`<br>`components/CareCompanionApp.tsx` | 點擊通知精準直達目標畫面 |
| **7.1** | 藥局與優惠雙頁籤架構 | 頂部雙頁籤區分「鄰近健保藥局」與「已存優惠券」，全站領取優惠券統一收斂顯示 | `components/PrescriptionsTab.tsx`<br>`components/SavedVouchersTabView.tsx` | 領券後統一收存於「已存優惠券」 |
| **7.2** | 健保慢箋計算、OCR 與樂觀鎖 | 提前 10 天健保期程自動計算；支援處方箋／藥袋多圖拍照 OCR；前端核銷採 `expectedVersion` 樂觀鎖防重複領藥 | `lib/nhi-calculator.ts`<br>`lib/prescription-ocr.ts`<br>`app/api/v1/prescriptions/ocr/route.ts`<br>`components/AddPrescriptionModal.tsx` | 併發核銷阻斷重複標記並保留原核銷人與時間 |
| **7.3** | 真實 Leaflet 地圖、17 間合作藥局與 17 張圖片 | 整合 **Leaflet + OpenStreetMap** 真實地圖與 Haversine 距離，涵蓋**台北市全部 12 行政區共 17 間合作藥局**；僅於選取藥局顯示標籤防重疊；列表模式固定高度捲動（`max-h-[360px]`）；導航連結靠左避讓浮動按鈕；17 張獨立壓縮圖（`900×672`，`71.2–152.4 KB`） | `components/RealPharmacyLeafletMap.tsx`<br>`components/SimulatedPharmacyMap.tsx`<br>`lib/calendar-utils.ts`<br>`migrations/0003_seed_more_pharmacies_and_coupons.sql`<br>`migrations/0005_seed_ten_more_pharmacies.sql` | 17 間藥局準確定位、`17/17` 圖片 `HTTP 200`、無 API Key 依賴 |
| **7.4** | 合規防火牆、動態優惠碼與批次一鍵領取 | `/api/v1/ads/pharmacies` 攔截醫療隱私參數（HTTP `400`）；依 `pharmacyId` 配發專屬前綴；提供「`一鍵領取全部`」（略過已領、改用單一 Batch API `POST /api/v1/ads/attributions` `{ pharmacyIds[] }`、`onCouponsClaimedBatch` 單次寫入健康狀態與 D1）；通知不顯示代碼；線上 `COMMERCE_DB` 共 **44 筆**歸因紀錄（`main` 記憶體版 23 筆預設） | `app/api/v1/ads/pharmacies/route.ts`<br>`lib/pharmacy-commerce-db.ts`<br>`components/PrescriptionsTab.tsx`<br>`components/CareCompanionApp.tsx`<br>`components/SavedVouchersTabView.tsx` | 夾帶病史回 400；單次 Batch 領取略過重複且單次存檔，通知無代碼 |
| **8.1** | 合作藥局核銷與轉換統計後台 | 藥師輸入優惠碼或點擊立即核銷（成功自動清空輸入框防誤按，API 對重複／跨店核銷回傳 `HTTP 409 Conflict`），補齊 17 家門市名稱對照，隱藏所有 `ph-*`／`05` 代號與測試範例框 | `components/PharmacyPartnerPortal.tsx`<br>`components/CouponCodeDisplay.tsx`<br>`app/api/v1/ads/conversions/redeem/route.ts` | 本店核銷更新 `REDEEMED`；跨店與重複核銷明確阻擋 |
| **8.2** | 藥局知識庫管理（SQL 預設 78 筆／線上 91 筆、9 大分類＋合規過濾） | `COMMERCE_DB` 預設 SQL 合計 **78 筆**合規知識庫（線上實測 **91 筆**：`is_newly_uploaded=0` 68 筆＋`is_newly_uploaded=1` 23 筆；`main` 記憶體版 **68 筆**）；`0007_seed_rich_knowledge_qa.sql` 新增 32 筆慢箋規則／平台操作／無障礙設施／9 大非處方用品分類／週末早晚班彙整；`NON_RX_PRODUCT_CATEGORY_OPTIONS` 共用 9 項非處方分類並於 API 白名單驗證；NFKC 雙向合規檢查與 `compliance_approved = 1` 過濾 | `app/api/v1/pharmacy/knowledge/route.ts`<br>`lib/pharmacy-rag-db.ts`<br>`lib/types.ts`<br>`components/PharmacyPartnerPortal.tsx`<br>`migrations/0007_seed_rich_knowledge_qa.sql` | 線上 91 筆皆可檢索、0 違規、非處方分類前後端一致 |
| **8.3** | Grounded-Only 溫馨簡短無截斷 AI 問答 | 透過 Gemini 嚴格依據 `<context>` 作答（強化 `WELCOME100`／`HEALTH250`／`REST90`／`ENERGY150`／`FREESHIP` `+20` 精準加權），搭配 `FormattedRagMessage.tsx` 安全渲染 `**粗體**`、行內優惠碼與比較表格；零截斷、急症就醫／119 提醒、醫材護具／指示藥排除優惠碼、單一優惠碼推薦與藥師安全提醒（含無截斷降級） | `components/FormattedRagMessage.tsx`<br>`components/PharmacyRagQaPanel.tsx`<br>`components/FloatingPharmacyHelper.tsx`<br>`app/api/v1/pharmacy/rag-qa/route.ts`<br>`lib/pharmacy-rag-db.ts` | 實測「護膝＋液態鈣＋WELCOME100」精準回覆 NT$ 1,590 且無截斷；急症／調藥安全轉介正常 |

---

## 3. 商業邏輯流程圖（Mermaid）

### 3.1 全站雙入口架構與四分頁導覽流程

```mermaid
flowchart TD
    Start([使用者開啟 好家在 CareCompanion]) --> RoleCheck{目前切換角色 PortalRole}

    RoleCheck -->|FAMILY 家庭照護端| Header[頂部列：Icon / 被照護者切換 / 大字模式 / 角色切換]
    RoleCheck -->|PHARMACY_PARTNER 合作藥局端| PartnerPortal[B2B 合作藥局工作台]

    Header --> Nav[深色四分頁底部導覽列]
    Nav --> T1[1. 首頁 HomeHubTab]
    Nav --> T2[2. 日常紀錄]
    Nav --> T3[3. 家人動態 FamilyActivityTab]
    Nav --> T4[4. 藥局與優惠 PrescriptionsTab]

    T1 --> T1A[優先待辦：串連核准 / 病史確認 / 退回待修]
    T1 --> T1B[家庭月曆 ＋ 焦點看診卡 ＋ 快速操作]
    T1B -->|點選任一日期| T1Modal[彈出式當日門診＆領藥提示框<br/>支援 × / 關閉 / 遮罩 / Esc 關閉]
    T1 --> T1C[當期慢箋領藥三分格 ＋ 後續門診與歷史紀錄]

    T2 --> T2A[語音記日常<br/>國台語錄音 STT → OpenCC 繁中]
    T2 --> T2B[家人共同紀錄<br/>含 AI 未看診期間狀態整理]

    T3 --> T3A[協作事件流 ＋ 未讀徽章 → 深層導航至門診/紀錄]

    T4 --> T4A[鄰近健保藥局：合規篩選 / 防重疊地圖 / 門市優惠]
    T4 --> T4B[已存優惠券：角色隔離 / 每藥局限領1張 / QR核銷碼]
    T4 --> T4C[懸浮藥局小幫手：即時 Grounded RAG 問答]

    PartnerPortal --> P1[優惠券掃碼核銷（409 防重/拒跨店）與轉換漏斗]
    PartnerPortal --> P2[門市知識庫合規管理 CRUD]
    PartnerPortal --> P3[Grounded-Only RAG 問答驗證]
```

### 3.2 門診照護生命週期與自述病史確認流程

```mermaid
flowchart LR
    subgraph ProfileFlow [自述病史雙向治理]
        E1[家屬代編輯病史/過敏] -->|managementMode=SELF_CONFIRM_REQUIRED| E2[寫入 pendingDraft<br/>原正式版維持生效]
        E2 --> E3{就醫本人於首頁審核}
        E3 -->|本人確認無誤| E4[合併生效 CONFIRMED<br/>發送全家通知]
        E3 -->|需調整並附理由| E5[REVISION_REQUESTED<br/>推播原編輯家屬修正]
        E5 --> E1
    end

    subgraph VisitFlow [門診照護狀態機]
        V1[SCHEDULED 已預約] -->|引導/清單/AI提問確認| V2[READY_FOR_VISIT 準備完成]
        V1 -->|跳過直接進入看診當日| V2S[READY_FOR_VISIT<br/>preVisitSkipped=true]
        V2 --> V3[看診當日：錄音/單據上傳]
        V2S --> V3
        V3 -->|POST /api/v1/visits/summary/convert| V4[DRAFT_PENDING_REVIEW 摘要草稿]
        V4 -->|確認並發布| V5[COMPLETED 診後完成<br/>鎖定禁止取消此診]
        V5 -->|偵測到絕對/相對回診日| V6[一鍵建立下次回診 SCHEDULED]
    end
```

### 3.3 慢箋領藥樂觀鎖與合規優惠券歸因時序

```mermaid
sequenceDiagram
    actor User as 家庭成員（目前角色）
    participant UI as HomeHubTab / PrescriptionsTab
    participant Store as 前端狀態引擎 (v14)
    participant API as Next.js API (/api/v1/ads/*)
    participant Partner as 合作藥師後台

    User->>UI: 點擊「標記已領藥」(prescriptionId, seq, expectedVersion)
    UI->>Store: 檢查 period.version === expectedVersion && status !== COMPLETED
    alt 版本一致（未核銷）
        Store-->>UI: ok: true (version+1, 取消該期催領, 寫入家人動態)
    else 版本過期或已被他人核銷
        Store-->>UI: 阻斷重複領藥（提示原核銷人與時間）
    end

    User->>UI: 查詢鄰近合作藥局 (僅帶 district / ageGroup / gender)
    UI->>API: GET /api/v1/ads/pharmacies
    Note over API: 防火牆驗證：若含病史/診斷/藥名參數立即回傳 HTTP 400
    API-->>UI: 回傳合規藥局清單與非處方照護優惠

    User->>UI: 點擊「領取優惠券」
    UI->>API: POST /api/v1/ads/attributions
    API-->>UI: 唯一 couponCode（寫入 ownerUserId 進行角色隔離）
    User->>Partner: 到店出示已存優惠券 QR Code / 條碼 / 序號
    Partner->>API: POST /api/v1/ads/conversions/redeem
    Note over API: 若已核銷或跨店代碼立即回傳 HTTP 409 Conflict
    API-->>Partner: 核銷成功 (status=REDEEMED) 並更新轉換漏斗統計
```

---

## 4. 前後端資料互動定義（API 端點總表）

| 端點路徑 | HTTP 方法 | 用途說明 | 核心輸入欄位 | 核心輸出／狀態碼 |
| :--- | :---: | :--- | :--- | :--- |
| `/api/v1/auth/register` | `POST` | 註冊新家庭帳號或以邀請碼加入現有家庭（Cloudflare 版） | `email`, `password`, `displayName`, `familyName?`, `inviteCode?`, `role?` | `200` + Set-Cookie / `400` / `409` |
| `/api/v1/auth/login` | `POST` | 驗證 Email＋密碼登入家庭或藥師帳號（Cloudflare 版） | `email`, `password` | `200` + Set-Cookie / `401` |
| `/api/v1/auth/logout` | `POST` | 撤銷 Session 並清除 Cookie（Cloudflare 版） | Cookie `cc_session` | `200` |
| `/api/v1/auth/me` | `GET` | 查詢目前登入身分與家庭成員（藥師無家庭資料） | Cookie `cc_session` | `200 { authenticated, user, family, members }` |
| `/api/v1/family/state` | `GET` / `PUT` / `PATCH` | 讀寫家庭健康狀態（PUT 樂觀鎖 `expectedVersion`；PATCH `FULFILL_REFILL` 原子單筆領藥核銷，藥師遭 `403`） | PUT: `state`, `expectedVersion`<br>PATCH: `action`, `prescriptionId`, `refillSequence`, `notification?` | `200` / `401` / `403` / `409 Conflict` / `413` / `429` |
| `/api/docs/prd` | `GET` | 下載根目錄單一來源 `PRD.md`（相容 Workers） | — | `200 text/markdown; charset=utf-8`（附件 `CareCompanion-PRD.md`） |
| `/api/v1/audio/transcribe` | `POST` | 國台語醫療語音轉繁體中文文字（15 秒逾時、限流與上限檢查） | `audioBase64`, `mimeType`, `contextHint?` | `200 { transcript, outputScript: "zh-TW" }` / `400` / `413` / `422` / `429` / `503` / `504` |
| `/api/v1/records/period-summary` | `POST` | 彙整未看診期間家人日常紀錄（25 秒逾時） | `careeName`, `periodStart?`, `periodEnd?`, `records[]` | `200 { healthTrends[], medicationAndLifestyle[], suggestedQuestions[] }` / `400` / `429` / `503` / `504` |
| `/api/v1/visits/questions/generate` | `POST` | 依引導回覆、日常紀錄與病史生成看診提問 | `careeName`, `careeType`, `hospitalName`, `department`, `selfReported`, `recentObservations`, `guidedPrompts` | `200 { questions[], assistantNote, aiConnected, aiDisclaimer }` / `400` / `429` / `502` / `503` / `504` |
| `/api/v1/visits/questions/refine` | `POST` | 透過自然語言對話增修／排序看診提問 | `currentQuestions[]`, `userMessage`, `history[]` | `200 { assistantReply, updatedQuestions[] }` / `400` / `429` / `502` / `503` / `504` |
| `/api/v1/visits/summary/convert` | `POST` | 陪診錄音／逐字稿／單據轉結構化摘要＋回診日偵測（共用 24 秒預算） | `audioBase64?`, `transcriptText?`, `photoBase64?`, `visitDate`, `hospitalName`, `department` | `200 { transcript, structuredSummary, nextVisitDetection }` / `400` / `413` / `422` / `429` / `503` / `504` |
| `/api/v1/prescriptions/ocr` | `POST` | 多圖慢箋／藥袋照片 OCR 解析（單張 `≤ 6 MB`、總計 `≤ 12 MB`） | `multipart/form-data` 或 JSON `images[]` | `200 { extracted, imageCount, aiDisclaimer }` / `400` / `413` / `429` / `503` / `504` |
| `/api/v1/ads/pharmacies` | `GET` | 取得鄰近合規健保合作藥局（純讀取＋30s 快取、禁止醫療隱私參數） | Query: `district?`, `ageGroup?`, `gender?` | `200 { pharmacies[], complianceNotice }` / `400 隱私參數攔截` / `429` |
| `/api/v1/ads/attributions` | `POST` | 單筆或批次（`pharmacyIds[]`）領取藥局優惠券並建立唯一歸因碼 | `pharmacyId` 或 `pharmacyIds[]` | `200 { attribution }` / `200 { attributions[] }` / `400` / `429` |
| `/api/v1/ads/conversions/redeem` | `GET` / `POST` | 查詢藥局轉換漏斗統計 / 核銷優惠碼（`unixepoch()` + batch `COUNT(*)`） | GET: `pharmacyId?`<br>POST: `couponCode`, `pharmacyId` | `200` / `409 Conflict`（重複核銷或跨店） / `410` / `429` |
| `/api/v1/pharmacy/knowledge` | `GET` / `POST` / `DELETE` | 藥局門市知識庫查詢（30s 快取）、合規上架與刪除 | POST: `pharmacyId`, `category`, `title`, `content`, `keywords[]` | `200 { docs[] }` / `200 { doc }` / `400 合規攔截` / `429` |
| `/api/v1/pharmacy/rag-qa` | `POST` | 溫馨簡短無截斷 Grounded-Only 藥局 AI 問答（含急症／法規／優惠碼試算） | `question`, `pharmacyId?`, `district?`, `audience?` | `200 { answer, citations[], isMedicalRedirect, groundedOnly, suggestedFollowUps[] }` / `400` / `429` |

---

## 5. 潛在風險評估與緩解矩陣（Risk Register）

| 風險編號 | 風險類別 | 潛在風險描述 | 影響程度 | 現行系統防護機制 | 長期架構強化建議 |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **R-01** | 資料持久化與多裝置同步 | `main` 預覽版存於 `localStorage`（`v14`）與記憶體 DB；`cloudflare-deploy` 已遷移至雙隔離 Cloudflare D1 | **低（Cloudflare）／中（main）** | Cloudflare 正式版已上線 `care-companion-health-db` 與 `care-companion-commerce-db`，透過內容比對避免無限重存 | 持續定期匯出 D1 備份並保留離線佇列 |
| **R-02** | 身分認證與權限邊界 | `main` 預覽版為免登入角色切換；`cloudflare-deploy` 已啟用密碼登入閘門與 Server-Side 權限檢查 | **低（Cloudflare）／高（main）** | PBKDF2-SHA256 100,000 次、SHA-256 Session、HttpOnly+Secure+SameSite=Lax Cookie、CSRF 同源檢查、藥師存取家庭 API 回傳 `403` | 僅對 `cloudflare-deploy` 導入真實使用者；未來可擴充忘記密碼信箱驗證 |
| **R-03** | AI 語音／摘要配額與波動 | Gemini API 免費層（Free Tier）具每分鐘／每日配額限制，偶發 `429`／`503`／`402` 或無金鑰狀態；且免費層政策可能將輸入用於模型改善 | **中** | `lib/gemini.ts` 設整體 deadline 與 `maxTotalCalls ≤ 3`、`429/402` 快速失敗、移除 `INVALID_ARGUMENT` 重試、`classifyGeminiErrorStatus` 正確對應 `429/503/400/504`（附 `Retry-After`）、Isolate 滑動視窗限流、OpenCC 繁中與醫療免責聲明 | 正式輸入真實照護資料前升級付費計費層級，並於 Cloudflare WAF 增設跨節點 Rate Limiting Rule |
| **R-04** | 醫療法規與隱私合規（PDPA / 藥事法） | 合作藥局推薦若不慎滲入疾病診斷或處方藥品名，或知識庫出現處方藥促銷文案，將違反台灣法規 | **高** | `/api/v1/ads/pharmacies` 設參數白名單防火牆（`400`）；知識庫上架檢查違規詞；RAG 問答遇醫療諮詢強制轉介 | 增設稽核日誌（Audit Log）、敏感病史欄位級加密與定期法遵詞庫更新 |
| **R-05** | 雙分支與部署設定漂移 | `cloudflare-deploy` 分支於 `package.json` 加上 `"type": "module"` 並含 D1／登入閘門檔案，若誤併回 `main` 會導致 AI Studio 預覽啟動失敗；且獨立建置若忽略 `PRD.md` 會造成下載 404 | **中** | 明確分離 `main`（AI Studio / Standalone）與 `cloudflare-deploy`（vinext Workers），僅以單檔同步共用 UI／資料／文件並排除 Cloudflare 專用檔；`/api/docs/prd` 已改用 `?raw` / `asset/source` 打包 | 每次同步後執行 `git grep` 洩漏檢查、`tsc --noEmit` 與 `node --check server.js` 驗證 |
| **R-06** | 高齡操作誤觸、地圖擁擠與圖片體積 | 多家藥局於手機小螢幕易標籤重疊，且無 Cloudflare Images 綁定時原圖過大影響載入速度；部分圖片若逢生成配額限制須改採合法替代圖源 | **中** | Leaflet 地圖僅於「選取中」藥局顯示標籤、列表模式設 `max-h-[360px]` 捲動、17 張門市圖全壓縮至 `71.2–152.4 KB`（其中 1 張採 Unsplash 免費授權實拍圖）、高齡大字／深色模式與診後鎖定防誤刪 | 後續可加入語音播報（TTS）、視需求將 Unsplash 圖替換為無品牌圖，並評估啟用 Cloudflare Images 與 360px E2E 回歸測試 |

---

## 6. 專案自動化單元測試盤點（`lib/*.test.ts`）

| 測試檔案 | 涵蓋範圍 |
| :--- | :--- |
| `lib/gemini-stt.test.ts` | STT 模型設定、15 秒逾時保護、`[NO_SPEECH]` 防幻覺、MIME 標準化、簡轉繁、`AQ.` 金鑰優先標準端點與錯誤分類 |
| `lib/home-utils.test.ts` | 首頁排程計算、距離格式 `formatDistanceLabel`、慢箋日期索引 `indexRefillEventsByDate` 與刪除看診引用清理 `removeVisitAndCleanReferences` |
| `lib/period-summary.test.ts` | 未看診期間狀態整理資料標準化與邊界處理（最新全套件：`cloudflare-deploy` **37/37**、`main` **44/44** 通過） |
| `lib/prescription-ocr.test.ts` | 慢箋／藥袋 OCR 多圖輸入解析與欄位正規化 |
| `lib/resilience.test.ts` | `classifyGeminiErrorStatus`（`429/503/400/402`）、零寬字元清理、滑動視窗限流、409 ID 三方合併（Workers 分支）、高熵 6 位配對碼與無效日期防護（`cloudflare-deploy` **37/37**、`main` **44/44** 通過） |
| `lib/seed-data.test.ts` | 測試種子資料完整性、`v14` 快取鍵升級與舊版 `v13` 汰換驗證（`main` 分支） |
