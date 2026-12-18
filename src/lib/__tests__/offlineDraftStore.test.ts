import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  deleteOfflineDraft,
  listOfflineDraftTaskIds,
  loadOfflineDraft,
  purgeOfflineDrafts,
  saveOfflineDraft,
  type StoredOfflineReportDraft,
} from '@/lib/offlineDraftStore';

const draft = (taskId: string, summary = 'Résumé'): StoredOfflineReportDraft => ({
  taskId,
  savedAtIso: '2026-12-18T10:00:00.000Z',
  savedAtLabel: '10:00',
  sectorPack: 'standard',
  arrivalTime: '',
  departureTime: '',
  timeSpent: '',
  quality: 'tres-bon',
  deliveryStatus: 'conforme',
  location: '',
  summary,
  difficulties: '',
  solutions: '',
  recommendations: '',
  checklist: [],
  technicalReadings: [],
  files: [],
});

describe('offlineDraftStore', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('isole les brouillons par compte sur un même appareil', async () => {
    await saveOfflineDraft('alice', draft('t1', 'A'));
    await saveOfflineDraft('bob', draft('t1', 'B'));
    expect((await loadOfflineDraft('alice', 't1'))?.summary).toBe('A');
    expect((await loadOfflineDraft('bob', 't1'))?.summary).toBe('B');
    expect(await listOfflineDraftTaskIds('carol')).toEqual([]);
    expect(await loadOfflineDraft('carol', 't1')).toBeNull();
  });

  it('supprime et purge uniquement les brouillons du compte', async () => {
    await saveOfflineDraft('alice', draft('t1'));
    await saveOfflineDraft('alice', draft('t2'));
    await saveOfflineDraft('bob', draft('t3'));
    await deleteOfflineDraft('alice', 't1');
    expect(await listOfflineDraftTaskIds('alice')).toEqual(['t2']);
    await purgeOfflineDrafts('alice');
    expect(await listOfflineDraftTaskIds('alice')).toEqual([]);
    expect(await listOfflineDraftTaskIds('bob')).toEqual(['t3']);
  });

  it('reprend les brouillons de la version précédente sans les perdre', async () => {
    // Base v1 : magasin unique indexé par tâche, sans propriétaire
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('quantro_offline_db', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('report_drafts', { keyPath: 'taskId' });
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('report_drafts', 'readwrite');
        tx.objectStore('report_drafts').put(draft('ancien', 'v1'));
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });

    expect(await listOfflineDraftTaskIds('alice')).toEqual(['ancien']);
    expect((await loadOfflineDraft('alice', 'ancien'))?.summary).toBe('v1');
    // Une fois réenregistré, il appartient au compte qui l'a repris
    await saveOfflineDraft('alice', draft('ancien', 'v2'));
    expect(await listOfflineDraftTaskIds('bob')).toEqual([]);
    expect((await loadOfflineDraft('alice', 'ancien'))?.summary).toBe('v2');
  });

  it('refuse un enregistrement sans compte', async () => {
    await expect(saveOfflineDraft('', draft('t1'))).rejects.toThrow();
    expect(await listOfflineDraftTaskIds('')).toEqual([]);
  });
});
