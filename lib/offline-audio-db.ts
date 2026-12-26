/**
 * IndexedDB 大型離線資料存放區：
 * - 將離線語音 Base64／音檔移出 5 MB localStorage，避免塞爆觸發 QuotaExceededError
 * - 同時保存雲端登入模式之離線待同步佇列（依 ownerUserId 隔離），重整頁面不遺失
 */
import type { OfflineQueueItem } from './types';

const DB_NAME = 'carecompanion_offline_v1';
const DB_VERSION = 1;
const AUDIO_STORE = 'offline_audio';
const QUEUE_STORE = 'offline_queue';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(AUDIO_STORE)) {
          db.createObjectStore(AUDIO_STORE);
        }
        if (!db.objectStoreNames.contains(QUEUE_STORE)) {
          db.createObjectStore(QUEUE_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function putOfflineAudio(
  key: string,
  payload: { base64: string; mimeType: string }
): Promise<boolean> {
  const db = await openOfflineDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(AUDIO_STORE, 'readwrite');
      tx.objectStore(AUDIO_STORE).put(payload, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function getOfflineAudio(
  key: string
): Promise<{ base64: string; mimeType: string } | null> {
  const db = await openOfflineDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(AUDIO_STORE, 'readonly');
      const req = tx.objectStore(AUDIO_STORE).get(key);
      req.onsuccess = () =>
        resolve((req.result as { base64: string; mimeType: string }) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteOfflineAudio(key: string): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(AUDIO_STORE, 'readwrite');
      tx.objectStore(AUDIO_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveOfflineQueueToIdb(
  scopeKey: string,
  items: OfflineQueueItem[]
): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(QUEUE_STORE, 'readwrite');
      tx.objectStore(QUEUE_STORE).put(items, scopeKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadOfflineQueueFromIdb(
  scopeKey: string
): Promise<OfflineQueueItem[]> {
  const db = await openOfflineDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(QUEUE_STORE, 'readonly');
      const req = tx.objectStore(QUEUE_STORE).get(scopeKey);
      req.onsuccess = () =>
        resolve(Array.isArray(req.result) ? (req.result as OfflineQueueItem[]) : []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}
