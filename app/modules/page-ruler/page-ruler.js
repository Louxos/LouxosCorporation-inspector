/**
 * LouxosCorporation Extensions — Module 7 : Page Ruler.
 *
 * Outil de mesure visuelle injecté dans la page active.
 * Affiche les coordonnées au survol et permet de mesurer une zone.
 */

let currentTab = null;
let rulerActive = false;

let btnActivate, btnMeasure, infoX, infoY, infoW, infoH, msgEl, rulerStage, emptyEl;

/* ---------- Script injecté dans la page ---------- */

const RULER_SCRIPT = `
(function(){
  if (window.__lceRuler__) return;
  window.__lceRuler__ = true;

  const overlay = document.createElement("div");
  overlay.id = "lce-ruler-overlay";
  Object.assign(overlay.style, {
    position: "fixed", top: 0, left: 0, width: "100%", height: "100%",
    zIndex: 2147483647, pointerEvents: "none", display: "none"
  });
  document.documentElement.appendChild(overlay);

  const cross = document.createElement("div");
  Object.assign(cross.style, {
    position: "absolute", width: 0, height: 0,
    borderTop: "2px solid #4338ca", borderLeft: "2px solid #4338ca",
    pointerEvents: "none", zIndex: 2147483648
  });
  overlay.appendChild(cross);

  const label = document.createElement("div");
  Object.assign(label.style, {
    position: "absolute", background: "#4338ca", color: "#fff",
    padding: "4px 8px", borderRadius: 4px, fontSize: "12px",
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    pointerEvents: "none", zIndex: 2147483648, display: "none"
  });
  overlay.appendChild(label);

  let rectStart = null;
  let rectEl = null;

  function update(x, y) {
    cross.style.left = x + "px";
    cross.style.top = y + "px";
    label.style.left = (x + 12) + "px";
    label.style.top = (y + 12) + "px";
    label.textContent = "X: " + Math.round(x) + "  Y: " + Math.round(y);
    label.style.display = "block";
  }

  overlay.addEventListener("mousemove", (e) => {
    if (!rectStart) update(e.clientX, e.clientY);
  });

  overlay.addEventListener("mousedown", (e) => {
    rectStart = { x: e.clientX, y: e.clientY };
    if (rectEl) rectEl.remove();
    rectEl = document.createElement("div");
    Object.assign(rectEl.style, {
      position: "absolute", left: e.clientX + "px", top: e.clientY + "px",
      border: "2px solid #4338ca", background: "rgba(67,56,202,0.12)",
      zIndex: 2147483648, pointerEvents: "none"
    });
    overlay.appendChild(rectEl);
  });

  window.addEventListener("mousemove", (e) => {
    if (!rectStart || !rectEl) return;
    const w = e.clientX - rectStart.x;
    const h = e.clientY - rectStart.y;
    rectEl.style.left = Math.min(rectStart.x, e.clientX) + "px";
    rectEl.style.top = Math.min(rectStart.y, e.clientY) + "px";
    rectEl.style.width = Math.abs(w) + "px";
    rectEl.style.height = Math.abs(h) + "px";
    label.textContent = "w: " + Math.round(Math.abs(w)) + "px  h: " + Math.round(Math.abs(h)) + "px";
  });

  window.addEventListener("mouseup", () => {
    if (rectStart) {
      const w = Math.round(Math.abs((rectStart.x || 0) - (window.lastMouseX || 0)));
      const h = Math.round(Math.abs((rectStart.y || 0) - (window.lastMouseY || 0)));
      rectStart = null;
      window.__lceRulerLastMeasure = { w, h };
    }
  });

  window.addEventListener("mousemove", (e) => {
    window.lastMouseX = e.clientX;
    window.lastMouseY = e.clientY;
  });

  window.__lceRulerShow = function(show){
    overlay.style.display = show ? "block" : "none";
    if (!show) {
      if (rectEl) rectEl.remove();
      rectEl = null;
      rectStart = null;
      label.style.display = "none";
    }
  };
})();
`;

