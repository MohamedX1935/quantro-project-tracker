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
const DB_VERSION = 2;
const LEGACY_STORE = 'report_drafts';
// Brouillons rangés par compte : deux personnes sur le même appareil ne voient pas leurs brouillons
const STORE_NAME = 'report_drafts_by_owner';
// Propriétaire inconnu (brouillons créés avant la version 2) : réclamés par le premier compte qui les ouvre
const UNKNOWN_OWNER = '';

type OwnedDraft = StoredOfflineReportDraft & { ownerId: string };

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB non disponible sur ce navigateur'));
      return;
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      const tx = req.transaction;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: ['ownerId', 'taskId'] });
        store.createIndex('ownerId', 'ownerId', { unique: false });
      }
      if (tx && db.objectStoreNames.contains(LEGACY_STORE)) {
        const legacy = tx.objectStore(LEGACY_STORE);
        const target = tx.objectStore(STORE_NAME);
        legacy.openCursor().onsuccess = (event) => {
          const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
          if (!cursor) {
            db.deleteObjectStore(LEGACY_STORE);
            return;
          }
          target.put({ ...(cursor.value as StoredOfflineReportDraft), ownerId: UNKNOWN_OWNER });
          cursor.continue();
        };
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Erreur ouverture IndexedDB'));
  });
}

function runTx<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T> | void
): Promise<T | undefined> {
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const req = fn(tx.objectStore(STORE_NAME));
    let result: T | undefined;
    if (req) req.onsuccess = () => (result = req.result);
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error ?? new Error('Erreur IndexedDB'));
  });
}

const stripOwner = ({ ownerId: _ownerId, ...draft }: OwnedDraft): StoredOfflineReportDraft => draft;

export async function saveOfflineDraft(
  ownerId: string,
  draft: StoredOfflineReportDraft
): Promise<void> {
  if (!ownerId) throw new Error('Compte inconnu : brouillon non enregistré');
  const db = await openOfflineDb();
  try {
    await runTx(db, 'readwrite', (store) => {
      store.put({ ...draft, ownerId } satisfies OwnedDraft);
      store.delete([UNKNOWN_OWNER, draft.taskId]);
    });
  } finally {
    db.close();
  }
}

export async function loadOfflineDraft(
  ownerId: string,
  taskId: string
): Promise<StoredOfflineReportDraft | null> {
  if (!taskId || !ownerId) return null;
  try {
    const db = await openOfflineDb();
    try {
      const own = await runTx<OwnedDraft>(db, 'readonly', (store) => store.get([ownerId, taskId]));
      if (own) return stripOwner(own);
      const legacy = await runTx<OwnedDraft>(db, 'readonly', (store) =>
        store.get([UNKNOWN_OWNER, taskId])
      );
      return legacy ? stripOwner(legacy) : null;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function deleteOfflineDraft(ownerId: string, taskId: string): Promise<void> {
  if (!taskId || !ownerId) return;
  try {
    const db = await openOfflineDb();
    try {
      await runTx(db, 'readwrite', (store) => {
        store.delete([ownerId, taskId]);
        store.delete([UNKNOWN_OWNER, taskId]);
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignorer si IndexedDB indisponible
  }
}

/** Tâches ayant un brouillon non envoyé pour ce compte (y compris les brouillons hérités sans propriétaire). */
export async function listOfflineDraftTaskIds(ownerId: string): Promise<string[]> {
  if (!ownerId) return [];
  try {
    const db = await openOfflineDb();
    try {
      const keys = await runTx<IDBValidKey[]>(db, 'readonly', (store) => store.getAllKeys());
      return (keys ?? [])
        .map((k) => k as [string, string])
        .filter(([owner]) => owner === ownerId || owner === UNKNOWN_OWNER)
        .map(([, taskId]) => taskId);
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

/** Supprime de l'appareil tous les brouillons de ce compte (déconnexion sur un appareil partagé). */
export async function purgeOfflineDrafts(ownerId: string): Promise<void> {
  if (!ownerId) return;
  const taskIds = await listOfflineDraftTaskIds(ownerId);
  await Promise.all(taskIds.map((taskId) => deleteOfflineDraft(ownerId, taskId)));
}
