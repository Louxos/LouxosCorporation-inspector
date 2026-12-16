/**
 * LouxosCorporation Inspector — Popup (interface principale).
 *
 * Vues : accueil (connexion, démarrage de session, capture rapide),
 * session en cours, rapport de session, historique, paramètres rapides.
 *
 * Communique avec le service worker (chrome.runtime.sendMessage) pour
 * l'API LouxosLab et avec IndexedDB (LocalDB) pour les données locales.
 */

import { LocalDB, Sessions, Captures, Reports, ConsoleEntries, NetworkEntries, Events } from "../storage/db.js";

/* ---------- Éléments DOM ---------- */

const app = document.getElementById("app");
const views = {
  home: document.getElementById("view-home"),
  session: document.getElementById("view-session"),
  report: document.getElementById("view-report"),
  history: document.getElementById("view-history"),
  settings: document.getElementById("view-settings"),
};

const navBtns = {
  home: document.getElementById("nav-home"),
  history: document.getElementById("nav-history"),
  settings: document.getElementById("nav-settings"),
};

const statusBadge = document.getElementById("status-badge");
const meInfo = document.getElementById("me-info");
const authBox = document.getElementById("auth-box");
const apiKeyInput = document.getElementById("api-key");
const firebaseTokenInput = document.getElementById("firebase-token");
const btnConnect = document.getElementById("btn-connect");
const btnConnectCancel = document.getElementById("btn-connect-cancel");
const authMsg = document.getElementById("auth-msg");

const sessionProjectSelect = document.getElementById("session-project");
const sessionTypeSelect = document.getElementById("session-type");
const sessionTestedVersionInput = document.getElementById("session-tested-version");
const btnPauseSession = document.getElementById("btn-pause-session");
const btnResumeSession = document.getElementById("btn-resume-session");

const sessionBox = document.getElementById("session-box");
const projectSelect = document.getElementById("session-project");
const sessionProjectInfo = document.getElementById("session-project-info");
const btnStartSession = document.getElementById("btn-start-session");
const btnQuickCapture = document.getElementById("btn-quick-capture");
const sessionMsg = document.getElementById("session-msg");

const sessionBanner = document.getElementById("view-session");
const sessionMeta = document.getElementById("session-meta");
const sessionTimer = document.getElementById("session-timer");
const btnCapture = document.getElementById("btn-capture");
const btnStopSession = document.getElementById("btn-stop-session");
const sessionEndMsg = document.getElementById("session-end-msg");

const statCaptures = document.getElementById("stat-captures");
const statErrors = document.getElementById("stat-errors");
const statNetwork = document.getElementById("stat-network");

const reportSummary = document.getElementById("report-summary");
const reportTitle = document.getElementById("report-title");
const reportSeverity = document.getElementById("report-severity");
const reportDescription = document.getElementById("report-description");
const reportSteps = document.getElementById("report-steps");
const reportCaptures = document.getElementById("report-captures");
const reportMsg = document.getElementById("report-msg");
const btnExportHtml = document.getElementById("btn-export-html");
const btnExportJson = document.getElementById("btn-export-json");
const btnSendTicket = document.getElementById("btn-send-ticket");
const btnReportCancel = document.getElementById("btn-report-cancel");

const historyList = document.getElementById("history-list");
const btnHistoryRefresh = document.getElementById("btn-history-refresh");
const btnHistoryClear = document.getElementById("btn-history-clear");
const historyMsg = document.getElementById("history-msg");

const setConsole = document.getElementById("set-console");
const setNetwork = document.getElementById("set-network");
const setInteractions = document.getElementById("set-interactions");
const setPii = document.getElementById("set-pii");
const setPiiBlur = document.getElementById("set-pii-blur");
const btnSettingsSave = document.getElementById("btn-settings-save");
const settingsMsg = document.getElementById("settings-msg");

function escapeHtml(text) {
  if (text == null) return "";
  const div = document.createElement("div");
  div.textContent = String(text);
  return div.innerHTML;
}

/* ---------- État ---------- */

let state = {
  authenticated: false,
  me: null,
  projects: [],
  session: null,        // { id, startedAt, ... }
  sessionStartTime: 0,
  timerId: null,
  currentTab: null,     // onglet actif (url, title)
  captures: [],         // captures de la session courante
  reportSessionId: null,
};

/* ---------- Navigation ---------- */

function show(viewName) {
  Object.values(views).forEach((v) => v.classList.remove("visible"));
  Object.values(navBtns).forEach((b) => b.classList.remove("active"));
  const view = views[viewName];
  const btn = navBtns[viewName];
  if (view) view.classList.add("visible");
  if (btn) btn.classList.add("active");
  clearMsg(authMsg); clearMsg(sessionMsg); clearMsg(reportMsg); clearMsg(historyMsg); clearMsg(settingsMsg);
}

