'use client';

import React, { useState } from 'react';
import {
  Check,
  Crosshair,
  Home,
  List,
  Map as MapIcon,
  MapPin,
  Minus,
  Plus,
  Store,
} from 'lucide-react';
import {
  estimateDistanceMeters,
  estimateHomeMapCoords,
} from '@/lib/calendar-utils';
import type { PharmacyPartner } from '@/lib/types';

export interface PharmacyWithDistance {
  pharmacy: PharmacyPartner;
  meters: number;
  walkMinutes: number;
  coords: { x: number; y: number };
}

interface SimulatedPharmacyMapProps {
  careeNickname: string;
  careeAddress: string;
  careeDistrict: string;
  pharmacies: PharmacyPartner[];
  selectedPharmacyId: string | null;
  onSelectPharmacy: (pharmacyId: string) => void;
}

export function sortPharmaciesByAddress(
  pharmacies: PharmacyPartner[],
  careeAddress: string,
  careeDistrict: string
): PharmacyWithDistance[] {
  const homeCoords = estimateHomeMapCoords(careeAddress, careeDistrict);
  return pharmacies
    .map((pharmacy, idx) => {
      const coords = pharmacy.mapCoords
        ? { x: pharmacy.mapCoords.x, y: pharmacy.mapCoords.y }
        : { x: 25 + idx * 18, y: 35 + (idx % 2) * 28 };
      const { meters, walkMinutes } = estimateDistanceMeters(homeCoords, coords);
      return { pharmacy, meters, walkMinutes, coords };
    })
    .sort((a, b) => a.meters - b.meters);
}

