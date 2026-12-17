/**
 * LouxosCorporation Extensions — Module 5 : Storage Manager.
 *
 * Inspecte le LocalStorage et SessionStorage de l'onglet actif via le content script.
 */

let currentTab = null;
let storageType = "local"; // local | session
let storageData = {};
let searchQuery = "";

let typeTabs, searchEl, tableBody, statsEl, msgEl, emptyEl, actionsEl;

/* ---------- HTML ---------- */

export const StorageModule = {
  async init(bodyEl, contentEl) {
    bodyEl.innerHTML = this.getHTML();
    this.bindElements(bodyEl);
    this.bindEvents();
    window.app.storage.setInstance(this);
    await this.loadCurrentTab();
    this.refresh();
  },

  getHTML() {
    return `
      <div class="storage-toolbar">
        <span style="font-size: 11.5px; color: var(--muted); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em;">Gestionnaire de stockage</div>
      </div>

      <div class="storage-tabs">
        <button class="storage-tab active" data-type="local">LocalStorage</button>
        <button class="storage-tab" data-type="session">SessionStorage</button>
      </div>

      <input type="text" class="storage-search" id="storage-search" placeholder="Rechercher une clé…" />

      <div class="storage-stats" id="storage-stats">
        <!-- rempli par JS -->
      </div>

      <div class="storage-table-wrap">
        <table class="storage-table">
          <thead>
            <tr>
              <th>Clé</th>
              <th>Valeur</th>
              <th>Taille</th>
            </tr>
          </thead>
          <tbody id="storage-body"></tbody>
        </table>
      </div>

      <div class="storage-actions" id="storage-actions">
        <!-- rempli par JS -->
      </div>

      <div id="msg" class="msg"></div>

      <div class="storage-empty" id="storage-empty">
        <div class="empty-icon">💾</div>
        <h3>Aucune donnée de stockage</h3>
        <p>Sélectionnez un onglet pour inspecter son stockage.</p>
      </div>

      <div class="storage-note" id="storage-note">
        Les données sont lues depuis l'onglet actif. Aucune donnée n'est stockée par l'extension.
      </div>
    `;
  },

  bindElements(el) {
    typeTabs = el.querySelectorAll(".storage-tab");
    searchEl = el.querySelector("#storage-search");
    tableBody = el.querySelector("#storage-body");
    statsEl = el.querySelector("#storage-stats");
    msgEl = el.querySelector("#msg");
    emptyEl = el.querySelector("#storage-empty");
    actionsEl = el.querySelector("#storage-actions");
  },

  bindEvents() {
    typeTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        typeTabs.forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        storageType = tab.dataset.type;
        this.render();
      });
    });
    searchEl.addEventListener("input", (e) => {
      searchQuery = e.target.value.toLowerCase();
      this.render();
    });
  },

  /* ---------- Cycle ---------- */

  async loadCurrentTab() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      currentTab = tab;
    } catch (err) {
      console.warn("[Storage] Impossible de lire l'onglet", err);
    }
  },

  async refresh() {
    if (!currentTab) {
      this.toast("Aucun onglet actif.", { type: "error" });
      return;
    }
    try {
      const res = await chrome.tabs.sendMessage(currentTab.id, { type: "storage:get" });
      if (res.ok) {
        storageData = res.storage || {};
        this.render();
      } else {
        throw new Error(res.error || "Réponse invalide");
      }
    } catch (err) {
      this.toast("Impossible de lire le stockage : " + (err.message || String(err)), { type: "error" });
    }
  },

  /* ---------- Rendu ---------- */

  render() {
    if (!tableBody) return;

    let items = Object.entries(storageData);
    const q = searchQuery;
    if (q) {
      items = items.filter(([k, v]) =>
        k.toLowerCase().includes(q) || String(v).toLowerCase().includes(q)
      );
    }

    // Stats
    statsEl.innerHTML = `
      <div><span class="stat-value">${items.length}</span> entrée(s)</div>
      <div><span class="stat-value">${this.totalSize()}</span> o estimés</div>
    `;

    if (items.length === 0) {
      tableBody.innerHTML = "";
      emptyEl.style.display = "flex";
      actionsEl.innerHTML = `<button class="btn btn-primary" id="btn-refresh-storage">Actualiser</button>`;
      document.getElementById("btn-refresh-storage").addEventListener("click", () => this.refresh());
      return;
    }
    emptyEl.style.display = "none";

    tableBody.innerHTML = items.map(([key, value]) => {
      const size = new TextEncoder().encode(String(value)).length;
      return `
        <tr>
          <td class="storage-key" title="${escapeHtml(key)}">${escapeHtml(key)}</td>
          <td class="storage-value" title="${escapeHtml(String(value))}">${escapeHtml(String(value).slice(0, 120))}${String(value).length > 120 ? "…" : ""}</td>
          <td class="storage-key">${size}</td>
        </tr>
      `;
    }).join("");

    actionsEl.innerHTML = `<button class="btn btn-primary" id="btn-refresh-storage">Actualiser</button>`;
    document.getElementById("btn-refresh-storage").addEventListener("click", () => this.refresh());
  },

  totalSize() {
    let total = 0;
    for (const [k, v] of Object.entries(storageData)) {
      total += new TextEncoder().encode(k + v).length;
    }
    return total;
  },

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

let storageInstance = null;
window.app = window.app || {};
window.app.storage = {
  setInstance: (inst) => { storageInstance = inst; },
  refresh: () => { if (storageInstance) storageInstance.refresh(); },
};
