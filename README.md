<p align="center">
  <img src="./public/app-icon.png" alt="好家在 CareCompanion Icon" width="96" height="96" />
</p>

<h1 align="center">好家在 CareCompanion</h1>

<p align="center">
  <strong>全齡家庭陪診與用藥領藥協作服務 — 讓輪班陪診不漏接、慢箋領藥不撲空。</strong>
</p>

打造台灣跨代家庭的「**日常觀察 → 診前提問 → 3 步驟紀錄看診結果 → 一鍵分享家屬 → 慢箋領藥提醒**」一站式協作平台，並透過嚴格的零病史隱私防火牆，合規串聯台北市 12 行政區共 **17 家**社區健保藥局 B2B2C 服務。

- **線上正式版（Cloudflare Workers + 雙隔離 D1）**：https://care-companion-tool.wangyuxiu233.workers.dev/
- **產品規格文件**：[`PRD.md`](./PRD.md)（v2.1｜線上端點：`/api/docs/prd`）｜[`WBS.md`](./WBS.md)（v2.0）

---

## ✨ 核心功能亮點

### 👨‍👩‍👧‍👦 家庭照護端（Consumer Portal）
- **國台語極速語音轉寫**：支援台灣國語、台語與國台語夾雜口述，透過 Gemini 輕量模型與 `opencc-js` 轉寫為 100% 台灣繁體中文，免除長輩打字門檻。
- **未看診期間狀態整理**：彙整家人共同紀錄，透過 AI 一鍵整理「看診前重點整理」摘要（`/api/v1/records/period-summary`）。
- **3 步驟看診紀錄與分享（`VisitsTab`）**：頂部進度條引導 `1 錄音／輸入` → `2 確認重點` → `3 分享家人`，整合語音錄音、文字補充與 AI 整理按鈕；支援自動換算回診相對日期、17 個常用科別下拉選單（保留自行輸入）、以及覆核發布後鎖定誤按取消。
- **刪除看診紀錄與行事曆即時同步**：看診內頁 `⋯` 選單（支援 `Esc` 關閉）、首頁焦點看診卡、「後續門診與歷史紀錄」清單與月曆日期彈窗皆可刪除看診紀錄（未完成顯示「取消此診」、已完成或含摘要顯示「刪除看診紀錄」並彈出二次確認），同時自動清理失效通知與回診關聯；行事曆檢視狀態提升至主容器保存，新增跨月看診時會自動跳轉至新日期，刪除／切換分頁後維持原本月份即時更新。
- **健保慢箋 OCR ＋ 防重複領藥鎖**：拍照 OCR 解析處方箋，自動推算健保「提前 10 天」領藥區間與三次期程，內建 `expectedVersion` 樂觀鎖防重複領藥。
- **自述病史本人雙向確認**：家屬代編成年人病史或過敏史時先存為草稿（精簡表單介面），須經就醫本人確認無誤後才正式生效。
- **真實互動地圖、17 家合作藥局與一鍵領取優惠券**：整合 **Leaflet + OpenStreetMap** 真實地圖（免 API Key），涵蓋台北市全部 12 行政區共 **17 家**藥局與 **17 張獨立壓縮照片**（`71.2–152.4 KB`）；支援 Haversine 距離排序、選取態標籤防重疊、固定高度捲動列表、Google 地圖導航，以及「**一鍵領取全部優惠券**」（改為單一 Batch API `POST /api/v1/ads/attributions` `{ pharmacyIds }` 一次領取、自動略過已領門市、通知不顯示優惠代碼）。*（目前藥局門市、優惠與知識庫皆為虛構示範資料）*
- **全齡無障礙 ＋ 深色／明亮模式**：支援 360px 窄螢幕（手機頂部列自動收納次要按鈕、月曆防裁切與滿高對話視窗）、一鍵「**高齡大字模式（Elder Mode）**」、一致化圓角／柔和陰影／`tabular-nums` 對齊／`active:scale-[0.98]` 回饋、`AccessibleBottomSheet` 焦點鎖定（Focus Trap）、全站表單 `htmlFor`/`id` 無障礙標籤與密碼顯示切換、全面 ≥ 44px 觸控熱區，以及「**深色／明亮模式（Dark / Bright Mode）**」（暖炭深色主題、完整透明度色階覆寫、QR／條碼 `.qr-light-surface` 豁免白底、防閃白腳本與裝置記憶）。
- **韌性互動與白話回饋（UX 全面健檢修復）**：新增共用 `lib/fetch-utils.ts`（`fetchWithTimeout` 18–30 秒逾時保護與 `parseJsonSafe` 防 HTML 錯誤頁崩潰）；語音轉寫區分「網路逾時／內建瀏覽器（LINE、FB、IG）／麥克風權限被拒」三種引導與一鍵文字輸入；明確區分「**帳號群組碼（FAM-...）**」與「**單人共用碼（HJZ-...）**」；浮動 Toast 固定於底部導覽列上方（區分成功／警告／錯誤）並同步顯示雲端儲存重試列；看診「稍後補登（`DEFERRED`）」可隨時重新補填回診日、離開未存草稿具確認彈窗、藥局後台下架改用行內確認取代原生 `window.confirm`。
- **前端效能最佳化與壓力測試韌性加固**：B2B 合作藥局端 `PharmacyPartnerPortal` 與 Leaflet 地圖採 `React.lazy` + `<Suspense>` 動態拆分（首次載入減少 `185.46 kB` JS / gzip `55.15 kB` 與 `10.30 kB` 地圖 CSS，並附等高骨架屏）；首頁月曆與慢箋日期索引、藥局排序與領券狀態改用 `useMemo` + `Map` $O(1)$ 查詢，雲端自動儲存 `JSON.stringify` 移入 `600ms` debounce 回呼內執行；全面完成高／中／低風險壓測修復（IndexedDB 大型離線音檔與雲端佇列持久化＋指數退避防無限重送、409 ID 三方合併＋原子 `PATCH` 領藥核銷、全站同步 `useRef` Mutex、共用圖片壓縮與 Blob URL／Canvas／麥克風／計時器回收、劑量數字正規式修正、20 筆分頁載入、以及 `GET /api/v1/ads/pharmacies` 純讀取 30s TTL 快取使 12 併發 P95 降至 `913 ms`）；單元測試通過（Cloudflare 分支 **37/37**、`main` 分支 **44/44**）。