function clearMsg(el) { if (el) { el.textContent = ""; el.className = "msg"; el.style.display = "none"; } }
function setMsg(el, text, kind = "") {
  if (!el) return;
  el.textContent = text;
  el.className = "msg" + (kind ? " " + kind : "");
  el.style.display = "block";
}

/* ---------- Messages service worker ---------- */

async function sendMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(response);
      }
    });
  });
}

/* ---------- Auth ---------- */

async function loadAuth() {
  try {
    const res = await sendMessage({ type: "auth:getState" });
    if (res.ok) {
      state.authenticated = !!res.authenticated;
      state.me = res.me || null;
      state.firebaseToken = res.firebaseToken === true;
      renderAuth();
    } else {
      state.authenticated = false;
      state.firebaseToken = false;
      renderAuth();
    }
  } catch (err) {
    state.authenticated = false;
    state.firebaseToken = false;
    renderAuth();
    console.warn("[Inspector] auth:getState", err);
  }
}

function renderAuth() {
  if (state.authenticated && state.me) {
    statusBadge.textContent = "Connecté";
    statusBadge.className = "badge badge-on";
    const client = state.me.client || {};
    const perms = (state.me.permissions || []).join(", ") || "—";
    meInfo.innerHTML = `<div><strong>${client.name || "Client"}</strong> (${client.type || "—"})</div>
      <div>Permissions&nbsp;: ${perms}</div>
      <div>Jeton Firebase&nbsp;: ${state.firebaseToken ? "configuré" : "non configuré"}</div>`;
    meInfo.classList.remove("hidden");
    authBox.classList.add("hidden");
    sessionBox.classList.remove("hidden");
    awaitLoadProjects();
  } else {
    statusBadge.textContent = "Non connecté";
    statusBadge.className = "badge badge-off";
    meInfo.classList.add("hidden");
    sessionBox.classList.add("hidden");
    authBox.classList.remove("hidden");
    apiKeyInput.value = "";
    firebaseTokenInput.value = "";
    apiKeyInput.focus();
  }
}

async function awaitLoadProjects() {
  try {
    const res = await sendMessage({ type: "api:projects", limit: 50 });
    if (res.ok) {
      state.projects = res.projects || [];
      renderProjects();
    } else {
      sessionProjectInfo.textContent = "Impossible de charger les projets : " + (res.error || "");
    }
  } catch (err) {
    sessionProjectInfo.textContent = "Erreur de chargement des projets.";
  }
}

function renderProjects() {
  projectSelect.innerHTML = '<option value="">— Sélectionner un projet —</option>';
  for (const p of state.projects) {
    const o = document.createElement("option");
    o.value = p.id;
    o.textContent = `${p.name}${p.prefix ? ` (${p.prefix})` : ""}`;
    projectSelect.appendChild(o);
  }
}

btnConnect.addEventListener("click", async () => {
  const key = apiKeyInput.value.trim();
  const firebaseToken = firebaseTokenInput.value.trim();
  if (!key) { setMsg(authMsg, "Saisissez une clé API.", "error"); return; }
  btnConnect.disabled = true;
  btnConnect.textContent = "Connexion…";
  try {
    const res = await sendMessage({ type: "auth:setKey", apiKey: key });
    if (res.ok) {
      if (firebaseToken) {
        await sendMessage({ type: "auth:setFirebaseToken", token: firebaseToken });
        state.firebaseToken = true;
      }
      state.authenticated = true;
      state.me = res.me;
      renderAuth();
    } else {
      setMsg(authMsg, res.error || "Échec de connexion.", "error");
    }
  } catch (err) {
    setMsg(authMsg, err.message || "Erreur inconnue.", "error");
  } finally {
    btnConnect.disabled = false;
    btnConnect.textContent = "Connexion";
  }
});

btnConnectCancel.addEventListener("click", () => {
  apiKeyInput.value = "";
  authBox.classList.add("hidden");
  setMsg(authMsg, "");
});

/* ---------- Session ---------- */

let timerStart = 0;

function startTimer() {
  stopTimer();
  timerStart = Date.now();
  state.timerId = setInterval(() => {
    const ms = Date.now() - timerStart;
    const s = Math.floor(ms / 1000);
    const h = String(Math.floor(s / 3600)).padStart(2, "0");
    const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
    const sec = String(s % 60).padStart(2, "0");
    sessionTimer.textContent = `${h}:${m}:${sec}`;
  }, 1000);
}

function stopTimer() {
  if (state.timerId) { clearInterval(state.timerId); state.timerId = null; }
}

