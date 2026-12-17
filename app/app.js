/**
 * LouxosCorporation Extensions — Contrôleur principal de l'interface.
 *
 * Gère :
 *  - Le thème sombre / clair (sombre par défaut).
 * * - Le routage entre les 8 modules.
 *  - L'état de connexion LouxosLab.
 *  - Les notifications toast.
 */

import { LocalDB } from "../storage/db.js";
import { SyncEngine } from "../../../background/sync.js";
import { SyncModule } from "./modules/sync/sync.js";

const APP_STORAGE_KEY = "lce_settings";
const DEFAULT_SETTINGS = {
  theme: "dark", // dark | light
  fontSize: "medium",
  compactNav: false,
};

let settings = { ...DEFAULT_SETTINGS };
let currentModule = "home";

/* ---------- Éléments DOM ---------- */

const appEl = document.getElementById("app");
const moduleTitleEl = document.getElementById("module-title");
const contentEl = document.getElementById("app-content");
const navItems = document.querySelectorAll(".nav-item");
const btnTheme = document.getElementById("btn-theme");
const btnLouxosLab = document.getElementById("btn-louxoslab");
const btnSettings = document.getElementById("btn-settings");
const btnHelp = document.getElementById("btn-help");
const toastContainer = document.getElementById("toast-container");
const moduleTemplate = document.getElementById("module-template");

/* ---------- Thème ---------- */

function applyTheme(theme) {
  if (theme === "light") {
    appEl.setAttribute("data-theme", "light");
    btnTheme.textContent = "☀️";
    btnTheme.title = "Passer en mode sombre";
  } else {
    appEl.removeAttribute("data-theme");
    btnTheme.textContent = "🌙";
    btnTheme.title = "Passer en mode clair";
  }
}

async function loadSettings() {
  try {
    const data = await chrome.storage.local.get([APP_STORAGE_KEY]);
    if (data[APP_STORAGE_KEY]) {
      settings = { ...DEFAULT_SETTINGS, ...data[APP_STORAGE_KEY] };
    }
  } catch (_) {}
  applyTheme(settings.theme);
}

async function saveSettings() {
  await chrome.storage.local.set({ [APP_STORAGE_KEY]: settings });
}

/* ---------- Notifications toast ---------- */

function toast(message, { type = "info", duration = 4000 } = {}) {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    setTimeout(() => el.remove(), 300);
  }, duration);
}

/* ---------- Spinner de chargement ---------- */

let spinnerEl = null;
let isLoading = false;

function ensureSpinner() {
  if (spinnerEl) return spinnerEl;
  spinnerEl = document.createElement("div");
  spinnerEl.id = "app-spinner";
  spinnerEl.className = "spinner";
  spinnerEl.innerHTML = `
    <div class="spinner-overlay"></div>
    <div class="spinner-card">
      <div class="spinner-dots">
        <div class="spinner-dot"></div>
        <div class="spinner-dot"></div>
        <div class="spinner-dot"></div>
      </div>
      <div class="spinner-text" id="spinner-text">Chargement…</div>
    </div>
  `;
  document.body.appendChild(spinnerEl);
  return spinnerEl;
}

function showSpinner(text) {
  isLoading = true;
  const el = ensureSpinner();
  const t = el.querySelector("#spinner-text");
  if (t) t.textContent = text || "Chargement…";
  el.style.display = "flex";
}

function hideSpinner() {
  isLoading = false;
  if (spinnerEl) spinnerEl.style.display = "none";
}

/* ---------- Dialogue / message modale ---------- */

let dialogEl = null;

function ensureDialog() {
  if (dialogEl) return dialogEl;
  dialogEl = document.createElement("div");
  dialogEl.id = "app-dialog";
  dialogEl.className = "dialog";
  dialogEl.innerHTML = `
    <div class="dialog-overlay"></div>
    <div class="dialog-card">
      <div class="dialog-header">
        <div class="dialog-title" id="dialog-title">Information</div>
        <button class="dialog-close" id="dialog-close">✕</button>
      </div>
      <div class="dialog-body" id="dialog-body"></div>
      <div class="dialog-actions" id="dialog-actions"></div>
    </div>
  `;
  document.body.appendChild(dialogEl);
  document.getElementById("dialog-close").addEventListener("click", hideDialog);
  dialogEl.querySelector(".dialog-overlay").addEventListener("click", hideDialog);
  return dialogEl;
}

