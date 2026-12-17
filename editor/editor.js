/**
 * LouxosCorporation Inspector — Éditeur de captures.
 *
 * Ouvre une capture stockée en IndexedDB (id dans l'URL), permet d'annoter et
 * d'appliquer des protections irréversibles (flou, pixelisation, masque),
 * puis enregistre le résultat PNG dans la même capture.
 */

import { Captures } from "../storage/db.js";

const params = new URLSearchParams(location.search);
const captureId = params.get("id") || null;
const isQuick = params.get("quick") === "1";

const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d", { willReadFrequently: true });
const overlay = document.createElement("canvas");
const octx = overlay.getContext("2d");
const baseCanvas = document.createElement("canvas");
const bctx = baseCanvas.getContext("2d");
const wrap = document.querySelector(".canvas-wrap");
const hint = document.getElementById("hint");
const stageInfo = document.getElementById("editor-meta");
const footerStatus = document.getElementById("footer-status");

const toolColor = document.getElementById("tool-color");
const toolWidth = document.getElementById("tool-width");
const btnUndo = document.getElementById("btn-undo");
const btnRedo = document.getElementById("btn-redo");
const btnSave = document.getElementById("btn-save");
const btnClose = document.getElementById("btn-close");
const toolBtns = document.querySelectorAll(".tool");

/* ---------- État ---------- */

let scale = 1;
let history = [];
let future = [];
const MAX_HISTORY = 25;
let currentTool = "select";
let isDrawing = false;
let startPt = { x: 0, y: 0 };
let lastPt = { x: 0, y: 0 };
let capture = null;

/* ---------- Utils ---------- */

function status(msg) { footerStatus.textContent = msg; }

function clientToInternal(x, y) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: Math.round((x - rect.left) * scale),
    y: Math.round((y - rect.top) * scale),
  };
}

function fitCanvas(naturalW, naturalH) {
  const maxW = Math.min(window.innerWidth - 40, 1600);
  const maxH = Math.min(window.innerHeight - 150, 1000);
  let w = naturalW, h = naturalH;
  if (w > maxW) { h = Math.round((h * maxW) / w); w = maxW; }
  if (h > maxH) { w = Math.round((w * maxH) / h); h = maxH; }
  canvas.style.width = w + "px";
  canvas.style.height = h + "px";
  overlay.style.width = w + "px";
  overlay.style.height = h + "px";
  overlay.width = canvas.width;
  overlay.height = canvas.height;
  baseCanvas.width = canvas.width;
  baseCanvas.height = canvas.height;
  scale = naturalW / w;
}

function snapshot() {
  if (history.length >= MAX_HISTORY) history.shift();
  history.push(canvas.toDataURL("image/png"));
  bctx.clearRect(0, 0, baseCanvas.width, baseCanvas.height);
  bctx.drawImage(canvas, 0, 0);
  future = [];
}

function restore(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      bctx.drawImage(canvas, 0, 0);
      resolve();
    };
    img.src = dataUrl;
  });
}

async function undo() {
  if (history.length === 0) return;
  future.push(canvas.toDataURL("image/png"));
  const prev = history.pop();
  await restore(prev);
  status("Annulé");
}

async function redo() {
  if (future.length === 0) return;
  future.push(canvas.toDataURL("image/png"));
  const nxt = future.pop();
  await restore(nxt);
  status("Rétabli");
}

/* ---------- Primitives de dessin ---------- */

function getColor() { return toolColor.value; }
function getWidth() { return parseInt(toolWidth.value, 10) || 4; }

function line(p0, p1, color, width) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.restore();
}

function arrow(p0, p1, color, width) {
  const head = 14;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  line(p0, p1, color, width);
  const left = { x: p1.x - head * ux + head * 0.4 * uy, y: p1.y - head * uy - head * 0.4 * ux };
  const right = { x: p1.x - head * ux - head * 0.4 * uy, y: p1.y - head * uy + head * 0.4 * ux };
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(left.x, left.y);
  ctx.lineTo(right.x, right.y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function rectFromPoints(a, b) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  };
}

function strokeRect(r, color, width) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.strokeRect(r.x, r.y, r.w, r.h);
  ctx.restore();
}

function strokeCircle(c, radius, color, width) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(c.x, c.y, radius, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.restore();
}

function blurRegion(x, y, w, h, radius) {
  const s = Math.max(2, Math.round(radius * 0.5));
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const ww = Math.min(canvas.width - x0, w);
  const hh = Math.min(canvas.height - y0, h);
  if (ww <= 0 || hh <= 0) return;
  const off = document.createElement("canvas");
  off.width = ww; off.height = hh;
  const oc = off.getContext("2d");
  oc.drawImage(canvas, x0, y0, ww, hh, 0, 0, ww, hh);
  const bc = document.createElement("canvas");
  bc.width = ww; bc.height = hh;
  const bctx2 = bc.getContext("2d");
  bctx2.filter = `blur(${s}px)`;
  bctx2.drawImage(off, 0, 0);
  ctx.drawImage(bc, 0, 0, ww, hh, x0, y0, ww, hh);
}

