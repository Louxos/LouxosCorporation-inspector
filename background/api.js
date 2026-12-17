/**
 * Client API LouxosLab pour le service worker de l'extension.
 *
 * Base documentaire verifiée : https://louxos-lab.netlify.app/openapi.json (OpenAPI 3.1.0)
 *
 * Authentification : en-tête Authorization: Bearer <clé API llx_...>.
 * La clé est fournie par l'utilisateur, stockée dans chrome.storage.local (local seulement),
 * jamais écrite en clair dans le code source.
 *
 * Réponse d'erreur API : { requestId, error: { code, message } }.
 */

const BASE_URL = "https://louxos-lab.netlify.app";

export class LouxosLabError extends Error {
  constructor(message, { requestId, code, status, url } = {}) {
    super(message);
    this.name = "LouxosLabError";
    this.requestId = requestId || null;
    this.code = code || null;
    this.status = status || null;
    this.url = url || null;
  }
}

export class LouxosLabApi {
  constructor({ baseUrl = BASE_URL } = {}) {
    this.baseUrl = baseUrl;
  }

  /* ---------- Auth ---------- */

  async getApiKey() {
    const data = await chrome.storage.local.get(["llx_api_key"]);
    return data.llx_api_key || null;
  }

  async headers() {
    const key = await this.getApiKey();
    const h = { "Content-Type": "application/json", Accept: "application/json" };
    if (key) h.Authorization = `Bearer ${key}`;
    return h;
  }

  async _request(path, { method = "GET", body, headers = {} } = {}) {
    const url = `${this.baseUrl}${path}`;
    const h = await this.headers();
    Object.assign(h, headers);
    const init = { method, headers: h };
    if (body) init.body = JSON.stringify(body);

    let response;
    try {
      response = await fetch(url, init);
    } catch (err) {
      throw new LouxosLabError("Impossible de joindre l'API LouxosLab (réseau).", {
        url,
        status: 0,
      });
    }

    let payload = null;
    const ct = response.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      try {
        payload = await response.json();
      } catch (_) {
        payload = null;
      }
    }