function showDialog({ title = "Information", body = "", actions = null, onClose } = {}) {
  const el = ensureDialog();
  const titleEl = el.querySelector("#dialog-title");
  const bodyEl = el.querySelector("#dialog-body");
  const actionsEl = el.querySelector("#dialog-actions");
  if (titleEl) titleEl.textContent = title;
  if (bodyEl) bodyEl.innerHTML = body;
  actionsEl.innerHTML = "";
  if (actions) {
    actions.forEach((a) => {
      const b = document.createElement("button");
      b.className = `btn ${a.primary ? "btn-primary" : "btn-secondary"}`;
      b.textContent = a.label;
      b.addEventListener("click", () => {
        if (a.onClick) a.onClick();
        hideDialog();
      });
      actionsEl.appendChild(b);
    });
    actionsEl.style.display = "flex";
  } else {
    actionsEl.style.display = "none";
  }
  el.style.display = "flex";
  // Bouton OK par défaut si aucune action définie
  if (!actions) {
    const ok = document.createElement("button");
    ok.className = "btn btn-primary";
    ok.textContent = "OK";
    ok.addEventListener("click", () => hideDialog());
    actionsEl.appendChild(ok);
    actionsEl.style.display = "flex";
  }
  dialogEl._onClose = onClose;
}

function hideDialog() {
  if (dialogEl) dialogEl.style.display = "none";
  if (typeof dialogEl._onClose === "function") {
    const cb = dialogEl._onClose;
    dialogEl._onClose = null;
    cb();
  }
}

/* ---------- Retour à l'état de base ---------- */

function resetToBaseState() {
  hideSpinner();
  hideDialog();
  // Vide le contenu pour revenir à une page propre
  clearContent();
}

/* ---------- Routage / vues ---------- */

function createModuleView() {
  const clone = moduleTemplate.content.cloneNode(true);
  return clone;
}

function setModuleTitle(title) {
  if (moduleTitleEl) moduleTitleEl.textContent = title;
}

function clearContent() {
  contentEl.innerHTML = "";
}

