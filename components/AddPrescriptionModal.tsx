'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, Plus, Sparkles, X } from 'lucide-react';
import {
  AccessibleAlert,
  AccessibleBottomSheet,
  AccessibleButton,
} from './ui/AccessiblePrimitives';
import {
  fetchWithTimeout,
  isAbortOrTimeoutError,
  parseJsonSafe,
} from '@/lib/fetch-utils';
import {
  calculateNhiRefillPeriods,
  createEntityId,
  getTodayDateStr,
} from '@/lib/nhi-calculator';
import {
  MAX_PRESCRIPTION_OCR_IMAGES,
  mergeSelectedPhotos,
  normalizeImageMimeType,
} from '@/lib/prescription-ocr';
import type {
  Caree,
  CaregiverMember,
  Prescription,
  RefillPeriod,
} from '@/lib/types';

interface AddPrescriptionModalProps {
  open: boolean;
  activeCaree: Caree;
  currentUser: CaregiverMember;
  todayDate: string;
  elderMode: boolean;
  onClose: () => void;
  onAddPrescription: (rx: Prescription) => void;
}

interface SelectedPhotoItem {
  id: string;
  name: string;
  previewUrl: string;
  imageBase64: string;
  mimeType: string;
}

const TOUCH_SAFE =
  'touch-manipulation select-none [-webkit-tap-highlight-color:transparent]';

const MAX_IMAGE_DIMENSION = 1400;
const JPEG_QUALITY = 0.82;
const MAX_FALLBACK_RAW_BYTES = 8 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('無法讀取照片檔案'));
      }
    };
    reader.onerror = () => reject(new Error('讀取照片檔案失敗'));
    reader.readAsDataURL(file);
  });
}

/**
 * 前端輕量壓縮圖片（限制最長邊 1400px，避免 Android 高畫素多圖超過請求大小上限）
 */
async function compressImageForOcr(
  file: File
): Promise<{ imageBase64: string; mimeType: string; previewUrl: string }> {
  const previewUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('圖片解碼失敗'));
      el.src = previewUrl;
    });

    const { naturalWidth: w, naturalHeight: h } = img;
    if (!w || !h) {
      throw new Error('無效圖片尺寸');
    }

    const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(w, h));
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('瀏覽器不支援畫布壓縮');
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);
    const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
    if (!base64) {
      throw new Error('壓縮結果為空');
    }

    return {
      imageBase64: base64,
      mimeType: 'image/jpeg',
      previewUrl,
    };
  } catch {
    // 若特定格式無法於 Canvas 解碼（例如部分 HEIC），降級直接讀取原檔前先攔截過大檔案
    if (file.size > MAX_FALLBACK_RAW_BYTES) {
      URL.revokeObjectURL(previewUrl);
      throw new Error('此照片格式無法壓縮且檔案超過 8 MB，請改拍 JPG 或 PNG 照片後再試。');
    }
    const fallbackUrl = await readFileAsDataUrl(file);
    const base64 = fallbackUrl.includes(',')
      ? fallbackUrl.split(',')[1]
      : fallbackUrl;
    return {
      imageBase64: base64,
      mimeType: normalizeImageMimeType(file.type || 'image/jpeg'),
      previewUrl,
    };
  }
}