async function loadSessionStats(sessionId) {
  const [caps, cons, net, evts] = await Promise.all([
    Captures.listForSession(sessionId),
    ConsoleEntries.list({ limit: 1 }),
    NetworkEntries.list({ limit: 1 }),
    Events.listForSession(sessionId, { limit: 1 }),
  ]);
  statCaptures.textContent = caps.length;
  statErrors.textContent = cons.length;
  statNetwork.textContent = net.length;
  // approximations pour les comptes totaux (borne basse)
  statErrors.title = cons.length + " entrées console stockées";
  statNetwork.title = net.length + " entrées réseau stockées";
  state.captures = caps;
}

async function startSession() {
  if (!state.authenticated) { setMsg(sessionMsg, "Connectez-vous à LouxosLab d'abord.", "error"); return; }
  if (!state.firebaseToken) { setMsg(sessionMsg, "Configurez le jeton Firebase (X-Louxos-User-Token) pour démarrer une session LouxosLab.", "error"); return; }
  const projectId = sessionProjectSelect.value;
  if (!projectId) { setMsg(sessionMsg, "Sélectionnez un projet.", "error"); return; }
  const type = sessionTypeSelect.value || "dev";
  const testedVersion = sessionTestedVersionInput.value.trim();
  if (type === "qa" && !testedVersion) {
    setMsg(sessionMsg, "La version testée est obligatoire pour une session QA.", "error");
    return;
  }

  btnStartSession.disabled = true;
  btnStartSession.textContent = "Démarrage…";
  try {
    const tab = await getActiveTab();
    const res = await sendMessage({
      type: "sessions:start",
      projectId,
      type,
      testedVersion: type === "qa" ? testedVersion : undefined,
    });
    if (!res.ok) {
      setMsg(sessionMsg, res.error || "Impossible de démarrer la session LouxosLab.", "error");
      return;
    }
    const session = res.session || null;
    state.session = session;
    state.sessionStartTime = session ? session.startedAtMs : Date.now();
    await chrome.storage.local.set({ llx_current_session: session ? session.id : null });
    // miroir local pour le rapport et l'historique
    if (session) {
      await LocalDB.add("sessions", {
        id: session.id,
        startedAt: new Date(session.startedAtMs).toISOString(),
        endedAt: null,
        status: "active",
        projectId: session.projectId,
        siteId: null,
        url: tab.url,
        title: tab.title,
      });
    }
    const project = state.projects.find((p) => p.id === projectId);
    show("session");
    sessionMeta.textContent = `${project ? project.name : projectId} &bull; ${tab.url}`;
    startTimer();
    await loadSessionStats(session ? session.id : null);
    setMsg(sessionEndMsg, "");
    sessionEndMsg.classList.add("hidden");
  } catch (err) {
    setMsg(sessionMsg, err.message || "Impossible de démarrer la session.", "error");
  } finally {
    btnStartSession.disabled = false;
    btnStartSession.textContent = "Démarrer une session";
  }
}

async function pauseSession() {
  if (!state.session || !state.session.id) return;
  const reason = prompt("Motif de la pause (facultatif) :", "");
  btnPauseSession.disabled = true;
  try {
    const res = await sendMessage({ type: "sessions:pause", sessionId: state.session.id, reason });
    if (res.ok) {
      const s = res.session || {};
      btnPauseSession.style.display = s.status === "away" ? "none" : "inline-block";
      btnResumeSession.style.display = s.status === "away" ? "inline-block" : "none";
      statusBadge.textContent = s.status === "away" ? "En pause" : "Actif";
    } else {
      setMsg(sessionEndMsg, res.error || "Échec de la pause.", "error");
    }
  } catch (err) {
    setMsg(sessionEndMsg, err.message || "Erreur.", "error");
  } finally {
    btnPauseSession.disabled = false;
  }
}

async function resumeSession() {
  if (!state.session || !state.session.id) return;
  btnResumeSession.disabled = true;
  try {
    const res = await sendMessage({ type: "sessions:resume", sessionId: state.session.id });
    if (res.ok) {
      const s = res.session || {};
      btnPauseSession.style.display = s.status === "away" ? "none" : "inline-block";
      btnResumeSession.style.display = s.status === "away" ? "inline-block" : "none";
      statusBadge.textContent = s.status === "away" ? "En pause" : "Actif";
    } else {
      setMsg(sessionEndMsg, res.error || "Échec de la reprise.", "error");
    }
  } catch (err) {
    setMsg(sessionEndMsg, err.message || "Erreur.", "error");
  } finally {
    btnResumeSession.disabled = false;
  }
}

