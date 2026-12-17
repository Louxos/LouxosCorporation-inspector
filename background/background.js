/**
 * LouxosCorporation Inspector — Service worker (Manifest V3).
 *
 * Rôles :
 *  - Gère l'authentification LouxosLab (clé API fournie par l'utilisateur).
 *  - Centralise les appels API LouxosLab (proxy vers background/api.js).
 *  - Gère une file d'attente de synchronisation locale (opérations en attente
 *    en cas de déconnexion / échec API), avec idempotence.
 *  - Route les messages de la popup, des options et des content scripts.
 */

import { api, LouxosLabError } from "./api.js";
import { LocalDB, ConsoleEntries as Cdbs, NetworkEntries as Ndbs, Events as Edbs } from "../storage/db.js";

const STORAGE_KEYS = {
  API_KEY: "llx_api_key",
  FIREBASE_TOKEN: "llx_firebase_token",
  ME: "llx_me",
  QUEUE: "llx_sync_queue",
  SETTINGS: "llx_settings",
};

/* ---------- État d'authentification en mémoire ---------- */

let meCache = null;

/* ---------- File d'attente de synchronisation ---------- */

async function readQueue() {
  const data = await chrome.storage.local.get([STORAGE_KEYS.QUEUE]);
  return Array.isArray(data[STORAGE_KEYS.QUEUE]) ? data[STORAGE_KEYS.QUEUE] : [];
}

async function writeQueue(queue) {
  await chrome.storage.local.set({ [STORAGE_KEYS.QUEUE]: queue });
}

async function queueOp(op) {
  const queue = await readQueue();
  queue.push(op);
  await writeQueue(queue);
  return op;
}

async function processQueue() {
  const key = await api.getApiKey();
  if (!key) return; // rien à envoyer sans authentification

  let queue = await readQueue();
  const remaining = [];

  for (const op of queue) {
    try {
      switch (op.type) {
        case "createTicket":
          await api.createTicket(op.payload);
          break;
        case "updateTicket":
          await api.updateTicket(op.payload.id, op.payload.fields, {
            idempotencyKey: op.idempotencyKey || op.id,
          });
          break;
        default:
          console.warn("[Inspector] Opération de file inconnue ignorée", op.type);
      }
      // succès : on ne garde pas l'opération
    } catch (err) {
      // échec : on conserve pour un nouveau tentativo ultérieur
      remaining.push(op);
      console.warn("[Inspector] Échec file sync", op.type, err.message);
    }
  }

  if (remaining.length !== queue.length) {
    await writeQueue(remaining);
  }
  return remaining;
}

/* ---------- Handlers de messages ---------- */

