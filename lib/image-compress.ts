/**
 * 共用手機圖片壓縮工具（處方箋 OCR 與門診附加單據共用）：
 * - 確保 Blob URL 於 finally 必釋放（防止 Android 記憶體洩漏）
 * - 壓縮完成立即將 canvas 寬高歸零釋放 GPU 記憶體
 * - 嚴格限制壓縮後不超過 server 單張 6 MB 上限（預設目標 <= 5 MB）
 */

export const MAX_CLIENT_UPLOAD_IMAGE_BYTES = 5 * 1024 * 1024;

export interface CompressedImageResult {
  base64: string;
  mimeType: string;
  previewDataUrl: string;
  byteLength: number;
}

function estimateBase64Bytes(base64: string): number {
  const clean = base64.replace(/\s+/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('無法讀取圖片內容'));
    };
    reader.onerror = () => reject(new Error('圖片讀取失敗'));
    reader.readAsDataURL(file);
  });
}

export async function compressImageForUpload(
  file: File,
  options?: {
    maxDimension?: number;
    quality?: number;
    maxBytes?: number;
    isCancelled?: () => boolean;
  }
): Promise<CompressedImageResult> {
  const maxDimension = options?.maxDimension ?? 1600;
  const quality = options?.quality ?? 0.82;
  const maxBytes = options?.maxBytes ?? MAX_CLIENT_UPLOAD_IMAGE_BYTES;

  const objectUrl = URL.createObjectURL(file);
  let canvas: HTMLCanvasElement | null = null;

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('無法載入圖片格式'));
      el.src = objectUrl;
    });

    if (options?.isCancelled?.()) {
      throw new Error('UPLOAD_CANCELLED');
    }

    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height, 1));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('瀏覽器無法建立圖片壓縮畫布');
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // 依序嘗試降低品質直到低於 maxBytes（避免高畫素 Android 照片超出伺服器 6 MB 上限）
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    let base64 = dataUrl.split(',')[1] ?? '';
    let byteLength = estimateBase64Bytes(base64);

    if (byteLength > maxBytes) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.62);
      base64 = dataUrl.split(',')[1] ?? '';
      byteLength = estimateBase64Bytes(base64);
    }

    if (byteLength > maxBytes) {
      const smallerCanvas = document.createElement('canvas');
      try {
        smallerCanvas.width = Math.max(1, Math.round(targetW * 0.7));
        smallerCanvas.height = Math.max(1, Math.round(targetH * 0.7));
        const sCtx = smallerCanvas.getContext('2d');
        if (sCtx) {
          sCtx.drawImage(canvas, 0, 0, smallerCanvas.width, smallerCanvas.height);
          dataUrl = smallerCanvas.toDataURL('image/jpeg', 0.6);
          base64 = dataUrl.split(',')[1] ?? '';
          byteLength = estimateBase64Bytes(base64);
        }
      } finally {
        smallerCanvas.width = 0;
        smallerCanvas.height = 0;
      }
    }

    if (byteLength > maxBytes) {
      throw new Error('圖片壓縮後仍超過 5 MB 上限，請改用較小張照片或裁切後再上傳。');
    }

    return {
      base64,
      mimeType: 'image/jpeg',
      previewDataUrl: dataUrl,
      byteLength,
    };
  } catch (err) {
    if (err instanceof Error && err.message === 'UPLOAD_CANCELLED') {
      throw err;
    }
    if (err instanceof Error && err.message.includes('5 MB 上限')) {
      throw err;
    }
    // 僅在原檔確實不超過上限時允許 fallback 直接讀取，避免 8 MB 照片送到伺服器被 413 拒收
    if (file.size > maxBytes) {
      throw new Error('照片檔案超過 5 MB 上限且無法自動壓縮，請縮小解析度或截圖後再試。');
    }
    const fallbackUrl = await readFileAsDataUrl(file);
    const commaIdx = fallbackUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? fallbackUrl.slice(commaIdx + 1) : fallbackUrl;
    return {
      base64,
      mimeType: file.type || 'image/jpeg',
      previewDataUrl: fallbackUrl,
      byteLength: estimateBase64Bytes(base64),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}