export default function AddPrescriptionModal({
  open,
  activeCaree,
  currentUser,
  todayDate,
  elderMode,
  onClose,
  onAddPrescription,
}: AddPrescriptionModalProps) {
  const effectiveToday = todayDate || getTodayDateStr();
  const [title, setTitle] = useState('');
  const [hospital, setHospital] = useState('');
  const [issueDate, setIssueDate] = useState(effectiveToday);
  const [daysSupply, setDaysSupply] = useState(28);
  const [totalRefills, setTotalRefills] = useState<1 | 2 | 3>(3);
  const [firstCollected, setFirstCollected] = useState(true);
  const [customPeriods, setCustomPeriods] = useState<RefillPeriod[]>(() =>
    calculateNhiRefillPeriods(
      effectiveToday,
      28,
      3,
      true,
      `${currentUser.displayName}（開立當日領取）`,
      effectiveToday
    )
  );

  const [selectedPhotos, setSelectedPhotos] = useState<SelectedPhotoItem[]>([]);
  const [preparingPhotos, setPreparingPhotos] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrNotice, setOcrNotice] = useState<{
    main: string;
    showDisclaimer?: boolean;
  } | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);

  const photosRef = useRef<SelectedPhotoItem[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    photosRef.current = selectedPhotos;
  }, [selectedPhotos]);

  useEffect(() => {
    return () => {
      for (const item of photosRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const isPhotoBusy = preparingPhotos || ocrLoading;

  const recalcPeriods = (
    nextIssue: string,
    nextDays: number,
    nextTotal: 1 | 2 | 3,
    nextFirstCollected: boolean
  ) => {
    setCustomPeriods(
      calculateNhiRefillPeriods(
        nextIssue,
        nextDays,
        nextTotal,
        nextFirstCollected,
        `${currentUser.displayName}（開立當日領取）`,
        effectiveToday
      )
    );
  };

  const clearAllPhotos = () => {
    for (const item of photosRef.current) {
      URL.revokeObjectURL(item.previewUrl);
    }
    setSelectedPhotos([]);
  };

  const handleSelectPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (fileList.length === 0 || isPhotoBusy) return;

    setOcrError(null);
    setOcrNotice(null);

    const remainingSlots = MAX_PRESCRIPTION_OCR_IMAGES - selectedPhotos.length;
    if (remainingSlots <= 0) {
      setOcrError(`最多可上傳 ${MAX_PRESCRIPTION_OCR_IMAGES} 張單據照片，請先刪除舊照片再新增。`);
      return;
    }

    const imageFiles = fileList.filter(
      (f) => !f.type || f.type.toLowerCase().startsWith('image/')
    );
    if (imageFiles.length === 0) {
      setOcrError('請選擇手機照片檔案（JPG／PNG）。');
      return;
    }

    const filesToProcess = imageFiles.slice(0, remainingSlots);
    const truncatedByLimit = imageFiles.length - filesToProcess.length;

    setPreparingPhotos(true);
    const processed: SelectedPhotoItem[] = [];
    let committed = false;
    try {
      for (const file of filesToProcess) {
        const compressed = await compressImageForOcr(file);
        processed.push({
          id: createEntityId('rximg'),
          name: file.name || '單據照片',
          previewUrl: compressed.previewUrl,
          imageBase64: compressed.imageBase64,
          mimeType: compressed.mimeType,
        });
      }

      const merged = mergeSelectedPhotos(
        selectedPhotos,
        processed,
        MAX_PRESCRIPTION_OCR_IMAGES
      );
      setSelectedPhotos(merged.next);
      committed = true;

      if (truncatedByLimit > 0 || merged.truncatedCount > 0) {
        setOcrNotice({
          main: `單次最多可合併辨識 ${MAX_PRESCRIPTION_OCR_IMAGES} 張單據照片，已保留前 ${MAX_PRESCRIPTION_OCR_IMAGES} 張。`,
        });
      }
    } catch (err) {
      setOcrError(
        err instanceof Error ? err.message : '照片處理失敗，請重新選擇。'
      );
    } finally {
      if (!committed) {
        for (const item of processed) {
          URL.revokeObjectURL(item.previewUrl);
        }
      }
      setPreparingPhotos(false);
    }
  };

  const handleRemovePhoto = (photoId: string) => {
    if (isPhotoBusy) return;
    setSelectedPhotos((prev) => {
      const target = prev.find((p) => p.id === photoId);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((p) => p.id !== photoId);
    });
  };

  const handleRunOcr = async () => {
    if (selectedPhotos.length === 0 || isPhotoBusy) return;

    setOcrError(null);
    setOcrNotice(null);
    setOcrLoading(true);

    try {
      const res = await fetchWithTimeout(
        '/api/v1/prescriptions/ocr',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            images: selectedPhotos.map((p) => ({
              imageBase64: p.imageBase64,
              mimeType: p.mimeType,
            })),
          }),
        },
        30_000
      );
      const data = await parseJsonSafe<{
        error?: string;
        extracted?: {
          title?: string;
          hospitalOrClinic?: string;
          issueDate?: string;
          daysSupplyPerRefill?: number;
          totalRefills?: number;
        };
      }>(res);
      if (!res.ok || !data.extracted) {
        throw new Error(data.error || '單據辨識失敗');
      }

      const ex = data.extracted;
      const nextDate = ex.issueDate || issueDate;
      const nextDays = ex.daysSupplyPerRefill || 28;
      const nextTotal = ([1, 2, 3].includes(ex.totalRefills ?? 0)
        ? ex.totalRefills
        : 3) as 1 | 2 | 3;

      setTitle(ex.title || '');
      setHospital(ex.hospitalOrClinic || '');
      setIssueDate(nextDate);
      setDaysSupply(nextDays);
      setTotalRefills(nextTotal);
      recalcPeriods(nextDate, nextDays, nextTotal, firstCollected);

      const countLabel =
        selectedPhotos.length > 1
          ? `已完成 ${selectedPhotos.length} 張單據合併辨識`
          : '已完成單據辨識';
      setOcrNotice({
        main: `${countLabel}並自動推算可領藥區間，請核對下方欄位。`,
        showDisclaimer: true,
      });
    } catch (err) {
      setOcrError(
        isAbortOrTimeoutError(err)
          ? '單據辨識等待較久已逾時，請確認網路後重試，或直接於下方手動填寫。'
          : err instanceof Error
            ? err.message
            : '單據辨識失敗，請改以手動填寫。'
      );
    } finally {
      setOcrLoading(false);
    }
  };

  const handleCreateRx = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPhotoBusy) return;
    const newRx: Prescription = {
      prescriptionId: createEntityId('rx'),
      careeId: activeCaree.careeId,
      title: title.trim() || '慢性病連續處方箋領藥排程',
      hospitalOrClinic: hospital.trim() || '原開立醫療院所',
      issueDate,
      daysSupplyPerRefill: daysSupply,
      totalRefills,
      isChronicContinuous: totalRefills > 1,
      refills: customPeriods,
      selectedPharmacyId: null,
    };
    onAddPrescription(newRx);
    setTitle('');
    setHospital('');
    setOcrNotice(null);
    setOcrError(null);
    clearAllPhotos();
    onClose();
  };

  return (
    <AccessibleBottomSheet
      open={open}
      title={`新增 ${activeCaree.nickname} 的慢箋／領藥排程`}
      onClose={onClose}
    >
      <div className="space-y-4 pb-4">
        {/* Multi-Photo Upload & Preview Block */}
        <div
          data-testid="rx-photo-upload-section"
          className="rounded-2xl border border-[#F6D5BE] bg-[#FFF4EC]/75 p-4 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 flex items-center gap-2 flex-wrap">
              <p
                className={`font-bold text-[#2B2D42] break-words whitespace-normal ${
                  elderMode ? 'text-base' : 'text-sm'
                }`}
              >
                拍攝處方箋自動帶入
              </p>
              {selectedPhotos.length > 0 && (
                <span className="text-xs font-bold text-[#1F7A6F] bg-[#EBF8F6] border border-[#BBE5DF] rounded-lg px-2 py-0.5 tabular-nums">
                  已選 {selectedPhotos.length} / {MAX_PRESCRIPTION_OCR_IMAGES} 張
                </span>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              data-testid="rx-photo-file-input"
              onChange={(e) => void handleSelectPhotos(e)}
              disabled={isPhotoBusy || selectedPhotos.length >= MAX_PRESCRIPTION_OCR_IMAGES}
              className="hidden"
            />

            {selectedPhotos.length === 0 ? (
              <button
                type="button"
                data-testid="rx-upload-photo-btn"
                disabled={isPhotoBusy}
                onClick={() => fileInputRef.current?.click()}
                className={`inline-flex items-center justify-center gap-2 rounded-xl border border-[#E07A38]/40 bg-white hover:bg-[#FFFBF7] hover:border-[#E07A38] px-4 text-[#C05621] font-bold shadow-xs w-full sm:w-auto shrink-0 transition-colors disabled:opacity-60 ${TOUCH_SAFE} ${
                  elderMode ? 'min-h-[52px] text-base' : 'min-h-[46px] text-sm'
                }`}
              >
                {preparingPhotos ? (
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                ) : (
                  <Camera className="h-4 w-4 text-[#E07A38] shrink-0" />
                )}
                <span>{preparingPhotos ? '處理照片中...' : '上傳單據照片（可多選）'}</span>
              </button>
            ) : (
              selectedPhotos.length < MAX_PRESCRIPTION_OCR_IMAGES && (
                <button
                  type="button"
                  data-testid="rx-add-more-photos-btn"
                  disabled={isPhotoBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E07A38]/40 bg-white hover:bg-[#FFFBF7] hover:border-[#E07A38] px-3.5 text-[#C05621] font-bold w-full sm:w-auto shrink-0 transition-colors disabled:opacity-60 ${TOUCH_SAFE} ${
                    elderMode ? 'min-h-[50px] text-base' : 'min-h-[44px] text-sm'
                  }`}
                >
                  <Plus className="h-4 w-4 shrink-0" />
                  <span>繼續新增照片</span>
                </button>
              )
            )}
          </div>

          {/* Thumbnail Preview Grid */}
          {selectedPhotos.length > 0 && (
            <div className="space-y-3 pt-1">
              <div
                data-testid="rx-photo-preview-strip"
                className="grid grid-cols-3 sm:grid-cols-5 gap-2.5"
              >
                {selectedPhotos.map((photo, index) => (
                  <div
                    key={photo.id}
                    data-testid="rx-photo-thumb"
                    className="relative aspect-square rounded-xl border border-[#E2D9CF] bg-white shadow-xs"
                  >
                    <div className="h-full w-full rounded-xl overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photo.previewUrl}
                        alt={`已選單據照片 ${index + 1}`}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <span className="absolute bottom-1 left-1 rounded-md bg-[#2B2D42]/75 px-1.5 py-0.5 text-xs font-bold text-white tabular-nums">
                      #{index + 1}
                    </span>
                    <button
                      type="button"
                      data-testid={`rx-photo-remove-${index}`}
                      disabled={isPhotoBusy}
                      aria-label={`移除第 ${index + 1} 張照片`}
                      onClick={() => handleRemovePhoto(photo.id)}
                      className={`absolute -top-2 -right-2 min-h-[44px] min-w-[44px] flex items-start justify-end p-1 disabled:opacity-50 ${TOUCH_SAFE}`}
                    >
                      <span className="h-6 w-6 rounded-full bg-[#2B2D42]/85 hover:bg-[#C53030] text-white flex items-center justify-center shadow-sm transition-colors">
                        <X className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="button"
                data-testid="rx-run-ocr-btn"
                disabled={isPhotoBusy}
                onClick={() => void handleRunOcr()}
                className={`w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#E07A38] hover:bg-[#C9682A] active:bg-[#B85A1F] text-white font-bold shadow-sm transition-colors disabled:bg-[#E5DDD5] disabled:text-[#7A7168] disabled:shadow-none disabled:cursor-not-allowed ${TOUCH_SAFE} ${
                  elderMode ? 'min-h-[54px] text-base' : 'min-h-[48px] text-sm sm:text-base'
                }`}
              >
                {ocrLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    <span>
                      正在辨識 {selectedPhotos.length} 張單據...
                    </span>
                  </>
                ) : preparingPhotos ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    <span>壓縮處理照片中...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4 shrink-0" />
                    <span>
                      {selectedPhotos.length > 1
                        ? `合併辨識 ${selectedPhotos.length} 張單據並帶入`
                        : '辨識單據並自動帶入'}
                    </span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {ocrError && (
          <AccessibleAlert tone="rose" onDismiss={() => setOcrError(null)}>
            {ocrError}
          </AccessibleAlert>
        )}

        {ocrNotice && (
          <AccessibleAlert tone="mist" onDismiss={() => setOcrNotice(null)}>
            <p className="font-medium leading-snug">{ocrNotice.main}</p>
            {ocrNotice.showDisclaimer && (
              <p className="text-xs text-[#5C6B68] mt-1 font-normal">
                ※ AI 輔助整理，請以醫院單據與醫師指示為準
              </p>
            )}
          </AccessibleAlert>
        )}

        <form onSubmit={handleCreateRx} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="add-rx-title"
                className="text-sm font-bold text-[#2B2D42]"
              >
                處方或追蹤名稱
              </label>
              <input
                id="add-rx-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例：高血壓慢性病連續處方箋"
                className="w-full rounded-xl border border-[#D4C9BD] bg-white px-3.5 min-h-[48px] text-sm text-[#2B2D42] focus:border-[#E07A38] focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="add-rx-hospital"
                className="text-sm font-bold text-[#2B2D42]"
              >
                開立醫療院所
              </label>
              <input
                id="add-rx-hospital"
                type="text"
                value={hospital}
                onChange={(e) => setHospital(e.target.value)}
                placeholder="例：台大醫院 心臟內科"
                className="w-full rounded-xl border border-[#D4C9BD] bg-white px-3.5 min-h-[48px] text-sm text-[#2B2D42] focus:border-[#E07A38] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="add-rx-issue-date"
                className="text-sm font-bold text-[#2B2D42]"
              >
                開立日期
              </label>
              <input
                id="add-rx-issue-date"
                type="date"
                required
                value={issueDate}
                onChange={(e) => {
                  setIssueDate(e.target.value);
                  recalcPeriods(
                    e.target.value,
                    daysSupply,
                    totalRefills,
                    firstCollected
                  );
                }}
                className="w-full rounded-xl border border-[#D4C9BD] bg-white px-3 min-h-[48px] text-sm font-mono tabular-nums text-[#2B2D42] focus:border-[#E07A38] focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="add-rx-days"
                className="text-sm font-bold text-[#2B2D42]"
              >
                每次天數
              </label>
              <input
                id="add-rx-days"
                type="number"
                min={7}
                max={90}
                value={daysSupply}
                onChange={(e) => {
                  const val = Number(e.target.value) || 28;
                  setDaysSupply(val);
                  recalcPeriods(issueDate, val, totalRefills, firstCollected);
                }}
                className="w-full rounded-xl border border-[#D4C9BD] bg-white px-3 min-h-[48px] text-sm font-mono tabular-nums text-[#2B2D42] focus:border-[#E07A38] focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="add-rx-refills"
                className="text-sm font-bold text-[#2B2D42]"
              >
                調劑次數
              </label>
              <select
                id="add-rx-refills"
                value={totalRefills}
                onChange={(e) => {
                  const val = Number(e.target.value) as 1 | 2 | 3;
                  setTotalRefills(val);
                  recalcPeriods(issueDate, daysSupply, val, firstCollected);
                }}
                className="w-full rounded-xl border border-[#D4C9BD] bg-white px-3 min-h-[48px] text-sm text-[#2B2D42] focus:border-[#E07A38] focus:outline-none"
              >
                <option value={3}>3 次（慢箋）</option>
                <option value={2}>2 次</option>
                <option value={1}>1 次</option>
              </select>
            </div>
          </div>

          <label
            className={`flex items-center gap-3 text-sm text-[#2B2D42] cursor-pointer py-1 min-h-[44px] ${TOUCH_SAFE}`}
          >
            <input
              type="checkbox"
              checked={firstCollected}
              onChange={(e) => {
                setFirstCollected(e.target.checked);
                recalcPeriods(issueDate, daysSupply, totalRefills, e.target.checked);
              }}
              className="h-5 w-5 rounded border-[#D4C9BD] accent-[#2A9D8F] shrink-0"
            />
            <span className="break-words whitespace-normal font-medium">
              第 1 次用藥已於開立當日在院所領取完成
            </span>
          </label>

          <div className="rounded-2xl border border-[#F6D5BE] bg-[#FFFBF7] p-4 space-y-3">
            <p className="text-xs sm:text-sm font-bold text-[#9A4A18] break-words whitespace-normal">
              健保公式預設推算之可領藥起訖日（可手動覆寫）
            </p>
            <div className="space-y-3">
              {customPeriods.map((p, idx) => (
                <div
                  key={p.refillSequence}
                  className="flex flex-col sm:grid sm:grid-cols-12 sm:items-center gap-2 text-sm"
                >
                  <span className="sm:col-span-3 font-bold text-[#2B2D42]">
                    第 {p.refillSequence} 次
                  </span>
                  <div className="sm:col-span-9 grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2">
                    <input
                      type="date"
                      value={p.windowStartDate}
                      onChange={(e) =>
                        setCustomPeriods((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, windowStartDate: e.target.value }
                              : item
                          )
                        )
                      }
                      className="w-full min-w-0 rounded-xl border border-[#DFD6CC] bg-white px-2.5 min-h-[44px] font-mono text-xs sm:text-sm tabular-nums text-[#2B2D42]"
                    />
                    <span className="hidden sm:inline text-center text-[#9A4A18]">
                      ～
                    </span>
                    <input
                      type="date"
                      value={p.windowEndDate}
                      onChange={(e) =>
                        setCustomPeriods((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, windowEndDate: e.target.value }
                              : item
                          )
                        )
                      }
                      className="w-full min-w-0 rounded-xl border border-[#DFD6CC] bg-white px-2.5 min-h-[44px] font-mono text-xs sm:text-sm tabular-nums text-[#2B2D42]"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <AccessibleButton
              type="submit"
              variant="orange"
              elderMode={elderMode}
              disabled={isPhotoBusy}
              className="flex-1"
            >
              建立排程並開啟提醒
            </AccessibleButton>
            <AccessibleButton
              type="button"
              variant="secondary"
              elderMode={elderMode}
              onClick={onClose}
            >
              取消
            </AccessibleButton>
          </div>
        </form>
      </div>
    </AccessibleBottomSheet>
  );
}
