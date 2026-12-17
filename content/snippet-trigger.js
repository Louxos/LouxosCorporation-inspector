/**
 * LouxosCorporation Extensions — Déclencheur de snippets dans les pages web.
 *
 * Lorsqu'un utilisateur tape le déclencheur (par défaut //) dans un champ de
 * texte (textarea, input, contenteditable), un sélecteur flottant apparaît
 * permettant de choisir et d'insérer un snippet.
 */

const { Snippets } = await import(chrome.runtime.getURL("storage/db.js"));

const DEFAULT_TRIGGER = "//";

let trigger = DEFAULT_TRIGGER;
let snippets = [];
let selector = null;
let activeField = null;
let triggerPos = -1; // position du déclencheur dans la valeur du champ

/* ---------- Chargement des snippets et du déclencheur ---------- */

async function loadConfig() {
  try {
    const data = await chrome.storage.local.get(["lce_snippet_trigger"]);
    if (data.lce_snippet_trigger) trigger = data.lce_snippet_trigger;
  } catch (_) {}
  await loadSnippets();
}

async function loadSnippets() {
  try {
    snippets = await Snippets.list({ limit: 200 });
  } catch (_) {
    snippets = [];
  }
}

/* ---------- Sélecteur flottant ---------- */

function createSelector() {
  if (selector) return selector;
  selector = document.createElement("div");
  selector.className = "snippet-selector";
  selector.innerHTML = `
    <div class="snippet-selector-header">
      <input type="text" id="ss-search" placeholder="Rechercher…" />
      <div class="close-btn" id="ss-close">✕</div>
    </div>
    <div class="snippet-selector-list" id="ss-list"></div>
  `;
  document.body.appendChild(selector);

  document.getElementById("ss-close").addEventListener("click", hideSelector);
  document.getElementById("ss-search").addEventListener("input", (e) => renderSelector(e.target.value));
  selector.addEventListener("mousedown", (e) => e.stopPropagation());
}

function showSelector(field, pos) {
  activeField = field;
  triggerPos = pos;
  createSelector();
  renderSelector("");
  positionSelector(field);
  selector.classList.add("visible");
}

function hideSelector() {
  if (selector) selector.classList.remove("visible");
  activeField = null;
  triggerPos = -1;
}

function positionSelector(field) {
  const rect = field.getBoundingClientRect();
  selector.style.left = rect.left + window.scrollX + "px";
  selector.style.top = (rect.top + window.scrollY + rect.height + 6) + "px";
}

function renderSelector(filter = "") {
  const list = document.getElementById("ss-list");
  const q = filter.toLowerCase();
  const filtered = snippets.filter((s) => {
    const t = (s.trigger || "").toLowerCase();
    const n = (s.name || "").toLowerCase();
    const c = (s.content || "").toLowerCase();
    return t.includes(q) || n.includes(q) || c.includes(q);
  }).slice(0, 30);

  if (filtered.length === 0) {
    list.innerHTML = "<div style='padding: 10px; font-size: 12px; color: var(--muted, #9ca3af);'>Aucun snippet trouvé.</div>";
    return;
  }

  list.innerHTML = filtered.map((s, i) => `
    <div class="snippet-selector-item${i === 0 ? " selected" : ""}" data-id="${s.id}">
      <div class="item-trigger">${escapeHtml(s.trigger || "//")}</div>
      <div class="item-content">${escapeHtml(s.name || "Snippet")}</div>
      <div class="item-preview">${escapeHtml((s.content || "").slice(0, 60))}</div>
    </div>
  `).join("");

  list.querySelectorAll(".snippet-selector-item").forEach((item) => {
    item.addEventListener("click", () => insertSnippet(item.dataset.id));
  });
}

function moveSelection(delta) {
  const list = document.getElementById("ss-list");
  const items = Array.from(list.querySelectorAll(".snippet-selector-item"));
  if (items.length === 0) return;
  const current = items.findIndex((i) => i.classList.contains("selected"));
  let next = current + delta;
  if (next < 0) next = items.length - 1;
  if (next >= items.length) next = 0;
  items[current]?.classList.remove("selected");
  items[next]?.classList.add("selected");
  items[next].scrollIntoView({ block: "nearest" });
}

function insertSelected() {
  const list = document.getElementById("ss-list");
  const selected = list.querySelector(".selected");
  if (selected) insertSnippet(selected.dataset.id);
}

function insertSnippet(id) {
  const snippet = snippets.find((s) => s.id === id);
  if (!snippet || !activeField) return;

  const content = resolveVariables(snippet.content);
  const triggerLen = trigger.length;

  if (isContentEditable(activeField)) {
    insertIntoContentEditable(activeField, content, triggerLen);
  } else {
    insertIntoInput(activeField, content, triggerLen);
  }

  hideSelector();
  activeField.dispatchEvent(new Event("input", { bubbles: true }));
}

