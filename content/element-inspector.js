/**
 * LouxosCorporation Extensions — Mode Inspecteur d'éléments (content script).
 *
 * Quand activé, survole les éléments de la page et, au clic, capture leurs
 * propriétés DOM/CSS pour les afficher dans le module Element Inspector.
 * Les infos sont stockées dans chrome.storage.local (clé ei_selected_element).
 */

let eiMode = false;
let highlightStyle = null;
let currentHighlight = null;

const STORAGE_KEY = "ei_selected_element";

/* ---------- Création du style de surlignage ---------- */

function ensureHighlightStyle() {
  if (highlightStyle) return;
  highlightStyle = document.createElement("style");
  highlightStyle.textContent = `
    .lce-ei-highlight {
      outline: 2px solid #4338ca !important;
      outline-offset: 2px !important;
      background: rgba(67, 56, 202, 0.12) !important;
      cursor: crosshair !important;
      position: relative !important;
    }
    .lce-ei-highlight::after {
      content: attr(data-lce-ei-tag);
      position: absolute;
      top: -20px; left: 0;
      background: #4338ca;
      color: #fff;
      font-size: 11px;
      padding: 2px 6px;
      border-radius: 4px;
      white-space: nowrap;
      z-index: 2147483647;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
  `;
  document.documentElement.appendChild(highlightStyle);
}

/* ---------- Capture des propriétés d'un élément ---------- */

function getElementInfo(el) {
  const rect = el.getBoundingClientRect();
  const cs = window.getComputedStyle(el);
  const info = {
    tag: el.tagName.toLowerCase(),
    id: el.id || null,
    classes: el.className ? String(el.className).split(/\s+/).filter(Boolean) : [],
    attributes: [],
    text: (el.textContent || "").slice(0, 80),
    dimensions: {
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      x: Math.round(rect.x),
      y: Math.round(rect.y),
    },
    styles: {
      color: cs.color,
      backgroundColor: cs.backgroundColor,
      borderColor: cs.borderColor,
      fontFamily: cs.fontFamily,
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      lineHeight: cs.lineHeight,
      display: cs.display,
      position: cs.position,
      marginTop: cs.marginTop,
      marginRight: cs.marginRight,
      marginBottom: cs.marginBottom,
      marginLeft: cs.marginLeft,
      paddingTop: cs.paddingTop,
      paddingRight: cs.paddingRight,
      paddingBottom: cs.paddingBottom,
      paddingLeft: cs.paddingLeft,
      zIndex: cs.zIndex,
      overflow: cs.overflow,
    },
    timestamp: new Date().toISOString(),
  };

  // Attributs non sensibles (exclure value, placeholder pour les mots de passe)
  const sensitiveAttrs = ["value", "placeholder", "title", "alt"];
  const type = (el.getAttribute("type") || "").toLowerCase();
  const isSensitive = type === "password" || type === "token" || type === "secret";
  for (const attr of el.attributes) {
    if (isSensitive && sensitiveAttrs.includes(attr.name)) continue;
    info.attributes.push({ name: attr.name, value: attr.value.slice(0, 100) });
  }

  return info;
}

function highlightElement(el) {
  if (currentHighlight) currentHighlight.classList.remove("lce-ei-highlight");
  currentHighlight = el;
  if (el) el.classList.add("lce-ei-highlight");
}

function selectElement(el) {
  const info = getElementInfo(el);
  chrome.storage.local.set({ [STORAGE_KEY]: info });
  // notification visuelle brève
  const flash = document.createElement("div");
  flash.textContent = "Élément sélectionné : " + info.tag;
  flash.style.position = "fixed";
  flash.style.top = "10px";
  flash.style.left = "50%";
  flash.style.transform = "translateX(-50%)";
  flash.style.background = "#4338ca";
  flash.style.color = "#fff";
  flash.style.padding = "6px 12px";
  flash.style.borderRadius = "4px";
  flash.style.zIndex = "2147483647";
  flash.style.fontSize = "12px";
  document.body.appendChild(flash);
  setTimeout(() => flash.remove(), 1200);
}

function onMouseOver(e) {
  if (!eiMode) return;
  e.stopPropagation();
  highlightElement(e.target);
}

function onClick(e) {
  if (!eiMode) return;
  e.preventDefault();
  e.stopPropagation();
  selectElement(e.target);
  highlightElement(null);
  eiMode = false;
  updateBadge();
}

function updateBadge() {
  try {
    chrome.runtime.sendMessage({ type: "ei:mode-changed", active: eiMode });
  } catch (_) {}
}

/* ---------- Activation / désactivation ---------- */

function setMode(active) {
  eiMode = active;
  ensureHighlightStyle();
  if (active) {
    document.addEventListener("mouseover", onMouseOver, true);
    document.addEventListener("click", onClick, true);
  } else {
    document.removeEventListener("mouseover", onMouseOver, true);
    document.removeEventListener("click", onClick, true);
    highlightElement(null);
  }
  updateBadge();
}

/* ---------- Écoute des messages du service worker / popup ---------- */

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "ei:toggle") {
    setMode(message.active === true);
    return true;
  }
  if (message.type === "ei:get") {
    chrome.storage.local.get([STORAGE_KEY]).then((data) => {
      // réponse envoyée via l'appelant si c'est sendMessage avec callback
    });
    return true;
  }
  return false;
});

// Exposer pour lecture depuis l'onglet app via storage
window.lceElementInspector = { getMode: () => eiMode };
