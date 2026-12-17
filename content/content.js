/**
 * LouxosCorporation Inspector — Content script.
 *
 * S'exécute dans le contexte de chaque page visitée (monde isolé).
 * Collecte :
 *  - erreurs et logs de la console JavaScript (optionnel),
 *  - erreurs JavaScript non interceptées et promesses rejetées,
 *  - ressources réseau (Performance API),
 *  - interactions utilisateur (clics, changements d'URL, défilement),
 *  - environnement technique de la page.
 *
 * Rien n'est saisi dans les champs de formulaire. Les données sont envoyées par
 * lots au service worker pour stockage local (IndexedDB), associées à la
 * session en cours si une session est active.
 */

const { redactText } = await import(chrome.runtime.getURL("privacy/privacy.js"));
await import(chrome.runtime.getURL("content/snippet-trigger.js"));
await import(chrome.runtime.getURL("content/element-inspector.js"));

const CONFIG_KEYS = [
  "collectConsole",
  "collectNetwork",
  "collectInteractions",
  "detectPii",
  "maxConsoleEntries",
  "maxNetworkEntries",
];

const FLUSH_INTERVAL = 5000;
const SCROLL_THROTTLE = 1500;

let settings = {};
let sessionId = null;
let envSent = false;

const buffer = {
  console: [],
  network: [],
  events: [],
};

/* ---------- Utils ---------- */

function nowIso() {
  return new Date().toISOString();
}

function getSessionId() {
  return sessionId;
}

async function loadSettings() {
  try {
    const data = await chrome.storage.local.get(CONFIG_KEYS);
    settings = {
      collectConsole: data.collectConsole !== false,
      collectNetwork: data.collectNetwork !== false,
      collectInteractions: data.collectInteractions !== false,
      detectPii: data.detectPii !== false,
      maxConsoleEntries: data.maxConsoleEntries || 500,
      maxNetworkEntries: data.maxNetworkEntries || 300,
    };
  } catch (_) {
    // valeurs par défaut déjà définies ci-dessus
  }
}

async function loadSessionId() {
  try {
    const data = await chrome.storage.local.get(["llx_current_session"]);
    sessionId = data.llx_current_session || null;
  } catch (_) {
    sessionId = null;
  }
}

function sanitizeText(text) {
  if (typeof text !== "string") return String(text);
  if (!settings.detectPii) return text;
  return redactText(text);
}

function sanitizeUrl(url) {
  if (!settings.detectPii) return url;
  try {
    const u = new URL(url);
    const sensitive = [
      "token", "apikey", "api_key", "key", "secret", "password", "passwd",
      "pwd", "email", "authorization", "session", "sessionid", "session_id",
      "auth", "code", "otp", "reset",
    ];
    let changed = false;
    for (const [k, v] of u.searchParams) {
      if (sensitive.includes(k.toLowerCase()) && v !== "[MASQUÉ]") {
        u.searchParams.set(k, "[MASQUÉ]");
        changed = true;
      }
    }
    return changed ? u.toString() : url;
  } catch (_) {
    return url;
  }
}

async function flush() {
  const payload = {
    console: buffer.console.splice(0, buffer.console.length),
    network: buffer.network.splice(0, buffer.network.length),
    events: buffer.events.splice(0, buffer.events.length),
  };
  if (
    payload.console.length === 0 &&
    payload.network.length === 0 &&
    payload.events.length === 0
  ) {
    return;
  }
  try {
    await chrome.runtime.sendMessage({ type: "data:batch", payload });
  } catch (_) {
    // Service worker indisponible : les données restent en mémoire et
    // seront retentées au prochain flush (elles peuvent être perdues si
    // l'onglet se ferme avant — acceptable, documenté).
  }
}

let flushTimer = null;
function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flush();
  }, FLUSH_INTERVAL);
}

/* ---------- Environnement ---------- */

async function sendEnvironment() {
  if (envSent) return;
  try {
    const env = {
      url: location.href,
      title: document.title,
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      language: navigator.language,
      languages: navigator.languages,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      screen: { width: screen.width, height: screen.height },
      colorDepth: screen.colorDepth,
      window: {
        width: window.innerWidth,
        height: window.innerHeight,
        devicePixelRatio: window.devicePixelRatio,
      },
      cookiesEnabled: navigator.cookieEnabled,
      doNotTrack: navigator.doNotTrack,
      timestamp: nowIso(),
    };
    await chrome.runtime.sendMessage({ type: "env:update", payload: env });
    envSent = true;
  } catch (_) {}
}

/* ---------- Console ---------- */

function installConsoleHooks() {
  if (!settings.collectConsole) return;
  const orig = window.console;
  const levels = ["log", "info", "warn", "error"];
  for (const level of levels) {
    if (typeof orig[level] !== "function") continue;
    orig[level] = ((nativeFn) => {
      return function (...args) {
        try {
          const entry = {
            level,
            timestamp: nowIso(),
            url: location.href,
            message: args.map(String).join(" "),
            args: args.map((a) => (typeof a === "string" ? a : String(a))),
          };
          if (buffer.console.length < settings.maxConsoleEntries) {
            buffer.console.push(entry);
            scheduleFlush();
          }
        } catch (_) {}
        return nativeFn.apply(orig, args);
      };
    })(orig[level]);
  }
}

/* ---------- Erreurs JS non interceptées ---------- */