export const PageRulerModule = {
  async init(bodyEl, contentEl) {
    bodyEl.innerHTML = this.getHTML();
    this.bindElements(bodyEl);
    this.bindEvents();
    await this.loadCurrentTab();
  },

  getHTML() {
    return `
      <div class="ruler-toolbar">
        <span style="font-size: 11.5px; color: var(--muted); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em;">Page Ruler</span>
      </div>

      <div class="ruler-actions">
        <button class="btn btn-primary" id="btn-activate-ruler">Activer la règle sur la page</button>
        <button class="btn" id="btn-measure" disabled>Dernière mesure</button>
      </div>

      <div class="ruler-info">
        <div class="ruler-item">
          <div class="label">X</div>
          <div class="value" id="ruler-x">—</div>
        </div>
        <div class="ruler-item">
          <div class="label">Y</div>
          <div class="value" id="ruler-y">—</div>
        </div>
        <div class="ruler-item">
          <div class="label">Largeur</div>
          <div class="value" id="ruler-w">—</div>
        </div>
        <div class="ruler-item">
          <div class="label">Hauteur</div>
          <div class="value" id="ruler-h">—</div>
        </div>
      </div>

      <div class="ruler-stage" id="ruler-stage">
        Ouvrez l'onglet cible puis cliquez sur "Activer la règle sur la page".
      </div>

      <div id="msg" class="msg"></div>

      <div class="ruler-empty" id="ruler-empty">
        <div class="empty-icon">📏</div>
        <h3>Règle de mesure</h3>
        <p>Activez la règle sur la page courante, déplacez la souris pour lire les coordonnées, et cliquez-glissez pour mesurer une zone (largeur × hauteur en pixels CSS).</p>
      </div>

      <div class="ruler-note">
        La mesure s'effectue directement dans la page web ciblée. Aucun donnée n'est envoyée à un serveur.
      </div>
    `;
  },

  bindElements(el) {
    btnActivate = el.querySelector("#btn-activate-ruler");
    btnMeasure = el.querySelector("#btn-measure");
    infoX = el.querySelector("#ruler-x");
    infoY = el.querySelector("#ruler-y");
    infoW = el.querySelector("#ruler-w");
    infoH = el.querySelector("#ruler-h");
    msgEl = el.querySelector("#msg");
    rulerStage = el.querySelector("#ruler-stage");
    emptyEl = el.querySelector("#ruler-empty");
  },

  bindEvents() {
    btnActivate.addEventListener("click", () => this.toggleRuler());
    btnMeasure.addEventListener("click", () => this.showLastMeasure());
  },

  async loadCurrentTab() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      currentTab = tab;
    } catch (err) {
      console.warn("[PageRuler] Impossible de lire l'onglet", err);
    }
  },

  async toggleRuler() {
    if (!currentTab) {
      this.toast("Aucun onglet actif.", { type: "error" });
      return;
    }
    try {
      await chrome.scripting.executeScript({
        target: { tabId: currentTab.id },
        files: [], // pas de fichier, on utilise l'injection ci-dessous
      });
    } catch (_) {}
    // Injection directe du script
    try {
      await chrome.scripting.executeScript({
        target: { tabId: currentTab.id },
        func: () => {
          if (window.__lceRuler__) {
            window.__lceRulerShow(true);
            return { active: true };
          }
          // (le script RULER_SCRIPT est injecté via le texte ci-dessous)
        },
      });
    } catch (err) {
      // fallback : injection par texte
    }
    // Injection du script complet par exécution de texte (MV3 erlaubt pas directement func avec closure complexe, on passe par executeScript avec func simple)
    try {
      await chrome.scripting.executeScript({
        target: { tabId: currentTab.id },
        func: injectRuler,
      });
      rulerActive = true;
      btnActivate.textContent = "Désactiver la règle";
      btnActivate.classList.add("btn-danger");
      btnMeasure.disabled = false;
      this.toast("Règle activée sur la page.");
    } catch (err) {
      this.toast("Impossible d'activer sur cette page : " + (err.message || String(err)), { type: "error" });
    }
  },

  async showLastMeasure() {
    try {
      const [res] = await chrome.scripting.executeScript({
        target: { tabId: currentTab.id },
        func: () => window.__lceRulerMeasure || { w: 0, h: 0 },
      });
      const m = res.result || { w: 0, h: 0 };
      infoW.textContent = m.w + " px";
      infoH.textContent = m.h + " px";
      this.toast("Dernière mesure : " + m.w + " × " + m.h + " px");
    } catch (err) {
      this.toast("Impossible de lire la mesure.", { type: "error" });
    }
  },

  toast(message, { type = "info", duration = 4000 } = {}) {
    if (window.app && window.app.toast) {
      window.app.toast(message, { type, duration });
    }
  },
};