const handlers = {
  async "auth:setKey"({ apiKey }) {
    if (!apiKey || !String(apiKey).startsWith("llx_")) {
      return { ok: false, error: "Clé API invalide (doit commencer par llx_)." };
    }
    await chrome.storage.local.set({ [STORAGE_KEYS.API_KEY]: apiKey });
    try {
      const me = await api.getMe();
      meCache = me;
      await chrome.storage.local.set({ [STORAGE_KEYS.ME]: me });
      // tenter de vider la file d'attente maintenant que la clé est là
      void processQueue();
      return { ok: true, me };
    } catch (err) {
      // clé stockée mais rejetée par l'API : on l'ôte pour éviter un état incohérent
      await chrome.storage.local.remove([STORAGE_KEYS.API_KEY]);
      meCache = null;
      return { ok: false, error: err.message, requestId: err.requestId, code: err.code };
    }
  },

  async "auth:getState"() {
    const data = await chrome.storage.local.get([
      STORAGE_KEYS.API_KEY,
      STORAGE_KEYS.FIREBASE_TOKEN,
      STORAGE_KEYS.ME,
    ]);
    const me = data[STORAGE_KEYS.ME] || meCache || null;
    return {
      authenticated: !!data[STORAGE_KEYS.API_KEY],
      firebaseToken: !!data[STORAGE_KEYS.FIREBASE_TOKEN],
      me,
      queueLength: (await readQueue()).length,
    };
  },

  async "auth:setFirebaseToken"({ token }) {
    await api.setFirebaseToken(token || null);
    return { ok: true };
  },

  async "auth:refreshFirebase"({ token }) {
    if (!token || !String(token).trim()) {
      return { ok: false, error: "Jeton Firebase requis." };
    }
    await api.setFirebaseToken(String(token).trim());
    // Vérifier que le jeton est valide en lisant la session courante
    try {
      await api.getCurrentSession();
      return { ok: true };
    } catch (err) {
      // Le jeton peut être invalide : on le garde mais on signale l'erreur
      return { ok: false, error: err.message || "Jeton Firebase rejeté par LouxosLab." };
    }
  },

  async "auth:logout"() {
    await chrome.storage.local.remove([
      STORAGE_KEYS.API_KEY,
      STORAGE_KEYS.FIREBASE_TOKEN,
      STORAGE_KEYS.ME,
    ]);
    meCache = null;
    return { ok: true };
  },

  async "api:health"() {
    try {
      const health = await api.getHealth();
      return { ok: true, health };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  },

  async "api:me"() {
    try {
      const me = await api.getMe();
      meCache = me;
      await chrome.storage.local.set({ [STORAGE_KEYS.ME]: me });
      return { ok: true, me };
    } catch (err) {
      return { ok: false, error: err.message, code: err.code, requestId: err.requestId };
    }
  },

  async "api:projects"({ limit }) {
    try {
      const data = await api.listProjects({ limit });
      return { ok: true, projects: data.projects || [], count: data.count };
    } catch (err) {
      return { ok: false, error: err.message, code: err.code };
    }
  },

  async "api:createTicket"({ ticket, idempotencyKey }) {
    try {
      const result = await api.createTicket(ticket);
      const key = idempotencyKey || crypto.randomUUID();
      // enregistrement dans la file pour traçabilité (déjà créé côté serveur si succès)
      await queueOp({ id: key, type: "createTicket", payload: ticket, createdAt: Date.now() });
      return { ok: true, ticket: result.ticket };
    } catch (err) {
      // mise en file pour retry ultérieur
      const key = idempotencyKey || crypto.randomUUID();
      await queueOp({ id: key, type: "createTicket", payload: ticket, idempotencyKey: key, createdAt: Date.now() });
      return {
        ok: false,
        error: err.message,
        code: err.code,
        requestId: err.requestId,
        queued: true,
        queueId: key,
      };
    }
  },

  async "api:updateTicket"({ id, fields, idempotencyKey }) {
    try {
      const key = idempotencyKey || crypto.randomUUID();
      const result = await api.updateTicket(id, fields, { idempotencyKey: key });
      return { ok: true, ...result };
    } catch (err) {
      const key = idempotencyKey || crypto.randomUUID();
      await queueOp({
        id: key,
        type: "updateTicket",
        payload: { id, fields },
        idempotencyKey: key,
        createdAt: Date.now(),
      });
      return {
        ok: false,
        error: err.message,
        code: err.code,
        requestId: err.requestId,
        queued: true,
        queueId: key,
      };
    }
  },

  async "api:postAttachment"({ ticketId, file, idempotencyKey }) {
    try {
      const key = idempotencyKey || crypto.randomUUID();
      const result = await api.postAttachment(ticketId, file, { idempotencyKey: key });
      return { ok: true, ...result };
    } catch (err) {
      const key = idempotencyKey || crypto.randomUUID();
      await queueOp({
        id: key,
        type: "postAttachment",
        payload: { ticketId, fileName: file.name, fileSize: file.size },
        idempotencyKey: key,
        createdAt: Date.now(),
      });
      return {
        ok: false,
        error: err.message,
        code: err.code,
        requestId: err.requestId,
        queued: true,
        queueId: key,
      };
    }
  },

  async "queue:process"() {
    const remaining = await processQueue();
    return { ok: true, remaining: remaining.length };
  },

  async "queue:list"() {
    const queue = await readQueue();
    return { ok: true, queue };
  },

  async "queue:remove"({ queueId }) {
    const queue = await readQueue();
    const filtered = queue.filter((op) => op.id !== queueId);
    if (filtered.length === queue.length) {
      return { ok: false, error: "Opération introuvable." };
    }
    await writeQueue(filtered);
    return { ok: true, remaining: filtered.length };
  },

  async "settings:get"() {
    const data = await chrome.storage.local.get([STORAGE_KEYS.SETTINGS]);
    return { ok: true, settings: data[STORAGE_KEYS.SETTINGS] || defaultSettings };
  },

  async "settings:set"({ settings }) {
    const existing = (await chrome.storage.local.get([STORAGE_KEYS.SETTINGS]))[STORAGE_KEYS.SETTINGS] || {};
    const merged = { ...defaultSettings, ...existing, ...settings };
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: merged });
    return { ok: true, settings: merged };
  },

  async "data:batch"({ consoleEntries = [], networkEntries = [], events = [] }) {
    const written = { console: 0, network: 0, events: 0 };
    if (consoleEntries.length) {
      await Cdbs.add ? null : null;
      for (const e of consoleEntries) {
        await LocalDB.add("consoleEntries", e);
        written.console++;
      }
    }
    if (networkEntries.length) {
      for (const e of networkEntries) {
        await LocalDB.add("networkEntries", e);
        written.network++;
      }
    }
    if (events.length) {
      for (const e of events) {
        await LocalDB.add("events", e);
        written.events++;
      }
    }
    return { ok: true, written };
  },

  async "data:clear"({ collection }) {
    const allowed = ["consoleEntries", "networkEntries", "events"];
    if (!collection || !allowed.includes(collection)) {
      return { ok: false, error: "Collection invalide." };
    }
    await LocalDB.clear(collection);
    return { ok: true };
  },

  async "env:update"({ payload }) {
    await chrome.storage.local.set({ llx_env: payload });
    return { ok: true };
  },

  async "session:current:set"({ sessionId }) {
    await chrome.storage.local.set({ llx_current_session: sessionId || null });
    return { ok: true };
  },

  async "session:current:get"() {
    const data = await chrome.storage.local.get(["llx_current_session"]);
    return { ok: true, sessionId: data.llx_current_session || null };
  },

  async "sessions:list"({ limit }) {
    try {
      const data = await api.listSessions({ limit });
      return { ok: true, sessions: data.sessions || [], count: data.count };
    } catch (err) {
      return { ok: false, error: err.message, code: err.code, requestId: err.requestId };
    }
  },

  async "sessions:current"() {
    try {
      const data = await api.getCurrentSession();
      return { ok: true, session: data.session || null };
    } catch (err) {
      return { ok: false, error: err.message, code: err.code, requestId: err.requestId };
    }
  },

  async "sessions:start"({ projectId, type, testedVersion }) {
    try {
      const data = await api.startSession({ projectId, type, testedVersion });
      const session = data.session || null;
      if (session && session.id) {
        await chrome.storage.local.set({ llx_current_session: session.id });
      }
      return { ok: true, session, idempotent: data.idempotent === true };
    } catch (err) {
      return { ok: false, error: err.message, code: err.code, requestId: err.requestId };
    }
  },

  async "sessions:pause"({ sessionId, reason }) {
    try {
      const data = await api.pauseSession(sessionId, { reason });
      return { ok: true, session: data.session || null };
    } catch (err) {
      return { ok: false, error: err.message, code: err.code, requestId: err.requestId };
    }
  },

  async "sessions:resume"({ sessionId }) {
    try {
      const data = await api.resumeSession(sessionId);
      return { ok: true, session: data.session || null };
    } catch (err) {
      return { ok: false, error: err.message, code: err.code, requestId: err.requestId };
    }
  },

  async "sessions:stop"({ sessionId, summary, version }) {
    try {
      const data = await api.stopSession({ sessionId, summary, version });
      await chrome.storage.local.set({ llx_current_session: null });
      return { ok: true, session: data.session || null, versionDocOk: data.versionDocOk === true };
    } catch (err) {
      return { ok: false, error: err.message, code: err.code, requestId: err.requestId };
    }
  },
};