interface DisplayPinLayout {
  pharmacy: PharmacyPartner;
  meters: number;
  walkMinutes: number;
  displayCoords: { x: number; y: number };
  labelPlacement: 'top' | 'bottom';
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * 僅供模擬地圖視覺呈現：保留 estimateDistanceMeters 的真實距離數值，
 * 同時拉開與住家／相鄰藥局的螢幕座標距離並交錯標籤位置，避免手機版標籤重疊或遮蔽縮放鈕。
 */
function computeDisplayPinLayouts(
  homeCoords: { x: number; y: number },
  rankedPharmacies: PharmacyWithDistance[]
): DisplayPinLayout[] {
  const placed = rankedPharmacies.map((entry, idx) => {
    const dx = entry.coords.x - homeCoords.x;
    const dy = entry.coords.y - homeCoords.y;
    const dist = Math.hypot(dx, dy);

    let x = entry.coords.x;
    let y = entry.coords.y;

    // 距離住家過近時，沿原方向適度推開以便清楚顯示連線與圖示
    if (dist < 22) {
      const angle = dist > 0.5 ? Math.atan2(dy, dx) : idx % 2 === 0 ? -Math.PI / 3 : Math.PI / 3;
      const targetRadius = 24;
      x = homeCoords.x + Math.cos(angle) * targetRadius;
      y = homeCoords.y + Math.sin(angle) * targetRadius;
    }

    return {
      ...entry,
      displayCoords: {
        x: clamp(x, 24, 62),
        y: clamp(y, 26, 74),
      },
      labelPlacement: (dy <= 0 ? 'top' : 'bottom') as 'top' | 'bottom',
    };
  });

  // 檢查彼此仍過近的藥局圖示，依垂直順序上下錯開標籤與圖示位置
  const byY = [...placed].sort((a, b) => a.displayCoords.y - b.displayCoords.y);
  for (let i = 1; i < byY.length; i++) {
    const prev = byY[i - 1];
    const curr = byY[i];
    const horizGap = Math.abs(curr.displayCoords.x - prev.displayCoords.x);
    const vertGap = curr.displayCoords.y - prev.displayCoords.y;
    if (horizGap < 38 && vertGap < 34) {
      const midY = (prev.displayCoords.y + curr.displayCoords.y) / 2;
      prev.displayCoords.y = clamp(Math.min(prev.displayCoords.y, midY - 22), 25, 40);
      curr.displayCoords.y = clamp(Math.max(curr.displayCoords.y, midY + 22), 62, 74);
      prev.labelPlacement = 'top';
      curr.labelPlacement = 'bottom';
    }
  }

  return placed;
}

export default function SimulatedPharmacyMap({
  careeNickname,
  careeAddress,
  careeDistrict,
  pharmacies,
  selectedPharmacyId,
  onSelectPharmacy,
}: SimulatedPharmacyMapProps) {
  const [zoom, setZoom] = useState<number>(1);
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const homeCoords = estimateHomeMapCoords(careeAddress, careeDistrict);
  const rankedPharmacies = sortPharmaciesByAddress(
    pharmacies,
    careeAddress,
    careeDistrict
  );
  const pinLayouts = computeDisplayPinLayouts(homeCoords, rankedPharmacies);
  const activeEntry =
    rankedPharmacies.find(
      (item) => item.pharmacy.pharmacyId === selectedPharmacyId
    ) ?? rankedPharmacies[0] ?? null;
  const activeLayout =
    pinLayouts.find(
      (item) => item.pharmacy.pharmacyId === activeEntry?.pharmacy.pharmacyId
    ) ?? pinLayouts[0] ?? null;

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
            className={`min-h-[38px] px-3 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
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
            className={`min-h-[38px] px-3 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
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
        /* Interactive Simulated Map Viewport */
        <div
          data-testid="pharmacy-map-viewport"
          className="relative h-[260px] sm:h-[300px] w-full overflow-hidden select-none bg-[#EAECE6]"
        >
          {/* Zoomable Street Map Layer */}
          <div
            className="absolute inset-0 transition-transform duration-300 ease-out origin-center"
            style={{ transform: `scale(${zoom})` }}
          >
            {/* Green Park Blocks */}
            <div className="absolute left-[8%] top-[12%] w-[20%] h-[22%] rounded-xl bg-[#CBE4C3]" />
            <div className="absolute left-[38%] top-[56%] w-[18%] h-[20%] rounded-xl bg-[#CBE4C3]" />
            <div className="absolute right-[8%] top-[14%] w-[16%] h-[26%] rounded-xl bg-[#CBE4C3]" />
            <div className="absolute left-[14%] bottom-[8%] w-[22%] h-[14%] rounded-xl bg-[#CFE5C8]" />

            {/* Water / Canal Accent */}
            <div className="absolute left-0 top-[7%] w-full h-3 bg-[#BBD7F6]/75 -rotate-2" />

            {/* Secondary Street Grid */}
            <div
              className="absolute inset-0 opacity-65"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(255,255,255,0.9) 2px, transparent 2px), linear-gradient(to bottom, rgba(255,255,255,0.9) 2px, transparent 2px)',
                backgroundSize: '52px 52px',
              }}
            />

            {/* Major Taipei Arterial Roads */}
            <div className="absolute inset-x-0 top-[24%] h-3 bg-[#FFF8DB] border-y border-[#E6D499]" />
            <div className="absolute inset-x-0 top-[46%] h-3.5 bg-[#FFF6D1] border-y border-[#E6D499]" />
            <div className="absolute inset-x-0 top-[68%] h-3 bg-[#FFF8DB] border-y border-[#E6D499]" />
            <div className="absolute inset-y-0 left-[25%] w-3 bg-[#FFF8DB] border-x border-[#E6D499]" />
            <div className="absolute inset-y-0 left-[54%] w-3.5 bg-[#FFF6D1] border-x border-[#E6D499]" />
            <div className="absolute inset-y-0 left-[76%] w-3 bg-[#FFF8DB] border-x border-[#E6D499]" />

            {/* Subtle Street Labels */}
            <span className="absolute left-[12%] top-[21.5%] text-[10px] font-bold text-[#6E6755] bg-[#FFF8DB]/90 px-1 rounded">
              民生東路
            </span>
            <span className="absolute left-[56%] top-[43.5%] text-[10px] font-bold text-[#6E6755] bg-[#FFF6D1]/90 px-1 rounded">
              仁愛路四段
            </span>
            <span className="absolute left-[14%] top-[65.5%] text-[10px] font-bold text-[#6E6755] bg-[#FFF8DB]/90 px-1 rounded">
              和平東路一段
            </span>
            <span className="absolute left-[72%] top-[73%] text-[10px] font-bold text-[#6E6755] bg-[#FFF8DB]/90 px-1 rounded">
              光復南路
            </span>
            <span className="absolute left-[40%] top-[61%] text-[10px] font-semibold text-[#3C6A42]">
              大安森林公園
            </span>

            {/* Connection Line from Home to Selected Pharmacy */}
            {activeLayout && (
              <svg
                aria-hidden="true"
                className="absolute inset-0 w-full h-full pointer-events-none"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
              >
                <line
                  x1={homeCoords.x}
                  y1={homeCoords.y}
                  x2={activeLayout.displayCoords.x}
                  y2={activeLayout.displayCoords.y}
                  stroke="#2A9D8F"
                  strokeWidth="0.7"
                  strokeDasharray="1.8 1.4"
                />
              </svg>
            )}

            {/* Caree Home Pin */}
            <div
              style={{ left: `${homeCoords.x}%`, top: `${homeCoords.y}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-10 pointer-events-none"
            >
              <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-[#2B2D42] text-white shadow-md ring-4 ring-[#2B2D42]/20">
                <Home className="h-4 w-4" />
              </span>
              <span className="absolute left-1/2 top-full mt-1 -translate-x-1/2 rounded-md bg-[#2B2D42] px-1.5 py-0.5 text-[10px] font-bold text-white shadow whitespace-nowrap">
                {careeNickname}的家
              </span>
            </div>

            {/* Clickable Partner Pharmacy Pins */}
            {pinLayouts.map(({ pharmacy, meters, walkMinutes, displayCoords, labelPlacement }) => {
              const isSelected = activeEntry?.pharmacy.pharmacyId === pharmacy.pharmacyId;
              const shortName = pharmacy.name.split('（')[0];

              return (
                <button
                  key={pharmacy.pharmacyId}
                  type="button"
                  onClick={() => onSelectPharmacy(pharmacy.pharmacyId)}
                  style={{ left: `${displayCoords.x}%`, top: `${displayCoords.y}%` }}
                  aria-pressed={isSelected}
                  aria-label={`選擇 ${pharmacy.name}，距離約 ${meters} 公尺`}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 transition-all focus-visible:outline-2 focus-visible:outline-[#2A9D8F] group ${
                    isSelected ? 'z-30 scale-110' : 'z-20 hover:scale-105'
                  }`}
                >
                  <span
                    className={`h-8 w-8 rounded-full flex items-center justify-center shadow-md border-2 transition-colors ${
                      isSelected
                        ? 'bg-[#2A9D8F] text-white border-white ring-4 ring-[#2A9D8F]/25'
                        : 'bg-[#FFFFFF] text-[#E07A38] border-[#E07A38]'
                    }`}
                  >
                    <Store className="h-4 w-4" />
                  </span>
                  <span
                    className={`absolute left-1/2 -translate-x-1/2 rounded-lg px-2 py-0.5 text-[10px] font-extrabold shadow-sm border whitespace-nowrap transition-colors ${
                      labelPlacement === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                    } ${
                      isSelected
                        ? 'bg-[#2A9D8F] text-white border-[#1F7A6F]'
                        : 'bg-[#FFFFFF]/95 text-[#2B2D42] border-[#EFE6DD] group-hover:bg-[#EBF8F6]'
                    }`}
                  >
                    {shortName} ·{' '}
                    {meters >= 1000 ? `${(meters / 1000).toFixed(1)}km` : `${meters}m`}
                  </span>
                  {isSelected && (
                    <span className="sr-only">
                      已選取，步行約 {walkMinutes} 分鐘
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Map Zoom & Recenter Controls */}
          <div className="absolute right-2.5 bottom-3 z-30 flex flex-col rounded-xl border border-[#EFE6DD] bg-[#FFFFFF]/95 shadow-sm overflow-hidden">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.35, Number((z + 0.15).toFixed(2))))}
              aria-label="放大地圖"
              className="h-9 w-9 flex items-center justify-center text-[#2B2D42] hover:bg-[#FFFBF7] border-b border-[#EFE6DD]"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.9, Number((z - 0.15).toFixed(2))))}
              aria-label="縮小地圖"
              className="h-9 w-9 flex items-center justify-center text-[#2B2D42] hover:bg-[#FFFBF7] border-b border-[#EFE6DD]"
            >
              <Minus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              aria-label="重設檢視"
              className="h-9 w-9 flex items-center justify-center text-[#2A9D8F] hover:bg-[#EBF8F6]"
            >
              <Crosshair className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : (
        /* Clean Compact List Mode */
        <div
          data-testid="pharmacy-list-viewport"
          className="divide-y divide-[#EFE6DD]"
        >
          {rankedPharmacies.map(({ pharmacy, meters, walkMinutes }) => {
            const isSelected = activeEntry?.pharmacy.pharmacyId === pharmacy.pharmacyId;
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
                    距住家約{' '}
                    {meters >= 1000
                      ? `${(meters / 1000).toFixed(1)} 公里`
                      : `${meters} 公尺`}{' '}
                    · 步行約 {walkMinutes} 分鐘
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
