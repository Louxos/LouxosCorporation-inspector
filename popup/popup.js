/**
 * LouxosCorporation Extensions — Popup compacte.
 *
 * Accès rapide aux modules et ouverture de l'interface principale (app.html).
 */

const MODULES = [
  "snippets", "inspector", "element-inspector", "network",
  "storage", "design-extractor", "page-ruler", "responsive-tester",
];

const statusBadge = document.getElementById("status-badge");
const popupMsg = document.getElementById("popup-msg");
const btnOpenApp = document.getElementById("btn-open-app");
const btnSettings = document.getElementById("btn-settings");

function setMsg(el, text, kind) {
  if (!el) return;
  el.textContent = text;
  el.className = "msg" + (kind ? " " + kind : "");
  el.style.display = text ? "block" : "none";
}

async function loadAuthState() {
  try {
    const res = await chrome.runtime.sendMessage({ type: "auth:getState" });
    if (res.ok && res.authenticated) {
      statusBadge.textContent = "LouxosLab : connecté";
      statusBadge.className = "badge badge-on";
    } else {
      statusBadge.textContent = "LouxosLab : non connecté";
      statusBadge.className = "badge badge-off";
    }
  } catch (_) {
    statusBadge.textContent = "LouxosLab : non connecté";
    statusBadge.className = "badge badge-off";
  }
}

function openModule(moduleId) {
  // Ouvre l'interface complète sur le module demandé
  chrome.tabs.create({
    url: chrome.runtime.getURL(`app/app.html#module=${moduleId}`),
  });
}

function openApp() {
  chrome.tabs.create({ url: chrome.runtime.getURL("app/app.html") });
}

function openSettings() {
  chrome.tabs.create({ url: chrome.runtime.getURL("options/options.html") });
}

/* ---------- Initialisation ---------- */

async function init() {
  await loadAuthState();

  // Grille des modules
  document.querySelectorAll(".mod-btn").forEach((btn) => {
    btn.addEventListener("click", () => openModule(btn.dataset.module));
  });

  btnOpenApp.addEventListener("click", openApp);
  btnSettings.addEventListener("click", openSettings);

  // Gérer le hash de l'URL pour ouvrir directement un module
  const hash = location.hash;
  if (hash) {
    const moduleId = hash.replace("#module=", "");
    if (MODULES.includes(moduleId)) {
      setTimeout(() => openModule(moduleId), 500);
    }
  }
}

init();
