/**
 * LouxosCorporation Extensions — Module 2 : Inspector & Bug Reporter.
 *
 * Capture d'onglet, annotation (flèches, rectangles, texte, flou),
 * rapport de bug structuré et création de ticket dans LouxosLab.
 */

import { Reports, ConsoleEntries, NetworkEntries } from "../../../storage/db.js";

let currentTab = null;
let captureDataUrl = null;
let canvas = null;
let ctx = null;
let annotationImage = null;
let scale = 1;
let reportExpected, reportObserved;

/* ---------- Éléments DOM ---------- */

let btnCaptureTab, btnCaptureVisible, btnAnnotate, btnClear, btnReport, btnSendTicket;
let previewEl, emptyCaptureEl, canvasWrap, canvasEl;
let reportTitle, reportDesc, reportSteps, reportPriority, reportCategory;
let techInfoEl, ticketResultEl, ticketKeyEl;
let msgEl;

/* ---------- Initialisation ---------- */

export const InspectorModule = {
  async init(bodyEl, contentEl) {
    bodyEl.innerHTML = this.getHTML();
    this.bindElements(bodyEl);
    this.bindEvents();
    await this.loadCurrentTab();
    await this.refreshTechInfo();
  },

  getHTML() {
    return `
      <div class="inspector-toolbar">
        <span style="font-size: 11.5px; color: var(--muted); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em;">Diagnostic &amp; Rapport de bug</span>
      </div>

      <div class="inspector-section">
        <div class="inspector-section-title">Capture</div>
        <div class="inspector-actions">
          <button class="btn btn-primary" id="btn-capture-tab">Capturer l'onglet</button>
          <button class="btn" id="btn-capture-visible">Partie visible</button>
          <button class="btn" id="btn-annotate" title="Annoter la capture">✎ Annoter</button>
          <button class="btn" id="btn-clear">Effacer</button>
        </div>
      </div>

      <div class="capture-preview" id="capture-preview">
        <div class="empty-capture" id="empty-capture">
          <div style="font-size: 32px; margin-bottom: 8px;">📷</div>
          <div>Aucune capture pour le moment</div>
          <div style="font-size: 12px; color: var(--muted); margin-top: 4px;">Cliquez sur "Capturer l'onglet"</div>
        </div>
        <div class="annotation-canvas-wrap" id="canvas-wrap" style="display: none;">
          <div class="annotation-toolbar" id="annotation-toolbar">
            <button class="annotation-btn active" data-tool="select" title="Sélection">↬</button>
            <button class="annotation-btn" data-tool="draw" title="Dessin">✎</button>
            <button class="annotation-btn" data-tool="arrow" title="Flèche">→</button>
            <button class="annotation-btn" data-tool="rect" title="Rectangle">▭</button>
            <button class="annotation-btn" data-tool="blur" title="Floutage">💧</button>
            <button class="annotation-btn" data-tool="text" title="Texte">T</button>
          </div>
          <canvas id="annotation-canvas"></canvas>
        </div>
      </div>

      <div class="tech-info">
        <h4>Informations techniques (page courante)</h4>
        <div class="tech-grid" id="tech-grid">
          <!-- rempli par JS -->
        </div>
      </div>

      <form class="bug-form" id="bug-form">
        <div class="field-row">
          <div class="field">
            <label>Titre du problème</label>
            <input type="text" id="report-title" placeholder="Ex. Bouton de validation non cliquable" />
          </div>
          <div class="field">
            <label>Priorité</label>
            <select id="report-priority">
              <option value="normal">Normal</option>
              <option value="high">Haute</option>
              <option value="critical">Critique</option>
              <option value="low">Basse</option>
            </select>
          </div>
          <div class="field">
            <label>Catégorie</label>
            <select id="report-category">
              <option value="bug">Bug</option>
              <option value="feature">Fonctionnalité</option>
              <option value="improvement">Amélioration</option>
              <option value="design">Design</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label>Description</label>
          <textarea id="report-desc" rows="3" placeholder="Décrivez le problème rencontré…"></textarea>
        </div>
        <div class="field-row">
          <div class="field">
            <label>Étapes de reproduction</label>
            <textarea id="report-steps" rows="3" placeholder="1. Ouvrir la page… 2. Cliquer sur…"></textarea>
          </div>
          <div class="field">
            <label>Résultat attendu</label>
            <textarea id="report-expected" rows="3" placeholder="Ce qui devrait se passer…"></textarea>
          </div>
        </div>
        <div class="field">
          <label>Résultat observé</label>
          <textarea id="report-observed" rows="3" placeholder="Ce qui se passe réellement…"></textarea>
        </div>
        <div style="display: flex; gap: 8px; margin-top: 8px;">
          <button class="btn btn-primary" id="btn-report">Générer le rapport</button>
          <button class="btn" id="btn-send-ticket">Envoyer à LouxosLab</button>
        </div>
      </form>

      <div id="msg" class="msg"></div>

      <div class="ticket-result" id="ticket-result">
        <h4>Ticket créé dans LouxosLab</h4>
        <div class="ticket-key" id="ticket-key"></div>
        <p style="font-size: 12.5px; color: var(--muted); margin-bottom: 8px;">
          Le rapport a été transmis à LouxosLab. Vous pouvez le retrouver dans votre projet.
        </p>
        <button class="btn" id="btn-ticket-ok">Fermer</button>
      </div>
    `;
  },

  bindElements(el) {
    btnCaptureTab = el.querySelector("#btn-capture-tab");
    btnCaptureVisible = el.querySelector("#btn-capture-visible");
    btnAnnotate = el.querySelector("#btn-annotate");
    btnClear = el.querySelector("#btn-clear");
    btnReport = el.querySelector("#btn-report");
    btnSendTicket = el.querySelector("#btn-send-ticket");
    previewEl = el.querySelector("#capture-preview");
    emptyCaptureEl = el.querySelector("#empty-capture");
    canvasWrap = el.querySelector("#canvas-wrap");
    canvasEl = el.querySelector("#annotation-canvas");
    ctx = canvasEl.getContext("2d", { willReadFrequently: true });
    reportTitle = el.querySelector("#report-title");
    reportDesc = el.querySelector("#report-desc");
    reportSteps = el.querySelector("#report-steps");
    reportExpected = el.querySelector("#report-expected");
    reportObserved = el.querySelector("#report-observed");
    reportPriority = el.querySelector("#report-priority");
    reportCategory = el.querySelector("#report-category");
    techInfoEl = el.querySelector("#tech-grid");
    ticketResultEl = el.querySelector("#ticket-result");
    ticketKeyEl = el.querySelector("#ticket-key");
    msgEl = el.querySelector("#msg");
  },

  bindEvents() {
    btnCaptureTab.addEventListener("click", () => this.captureTab("tab"));
    btnCaptureVisible.addEventListener("click", () => this.captureTab("visible"));
    btnAnnotate.addEventListener("click", () => this.toggleAnnotate());
    btnClear.addEventListener("click", () => this.clearCapture());
    btnReport.addEventListener("click", () => this.generateReport());
    btnSendTicket.addEventListener("click", () => this.sendTicket());

    // Annotation tools
    const annotationToolbar = document.getElementById("annotation-toolbar");
    let currentTool = "select";
    let isDrawing = false;
    let startX = 0, startY = 0;

    annotationToolbar.addEventListener("click", (e) => {
      const btn = e.target.closest(".annotation-btn");
      if (!btn) return;
      annotationToolbar.querySelectorAll(".annotation-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      currentTool = btn.dataset.tool;
    });

    canvasEl.addEventListener("mousedown", (e) => {
      if (!captureDataUrl) return;
      isDrawing = true;
      const rect = canvasEl.getBoundingClientRect();
      startX = (e.clientX - rect.left) * scale;
      startY = (e.clientY - rect.top) * scale;
    });

    canvasEl.addEventListener("mousemove", (e) => {
      if (!isDrawing || !captureDataUrl) return;
      const rect = canvasEl.getBoundingClientRect();
      const x = (e.clientX - rect.left) * scale;
      const y = (e.clientY - rect.top) * scale;
      this.drawPreview(currentTool, startX, startY, x, y);
    });

    canvasEl.addEventListener("mouseup", (e) => {
      if (!isDrawing) return;
      isDrawing = false;
      const rect = canvasEl.getBoundingClientRect();
      const x = (e.clientX - rect.left) * scale;
      const y = (e.clientY - rect.top) * scale;
      this.applyAnnotation(currentTool, startX, startY, x, y);
      ctx.drawImage(canvasEl, 0, 0); // valider
    });

    canvasEl.addEventListener("mouseleave", () => { isDrawing = false; });
  },

  /* ---------- Capture ---------- */

  async loadCurrentTab() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      currentTab = tab;
      await this.refreshTechInfo();
    } catch (err) {
      console.warn("[Inspector] Impossible de lire l'onglet courant", err);
    }
  },

  async refreshTechInfo() {
    if (!techInfoEl) return;
    if (!currentTab) {
      techInfoEl.innerHTML = `<div style="color: var(--muted); font-size: 12.5px;">Aucune information disponible</div>`;
      return;
    }
    const ua = navigator.userAgent;
    const tech = [
      { label: "URL", value: currentTab.url },
      { label: "Titre", value: currentTab.title },
      { label: "Navigateur", value: ua },
      { label: "Résolution écran", value: `${screen.width} × ${screen.height}` },
      { label: "Fenêtre", value: `${window.innerWidth} × ${window.innerHeight}` },
      { label: "Date", value: new Date().toLocaleString("fr-FR") },
    ];
    techInfoEl.innerHTML = tech.map(t => `
      <div class="tech-item">
        <div class="tech-label">${t.label}</div>
        <div style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(String(t.value))}">${escapeHtml(String(t.value))}</div>
      </div>
    `).join("");
  },

  async captureTab(mode) {
    try {
      btnCaptureTab.disabled = true;
      btnCaptureTab.textContent = "Capture…";

      let dataUrl;
      if (mode === "visible") {
        dataUrl = await new Promise((resolve, reject) => {
          chrome.tabs.captureVisibleTab({ format: "png" }, (url) => {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
            else resolve(url);
          });
        });
      } else {
        // capture de l'onglet actif via le content script ou visible tab
        dataUrl = await new Promise((resolve, reject) => {
          chrome.tabs.captureVisibleTab({ format: "png" }, (url) => {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
            else resolve(url);
          });
        });
      }

      captureDataUrl = dataUrl;
      this.displayCapture(dataUrl);
      btnCaptureTab.disabled = false;
      btnCaptureTab.textContent = "Capturer l'onglet";
      this.toast("Capture effectuée.", { type: "success" });
    } catch (err) {
      btnCaptureTab.disabled = false;
      btnCaptureTab.textContent = "Capturer l'onglet";
      this.toast("Échec de la capture : " + err.message, { type: "error" });
    }
  },

  displayCapture(dataUrl) {
    emptyCaptureEl.style.display = "none";
    canvasWrap.style.display = "block";
    canvasEl.style.display = "block";

    const img = new Image();
    img.onload = () => {
      canvasEl.width = img.naturalWidth;
      canvasEl.height = img.naturalHeight;
      ctx.drawImage(img, 0, 0);
      scale = 1;
      // ajuster l'affichage si l'image est trop grande
      const maxW = 800;
      if (img.naturalWidth > maxW) {
        scale = maxW / img.naturalWidth;
        canvasWrap.style.maxWidth = maxW + "px";
      }
      annotationImage = img;
    };
    img.src = dataUrl;
  },

  toggleAnnotate() {
    if (!captureDataUrl) {
      this.toast("Aucune capture à annoter.", { type: "error" });
      return;
    }
    const isHidden = canvasWrap.style.display === "none";
    canvasWrap.style.display = isHidden ? "block" : "none";
  },

  clearCapture() {
    captureDataUrl = null;
    emptyCaptureEl.style.display = "flex";
    canvasWrap.style.display = "none";
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    this.toast("Capture effacée.");
  },

  /* ---------- Annotation ---------- */

  drawPreview(tool, x0, y0, x1, y1) {
    // redessiner la base
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    if (annotationImage) ctx.drawImage(annotationImage, 0, 0);

    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (tool === "draw") {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    } else if (tool === "arrow") {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      // tête de flèche
      const head = 12;
      const dx = x1 - x0, dy = y1 - y0;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - head * ux + head * 0.4 * uy, y1 - head * uy - head * 0.4 * ux);
      ctx.lineTo(x1 - head * ux - head * 0.4 * uy, y1 - head * uy + head * 0.4 * ux);
      ctx.closePath();
      ctx.fillStyle = "#ef4444";
      ctx.fill();
    } else if (tool === "rect") {
      ctx.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    } else if (tool === "blur") {
      const r = Math.max(20, Math.abs(x1 - x0), Math.abs(y1 - y0));
      this.blurCircle(x1, y1, r);
    } else if (tool === "text") {
      // le texte est géré au clic (prompt)
    }
  },

  async applyAnnotation(tool, x0, y0, x1, y1) {
    if (tool === "text") {
      const text = prompt("Texte à ajouter :");
      if (!text) return;
      ctx.font = "18px sans-serif";
      ctx.fillStyle = "#ef4444";
      ctx.fillText(text, x1, y1);
      return;
    }
    // le dessin a déjà été appliqué dans mousemove pour draw/arrow/rect/blur
    // valider l'état courant
    // (déjà dessiné sur le canvas)
  },

  blurCircle(x, y, r) {
    const s = Math.ceil(r * 0.5);
    const x0 = Math.max(0, Math.floor(x - r));
    const y0 = Math.max(0, Math.floor(y - r));
    const w = Math.min(canvasEl.width - x0, r * 2);
    const h = Math.min(canvasEl.height - y0, r * 2);
    if (w <= 0 || h <= 0) return;
    const off = document.createElement("canvas");
    off.width = w; off.height = h;
    const oc = off.getContext("2d");
    oc.drawImage(canvasEl, x0, y0, w, h, 0, 0, w, h);
    const bc = document.createElement("canvas");
    bc.width = w; bc.height = h;
    bc.getContext("2d").filter = `blur(${s}px)`;
    bc.getContext("2d").drawImage(off, 0, 0);
    ctx.drawImage(bc, 0, 0, w, h, x0, y0, w, h);
  },

  /* ---------- Rapport ---------- */

  generateReport() {
    if (!captureDataUrl) {
      this.toast("Veuillez d'abord capturer l'onglet.", { type: "error" });
      return;
    }
    const title = reportTitle.value.trim();
    if (!title) {
      this.toast("Le titre est requis.", { type: "error" });
      return;
    }

    const report = {
      title,
      description: reportDesc.value.trim(),
      steps: reportSteps.value.trim(),
      expected: reportExpected.value.trim(),
      observed: reportObserved.value.trim(),
      priority: reportPriority.value,
      category: reportCategory.value,
      url: currentTab ? currentTab.url : "",
      pageTitle: currentTab ? currentTab.title : "",
      capture: captureDataUrl,
      createdAt: new Date().toISOString(),
    };

    // stocker le rapport localement
    Reports.add(report).then(() => {
      this.toast("Rapport généré et enregistré localement.", { type: "success" });
      ticketResultEl.style.display = "none";
      btnSendTicket.disabled = false;
    }).catch((err) => {
      this.toast("Erreur : " + err.message, { type: "error" });
    });
  },

  async sendTicket() {
    if (!captureDataUrl) {
      this.toast("Aucune capture à transmettre.", { type: "error" });
      return;
    }
    const title = reportTitle.value.trim();
    if (!title) {
      this.toast("Le titre est requis.", { type: "error" });
      return;
    }

    btnSendTicket.disabled = true;
    btnSendTicket.textContent = "Envoi…";

    try {
      const desc = [
        reportDesc.value ? `Description : ${reportDesc.value}` : "",
        reportSteps.value ? `Étapes : ${reportSteps.value}` : "",
        reportExpected.value ? `Attendu : ${reportExpected.value}` : "",
        reportObserved.value ? `Observé : ${reportObserved.value}` : "",
        "",
        `--- Données techniques ---`,
        `URL : ${currentTab ? currentTab.url : "—"}`,
        `Page : ${currentTab ? currentTab.title : "—"}`,
        `Navigateur : ${navigator.userAgent}`,
        `Écran : ${screen.width} × ${screen.height}`,
        `Priorité : ${reportPriority.value}`,
        `Catégorie : ${reportCategory.value}`,
        `Date : ${new Date().toLocaleString("fr-FR")}`,
        "",
        "Capture d'écran jointe au rapport local.",
      ].filter(Boolean).join("\n");

      const ticket = {
        title: title || "Rapport de bug — " + (currentTab ? currentTab.title : ""),
        description: desc.slice(0, 8000),
        siteId: null, // à choisir par l'utilisateur si projet connu
        type: "bug",
        priority: reportPriority.value === "critical" || reportPriority.value === "high" ? "high" : "normal",
        tags: ["louxoscorporation-extensions", "bug-report"],
      };

      const res = await chrome.runtime.sendMessage({ type: "api:createTicket", ticket, idempotencyKey: `inspector-${Date.now()}` });
      if (res.ok) {
        ticketKeyEl.textContent = res.ticket.key || res.ticket.id;
        ticketResultEl.classList.add("visible");
        this.toast("Ticket envoyé à LouxosLab.", { type: "success" });
      } else {
        this.toast(res.error || "Échec de l'envoi.", { type: "error" });
      }
    } catch (err) {
      this.toast("Erreur : " + err.message, { type: "error" });
    } finally {
      btnSendTicket.disabled = false;
      btnSendTicket.textContent = "Envoyer à LouxosLab";
    }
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

