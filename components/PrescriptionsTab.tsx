'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  MessageCircle,
  RefreshCw,
  Store,
  Ticket,
} from 'lucide-react';
import SimulatedPharmacyMap, {
  sortPharmaciesByAddress,
} from './SimulatedPharmacyMap';
import SavedVouchersTabView from './SavedVouchersTabView';
import {
  AccessibleAlert,
  AccessibleButton,
} from './ui/AccessiblePrimitives';
import { formatDistanceLabel } from '@/lib/calendar-utils';
import {
  fetchWithTimeout,
  isAbortOrTimeoutError,
  parseJsonSafe,
} from '@/lib/fetch-utils';
import { deriveAgeGroup, getTodayDateStr } from '@/lib/nhi-calculator';
import type {
  Caree,
  ClaimedAttribution,
  PharmacyPartner,
  Prescription,
  PrescriptionsSubTab,
} from '@/lib/types';

interface PrescriptionsTabProps {
  activeCaree: Caree;
  prescriptions: Prescription[];
  claimedCoupons: ClaimedAttribution[];
  knowledgeRevision: number;
  todayDate: string;
  elderMode: boolean;
  subTab: PrescriptionsSubTab;
  onChangeSubTab: (tab: PrescriptionsSubTab) => void;
  onSelectPrescriptionPharmacy: (
    prescriptionId: string,
    pharmacyId: string
  ) => void;
  onCouponClaimed: (attribution: ClaimedAttribution) => void;
  onCouponsClaimedBatch?: (attributions: ClaimedAttribution[]) => void;
  onOpenPharmacyHelper: () => void;
  onJumpToHome?: () => void;
}

/**
 * 單一職責：「藥局與優惠」分頁（聚焦於鄰近藥局地圖／列表切換、精簡門市優惠卡與已存優惠券）
 */
