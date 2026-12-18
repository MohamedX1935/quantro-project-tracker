import type { DeliveryStatus, ReportChecklistItem } from '@/lib/reportFormatters';
import type { PunctualGpsPosition } from '@/lib/probativeUtils';
import type { SectorPackId, TechnicalReadingItem } from '@/lib/sectorPacks';

export interface StoredOfflineAttachment {
  id: string;
  name: string;
  type: string;
  size: number;
  blob: Blob;
  caption: string;
}

export interface StoredOfflineReportDraft {
  taskId: string;
  savedAtIso: string;
  savedAtLabel: string;
  sectorPack: SectorPackId;
  arrivalTime: string;
  departureTime: string;
  timeSpent: string;
  quality: string;
  deliveryStatus: DeliveryStatus;
  location: string;
  summary: string;
  difficulties: string;
  solutions: string;
  recommendations: string;
  checklist: ReportChecklistItem[];
  technicalReadings: TechnicalReadingItem[];
  files: StoredOfflineAttachment[];
  // Signature client capturée hors-ligne (optionnelle)
  signerName?: string;
  signerRole?: string;
  signerEmail?: string;
  consentAccepted?: boolean;
  signatureBlob?: Blob | null;
  // Heure réelle de la signature sur l'appareil (conservée jusqu'à la synchronisation)
  signatureCapturedAtIso?: string;
  gpsPosition?: PunctualGpsPosition | null;
}

const DB_NAME = 'quantro_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'report_drafts';

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB non disponible sur ce navigateur'));
      return;
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'taskId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Erreur ouverture IndexedDB'));
  });
}

export async function saveOfflineDraft(draft: StoredOfflineReportDraft): Promise<void> {
  const db = await openOfflineDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(draft);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Échec sauvegarde hors-ligne'));
    });
  } finally {
    db.close();
  }
}

export async function loadOfflineDraft(
  taskId: string
): Promise<StoredOfflineReportDraft | null> {
  if (!taskId) return null;
  try {
    const db = await openOfflineDb();
    try {
      return await new Promise<StoredOfflineReportDraft | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(taskId);
        req.onsuccess = () => resolve((req.result as StoredOfflineReportDraft) || null);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function deleteOfflineDraft(taskId: string): Promise<void> {
  if (!taskId) return;
  try {
    const db = await openOfflineDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(taskId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignorer si IndexedDB indisponible
  }
}

export async function listOfflineDraftTaskIds(): Promise<string[]> {
  try {
    const db = await openOfflineDb();
    try {
      return await new Promise<string[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAllKeys();
        req.onsuccess = () => resolve((req.result || []).map((k) => String(k)));
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}
