'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  BarChart3,
  BookOpen,
  CheckCircle2,
  Loader2,
  MapPin,
  MessageSquare,
  Moon,
  Plus,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  SlidersHorizontal,
  Store,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import PharmacyRagQaPanel from './PharmacyRagQaPanel';
import {
  AccessibleAlert,
  AccessibleButton,
  AccessibleCard,
} from './ui/AccessiblePrimitives';
import {
  fetchWithTimeout,
  isAbortOrTimeoutError,
  parseJsonSafe,
} from '@/lib/fetch-utils';
import { formatDateTimeTw } from '@/lib/nhi-calculator';
import type { TestPersona } from '@/lib/test-personas';
import {
  NON_RX_PRODUCT_CATEGORY_OPTIONS,
  type CaregiverMember,
  type ClaimedAttribution,
  type NonRxProduct,
  type PartnerTab,
  type PharmacyAnalyticsSummary,
  type PharmacyKnowledgeCategory,
  type PharmacyKnowledgeDoc,
  type PharmacyPartner,
} from '@/lib/types';

interface PharmacyPartnerPortalProps {
  currentUser: CaregiverMember;
  activePersona: TestPersona;
  claimedCoupons: ClaimedAttribution[];
  elderMode: boolean;
  themeMode?: 'light' | 'dark';
  onToggleThemeMode?: () => void;
  onCouponRedeemed: (attribution: ClaimedAttribution) => void;
  onOpenPersonaSheet: () => void;
  onOpenSettingsSheet: () => void;
  onKnowledgeMutated: () => void;
  children?: React.ReactNode;
}

const PARTNER_NAV_ITEMS: Array<{
  id: PartnerTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'redeem', label: '掃碼核銷', icon: ScanLine },
  { id: 'knowledge', label: '門市資訊上架', icon: Upload },
  { id: 'qa', label: '門市問答', icon: MessageSquare },
];

const CATEGORY_OPTIONS: Array<{
  value: PharmacyKnowledgeCategory;
  label: string;
  placeholderNote: string;
}> = [
  {
    value: 'NON_RX_PRODUCTS',
    label: '最新上架：合法非處方照護用品',
    placeholderNote: '例：憑碼折抵 $100（門市價 $880）',
  },
  {
    value: 'BUSINESS_HOURS',
    label: '最新公告：營業時間／假日調劑時段',
    placeholderNote: '例：週日 09:00–13:00 加開慢箋領藥',
  },
  {
    value: 'CHRONIC_RX_RULES',
    label: '慢箋預約與家屬代領新規則',
    placeholderNote: '例：提前 2 天來電預約到店免等',
  },
  {
    value: 'FACILITIES',
    label: '無障礙／親子友善設施更新',
    placeholderNote: '例：新增電動門斜坡與輪椅專屬候藥位',
  },
  {
    value: 'PROMO_AND_GUIDE',
    label: '最新優惠碼活動規則與門市說明',
    placeholderNote: '例：出示 QR/條碼滿千折百（14天內有效）',
  },
];

const CATEGORY_LABEL_MAP: Record<PharmacyKnowledgeCategory, string> = {
  BUSINESS_HOURS: '營業時間與時段',
  CHRONIC_RX_RULES: '慢箋預約規則',
  FACILITIES: '無障礙／親子設施',
  NON_RX_PRODUCTS: '合法非處方用品',
  PROMO_AND_GUIDE: '優惠規則與說明',
};

const STORE_FALLBACK_NAME: Record<string, string> = {
  'ph-daan-01': '安康鄰里社區藥局（大安仁愛店）',
  'ph-daan-02': '仁愛康健社區藥局（大安信義店）',
  'ph-daan-03': '敦南樂齡健康藥局（大安科技店）',
  'ph-daan-04': '忠孝長青社區藥局（東區敦化店）',
  'ph-xinyi-01': '松德安心藥局（信義松德店）',
  'ph-zz-01': '南門仁和健保藥局（中正紀念堂店）',
  'ph-zs-01': '松江好鄰居藥局（中山南京店）',
  'ph-songshan-01': '民生幸福社區藥局（松山民生店）',
  'ph-songshan-02': '八德康平健保藥局（松山饒河店）',
  'ph-neihu-01': '瑞光樂活社區藥局（內湖港墘店）',
  'ph-neihu-02': '東湖安心健保藥局（內湖康寧店）',
  'ph-shilin-01': '天母和風社區藥局（士林忠誠店）',
  'ph-beitou-01': '石牌仁心健保藥局（北投榮總店）',
  'ph-wanhua-01': '龍山護康社區藥局（萬華廣州店）',
  'ph-datong-01': '雙連日安健保藥局（大同民生店）',
  'ph-nangang-01': '南港春陽社區藥局（南港軟體店）',
  'ph-wenshan-01': '景美家安健保藥局（文山景中店）',
};

