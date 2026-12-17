/**
 * LouxosCorporation Extensions — Module 4 : Network Monitor.
 *
 * Affiche les ressources réseau collectées par le content script (Performance API).
 * Stocke en local via IndexedDB et affiche avec filtres, recherche, tri.
 */

import { NetworkEntries } from "../../../storage/db.js";

let entries = [];
let searchQuery = "";
let statusFilter = "all";
let sortField = "timestamp";
let sortDesc = true;

let searchEl, filterEl, tableBody, statsEl, msgEl, emptyEl;

/* ---------- HTML ---------- */

export const NetworkModule = {
  async init(bodyEl, contentEl) {
    bodyEl.innerHTML = this.getHTML();
    this.bindElements(bodyEl);
    this.bindEvents();
    await this.loadData();
    this.render();
    window.app.network.setInstance(this);
  },

  getHTML() {
    return `
      <div class="network-toolbar">
        <span style="font-size: 11.5px; color: var(--muted); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em;">Ressources réseau</span>
        <input type="text" class="network-search" id="network-search" placeholder="Rechercher une URL…" />
        <select class="network-filter" id="network-filter">
          <option value="all">Tous les statuts</option>
          <option value="ok">2xx — Succès</option>
          <option value="redirect">3xx — Redirection</option>
          <option value="error">4xx/5xx — Erreur</option>
          <option value="other">Autre / inconnu</option>
        </select>
      </div>

      <div class="network-stats" id="network-stats">
        <!-- rempli par JS -->
      </div>

      <div class="network-table-wrap">
        <table class="network-table">
          <thead>
            <tr>
              <th onclick="app.network.sort('timestamp')">Heure</th>
              <th onclick="app.network.sort('type')">Type</th>
              <th onclick="app.network.sort('url')">URL</th>
              <th onclick="app.network.sort('status')">Statut</th>
              <th onclick="app.network.sort('duration')">Durée</th>
              <th onclick="app.network.sort('size')">Taille</th>
              <th onclick="app.network.sort('domain')">Domaine</th>
            </tr>
          </thead>
          <tbody id="network-body"></tbody>
        </table>
      </div>

      <div id="msg" class="msg"></div>
      <div class="network-empty" id="network-empty">
        <div class="empty-icon">🌐</div>
        <h3>Aucune ressource collectée</h3>
        <p>Naviguez sur des pages web pour collecter les ressources réseau (Performance API).</p>
      </div>
    `;
  },

  bindElements(el) {
    searchEl = el.querySelector("#network-search");
    filterEl = el.querySelector("#network-filter");
    tableBody = el.querySelector("#network-body");
    statsEl = el.querySelector("#network-stats");
    msgEl = el.querySelector("#msg");
    emptyEl = el.querySelector("#network-empty");
  },

  bindEvents() {
    searchEl.addEventListener("input", (e) => {
      searchQuery = e.target.value.toLowerCase();
      this.render();
    });
    filterEl.addEventListener("change", (e) => {
      statusFilter = e.target.value;
      this.render();
    });
  },

  /* ---------- Données ---------- */

  async loadData() {
    try {
      entries = await NetworkEntries.list({ limit: 500 });
    } catch (err) {
      entries = [];
      this.toast("Erreur de lecture réseau : " + err.message, { type: "error" });
    }
  },

  async refresh() {
    await this.loadData();
    this.render();
    this.toast("Données réseau actualisées.");
  },

  /* ---------- Tri ---------- */

  sort(field) {
    if (sortField === field) {
      sortDesc = !sortDesc;
    } else {
      sortField = field;
      sortDesc = true;
    }
    this.render();
  },

  /* ---------- Rendu ---------- */

  render() {
    if (!tableBody) return;

    const now = Date.now();
    let filtered = entries.filter((e) => {
      const q = searchQuery;
      if (q && !((e.url || "").toLowerCase().includes(q) || (e.type || "").toLowerCase().includes(q))) {
        return false;
      }
      if (statusFilter === "ok") {
        const s = e.status;
        return s && s >= 200 && s < 300;
      }
      if (statusFilter === "redirect") {
        const s = e.status;
        return s && s >= 300 && s < 400;
      }
      if (statusFilter === "error") {
        const s = e.status;
        return s && s >= 400;
      }
      if (statusFilter === "other") {
        return !e.status;
      }
      return true;
    });

    filtered.sort((a, b) => {
      let av = a[sortField], bv = b[sortField];
      if (sortField === "timestamp") {
        av = new Date(a.timestamp || 0).getTime();
        bv = new Date(b.timestamp || 0).getTime();
      }
      if (av < bv) return sortDesc ? 1 : -1;
      if (av > bv) return sortDesc ? -1 : 1;
      return 0;
    });

    // Stats
    const ok = entries.filter((e) => e.status && e.status >= 200 && e.status < 300).length;
    const err = entries.filter((e) => e.status && e.status >= 400).length;
    const red = entries.filter((e) => e.status && e.status >= 300 && e.status < 400).length;
    statsEl.innerHTML = `
      <div class="network-stat"><span class="stat-value">${entries.length}</span> ressources</div>
      <div class="network-stat"><span class="stat-value">${ok}</span> succès</div>
      <div class="network-stat"><span class="stat-value">${red}</span> redirections</div>
      <div class="network-stat"><span class="stat-value">${err}</span> erreurs</div>
    `;

    // Tableau
    if (filtered.length === 0) {
      tableBody.innerHTML = "";
      emptyEl.style.display = "flex";
      return;
    }
    emptyEl.style.display = "none";

    tableBody.innerHTML = filtered.map((e) => {
      const statusClass = e.status && e.status >= 200 && e.status < 300 ? "ok"
        : e.status && e.status >= 300 && e.status < 400 ? "redirect"
        : e.status && e.status >= 400 ? "error" : "other";
      const statusText = e.status || "—";
      const domain = (() => {
        try { return new URL(e.url || "").hostname; } catch (_) { return "—"; }
      })();
      const time = e.timestamp ? new Date(e.timestamp).toLocaleTimeString("fr-FR") : "—";
      const duration = e.duration !== undefined ? e.duration + " ms" : "—";
      const size = e.size !== undefined ? e.size + " o" : "—";

      return `
        <tr>
          <td class="network-time">${escapeHtml(time)}</td>
          <td><span class="network-type">${escapeHtml(e.type || "other")}</span></td>
          <td class="network-url" title="${escapeHtml(e.url || "")}">${escapeHtml(e.url || "")}</td>
          <td><span class="network-status ${statusClass}">${escapeHtml(statusText)}</span></td>
          <td class="network-time">${escapeHtml(duration)}</td>
          <td class="network-time">${escapeHtml(size)}</td>
          <td class="network-url">${escapeHtml(domain)}</td>
        </tr>
      `;
    }).join("");
  },

  /* ---------- Utils ---------- */

  toast(message, { type = "info", duration = 4000 } = {}) {
    if (window.app && window.app.toast) {
      window.app.toast(message, { type, duration });
    }
  },
};

function escapeHtml(text) {
  if (text == null) return "";
  const d = document.createElement("div");
  d.textContent = String(text);
  return d.innerHTML;
}

let networkInstance = null;

window.app = window.app || {};
window.app.network = {
  sort: (field) => {
    if (networkInstance) networkInstance.sort(field);
  },
  setInstance: (inst) => { networkInstance = inst; },
};
