/**
 * LouxosCorporation Extensions — Module 6 : Design Extractor.
 *
 * Extrait les couleurs et typographies de la page active via le content script.
 */

let currentTab = null;
let colors = [];
let fonts = [];
let searchQuery = "";

let searchEl, colorsContainer, fontsContainer, statsEl, msgEl, emptyEl;

/* ---------- HTML ---------- */

export const DesignExtractorModule = {
  async init(bodyEl, contentEl) {
    bodyEl.innerHTML = this.getHTML();
    this.bindElements(bodyEl);
    this.bindEvents();
    window.app.design.setInstance(this);
    await this.loadCurrentTab();
    this.refresh();
  },

  getHTML() {
    return `
      <div class="design-toolbar">
        <span style="font-size: 11.5px; color: var(--muted); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em;">Design Extractor</span>
      </div>

      <input type="text" class="design-search" id="design-search" placeholder="Rechercher couleur ou police…" />

      <div class="design-stats" id="design-stats">
        <!-- rempli par JS -->
      </div>

      <div style="display: flex; gap: 16px;">
        <div style="flex: 1;">
          <div class="design-colors" id="design-colors"></div>
        </div>
        <div style="flex: 1;">
          <div class="design-fonts" id="design-fonts"></div>
        </div>
      </div>

      <div class="design-actions">
        <button class="btn btn-primary" id="btn-refresh-design">Actualiser</button>
      </div>

      <div id="msg" class="msg"></div>

      <div class="design-empty" id="design-empty">
        <div class="empty-icon">🎨</div>
        <h3>Aucune donnée graphique</h3>
        <p>Sélectionnez un onglet et cliquez sur "Actualiser" pour extraire les couleurs et polices.</p>
      </div>
    `;
  },

  bindElements(el) {
    searchEl = el.querySelector("#design-search");
    colorsContainer = el.querySelector("#design-colors");
    fontsContainer = el.querySelector("#design-fonts");
    statsEl = el.querySelector("#design-stats");
    msgEl = el.querySelector("#msg");
    emptyEl = el.querySelector("#design-empty");
  },

  bindEvents() {
    searchEl.addEventListener("input", (e) => {
      searchQuery = e.target.value.toLowerCase();
      this.render();
    });
    document.getElementById("btn-refresh-design").addEventListener("click", () => this.refresh());
  },

  /* ---------- Cycle ---------- */

  async loadCurrentTab() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      currentTab = tab;
    } catch (err) {
      console.warn("[DesignExtractor] Impossible de lire l'onglet", err);
    }
  },

  async refresh() {
    if (!currentTab) {
      this.toast("Aucun onglet actif.", { type: "error" });
      return;
    }
    try {
      const res = await chrome.tabs.sendMessage(currentTab.id, { type: "design:get" });
      if (res.ok) {
        colors = res.colors || [];
        fonts = res.fonts || [];
        this.render();
      } else {
        throw new Error(res.error || "Réponse invalide");
      }
    } catch (err) {
      this.toast("Impossible d'extraire le design : " + (err.message || String(err)), { type: "error" });
    }
  },

  /* ---------- Rendu ---------- */

  render() {
    if (!colorsContainer) return;

    const q = searchQuery;
    const filteredColors = colors.filter((c) => !q || c.toLowerCase().includes(q));
    const filteredFonts = fonts.filter((f) => !q || f.toLowerCase().includes(q));

    statsEl.innerHTML = `
      <div><span class="stat-value">${colors.length}</span> couleur(s)</div>
      <div><span class="stat-value">${fonts.length}</span> police(s)</div>
    `;

    // Couleurs
    if (filteredColors.length === 0) {
      colorsContainer.innerHTML = "<div style='font-size:12px;color:var(--muted);padding:8px;'>Aucune couleur</div>";
    } else {
      colorsContainer.innerHTML = filteredColors.map((c) => {
        const rgba = this.parseColor(c);
        const swatchStyle = rgba ? `background: ${rgba};` : `background: ${c};`;
        return `
          <div class="color-chip" onclick="app.design.copyColor('${escapeHtml(c)}')">
            <div class="color-swatch" style="${swatchStyle}"></div>
            <div class="color-value" title="${escapeHtml(c)}">${escapeHtml(c)}</div>
            <div class="color-copy">📋</div>
          </div>
        `;
      }).join("");
    }

    // Polices
    if (filteredFonts.length === 0) {
      fontsContainer.innerHTML = "<div style='font-size:12px;color:var(--muted);padding:8px;'>Aucune police</div>";
    } else {
      fontsContainer.innerHTML = filteredFonts.map((f) => `
        <div class="font-chip" onclick="app.design.copyFont('${escapeHtml(f)}')">
          <div style="font-family:${escapeHtml(f)}; font-weight:600;">${escapeHtml(f)}</div>
          <div class="font-value">${escapeHtml(f)}</div>
          <div class="font-copy">📋</div>
        </div>
      `).join("");
    }

    if (colors.length === 0 && fonts.length === 0) {
      emptyEl.style.display = "flex";
    } else {
      emptyEl.style.display = "none";
    }
  },

  parseColor(cssColor) {
    // Très simple : retourne tel quel si déjà une couleur utilisable
    return cssColor;
  },

  async copyColor(value) {
    await navigator.clipboard.writeText(value);
    this.toast("Copié : " + value);
  },
  async copyFont(value) {
    await navigator.clipboard.writeText(value);
    this.toast("Copié : " + value);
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

window.app = window.app || {};
window.app.design = { copyColor: () => {}, copyFont: () => {} };

let designInstance = null;
window.app.design.setInstance = (inst) => { designInstance = inst; };
window.app.design.copyColor = (v) => { if (designInstance) designInstance.copyColor(v); };
window.app.design.copyFont = (v) => { if (designInstance) designInstance.copyFont(v); };