### 🏥 合作藥局端（B2B Partner Portal）
- **QR Code／條碼優惠券核銷與漏斗**：藥師現場掃碼或輸入序號完成核銷（核銷成功自動清空輸入框、`unixepoch()` 精確比對到期日與同一 D1 `batch` 更新真實 `COUNT(*)` 核銷數、`HTTP 409` 阻擋跨店與重複核銷），即時追蹤去識別化「曝光 → 領券 → 到店核銷」轉換率。
- **門市知識庫合規管理**：管理營業時間、無障礙／親子設施與 **9 大分類**非處方日常照護用品優惠（`COMMERCE_DB` 預設 SQL **78 筆**，線上含後續新增共 **91 筆**；`main` 記憶體版內建 **68 筆**；含慢箋代領／出國一次領、隱私防火牆、操作教學、週末早晚班彙整，搭配 30 秒讀取快取），上架時自動攔截處方藥促銷違規詞與非法分類代碼。
- **Grounded-Only 溫馨簡短藥局 AI 問答**：透過 Gemini 嚴格依據 `<context>` 知識庫作答並搭配 `FormattedRagMessage.tsx` 安全渲染 `**粗體**`、行內優惠碼與 Markdown 比較表格（**零截斷**、溫馨簡短 3–6 行）；強化 `WELCOME100`／`HEALTH250`／`REST90`／`ENERGY150`／`FREESHIP` 精準加權檢索；支援急症優先勸導就醫／119、醫材護具／指示藥排除優惠碼與混合購物車試算、單一優惠碼推薦與藥師安全提醒，且 AI 不可用時提供完整無截斷降級回覆。

---

## 🛡️ AI 安全護欄、認證與法遵設計