async function stopSession() {
  if (!state.session || !state.session.id) return;
  const sessionId = state.session.id;
  const summary = prompt("Résumé de la session (obligatoire pour le clôturer) :", "");
  if (summary === null) return; // annulé
  const version = prompt("Version de l'application testée (ex. 1.2.3) :", "");
  btnStopSession.disabled = true;
  btnStopSession.textContent = "Arrêt…";
  try {
    const res = await sendMessage({ type: "sessions:stop", sessionId, summary, version: version || undefined });
    if (!res.ok) {
      setMsg(sessionEndMsg, res.error || "Erreur à l'arrêt de la session.", "error");
      return;
    }
    await chrome.storage.local.set({ llx_current_session: null });
    await LocalDB.put("sessions", { id: sessionId, endedAt: new Date().toISOString(), status: "closed" });
    stopTimer();
    state.session = null;
    await prepareReportView(sessionId);
    show("report");
  } catch (err) {
    setMsg(sessionEndMsg, err.message || "Erreur à l'arrêt.", "error");
  } finally {
    btnStopSession.disabled = false;
    btnStopSession.textContent = "Arrêter la session";
  }
}

btnStartSession.addEventListener("click", startSession);
btnPauseSession.addEventListener("click", pauseSession);
btnResumeSession.addEventListener("click", resumeSession);
btnStopSession.addEventListener("click", stopSession);

/* ---------- Capture ---------- */

async function getActiveTab() {
  const tabs = await new Promise((resolve) => {
    chrome.tabs.query({ active: true, currentWindow: true }, resolve);
  });
  return tabs[0];
}

btnCapture.addEventListener("click", async () => {
  if (!state.session) {
    setMsg(sessionEndMsg, "Aucune session active.", "error");
    return;
  }
  try {
    const tab = await getActiveTab();
    // captureVisibleTab nécessite activeTab (octroyé par l'ouverture de la popup)
    const dataUrl = await new Promise((resolve, reject) => {
      chrome.tabs.captureVisibleTab({ format: "png" }, (url) => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(url);
      });
    });
    const capture = await Captures.add({
      sessionId: state.session.id,
      type: "tab",
      url: tab.url,
      title: tab.title,
      dataUrl,
      width: null,
      height: null,
      meta: { capturedVia: "popup" },
    });
    state.captures.push(capture);
    statCaptures.textContent = state.captures.length;
    // ouvrir l'éditeur de capture
    await chrome.tabs.create({
      url: chrome.runtime.getURL(`editor/editor.html?id=${capture.id}`),
    });
  } catch (err) {
    setMsg(sessionEndMsg, err.message || "Échec de la capture.", "error");
  }
});

/* ---------- Rapport ---------- */

async function prepareReportView(forcedSessionId) {
  const sessionId = forcedSessionId || (state.session ? state.session.id : null);
  state.reportSessionId = sessionId;
  if (!sessionId) {
    reportSummary.innerHTML = "<p>Aucune session sélectionnée.</p>";
    reportCaptures.innerHTML = "";
    reportTitle.value = "";
    reportDescription.value = "";
    reportSteps.value = "";
    btnSendTicket.disabled = true;
    return;
  }

  const session = await Sessions.get(sessionId);
  const caps = await Captures.listForSession(sessionId);
  const cons = await ConsoleEntries.list({ limit: 50 });
  const net = await NetworkEntries.list({ limit: 50 });
  const envData = await new Promise((resolve) => chrome.storage.local.get(["llx_env"], resolve));
  const env = envData.llx_env || {};

  state.captures = caps;

  const errorsCount = cons.filter((c) => c.level === "error" || c.level === "warn").length;
  const project = state.projects.find((p) => p.id === session.projectId);

  reportSummary.innerHTML = `
    <div><strong>Session&nbsp;:</strong> ${session.id.slice(0, 8)}…</div>
    <div><strong>Projet&nbsp;:</strong> ${project ? project.name : "—"}</div>
    <div><strong>URL&nbsp;:</strong> ${env.url || session.url || "—"}</div>
    <div><strong>Durée&nbsp;:</strong> ${formatDuration(session.startedAt, session.endedAt)}</div>
    <div><strong>Captures&nbsp;:</strong> ${caps.length} &bull; <strong>Erreurs JS&nbsp;:</strong> ${errorsCount} &bull; <strong>Ressources&nbsp;:</strong> ${net.length}</div>
  `;

  reportTitle.value = `Inspection ${env.url || session.url || "site"} — ${new Date().toLocaleDateString("fr-FR")}`;
  renderReportCaptures(caps);
  btnSendTicket.disabled = false;
}

function formatDuration(start, end) {
  if (!start) return "—";
  const s = Math.floor((new Date(end || Date.now()) - new Date(start)) / 1000);
  if (s < 0) return "—";
  const h = String(Math.floor(s / 3600)).padStart(2, "0");
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const sec = String(s % 60).padStart(2, "0");
  return `${h}:${m}:${sec}`;
}

