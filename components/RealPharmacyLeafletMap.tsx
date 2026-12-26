'use client';

import React, { useEffect, useRef } from 'react';
import 'leaflet/dist/leaflet.css';
import type { LayerGroup, Map as LeafletMap } from 'leaflet';
import { Crosshair, Minus, Plus } from 'lucide-react';
import {
  formatDistanceLabel,
  type GeoLatLng,
} from '@/lib/calendar-utils';
import type { PharmacyPartner } from '@/lib/types';

export interface RealMapPharmacyEntry {
  pharmacy: PharmacyPartner;
  meters: number;
  walkMinutes: number;
  latLng: GeoLatLng;
}

interface RealPharmacyLeafletMapProps {
  careeNickname: string;
  homeLatLng: GeoLatLng;
  rankedPharmacies: RealMapPharmacyEntry[];
  selectedPharmacyId: string | null;
  onSelectPharmacy: (pharmacyId: string) => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export default function RealPharmacyLeafletMap({
  careeNickname,
  homeLatLng,
  rankedPharmacies,
  selectedPharmacyId,
  onSelectPharmacy,
}: RealPharmacyLeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const leafletRef = useRef<typeof import('leaflet') | null>(null);
  const layerGroupRef = useRef<LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectPharmacy);
  useEffect(() => {
    onSelectRef.current = onSelectPharmacy;
  }, [onSelectPharmacy]);

