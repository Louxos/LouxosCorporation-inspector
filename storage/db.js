/**
 * LouxosCorporation Inspector — Stockage local (IndexedDB).
 * Philosophie local-first : rapports, sessions, captures et événements
 * restent sur la machine de l'utilisateur jusqu'à envoi explicite.
 */

const DB_NAME = "LouxosCorporationExtensions";
const DB_VERSION = 2;

const STORES = [
  "sessions",       // { id, startedAt, endedAt, status, projectId, siteId, url, title }
  "captures",       // { id, sessionId, type, url, title, timestamp, dataUrl, width, height, redacted, meta }
  "events",         // interaction/consolidation events
  "consoleEntries", // console logs et erreurs JS
  "networkEntries", // requêtes réseau collectées
  "reports",        // rapports préparés / exportés
  "settings",       // préférences locales (redondant avec chrome.storage pour les options)
  "snippets",       // { id, name, trigger, content, description, category, folderId, variables, favorite, createdAt, updatedAt }
  "folders",        // { id, name, parentId, color, createdAt }
];

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) {
          const store = db.createObjectStore(name, { keyPath: "id", autoIncrement: true });
          if (name === "sessions") store.createIndex("sessionId", "id", { unique: false });
          if (name === "captures") {
            store.createIndex("sessionId", "sessionId", { unique: false });
            store.createIndex("timestamp", "timestamp", { unique: false });
          }
          if (name === "events") store.createIndex("timestamp", "timestamp", { unique: false });
          if (name === "consoleEntries") store.createIndex("timestamp", "timestamp", { unique: false });
          if (name === "networkEntries") store.createIndex("timestamp", "timestamp", { unique: false });
          if (name === "reports") {
            store.createIndex("sessionId", "sessionId", { unique: false });
            store.createIndex("createdAt", "createdAt", { unique: false });
          }
          if (name === "snippets") {
            store.createIndex("category", "category", { unique: false });
            store.createIndex("folderId", "folderId", { unique: false });
            store.createIndex("favorite", "favorite", { unique: false });
            store.createIndex("updatedAt", "updatedAt", { unique: false });
          }
          if (name === "folders") {
            store.createIndex("parentId", "parentId", { unique: false });
          }
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function withStore(name, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode);
    const store = tx.objectStore(name);
    const result = fn(store);
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
  });
}

/* ---------- API générique par collection ---------- */

