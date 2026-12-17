/**
 * LouxosCorporation Extensions — Module 1 : Snippets & Raccourcis.
 *
 * Gestion des raccourcis textuels avec déclencheur (par défaut //),
 * variables dynamiques, catégories, dossiers, favoris, import/export JSON.
 */

import { Snippets, Folders } from "../../../storage/db.js";

let snippets = [];
let folders = [];
let editingId = null;
let searchQuery = "";
let selectedCategory = "tous";
let selectedFolder = null;
let showFavoritesOnly = false;
let bodyEl = null;
let contentEl = null;

/* ---------- Variables dynamiques ---------- */

const SYSTEM_VARIABLES = [
  { id: "{current date}", label: "Date du jour", desc: "Date actuelle au format JJ/MM/AAAA" },
  { id: "{time}", label: "Heure", desc: "Heure actuelle (HH:MM)" },
  { id: "{datetime}", label: "Date et heure", desc: "Date et heure complètes" },
  { id: "{url}", label: "URL de la page", desc: "URL de l'onglet actuel" },
  { id: "{title}", label: "Titre de la page", desc: "Titre de l'onglet actuel" },
  { id: "{uuid}", label: "Identifiant unique", desc: "UUID généré" },
  { id: "{cursor}", label: "Curseur", desc: "Position du curseur après insertion" },
  { id: "{clipboard}", label: "Presse-papiers", desc: "Contenu du presse-papiers" },
];

function resolveVariables(content, tab) {
  let result = content;
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");

  const replacements = {
    "{current date}": `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`,
    "{time}": `${pad(now.getHours())}:${pad(now.getMinutes())}`,
    "{datetime}": now.toISOString(),
    "{url}": tab ? tab.url : "",
    "{title}": tab ? tab.title : "",
    "{uuid}": crypto.randomUUID(),
    "{clipboard}": "", // rempli asynchrone si nécessaire
  };

  for (const [key, value] of Object.entries(replacements)) {
    result = result.split(key).join(value);
  }

  return result;
}

/* ---------- Chargement ---------- */

async function loadData() {
  try {
    snippets = await Snippets.list({
      category: selectedCategory === "tous" ? undefined : selectedCategory,
      folderId: selectedFolder,
      favorite: showFavoritesOnly ? true : undefined,
      search: searchQuery || undefined,
      limit: 200,
    });
    folders = await Folders.listAll();
  } catch (err) {
    console.error("[Snippets] Erreur de chargement", err);
  }
}

/* ---------- Rendu ---------- */

function escapeHtml(text) {
  if (text == null) return "";
  const d = document.createElement("div");
  d.textContent = String(text);
  return d.innerHTML;
}

function render() {
  if (!bodyEl) return;

  const filtered = snippets.filter((s) => {
    if (showFavoritesOnly && !s.favorite) return false;
    return true;
  });

  bodyEl.innerHTML = `
    <div class="snippets-toolbar">
      <input type="text" class="snippets-search" id="snippet-search" placeholder="Rechercher un snippet…" />
      <select class="snippets-category" id="snippet-category">
        <option value="tous">Toutes catégories</option>
      </select>
      <button class="btn btn-primary" id="btn-new-snippet">+ Nouveau snippet</button>
      <button class="btn" id="btn-toggle-fav">${showFavoritesOnly ? "Tous" : "Favoris"}</button>
      <button class="btn" id="btn-import">Import JSON</button>
      <button class="btn" id="btn-export">Export JSON</button>
    </div>

    <input type="file" id="snippet-import-file" accept=".json" style="display: none;" />

    <div class="snippets-list" id="snippets-list">
      ${renderSnippetCards(filtered)}
    </div>
  `;

  // Catégories
  const catSelect = document.getElementById("snippet-category");
  const categories = [...new Set(snippets.map((s) => s.category).filter(Boolean))];
  catSelect.innerHTML = '<option value="tous">Toutes catégories</option>' +
    categories.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  catSelect.value = selectedCategory;

  // Écouteurs
  document.getElementById("snippet-search").addEventListener("input", (e) => {
    searchQuery = e.target.value;
    loadData().then(render);
  });
  catSelect.addEventListener("change", (e) => {
    selectedCategory = e.target.value === "tous" ? undefined : e.target.value;
    loadData().then(render);
  });
  document.getElementById("btn-new-snippet").addEventListener("click", () => openEditor());
  document.getElementById("btn-toggle-fav").addEventListener("click", () => {
    showFavoritesOnly = !showFavoritesOnly;
    loadData().then(render);
  });
  document.getElementById("btn-import").addEventListener("click", () => {
    document.getElementById("snippet-import-file").click();
  });
  document.getElementById("snippet-import-file").addEventListener("change", handleImport);
  document.getElementById("btn-export").addEventListener("click", handleExport);
}