/* ---------- Insertion dans input/textarea ---------- */

function insertIntoInput(field, content, triggerLen) {
  const val = field.value || "";
  const start = field.selectionStart ?? 0;
  const end = field.selectionEnd ?? 0;

  // On suppose que le déclencheur se trouve juste avant le curseur
  const before = val.slice(0, start - triggerLen);
  const after = val.slice(end);

  field.value = before + content + after;
  const newPos = before.length + content.length;
  field.selectionStart = newPos;
  field.selectionEnd = newPos;
}

/* ---------- Insertion dans contenteditable ---------- */

function isContentEditable(field) {
  return field.isContentEditable === true;
}

function insertIntoContentEditable(field, content, triggerLen) {
  const sel = window.getSelection();
  if (!sel.rangeCount) return;
  const range = sel.getRangeAt(0);

  // Reculer de la longueur du déclencheur
  range.collapse(true);
  if (triggerLen > 0) {
    range.setStart(range.startContainer, Math.max(0, range.startOffset - triggerLen));
    range.setEnd(range.startContainer, range.startOffset);
    range.deleteContents();
  }

  const textNode = document.createTextNode(content);
  range.insertNode(textNode);
  range.setStartAfter(textNode);
  range.setEndAfter(textNode);
  sel.removeAllRanges();
  sel.addRange(range);
}

/* ---------- Variables dynamiques ---------- */

function resolveVariables(content) {
  let result = content;
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");

  const replacements = {
    "{current date}": `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`,
    "{time}": `${pad(now.getHours())}:${pad(now.getMinutes())}`,
    "{datetime}": now.toISOString(),
    "{url}": location.href,
    "{title}": document.title,
    "{uuid}": crypto.randomUUID(),
  };

  for (const [key, value] of Object.entries(replacements)) {
    result = result.split(key).join(value);
  }

  // {cursor} est un marqueur : on le retire (le curseur est déjà à la fin)
  result = result.split("{cursor}").join("");

  return result;
}

function escapeHtml(text) {
  if (text == null) return "";
  const d = document.createElement("div");
  d.textContent = String(text);
  return d.innerHTML;
}

/* ---------- Détection du déclencheur ---------- */

function getTriggerPosition(value) {
  // Cherche la dernière occurrence du déclencheur non suivie d'un autre déclencheur
  let lastIdx = -1;
  let idx = value.indexOf(trigger);
  while (idx !== -1) {
    lastIdx = idx;
    idx = value.indexOf(trigger, idx + 1);
  }
  return lastIdx;
}

function onFieldInput(e) {
  const field = e.target;
  const val = field.value || "";
  const start = field.selectionStart ?? 0;

  // Si le curseur est juste après le déclencheur, on affiche le sélecteur
  const trigPos = getTriggerPosition(val.slice(0, start));
  if (trigPos !== -1 && start === trigPos + trigger.length) {
    showSelector(field, trigPos);
  } else {
    // Si on a continué à taper après le déclencheur, masquer (sauf si on sélectionne)
    if (selector && selector.classList.contains("visible")) {
      const afterTrigger = val.slice(trigPos !== -1 ? trigPos + trigger.length : 0, start);
      if (afterTrigger.length > 0 && !/^\s*$/.test(afterTrigger)) {
        hideSelector();
      }
    }
  }
}

function onFieldKeydown(e) {
  if (!selector || !selector.classList.contains("visible")) return;

  if (e.key === "Escape") {
    hideSelector();
    e.preventDefault();
  } else if (e.key === "ArrowDown") {
    moveSelection(1);
    e.preventDefault();
  } else if (e.key === "ArrowUp") {
    moveSelection(-1);
    e.preventDefault();
  } else if (e.key === "Enter") {
    insertSelected();
    e.preventDefault();
  } else if (e.key === "Tab") {
    // Ne pas insérer, laisser la page gérer
  }
}

/* ---------- Clic en dehors pour masquer ---------- */

document.addEventListener("click", (e) => {
  if (selector && selector.classList.contains("visible") && !selector.contains(e.target)) {
    // Si on clique sur un champ, on peut garder le sélecteur ; sinon masquer
    if (e.target !== activeField) hideSelector();
  }
});

/* ---------- Initialisation ---------- */

function init() {
  loadConfig();

  // Écouter les champs de texte classiques
  document.addEventListener("input", onFieldInput, true);
  document.addEventListener("keydown", onFieldKeydown, true);

  // Recharger quand les snippets changent (message du service worker ou de l'onglet app)
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "snippets:updated") {
      loadSnippets();
    }
  });
}

init();