function renderReportCaptures(caps) {
  reportCaptures.innerHTML = '<div class="list-header">Captures de la session</div>';
  for (const c of caps) {
    const el = document.createElement("div");
    el.className = "capture-item";
    el.innerHTML = `
      <img src="${escapeHtml(c.dataUrl || "../assets/icons/icon128.png")}" alt="capture" />
      <div class="capture-meta">
        <div>${escapeHtml(c.title || c.url || "Capture")}</div>
        <div class="time">${new Date(c.timestamp).toLocaleString("fr-FR")} ${c.redacted ? "· masqué" : ""}</div>
      </div>
      <button class="btn-link" data-id="${c.id}">Supprimer</button>
    `;
    el.querySelector(".btn-link").addEventListener("click", () => removeCapture(c.id));
    reportCaptures.appendChild(el);
  }
}

async function removeCapture(id) {
  if (!confirm("Supprimer cette capture du rapport ?")) return;
  await Captures.delete(id);
  await prepareReportView(state.reportSessionId);
}

/* ---------- Exports ---------- */

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function buildReportPayload() {
  const session = state.reportSessionId ? Sessions.get(state.reportSessionId) : null;
  return {
    title: reportTitle.value.trim() || "Rapport d'inspection",
    severity: reportSeverity.value,
    description: reportDescription.value.trim(),
    steps: reportSteps.value.trim(),
  };
}

