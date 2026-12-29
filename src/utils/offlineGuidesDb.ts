import {
  IfixitGuideDetail,
  isOfflineGuideSafe,
} from './repairLogic';
import type { DIYGuide } from '../types';

export type OfflineGuideKind = 'curated' | 'ifixit';

export interface OfflineSavedGuide {
  key: string; // e.g. 'curated:guide_id' or 'ifixit:12345'
  kind: OfflineGuideKind;
  title: string;
  applianceId?: string;
  applianceName: string;
  difficulty: string;
  durationLabel: string;
  savedAt: string;
  payload: DIYGuide | IfixitGuideDetail;
}

const DB_NAME = 'revive_offline_guides_v1';
const DB_VERSION = 1;
const STORE_NAME = 'guides';

function hasIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openGuidesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!hasIndexedDb()) {
      reject(new Error('IndexedDB is unavailable in this browser environment.'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        store.createIndex('kind', 'kind', { unique: false });
        store.createIndex('savedAt', 'savedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open offline guides database.'));
  });
}

function runTx<T>(
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openGuidesDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode);
        const store = tx.objectStore(STORE_NAME);
        const req = executor(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('IndexedDB operation failed.'));
        tx.oncomplete = () => db.close();
        tx.onerror = () => {
          db.close();
          reject(tx.error || new Error('IndexedDB transaction failed.'));
        };
      })
  );
}

export function makeCuratedGuideKey(guideId: string): string {
  return `curated:${guideId}`;
}

export function makeIfixitGuideKey(guideId: number | string): string {
  return `ifixit:${guideId}`;
}

export async function saveGuideOffline(
  record: Omit<OfflineSavedGuide, 'savedAt'>,
  hardGatedAppliances?: string[]
): Promise<{ saved: boolean; reason?: string; record?: OfflineSavedGuide }> {
  // Non-negotiable safety gate: lethal-hazard guides must never be cached for offline DIY teardown
  if (!isOfflineGuideSafe(record.title, record.applianceId, hardGatedAppliances)) {
    return {
      saved: false,
      reason: 'High-voltage or lethal-hazard guides cannot be saved for offline DIY viewing.',
    };
  }
  const fullRecord: OfflineSavedGuide = {
    ...record,
    savedAt: new Date().toISOString(),
  };
  await runTx('readwrite', (store) => store.put(fullRecord));
  return { saved: true, record: fullRecord };
}

export async function getOfflineGuide(key: string): Promise<OfflineSavedGuide | null> {
  if (!hasIndexedDb()) return null;
  try {
    const result = await runTx<OfflineSavedGuide | undefined>('readonly', (store) => store.get(key));
    return result || null;
  } catch {
    return null;
  }
}

export async function listOfflineGuides(): Promise<OfflineSavedGuide[]> {
  if (!hasIndexedDb()) return [];
  try {
    const items = await runTx<OfflineSavedGuide[]>('readonly', (store) => store.getAll());
    return (items || []).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  } catch {
    return [];
  }
}

export async function removeOfflineGuide(key: string): Promise<void> {
  if (!hasIndexedDb()) return;
  await runTx('readwrite', (store) => store.delete(key));
}

export async function isGuideSavedOffline(key: string): Promise<boolean> {
  const found = await getOfflineGuide(key);
  return found !== null;
}
