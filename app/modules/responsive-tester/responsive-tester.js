/**
 * LouxosCorporation Extensions — Module 8 : Responsive Tester.
 *
 * Prévisualise l'onglet actif dans plusieurs dimensions d'écran via une iframe.
 * Distingue simulation de viewport et émulation matérielle (ici : simulation).
 */

let currentTab = null;
let width = 375, height = 812;
let customW = 375, customH = 812;

let presetBtns, customWInput, customHInput, frameEl, dimBadge, msgEl, stageEl, emptyEl;

const PRESETS = [
  { label: "iPhone SE", w: 375, h: 667 },
  { label: "iPhone 12", w: 390, h: 844 },
  { label: "iPad", w: 768, h: 1024 },
  { label: "Ordinateur portable", w: 1366, h: 768 },
  { label: "Bureau", w: 1920, h: 1080 },
];

/* ---------- HTML ---------- */

export const ResponsiveTesterModule = {
  async init(bodyEl, contentEl) {
    bodyEl.innerHTML = this.getHTML();
    this.bindElements(bodyEl);
    this.bindEvents();
    await this.loadCurrentTab();
    window.app.responsive.setInstance(this);
    this.renderPresets();
    this.applySize();
  },

  getHTML() {
    return `
      <div class="responsive-toolbar">
        <span style="font-size: 11.5px; color: var(--muted); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em;">Responsive Tester</span>
        <input type="text" class="responsive-search" id="responsive-search" placeholder="URL personnalisée…" />
      </div>

      <div class="responsive-presets" id="responsive-presets">
        <!-- rempli par JS -->
      </div>

      <div class="responsive-stage" id="responsive-stage">
        <div class="responsive-controls">
          <div class="responsive-control">
            <label style="font-size:11px;color:var(--muted);margin:0;">Largeur</label>
            <input type="number" id="resp-w" min="100" max="5000" value="375" />
          </div>
          <div class="responsive-control">
            <label style="font-size:11px;color:var(--muted);margin:0;">Hauteur</label>
            <input type="number" id="resp-h" min="100" max="5000" value="812" />
          </div>
          <button class="responsive-control" id="btn-apply-size">Appliquer</button>
        </div>
        <iframe class="responsive-frame" id="resp-frame" src="about:blank" allowfullscreen></iframe>
      </div>

      <div class="responsive-dim-badge" id="resp-dim-badge">375 × 812</div>

      <div id="msg" class="msg"></div>

      <div class="responsive-empty" id="responsive-empty">
        <div class="empty-icon">📱</div>
        <h3>Testeur responsive</h3>
        <p>Sélectionnez un onglet cible, choisissez une dimension, puis l'URL de la page s'affiche dans l'iframe ci-dessous.</p>
      </div>

      <div class="responsive-note">
        <strong>Simulation de viewport uniquement.</strong> Il ne s'agit pas d'une véritable émulation matérielle : le user-agent et le rendu peuvent différer d'un appareil réel. Certains sites bloquent l'affichage dans une iframe (X-Frame-Options).
      </div>
    `;
  },

  bindElements(el) {
    presetBtns = el.querySelector("#responsive-presets");
    customWInput = el.querySelector("#resp-w");
    customHInput = el.querySelector("#resp-h");
    frameEl = el.querySelector("#resp-frame");
    dimBadge = el.querySelector("#resp-dim-badge");
    msgEl = el.querySelector("#msg");
    stageEl = el.querySelector("#responsive-stage");
    emptyEl = el.querySelector("#responsive-empty");
  },

  bindEvents() {
    document.getElementById("btn-apply-size").addEventListener("click", () => {
      width = parseInt(customWInput.value, 10) || 375;
      height = parseInt(customHInput.value, 10) || 812;
      this.applySize();
    });
    customWInput.addEventListener("change", () => { width = parseInt(customWInput.value, 10) || 375; this.applySize(); });
    customHInput.addEventListener("change", () => { height = parseInt(customHInput.value, 10) || 812; this.applySize(); });
  },

  /* ---------- Cycle ---------- */

  async loadCurrentTab() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      currentTab = tab;
      if (tab && tab.url && tab.url.startsWith("http")) {
        document.getElementById("responsive-search").value = tab.url;
        this.loadUrl(tab.url);
      }
    } catch (err) {
      console.warn("[Responsive] Impossible de lire l'onglet", err);
    }
  },

  loadUrl(url) {
    if (!url || !url.startsWith("http")) {
      this.toast("URL invalide.", { type: "error" });
      return;
    }
    frameEl.src = url;
    emptyEl.style.display = "none";
    stageEl.style.display = "flex";
    this.toast("Chargement : " + url);
  },

  applySize() {
    frameEl.style.width = width + "px";
    frameEl.style.height = height + "px";
    dimBadge.textContent = width + " × " + height;
    customWInput.value = width;
    customHInput.value = height;
  },

  /* ---------- Rendu presets ---------- */

  renderPresets() {
    presetBtns.innerHTML = PRESETS.map((p) => `
      <button class="responsive-preset" onclick="app.responsive.setSize(${p.w}, ${p.h}, '${escapeHtml(p.label)}')">${p.label}</button>
    `).join("");
  },

  setSize(w, h, label) {
    width = w;
    height = h;
    this.applySize();
    this.toast(label + " : " + w + " × " + h);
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

window.app = window.app || {};
window.app.responsive = { setSize: () => {} };

let responsiveInstance = null;
window.app.responsive.setInstance = (inst) => { responsiveInstance = inst; };
window.app.responsive.setSize = (w, h, label) => { if (responsiveInstance) responsiveInstance.setSize(w, h, label); };

responsiveInstance = null;