function renderSnippetCards(list) {
  if (list.length === 0) {
    return `
      <div class="empty-state" style="height: auto; padding: 40px 20px; margin-top: 20px;">
        <div class="empty-icon">⚡</div>
        <h3>Aucun snippet</h3>
        <p>Cliquez sur "+ Nouveau snippet" pour en créer un.</p>
      </div>
    `;
  }
  return list.map((s) => {
    const isFav = s.favorite === true;
    const preview = (s.content || "").slice(0, 80);
    return `
      <div class="snippet-card${isFav ? " favorite" : ""}" data-id="${s.id}">
        <div class="snippet-main">
          <div class="snippet-title">${escapeHtml(s.name || "Snippet")}</div>
          <div class="snippet-meta">
            <span>${escapeHtml(s.trigger || "//")}</span>
            <span>•</span>
            <span>${escapeHtml(s.category || "général")}</span>
            ${isFav ? '<span style="color: var(--warn);">★</span>' : ""}
          </div>
          <div class="snippet-content">${escapeHtml(preview)}${s.content.length > 80 ? "…" : ""}</div>
        </div>
        <div class="snippet-actions">
          <button class="btn btn-secondary" style="padding: 4px 8px; font-size: 12px;" onclick="app.openSnippetEditor('${s.id}')">Modifier</button>
          <button class="btn btn-secondary" style="padding: 4px 8px; font-size: 12px;" onclick="app.duplicateSnippet('${s.id}')">Dupliquer</button>
          <button class="btn btn-danger" style="padding: 4px 8px; font-size: 12px;" onclick="app.deleteSnippet('${s.id}')">Suppr.</button>
          <button class="fav-btn ${isFav ? "active" : ""}" onclick="app.toggleFavorite('${s.id}', ${isFav})">${isFav ? "★" : "☆"}</button>
        </div>
      </div>
    `;
  }).join("");
}

/* ---------- Éditeur de snippet ---------- */

function openEditor(id = null) {
  editingId = id;
  const snippet = id ? snippets.find((s) => s.id === id) : null;

  bodyEl.innerHTML = `
    <div class="snippets-toolbar" style="margin-bottom: 0;">
      <button class="btn" id="btn-back-to-list">← Retour</button>
      <button class="btn btn-primary" id="btn-save-snippet">Enregistrer</button>
      ${id ? `<button class="btn btn-danger" id="btn-delete-snippet">Supprimer</button>` : ""}
    </div>

    <div class="edit-form">
      <div class="field-row">
        <div class="field">
          <label>Nom du snippet</label>
          <input type="text" id="edit-name" value="${escapeHtml(snippet ? snippet.name : "")}" />
        </div>
        <div class="field">
          <label>Déclencheur</label>
          <input type="text" id="edit-trigger" value="${escapeHtml(snippet ? snippet.trigger : "")}" maxlength="5" placeholder="//" />
        </div>
      </div>
      <div class="field">
        <label>Catégorie</label>
        <input type="text" id="edit-category" value="${escapeHtml(snippet ? snippet.category : "général")}" />
      </div>
      <div class="field">
        <label>Description</label>
        <input type="text" id="edit-description" value="${escapeHtml(snippet ? snippet.description : "")}" />
      </div>
      <div class="field">
        <label>Contenu</label>
        <textarea id="edit-content">${escapeHtml(snippet ? snippet.content : "")}</textarea>
      </div>
      <div class="field">
        <label>Favori</label>
        <input type="checkbox" id="edit-favorite" ${snippet && snippet.favorite ? "checked" : ""} />
      </div>
      <div class="variables-hint">
        <strong>Variables dynamiques disponibles :</strong><br>
        ${SYSTEM_VARIABLES.map((v) => `<code>${v.id}</code> — ${v.desc}`).join("  •  ")}
        <br><br>
        Exemple : <code>Bonjour {nom}, rendez-vous le {date} à {time}.</code>
      </div>
    </div>
  `;

  document.getElementById("btn-back-to-list").addEventListener("click", () => {
    editingId = null;
    loadData().then(render);
  });
  document.getElementById("btn-save-snippet").addEventListener("click", saveSnippet);
  if (id) {
    document.getElementById("btn-delete-snippet").addEventListener("click", () => deleteSnippet(id));
  }
}

