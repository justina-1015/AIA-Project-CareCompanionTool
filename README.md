<p align="center">
  <img src="./public/app-icon.png" alt="好家在 CareCompanion Icon" width="96" height="96" />
</p>

<h1 align="center">好家在 CareCompanion</h1>

<p align="center">
  <strong>全齡家庭陪診與用藥領藥協作服務 — 讓輪班陪診不漏接、慢箋領藥不撲空。</strong>
</p>

打造台灣跨代家庭的「**日常觀察 → 診前提問 → 紀錄看診結果 → 一鍵分享家屬 → 慢箋領藥提醒**」一站式協作平台，並透過嚴格的零病史隱私防火牆，合規串聯社區健保藥局 B2B2C 服務。

- **線上展示（Cloudflare Workers）**：https://care-companion-tool.wangyuxiu233.workers.dev/
- **產品規格文件**：[`PRD.md`](./PRD.md)（線上端點：`/api/docs/prd`）｜[`WBS.md`](./WBS.md)

---

## ✨ 核心功能亮點

### 👨‍👩‍👧‍👦 家庭照護端（Consumer Portal）
- **國台語極速語音轉寫**：支援台灣國語、台語與國台語夾雜口述，透過 Gemini 輕量模型與 `opencc-js` 轉寫為 100% 台灣繁體中文，免除長輩打字門檻。
- **未看診期間狀態整理**：彙整家人共同紀錄，透過 AI 一鍵整理就診前期間變化摘要（`/api/v1/records/period-summary`）。
- **單頁看診與 AI 整理**：陪診前可依觀察紀錄與過敏資訊生成並微調醫師提問清單；陪診錄音或文字一鍵整理為結構化摘要並自動換算回診相對日期；覆核發布後自動寫入家人動態並鎖定禁止取消此診。
- **健保慢箋 OCR ＋ 防重複領藥鎖**：拍照 OCR 解析處方箋，自動推算健保「提前 10 天」領藥區間與三次期程，內建 `409 Conflict` 防重複領藥機制，避免兩位家人重複跑藥局。
- **自述病史本人雙向確認**：家屬代編成年人病史或過敏史時先存為草稿，須經就醫本人確認無誤後才正式生效。
- **全齡無障礙設計**：支援 360px 窄螢幕與一鍵「高齡大字模式（Elder Mode）」，自動切換單欄排版並加大觸控熱區（≥ 44px）。

### 🏥 合作藥局端（B2B Partner Portal）
- **QR Code／條碼優惠券核銷與漏斗**：藥師現場掃碼或輸入序號完成核銷（阻擋跨店代碼），即時追蹤去識別化「曝光 → 領券 → 到店核銷」轉換率。
- **門市知識庫合規管理**：管理營業時間、無障礙／親子設施與非處方日常照護用品優惠，上架時自動攔截處方藥促銷違規詞。
- **Grounded-Only 藥局 RAG 問答**：僅依據門市已上架資料作答並附引用來源，遇醫療診斷、停藥或調藥提問立即觸發安全轉介（非醫療諮詢）。

---

## 🛡️ AI 安全護欄與法遵設計

| 防護機制 | 實作說明 |
| --- | --- |
| **隱私防火牆（HTTP 400）** | `GET /api/v1/ads/pharmacies` 僅接受 `district`、`ageGroup`、`gender` 去識別化白名單；若夾帶病史、過敏或處方藥名直接回傳 `400` 拒絕服務，符合《個資法》與《藥事法》。 |
| **語音防幻覺（HTTP 422）** | 音訊過短或遇靜音、雜音、無清晰人聲時回傳 `[NO_SPEECH]` 與 `422` 提示重錄，絕不憑空編造症狀或血壓數值。 |
| **人工覆核與紀錄鎖定** | AI 診後摘要預設為待覆核草稿，經家屬確認發布後即鎖定禁止取消此診。 |
| **伺服器端金鑰保護與降級** | `GEMINI_API_KEY` 嚴格隔離於伺服器端環境變數／Workers Secret，內建 `gemini-3.5-flash-lite` 優先多模型降級、標準／Vertex 端點備援與 15 秒單次逾時保護（STT）。 |
| **PRD 單一來源打包** | `/api/docs/prd` 透過 Vite `?raw`（Next.js webpack `asset/source`）直接打包根目錄 `PRD.md`，相容無檔案系統的 Cloudflare Workers 環境。 |

---

## 🛠️ 技術架構（Tech Stack）