export default function PharmacyPartnerPortal({
  currentUser,
  activePersona,
  claimedCoupons,
  elderMode,
  themeMode = 'light',
  onToggleThemeMode,
  onCouponRedeemed,
  onOpenPersonaSheet,
  onOpenSettingsSheet,
  onKnowledgeMutated,
  children,
}: PharmacyPartnerPortalProps) {
  const pharmacyId = currentUser.linkedPharmacyId ?? 'ph-daan-01';
  const [activeTab, setActiveTab] = useState<PartnerTab>('redeem');

  // Strictly pharmacy-scoped redeem & analytics state
  const [storeInfo, setStoreInfo] = useState<PharmacyPartner | null>(null);
  const [scanInput, setScanInput] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [redeemFeedback, setRedeemFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [analytics, setAnalytics] = useState<PharmacyAnalyticsSummary[]>([]);
  const [recentAttributions, setRecentAttributions] = useState<ClaimedAttribution[]>(
    []
  );
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

  // Strictly pharmacy-scoped RAG Knowledge Base state
  const [kbDocs, setKbDocs] = useState<PharmacyKnowledgeDoc[]>([]);
  const [loadingKb, setLoadingKb] = useState(false);
  const [kbCategory, setKbCategory] =
    useState<PharmacyKnowledgeCategory>('NON_RX_PRODUCTS');
  const [kbProductCat, setKbProductCat] =
    useState<NonRxProduct['category']>('ELDER_CARE');
  const [kbTitle, setKbTitle] = useState('');
  const [kbContent, setKbContent] = useState('');
  const [kbPriceOrOffer, setKbPriceOrOffer] = useState('');
  const [kbKeywords, setKbKeywords] = useState('');
  const [syncToCard, setSyncToCard] = useState(true);
  const [uploadingKb, setUploadingKb] = useState(false);
  const [confirmDeleteDocId, setConfirmDeleteDocId] = useState<string | null>(
    null
  );
  const [initialLoadError, setInitialLoadError] = useState<string | null>(null);
  const [kbFeedback, setKbFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const storeName =
    storeInfo?.name ?? STORE_FALLBACK_NAME[pharmacyId] ?? '合作社區藥局';
  const storeDistrict = storeInfo?.district ?? '台北市大安區';
  const personaDisplayName =
    currentUser.displayName ||
    activePersona.name.split('（')[0].trim() ||
    '合作藥師';

  const fetchAnalytics = useCallback(async () => {
    setLoadingAnalytics(true);
    try {
      const res = await fetchWithTimeout(
        `/api/v1/ads/conversions/redeem?pharmacyId=${encodeURIComponent(pharmacyId)}`,
        { credentials: 'same-origin', cache: 'no-store' },
        18_000
      );
      const data = await parseJsonSafe<{
        pharmacy?: PharmacyPartner | null;
        metrics?: PharmacyAnalyticsSummary[];
        recentAttributions?: ClaimedAttribution[];
        error?: string;
      }>(res);
      if (res.ok) {
        setInitialLoadError(null);
        setStoreInfo(data.pharmacy ?? null);
        setAnalytics(data.metrics ?? []);
        setRecentAttributions(data.recentAttributions ?? []);
      } else {
        setRedeemFeedback({
          type: 'error',
          message: data.error || '讀取統計資料失敗，請重新整理或確認登入狀態。',
        });
      }
    } catch (err) {
      setRedeemFeedback({
        type: 'error',
        message: isAbortOrTimeoutError(err)
          ? '讀取統計資料逾時，請確認網路後重試。'
          : '網路連線異常，暫時無法讀取統計資料。',
      });
    } finally {
      setLoadingAnalytics(false);
    }
  }, [pharmacyId]);

  const fetchKnowledge = useCallback(async () => {
    setLoadingKb(true);
    try {
      const res = await fetchWithTimeout(
        `/api/v1/pharmacy/knowledge?pharmacyId=${encodeURIComponent(
          pharmacyId
        )}&includePlatformGuide=false`,
        { credentials: 'same-origin', cache: 'no-store' },
        18_000
      );
      const data = await parseJsonSafe<{
        docs?: PharmacyKnowledgeDoc[];
        error?: string;
      }>(res);
      if (res.ok) {
        setInitialLoadError(null);
        setKbDocs(data.docs ?? []);
      } else {
        setKbFeedback({
          type: 'error',
          message: data.error || '讀取門市資訊清單失敗，請稍後再試。',
        });
      }
    } catch (err) {
      setKbFeedback({
        type: 'error',
        message: isAbortOrTimeoutError(err)
          ? '讀取門市資訊逾時，請確認網路後重試。'
          : '網路連線異常，暫時無法讀取門市資訊。',
      });
    } finally {
      setLoadingKb(false);
    }
  }, [pharmacyId]);

  // Load strictly scoped store data for this pharmacyId
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const [analyticsRes, kbRes] = await Promise.all([
          fetchWithTimeout(
            `/api/v1/ads/conversions/redeem?pharmacyId=${encodeURIComponent(pharmacyId)}`,
            { credentials: 'same-origin', cache: 'no-store' },
            18_000
          ),
          fetchWithTimeout(
            `/api/v1/pharmacy/knowledge?pharmacyId=${encodeURIComponent(
              pharmacyId
            )}&includePlatformGuide=false`,
            { credentials: 'same-origin', cache: 'no-store' },
            18_000
          ),
        ]);
        if (cancelled) return;
        let hadErr = false;
        if (analyticsRes.ok) {
          const data = await parseJsonSafe<{
            pharmacy?: PharmacyPartner | null;
            metrics?: PharmacyAnalyticsSummary[];
            recentAttributions?: ClaimedAttribution[];
          }>(analyticsRes);
          setStoreInfo(data.pharmacy ?? null);
          setAnalytics(data.metrics ?? []);
          setRecentAttributions(data.recentAttributions ?? []);
        } else {
          hadErr = true;
        }
        if (kbRes.ok) {
          const data = await parseJsonSafe<{
            docs?: PharmacyKnowledgeDoc[];
          }>(kbRes);
          setKbDocs(data.docs ?? []);
        } else {
          hadErr = true;
        }
        setInitialLoadError(
          hadErr ? '部分門市資料暫時無法載入，請點擊「重新載入」。' : null
        );
      } catch (err) {
        if (!cancelled) {
          setInitialLoadError(
            isAbortOrTimeoutError(err)
              ? '載入門市資料逾時，請確認網路後重試。'
              : '網路連線異常，暫時無法載入門市資料。'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pharmacyId]);

  const redeemingRef = useRef(false);
  const uploadingKbRef = useRef(false);

  const executeRedeem = async (codeToRedeem: string) => {
    const cleanCode = codeToRedeem.trim().toUpperCase();
    if (!cleanCode || redeemingRef.current) return;
    redeemingRef.current = true;
    setRedeeming(true);
    setRedeemFeedback(null);

    try {
      const res = await fetchWithTimeout(
        '/api/v1/ads/conversions/redeem',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            couponCode: cleanCode,
            pharmacyId,
          }),
        },
        18_000
      );
      const data = await parseJsonSafe<{
        errorCode?: string;
        error?: string;
        attribution?: ClaimedAttribution;
        analytics?: {
          metrics?: PharmacyAnalyticsSummary[];
          recentAttributions?: ClaimedAttribution[];
        };
      }>(res);
      if (!res.ok || !data.attribution) {
        setRedeemFeedback({
          type: 'error',
          message:
            data.errorCode === 'PHARMACY_MISMATCH'
              ? data.error || '非本店優惠碼'
              : data.error || '核銷失敗',
        });
      } else {
        onCouponRedeemed(data.attribution);
        setScanInput('');
        setAnalytics(data.analytics?.metrics ?? []);
        setRecentAttributions(data.analytics?.recentAttributions ?? []);
        setRedeemFeedback({
          type: 'success',
          message: `掃描核銷成功！代碼 ${data.attribution.couponCode} 已記入「${data.attribution.pharmacyName}」匿名核銷紀錄。`,
        });
      }
    } catch (err) {
      setRedeemFeedback({
        type: 'error',
        message: isAbortOrTimeoutError(err)
          ? '核銷請求逾時，請確認紀錄狀態後再試。'
          : '網路連線異常，核銷作業暫時無法完成，請稍後重試。',
      });
    } finally {
      redeemingRef.current = false;
      setRedeeming(false);
    }
  };

  const handleUploadKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingKbRef.current) return;
    uploadingKbRef.current = true;
    setKbFeedback(null);
    setUploadingKb(true);

    try {
      const res = await fetchWithTimeout(
        '/api/v1/pharmacy/knowledge',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            pharmacyId,
            category: kbCategory,
            title: kbTitle,
            content: kbContent,
            priceOrOfferNote: kbPriceOrOffer,
            keywords: kbKeywords
              .split(/[,，、\s]+/)
              .map((k) => k.trim())
              .filter(Boolean),
            updatedBy: currentUser.displayName,
            syncToRecommendationCard: syncToCard,
            productCategory: kbProductCat,
          }),
        },
        20_000
      );
      const data = await parseJsonSafe<{
        error?: string;
        docs?: PharmacyKnowledgeDoc[];
      }>(res);
      if (!res.ok) {
        setKbFeedback({
          type: 'error',
          message: data.error || '上架失敗，請檢查欄位內容。',
        });
      } else {
        setKbDocs(data.docs ?? []);
        setKbTitle('');
        setKbContent('');
        setKbPriceOrOffer('');
        setKbKeywords('');
        onKnowledgeMutated();
        setKbFeedback({
          type: 'success',
          message: `已成功上架至「${storeName}」並即時生效！`,
        });
      }
    } catch (err) {
      setKbFeedback({
        type: 'error',
        message: isAbortOrTimeoutError(err)
          ? '上架等待較久已逾時，請確認網路後再試。'
          : '網路連線異常，上架失敗，請稍後重試。',
      });
    } finally {
      uploadingKbRef.current = false;
      setUploadingKb(false);
    }
  };

  const handleDeleteKnowledge = async (docId: string) => {
    setConfirmDeleteDocId(null);
    try {
      const res = await fetchWithTimeout(
        `/api/v1/pharmacy/knowledge?docId=${encodeURIComponent(
          docId
        )}&pharmacyId=${encodeURIComponent(pharmacyId)}`,
        { method: 'DELETE', credentials: 'same-origin' },
        18_000
      );
      const data = await parseJsonSafe<{
        docs?: PharmacyKnowledgeDoc[];
        error?: string;
      }>(res);
      if (!res.ok) {
        setKbFeedback({
          type: 'error',
          message: data.error || '下架失敗，請稍後再試。',
        });
        return;
      }
      setKbDocs(data.docs ?? []);
      onKnowledgeMutated();
      setKbFeedback({
        type: 'success',
        message: '已成功下架該筆門市資訊。',
      });
    } catch (err) {
      setKbFeedback({
        type: 'error',
        message: isAbortOrTimeoutError(err)
          ? '下架等待較久已逾時，請稍後再試。'
          : '網路連線異常，下架失敗，請稍後再試。',
      });
    }
  };

  const myMetric = analytics.find((m) => m.pharmacyId === pharmacyId);
  // Strictly filter claimedCoupons to ONLY THIS pharmacy!
  const ownClaimedCoupons = claimedCoupons.filter(
    (c) => c.pharmacyId === pharmacyId
  );
  const activeScannableCodes = [
    ...recentAttributions,
    ...ownClaimedCoupons.filter(
      (c) => !recentAttributions.some((r) => r.couponCode === c.couponCode)
    ),
  ].slice(0, 6);
  const newestUploadedDoc = kbDocs.find((d) => d.isNewlyUploaded);
  const selectedCategoryMeta =
    CATEGORY_OPTIONS.find((c) => c.value === kbCategory) ?? CATEGORY_OPTIONS[0];

  return (
    <div
      className={`h-full w-full bg-[#F5EDE4] xl:py-4 xl:px-4 flex items-center justify-center overflow-hidden ${
        elderMode ? 'elder-mode' : ''
      }`}
    >
      {/* Responsive App Shell: Full-bleed Mobile & Tablet + Framed Desktop */}
      <div className="relative w-full h-full xl:max-w-[1160px] xl:h-[calc(100dvh-2rem)] xl:max-h-[920px] xl:rounded-[28px] xl:border xl:border-[#EFE6DD] xl:shadow-[0_20px_56px_rgba(43,45,66,0.12)] flex flex-col overflow-hidden bg-[#FFFBF7] text-[#2B2D42]">
        {/* 1. Compact Single-Row Pharmacy Partner Header (ZERO Patient Names!) */}
        <header className="shrink-0 z-30 bg-[#FFFFFF] border-b border-[#EFE6DD]">
          <div className="max-w-5xl mx-auto px-3.5 md:px-6 min-h-[64px] md:min-h-[72px] py-2 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2.5 min-w-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/app-icon.png"
                alt="好家在 CareCompanion"
                width={36}
                height={36}
                className="h-9 w-9 rounded-xl object-cover shadow-sm shrink-0"
              />
              <span className="flex flex-col min-w-0">
                <span className="text-xl font-extrabold tracking-tight text-[#2B2D42] leading-none truncate">
                  好家在
                </span>
                <span className="text-xs font-bold text-[#E07A38] mt-1 leading-none truncate">
                  合作藥局端
                </span>
              </span>
            </div>

            {/* Right: Compact Role Name Capsule + Settings Button (Single Row) */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenPersonaSheet}
                title={`帳號：${personaDisplayName}`}
                aria-label={`目前帳號 ${personaDisplayName}`}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 sm:px-3 rounded-full border border-[#F6D5BE] bg-[#FFF4EC] text-[#C05621] font-extrabold text-xs sm:text-sm hover:bg-[#FFE8D6] active:scale-95 transition-all shrink-0 max-w-[150px] sm:max-w-[200px]"
              >
                <Store className="h-4 w-4 text-[#E07A38] shrink-0" aria-hidden="true" />
                <span className="truncate whitespace-nowrap">
                  {personaDisplayName}
                </span>
              </button>

              {onToggleThemeMode && (
                <button
                  type="button"
                  onClick={onToggleThemeMode}
                  aria-label={themeMode === 'dark' ? '切換為明亮模式' : '切換為深色模式'}
                  title={themeMode === 'dark' ? '切換為明亮模式' : '切換為深色模式'}
                  className="h-11 w-11 rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] text-[#2B2D42] flex items-center justify-center hover:bg-[#FFFBF7] active:scale-95 transition-all shrink-0"
                >
                  {themeMode === 'dark' ? (
                    <Sun className="h-5 w-5 text-[#F6A468]" aria-hidden="true" />
                  ) : (
                    <Moon className="h-5 w-5 text-[#6B7280]" aria-hidden="true" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={onOpenSettingsSheet}
                aria-label="開啟功能設定"
                className="h-11 w-11 rounded-xl border border-[#EFE6DD] bg-[#FFFFFF] text-[#2B2D42] flex items-center justify-center hover:bg-[#FFFBF7] active:scale-95 transition-all shrink-0"
              >
                <SlidersHorizontal className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Strictly Isolated Store Identity Strip */}
          <div className="border-t border-[#EFE6DD] bg-[#FFFBF7]">
            <div className="max-w-5xl mx-auto px-3.5 md:px-6 py-2 space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs md:text-sm">
                <span className="font-bold text-[#2B2D42] truncate">{storeName}</span>
                <span className="font-semibold text-[#1F7A6F] shrink-0">
                  {currentUser.displayName}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1F7A6F]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  僅存取本店營運資料 · 與他店及病患個資完全隔離
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* 2. Scrollable Partner Workspace */}
        <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain">
          <div className="max-w-5xl mx-auto px-3.5 md:px-6 py-4 md:py-6 pb-8 space-y-5">
            {initialLoadError && (
              <AccessibleAlert
                tone="rose"
                action={
                  <button
                    type="button"
                    onClick={() => {
                      void fetchAnalytics();
                      void fetchKnowledge();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#F5EDE4] hover:bg-[#ECE0D3] text-[#2B2D42] px-4 min-h-[44px] text-sm font-bold"
                  >
                    <RefreshCw className="h-4 w-4 shrink-0" />
                    <span>重新載入</span>
                  </button>
                }
              >
                {initialLoadError}
              </AccessibleAlert>
            )}
            {storeInfo && (
              <div className="rounded-2xl border border-[#E6DFD3] bg-[#FFFEFC] px-3.5 py-2.5 text-xs text-[#5B6874] flex items-start gap-2">
                <MapPin className="h-4 w-4 text-[#B5653B] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-bold text-[#24313C]">{storeInfo.address}</p>
                  <p className="tabular-nums mt-0.5">
                    {storeInfo.phone} · {storeInfo.businessHours}
                  </p>
                </div>
              </div>
            )}

            <AnimatePresence mode="wait">
              <motion.div
                key={`${pharmacyId}-${activeTab}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-5"
              >
                {/* TAB 1: SCAN & REDEEM + OWN-STORE ANALYTICS */}
                {activeTab === 'redeem' && (
                  <div className="space-y-5">
                    {/* Mobile 2x2 / Tablet 4-col KPI Grid */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
                      <AccessibleCard className="p-3.5 space-y-0.5">
                        <p className="text-xs font-semibold text-[#5B6874]">
                          本店曝光次數
                        </p>
                        <p className="text-2xl font-bold font-mono tabular-nums text-[#24313C]">
                          {myMetric?.impressions ?? 0}
                        </p>
                      </AccessibleCard>
                      <AccessibleCard className="p-3.5 space-y-0.5">
                        <p className="text-xs font-semibold text-[#5B6874]">
                          本店領券數
                        </p>
                        <p className="text-2xl font-bold font-mono tabular-nums text-[#4A6B82]">
                          {myMetric?.clicksAndClaims ?? 0}
                        </p>
                      </AccessibleCard>
                      <AccessibleCard tone="apricot" className="p-3.5 space-y-0.5">
                        <p className="text-xs font-semibold text-[#8C4E2B]">
                          門市掃碼核銷
                        </p>
                        <p className="text-2xl font-bold font-mono tabular-nums text-[#8C4E2B]">
                          {myMetric?.redemptions ?? 0}
                        </p>
                      </AccessibleCard>
                      <AccessibleCard tone="mist" className="p-3.5 space-y-0.5">
                        <p className="text-xs font-semibold text-[#344E61]">
                          本店核銷轉換率
                        </p>
                        <p className="text-2xl font-bold font-mono tabular-nums text-[#344E61]">
                          {(myMetric?.conversionRatePercent ?? 0).toFixed(1)}%
                        </p>
                      </AccessibleCard>
                    </div>

                    {/* Barcode / QR Scanner Card */}
                    <AccessibleCard className="space-y-4">
                      <div className="space-y-1">
                        <h1 className="text-base font-bold text-[#24313C] flex items-center gap-2">
                          <ScanLine className="h-5 w-5 text-[#4A6B82]" />
                          <span>本店 QR Code / 條碼掃描核銷</span>
                        </h1>
                        <p className="text-xs text-[#5B6874] leading-relaxed">
                          掃描家屬手機條碼核銷；若誤刷其他藥局的優惠碼，系統將立即攔截（跨店保護）。
                        </p>
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void executeRedeem(scanInput);
                        }}
                        className="space-y-3"
                      >
                        <input
                          type="text"
                          value={scanInput}
                          onChange={(e) => setScanInput(e.target.value.toUpperCase())}
                          placeholder={
                            pharmacyId === 'ph-daan-02'
                              ? '例：CARE-RENA-5201'
                              : '例：CARE-DAAN-8821'
                          }
                          className="w-full rounded-2xl border border-[#D9D0C3] bg-[#FFFEFC] px-3.5 min-h-[48px] font-mono text-sm font-bold tracking-wider uppercase text-[#24313C]"
                        />

                        <AccessibleButton
                          type="submit"
                          variant="blue"
                          fullWidth
                          elderMode={elderMode}
                          disabled={redeeming || !scanInput.trim()}
                        >
                          {redeeming ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-4 w-4" />
                          )}
                          <span>確認並完成本店核銷</span>
                        </AccessibleButton>
                      </form>

                      {redeemFeedback && (
                        <AccessibleAlert
                          tone={redeemFeedback.type === 'success' ? 'mist' : 'rose'}
                        >
                          {redeemFeedback.message}
                        </AccessibleAlert>
                      )}

                      {/* Own-Store Scannable Codes ONLY */}
                      <div className="pt-3 border-t border-[#EFE9DD] space-y-2.5">
                        <p className="text-xs font-bold text-[#3C4A56]">
                          本店優惠碼（點擊可直接核銷）：
                        </p>
                        {activeScannableCodes.length === 0 ? (
                          <p className="text-xs text-[#6A7682] py-2">
                            本店目前尚無待核銷代碼。
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {activeScannableCodes.map((c) => (
                              <div
                                key={c.attributionId}
                                className="rounded-2xl border border-[#E6DFD3] bg-[#F7F4EE]/75 p-3 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <p className="font-mono text-xs font-bold text-[#24313C] truncate">
                                    {c.couponCode}
                                  </p>
                                  <p className="text-xs text-[#5B6874]">
                                    {c.status === 'REDEEMED'
                                      ? '已核銷'
                                      : '待掃描核銷'}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={redeeming || c.status === 'REDEEMED'}
                                  onClick={() => {
                                    setScanInput(c.couponCode);
                                    void executeRedeem(c.couponCode);
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#4A6B82]/30 bg-[#FFFEFC] px-3.5 min-h-[44px] text-xs font-bold text-[#344E61] hover:bg-[#EDF3F7] disabled:opacity-50 disabled:cursor-not-allowed transition-all active:scale-[0.98] whitespace-nowrap shrink-0"
                                >
                                  <ScanLine className="h-3.5 w-3.5" />
                                  <span>
                                    {c.status === 'REDEEMED' ? '已核銷' : '立即核銷'}
                                  </span>
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </AccessibleCard>

                    {/* Own-Store De-identified Conversion Report */}
                    <AccessibleCard className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-base font-bold text-[#24313C] flex items-center gap-2">
                          <BarChart3 className="h-5 w-5 text-[#B5653B]" />
                          <span>本店匿名核銷紀錄（不含個資）</span>
                        </h2>
                        <button
                          type="button"
                          onClick={() => void fetchAnalytics()}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4A6B82] hover:underline min-h-[44px] px-1 transition-all active:scale-[0.98]"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${
                              loadingAnalytics ? 'animate-spin' : ''
                            }`}
                          />
                          <span>更新</span>
                        </button>
                      </div>

                      {recentAttributions.length === 0 ? (
                        <p className="text-xs text-[#6A7682]">
                          本店目前尚無核銷紀錄。
                        </p>
                      ) : (
                        <div className="divide-y divide-[#EFE9DD]">
                          {recentAttributions.slice(0, 6).map((item) => (
                            <div
                              key={item.attributionId}
                              className="py-2.5 flex items-center justify-between gap-2 text-xs tabular-nums"
                            >
                              <span className="font-mono font-bold text-[#24313C]">
                                {item.couponCode}
                              </span>
                              <span
                                className={
                                  item.status === 'REDEEMED'
                                    ? 'font-bold text-[#4A6B82]'
                                    : 'font-semibold text-[#8C4E2B]'
                                }
                              >
                                {item.status === 'REDEEMED'
                                  ? `已核銷 ${formatDateTimeTw(item.redeemedAt)}`
                                  : '待掃描核銷'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </AccessibleCard>
                  </div>
                )}

                {/* TAB 2: OWN-STORE RAG KNOWLEDGE BASE UPLOAD & LIST */}
                {activeTab === 'knowledge' && (
                  <div className="space-y-5">
                    <AccessibleCard className="space-y-4">
                      <div className="space-y-1">
                        <h1 className="text-base font-bold text-[#24313C] flex items-center gap-2">
                          <Upload className="h-5 w-5 text-[#B5653B]" />
                          <span>本店最新上架資訊</span>
                        </h1>
                        <p className="text-xs text-[#5B6874] leading-relaxed">
                          上架「{storeName}」最新營業時間、慢箋規則、設施或合法非處方用品。送出後立即同步至門市問答與推薦卡片。
                        </p>
                      </div>

                      <form onSubmit={handleUploadKnowledge} className="space-y-3.5">
                        <div className="space-y-1">
                          <label
                            htmlFor="kb-category"
                            className="block text-xs font-bold text-[#3C4A56]"
                          >
                            資訊分類
                          </label>
                          <select
                            id="kb-category"
                            value={kbCategory}
                            onChange={(e) =>
                              setKbCategory(
                                e.target.value as PharmacyKnowledgeCategory
                              )
                            }
                            className="w-full rounded-xl border border-[#D9D0C3] bg-[#FFFEFC] px-3 min-h-[46px] text-sm font-medium text-[#24313C]"
                          >
                            {CATEGORY_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {kbCategory === 'NON_RX_PRODUCTS' && (
                          <div className="space-y-1">
                            <label
                              htmlFor="kb-product-cat"
                              className="block text-xs font-bold text-[#3C4A56]"
                            >
                              非處方用品族群分類
                            </label>
                            <select
                              id="kb-product-cat"
                              value={kbProductCat}
                              onChange={(e) =>
                                setKbProductCat(
                                  e.target.value as NonRxProduct['category']
                                )
                              }
                              className="w-full rounded-xl border border-[#D9D0C3] bg-[#FFFEFC] px-3 min-h-[46px] text-sm font-medium text-[#24313C]"
                            >
                              {NON_RX_PRODUCT_CATEGORY_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <div className="space-y-1">
                          <label
                            htmlFor="kb-title"
                            className="block text-xs font-bold text-[#3C4A56]"
                          >
                            上架標題（必填）
                          </label>
                          <input
                            id="kb-title"
                            type="text"
                            required
                            value={kbTitle}
                            onChange={(e) => setKbTitle(e.target.value)}
                            placeholder="例：冬季防滑暖足襪禮盒"
                            className="w-full rounded-xl border border-[#D9D0C3] bg-[#FFFEFC] px-3 min-h-[46px] text-sm text-[#24313C]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor="kb-content"
                            className="block text-xs font-bold text-[#3C4A56]"
                          >
                            詳細說明（必填）
                          </label>
                          <textarea
                            id="kb-content"
                            required
                            rows={3}
                            value={kbContent}
                            onChange={(e) => setKbContent(e.target.value)}
                            placeholder="請填寫實際服務時段、預約規定或非處方用品特色"
                            className="w-full rounded-xl border border-[#D9D0C3] bg-[#FFFEFC] px-3 py-2.5 text-sm text-[#24313C] leading-relaxed"
                          />
                        </div>

                        <div className="space-y-3">
                          <div className="space-y-1">
                            <label
                              htmlFor="kb-price"
                              className="block text-xs font-bold text-[#3C4A56]"
                            >
                              價格／時段／優惠說明（選填）
                            </label>
                            <input
                              id="kb-price"
                              type="text"
                              value={kbPriceOrOffer}
                              onChange={(e) => setKbPriceOrOffer(e.target.value)}
                              placeholder={selectedCategoryMeta.placeholderNote}
                              className="w-full rounded-xl border border-[#D9D0C3] bg-[#FFFEFC] px-3 min-h-[44px] text-sm text-[#24313C]"
                            />
                          </div>
                          <div className="space-y-1">
                            <label
                              htmlFor="kb-keywords"
                              className="block text-xs font-bold text-[#3C4A56]"
                            >
                              搜尋關鍵字（選填，逗號分隔）
                            </label>
                            <input
                              id="kb-keywords"
                              type="text"
                              value={kbKeywords}
                              onChange={(e) => setKbKeywords(e.target.value)}
                              placeholder="例：暖足襪, 防滑, 冬季"
                              className="w-full rounded-xl border border-[#D9D0C3] bg-[#FFFEFC] px-3 min-h-[44px] text-sm text-[#24313C]"
                            />
                          </div>
                        </div>

                        <label className="flex items-center gap-2.5 min-h-[44px] rounded-2xl border border-[#C9D8E3] bg-[#EDF3F7]/70 px-3.5 py-2.5 text-xs text-[#2B4354] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={syncToCard}
                            onChange={(e) => setSyncToCard(e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded border-[#4A6B82] text-[#4A6B82] shrink-0"
                          />
                          <span>同步更新至消費者端本店推薦卡片</span>
                        </label>

                        {kbFeedback && (
                          <AccessibleAlert
                            tone={kbFeedback.type === 'success' ? 'mist' : 'rose'}
                          >
                            {kbFeedback.message}
                          </AccessibleAlert>
                        )}

                        <AccessibleButton
                          type="submit"
                          variant="orange"
                          fullWidth
                          elderMode={elderMode}
                          disabled={uploadingKb || !kbTitle.trim() || !kbContent.trim()}
                        >
                          {uploadingKb ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Plus className="h-4 w-4" />
                          )}
                          <span>檢查並上架門市資訊</span>
                        </AccessibleButton>
                      </form>
                    </AccessibleCard>

                    {/* Own-Store Live Knowledge Base Directory ONLY */}
                    <AccessibleCard className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base font-bold text-[#24313C] flex items-center gap-2">
                            <BookOpen className="h-5 w-5 text-[#4A6B82]" />
                            <span>本店已上架資訊（{kbDocs.length} 筆）</span>
                          </h2>
                          <p className="text-xs text-[#5B6874] mt-0.5">
                            僅顯示「{storeName}」專屬資訊，不含其他藥局資料
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void fetchKnowledge()}
                          className="text-xs font-bold text-[#4A6B82] hover:underline min-h-[44px] px-1 transition-all active:scale-[0.98]"
                        >
                          更新
                        </button>
                      </div>

                      {loadingKb ? (
                        <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#5B6874]">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>載入門市資訊...</span>
                        </div>
                      ) : kbDocs.length === 0 ? (
                        <p className="text-xs text-[#6A7682]">本店尚無已上架資訊。</p>
                      ) : (
                        <div className="space-y-3">
                          {kbDocs.map((doc) => (
                            <article
                              key={doc.docId}
                              className={`rounded-2xl border p-3.5 space-y-2 ${
                                doc.isNewlyUploaded
                                  ? 'border-[#E8CBB9] bg-[#FBF1EB]/60'
                                  : 'border-[#E6DFD3] bg-[#F7F4EE]/55'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="space-y-0.5 min-w-0">
                                  <p className="text-xs font-semibold text-[#5B6874] flex flex-wrap items-center gap-x-1.5">
                                    <span>{CATEGORY_LABEL_MAP[doc.category]}</span>
                                    {doc.isNewlyUploaded && (
                                      <span className="font-bold text-[#B5653B]">
                                        · 最新上架
                                      </span>
                                    )}
                                  </p>
                                  <h3 className="text-sm font-bold text-[#24313C] leading-snug">
                                    {doc.title}
                                  </h3>
                                </div>

                                {doc.isNewlyUploaded &&
                                  (confirmDeleteDocId === doc.docId ? (
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleDeleteKnowledge(doc.docId)
                                        }
                                        className="min-h-[44px] px-3 rounded-xl bg-[#C53030] hover:bg-[#9B2C2C] text-white text-xs font-bold"
                                      >
                                        確定下架
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteDocId(null)}
                                        className="min-h-[44px] px-2.5 rounded-xl border border-[#EFE6DD] bg-white text-[#4B5563] text-xs font-bold"
                                      >
                                        取消
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      aria-label="下架此門市資訊"
                                      onClick={() =>
                                        setConfirmDeleteDocId(doc.docId)
                                      }
                                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#7A2828] hover:bg-[#FDF2F2] transition-all active:scale-[0.96] shrink-0"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  ))}
                              </div>

                              <p className="text-xs text-[#3C4A56] leading-relaxed">
                                {doc.content}
                              </p>

                              {doc.priceOrOfferNote && (
                                <p className="text-xs font-bold text-[#8C4E2B]">
                                  備註：{doc.priceOrOfferNote}
                                </p>
                              )}

                              <p className="text-xs text-[#6A7682] pt-1 border-t border-[#E6DFD3]/70 tabular-nums">
                                更新者：{doc.updatedBy} ·{' '}
                                {formatDateTimeTw(doc.updatedAt)}
                              </p>
                            </article>
                          ))}
                        </div>
                      )}
                    </AccessibleCard>
                  </div>
                )}

                {/* TAB 3: OWN-STORE RAG QA SANDBOX */}
                {activeTab === 'qa' && (
                  <PharmacyRagQaPanel
                    key={pharmacyId}
                    audience="PHARMACY_PARTNER"
                    pharmacyId={pharmacyId}
                    district={storeDistrict}
                    elderMode={elderMode}
                    knowledgeCount={kbDocs.length}
                    latestUploadedTitle={newestUploadedDoc?.title}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </main>

        {/* 3. In-Flow Bottom 3-Tab Partner Navigation */}
        <nav
          aria-label="藥局端主功能列"
          className="relative shrink-0 z-40 w-full bg-[#2B2D42] border-t border-white/10 shadow-[0_-6px_24px_rgba(43,45,66,0.18)] pb-safe"
        >
          <div className="max-w-3xl mx-auto grid grid-cols-3 h-[68px] md:h-[74px] items-center px-2 md:px-4 gap-1 md:gap-2">
            {PARTNER_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative min-h-[54px] rounded-2xl flex flex-col items-center justify-center gap-1 transition-all active:scale-[0.97] ${
                    isActive
                      ? 'bg-white/10 text-[#F4A261] font-extrabold'
                      : 'text-white/70 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 left-1/2 -translate-x-1/2 h-[3px] w-10 rounded-b-full bg-[#F4A261]"
                    />
                  )}
                  <Icon
                    className={`h-5 w-5 ${
                      isActive ? 'text-[#F4A261]' : 'text-white/70'
                    }`}
                  />
                  <span className="text-xs leading-none whitespace-nowrap">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Contained Overlay Sheets inside Phone Frame */}
        {children}
      </div>
    </div>
  );
}