function installErrorHooks() {
  const onError = (event) => {
    if (!settings.collectConsole) return;
    let message = "";
    let source = null;
    let line = null;
    let column = null;
    let stack = null;
    if (event && event.message) message = event.message;
    else if (event && event.reason) message = String(event.reason);
    if (event && event.filename) source = event.filename;
    if (event && event.lineno !== undefined) line = event.lineno;
    if (event && event.colno !== undefined) column = event.colno;
    if (event && event.error && event.error.stack) stack = event.error.stack;
    const entry = {
      level: "error",
      message: sanitizeText(message || "Erreur JavaScript non interceptée"),
      url: location.href,
      source,
      line,
      column,
      stack,
      timestamp: nowIso(),
      type: event.type || "error",
    };
    if (buffer.console.length < settings.maxConsoleEntries) {
      buffer.console.push(entry);
      scheduleFlush();
    }
  };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", (event) => {
    onError({ ...event, type: "unhandledrejection", message: String(event.reason) });
  });
}

/* ---------- Réseau (Performance API) ---------- */

let lastNetworkCount = 0;

function collectNetworkResources() {
  if (!settings.collectNetwork) return;
  try {
    const resources = performance.getEntriesByType("resource");
    const news = resources.slice(lastNetworkCount);
    lastNetworkCount = resources.length;
    for (const entry of news) {
      if (buffer.network.length >= settings.maxNetworkEntries) break;
      const url = sanitizeUrl(entry.name);
      buffer.network.push({
        url,
        method: undefined, // non disponible via l'API Performance publique
        status: undefined,
        duration: Math.round(entry.duration * 100) / 100,
        size: entry.encodedBodySize || 0,
        transferSize: entry.transferSize || 0,
        type: entry.initiatorType || "other",
        domain: (() => {
          try { return new URL(url).hostname; } catch (_) { return null; }
        })(),
        initiator: undefined,
        timestamp: new Date(entry.startTime + performance.timeOrigin).toISOString(),
      });
    }
    if (news.length) scheduleFlush();
  } catch (_) {}
}

let networkPoll = null;
function startNetworkPoll() {
  if (networkPoll) return;
  networkPoll = setInterval(collectNetworkResources, 8000);
  collectNetworkResources();
}

/* ---------- Interactions ---------- */

function addInteraction(type, data) {
  if (!settings.collectInteractions) return;
  const entry = {
    sessionId: getSessionId(),
    type,
    timestamp: nowIso(),
    data,
  };
  buffer.events.push(entry);
  if (buffer.events.length >= 200) scheduleFlush();
  else scheduleFlush();
}

let lastScrollTime = 0;
function installInteractionHooks() {
  if (!settings.collectInteractions) return;

  window.addEventListener(
    "click",
    (e) => {
      const t = e.target;
      addInteraction("click", {
        tag: t ? t.tagName : null,
        id: t && t.id ? t.id : null,
        classes: t && t.className ? String(t.className).slice(0, 100) : null,
        x: e.clientX,
        y: e.clientY,
      });
    },
    { passive: true }
  );

  // Changements d'URL (historique)
  const origPushState = history.pushState;
  const origReplaceState = history.replaceState;
  function trackUrlChange(method) {
    return function (...args) {
      const before = location.href;
      const result = method.apply(history, args);
      const after = location.href;
      if (before !== after) {
        addInteraction("navigation", { from: sanitizeUrl(before), to: sanitizeUrl(after) });
      }
      return result;
    };
  }
  history.pushState = trackUrlChange(origPushState);
  history.replaceState = trackUrlChange(origReplaceState);
  window.addEventListener("popstate", () => {
    addInteraction("navigation", { to: sanitizeUrl(location.href) });
  });

  // Défilement (échantillonné)
  window.addEventListener(
    "scroll",
    () => {
      const t = Date.now();
      if (t - lastScrollTime > SCROLL_THROTTLE) {
        lastScrollTime = t;
        addInteraction("scroll", {
          x: window.scrollX,
          y: window.scrollY,
          maxY: document.documentElement ? document.documentElement.scrollHeight : 0,
        });
      }
    },
    { passive: true }
  );
}

/* ---------- Initialisation ---------- */

async function init() {
  await loadSettings();
  await loadSessionId();
  void sendEnvironment();
  installConsoleHooks();
  installErrorHooks();
  startNetworkPoll();
  installInteractionHooks();

  // Recharger la session et les réglages en cas de changement
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.llx_current_session)
      sessionId = changes.llx_current_session.newValue || null;
    const keys = Object.keys(changes).filter((k) => CONFIG_KEYS.includes(k));
    if (keys.length) void loadSettings();
  });
}

init();

// Flush périodique même si aucun nouvel événement (garder le cycle vivant)
setInterval(flush, FLUSH_INTERVAL);

// Répondre aux requêtes des modules de l'interface (storage, élément inspecté)
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "storage:get") {
    const data = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        data[key] = localStorage.getItem(key);
      }
    } catch (_) {}
    try {
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        data["[session] " + key] = sessionStorage.getItem(key);
      }
    } catch (_) {}
    sendResponse({ ok: true, storage: data, url: location.href });
    return true;
  }
  if (message.type === "ei:get") {
    chrome.storage.local.get(["ei_selected_element"]).then((d) => {
      sendResponse({ ok: true, element: d.ei_selected_element || null });
    });
    return true;
  }
  if (message.type === "design:get") {
    const colors = new Set();
    const fonts = new Set();
    try {
      document.querySelectorAll("*").forEach((el) => {
        const cs = window.getComputedStyle(el);
        if (cs.color) colors.add(cs.color);
        if (cs.backgroundColor && cs.backgroundColor !== "transparent") colors.add(cs.backgroundColor);
        if (cs.fontFamily) fonts.add(cs.fontFamily);
      });
    } catch (_) {}
    sendResponse({ ok: true, colors: Array.from(colors).slice(0, 200), fonts: Array.from(fonts).slice(0, 100), url: location.href });
    return true;
  }
  return false;
});