export const LocalDB = {
  async add(collection, item) {
    const now = Date.now();
    const record = { ...item, createdAt: now, updatedAt: now };
    const id = await withStore(collection, "readwrite", (store) => store.add(record));
    return { ...record, id };
  },

  async get(collection, id) {
    return withStore(collection, "readonly", (store) => store.get(id));
  },

  async put(collection, item) {
    const record = { ...item, updatedAt: Date.now() };
    const id = await withStore(collection, "readwrite", (store) => store.put(record));
    return { ...record, id };
  },

  async delete(collection, id) {
    await withStore(collection, "readwrite", (store) => store.delete(id));
    return { ok: true };
  },

  async clear(collection) {
    await withStore(collection, "readwrite", (store) => store.clear());
    return { ok: true };
  },

  async query(collection, { index, order = "desc", limit = 100, filter } = {}) {
    return withStore(collection, "readonly", (store) => {
      return new Promise((resolve, reject) => {
        const target = index ? store.index(index) : store;
        const dir = order === "asc" ? "next" : "prev";
        const req = target.openCursor(null, dir);
        const results = [];
        req.onsuccess = (event) => {
          const cursor = event.target.result;
          if (!cursor) {
            resolve(results);
            return;
          }
          let item = cursor.value;
          if (filter && !filter(item)) {
            cursor.continue();
            return;
          }
          results.push(item);
          if (results.length >= limit) {
            resolve(results);
          } else {
            cursor.continue();
          }
        };
        req.onerror = () => reject(req.error);
      });
    });
  },

  async count(collection) {
    return withStore(collection, "readonly", (store) => {
      return new Promise((resolve, reject) => {
        const req = store.count();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    });
  },

  async reset() {
    const db = await openDb();
    for (const name of STORES) {
      await withStore(name, "readwrite", (store) => store.clear());
    }
    return { ok: true };
  },
};

/* ---------- Helpers métiers ---------- */

export const Sessions = {
  async start({ projectId, siteId, url, title }) {
    return LocalDB.add("sessions", {
      id: crypto.randomUUID(),
      startedAt: new Date().toISOString(),
      endedAt: null,
      status: "active",
      projectId: projectId || null,
      siteId: siteId || null,
      url: url || null,
      title: title || null,
    });
  },

  async stop(id) {
    return LocalDB.put("sessions", { id, endedAt: new Date().toISOString(), status: "closed" });
  },

  async list() {
    return LocalDB.query("sessions", { index: "sessionId", order: "desc" });
  },

  async get(id) {
    return LocalDB.get("sessions", id);
  },
};

export const Captures = {
  async add(item) {
    return LocalDB.add("captures", {
      id: crypto.randomUUID(),
      sessionId: item.sessionId || null,
      type: item.type || "tab",
      url: item.url || null,
      title: item.title || null,
      timestamp: item.timestamp || new Date().toISOString(),
      dataUrl: item.dataUrl || null,
      width: item.width || null,
      height: item.height || null,
      redacted: item.redacted === true,
      meta: item.meta || null,
    });
  },

  async listForSession(sessionId) {
    return LocalDB.query("captures", {
      index: "sessionId",
      order: "desc",
      filter: (c) => c.sessionId === sessionId,
    });
  },

  async listAll({ limit = 100 } = {}) {
    return LocalDB.query("captures", { index: "timestamp", order: "desc", limit });
  },

  async get(id) {
    return LocalDB.get("captures", id);
  },

  async delete(id) {
    return LocalDB.delete("captures", id);
  },
};

export const Events = {
  async add(item) {
    return LocalDB.add("events", {
      id: crypto.randomUUID(),
      sessionId: item.sessionId || null,
      type: item.type || "interaction",
      timestamp: item.timestamp || new Date().toISOString(),
      data: item.data || null,
    });
  },

  async listForSession(sessionId, { limit = 500 } = {}) {
    return LocalDB.query("events", {
      index: "timestamp",
      order: "desc",
      limit,
      filter: (e) => e.sessionId === sessionId,
    });
  },
};

export const ConsoleEntries = {
  async add(item) {
    return LocalDB.add("consoleEntries", {
      id: crypto.randomUUID(),
      sessionId: item.sessionId || null,
      level: item.level || "log",
      message: item.message || "",
      url: item.url || null,
      line: item.line || null,
      column: item.column || null,
      source: item.source || null,
      timestamp: item.timestamp || new Date().toISOString(),
      stack: item.stack || null,
    });
  },

  async list({ limit = 500, level } = {}) {
    return LocalDB.query("consoleEntries", {
      index: "timestamp",
      order: "desc",
      limit,
      filter: level ? (e) => e.level === level : undefined,
    });
  },

  async clear() {
    return LocalDB.clear("consoleEntries");
  },
};

export const NetworkEntries = {
  async add(item) {
    return LocalDB.add("networkEntries", {
      id: crypto.randomUUID(),
      sessionId: item.sessionId || null,
      url: item.url || null,
      method: item.method || "GET",
      status: item.status || null,
      duration: item.duration || null,
      size: item.size || null,
      type: item.type || "other",
      domain: item.domain || null,
      initiator: item.initiator || null,
      timestamp: item.timestamp || new Date().toISOString(),
    });
  },

  async list({ limit = 300 } = {}) {
    return LocalDB.query("networkEntries", { index: "timestamp", order: "desc", limit });
  },

  async clear() {
    return LocalDB.clear("networkEntries");
  },
};

export const Reports = {
  async add(item) {
    return LocalDB.add("reports", {
      id: crypto.randomUUID(),
      sessionId: item.sessionId || null,
      title: item.title || "Rapport d'inspection",
      url: item.url || null,
      createdAt: item.createdAt || new Date().toISOString(),
      payload: item.payload || null,
      exported: item.exported === true,
      sentToLouxosLab: item.sentToLouxosLab === true,
    });
  },

  async list() {
    return LocalDB.query("reports", { index: "createdAt", order: "desc" });
  },

  async get(id) {
    return LocalDB.get("reports", id);
  },

  async delete(id) {
    return LocalDB.delete("reports", id);
  },
};

/* ---------- Snippets ---------- */

export const Snippets = {
  async add(item) {
    return LocalDB.add("snippets", {
      id: crypto.randomUUID(),
      name: item.name || "Snippet",
      trigger: item.trigger || "",
      content: item.content || "",
      description: item.description || "",
      category: item.category || "général",
      folderId: item.folderId || null,
      variables: item.variables || null,
      favorite: item.favorite === true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  },

  async get(id) {
    return LocalDB.get("snippets", id);
  },

  async put(item) {
    return LocalDB.put("snippets", {
      ...item,
      updatedAt: new Date().toISOString(),
    });
  },

  async delete(id) {
    return LocalDB.delete("snippets", id);
  },

  async list({ category, folderId, favorite, search, limit = 100 } = {}) {
    return LocalDB.query("snippets", {
      index: "updatedAt",
      order: "desc",
      limit,
      filter: (s) => {
        if (category && s.category !== category) return false;
        if (folderId !== undefined && s.folderId !== folderId) return false;
        if (favorite !== undefined && s.favorite !== favorite) return false;
        if (search) {
          const q = search.toLowerCase();
          return (
            (s.name || "").toLowerCase().includes(q) ||
            (s.content || "").toLowerCase().includes(q) ||
            (s.description || "").toLowerCase().includes(q) ||
            (s.trigger || "").toLowerCase().includes(q)
          );
        }
        return true;
      },
    });
  },

  async listFavorites({ limit = 50 } = {}) {
    return LocalDB.query("snippets", {
      index: "favorite",
      order: "desc",
      limit,
      filter: (s) => s.favorite === true,
    });
  },

  async duplicate(id) {
    const original = await LocalDB.get("snippets", id);
    if (!original) return null;
    const { id: _, ...copy } = original;
    return this.add({
      ...copy,
      name: (original.name || "Snippet") + " (copie)",
      favorite: false,
    });
  },
};

/* ---------- Folders ---------- */

export const Folders = {
  async add(item) {
    return LocalDB.add("folders", {
      id: crypto.randomUUID(),
      name: item.name || "Dossier",
      parentId: item.parentId || null,
      color: item.color || "#4338ca",
      createdAt: new Date().toISOString(),
    });
  },

  async get(id) {
    return LocalDB.get("folders", id);
  },

  async list({ parentId } = {}) {
    return LocalDB.query("folders", {
      index: "parentId",
      order: "asc",
      filter: parentId !== undefined ? (f) => f.parentId === parentId : undefined,
    });
  },

  async listAll() {
    return LocalDB.query("folders", { index: "parentId", order: "asc" });
  },

  async delete(id) {
    return LocalDB.delete("folders", id);
  },
};
