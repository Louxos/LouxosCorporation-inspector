// tests/mock-env.mjs
//
// Environnement de test simulé pour les tests automatisés de
// LouxosCorporation Extensions.
//
// Installe des faux pour :
//   - chrome.storage.local  (store en mémoire)
//   - globalThis.fetch      (handler configurable)
//
// Aucun appel réseau réel n'est effectué. L'API LouxosLab est simulée.

const storage = new Map();

globalThis.chrome = {
  storage: {
    local: {
      async get(keys) {
        const out = {};
        const arr = Array.isArray(keys) ? keys : [keys];
        for (const k of arr) {
          if (storage.has(k)) out[k] = storage.get(k);
        }
        return out;
      },
      async set(items) {
        for (const [k, v] of Object.entries(items)) storage.set(k, v);
      },
      async remove(keys) {
        const arr = Array.isArray(keys) ? keys : [keys];
        for (const k of arr) storage.delete(k);
      },
    },
  },
  runtime: {
    lastError: null,
    onMessage: { _listeners: [], addListener(fn) { this._listeners.push(fn); } },
    onInstalled: { addListener() {} },
  },
};

// Simule la réception d'un message par le service worker.
// Retourne la promesse de la réponse (sendResponse).
const onMessageListeners = globalThis.chrome.runtime.onMessage._listeners;
export function dispatchMessage(message) {
  return new Promise((resolve) => {
    const sender = {};
    const sendResponse = (resp) => resolve(resp);
    for (const listener of onMessageListeners) {
      try {
      const ret = listener(message, sender, sendResponse);
      if (ret === true) {
        // réponse asynchrone : sendResponse sera appelé plus tard
      } else {
        resolve(ret);
      }
      } catch (e) {
        resolve({ ok: false, error: e.message });
      }
    }
    if (onMessageListeners.length === 0) resolve({ ok: false, error: "Aucun handler enregistré" });
  });
}

let fetchHandler = null;
const fetchCalls = [];

globalThis.fetch = async (url, init) => {
  const call = { url: String(url), init };
  fetchCalls.push(call);
  if (typeof fetchHandler === "function") return fetchHandler(url, init);
  return new Response(
    JSON.stringify({ error: { code: "not_found", message: "Simulé : route non configurée" } }),
    { status: 404, headers: { "content-type": "application/json" } }
  );
};

export function setHandler(handler) {
  fetchHandler = handler;
}

export function getFetchCalls() {
  return [...fetchCalls];
}

export function clearFetchCalls() {
  fetchCalls.length = 0;
}

export function storageSet(key, value) {
  storage.set(key, value);
}

export function storageClear() {
  storage.clear();
}

export function lastFetchCall() {
  return fetchCalls[fetchCalls.length - 1] || null;
}