  const fitAllPoints = () => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!map || !L) return;
    const pts: Array<[number, number]> = [
      [homeLatLng.lat, homeLatLng.lng],
      ...rankedPharmacies.map((e): [number, number] => [e.latLng.lat, e.latLng.lng]),
    ];
    if (pts.length === 1) {
      map.setView(pts[0], 16, { animate: true });
      return;
    }
    const bounds = L.latLngBounds(pts);
    map.fitBounds(bounds, { padding: [46, 52], maxZoom: 17, animate: true });
  };

  // Initialize Leaflet map once on client
  useEffect(() => {
    let cancelled = false;
    let invalidateTimer: number | null = null;

    void (async () => {
      const container = containerRef.current;
      if (!container || mapRef.current) return;

      const L = (await import('leaflet')).default;
      if (cancelled || !containerRef.current || mapRef.current) return;

      leafletRef.current = L;
      const map = L.map(containerRef.current, {
        center: [homeLatLng.lat, homeLatLng.lng],
        zoom: 16,
        zoomControl: false,
        attributionControl: true,
        scrollWheelZoom: false,
      });

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
        maxZoom: 19,
      }).addTo(map);

      const group = L.layerGroup().addTo(map);
      mapRef.current = map;
      layerGroupRef.current = group;

      // Ensure tiles fill container after layout/modal animation settles
      invalidateTimer = window.setTimeout(() => {
        invalidateTimer = null;
        if (!cancelled && mapRef.current) {
          mapRef.current.invalidateSize();
        }
      }, 150);

      // Fit initial markers
      const pts: Array<[number, number]> = [
        [homeLatLng.lat, homeLatLng.lng],
        ...rankedPharmacies.map((e): [number, number] => [e.latLng.lat, e.latLng.lng]),
      ];
      if (pts.length > 1) {
        map.fitBounds(L.latLngBounds(pts), { padding: [46, 52], maxZoom: 17 });
      }
    })();

    return () => {
      cancelled = true;
      if (invalidateTimer !== null) {
        window.clearTimeout(invalidateTimer);
        invalidateTimer = null;
      }
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
      }
    };
    // Intentionally initialize map once; markers/lines update in effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-render markers & connecting route line whenever selection/data changes
  useEffect(() => {
    const syncMarkers = () => {
      const map = mapRef.current;
      const L = leafletRef.current;
      const group = layerGroupRef.current;
      if (!map || !L || !group) return false;

      group.clearLayers();

      const activeEntry =
        rankedPharmacies.find((item) => item.pharmacy.pharmacyId === selectedPharmacyId) ??
        rankedPharmacies[0] ??
        null;

      if (activeEntry) {
        L.polyline(
          [
            [homeLatLng.lat, homeLatLng.lng],
            [activeEntry.latLng.lat, activeEntry.latLng.lng],
          ],
          {
            color: '#2A9D8F',
            weight: 3,
            dashArray: '6 6',
            opacity: 0.9,
          }
        ).addTo(group);
      }

      // Home marker
      const homeLabel = escapeHtml(`${careeNickname}的家`);
      const homeIcon = L.divIcon({
        className: 'care-home-pin',
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        html: `
          <div style="position:relative;display:flex;align-items:center;justify-content:center;width:34px;height:34px;">
            <span style="display:flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:9999px;background:#2B2D42;color:#fff;border:2px solid #fff;box-shadow:0 3px 10px rgba(43,45,66,0.35);">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
            </span>
            <span style="position:absolute;left:50%;bottom:calc(100% + 4px);transform:translateX(-50%);background:#2B2D42;color:#fff;padding:2px 7px;border-radius:6px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.22);">${homeLabel}</span>
          </div>
        `,
      });
      L.marker([homeLatLng.lat, homeLatLng.lng], {
        icon: homeIcon,
        zIndexOffset: 200,
        interactive: false,
      }).addTo(group);

      // Partner pharmacy markers
      for (const entry of rankedPharmacies) {
        const isSelected = activeEntry?.pharmacy.pharmacyId === entry.pharmacy.pharmacyId;
        const shortName = escapeHtml(entry.pharmacy.name.split('（')[0]);
        const distLabel = formatDistanceLabel(entry.meters, 'compact');

        const bg = isSelected ? '#2A9D8F' : '#FFFFFF';
        const fg = isSelected ? '#FFFFFF' : '#E07A38';
        const border = isSelected ? '#FFFFFF' : '#E07A38';
        const labelBg = isSelected ? '#2A9D8F' : '#FFFFFF';
        const labelColor = isSelected ? '#FFFFFF' : '#2B2D42';
        const labelBorder = isSelected ? '#1F7A6F' : '#EFE6DD';

        const labelHtml = isSelected
          ? `<span style="position:absolute;left:50%;top:calc(100% + 2px);transform:translateX(-50%);background:${labelBg};color:${labelColor};border:1px solid ${labelBorder};padding:3px 9px;border-radius:8px;font-size:13px;font-weight:800;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.18);">${shortName} · ${distLabel}</span>`
          : '';

        const icon = L.divIcon({
          className: 'care-pharmacy-pin',
          iconSize: [44, 44],
          iconAnchor: [22, 22],
          html: `
            <button type="button" title="${shortName} · ${distLabel}" aria-label="${shortName} ${distLabel}" style="position:relative;display:flex;align-items:center;justify-content:center;width:44px;height:44px;background:transparent;border:none;padding:0;cursor:pointer;">
              <span style="display:flex;align-items:center;justify-content:center;width:${isSelected ? 36 : 32}px;height:${isSelected ? 36 : 32}px;border-radius:9999px;background:${bg};color:${fg};border:2.5px solid ${border};box-shadow:0 4px 12px rgba(0,0,0,0.22);">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/></svg>
              </span>
              ${labelHtml}
            </button>
          `,
        });

        const marker = L.marker([entry.latLng.lat, entry.latLng.lng], {
          icon,
          zIndexOffset: isSelected ? 500 : 300,
        });
        marker.on('click', () => {
          onSelectRef.current(entry.pharmacy.pharmacyId);
        });
        marker.addTo(group);
      }
      return true;
    };

    if (!syncMarkers()) {
      let attempts = 0;
      const retry = window.setInterval(() => {
        attempts += 1;
        if (syncMarkers() || attempts >= 60) {
          window.clearInterval(retry);
        }
      }, 80);
      return () => window.clearInterval(retry);
    }
  }, [careeNickname, homeLatLng.lat, homeLatLng.lng, rankedPharmacies, selectedPharmacyId]);

  return (
    <div className="relative h-[280px] sm:h-[320px] w-full bg-[#EAECE6]">
      <div
        ref={containerRef}
        data-testid="pharmacy-map-viewport"
        className="h-full w-full"
      />

      {/* Crisp Floating Map Controls */}
      <div className="absolute right-2.5 bottom-7 z-[400] flex flex-col rounded-xl border border-[#EFE6DD] bg-[#FFFFFF]/95 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => mapRef.current?.zoomIn()}
          aria-label="放大地圖"
          className="h-11 w-11 flex items-center justify-center text-[#2B2D42] hover:bg-[#FFFBF7] border-b border-[#EFE6DD] transition-all active:scale-[0.96]"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.zoomOut()}
          aria-label="縮小地圖"
          className="h-11 w-11 flex items-center justify-center text-[#2B2D42] hover:bg-[#FFFBF7] border-b border-[#EFE6DD] transition-all active:scale-[0.96]"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={fitAllPoints}
          aria-label="重設地圖視野"
          className="h-11 w-11 flex items-center justify-center text-[#2A9D8F] hover:bg-[#EBF8F6] transition-all active:scale-[0.96]"
        >
          <Crosshair className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