async function exportHtml() {
  if (!state.reportSessionId) {
    setMsg(reportMsg, "Aucune session à exporter.", "error");
    return;
  }
  const session = await Sessions.get(state.reportSessionId);
  const caps = await Captures.listForSession(state.reportSessionId);
  const cons = await ConsoleEntries.list({ limit: 200 });
  const net = await NetworkEntries.list({ limit: 200 });
  const envData = await new Promise((resolve) => chrome.storage.local.get(["llx_env"], resolve));
  const env = envData.llx_env || {};

  const imagesHtml = caps.map((c) => {
    if (!c.dataUrl) return "";
    return `
      <div style="margin-bottom:18px; page-break-inside:avoid;">
        <img src="${c.dataUrl}" style="max-width:100%; border:1px solid #ddd; border-radius:8px;" />
        <p style="font-size:12px; color:#666; margin-top:6px;">${escapeHtml(c.title || c.url || "")} — ${new Date(c.timestamp).toLocaleString("fr-FR")}${c.redacted ? " (masqué)" : ""}</p>
      </div>`;
  }).join("");

  const consoleHtml = cons.slice().reverse().map((e) => `<div style="font-size:11px; font-family:monospace; border-bottom:1px solid #eee; padding:4px 0;"><strong>[${e.level}]</strong> ${escapeHtml(e.message || "")} <span style="color:#999;">— ${new Date(e.timestamp).toLocaleTimeString("fr-FR")}</span></div>`).join("");

  const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><title>Rapport LouxosCorporation Inspector</title>
<style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#1f2937;line-height:1.5;padding:24px;max-width:900px;margin:auto}h1{font-size:20px;border-bottom:2px solid #4338ca;padding-bottom:8px}table{border-collapse:collapse;width:100%;font-size:12px;margin:12px 0}th,td{border:1px solid #e5e7eb;padding:6px;text-align:left}th{background:#f3f4f6} .meta{font-size:13px;color:#6b7280;margin-bottom:16px} .tag{display:inline-block;background:#eef2ff;color:#4338ca;padding:2px 8px;border-radius:10px;font-size:11px;margin-right:6px}</style></head>
<body>
<h1>LouxosCorporation Inspector — Rapport de diagnostic</h1>
<div class="meta">
  <span class="tag">Rapport</span>
  <span class="tag">${escapeHtml(reportSeverity.value)}</span>
  <div><strong>Session&nbsp;:</strong> ${escapeHtml(session.id)}</div>
  <div><strong>Projet&nbsp;:</strong> ${escapeHtml(session.projectId || "—")}</div>
  <div><strong>URL&nbsp;:</strong> ${escapeHtml(env.url || session.url || "—")}</div>
  <div><strong>Titre page&nbsp;:</strong> ${escapeHtml(env.title || session.title || "—")}</div>
  <div><strong>Navigateur&nbsp;:</strong> ${escapeHtml(env.userAgent || "—")}</div>
  <div><strong>Résolution&nbsp;:</strong> ${env.screen ? env.screen.width + "×" + env.screen.height : "—"}</div>
  <div><strong>Fuseau horaire&nbsp;:</strong> ${escapeHtml(env.timezone || "—")}</div>
  <div><strong>Généré le&nbsp;:</strong> ${new Date().toLocaleString("fr-FR")}</div>
</div>
<h2>Contenu saisi</h2>
<p>${escapeHtml(reportDescription.value || "(aucune description)")}</p>
<h3>Étapes de reproduction</h3>
<p>${escapeHtml(reportSteps.value || "(aucune étape saisie)")}</p>
<h2>Environnement technique</h2>
<table>
<tr><th>Propriété</th><th>Valeur</th></tr>
<tr><td>URL</td><td>${escapeHtml(env.url || "—")}</td></tr>
<tr><td>Titre</td><td>${escapeHtml(env.title || "—")}</td></tr>
<tr><td>User-Agent</td><td>${escapeHtml(env.userAgent || "—")}</td></tr>
<tr><td>Plateforme</td><td>${escapeHtml(env.platform || "—")}</td></tr>
<tr><td>Langue</td><td>${escapeHtml(env.language || "—")}</td></tr>
<tr><td>Fuseau horaire</td><td>${escapeHtml(env.timezone || "—")}</td></tr>
<tr><td>Écran</td><td>${env.screen ? env.screen.width + " × " + env.screen.height : "—"}</td></tr>
<tr><td>Fenêtre</td><td>${env.window ? env.window.width + " × " + env.window.height : "—"}</td></tr>
<tr><td>Cookies</td><td>${env.cookiesEnabled ? "Oui" : "Non"}</td></tr>
<tr><td>Do Not Track</td><td>${env.doNotTrack === "1" || env.doNotTrack === "yes" ? "Oui" : "Non"}</td></tr>
</table>
<h2>Console JavaScript (${cons.length} entrées)</h2>
<div>${consoleHtml || "<p>Aucune entrée console collectée.</p>"}</div>
<h2>Réseau (${net.length} ressources)</h2>
<table>
<tr><th>Heure</th><th>Type</th><th>URL</th><th>Durée</th><th>Taille</th></tr>
${net.slice().reverse().map((e) => `<tr><td>${new Date(e.timestamp).toLocaleTimeString("fr-FR")}</td><td>${escapeHtml(e.type || "—")}</td><td>${escapeHtml(e.url || "—")}</td><td>${e.duration} ms</td><td>${e.size} o</td></tr>`).join("")}
</table>
<h2>Captures (${caps.length})</h2>
${imagesHtml || "<p>Aucune capture.</p>"}
<p style="margin-top:24px;font-size:11px;color:#9ca3af;">Généré par LouxosCorporation Inspector — local-first, aucune donnée transmise automatiquement.</p>
</body></html>`;

  downloadBlob(new Blob([html], { type: "text/html" }), `rapport-inspector-${new Date().toISOString().slice(0, 16).replace(/:/g, "-")}.html`);
  setMsg(reportMsg, "Export HTML téléchargé.", "success");
}

async function exportJson() {
  if (!state.reportSessionId) {
    setMsg(reportMsg, "Aucune session à exporter.", "error");
    return;
  }
  const session = await Sessions.get(state.reportSessionId);
  const caps = await Captures.listForSession(state.reportSessionId);
  const cons = await ConsoleEntries.list({ limit: 500 });
  const net = await NetworkEntries.list({ limit: 500 });
  const evts = await Events.listForSession(state.reportSessionId, { limit: 500 });
  const envData = await new Promise((resolve) => chrome.storage.local.get(["llx_env"], resolve));

  const payload = {
    report: {
      id: crypto.randomUUID(),
      title: reportTitle.value.trim() || "Rapport d'inspection",
      severity: reportSeverity.value,
      description: reportDescription.value.trim(),
      steps: reportSteps.value.trim(),
      createdAt: new Date().toISOString(),
    },
    session,
    environment: envData.llx_env || null,
    captures: caps.map((c) => ({
      id: c.id, type: c.type, url: c.url, title: c.title,
      timestamp: c.timestamp, redacted: c.redacted, meta: c.meta,
      // dataUrl inclus (base64 PNG) — fichier autonome
      dataUrl: c.dataUrl || null,
    })),
    console: cons,
    network: net,
    events: evts,
  };

  downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), `rapport-inspector-${new Date().toISOString().slice(0, 16).replace(/:/g, "-")}.json`);
  setMsg(reportMsg, "Export JSON téléchargé.", "success");
}

async function sendTicket() {
  if (!state.reportSessionId) {
    setMsg(reportMsg, "Aucune session associée.", "error");
    return;
  }
  if (!state.authenticated) {
    setMsg(reportMsg, "Non connecté à LouxosLab.", "error");
    return;
  }
  const session = await Sessions.get(state.reportSessionId);
  const projectId = session ? session.projectId : projectSelect.value;
  if (!projectId) {
    setMsg(reportMsg, "Aucun projet associé à la session.", "error");
    return;
  }

  const session = await Sessions.get(state.reportSessionId);
  const caps = await Captures.listForSession(state.reportSessionId);
  const cons = await ConsoleEntries.list({ limit: 100 });
  const net = await NetworkEntries.list({ limit: 100 });
  const envData = await new Promise((resolve) => chrome.storage.local.get(["llx_env"], resolve));
  const env = envData.llx_env || {};

  const errors = cons.filter((c) => c.level === "error" || c.level === "warn");
  const failedNet = net.filter((e) => e.size === 0 && !e.url);

  const description = [
    reportDescription.value ? `Description utilisateur :\n${reportDescription.value}\n` : "",
    `Étapes de reproduction :\n${reportSteps.value || "(aucune)"}\n`,
    `--- Données techniques (collectées par LouxosCorporation Inspector) ---`,
    `Session : ${session.id}`,
    `Projet : ${projectId}`,
    `URL : ${env.url || session.url}`,
    `Page : ${env.title || session.title}`,
    `Durée : ${formatDuration(session.startedAt, session.endedAt)}`,
    `Navigateur : ${env.userAgent}`,
    `Écran : ${env.screen ? env.screen.width + "x" + env.screen.height : "—"}`,
    `Erreurs console : ${errors.length}`,
    `Ressources collectées : ${net.length}`,
    `Captures : ${caps.length}`,
    "",
    "Détail des erreurs :",
    ...errors.slice(0, 20).map((e) => `- [${e.level}] ${e.message} (${new Date(e.timestamp).toLocaleTimeString("fr-FR")})`),
    "",
    "Détail réseau :",
    ...net.slice(0, 30).map((e) => `- ${e.type} ${e.url} (${e.duration} ms, ${e.size} o)`),
    "",
    "Les captures et le rapport complet sont disponibles en export local (HTML/JSON).",
  ].join("\n");

  const ticket = {
    title: reportTitle.value.trim() || `Inspection — ${env.url || session.url}`,
    description: description.slice(0, 8000).join("\n"),
    siteId: projectId,
    type: "bug",
    priority: reportSeverity.value === "critical" || reportSeverity.value === "high" ? "high" : "normal",
    tags: ["louxoscorporation-inspector", "diagnostic"],
  };

  btnSendTicket.disabled = true;
  btnSendTicket.textContent = "Envoi…";
  try {
    const res = await sendMessage({ type: "api:createTicket", ticket, idempotencyKey: `inspector-${state.reportSessionId}` });
    if (res.ok) {
      await Reports.add({
        sessionId: state.reportSessionId,
        title: reportTitle.value.trim(),
        url: env.url || session.url,
        createdAt: new Date().toISOString(),
        payload: { ticket: res.ticket },
        sentToLouxosLab: true,
      });
      setMsg(reportMsg, `Ticket créé : ${res.ticket.key || res.ticket.id}`, "success");
      btnSendTicket.disabled = true;
    } else {
      setMsg(reportMsg, res.error || "Échec de l'envoi.", "error");
    }
  } catch (err) {
    setMsg(reportMsg, err.message || "Erreur d'envoi.", "error");
  } finally {
    btnSendTicket.disabled = false;
    btnSendTicket.textContent = "Envoyer à LouxosLab (ticket)";
  }
}

btnExportHtml.addEventListener("click", exportHtml);
btnExportJson.addEventListener("click", exportJson);
btnSendTicket.addEventListener("click", sendTicket);
btnReportCancel.addEventListener("click", () => show("home"));

/* ---------- Historique ---------- */

async function loadHistory() {
  historyList.innerHTML = "Chargement…";
  try {
    const reports = await Reports.list();
    historyList.innerHTML = "";
    if (reports.length === 0) {
      historyList.innerHTML = "<p style='font-size:12px;color:#6b7280'>Aucun rapport enregistré localement.</p>";
      return;
    }
    for (const r of reports) {
      const el = document.createElement("div");
      el.className = "history-item";
      const sent = r.sentToLouxosLab ? " · envoyé à LouxosLab" : "";
      el.innerHTML = `
        <div class="h-meta">
          <div><strong>${escapeHtml(r.title || "Rapport")}</strong>${sent}</div>
          <div class="h-time">${new Date(r.createdAt || r.createdAt).toLocaleString("fr-FR")} &bull; ${r.url || "—"}</div>
        </div>
        <div class="history-actions">
          <button class="btn-link" data-id="${r.id}" data-action="export-json">JSON</button>
          <button class="btn-link" data-id="${r.id}" data-action="delete">Supprimer</button>
        </div>
      `;
      el.querySelectorAll(".btn-link").forEach((b) => {
        b.addEventListener("click", async () => {
          const id = b.dataset.id;
          const action = b.dataset.action;
          if (action === "export-json") {
            const rep = await Reports.get(id);
            if (rep && rep.payload) {
              downloadBlob(new Blob([JSON.stringify(rep.payload, null, 2)], { type: "application/json" }), `rapport-${id.slice(0, 8)}.json`);
            } else {
              setMsg(historyMsg, "Aucune donnée exportable pour ce rapport.", "error");
            }
          } else if (action === "delete") {
            if (confirm("Supprimer ce rapport localement ? Cette action est irréversible.")) {
              await Reports.delete(id);
              await loadHistory();
            }
          }
        });
      });
      historyList.appendChild(el);
    }
  } catch (err) {
    historyList.innerHTML = "";
    setMsg(historyMsg, err.message || "Erreur de chargement.", "error");
  }
}

btnHistoryRefresh.addEventListener("click", loadHistory);
btnHistoryClear.addEventListener("click", async () => {
  if (!confirm("Supprimer tous les rapports, sessions et captures locaux ? Irréversible.")) return;
  try {
    await LocalDB.reset();
    state.session = null;
    stopTimer();
    await chrome.storage.local.set({ llx_current_session: null });
    show("home");
    setMsg(settingsMsg, "Toutes les données locales ont été supprimées.", "success");
    loadHistory();
  } catch (err) {
    setMsg(settingsMsg, err.message || "Erreur de suppression.", "error");
  }
});

/* ---------- Paramètres rapides ---------- */

async function loadSettingsView() {
  const data = await new Promise((resolve) => chrome.storage.local.get([
    "collectConsole", "collectNetwork", "collectInteractions", "detectPii", "autoBlurPii"
  ], resolve));
  setConsole.checked = data.collectConsole !== false;
  setNetwork.checked = data.collectNetwork !== false;
  setInteractions.checked = data.collectInteractions !== false;
  setPii.checked = data.detectPii !== false;
  setPiiBlur.checked = data.autoBlurPii === true;
}

btnSettingsSave.addEventListener("click", async () => {
  const settings = {
    collectConsole: setConsole.checked,
    collectNetwork: setNetwork.checked,
    collectInteractions: setInteractions.checked,
    detectPii: setPii.checked,
    autoBlurPii: setPiiBlur.checked,
  };
  try {
    const res = await sendMessage({ type: "settings:set", settings });
    if (res.ok) {
      setMsg(settingsMsg, "Préférences enregistrées localement.", "success");
    } else {
      setMsg(settingsMsg, res.error || "Erreur.", "error");
    }
  } catch (err) {
    setMsg(settingsMsg, err.message || "Erreur.", "error");
  }
});

/* ---------- Onglet actif (métadonnées session) ---------- */

async function refreshCurrentTab() {
  try {
    state.currentTab = await getActiveTab();
  } catch (_) {}
}

async function refreshSessionState() {
  try {
    const res = await sendMessage({ type: "sessions:current" });
    if (res.ok && res.session) {
      state.session = res.session;
      state.sessionStartTime = res.session.startedAtMs;
      await chrome.storage.local.set({ llx_current_session: res.session.id });
      const project = state.projects.find((p) => p.id === res.session.projectId);
      show("session");
      sessionMeta.textContent = `${project ? project.name : res.session.projectId} &bull; session reprise`;
      startTimer();
      const away = res.session.status === "away";
      btnPauseSession.style.display = away ? "none" : "inline-block";
      btnResumeSession.style.display = away ? "inline-block" : "none";
      statusBadge.textContent = away ? "En pause" : "Actif";
      await loadSessionStats(res.session.id);
    }
  } catch (_) {
    // pas de session active ou pas encore configuré : on reste sur l'accueil
  }
}

/* ---------- Démarrage ---------- */

async function init() {
  await loadAuth();
  await refreshCurrentTab();
  await refreshSessionState();

  // Clic sur les liens internes
  document.querySelectorAll("a[data-view], #footer-docs, #link-integration").forEach((a) => {
    a.addEventListener("click", (e) => {
      const target = a.dataset.view;
      if (target) {
        e.preventDefault();
        show(target);
      } else if (a.id === "footer-docs" || a.id === "link-integration") {
        e.preventDefault();
        chrome.tabs.create({ url: chrome.runtime.getURL("LOUXOSLAB_INTEGRATION.md") });
      }
    });
  });

  // Navigation principale
  navBtns.home.addEventListener("click", () => show("home"));
  navBtns.history.addEventListener("click", async () => { show("history"); await loadHistory(); });
  navBtns.settings.addEventListener("click", async () => { show("settings"); await loadSettingsView(); });

  btnQuickCapture.addEventListener("click", async () => {
    // Capture rapide hors session : capture l'onglet et prépare un rapport autonome
    try {
      const tab = await getActiveTab();
      const dataUrl = await new Promise((resolve, reject) => {
        chrome.tabs.captureVisibleTab({ format: "png" }, (url) => {
          if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
          else resolve(url);
        });
      });
      const capture = await Captures.add({ sessionId: null, type: "tab", url: tab.url, title: tab.title, dataUrl, meta: { quick: true } });
      await chrome.tabs.create({ url: chrome.runtime.getURL(`editor/editor.html?id=${capture.id}&quick=1`) });
      setMsg(sessionMsg, "Capture rapide ouverte dans l'éditeur.", "success");
    } catch (err) {
      setMsg(sessionMsg, err.message || "Échec de la capture rapide.", "error");
    }
  });

  show("home");
}

init();