async function loadModule(moduleId) {
  currentModule = moduleId;

  // Spinner pendant le chargement
  showSpinner("Chargement du module…");

  // Mise à jour de la navigation
  navItems.forEach((item) => {
    item.classList.toggle("active", item.dataset.module === moduleId);
  });

  // Titre
  const labels = {
    home: "Accueil",
    history: "Historique",
    favorites: "Favoris",
    snippets: "Snippets & Raccourcis",
    inspector: "Inspector & Bug Reporter",
    "element-inspector": "Element Inspector",
    network: "Network Monitor",
    storage: "Storage Manager",
    "design-extractor": "Design Extractor",
    "page-ruler": "Page Ruler",
    "responsive-tester": "Responsive Tester",
    settings: "Paramètres",
    louxoslab: "Intégration LouxosLab",
    about: "À propos",
  };
  setModuleTitle(labels[moduleId] || moduleId);

  clearContent();

  try {
    switch (moduleId) {
      case "home":
        await loadHome();
        break;
      case "history":
        await loadHistory();
        break;
      case "favorites":
        await loadFavorites();
        break;
      case "snippets":
        await loadSnippets();
        break;
      case "inspector":
        await loadInspector();
        break;
      case "element-inspector":
        await loadElementInspector();
        break;
      case "network":
        await loadNetwork();
        break;
      case "storage":
        await loadStorage();
        break;
      case "design-extractor":
        await loadDesignExtractor();
        break;
      case "page-ruler":
        await loadPageRuler();
        break;
      case "responsive-tester":
        await loadResponsiveTester();
        break;
      case "sync":
        await loadSync();
        break;
      case "settings":
        await loadSettingsView();
        break;
      case "louxoslab":
        await loadLouxosLab();
        break;
      case "about":
        await loadAbout();
        break;
      default:
        await loadHome();
    }
  } catch (err) {
    contentEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">⚠️</div>
        <h3>Erreur de chargement</h3>
        <p>${escapeHtml(err.message || String(err))}</p>
        <button class="btn btn-primary" onclick="app.resetToBaseState()">Réinitialiser</button>
      </div>`;
    toast("Impossible de charger le module : " + (err.message || String(err)), { type: "error" });
  } finally {
    hideSpinner();
  }
}

/* ---------- Vues modules (stubs -> seront remplacés par les vrais modules) ---------- */

async function loadHome() {
  const view = createModuleView();
  const body = view.querySelector(".module-body");
  body.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div class="card-title">Bienvenue</div>
      </div>
      <p style="color: var(--muted); margin-bottom: 16px;">
        LouxosCorporation Extensions — votre boîte à outils de développement web.
        Sélectionnez un module dans la navigation à gauche pour commencer.
      </p>
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 16px;">
        <div class="list-item" onclick="app.openModule('snippets')">
          <div class="item-main">
            <div class="item-title">Snippets &amp; Raccourcis</div>
            <div class="item-sub">Insérez du texte récurrent avec //</div>
          </div>
        </div>
        <div class="list-item" onclick="app.openModule('inspector')">
          <div class="item-main">
            <div class="item-title">Inspector &amp; Bug Reporter</div>
            <div class="item-sub">Capturez, annotez et signalez des bugs</div>
          </div>
        </div>
        <div class="list-item" onclick="app.openModule('element-inspector')">
          <div class="item-main">
            <div class="item-title">Element Inspector</div>
            <div class="item-sub">Inspectez les éléments d'une page</div>
          </div>
        </div>
        <div class="list-item" onclick="app.openModule('network')">
          <div class="item-main">
            <div class="item-title">Network Monitor</div>
            <div class="item-sub">Observez les requêtes réseau</div>
          </div>
        </div>
        <div class="list-item" onclick="app.openModule('storage')">
          <div class="item-main">
            <div class="item-title">Storage Manager</div>
            <div class="item-sub">Inspectez LocalStorage, SessionStorage, Cookies</div>
          </div>
        </div>
        <div class="list-item" onclick="app.openModule('design-extractor')">
          <div class="item-main">
            <div class="item-title">Design Extractor</div>
            <div class="item-sub">Couleurs et typographies d'une page</div>
          </div>
        </div>
        <div class="list-item" onclick="app.openModule('page-ruler')">
          <div class="item-main">
            <div class="item-title">Page Ruler</div>
            <div class="item-sub">Mesurez visuellement une page</div>
          </div>
        </div>
        <div class="list-item" onclick="app.openModule('responsive-tester')">
          <div class="item-main">
            <div class="item-title">Responsive Tester</div>
            <div class="item-sub">Testez le rendu sur plusieurs dimensions</div>
          </div>
        </div>
      </div>
    </div>
    <div class="msg info block">
      💡 Le thème sombre est actif par défaut. Utilisez le bouton 🌙 en haut à droite pour passer en mode clair.
    </div>
  `;
  contentEl.appendChild(view);
}

async function loadHistory() {
  const view = createModuleView();
  const body = view.querySelector(".module-body");
  body.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div class="card-title">Historique</div>
      </div>
      <div class="empty-state" style="height: auto; padding: 40px 20px;">
        <div class="empty-icon">📜</div>
        <h3>Historique vide</h3>
        <p>Les rapports, captures et inspections apparaîtront ici.</p>
      </div>
    </div>
  `;
  contentEl.appendChild(view);
}

async function loadFavorites() {
  const view = createModuleView();
  const body = view.querySelector(".module-body");
  try {
    const favs = await Snippets.listFavorites({ limit: 50 });
    body.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div class="card-title">Favoris (${favs.length})</div>
        </div>
        ${favs.length === 0 ? `
          <div class="empty-state" style="height: auto; padding: 40px 20px;">
            <div class="empty-icon">★</div>
            <h3>Aucun favori</h3>
            <p>Marquez des snippets comme favoris depuis le module Snippets.</p>
          </div>
        ` : `
          <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px;">
            ${favs.map((s) => `
              <div class="list-item">
                <div class="item-main">
                  <div class="item-title">${escapeHtml(s.name)}</div>
                  <div class="item-sub">${escapeHtml(s.trigger || "//")} • ${escapeHtml(s.category || "général")}</div>
                </div>
                <div class="item-actions">
                  <button class="btn btn-secondary" style="padding: 4px 8px; font-size: 12px;" onclick="app.insertSnippet('${escapeHtml(s.id)}')">Insérer</button>
                </div>
              </div>
            `).join("")}
          </div>
        `}
      </div>
    `;
  } catch (err) {
    body.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><h3>Erreur</h3><p>${escapeHtml(err.message)}</p></div>`;
  }
  contentEl.appendChild(view);
}

async function loadSnippets() {
  // Chargé dynamiquement depuis app/modules/snippets/snippets.js
  const view = createModuleView();
  const body = view.querySelector(".module-body");
  body.innerHTML = `
    <div class="empty-state">
      <div class="empty-icon">⚡</div>
      <h3>Chargement du module Snippets…</h3>
    </div>
  `;
  contentEl.appendChild(view);

  try {
    const { default: SnippetsModule } = await import("./modules/snippets/snippets.js");
    await SnippetsModule.init(body, contentEl);
  } catch (err) {
    body.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">⚠️</div>
        <h3>Module Snippets indisponible</h3>
        <p>${escapeHtml(err.message || String(err))}</p>
      </div>`;
  }
}