const defaultSettings = {
  collectConsole: false,
  collectNetwork: false,
  collectInteractions: false,
  detectPii: true,
  autoBlurPii: false,
  maxConsoleEntries: 500,
  maxNetworkEntries: 300,
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const { type, payload } = message || {};
  const handler = handlers[type];
  if (!handler) {
    sendResponse({ ok: false, error: `Handler inconnu : ${type}` });
    return true;
  }
  Promise.resolve()
    .then(() => handler(message))
    .then((result) => sendResponse(result))
    .catch((err) => {
      sendResponse({ ok: false, error: err.message || String(err) });
    });
  return true; // réponse asynchrone
});

// Vérification silencieuse de l'état au démarrage (sans rejet si non connecté)
void (async () => {
  try {
    const data = await chrome.storage.local.get([STORAGE_KEYS.API_KEY, STORAGE_KEYS.ME]);
    if (data[STORAGE_KEYS.API_KEY] && data[STORAGE_KEYS.ME]) {
      meCache = data[STORAGE_KEYS.ME];
      await processQueue();
    }
  } catch (_) {
    // ignoré au démarrage
  }
})();

// Ouvrir la page d'accueil / onboarding automatiquement à l'installation
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    chrome.tabs.create({ url: chrome.runtime.getURL("onboarding/onboarding.html") });
  }
});
