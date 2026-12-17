/**
 * LouxosCorporation Inspector — Page d'options.
 */

import { LocalDB, Sessions, Captures, Reports } from "../storage/db.js";

function sendMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else resolve(response);
    });
  });
}

function setMsg(el, text, kind) {
  if (!el) return;
  el.textContent = text;
  el.className = "msg" + (kind ? " " + kind : "");
  el.style.display = text ? "block" : "none";
}

function escapeHtml(text) {
  if (text == null) return "";
  const div = document.createElement("div");
  div.textContent = String(text);
  return div.innerHTML;
}

/* ---------- Onglets ---------- */

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    tab.classList.add("active");
    document.getElementById("panel-" + tab.dataset.tab).classList.add("active");
  });
});

/* ---------- Connexion ---------- */

async function loadConnexion() {
  try {
    const res = await sendMessage({ type: "auth:getState" });
    const keyInput = document.getElementById("opt-api-key");
    const firebaseInput = document.getElementById("opt-firebase-token");
    const meCard = document.getElementById("opt-me");
    const connMsg = document.getElementById("opt-conn-msg");
    if (res.ok && res.authenticated && res.me) {
      keyInput.value = "[clé configurée]";
      keyInput.type = "text";
      firebaseInput.value = res.firebaseToken ? "[jeton configuré]" : "";
      firebaseInput.type = res.firebaseToken ? "text" : "password";
      renderMe(res.me, res.firebaseToken);
      meCard.classList.remove("hidden");
      setMsg(connMsg, "");
    } else {
      keyInput.value = "";
      keyInput.type = "password";
      firebaseInput.value = "";
      firebaseInput.type = "password";
      meCard.classList.add("hidden");
      setMsg(connMsg, "");
    }
  } catch (err) {
    setMsg(document.getElementById("opt-conn-msg"), "Erreur : " + err.message, "error");
  }
}

function renderMe(me, firebaseToken) {
  const card = document.getElementById("opt-me");
  const client = me.client || {};
  const perms = (me.permissions || []).join(", ") || "—";
  const limits = me.limits || {};
  card.innerHTML = `
    <div><strong>${client.name || "Client"}</strong> (${client.type || "—"})</div>
    <div>ID client&nbsp;: ${client.id || "—"}</div>
    <div>Permissions&nbsp;: ${perms}</div>
    <div>Requ&ecirc;tes/min&nbsp;: ${limits.requestsPerMinute || "—"} &bull; Taille max de page&nbsp;: ${limits.maxPageSize || "—"}</div>
    <div>Jeton Firebase&nbsp;: ${firebaseToken ? "configur&eacute;" : "non configur&eacute;"}</div>
  `;
}

document.getElementById("opt-connect").addEventListener("click", async () => {
  const input = document.getElementById("opt-api-key");
  let key = input.value.trim();
  if (key === "[clé configurée]" || !key) {
    setMsg(document.getElementById("opt-conn-msg"), "Saisissez une clé API valide (llx_…).", "error");
    return;
  }
  if (!key.startsWith("llx_")) {
    setMsg(document.getElementById("opt-conn-msg"), "La clé doit commencer par llx_.", "error");
    return;
  }
  try {
    const res = await sendMessage({ type: "auth:setKey", apiKey: key });
    if (res.ok) {
      loadConnexion();
    } else {
      setMsg(document.getElementById("opt-conn-msg"), res.error || "Échec de connexion.", "error");
    }
  } catch (err) {
    setMsg(document.getElementById("opt-conn-msg"), err.message || "Erreur inconnue.", "error");
  }
});

document.getElementById("opt-refresh-firebase").addEventListener("click", async () => {
  const input = document.getElementById("opt-firebase-token");
  const token = input.value.trim();
  if (!token) {
    setMsg(document.getElementById("opt-conn-msg"), "Saisissez un jeton Firebase valide.", "error");
    return;
  }
  try {
    const res = await sendMessage({ type: "auth:refreshFirebase", token });
    if (res.ok) {
      loadConnexion();
      setMsg(document.getElementById("opt-conn-msg"), "Jeton Firebase renouvelé et vérifié.", "success");
    } else {
      setMsg(document.getElementById("opt-conn-msg"), res.error || "Échec du renouvellement.", "error");
    }
  } catch (err) {
    setMsg(document.getElementById("opt-conn-msg"), err.message || "Erreur inconnue.", "error");
  }
});

document.getElementById("opt-disconnect").addEventListener("click", async () => {
  try {
    await sendMessage({ type: "auth:logout" });
    loadConnexion();
  } catch (err) {
    setMsg(document.getElementById("opt-conn-msg"), err.message || "Erreur.", "error");
  }
});

/* ---------- Collecte ---------- */

async function loadCollecte() {
  const res = await sendMessage({ type: "settings:get" });
  const s = res.settings || {};
  document.getElementById("opt-console").checked = s.collectConsole !== false;
  document.getElementById("opt-network").checked = s.collectNetwork !== false;
  document.getElementById("opt-interactions").checked = s.collectInteractions !== false;
  document.getElementById("opt-max-console").value = s.maxConsoleEntries || 500;
  document.getElementById("opt-max-network").value = s.maxNetworkEntries || 300;
  document.getElementById("opt-collecte-msg").style.display = "none";
}