async function saveSnippet() {
  const name = document.getElementById("edit-name").value.trim();
  const trigger = document.getElementById("edit-trigger").value.trim();
  const category = document.getElementById("edit-category").value.trim() || "général";
  const description = document.getElementById("edit-description").value.trim();
  const content = document.getElementById("edit-content").value;
  const favorite = document.getElementById("edit-favorite").checked;

  if (!name) {
    toast("Le nom est requis.", { type: "error" });
    return;
  }
  if (!content) {
    toast("Le contenu est requis.", { type: "error" });
    return;
  }

  try {
    if (editingId) {
      await Snippets.put({
        id: editingId,
        name, trigger, category, description, content, favorite,
      });
    } else {
      await Snippets.add({ name, trigger, category, description, content, favorite });
    }
    editingId = null;
    await loadData();
    render();
    toast("Snippet enregistré.");
  } catch (err) {
    toast("Erreur : " + err.message, { type: "error" });
  }
}

/* ---------- Actions ---------- */

async function deleteSnippet(id) {
  if (!confirm("Supprimer ce snippet ? Cette action est irréversible.")) return;
  try {
    await Snippets.delete(id);
    await loadData();
    render();
    toast("Snippet supprimé.");
  } catch (err) {
    toast("Erreur : " + err.message, { type: "error" });
  }
}

async function duplicateSnippet(id) {
  try {
    await Snippets.duplicate(id);
    await loadData();
    render();
    toast("Snippet dupliqué.");
  } catch (err) {
    toast("Erreur : " + err.message, { type: "error" });
  }
}

async function toggleFavorite(id, current) {
  try {
    const s = await Snippets.get(id);
    await Snippets.put({ ...s, favorite: !current });
    await loadData();
    render();
  } catch (err) {
    toast("Erreur : " + err.message, { type: "error" });
  }
}

/* ---------- Import / Export ---------- */

async function handleExport() {
  try {
    const list = await Snippets.list({ limit: 1000 });
    const exportData = {
      exportedAt: new Date().toISOString(),
      version: "1.0.0",
      snippets: list.map((s) => ({
        name: s.name,
        trigger: s.trigger,
        content: s.content,
        description: s.description,
        category: s.category,
        favorite: s.favorite,
      })),
    };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `snippets-louxos-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast("Export terminé.");
  } catch (err) {
    toast("Erreur d'export : " + err.message, { type: "error" });
  }
}

async function handleImport(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!Array.isArray(data.snippets) && !Array.isArray(data)) {
      throw new Error("Format JSON non reconnu.");
    }
    const items = data.snippets || data;
    let count = 0;
    for (const item of items) {
      if (item.content) {
        await Snippets.add({
          name: item.name || "Snippet importé",
          trigger: item.trigger || "//",
          content: item.content,
          description: item.description || "",
          category: item.category || "général",
          favorite: item.favorite === true,
        });
        count++;
      }
    }
    e.target.value = "";
    await loadData();
    render();
    toast(`${count} snippet(s) importé(s).`);
  } catch (err) {
    toast("Erreur d'import : " + err.message, { type: "error" });
  }
}

/* ---------- API publique ---------- */

export const SnippetsUI = {
  async init(body, content) {
    bodyEl = body;
    contentEl = content;
    await loadData();
    render();
  },
};

window.app = window.app || {};
window.app.openSnippetEditor = (id) => { editingId = id; openEditor(id); };
window.app.deleteSnippet = deleteSnippet;
window.app.duplicateSnippet = duplicateSnippet;
window.app.toggleFavorite = toggleFavorite;

function toast(message, { type = "info", duration = 4000 } = {}) {
  if (window.app && window.app.toast) {
    window.app.toast(message, { type, duration });
  } else {
    // Fallback si l'app n'est pas encore initialisée
    const el = document.createElement("div");
    el.textContent = message;
    el.style.position = "fixed";
    el.style.top = "24px";
    el.style.right = "24px";
    el.style.padding = "12px 18px";
    el.style.borderRadius = "8px";
    el.style.background = type === "error" ? "#fef2f2" : "#ecfdf5";
    el.style.color = type === "error" ? "#dc2626" : "#065f46";
    el.style.border = `1px solid ${type === "error" ? "#fecaca" : "#a7f3d0"}`;
    el.style.zIndex = "9999";
    el.style.fontSize = "13px";
    document.body.appendChild(el);
    setTimeout(() => el.remove(), duration);
  }
}