    if (!response.ok) {
      const code = (payload && payload.error && payload.error.code) || "http_error";
      const message =
        (payload && payload.error && payload.error.message) ||
        `Erreur HTTP ${response.status}`;
      throw new LouxosLabError(message, {
        requestId: payload && payload.requestId ? payload.requestId : null,
        code,
        status: response.status,
        url,
      });
    }
    return payload;
  }

  /* ---------- Endpoints documentés ---------- */

  async getHealth() {
    return this._request("/api/v1/health", { method: "GET" });
  }

  /**
   * Identité du client connecté, permissions et limites.
   * Requiert une clé API valide.
   */
  async getMe() {
    return this._request("/api/v1/me", { method: "GET" });
  }

  async listProjects({ limit = 20 } = {}) {
    const qs = new URLSearchParams({ limit: String(Math.min(Math.max(limit, 1), 50)) });
    return this._request(`/api/v1/projects?${qs}`, { method: "GET" });
  }

  async getProject(id) {
    return this._request(`/api/v1/projects/${encodeURIComponent(id)}`, { method: "GET" });
  }

  async listTickets({ siteId, status, limit = 20 } = {}) {
    const qs = new URLSearchParams({ limit: String(Math.min(Math.max(limit, 1), 50)) });
    if (siteId) qs.set("siteId", siteId);
    if (status) qs.set("status", status);
    return this._request(`/api/v1/tickets?${qs}`, { method: "GET" });
  }

  async getTicket(id) {
    return this._request(`/api/v1/tickets/${encodeURIComponent(id)}`, { method: "GET" });
  }

  /**
   * Crée un ticket. Champs autorisés par le schéma TicketCreate :
   * title (requis, max 200), description (max 8000), siteId, type, priority,
   * assignedTo, tags (max 12).
   */
  async createTicket(ticket) {
    const allowed = {
      title: String(ticket.title || "").slice(0, 200),
      description: String(ticket.description || "").slice(0, 8000),
    };
    if (ticket.siteId) allowed.siteId = String(ticket.siteId);
    if (ticket.type) allowed.type = String(ticket.type);
    if (ticket.priority) allowed.priority = String(ticket.priority);
    if (ticket.assignedTo) allowed.assignedTo = String(ticket.assignedTo);
    if (Array.isArray(ticket.tags))
      allowed.tags = ticket.tags.map(String).slice(0, 12);
    return this._request("/api/v1/tickets", { method: "POST", body: allowed });
  }

  /**
   * Met à jour un ticket. Un Idempotency-Key est envoyé pour éviter les doublons
   * en cas de nouvelle tentative après échec réseau.
   */
  async updateTicket(id, fields, { idempotencyKey } = {}) {
    const allowed = {};
    const writable = ["title", "description", "priority", "type", "tags", "links", "status"];
    for (const k of writable) {
      if (fields[k] !== undefined) allowed[k] = fields[k];
    }
    if (allowed.tags) allowed.tags = allowed.tags.map(String);
    const headers = {};
    if (idempotencyKey) headers["Idempotency-Key"] = String(idempotencyKey);
    return this._request(`/api/v1/tickets/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: allowed,
      headers,
    });
  }

  /**
   * Vérifie qu'un fichier respecte la limite de 4 Mio avant envoi.
   */
  validateAttachment(file) {
    const MAX_SIZE = 4 * 1024 * 1024; // 4 Mio
    if (!file || !(file instanceof File || file instanceof Blob)) {
      throw new LouxosLabError("Fichier invalide.", { code: "invalid_file" });
    }
    if (file.size > MAX_SIZE) {
      throw new LouxosLabError(
        `Fichier trop lourd (${Math.round(file.size / 1024 / 1024)} Mio). Limite : 4 Mio.`,
        { code: "file_too_large", maxSize: MAX_SIZE }
      );
    }
    return true;
  }

  /**
   * Joigne une pièce jointe à un ticket existant.
   * Route : POST /api/v1/tickets/{id}/attachments (tickets.update, jeton Firebase, Idempotency-Key).
   * {id} est l'identifiant Firestore du ticket, pas sa clé lisible.
   */
  async postAttachment(ticketId, file, { idempotencyKey } = {}) {
    this.validateAttachment(file);

    const formData = new FormData();
    formData.append("file", file);

    const url = `${this.baseUrl}/api/v1/tickets/${encodeURIComponent(ticketId)}/attachments`;
    const h = await this.headersWithUserToken();
    if (idempotencyKey) h["Idempotency-Key"] = String(idempotencyKey);
    // Ne pas définir Content-Type : le navigateur met la boundary multipart automatiquement pour FormData.
    delete h["Content-Type"];

    let response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: h,
        body: formData,
      });
    } catch (err) {
      throw new LouxosLabError("Impossible de joindre l'API LouxosLab (réseau).", {
        url,
        status: 0,
      });
    }

    let payload = null;
    const ct = response.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      try {
        payload = await response.json();
      } catch (_) {
        payload = null;
      }
    }

    if (!response.ok) {
      const code = (payload && payload.error && payload.error.code) || "http_error";
      const message =
        (payload && payload.error && payload.error.message) ||
        `Erreur HTTP ${response.status}`;
      throw new LouxosLabError(message, {
        requestId: payload && payload.requestId ? payload.requestId : null,
        code,
        status: response.status,
        url,
      });
    }
    return payload;
  }

  async listTasks({ limit = 20 } = {}) {
    const qs = new URLSearchParams({ limit: String(Math.min(Math.max(limit, 1), 50)) });
    return this._request(`/api/v1/tasks?${qs}`, { method: "GET" });
  }

  async getTask(id) {
    return this._request(`/api/v1/tasks/${encodeURIComponent(id)}`, { method: "GET" });
  }

  async listMembers({ limit = 20 } = {}) {
    const qs = new URLSearchParams({ limit: String(Math.min(Math.max(limit, 1), 50)) });
    return this._request(`/api/v1/members?${qs}`, { method: "GET" });
  }

  async search({ q, limit = 10 } = {}) {
    if (!q || String(q).trim().length === 0)
      throw new LouxosLabError("Terme de recherche requis.");
    const qs = new URLSearchParams({
      q: String(q).slice(0, 80),
      limit: String(Math.min(Math.max(limit, 1), 25)),
    });
    return this._request(`/api/v1/search?${qs}`, { method: "GET" });
  }

  /* ---------- Sessions LouxosLab (API verifiée sur openapi.json) ---------- */

  async getFirebaseToken() {
    const data = await chrome.storage.local.get(["llx_firebase_token"]);
    return data.llx_firebase_token || null;
  }

  async setFirebaseToken(token) {
    if (token) await chrome.storage.local.set({ llx_firebase_token: String(token) });
    else await chrome.storage.local.remove(["llx_firebase_token"]);
  }

  async headersWithUserToken() {
    const h = await this.headers();
    const token = await this.getFirebaseToken();
    if (token) h["X-Louxos-User-Token"] = String(token);
    return h;
  }

  async _userRequest(path, { method = "GET", body, idempotencyKey } = {}) {
    const url = `${this.baseUrl}${path}`;
    const h = await this.headersWithUserToken();
    if (idempotencyKey) h["Idempotency-Key"] = String(idempotencyKey);
    const init = { method, headers: h };
    if (body) init.body = JSON.stringify(body);

    let response;
    try {
      response = await fetch(url, init);
    } catch (err) {
      throw new LouxosLabError("Impossible de joindre l'API LouxosLab (réseau).", {
        url,
        status: 0,
      });
    }

    let payload = null;
    const ct = response.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      try {
        payload = await response.json();
      } catch (_) {
        payload = null;
      }
    }

    if (!response.ok) {
      const code = (payload && payload.error && payload.error.code) || "http_error";
      const message =
        (payload && payload.error && payload.error.message) ||
        `Erreur HTTP ${response.status}`;
      throw new LouxosLabError(message, {
        requestId: payload && payload.requestId ? payload.requestId : null,
        code,
        status: response.status,
        url,
      });
    }
    return payload;
  }

  async listSessions({ limit = 20 } = {}) {
    const qs = new URLSearchParams({ limit: String(Math.min(Math.max(limit, 1), 50)) });
    return this._userRequest(`/api/v1/sessions?${qs}`, { method: "GET" });
  }

  async getCurrentSession() {
    return this._userRequest(`/api/v1/sessions/current`, { method: "GET" });
  }

  /**
   * Démarre une vraie session LouxosLab.
   * Body : { projectId (requis), type (dev|qa|maintenance|fix|test|other),
   * testedVersion (obligatoire si type === "qa") }.
   */
  async startSession(sessionStart) {
    const allowed = { projectId: String(sessionStart.projectId) };
    if (sessionStart.type) allowed.type = String(sessionStart.type);
    if (sessionStart.testedVersion)
      allowed.testedVersion = String(sessionStart.testedVersion);
    return this._userRequest(`/api/v1/sessions/start`, {
      method: "POST",
      body: allowed,
      idempotencyKey: crypto.randomUUID(),
    });
  }

  async pauseSession(sessionId, { reason } = {}) {
    const body = { sessionId: String(sessionId) };
    if (reason) body.reason = String(reason).slice(0, 120);
    return this._userRequest(`/api/v1/sessions/pause`, {
      method: "POST",
      body,
    });
  }

  async resumeSession(sessionId) {
    return this._userRequest(`/api/v1/sessions/resume`, {
      method: "POST",
      body: { sessionId: String(sessionId) },
    });
  }

  /**
   * Arrête et enregistre la session active.
   * Body : { sessionId, summary (max 8000), version }.
   * version est obligatoire hors QA.
   */
  async stopSession(sessionStop) {
    const body = { sessionId: String(sessionStop.sessionId) };
    if (sessionStop.summary !== undefined)
      body.summary = String(sessionStop.summary).slice(0, 8000);
    if (sessionStop.version !== undefined)
      body.version = String(sessionStop.version);
    return this._userRequest(`/api/v1/sessions/stop`, {
      method: "POST",
      body,
    });
  }
}

export const api = new LouxosLabApi();