document.getElementById("opt-save-collecte").addEventListener("click", async () => {
  const settings = {
    collectConsole: document.getElementById("opt-console").checked,
    collectNetwork: document.getElementById("opt-network").checked,
    collectInteractions: document.getElementById("opt-interactions").checked,
    maxConsoleEntries: parseInt(document.getElementById("opt-max-console").value, 10) || 500,
    maxNetworkEntries: parseInt(document.getElementById("opt-max-network").value, 10) || 300,
  };
  try {
    const res = await sendMessage({ type: "settings:set", settings });
    if (res.ok) setMsg(document.getElementById("opt-collecte-msg"), "Préférences enregistrées localement.", "success");
    else setMsg(document.getElementById("opt-collecte-msg"), res.error || "Erreur.", "error");
  } catch (err) {
    setMsg(document.getElementById("opt-collecte-msg"), err.message || "Erreur.", "error");
  }
});

/* ---------- Confidentialité ---------- */

async function loadPrivacy() {
  const res = await sendMessage({ type: "settings:get" });
  const s = res.settings || {};
  document.getElementById("opt-pii").checked = s.detectPii !== false;
  document.getElementById("opt-pii-blur").checked = s.autoBlurPii === true;
  document.getElementById("opt-pii-review").checked = s.requirePiiReview === true;
  document.getElementById("opt-privacy-msg").style.display = "none";
}

document.getElementById("opt-save-privacy").addEventListener("click", async () => {
  const settings = {
    detectPii: document.getElementById("opt-pii").checked,
    autoBlurPii: document.getElementById("opt-pii-blur").checked,
    requirePiiReview: document.getElementById("opt-pii-review").checked,
  };
  try {
    const res = await sendMessage({ type: "settings:set", settings });
    if (res.ok) setMsg(document.getElementById("opt-privacy-msg"), "Préférences enregistrées localement.", "success");
    else setMsg(document.getElementById("opt-privacy-msg"), res.error || "Erreur.", "error");
  } catch (err) {
    setMsg(document.getElementById("opt-privacy-msg"), err.message || "Erreur.", "error");
  }
});

/* ---------- Stockage / synchronisation ---------- */

async function loadStockage() {
  const queueEl = document.getElementById("opt-queue");
  try {
    const res = await sendMessage({ type: "queue:list" });
    if (res.ok && res.queue && res.queue.length) {
      queueEl.innerHTML = res.queue.map((op) => `
        <div class="queue-item" style="display:flex; justify-content:space-between; align-items:center; padding:6px 8px; border-bottom:1px solid var(--border);">
          <span style="font-size:12.5px;">${escapeHtml(op.type)} &bull; ${new Date(op.createdAt).toLocaleString("fr-FR")}</span>
          <button class="btn btn-danger" style="padding:2px 8px; font-size:11px;" data-queue-id="${escapeHtml(op.id)}">Supprimer</button>
        </div>
      `).join("");
      // Gestion des boutons de suppression individuelle
      queueEl.querySelectorAll("[data-queue-id]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.dataset.queueId;
          try {
            const res = await sendMessage({ type: "queue:remove", queueId: id });
            if (res.ok) {
              await loadStockage();
              setMsg(document.getElementById("opt-stockage-msg"), "Opération retirée de la file.", "success");
            } else {
              setMsg(document.getElementById("opt-stockage-msg"), res.error || "Erreur.", "error");
            }
          } catch (err) {
            setMsg(document.getElementById("opt-stockage-msg"), err.message || "Erreur.", "error");
          }
        });
      });
    } else {
      queueEl.textContent = "Aucune opération en attente.";
    }
  } catch (err) {
    queueEl.textContent = "Indisponible.";
  }
}

document.getElementById("opt-queue-retry").addEventListener("click", async () => {
  try {
    const res = await sendMessage({ type: "queue:process" });
    setMsg(document.getElementById("opt-stockage-msg"), res.ok ? (res.remaining === 0 ? "File vidée." : res.remaining + " opération(s) restante(s).") : (res.error || "Erreur."), res.ok ? "success" : "error");
    await loadStockage();
  } catch (err) {
    setMsg(document.getElementById("opt-stockage-msg"), err.message || "Erreur.", "error");
  }
});

document.getElementById("opt-export-data").addEventListener("click", async () => {
  try {
    const [sessions, captures, reports, consoleEntries, networkEntries] = await Promise.all([
      Sessions.list(),
      Captures.listAll({ limit: 1000 }),
      Reports.list(),
      ConsoleEntries.list({ limit: 1000 }),
      NetworkEntries.list({ limit: 1000 }),
    ]);
    const exportData = {
      exportedAt: new Date().toISOString(),
      sessions,
      captures,
      reports,
      consoleEntries,
      networkEntries,
    };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `inspector-donnees-${new Date().toISOString().slice(0, 16).replace(/:/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMsg(document.getElementById("opt-stockage-msg"), "Export des données locales téléchargé.", "success");
  } catch (err) {
    setMsg(document.getElementById("opt-stockage-msg"), err.message || "Erreur d'export.", "error");
  }
});

document.getElementById("opt-clear-all").addEventListener("click", async () => {
  if (!confirm("Supprimer toutes les données locales (sessions, captures, rapports, événements) ? Irréversible.")) return;
  try {
    await LocalDB.reset();
    await chrome.storage.local.remove(["llx_current_session", "llx_env"]);
    await loadStockage();
    setMsg(document.getElementById("opt-clear-msg"), "Toutes les données locales ont été supprimées.", "success");
  } catch (err) {
    setMsg(document.getElementById("opt-clear-msg"), err.message || "Erreur de suppression.", "error");
  }
});

/* ---------- Avancé ---------- */

document.getElementById("opt-open-popup").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("popup/popup.html") });
});

/* ---------- Initialisation ---------- */

async function init() {
  await loadConnexion();
  await loadCollecte();
  await loadPrivacy();
  await loadStockage();
}

init();