function injectRuler() {
  /* eslint-disable */
  if (window.__lceRulerInjected__) return;
  window.__lceRulerInjected__ = true;

  const overlay = document.createElement("div");
  overlay.id = "lce-ruler-overlay";
  overlay.style.cssText = "position:fixed;top:0;left:0;width:100%;height:100%;zIndex:2147483647;pointerEvents:none;display:none;";
  document.documentElement.appendChild(overlay);

  const cross = document.createElement("div");
  cross.style.cssText = "position:absolute;width:0;height:0;borderTop:2px solid #4338ca;borderLeft:2px solid #4338ca;pointerEvents:none;zIndex:2147483648;";
  overlay.appendChild(cross);

  const label = document.createElement("div");
  label.style.cssText = "position:absolute;background:#4338ca;color:#fff;padding:4px 8px;borderRadius:4px;fontSize:12px;fontFamily:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;pointerEvents:none;zIndex:2147483648;display:none;";
  overlay.appendChild(label);

  let rectStart = null, rectEl = null;

  function upd(x,y){
    cross.style.left=x+"px"; cross.style.top=y+"px";
    label.style.left=(x+12)+"px"; label.style.top=(y+12)+"px";
    label.textContent="X: "+Math.round(x)+"  Y: "+Math.round(y);
    label.style.display="block";
  }

  overlay.addEventListener("mousemove",(e)=>{ if(!rectStart) upd(e.clientX,e.clientY); });

  overlay.addEventListener("mousedown",(e)=>{
    rectStart={x:e.clientX,y:e.clientY};
    if(rectEl) rectEl.remove();
    rectEl=document.createElement("div");
    rectEl.style.cssText="position:absolute;left:"+e.clientX+"px;top:"+e.clientY+"px;border:2px solid #4338ca;background:rgba(67,56,202,0.12);zIndex:2147483648;pointerEvents:none;";
    overlay.appendChild(rectEl);
  });

  window.addEventListener("mousemove",(e)=>{
    if(!rectStart||!rectEl) return;
    const w=e.clientX-rectStart.x, h=e.clientY-rectStart.y;
    rectEl.style.left=Math.min(rectStart.x,e.clientX)+"px";
    rectEl.style.top=Math.min(rectStart.y,e.clientY)+"px";
    rectEl.style.width=Math.abs(w)+"px";
    rectEl.style.height=Math.abs(h)+"px";
    label.textContent="w: "+Math.round(Math.abs(w))+"px  h: "+Math.round(Math.abs(h))+"px";
  });

  window.addEventListener("mouseup",()=>{
    if(rectStart){
      window.__lceRulerMeasure={w:Math.round(Math.abs((rectStart.x||0)-(window.lastMX||0))),h:Math.round(Math.abs((rectStart.y||0)-(window.lastMY||0)))};
      rectStart=null;
    }
  });

  window.addEventListener("mousemove",(e)=>{ window.lastMX=e.clientX; window.lastMY=e.clientY; });

  chrome.runtime.onMessage.addListener((m)=>{
    if(m.type==="ruler:toggle"){
      const show=m.active===true;
      overlay.style.display=show?"block":"none";
      if(!show){ if(rectEl)rectEl.remove(); rectEl=null; rectStart=null; label.style.display="none"; }
    }
    if(m.type==="ruler:get-measure"){
      // réponse gérée par l'appelant via sendResponse
    }
  });
}