async function loadInspector() {
  const view = createModuleView();
  const body = view.querySelector(".module-body");
  body.innerHTML = `<div class="empty-state"><div class="empty-icon">🐞</div><h3>Chargement du module Inspector…</h3></div>`;
  contentEl.appendChild(view);
  try {
    const { InspectorModule } = await import("./modules/inspector/inspector.js");
    await InspectorModule.init(body, contentEl);
  } catch (err) {
    body.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><h3>Module indisponible</h3><p>${escapeHtml(err.message || String(err))}</p></div>`;
  }
}

async function loadElementInspector() {
  const view = createModuleView();
  const body = view.querySelector(".module-body");
  body.innerHTML = `<div class="empty-state"><div class="empty-icon">🔍</div><h3>Chargement du module Element Inspector…</h3></div>`;
  contentEl.appendChild(view);
  try {
    const { ElementInspectorModule } = await import("./modules/element-inspector/element-inspector.js");
    await ElementInspectorModule.init(body, contentEl);
  } catch (err) {
    body.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><h3>Module indisponible</h3><p>${escapeHtml(err.message || String(err))}</p></div>`;
  }
}
async function loadNetwork() {
  const view = createModuleView();
  const body = view.querySelector(".module-body");
  body.innerHTML = `<div class="empty-state"><div class="empty-icon">🌐</div><h3>Chargement du module Network Monitor…</h3></div>`;
  contentEl.appendChild(view);
  try {
    const { NetworkModule } = await import("./modules/network/network.js");
    await NetworkModule.init(body, contentEl);
  } catch (err) {
    body.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><h3>Module indisponible</h3><p>${escapeHtml(err.message || String(err))}</p></div>`;
  }
}
async function loadStorage() {
  const view = createModuleView();
  const body = view.querySelector(".module-body");
  body.innerHTML = `<div class="empty-state"><div class="empty-icon">💾</div><h3>Chargement du module Storage Manager…</h3></div>`;
  contentEl.appendChild(view);
  try {
    const { StorageModule } = await import("./modules/storage/storage.js");
    await StorageModule.init(body, contentEl);
  } catch (err) {
    body.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><h3>Module indisponible</h3><p>${escapeHtml(err.message || String(err))}</p></div>`;
  }
}