export default function PrescriptionsTab({
  activeCaree,
  prescriptions,
  claimedCoupons,
  knowledgeRevision,
  todayDate,
  elderMode,
  subTab,
  onChangeSubTab,
  onSelectPrescriptionPharmacy,
  onCouponClaimed,
  onCouponsClaimedBatch,
  onOpenPharmacyHelper,
  onJumpToHome,
}: PrescriptionsTabProps) {
  const effectiveToday = todayDate || getTodayDateStr();
  const careeRx = useMemo(
    () => prescriptions.filter((p) => p.careeId === activeCaree.careeId),
    [prescriptions, activeCaree.careeId]
  );
  const effectiveSubTab: 'pharmacies' | 'vouchers' =
    subTab === 'vouchers' ? 'vouchers' : 'pharmacies';

  const [feedbackAlert, setFeedbackAlert] = useState<{
    tone: 'mist' | 'rose' | 'apricot';
    message: string;
    action?: 'vouchers' | 'home' | 'retry';
  } | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [showRxBinder, setShowRxBinder] = useState(false);

  const careeDistrict = activeCaree.generalDemographics.district || '台北市大安區';
  const careeAddress = activeCaree.generalDemographics.address || careeDistrict;
  const ageGroup = deriveAgeGroup(
    activeCaree.generalDemographics.birthYear,
    activeCaree.generalDemographics.birthDate,
    effectiveToday
  );
  const gender = activeCaree.generalDemographics.gender;

  const [pharmacies, setPharmacies] = useState<PharmacyPartner[]>([]);
  const [loadedQueryKey, setLoadedQueryKey] = useState<string>('');
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimingAll, setClaimingAll] = useState(false);
  const [selectedMapPick, setSelectedMapPick] = useState<{
    careeId: string;
    pharmacyId: string;
  } | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const currentQueryKey = `${ageGroup}|${gender}|${knowledgeRevision}|${reloadNonce}`;
  const loadingPharmacies = loadedQueryKey !== currentQueryKey;
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({
      district: '全部行政區',
      ageGroup,
      gender,
    });
    fetchWithTimeout(`/api/v1/ads/pharmacies?${params.toString()}`, {}, 18_000)
      .then(async (res) => {
        const data = await parseJsonSafe<{
          pharmacies?: PharmacyPartner[];
          error?: string;
        }>(res);
        if (cancelled) return;
        if (res.ok) {
          setLoadFailed(false);
          setPharmacies(data.pharmacies ?? []);
        } else {
          setLoadFailed(true);
          setFeedbackAlert({
            tone: 'rose',
            message: data.error || '暫時無法載入合作藥局資料，請稍後重試。',
            action: 'retry',
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadFailed(true);
          setFeedbackAlert({
            tone: 'rose',
            message: isAbortOrTimeoutError(err)
              ? '載入藥局逾時，請確認網路連線後重試。'
              : '網路連線異常，暫時無法載入合作藥局清單。',
            action: 'retry',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoadedQueryKey(currentQueryKey);
      });
    return () => {
      cancelled = true;
    };
  }, [ageGroup, gender, knowledgeRevision, reloadNonce, currentQueryKey]);

  const rankedPharmacies = useMemo(
    () => sortPharmaciesByAddress(pharmacies, careeAddress, careeDistrict),
    [pharmacies, careeAddress, careeDistrict]
  );

  const selectedPharmacyEntry =
    (selectedMapPick?.careeId === activeCaree.careeId
      ? rankedPharmacies.find(
          (item) => item.pharmacy.pharmacyId === selectedMapPick.pharmacyId
        )
      : null) ??
    rankedPharmacies[0] ??
    null;

  const claimedByPharmacyId = useMemo(() => {
    const map = new Map<string, ClaimedAttribution>();
    for (const coupon of claimedCoupons) {
      if (!map.has(coupon.pharmacyId)) {
        map.set(coupon.pharmacyId, coupon);
      }
    }
    return map;
  }, [claimedCoupons]);

  const findClaimedCoupon = (pharmacy: PharmacyPartner) =>
    claimedByPharmacyId.get(pharmacy.pharmacyId) ?? null;

  const isCouponClaimed = (pharmacy: PharmacyPartner) =>
    claimedByPharmacyId.has(pharmacy.pharmacyId);

  const activeCouponCount = useMemo(
    () => claimedCoupons.filter((c) => c.status === 'ACTIVE').length,
    [claimedCoupons]
  );

  const unclaimedPharmacies = useMemo(
    () => pharmacies.filter((p) => !claimedByPharmacyId.has(p.pharmacyId)),
    [pharmacies, claimedByPharmacyId]
  );

  const handleClaimAllCoupons = async () => {
    if (claimingAll) return;
    if (unclaimedPharmacies.length === 0) {
      onChangeSubTab('vouchers');
      return;
    }

    setClaimingAll(true);
    const newlyClaimed: ClaimedAttribution[] = [];
    let failedCount = 0;

    try {
      // Gentle batch size (4) to avoid hammering Workers/D1 concurrently
      const batchSize = 4;
      for (let i = 0; i < unclaimedPharmacies.length; i += batchSize) {
        if (!mountedRef.current) break;
        const batch = unclaimedPharmacies.slice(i, i + batchSize);
        const results = await Promise.allSettled(
          batch.map(async (pharmacy) => {
            const res = await fetchWithTimeout(
              '/api/v1/ads/attributions',
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ pharmacyId: pharmacy.pharmacyId }),
              },
              18_000
            );
            const data = await parseJsonSafe<{
              attribution?: ClaimedAttribution;
            }>(res);
            if (!res.ok || !data.attribution) {
              throw new Error('claim failed');
            }
            return data.attribution;
          })
        );
        for (const r of results) {
          if (r.status === 'fulfilled') {
            newlyClaimed.push(r.value);
          } else {
            failedCount += 1;
          }
        }
      }

      if (!mountedRef.current) return;
      if (newlyClaimed.length > 0) {
        if (onCouponsClaimedBatch) {
          onCouponsClaimedBatch(newlyClaimed);
        } else {
          for (const attr of newlyClaimed) {
            onCouponClaimed(attr);
          }
        }
        setFeedbackAlert({
          tone: failedCount > 0 ? 'apricot' : 'mist',
          message:
            failedCount > 0
              ? `已領取 ${newlyClaimed.length} 張優惠券（存入「已存優惠券」），另有 ${failedCount} 張暫時失敗，請稍後再試。`
              : `已一鍵領取 ${newlyClaimed.length} 張優惠券，全數存入「已存優惠券」！`,
          action: 'vouchers',
        });
      } else if (failedCount > 0) {
        setFeedbackAlert({
          tone: 'rose',
          message: '目前無法領取優惠券，請稍後再試一次。',
        });
      }
    } finally {
      if (mountedRef.current) {
        setClaimingAll(false);
      }
    }
  };

  const handleClaimCoupon = async (pharmacy: PharmacyPartner) => {
    if (claimingAll) return;
    const existing = findClaimedCoupon(pharmacy);
    if (existing) {
      setFeedbackAlert({
        tone: 'mist',
        message: `您已領取過「${pharmacy.name}」的優惠券，已為您開啟「已存優惠券」。`,
      });
      onChangeSubTab('vouchers');
      return;
    }

    if (claimingId === pharmacy.pharmacyId) return;
    setClaimingId(pharmacy.pharmacyId);
    try {
      const res = await fetchWithTimeout(
        '/api/v1/ads/attributions',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pharmacyId: pharmacy.pharmacyId }),
        },
        18_000
      );
      const data = await parseJsonSafe<{
        attribution?: ClaimedAttribution;
        error?: string;
      }>(res);
      if (res.ok && data.attribution) {
        onCouponClaimed(data.attribution);
        setFeedbackAlert({
          tone: 'mist',
          message: `已領取「${pharmacy.name}」優惠券，已收存於「已存優惠券」！`,
          action: 'vouchers',
        });
      } else {
        setFeedbackAlert({
          tone: 'rose',
          message: data.error || '目前無法領取此優惠券，請稍後再試。',
        });
      }
    } catch (err) {
      setFeedbackAlert({
        tone: 'rose',
        message: isAbortOrTimeoutError(err)
          ? '領取優惠券等待較久已逾時，請稍後再試一次。'
          : '網路連線異常，領取優惠券失敗，請稍後再試。',
      });
    } finally {
      if (mountedRef.current) {
        setClaimingId(null);
      }
    }
  };

  const handleConfirmPharmacyForRx = (
    prescriptionId: string,
    pharmacy: PharmacyPartner
  ) => {
    const targetRx = careeRx.find((r) => r.prescriptionId === prescriptionId);
    onSelectPrescriptionPharmacy(prescriptionId, pharmacy.pharmacyId);
    setFeedbackAlert({
      tone: 'mist',
      message: targetRx
        ? `已將「${pharmacy.name}」設為「${targetRx.title}」的領藥藥局！`
        : `已選擇「${pharmacy.name}」為領藥藥局！`,
      action: 'home',
    });
  };

  return (
    <div className="space-y-6">
      {/* Focused 2-Tab Bar（「鄰近健保藥局」｜「已存優惠券」） */}
      <div
        role="tablist"
        aria-label="鄰近健保藥局與已存優惠券切換"
        className={`grid ${
          elderMode ? 'grid-cols-1 sm:grid-cols-2 gap-2.5' : 'grid-cols-2 gap-2'
        } p-1.5 rounded-2xl bg-[#F5EDE4]`}
      >
        <button
          type="button"
          role="tab"
          aria-selected={effectiveSubTab === 'pharmacies'}
          onClick={() => onChangeSubTab('pharmacies')}
          className={`min-h-[44px] rounded-xl px-3 py-2 flex items-center justify-center gap-2 text-sm font-bold transition-all break-words whitespace-normal ${
            effectiveSubTab === 'pharmacies'
              ? 'bg-[#FFFFFF] text-[#1F7A6F] shadow-xs'
              : 'text-[#6B7280] hover:text-[#2B2D42]'
          }`}
        >
          <Store className="h-4 w-4 shrink-0" />
          <span>鄰近健保藥局</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={effectiveSubTab === 'vouchers'}
          onClick={() => onChangeSubTab('vouchers')}
          className={`min-h-[44px] rounded-xl px-3 py-2 flex items-center justify-center gap-2 text-sm font-bold transition-all break-words whitespace-normal ${
            effectiveSubTab === 'vouchers'
              ? 'bg-[#FFFFFF] text-[#1F7A6F] shadow-xs'
              : 'text-[#6B7280] hover:text-[#2B2D42]'
          }`}
        >
          <Ticket className="h-4 w-4 shrink-0" />
          <span>已存優惠券</span>
          {activeCouponCount > 0 && (
            <span className="rounded-full bg-[#E07A38] text-white px-2 py-0.5 text-xs leading-none font-bold tabular-nums shrink-0">
              {activeCouponCount}
            </span>
          )}
        </button>
      </div>

      {feedbackAlert && (
        <AccessibleAlert
          tone={feedbackAlert.tone}
          icon={
            feedbackAlert.tone === 'mist' ? (
              <CheckCircle2 className="h-5 w-5 text-[#2A9D8F]" />
            ) : (
              <AlertTriangle
                className={`h-5 w-5 ${
                  feedbackAlert.tone === 'rose'
                    ? 'text-[#C53030]'
                    : 'text-[#E07A38]'
                }`}
              />
            )
          }
          onDismiss={() => setFeedbackAlert(null)}
          dismissLabel="關閉操作提示"
          action={
            feedbackAlert.action === 'vouchers' &&
            effectiveSubTab !== 'vouchers' ? (
              <button
                type="button"
                onClick={() => {
                  onChangeSubTab('vouchers');
                  setFeedbackAlert(null);
                }}
                className="rounded-xl bg-[#F5EDE4] hover:bg-[#ECE0D3] text-[#2B2D42] px-4 min-h-[44px] text-sm font-bold break-words whitespace-normal"
              >
                查看已存優惠券
              </button>
            ) : onJumpToHome && feedbackAlert.action === 'home' ? (
              <button
                type="button"
                onClick={() => {
                  setFeedbackAlert(null);
                  onJumpToHome();
                }}
                className="rounded-xl bg-[#F5EDE4] hover:bg-[#ECE0D3] text-[#2B2D42] px-4 min-h-[44px] text-sm font-bold break-words whitespace-normal"
              >
                回首頁查看慢箋
              </button>
            ) : feedbackAlert.action === 'retry' ? (
              <button
                type="button"
                onClick={() => {
                  setFeedbackAlert(null);
                  setReloadNonce((n) => n + 1);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#F5EDE4] hover:bg-[#ECE0D3] text-[#2B2D42] px-4 min-h-[44px] text-sm font-bold break-words whitespace-normal"
              >
                <RefreshCw className="h-4 w-4 shrink-0" />
                <span>重新載入</span>
              </button>
            ) : undefined
          }
        >
          {feedbackAlert.message}
        </AccessibleAlert>
      )}

      {effectiveSubTab === 'pharmacies' && (
        <section aria-label="鄰近健保藥局與地圖" className="space-y-6">
          {loadingPharmacies ? (
            <div className="py-10 flex items-center justify-center gap-2 text-sm text-[#6B7280]">
              <Loader2 className="h-5 w-5 animate-spin text-[#2A9D8F]" />
              <span>正在載入附近健保藥局...</span>
            </div>
          ) : pharmacies.length === 0 ? (
            <div className="rounded-2xl border border-[#EFE6DD] bg-[#FFFFFF] p-6 sm:p-8 text-center space-y-3 shadow-sm">
              <div className="mx-auto h-12 w-12 rounded-2xl bg-[#FFF4EC] border border-[#F6D5BE] flex items-center justify-center">
                <Store className="h-6 w-6 text-[#E07A38]" aria-hidden="true" />
              </div>
              <h2 className="text-base font-extrabold text-[#2B2D42]">
                {loadFailed ? '暫時無法載入附近藥局' : '目前尚無符合條件的合作藥局'}
              </h2>
              <p className="text-sm text-[#6B7280] leading-relaxed max-w-md mx-auto">
                {loadFailed
                  ? '請確認網路連線後點擊下方按鈕重新載入。'
                  : '您可以稍後重新整理查看最新合作藥局清單與優惠。'}
              </p>
              <AccessibleButton
                type="button"
                variant="orange"
                elderMode={elderMode}
                onClick={() => {
                  setFeedbackAlert(null);
                  setReloadNonce((n) => n + 1);
                }}
              >
                <RefreshCw className="h-4 w-4 shrink-0" />
                <span>重新載入附近藥局</span>
              </AccessibleButton>
            </div>
          ) : (
            <div className="space-y-6">
              {pharmacies.length > 0 && (
                <div className="rounded-2xl border border-[#BBE5DF] bg-[#EBF8F6] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex items-center gap-2.5">
                    <Ticket className="h-5 w-5 text-[#2A9D8F] shrink-0" />
                    <p className="text-sm font-bold text-[#1F7A6F] leading-snug">
                      {unclaimedPharmacies.length > 0
                        ? `共 ${pharmacies.length} 家藥局 · 尚有 ${unclaimedPharmacies.length} 張可領`
                        : `已領取全部 ${pharmacies.length} 家優惠券`}
                    </p>
                  </div>
                  {unclaimedPharmacies.length > 0 ? (
                    <button
                      type="button"
                      data-testid="claim-all-coupons-btn"
                      disabled={claimingAll || Boolean(claimingId)}
                      onClick={() => void handleClaimAllCoupons()}
                      className="min-h-[44px] px-4 rounded-xl bg-[#2A9D8F] hover:bg-[#21867A] active:scale-[0.98] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition-all disabled:opacity-60"
                    >
                      {claimingAll ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                          <span>領取中…</span>
                        </>
                      ) : (
                        <>
                          <Ticket className="h-4 w-4 shrink-0" />
                          <span>一鍵領取全部</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onChangeSubTab('vouchers')}
                      className="min-h-[44px] px-3 rounded-xl text-sm font-bold text-[#1F7A6F] hover:bg-[#DDF2EE] whitespace-nowrap shrink-0 transition-colors"
                    >
                      前往查看 →
                    </button>
                  )}
                </div>
              )}

              <SimulatedPharmacyMap
                careeNickname={activeCaree.nickname}
                careeAddress={careeAddress}
                careeDistrict={careeDistrict}
                pharmacies={pharmacies}
                rankedPharmacies={rankedPharmacies}
                selectedPharmacyId={
                  selectedPharmacyEntry?.pharmacy.pharmacyId ?? null
                }
                onSelectPharmacy={(pharmacyId) =>
                  setSelectedMapPick({
                    careeId: activeCaree.careeId,
                    pharmacyId,
                  })
                }
              />

              {/* Streamlined Store Card: Name + Distance + One-Line Offer + 1 Coupon CTA */}
              {selectedPharmacyEntry &&
                (() => {
                  const {
                    pharmacy: p,
                    meters,
                    walkMinutes,
                  } = selectedPharmacyEntry;
                  const alreadyClaimed = isCouponClaimed(p);

                  return (
                    <article
                      key={p.pharmacyId}
                      id="selected-pharmacy-detail"
                      data-testid="selected-pharmacy-card"
                      className="min-w-0 rounded-2xl border border-[#EFE6DD] bg-[#FFFFFF] overflow-hidden shadow-[0_2px_10px_rgba(43,45,66,0.05)]"
                    >
                      <div className="grid grid-cols-1 md:grid-cols-12">
                        <div className="relative aspect-[16/9] md:aspect-auto md:col-span-5 bg-[#F5EDE4] overflow-hidden">
                          <Image
                            src={p.imageUrl}
                            alt={p.name}
                            fill
                            priority
                            sizes="(max-width: 767px) 100vw, 42vw"
                            referrerPolicy="no-referrer"
                            className="object-cover"
                          />
                        </div>

                        <div className="md:col-span-7 p-5 flex flex-col justify-between gap-4">
                          <div className="space-y-2.5">
                            <h2 className="text-lg font-extrabold text-[#2B2D42] leading-snug break-words whitespace-normal">
                              {p.name}
                            </h2>
                            <p className="text-sm text-[#6B7280] tabular-nums break-words whitespace-normal">
                              距住家約 {formatDistanceLabel(meters)} · 步行約{' '}
                              {walkMinutes} 分鐘
                            </p>
                            <p className="text-xs text-[#6B7280] tabular-nums break-words whitespace-normal">
                              {p.businessHours} · {p.phone}
                            </p>
                            <p className="rounded-xl bg-[#EBF8F6] border border-[#BBE5DF] px-3.5 py-2.5 text-sm font-bold text-[#1F7A6F] leading-relaxed break-words whitespace-normal">
                              {p.offerHeadline}
                            </p>
                          </div>

                          <div className="space-y-3">
                            {/* Single Solid Orange Primary CTA on Pharmacy Screen */}
                            {alreadyClaimed ? (
                              <AccessibleButton
                                type="button"
                                variant="secondary"
                                fullWidth
                                elderMode={elderMode}
                                data-testid="pharmacy-coupon-cta-btn"
                                onClick={() => onChangeSubTab('vouchers')}
                              >
                                <CheckCircle2 className="h-4 w-4 text-[#2A9D8F] shrink-0" />
                                <span>已領取優惠券・前往查看</span>
                              </AccessibleButton>
                            ) : (
                              <AccessibleButton
                                type="button"
                                variant="orange"
                                fullWidth
                                elderMode={elderMode}
                                data-testid="pharmacy-coupon-cta-btn"
                                disabled={claimingAll || claimingId === p.pharmacyId}
                                onClick={() => void handleClaimCoupon(p)}
                              >
                                {claimingId === p.pharmacyId ? (
                                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                                ) : (
                                  <Ticket className="h-4 w-4 shrink-0" />
                                )}
                                <span>領取優惠券</span>
                              </AccessibleButton>
                            )}

                            {/* Quiet Secondary Action: Bind Prescription to Pharmacy */}
                            {careeRx.length === 1 &&
                              (() => {
                                const rx = careeRx[0];
                                const isBound =
                                  rx.selectedPharmacyId === p.pharmacyId;
                                return (
                                  <AccessibleButton
                                    type="button"
                                    variant="secondary"
                                    fullWidth
                                    elderMode={elderMode}
                                    onClick={() =>
                                      handleConfirmPharmacyForRx(
                                        rx.prescriptionId,
                                        p
                                      )
                                    }
                                  >
                                    <Store className="h-4 w-4 shrink-0 text-[#2A9D8F]" />
                                    <span>
                                      {isBound
                                        ? `已設為「${rx.title}」領藥藥局`
                                        : `設為「${rx.title}」領藥藥局`}
                                    </span>
                                  </AccessibleButton>
                                );
                              })()}

                            {careeRx.length >= 2 && (
                              <div className="pt-1">
                                <button
                                  type="button"
                                  onClick={() => setShowRxBinder((v) => !v)}
                                  className="w-full min-h-[44px] rounded-xl bg-[#F5EDE4] hover:bg-[#ECE0D3] text-[#2B2D42] px-4 py-2 text-sm font-bold flex items-center justify-between gap-2 transition-colors"
                                >
                                  <span>設為常用領藥藥局（{careeRx.length} 筆慢箋）</span>
                                  {showRxBinder ? (
                                    <ChevronUp className="h-4 w-4 text-[#6B7280] shrink-0" />
                                  ) : (
                                    <ChevronDown className="h-4 w-4 text-[#6B7280] shrink-0" />
                                  )}
                                </button>

                                {showRxBinder && (
                                  <div className="mt-2.5 space-y-2">
                                    {careeRx.map((rx) => {
                                      const isBound =
                                        rx.selectedPharmacyId === p.pharmacyId;
                                      return (
                                        <div
                                          key={`bind-rx-${rx.prescriptionId}`}
                                          className="rounded-xl bg-[#FFFBF7] border border-[#EFE6DD] px-3.5 py-2.5 flex items-center justify-between gap-3"
                                        >
                                          <p className="text-sm font-bold text-[#2B2D42] min-w-0 break-words whitespace-normal">
                                            {rx.title}
                                          </p>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleConfirmPharmacyForRx(
                                                rx.prescriptionId,
                                                p
                                              )
                                            }
                                            className="rounded-xl bg-[#EBF8F6] hover:bg-[#DDF2EE] text-[#1F7A6F] px-3.5 min-h-[44px] text-xs font-bold shrink-0 whitespace-nowrap transition-all active:scale-[0.98]"
                                          >
                                            {isBound ? '已設定' : '設為此藥局'}
                                          </button>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })()}
            </div>
          )}

          {/* Quiet Text Link to Open Pharmacy Helper (no duplicate giant orange card) */}
          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={onOpenPharmacyHelper}
              className="min-h-[44px] px-4 py-2 text-sm font-semibold text-[#1F7A6F] hover:text-[#2B2D42] inline-flex items-center gap-1.5 transition-colors"
            >
              <MessageCircle className="h-4 w-4 shrink-0 text-[#2A9D8F]" />
              <span>查詢營業時間或照護用品？開啟藥局小幫手</span>
            </button>
          </div>
        </section>
      )}

      {effectiveSubTab === 'vouchers' && (
        <SavedVouchersTabView
          claimedCoupons={claimedCoupons}
          elderMode={elderMode}
          onGoToPharmacies={() => onChangeSubTab('pharmacies')}
        />
      )}
    </div>
  );
}