function pixelateRect(r) {
  const block = Math.max(4, Math.round((r.w + r.h) / 24));
  const w = Math.max(1, Math.round(r.w / block));
  const h = Math.max(1, Math.round(r.h / block));
  const t1 = document.createElement("canvas");
  t1.width = r.w; t1.height = r.h;
  t1.getContext("2d").drawImage(canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  const t2 = document.createElement("canvas");
  t2.width = w; t2.height = h;
  t2.getContext("2d").drawImage(t1, 0, 0, r.w, r.h, 0, 0, w, h);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(t2, 0, 0, w, h, r.x, r.y, r.w, r.h);
  ctx.restore();
}

function fillRectMask(r, color) {
  ctx.save();
  ctx.fillStyle = color || "rgba(0, 0, 0, 0.5)";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.restore();
}

function fillCircleMask(c, radius, color) {
  ctx.save();
  ctx.fillStyle = color || "rgba(0, 0, 0, 0.5)";
  ctx.beginPath();
  ctx.arc(c.x, c.y, radius, 0, 2 * Math.PI);
  ctx.fill();
  ctx.restore();
}

/* ---------- Chargement / sauvegarde ---------- */

async function loadCapture() {
  if (!captureId) {
    stageInfo.textContent = "Aucune capture à éditer.";
    btnSave.disabled = true;
    return;
  }
  try {
    capture = await Captures.get(captureId);
    if (!capture || !capture.dataUrl) {
      stageInfo.textContent = "Capture introuvable.";
      btnSave.disabled = true;
      return;
    }
    stageInfo.textContent =
      `${capture.title || capture.url || "Capture"} — ${new Date(capture.timestamp).toLocaleString("fr-FR")}`;
    const image = new Image();
    image.onload = () => {
      canvas.width = image.naturalWidth || image.width;
      canvas.height = image.naturalHeight || image.height;
      fitCanvas(canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0);
      snapshot();
      status("Image chargée");
    };
    image.src = capture.dataUrl;
  } catch (err) {
    stageInfo.textContent = "Erreur de chargement : " + err.message;
    btnSave.disabled = true;
  }
}

async function saveCapture() {
  if (!capture) return;
  btnSave.disabled = true;
  btnSave.textContent = "Enregistrement…";
  try {
    const dataUrl = canvas.toDataURL("image/png");
    await Captures.put({ id: capture.id, dataUrl, redacted: true });
    status(isQuick ? "Capture rapide enregistrée." : "Capture enregistrée.");
    btnSave.textContent = "Enregistrée";
    setTimeout(() => {
      try { window.close(); } catch (_) { status("Fermez cet onglet pour revenir à l'extension."); }
    }, 700);
  } catch (err) {
    status("Erreur d'enregistrement : " + err.message);
    btnSave.disabled = false;
    btnSave.textContent = "Enregistrer la capture";
  }
}

/* ---------- Interaction ---------- */

function begin(e) {
  const { x, y } = clientToInternal(e.clientX, e.clientY);
  startPt = { x, y };
  lastPt = { x, y };
  isDrawing = true;
  ctx.drawImage(baseCanvas, 0, 0);
  octx.clearRect(0, 0, overlay.width, overlay.height);

  if (currentTool === "text") {
    placeText(x, y);
    isDrawing = false;
    snapshot();
    return;
  }
}

function move(e) {
  if (!isDrawing) {
    hint.style.display = "none";
    return;
  }
  const { x, y } = clientToInternal(e.clientX, e.clientY);
  lastPt = { x, y };

  hint.style.left = (e.clientX - wrap.getBoundingClientRect().left) + "px";
  hint.style.top = (e.clientY - wrap.getBoundingClientRect().top) + "px";
  hint.style.display = "block";
  hint.style.width = getWidth() + "px";
  hint.style.height = getWidth() + "px";

  const r = rectFromPoints(startPt, lastPt);
  const color = getColor();
  const width = getWidth();

  // toujours restaurer la base validée avant l'aperçu du geste courant
  ctx.drawImage(baseCanvas, 0, 0);

  if (currentTool === "draw") {
    line(startPt, lastPt, color, width);
    bctx.drawImage(canvas, 0, 0); // nouveau base inclut le segment
    startPt = lastPt;
    status("Dessin libre");
  } else if (currentTool === "blur") {
    blurRegion(x, y, width * 2, width * 2, width);
    bctx.drawImage(canvas, 0, 0);
    status("Floutage appliqué");
  } else if (currentTool === "arrow") {
    arrow(startPt, lastPt, color, width);
  } else if (currentTool === "highlight") {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width * 3;
    ctx.globalAlpha = 0.35;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(startPt.x, startPt.y);
    ctx.lineTo(lastPt.x, lastPt.y);
    ctx.stroke();
    ctx.restore();
  } else if (currentTool === "rect") {
    strokeRect(r, color, width);
  } else if (currentTool === "circle") {
    const c = { x: (startPt.x + lastPt.x) / 2, y: (startPt.y + lastPt.y) / 2 };
    const radius = Math.hypot(lastPt.x - startPt.x, lastPt.y - startPt.y) / 2;
    strokeCircle(c, radius, color, width);
  } else if (currentTool === "blur-rect") {
    blurRegion(r.x, r.y, r.w, r.h, width);
    bctx.drawImage(canvas, 0, 0);
    status("Floutage rectangulaire appliqué");
  } else if (currentTool === "blur-circle") {
    const c = { x: (startPt.x + lastPt.x) / 2, y: (startPt.y + lastPt.y) / 2 };
    const radius = Math.hypot(lastPt.x - startPt.x, lastPt.y - startPt.y) / 2;
    blurRegion(c.x, c.y, radius * 2, radius * 2, Math.max(radius, width));
    bctx.drawImage(canvas, 0, 0);
    status("Floutage circulaire appliqué");
  } else if (currentTool === "pixelate") {
    pixelateRect(r);
    bctx.drawImage(canvas, 0, 0);
    status("Pixelisation appliquée");
  } else if (currentTool === "mask") {
    fillRectMask(r, color);
    bctx.drawImage(canvas, 0, 0);
    status("Masque opaque appliqué");
  }
}

function end() {
  if (!isDrawing) return;
  isDrawing = false;
  octx.clearRect(0, 0, overlay.width, overlay.height);
  hint.style.display = "none";
  if (currentTool === "arrow") {
    snapshot();
    status("Flèche ajoutée");
  } else if (currentTool === "highlight") {
    snapshot();
    status("Surlignage ajouté");
  } else if (currentTool === "rect") {
    snapshot();
    status("Rectangle ajouté");
  } else if (currentTool === "circle") {
    snapshot();
    status("Cercle ajouté");
  } else if (currentTool === "draw") {
    snapshot();
    status("Dessin enregistré");
  } else {
    // outils directs (blur, pixelate, masques) déjà validés à chaque frame
    snapshot();
  }
}

function placeText(x, y) {
  const text = prompt("Texte à ajouter :");
  if (!text) return;
  const size = Math.max(16, getWidth() * 4);
  ctx.save();
  ctx.font = `${size}px sans-serif`;
  ctx.fillStyle = getColor();
  ctx.fillText(text, x, y);
  ctx.restore();
  status("Texte ajouté");
}

async function resizeImage() {
  const pct = prompt("Redimensionner (pourcentage de la taille actuelle, ex. 50) :", "100");
  const v = parseFloat(pct);
  if (!v || v <= 0 || v > 500) { status("Pourcentage invalide."); return; }
  snapshot();
  const w = Math.round(canvas.width * v / 100);
  const h = Math.round(canvas.height * v / 100);
  const tmp = document.createElement("canvas");
  tmp.width = canvas.width; tmp.height = canvas.height;
  tmp.getContext("2d").drawImage(canvas, 0, 0);
  canvas.width = w; canvas.height = h;
  fitCanvas(w, h);
  ctx.drawImage(tmp, 0, 0, w, h);
  snapshot();
  status(`Redimensionné à ${v}%`);
}

/* ---------- Câblage UI ---------- */

for (const btn of toolBtns) {
  btn.addEventListener("click", () => {
    currentTool = btn.dataset.tool;
    toolBtns.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    hint.style.display = "none";
    status("Outil : " + btn.title);
  });
}

btnUndo.addEventListener("click", undo);
btnRedo.addEventListener("click", redo);
btnSave.addEventListener("click", saveCapture);
btnClose.addEventListener("click", () => {
  try { window.close(); } catch (_) { status("Fermez cet onglet pour revenir à l'extension."); }
});

document.getElementById("btn-crop").addEventListener("click", () => {
  currentTool = "crop";
  toolBtns.forEach((b) => b.classList.remove("active"));
  status("Recadrage : tracez un rectangle, il sera appliqué à la relâche.");
});

// bouton Redimensionner (ajouté si absent du markup)
let btnResize = document.getElementById("btn-resize");
if (!btnResize) {
  btnResize = document.createElement("button");
  btnResize.id = "btn-resize";
  btnResize.className = "t-btn";
  btnResize.textContent = "Redimensionner";
  btnResize.title = "Redimensionner l'image";
  const group = document.querySelector(".t-group:nth-child(3)");
  if (group) group.appendChild(btnResize);
}
btnResize.addEventListener("click", resizeImage);

// recadrage one-shot à la relâche
window.addEventListener("pointerup", (e) => {
  if (!isDrawing) return;
  if (currentTool === "crop") {
    const { x, y } = clientToInternal(e.clientX, e.clientY);
    const r = rectFromPoints(startPt, { x, y });
    if (r.w > 5 && r.h > 5) {
      snapshot();
      const imgData = ctx.getImageData(r.x, r.y, r.w, r.h);
      canvas.width = r.w; canvas.height = r.h;
      fitCanvas(r.w, r.h);
      ctx.putImageData(imgData, 0, 0);
      snapshot();
      status("Image recadrée");
    } else {
      status("Sélection trop petite.");
    }
  }
  end();
});

canvas.addEventListener("pointerdown", begin);
canvas.addEventListener("pointermove", move);

loadCapture();