async function loadDesignExtractor() {
  const view = createModuleView();
  const body = view.querySelector(".module-body");
  body.innerHTML = `<div class="empty-state"><div class="empty-icon">🎨</div><h3>Chargement du module Design Extractor…</h3></div>`;
  contentEl.appendChild(view);
  try {
    const { DesignExtractorModule } = await import("./modules/design-extractor/design-extractor.js");
    await DesignExtractorModule.init(body, contentEl);
  } catch (err) {
    body.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><h3>Module indisponible</h3><p>${escapeHtml(err.message || String(err))}</p></div>`;
  }
}

async function loadPageRuler() {
  const view = createModuleView();
  const body = view.querySelector(".module-body");
  body.innerHTML = `<div class="empty-state"><div class="empty-icon">📏</div><h3>Chargement du module Page Ruler…</h3></div>`;
  contentEl.appendChild(view);
  try {
    const { PageRulerModule } = await import("./modules/page-ruler/page-ruler.js");
    await PageRulerModule.init(body, contentEl);
  } catch (err) {
    body.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><h3>Module indisponible</h3><p>${escapeHtml(err.message || String(err))}</p></div>`;
  }
}

async function loadResponsiveTester() {
  const view = createModuleView();
  const body = view.querySelector(".module-body");
  body.innerHTML = `<div class="empty-state"><div class="empty-icon">📱</div><h3>Chargement du module Responsive Tester…</h3></div>`;
  contentEl.appendChild(view);
  try {
    const { ResponsiveTesterModule } = await import("./modules/responsive-tester/responsive-tester.js");
    await ResponsiveTesterModule.init(body, contentEl);
  } catch (err) {
    body.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><h3>Module indisponible</h3><p>${escapeHtml(err.message || String(err))}</p></div>`;
  }
}

async function loadPlaceholder(title, icon) {
  const view = createModuleView();
  const body = view.querySelector(".module-body");
  body.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div class="card-title">${title}</div>
      </div>
      <div class="empty-state" style="height: auto; padding: 40px 20px;">
        <div class="empty-icon">${icon}</div>
        <h3>Module en développement</h3>
        <p>Le module <strong>${title}</strong> est en cours de développement. Il sera disponible dans une prochaine mise à jour.</p>
      </div>
    </div>
  `;
  contentEl.appendChild(view);
}

async function loadSettingsView() {
  const view = createModuleView();
  const body = view.querySelector(".module-body");
  body.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div class="card-title">Paramètres</div>
      </div>
      <div class="field">
        <label>Thème</label>
        <select id="setting-theme">
          <option value="dark">Sombre (par défaut)</option>
          <option value="light">Clair</option>
        </select>
      </div>
      <div class="actions" style="margin-top: 16px;">
        <button class="btn btn-primary" id="btn-save-settings">Enregistrer</button>
      </div>
      <div id="settings-msg" class="msg"></div>
    </div>
  `;
  contentEl.appendChild(view);

  document.getElementById("setting-theme").value = settings.theme;
  document.getElementById("btn-save-settings").addEventListener("click", async () => {
    settings.theme = document.getElementById("setting-theme").value;
    await saveSettings();
    applyTheme(settings.theme);
    const msg = document.getElementById("settings-msg");
    msg.textContent = "Paramètres enregistrés.";
    msg.className = "msg success block";
    setTimeout(() => { msg.style.display = "none"; }, 2000);
  });
}

async function loadLouxosLab() {
  const view = createModuleView();
  const body = view.querySelector(".module-body");
  body.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div class="card-title">Intégration LouxosLab</div>
      </div>
      <p style="color: var(--muted); margin-bottom: 16px;">
        Connectez l'extension à LouxosLab pour créer des tickets et synchroniser vos données.
      </p>
      <div class="field">
        <label>Clé API LouxosLab <code>llx_…</code></label>
        <input type="password" id="llx-api-key" placeholder="llx_votre_cle" />
      </div>
      <div class="field">
        <label>Jeton Firebase (X-Louxos-User-Token)</label>
        <input type="password" id="llx-firebase-token" placeholder="Jeton Firebase…" />
      </div>
      <div class="actions">
        <button class="btn btn-primary" id="btn-llx-connect">Se connecter</button>
      </div>
      <div id="llx-msg" class="msg"></div>
    </div>
  `;
  contentEl.appendChild(view);

  document.getElementById("btn-llx-connect").addEventListener("click", async () => {
    const key = document.getElementById("llx-api-key").value.trim();
    const token = document.getElementById("llx-firebase-token").value.trim();
    const msg = document.getElementById("llx-msg");
    if (!key || !key.startsWith("llx_")) {
      msg.textContent = "Clé API invalide (doit commencer par llx_).";
      msg.className = "msg error block";
      return;
    }
    if (!token) {
      msg.textContent = "Jeton Firebase requis.";
      msg.className = "msg error block";
      return;
    }
    try {
      const r1 = await chrome.runtime.sendMessage({ type: "auth:setKey", apiKey: key });
      if (!r1.ok) throw new Error(r1.error || "Échec clé API");
      const r2 = await chrome.runtime.sendMessage({ type: "auth:setFirebaseToken", token });
      if (!r2.ok) throw new Error(r2.error || "Échec jeton Firebase");
      msg.textContent = "Connexion LouxosLab enregistrée.";
      msg.className = "msg success block";
      toast("Connecté à LouxosLab");
    } catch (err) {
      msg.textContent = err.message || "Erreur de connexion.";
      msg.className = "msg error block";
    }
  });
}

async function loadAbout() {
  const view = createModuleView();
  const body = view.querySelector(".module-body");
  body.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div class="card-title">À propos</div>
      </div>
      <p><strong>LouxosCorporation Extensions</strong> v1.0.0</p>
      <p style="color: var(--muted);">Boîte à outils de développement web — Local-first, gratuit, sans abonnement.</p>
      <p style="margin-top: 16px;">Modules : Snippets, Inspector &amp; Bug Reporter, Element Inspector, Network Monitor, Storage Manager, Design Extractor, Page Ruler, Responsive Tester, Synchronisation.</p>
      <p style="margin-top: 16px;"><a href="https://louxos-lab.netlify.app" target="_blank" rel="noopener">Site LouxosLab</a></p>
    </div>
  `;
  contentEl.appendChild(view);
}

async function loadSync() {
  const view = createModuleView();
  const body = view.querySelector(".module-body");
  await SyncModule.init(body, contentEl);
  contentEl.appendChild(view);
}

/* ---------- API publique (utilisée par les modules) ---------- */

window.app = {
  openModule: (moduleId) => loadModule(moduleId),
  insertSnippet: async (snippetId) => {
    try {
      const s = await Snippets.get(snippetId);
      if (!s) { toast("Snippet introuvable", { type: "error" }); return; }
      // Notifier le content script de l'onglet actif pour insérer le texte
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) { toast("Aucun onglet actif", { type: "error" }); return; }
      await chrome.tabs.sendMessage(tab.id, {
        type: "snippet:insert",
        content: s.content,
        trigger: s.trigger,
      });
      toast("Snippet inséré dans la page active");
    } catch (err) {
      toast("Erreur : " + err.message, { type: "error" });
    }
  },
  toast,
  settings,
  saveSettings,
  escapeHtml,
  showDialog,
  hideDialog,
  showSpinner,
  hideSpinner,
  resetToBaseState,
  getSyncState: () => SyncEngine.getState(),
};

/* ---------- Utils ---------- */

function escapeHtml(text) {
  if (text == null) return "";
  const d = document.createElement("div");
  d.textContent = String(text);
  return d.innerHTML;
}

/* ---------- Initialisation ---------- */

async function init() {
  await loadSettings();

  // Thème
  btnTheme.addEventListener("click", async () => {
    settings.theme = settings.theme === "dark" ? "light" : "dark";
    await saveSettings();
    applyTheme(settings.theme);
  });

  // Navigation
  navItems.forEach((item) => {
    item.addEventListener("click", () => {
      loadModule(item.dataset.module);
    });
  });

  // Boutons header
  btnSettings.addEventListener("click", () => loadModule("settings"));
  btnHelp.addEventListener("click", () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("LOUXOSLAB_INTEGRATION.md") });
  });

  // Charger le module par défaut ou celui spécifié dans le hash d'URL
  const hash = location.hash;
  const hashModule = hash ? hash.replace(/^#module=/, "") : null;
  const validModules = [
    "home", "history", "favorites", "snippets", "inspector", "element-inspector",
    "network", "storage", "design-extractor", "page-ruler", "responsive-tester",
    "settings", "louxoslab", "about",
  ];
  if (hashModule && validModules.includes(hashModule)) {
    loadModule(hashModule);
  } else {
    loadModule("home");
  }
}

init();
