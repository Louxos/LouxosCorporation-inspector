/**==========================================================================
 * LouxosCorporation Extensions — Stockage de synchronisation local
 * Philosophie : rien n'est envoyé sans consentement explicite. Aucun secret
 * (clé API, jeton Firebase, mot de passe) n'est stocké ici.
 * Ce module prépare le terrain pour les routes API LouxosLab quand elles
 * existeront. Aucune route n'est appelée tant qu'elles ne sont pas disponibles.
 * ==========================================================================*/

const DB_NAME = "LouxosCorporationExtensions";
const DB_VERSION = 3; // ajout des stores de synchronisation

const SYNC_STORES = [
  // Opérations en attente de synchronisation (file durable)
  {
    name: "syncOps",
    keyPath: "id",
    autoIncrement: true,
    indexes: [
      { name: "status", keyPath: "status" },
      { name: "createdAt", keyPath: "createdAt" },
      { name: "revision", keyPath: "revision", unique: false },
    ],
  },
  // Métadonnées de l'appareil et état d'appairage (un seul enregistrement)
  {
    name: "syncMeta",
    keyPath: "id",
    indexes: [],
  },
  // Tombstones : suppressions à propager (évite qu'un élément supprimé réapparaisse)
  {
    name: "syncTombstones",
    keyPath: "id",
    indexes: [{ name: "createdAt", keyPath: "createdAt" }],
  },
];

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;

      // Stores existants (snippets, folders, etc.) — déjà créés en v2,
      // on les recrée si nécessaire pour la compatibilité
      const existingStores = [
        "sessions", "captures", "events", "consoleEntries",
        "networkEntries", "reports", "settings", "snippets", "folders",
      ];
      for (const name of existingStores) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: "id", autoIncrement: true });
        }
      }

      // Nouveaux stores de synchronisation
      for (const storeDef of SYNC_STORES) {
        if (!db.objectStoreNames.contains(storeDef.name)) {
          const store = db.createObjectStore(storeDef.name, {
            keyPath: storeDef.keyPath,
            autoIncrement: storeDef.autoIncrement,
          });
          for (const idx of storeDef.indexes) {
            store.createIndex(idx.name, idx.keyPath, { unique: idx.unique });
          }
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

/* ---------- Métadonnées de l'appareil ---------- */

export const SyncMeta = {
  async get() {
    const db = await openDb();
    const tx = db.transaction("syncMeta", "readonly");
    const store = tx.objectStore("syncMeta");
    const all = await new Promise((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return all[0] || null;
  },

  async set(meta) {
    const db = await openDb();
    const tx = db.transaction("syncMeta", "readwrite");
    const store = tx.objectStore("syncMeta");
    // Un seul enregistrement (id = 1)
    await new Promise((resolve, reject) => {
      const req = store.put({ id: 1, ...meta, updatedAt: new Date().toISOString() });
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    return await this.get();
  },

  async update(patch) {
    const current = await this.get();
    return this.set({ ...(current || {}), ...patch });
  },
};

/* ---------- File d'opérations de synchronisation ---------- */

export const SyncOps = {
  async add(op) {
    const db = await openDb();
    const tx = db.transaction("syncOps", "readwrite");
    const store = tx.objectStore("syncOps");
    const record = {
      type: op.type,               // create, update, delete, pair, revoke
      target: op.target,           // snippets, folders, settings, tickets, ...
      targetId: op.targetId || null,
      payload: op.payload || null,
      revision: op.revision || null,
      status: "pending",           // pending | synced | conflict | error
      error: null,
      tombstone: op.tombstone === true,
      idempotencyKey: op.idempotencyKey || crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      attempts: 0,
    };
    await new Promise((resolve, reject) => {
      const req = store.add(record);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return { ...record, id: record.id };
  },

  async list({ status } = {}) {
    const db = await openDb();
    const tx = db.transaction("syncOps", "readonly");
    const store = tx.objectStore("syncOps");
    let all;
    if (status) {
      const idx = store.index("status");
      all = await new Promise((resolve, reject) => {
        const req = idx.getAll(IDBKeyRange.only(status));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    } else {
      all = await new Promise((resolve, reject) => {
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return all.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  },

  async updateStatus(id, { status, error = null, revision = null }) {
    const db = await openDb();
    const tx = db.transaction("syncOps", "readwrite");
    const store = tx.objectStore("syncOps");
    const record = await new Promise((resolve, reject) => {
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (!record) return null;
    record.status = status;
    record.error = error;
    record.revision = revision || record.revision;
    record.updatedAt = new Date().toISOString();
    if (status === "synced") record.attempts = 0;
    if (status === "error") record.attempts = (record.attempts || 0) + 1;
    await new Promise((resolve, reject) => {
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    return record;
  },

  async incrementAttempts(id) {
    const db = await openDb();
    const tx = db.transaction("syncOps", "readwrite");
    const store = tx.objectStore("syncOps");
    const record = await new Promise((resolve, reject) => {
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (!record) return null;
    record.attempts = (record.attempts || 0) + 1;
    record.updatedAt = new Date().toISOString();
    await new Promise((resolve, reject) => {
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    return record;
  },

  async remove(id) {
    const db = await openDb();
    const tx = db.transaction("syncOps", "readwrite");
    const store = tx.objectStore("syncOps");
    await new Promise((resolve, reject) => {
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  },

  async clearSynced() {
    const db = await openDb();
    const tx = db.transaction("syncOps", "readwrite");
    const store = tx.objectStore("syncOps");
    const all = await this.list({ status: "synced" });
    for (const op of all) {
      await store.delete(op.id);
    }
  },
};

/* ---------- Tombstones (suppressions à propager) ---------- */

export const SyncTombstones = {
  async add(target, targetId, revision) {
    const db = await openDb();
    const tx = db.transaction("syncTombstones", "readwrite");
    const store = tx.objectStore("syncTombstones");
    const record = {
      target,
      targetId,
      revision: revision || null,
      createdAt: new Date().toISOString(),
    };
    await new Promise((resolve, reject) => {
      const req = store.add(record);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return record;
  },

  async list() {
    const db = await openDb();
    const tx = db.transaction("syncTombstones", "readonly");
    const store = tx.objectStore("syncTombstones");
    const all = await new Promise((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return all.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  },

  async remove(id) {
    const db = await openDb();
    const tx = db.transaction("syncTombstones", "readwrite");
    const store = tx.objectStore("syncTombstones");
    await new Promise((resolve, reject) => {
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  },
};

/* ---------- Initialisation (appelée au démarrage du service worker) ---------- */

export async function initSyncStore() {
  await openDb();
  const meta = await SyncMeta.get();
  if (!meta) {
    await SyncMeta.set({
      deviceId: crypto.randomUUID(),
      paired: false,
      pairingCode: null,
      pairingExpiresAt: null,
      consentDiagnostic: false,
      revision: 0,
      lastSyncAt: null,
      revokedAt: null,
    });
  }
}
