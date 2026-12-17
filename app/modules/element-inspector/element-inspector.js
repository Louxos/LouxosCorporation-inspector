/**
 * LouxosCorporation Extensions — Module 3 : Element Inspector.
 *
 * Sélectionne un élément d'une page active et affiche ses propriétés DOM/CSS.
 */

const STORAGE_KEY = "ei_selected_element";

let btnActivate, btnRefresh, btnCopy;
let eiStatus, eiDot, eiStatusText;
let selectedCard, eiTag;
let propertiesContainer, domTree;
let msgEl;

let currentTab = null;
let pollInterval = null;

/* ---------- HTML ---------- */

export const ElementInspectorModule = {
  async init(bodyEl, contentEl) {
    bodyEl.innerHTML = this.getHTML();
    this.bindElements(bodyEl);
    this.bindEvents();
    await this.loadCurrentTab();
    this.startPolling();
  },

  getHTML() {
    return `
      <div class="ei-toolbar">
        <span style="font-size: 11.5px; color: var(--muted); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em;">Inspecteur d'éléments</span>
      </div>

      <div class="ei-status" id="ei-status">
        <div class="ei-dot inactive" id="ei-dot"></div>
        <span id="ei-status-text">Sélection désactivée</span>
      </div>

      <div class="ei-selected-card" id="ei-selected-card" style="display: none;">
        <div class="ei-selected-header">
          <div class="ei-selected-tag" id="ei-tag"></div>
          <button class="ei-prop-btn" id="btn-copy-selector">Copier le sélecteur</button>
          <button class="ei-prop-btn btn-danger" id="btn-clear-effacer">Effacer</button>
        </div>

        <div class="ei-section">
          <div class="ei-section-title">Dimensions &amp; position</div>
          <div id="ei-dimensions"></div>
        </div>

        <div class="ei-section">
          <div class="ei-section-title">Styles calculés (CSS)</div>
          <div id="ei-styles"></div>
        </div>

        <div class="ei-section">
          <div class="ei-section-title">Attributs</div>
          <div id="ei-attributes"></div>
        </div>

        <div class="ei-section">
          <div class="ei-section-title">Hiérarchie DOM</div>
          <div class="ei-dom-tree" id="ei-dom-tree"></div>
        </div>
      </div>

      <div class="actions">
        <button class="btn btn-primary" id="btn-activate">Activer la sélection sur la page</button>
        <button class="btn" id="btn-refresh">Actualiser</button>
      </div>

      <div id="msg" class="msg"></div>

      <div class="empty-ei" id="ei-empty">
        <div class="empty-icon">🔍</div>
        <h3>Aucun élément sélectionné</h3>
        <p>Cliquez sur "Activer la sélection sur la page", puis cliquez sur un élément de la page active pour l'inspecter.</p>
      </div>
    `;
  },

  bindElements(el) {
    btnActivate = el.querySelector("#btn-activate");
    btnRefresh = el.querySelector("#btn-refresh");
    btnCopy = el.querySelector("#btn-copy-selector");
    eiStatus = el.querySelector("#ei-status");
    eiDot = el.querySelector("#ei-dot");
    eiStatusText = el.querySelector("#ei-status-text");
    selectedCard = el.querySelector("#ei-selected-card");
    eiTag = el.querySelector("#ei-tag");
    propertiesContainer = el.querySelector("#ei-styles");
    domTree = el.querySelector("#ei-dom-tree");
    msgEl = el.querySelector("#msg");
  },

  bindEvents() {
    btnActivate.addEventListener("click", () => this.activateSelection());
    btnRefresh.addEventListener("click", () => this.refresh());
    btnCopy.addEventListener("click", () => this.copySelector());
    document.getElementById("btn-clear-effacer").addEventListener("click", () => this.clear());

    // Réagir aux changements de stockage (sélection depuis la page)
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes[STORAGE_KEY]) {
        this.renderElement(changes[STORAGE_KEY].newValue);
      }
    });
  },

  /* ---------- Cycle de vie ---------- */

  async loadCurrentTab() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      currentTab = tab;
    } catch (err) {
      console.warn("[ElementInspector] Impossible de lire l'onglet", err);
    }
  },

  startPolling() {
    // Interroge le stockage toutes les 800 ms pour détecter une sélection
    pollInterval = setInterval(async () => {
      try {
        const data = await chrome.storage.local.get([STORAGE_KEY]);
        if (data[STORAGE_KEY]) {
          this.renderElement(data[STORAGE_KEY]);
        }
      } catch (_) {}
    }, 800);
  },

  stopPolling() {
    if (pollInterval) clearInterval(pollInterval);
  },

  async refresh() {
    await this.loadCurrentTab();
    const data = await chrome.storage.local.get([STORAGE_KEY]);
    if (data[STORAGE_KEY]) this.renderElement(data[STORAGE_KEY]);
    this.toast("Actualisé.");
  },

  /* ---------- Activation ---------- */

  async activateSelection() {
    if (!currentTab) {
      this.toast("Aucun onglet actif.", { type: "error" });
      return;
    }
    try {
      const res = await chrome.tabs.sendMessage(currentTab.id, { type: "ei:toggle", active: true });
      this.setActiveState(true);
      this.toast("Mode sélection activé. Cliquez sur un élément de la page.");
    } catch (err) {
      // Si l'onglet ne permet pas les scripts (ex. page chrome://), on affiche une aide
      this.toast("Impossible d'activer sur cette page (" + (err.message || String(err)) + ").", { type: "error" });
    }
  },

  setActiveState(active) {
    if (eiDot) {
      eiDot.className = "ei-dot" + (active ? "" : " inactive");
    }
    if (eiStatusText) eiStatusText.textContent = active ? "Sélection active sur la page" : "Sélection désactivée";
    if (eiStatus) eiStatus.style.borderColor = active ? "var(--primary)" : "var(--border)";
  },

  /* ---------- Rendu ---------- */

  renderElement(info) {
    if (!info) return;
    const card = selectedCard;
    const empty = document.getElementById("ei-empty");
    card.style.display = "block";
    empty.style.display = "none";

    eiTag.textContent = `<${info.tag}${info.id ? "#" + info.id : ""}${info.classes.length ? "." + info.classes.join(".") : ""}>`;

    // Dimensions
    const d = info.dimensions || {};
    document.getElementById("ei-dimensions").innerHTML = `
      <div class="ei-property"><span class="prop-name">Largeur</span><span class="prop-value">${d.width} px</span></div>
      <div class="ei-property"><span class="prop-name">Hauteur</span><span class="prop-value">${d.height} px</span></div>
      <div class="ei-property"><span class="prop-name">Position X</span><span class="prop-value">${d.x} px</span></div>
      <div class="ei-property"><span class="prop-name">Position Y</span><span class="prop-value">${d.y} px</span></div>
    `;

    // Styles
    const s = info.styles || {};
    document.getElementById("ei-styles").innerHTML = `
      <div class="ei-property"><span class="prop-name">Couleur texte</span><span class="prop-value">${s.color}</span></div>
      <div class="ei-property"><span class="prop-name">Fond</span><span class="prop-value">${s.backgroundColor}</span></div>
      <div class="ei-property"><span class="prop-name">Bordure</span><span class="prop-value">${s.borderColor}</span></div>
      <div class="ei-property"><span class="prop-name">Police</span><span class="prop-value">${s.fontFamily}</span></div>
      <div class="ei-property"><span class="prop-name">Taille</span><span class="prop-value">${s.fontSize}</span></div>
      <div class="ei-property"><span class="prop-name">Graisse</span><span class="prop-value">${s.fontWeight}</span></div>
      <div class="ei-property"><span class="prop-name">Hauteur de ligne</span><span class="prop-value">${s.lineHeight}</span></div>
      <div class="ei-property"><span class="prop-name">Display</span><span class="prop-value">${s.display}</span></div>
      <div class="ei-property"><span class="prop-name">Position</span><span class="prop-value">${s.position}</span></div>
      <div class="ei-property"><span class="prop-name">Z-index</span><span class="prop-value">${s.zIndex}</span></div>
      <div class="ei-property"><span class="prop-name">Overflow</span><span class="prop-value">${s.overflow}</span></div>
    `;

    // Attributs
    const attrs = info.attributes || [];
    if (attrs.length === 0) {
      document.getElementById("ei-attributes").innerHTML = "<div style='font-size:12px;color:var(--muted)'>Aucun attribut</div>";
    } else {
      document.getElementById("ei-attributes").innerHTML = attrs.map((a) => `
        <div class="ei-property">
          <span class="prop-name">${escapeHtml(a.name)}</span>
          <span class="prop-value">${escapeHtml(a.value)}</span>
        </div>
      `).join("");
    }

    // Hiérarchie DOM simplifiée
    domTree.innerHTML = `
      <div class="ei-dom-node active">&lt;${escapeHtml(info.tag)}&gt;</div>
      ${info.attributes.map((a) => `<div class="ei-dom-node" style="padding-left: 20px;">${escapeHtml(a.name)}="${escapeHtml(a.value)}"</div>`).join("")}
    `;

    this.toast("Élément inspecté : <" + info.tag + ">");
  },

  clear() {
    chrome.storage.local.remove([STORAGE_KEY]);
    const card = selectedCard;
    const empty = document.getElementById("ei-empty");
    card.style.display = "none";
    empty.style.display = "flex";
    this.setActiveState(false);
  },

  async copySelector() {
    const tag = eiTag.textContent;
    await navigator.clipboard.writeText(tag);
    this.toast("Sélecteur copié.");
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
