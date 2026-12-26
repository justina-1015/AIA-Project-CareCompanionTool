'use client';

import React, { Suspense, lazy, useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
} from 'lucide-react';
import {
  estimateHomeLatLng,
  formatDistanceLabel,
  getPharmacyLatLng,
  haversineDistanceMeters,
  type GeoLatLng,
} from '@/lib/calendar-utils';
import type { PharmacyPartner } from '@/lib/types';

// Lazy-load Leaflet map so initial Login/Home/Records bundles stay lean
const RealPharmacyLeafletMap = lazy(() => import('./RealPharmacyLeafletMap'));

export interface PharmacyWithDistance {
  pharmacy: PharmacyPartner;
  meters: number;
  walkMinutes: number;
  latLng: GeoLatLng;
}

interface SimulatedPharmacyMapProps {
  careeNickname: string;
  careeAddress: string;
  careeDistrict: string;
  pharmacies: PharmacyPartner[];
  rankedPharmacies?: PharmacyWithDistance[];
  selectedPharmacyId: string | null;
  onSelectPharmacy: (pharmacyId: string) => void;
}

export function sortPharmaciesByAddress(
  pharmacies: PharmacyPartner[],
  careeAddress: string,
  careeDistrict: string
): PharmacyWithDistance[] {
  const homeLatLng = estimateHomeLatLng(careeAddress, careeDistrict);
  return pharmacies
    .map((pharmacy) => {
      const latLng = getPharmacyLatLng(pharmacy);
      const { meters, walkMinutes } = haversineDistanceMeters(homeLatLng, latLng);
      return { pharmacy, meters, walkMinutes, latLng };
    })
    .sort((a, b) => a.meters - b.meters);
}

export default function SimulatedPharmacyMap({
  careeNickname,
  careeAddress,
  careeDistrict,
  pharmacies,
  rankedPharmacies: precomputedRanked,
  selectedPharmacyId,
  onSelectPharmacy,
}: SimulatedPharmacyMapProps) {
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const homeLatLng = useMemo(
    () => estimateHomeLatLng(careeAddress, careeDistrict),
    [careeAddress, careeDistrict]
  );
  const rankedPharmacies = useMemo(
    () =>
      precomputedRanked ??
      sortPharmaciesByAddress(pharmacies, careeAddress, careeDistrict),
    [precomputedRanked, pharmacies, careeAddress, careeDistrict]
  );
  const activeEntry =
    rankedPharmacies.find(
      (item) => item.pharmacy.pharmacyId === selectedPharmacyId
    ) ??
    rankedPharmacies[0] ??
    null;

  const googleMapsUrl = useMemo(() => {
    if (!activeEntry) return null;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${activeEntry.pharmacy.name.split('（')[0]} ${activeEntry.pharmacy.address}`
    )}`;
  }, [activeEntry]);

  return (
    <div className="rounded-2xl border border-[#EFE6DD] bg-[#FFFFFF] overflow-hidden shadow-[0_2px_10px_rgba(43,45,66,0.05)]">
      {/* Clean Header: Address on left, Map | List segmented toggle on right */}
      <div className="bg-[#FFFFFF] border-b border-[#EFE6DD] px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <MapPin className="h-4 w-4 text-[#2A9D8F] shrink-0" />
          <p className="text-sm font-bold text-[#2B2D42] truncate">
            {careeAddress || careeDistrict}
          </p>
        </div>

        <div
          role="group"
          aria-label="藥局檢視模式切換"
          className="inline-flex items-center rounded-xl bg-[#F5EDE4] p-1 shrink-0 gap-1"
        >
          <button
            type="button"
            data-testid="pharmacy-view-map-btn"
            aria-pressed={viewMode === 'map'}
            onClick={() => setViewMode('map')}
            className={`min-h-[44px] px-3.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-all active:scale-[0.98] whitespace-nowrap ${
              viewMode === 'map'
                ? 'bg-[#FFFFFF] text-[#1F7A6F] shadow-xs'
                : 'text-[#6B7280] hover:text-[#2B2D42]'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5 shrink-0" />
            <span>地圖</span>
          </button>
          <button
            type="button"
            data-testid="pharmacy-view-list-btn"
            aria-pressed={viewMode === 'list'}
            onClick={() => setViewMode('list')}
            className={`min-h-[44px] px-3.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-all active:scale-[0.98] whitespace-nowrap ${
              viewMode === 'list'
                ? 'bg-[#FFFFFF] text-[#1F7A6F] shadow-xs'
                : 'text-[#6B7280] hover:text-[#2B2D42]'
            }`}
          >
            <List className="h-3.5 w-3.5 shrink-0" />
            <span>列表</span>
          </button>
        </div>
      </div>

      {viewMode === 'map' ? (
        <div>
          <Suspense
            fallback={
              <div className="h-[280px] sm:h-[320px] w-full bg-[#EAECE6] flex items-center justify-center gap-2 text-sm font-semibold text-[#5B6874]">
                <Loader2 className="h-4 w-4 animate-spin text-[#2A9D8F]" />
                <span>載入藥局地圖中…</span>
              </div>
            }
          >
            <RealPharmacyLeafletMap
              careeNickname={careeNickname}
              homeLatLng={homeLatLng}
              rankedPharmacies={rankedPharmacies}
              selectedPharmacyId={activeEntry?.pharmacy.pharmacyId ?? null}
              onSelectPharmacy={onSelectPharmacy}
            />
          </Suspense>
          {activeEntry && googleMapsUrl && (
            <div className="border-t border-[#EFE6DD] bg-[#FFFBF7] px-4 py-2.5 pr-16 md:pr-4 flex flex-col items-start gap-1">
              <p className="text-xs font-semibold text-[#5B6874] break-words w-full">
                {activeEntry.pharmacy.address}
              </p>
              <a
                href={googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1F7A6F] hover:text-[#2B2D42] whitespace-nowrap shrink-0 min-h-[44px] transition-all active:scale-[0.98]"
              >
                <span>在 Google 地圖開啟導航</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </a>
            </div>
          )}
        </div>
      ) : (
        /* Clean Compact List Mode */
        <div
          data-testid="pharmacy-list-viewport"
          className="divide-y divide-[#EFE6DD] max-h-[360px] overflow-y-auto overscroll-contain"
        >
          {rankedPharmacies.map(({ pharmacy, meters, walkMinutes }) => {
            const isSelected =
              activeEntry?.pharmacy.pharmacyId === pharmacy.pharmacyId;
            return (
              <button
                key={`list-${pharmacy.pharmacyId}`}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectPharmacy(pharmacy.pharmacyId)}
                className={`w-full text-left px-4 py-3.5 min-h-[54px] flex items-center justify-between gap-3 transition-colors ${
                  isSelected
                    ? 'bg-[#EBF8F6]/70'
                    : 'bg-[#FFFFFF] hover:bg-[#FFFBF7]'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm sm:text-base font-bold text-[#2B2D42] leading-snug break-words whitespace-normal">
                    {pharmacy.name}
                  </p>
                  <p className="text-xs sm:text-sm text-[#6B7280] tabular-nums">
                    距住家約 {formatDistanceLabel(meters)} · 步行約{' '}
                    {walkMinutes} 分鐘
                  </p>
                </div>
                {isSelected && (
                  <span className="h-7 w-7 rounded-full bg-[#2A9D8F]/15 text-[#1F7A6F] flex items-center justify-center shrink-0">
                    <Check className="h-4 w-4" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