| 防護機制 | 實作說明 |
| --- | --- |
| **密碼登入與雙重資料隔離** | Cloudflare 正式版全面啟用 `CloudAuthGate` 登入閘門（PBKDF2-SHA256 100,000 次＋SHA-256 HttpOnly Cookie Session＋`Cache-Control: no-store`＋虛擬雜湊防時序側通道）；B2B 核銷／知識庫異動強制 `PHARMACY_PARTNER` Session 與同源 CSRF、6 支 AI 端點強制家庭 Session（藥師 `403`）與上傳容量上限（音訊 10 MB／圖片 6 MB）；健康資料與商業資料實體隔離於兩座 D1 資料庫。 |
| **隱私防火牆（HTTP 400）** | `GET /api/v1/ads/pharmacies` 僅接受 `district`、`ageGroup`、`gender` 去識別化白名單；若夾帶病史、過敏或處方藥名直接回傳 `400` 拒絕服務，符合《個資法》與《藥事法》。 |
| **語音防幻覺（HTTP 422）** | 音訊過短或遇靜音、雜音、無清晰人聲時回傳 `[NO_SPEECH]` 與 `422` 提示重錄，絕不憑空編造症狀或血壓數值。 |
| **人工覆核與防誤刪機制** | AI 診後摘要預設為待覆核草稿，發布後鎖定禁止誤按「取消此診」；刪除已完成紀錄須經明確的「刪除看診紀錄」紅色確認彈窗。 |
| **優惠券通知去代碼** | 領取與重複領取提示不顯示優惠代碼，QR Code／條碼與序號僅於「已存優惠券」券面呈現，可用券自動排於已使用券之前。 |
| **API 限流、容量檢查與 PBKDF2 保護** | 共用 `checkRateLimit`（Isolate 滑動視窗）、`readBodyTextWithLimit` 前置串流位元組上限（`413`）、`sanitizeTrimmedText` 移除零寬字元、OCR 多圖總容量 `12 MB`；`/auth/register` 將 100k PBKDF2 移至所有欄位、邀請碼與 `initialState` 驗證之後並攔截 `SQLITE_CONSTRAINT`（`409`）。建議另於 Cloudflare WAF 增設邊緣 Rate Limiting Rule 強化跨節點防護。 |
| **伺服器端金鑰保護與降級** | `GEMINI_API_KEY` 嚴格隔離於伺服器端環境變數／Workers Secret；`lib/gemini.ts` 設整體 deadline 與 `maxTotalCalls ≤ 3`、`429/402` 快速失敗、移除 `INVALID_ARGUMENT` 重試，並由 `classifyGeminiErrorStatus` 統一對應 `429`（附 `Retry-After`）／`503`／`400`／`504`。 |
| **PRD 單一來源打包** | `/api/docs/prd` 透過 Vite `?raw`（Next.js webpack `asset/source`）直接打包根目錄 `PRD.md`，相容無檔案系統的 Cloudflare Workers 環境。 |

---

## 🛠️ 技術架構（Tech Stack）

- **前端框架**：Next.js 15（App Router）、React 19、TypeScript 5.9、Tailwind CSS v4、`motion`、`lucide-react`
- **地圖與視覺化**：`leaflet` + OpenStreetMap、`qrcode.react`（優惠券 QR Code）
- **AI 與語言處理**：`@google/genai`（Google Gemini API，預設 `gemini-3.5-flash-lite`）、`opencc-js`（簡轉繁台灣用語）
- **資料庫與持久化**：
  - **`cloudflare-deploy` 分支**：雙實體隔離 **Cloudflare D1**（`care-companion-health-db` 儲存帳號／Session／`family_states` 樂觀鎖雲端同步；`care-companion-commerce-db` 儲存 17 家藥局／44 筆優惠券歸因／預設 SQL **78 筆**知識庫，線上目前共 **91 筆**）＋ 裝置偏好 `localStorage`（`carecompanion_theme_mode`）
  - **`main` 分支（Google AI Studio 相容版）**：版本化 `localStorage`（`carecompanion_app_state_v14`）＋ 離線暫存佇列＋記憶體版 17 家藥局、23 筆預設優惠券／漏斗數據與 **68 筆**內建知識庫
