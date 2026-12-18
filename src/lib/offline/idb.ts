/**
 * Petite base IndexedDB du mode hors ligne, sans dépendance :
 *  - « responses » : dernières réponses Supabase lues avec du réseau (cache de lecture) ;
 *  - « outbox »    : modifications faites sans réseau, en attente d'envoi.
 * Chaque entrée porte l'identifiant du compte (« owner ») : deux personnes sur le
 * même appareil ne voient jamais les données de l'autre, et la déconnexion efface tout.
 */
const DB_NAME = 'quantro_offline_data';
const DB_VERSION = 1;

export const RESPONSES = 'responses';
export const OUTBOX = 'outbox';
type StoreName = typeof RESPONSES | typeof OUTBOX;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB non disponible sur ce navigateur'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(RESPONSES)) {
        db.createObjectStore(RESPONSES, { keyPath: 'key' }).createIndex('owner', 'owner', { unique: false });
      }
      if (!db.objectStoreNames.contains(OUTBOX)) {
        db.createObjectStore(OUTBOX, { keyPath: 'id' }).createIndex('owner', 'owner', { unique: false });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('Erreur ouverture IndexedDB'));
    };
  });
  return dbPromise;
}

/** Tests : oublie la connexion ouverte (nouvelle fabrique IndexedDB). */
export function resetOfflineIdbForTests() {
  dbPromise = null;
}

async function run<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await openDb();
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    let result: T | undefined;
    if (req) req.onsuccess = () => (result = req.result);
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error ?? new Error('Erreur IndexedDB'));
    tx.onabort = () => reject(tx.error ?? new Error('Transaction IndexedDB annulée'));
  });
}

export const idbGet = <T>(store: StoreName, key: IDBValidKey) =>
  run<T>(store, 'readonly', (s) => s.get(key) as IDBRequest<T>);

export const idbPut = (store: StoreName, value: unknown) =>
  run(store, 'readwrite', (s) => {
    s.put(value);
  });

export const idbDelete = (store: StoreName, key: IDBValidKey) =>
  run(store, 'readwrite', (s) => {
    s.delete(key);
  });

export async function idbAllByOwner<T>(store: StoreName, owner: string): Promise<T[]> {
  return (await run<T[]>(store, 'readonly', (s) => s.index('owner').getAll(owner) as IDBRequest<T[]>)) ?? [];
}

export async function idbCountByOwner(store: StoreName, owner: string): Promise<number> {
  return (await run<number>(store, 'readonly', (s) => s.index('owner').count(owner))) ?? 0;
}

export async function idbDeleteByOwner(store: StoreName, owner: string): Promise<void> {
  await run(store, 'readwrite', (s) => {
    const cursorReq = s.index('owner').openCursor(owner);
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) return;
      cursor.delete();
      cursor.continue();
    };
  });
}

/** Supprime les entrées d'un compte qui ne passent pas le filtre (nettoyage du cache). */
export async function idbDeleteWhere<T>(store: StoreName, owner: string, shouldDelete: (value: T) => boolean) {
  await run(store, 'readwrite', (s) => {
    const cursorReq = s.index('owner').openCursor(owner);
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) return;
      if (shouldDelete(cursor.value as T)) cursor.delete();
      cursor.continue();
    };
  });
}
