import { toTraditionalChinese } from './zh-tw';

export const MAX_PRESCRIPTION_OCR_IMAGES = 5;

export interface OcrImageInput {
  imageBase64: string;
  mimeType: string;
}

export interface ExtractedPrescriptionResult {
  title: string;
  hospitalOrClinic: string;
  issueDate: string;
  daysSupplyPerRefill: number;
  totalRefills: 1 | 2 | 3;
  isChronicContinuous: boolean;
}

export function normalizeImageMimeType(rawMime?: string): string {
  if (!rawMime || typeof rawMime !== 'string') return 'image/jpeg';
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (base === 'image/jpg') return 'image/jpeg';
  if (base.startsWith('image/')) return base;
  return 'image/jpeg';
}

export function stripDataUrlPrefix(raw: string): string {
  const trimmed = raw.trim();
  const commaIdx = trimmed.indexOf(',');
  if (trimmed.startsWith('data:') && commaIdx !== -1) {
    return trimmed.slice(commaIdx + 1).trim();
  }
  return trimmed;
}

/**
 * 同時相容單張舊格式 ({ imageBase64, mimeType }) 與多張新格式 ({ images: [...] })
 */
export function parseOcrRequestImagesFromJson(
  body: unknown,
  maxImages: number = MAX_PRESCRIPTION_OCR_IMAGES
): OcrImageInput[] {
  if (!body || typeof body !== 'object') return [];
  const obj = body as {
    imageBase64?: unknown;
    mimeType?: unknown;
    images?: unknown;
  };

  const candidates: Array<{ imageBase64?: unknown; mimeType?: unknown }> = [];
  if (Array.isArray(obj.images)) {
    for (const item of obj.images) {
      if (item && typeof item === 'object') {
        candidates.push(item as { imageBase64?: unknown; mimeType?: unknown });
      }
    }
  } else if (typeof obj.imageBase64 === 'string') {
    candidates.push({
      imageBase64: obj.imageBase64,
      mimeType: obj.mimeType,
    });
  }

  const normalized: OcrImageInput[] = [];
  for (const item of candidates) {
    if (normalized.length >= maxImages) break;
    if (typeof item.imageBase64 !== 'string') continue;
    const rawMime = typeof item.mimeType === 'string' ? item.mimeType : '';
    if (rawMime && !rawMime.trim().toLowerCase().startsWith('image/')) {
      continue;
    }
    const cleanBase64 = stripDataUrlPrefix(item.imageBase64);
    if (!cleanBase64) continue;
    normalized.push({
      imageBase64: cleanBase64,
      mimeType: normalizeImageMimeType(rawMime || 'image/jpeg'),
    });
  }

  return normalized;
}

function isValidGregorianDate(year: number, month: number, day: number): boolean {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() + 1 === month &&
    dt.getUTCDate() === day
  );
}

/**
 * 支援將西曆或民國年字串正規化為 YYYY-MM-DD（含真實曆法日期驗證）
 */
export function normalizePrescriptionIssueDate(raw?: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return isValidGregorianDate(year, month, day) ? trimmed : '';
  }
  const slashMatch = trimmed.match(/^(\d{2,4})[/.年-](\d{1,2})[/.月-](\d{1,2})日?$/);
  if (slashMatch) {
    let year = Number(slashMatch[1]);
    const month = Number(slashMatch[2]);
    const day = Number(slashMatch[3]);
    if (year > 0 && year < 1911) {
      year += 1911;
    }
    if (isValidGregorianDate(year, month, day)) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return '';
}

export function normalizeExtractedPrescription(
  parsed: Record<string, unknown>
): ExtractedPrescriptionResult {
  const rawDays = Number(parsed.daysSupplyPerRefill);
  const daysSupplyPerRefill =
    Number.isFinite(rawDays) && rawDays >= 7 && rawDays <= 90
      ? Math.round(rawDays)
      : 28;

  const rawRefills = Number(parsed.totalRefills);
  const totalRefills = ([1, 2, 3].includes(rawRefills)
    ? rawRefills
    : 3) as 1 | 2 | 3;

  return {
    title: toTraditionalChinese(
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim()
        : '門診處方箋領藥排程'
    ),
    hospitalOrClinic: toTraditionalChinese(
      typeof parsed.hospitalOrClinic === 'string'
        ? parsed.hospitalOrClinic.trim()
        : ''
    ),
    issueDate: normalizePrescriptionIssueDate(parsed.issueDate),
    daysSupplyPerRefill,
    totalRefills,
    isChronicContinuous:
      typeof parsed.isChronicContinuous === 'boolean'
        ? parsed.isChronicContinuous
        : totalRefills > 1,
  };
}

/**
 * 累積合併使用者分次或多選上傳的照片，並限制上限張數
 */
export function mergeSelectedPhotos<T>(
  existing: T[],
  incoming: T[],
  maxCount: number = MAX_PRESCRIPTION_OCR_IMAGES
): { next: T[]; addedCount: number; truncatedCount: number } {
  const remainingSlots = Math.max(0, maxCount - existing.length);
  const accepted = incoming.slice(0, remainingSlots);
  const truncatedCount = Math.max(0, incoming.length - accepted.length);
  return {
    next: [...existing, ...accepted],
    addedCount: accepted.length,
    truncatedCount,
  };
}