- **部署架構（雙分支）**：
  - `main`：Next.js Standalone（`server.js`），支援 **Google AI Studio** 與 **Cloud Run／Node.js** 部署
  - `cloudflare-deploy`：透過 [`vinext`](https://github.com/cloudflare/vinext) 與 `@cloudflare/vite-plugin`／`cf` 部署至 **Cloudflare Workers**（已啟用 Logs／Traces／Issues 觀測與壓縮圖檔）

> **注意**：`cloudflare-deploy` 分支包含 `package.json` 的 `"type": "module"`、`cloudflare:workers` D1 綁定與登入閘門，**請勿將 `cloudflare-deploy` 反向合併回 `main`**，以免影響 Google AI Studio 與 CommonJS `server.js`；共用 UI 與資料皆採單檔同步並通過洩漏與型別檢查。

---

## 📂 專案目錄結構

```text
├── app/
│   ├── api/
│   │   ├── docs/prd/                   # PRD.md 單一來源下載端點（相容 Workers）
│   │   └── v1/
│   │       ├── ads/                    # 藥局白名單查詢、領券歸因與 QR Code 核銷（409 防重）
│   │       ├── audio/transcribe/       # 國台語語音轉寫 (STT) 與防幻覺攔截
│   │       ├── auth/                   # [Workers] 註冊 / 登入 / 登出 / 身分查詢
│   │       ├── family/state/           # [Workers] 家庭狀態樂觀鎖讀寫（藥師 403 隔離）
│   │       ├── pharmacy/               # Grounded-Only 精簡 RAG 問答與知識庫 CRUD
│   │       ├── prescriptions/ocr/      # 慢箋處方拍照 OCR 解析
│   │       ├── records/period-summary/ # 未看診期間家人紀錄 AI 整理
│   │       └── visits/                 # 診前提問生成微調、診後摘要與回診日換算
│   ├── globals.css                     # 暖色無障礙配色、深色主題（html.dark-mode）與 Leaflet 修正
│   ├── layout.tsx                      # 全站 Metadata、字型與防閃白主題腳本
│   └── page.tsx                        # 主應用程式入口
├── components/
│   ├── CareCompanionApp.tsx            # 主應用容器、分組設定與看診刪除／取消協調
│   ├── CloudAuthGate.tsx / CloudAccountSheet.tsx  # [Workers] 密碼登入閘門與帳號管理
│   ├── HomeHubTab.tsx                  # 首頁月曆、焦點看診卡、刪除入口與慢箋三分格
│   ├── VisitsTab.tsx                   # 3 步驟紀錄看診結果與分享流程、刪除／取消選單、劑量安全解析
│   ├── FormattedRagMessage.tsx         # 安全無 XSS Markdown 訊息與優惠碼比較表渲染器
│   ├── RealPharmacyLeafletMap.tsx / SimulatedPharmacyMap.tsx # 真實地圖與可捲動列表
│   ├── PharmacyPartnerPortal.tsx       # B2B 藥局核銷、知識庫與轉換漏斗後台
│   ├── PharmacyRagQaPanel.tsx / FloatingPharmacyHelper.tsx   # 溫馨簡短無截斷藥局 AI 問答元件
│   └── ...                             # 其他表單、彈窗、優惠券與無障礙元件
├── lib/
│   ├── api-utils.ts                    # 滑動視窗限流、前置串流 Body 上限、零寬字元清理
│   ├── calendar-utils.ts               # 17 家藥局座標、距離格式、月曆與慢箋日期索引純函式
│   ├── family-merge.ts                 # [Workers] HTTP 409 依紀錄 ID 三方合併工具
│   ├── fetch-utils.ts                  # 共用請求逾時控制（AbortController）與安全 JSON 解析
│   ├── gemini.ts                       # Gemini 呼叫上限 (≤3)、Deadline、錯誤碼分類與逾時控制
│   ├── health-auth.ts / health-db.ts   # [Workers] PBKDF2 驗證、Session 與健康 D1（含原子領藥 PATCH）
│   ├── home-utils.ts                   # 首頁排序分區、未讀計算與刪除看診清理純函式
│   ├── image-compress.ts               # 共用圖片壓縮工具（≤5MB、Blob URL 與 Canvas 歸零回收）
│   ├── nhi-calculator.ts               # 健保慢箋期程計算、快取 Intl 格式器與高熵配對碼
│   ├── offline-audio-db.ts             # IndexedDB 大型離線音檔與雲端版離線佇列持久化
│   ├── pharmacy-commerce-db.ts         # 合作藥局（30s 快取）、批次領券與 unixepoch 原子核銷
│   ├── pharmacy-rag-db.ts              # 藥局服務知識庫（30s 快取）、合規過濾與優惠碼加權檢索
│   ├── resilience.test.ts              # 錯誤分類、零寬清理、限流、三方合併與高熵碼測試
│   ├── seed-data.ts                    # 預設家庭資料（含 2027/01/06 Demo 期間排程與慢箋）
│   ├── storage.ts                      # 本機持久化（v14、回報 QuotaExceeded）與離線佇列管理
│   └── test-personas.ts                # 5 組角色權限設定（4 位家庭端＋1 位藥師）
├── migrations/ & migrations-health/    # [Workers] 雙 D1 結構、17 家藥局與 0008 唯一索引 SQL
├── public/images/                      # App Icon 與 17 張已壓縮台北市社區藥局情境圖檔
├── PRD.md / WBS.md                     # 產品需求規格書（v2.1）與工作分解結構（v2.0）
└── server.js                           # Node / Cloud Run Standalone 啟動器
```

---

## 🚀 本機啟動指南（Quick Start）

### 1. 環境需求
- Node.js 20+（Cloudflare `cf` CLI 需 Node.js 22.18+）
- 一組有效的 [Google Gemini API Key](https://aistudio.google.com/apikey)

### 2. 安裝相依套件與設定環境變數
```bash
npm install
cp .env.example .env.local
```
在 `.env.local` 中填入您的金鑰：
```env
GEMINI_API_KEY="你的_GEMINI_API_KEY"
```

### 3. 啟動與常用指令

**Next.js（`main` 分支）**
```bash
npm run dev          # 啟動開發伺服器 (http://localhost:3000)
npm run build        # 建置正式環境版本
npm run start        # 以 Standalone 模式啟動伺服器 (node server.js)
npm run lint         # 執行 ESLint 程式碼檢查
```

**Cloudflare Workers（`cloudflare-deploy` 分支）**
```bash
npm run dev:vinext     # 啟動 vinext 開發伺服器 (port 3001)
npm run build:vinext   # 建置 Cloudflare Workers 輸出
npm run deploy:vinext  # 建置並部署至 Cloudflare Workers
```
設定正式環境 API 金鑰（Secrets 不會被重新部署覆蓋）：
```bash
npx wrangler secret put GEMINI_API_KEY --name care-companion-tool
```

---

## 🧪 預設角色與 Demo 測試資料

- **家庭照護端（4 位林家成員，共用家庭群組）**：
  - **林雅婷（主照顧者｜大女兒）**：統籌林阿嬤健康檔案、檢視摘要、慢箋進度與已領優惠券（`CARE-DAAN-8821`）
  - **林志豪（共同照顧者｜二兒子）**：本次陪診人、過敏警示與陪診錄音
  - **陳美玲（共同照顧者｜二媳婦）**：慢箋拍照 OCR、已完成領藥紀錄與日常關懷紀錄
  - **林阿嬤（就醫本人｜長輩協作）**：高齡大字模式、國台語語音紀錄與自述病史本人確認
- **合作藥局端（1 位 B2B 藥師）**：
  - **秀秀藥師**：綁定安康鄰里社區藥局（大安仁愛店），可核銷優惠券、阻擋跨店代碼、檢視漏斗與管理知識庫（存取家庭健康 API 回傳 `HTTP 403`）
- **2027/01/06 Demo 期間資料**（Cloudflare D1 與 `seed-data.ts` 同步內建）：
  - 涵蓋 `2027-01-04`（仁愛家醫科，綠燈已發布）、`2027-01-06`（台大心臟內科黃燈＋榮總復健科紅燈，支援同日多診切換）、`2027-01-07`（國泰眼科）、`2027-01-11`（國泰新陳代謝科），並附血脂控制慢箋與 4 則日常觀察紀錄。
- **使用小提示**：
  - **Cloudflare 正式版**：所有帳號切換須登出後重新輸入密碼驗證（基於安全考量，文件不記載任何密碼或個人 Email）。
  - **Google AI Studio（`main`）**：支援角色切換器；拉取新版後若看到舊快取，請至右上角**設定 → 還原預設資料**載入最新 Demo 資料。

---

## ⚠️ 免責聲明

- **醫療資訊免責**：本專案之 AI 語音轉寫、看診摘要、期間狀態整理與藥局小幫手功能僅供家庭照護紀錄整理與日常非處方資訊輔助，**不構成任何醫療診斷、治療建議或處方指示**。實際用藥與醫療決策請務必以醫師醫囑、醫院單據及現場執業藥師專業指示為準。
- **虛構藥局資料聲明**：目前系統內建之 **17 家合作藥局資料**（包含門市名稱、地址、座標、電話、營業時間、門市圖片、優惠券、核銷漏斗數據與知識庫內容）**均為虛構之示範用假資料**，僅供功能展示與流程驗證使用，不代表真實合作藥局或實際有效之優惠活動。

---

*註：Cloudflare 正式版（`cloudflare-deploy`）使用雙實體隔離 Cloudflare D1 持久化儲存；`main` 分支則保留 `localStorage` 與記憶體示範資料層，以維持 Google AI Studio 零設定預覽相容性。*