- **前端框架**：Next.js 15（App Router）、React 19、TypeScript、Tailwind CSS v4、`motion`、`lucide-react`
- **AI 與語言處理**：`@google/genai`（Google Gemini API，預設 `gemini-3.5-flash-lite`）、`opencc-js`（簡轉繁台灣用語）
- **實用套件**：`qrcode.react`（優惠券 QR Code）
- **狀態與持久化**：版本化 `localStorage`（`carecompanion_app_state_v14`）＋ 離線操作暫存佇列
- **部署架構（雙分支）**：
  - `main`：Next.js Standalone（`server.js`），支援 **Google AI Studio** 雙向同步與 **Cloud Run／Node.js** 部署
  - `cloudflare-deploy`：透過 [`vinext`](https://github.com/cloudflare/vinext) 與 `@cloudflare/vite-plugin`／`cf` 部署至 **Cloudflare Workers**（已啟用 Logs／Traces／Issues 觀測與靜態圖片壓縮）

> **注意**：`cloudflare-deploy` 分支包含 `package.json` 的 `"type": "module"` 與 vinext／Cloudflare 套件，**請勿將 `cloudflare-deploy` 反向合併回 `main`**，以免影響 `main` 分支的 CommonJS `server.js`。

---

## 📂 專案目錄結構

```text
├── app/
│   ├── api/
│   │   ├── docs/prd/                  # PRD.md 單一來源下載端點（相容 Workers）
│   │   └── v1/
│   │       ├── ads/                   # 藥局白名單查詢、領券歸因與 QR Code 核銷
│   │       ├── audio/transcribe/      # 國台語語音轉寫 (STT) 與防幻覺攔截
│   │       ├── pharmacy/              # Grounded-Only 藥局 RAG 問答與知識庫管理
│   │       ├── prescriptions/ocr/     # 慢箋處方拍照 OCR 解析
│   │       ├── records/period-summary/# 未看診期間家人紀錄 AI 整理
│   │       └── visits/                # 診前提問生成微調、診後摘要與回診日換算
│   ├── globals.css                    # 全站配色與無障礙樣式
│   ├── layout.tsx                     # 全站 Metadata、字型與 Viewport 設定
│   └── page.tsx                       # 主應用程式入口
├── components/                        # 家庭端、B2B 藥局端、模擬地圖、高齡大字元件
├── hooks/                             # 共用 React Hooks
├── lib/
│   ├── gemini.ts                      # Gemini 多模型降級、端點備援與逾時控制
│   ├── nhi-calculator.ts              # 健保慢箋提前 10 天領藥區間演算法
│   ├── pharmacy-commerce-db.ts        # 去識別化合作藥局與優惠碼核銷示範資料層
│   ├── pharmacy-rag-db.ts             # 藥局服務知識庫與合規檢索層
│   ├── storage.ts                     # 本機持久化（v14）與離線佇列管理
│   ├── seed-data.ts                   # 精簡家庭與醫療預設測試資料
│   └── test-personas.ts               # 5 組測試角色權限設定（4 位家庭端＋1 位藥師）
├── public/images/                     # App Icon 與已最佳化之社區藥局情境圖檔
├── types/raw.d.ts                     # Markdown ?raw 匯入型別宣告
├── PRD.md / WBS.md                    # 產品需求規格與工作分解結構文件
└── server.js                          # Node / Cloud Run Standalone 啟動器
```

---

## 🚀 本機啟動指南（Quick Start）

### 1. 環境需求
- Node.js 20+
- 一組有效的 [Google Gemini API Key](https://aistudio.google.com/apikey)

### 2. 安裝相依套件
```bash
npm install
```

### 3. 設定環境變數
複製 `.env.example` 並命名為 `.env.local`：
```bash
cp .env.example .env.local
```
在 `.env.local` 中填入你的 Gemini API Key：
```env
GEMINI_API_KEY="你的_GEMINI_API_KEY"
```

### 4. 啟動開發伺服器
```bash
npm run dev
```
開啟瀏覽器前往 `http://localhost:3000` 即可開始體驗。

### 其他常用指令

**Next.js（`main` 分支）**
```bash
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

## 🧪 內建角色切換測試（Demo Sandbox）

畫面右上角／選單內建測試角色切換器，無須註冊即可一鍵體驗不同權限視角：

- **家庭照護端（4 位林家成員）**：
  - **角色 01｜林雅婷（42）**：主照顧者｜大女兒 — 統籌林阿嬤健康檔案、查看 AI 看診摘要、慢箋進度與已領優惠券（`CARE-DAAN-8821`）
  - **角色 02｜林志豪（38）**：共同照顧者｜二兒子 — 本次陪診人、過敏警示與陪診錄音
  - **角色 03｜陳美玲（36）**：共同照顧者｜二媳婦 — 慢箋拍照 OCR、已完成領藥紀錄與日常關懷紀錄
  - **角色 04｜林阿嬤（71）**：就醫本人｜長輩協作 — 預設開啟「高齡大字模式」、國台語語音紀錄與自述病史本人確認
- **合作藥局端（1 位 B2B 藥師）**：
  - **角色 05｜秀秀藥師（42）**：安康鄰里社區藥局（大安仁愛店）— 體驗 QR Code 優惠券核銷（`CARE-DAAN-8821`）、拒絕跨店代碼、去識別化轉換漏斗與門市知識庫合規管理

> 亦可使用「新增使用者」自行建立測試帳號，驗證建立本人與未成年兒童檔案的雙向確認與法定代理人同意流程。

---

## ⚠️ 免責聲明

本專案之 AI 語音轉寫、看診摘要、期間狀態整理與藥局小幫手功能僅供家庭照護紀錄整理與日常非處方資訊輔助，**不構成任何醫療診斷、治療建議或處方指示**。實際用藥與醫療決策請務必以醫師醫囑、醫院單據及現場執業藥師專業指示為準。

---

*註：目前合作藥局知識庫與優惠碼核銷採用記憶體內示範資料（`pharmacy-rag-db.ts`、`pharmacy-commerce-db.ts`），於無伺服器環境重啟後會重置；正式營運時建議改接持久資料庫（例如 Cloudflare D1 或 KV）。*
