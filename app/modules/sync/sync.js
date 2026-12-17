/**==========================================================================
 * LouxosCorporation Extensions — Module Synchronisation (UI)
 *
 * Préparation à la synchronisation bidirectionnelle avec LouxosLab.
 * Aucun appel réseau n'est effectué tant que les routes API dédiées ne
 * sont pas disponibles côté serveur. Pas de faux bouton de synchronisation.
 * ==========================================================================*/

import { SyncEngine, SyncMeta, SyncOps, SyncTombstones } from "../../../background/sync.js";

let containerEl = null;
let contentEl = null;

export const SyncModule = {
  async init(bodyEl, appContentEl) {
    containerEl = bodyEl;
    contentEl = appContentEl;
    await this.render();
  },

  async render() {
    const state = await SyncEngine.getState();
    const meta = await SyncMeta.get();

    containerEl.innerHTML = `
      <div class="sync-view">
        <div class="sync-header">
          <h2>Synchronisation LouxosLab</h2>
          <p class="sync-sub">
            Vos snippets, dossiers et préférences restent sur votre appareil
            jusqu'à ce que vous choisissiez de les synchroniser. Aucun secret
            n'est jamais transmis.
          </p>
        </div>

        <!-- État d'appairage -->
        <div class="sync-card">
          <div class="sync-card-header">
            <div class="sync-card-title">Appairage</div>
            <div class="sync-status ${state.paired ? "status-online" : "status-offline"}">
              <span class="status-dot"></span>
              <span>${state.paired ? "Appairé" : "Non appairé"}</span>
            </div>
          </div>

          ${state.paired
            ? `
            <div class="sync-paired-info">
              <p><strong>Identifiant appareil&nbsp;:</strong> <code>${escapeHtml(state.deviceId || "—")}</code></p>
              <p><strong>Dernière sync&nbsp;:</strong> ${state.lastSyncAt ? new Date(state.lastSyncAt).toLocaleString("fr-FR") : "Jamais"}</p>
              <p><strong>Révision&nbsp;:</strong> ${state.revision}</p>
              ${state.revokedAt ? `<p style="color: var(--danger);">Révoqué le ${new Date(state.revokedAt).toLocaleString("fr-FR")}</p>` : ""}
              <div class="sync-actions">
                <button class="btn btn-danger" id="btn-revoke">Révoquer cet appareil</button>
              </div>
            </div>
            `
            : `
            <div class="sync-pair-form">
              <p>Connectez cette extension à votre compte LouxosLab depuis l'onglet <strong>Extensions</strong> de LouxosLab.</p>
              <div class="field">
                <label for="sync-pairing-code">Code d'appairage (à usage unique)</label>
                <input type="text" id="sync-pairing-code" placeholder="ABCD-1234" maxlength="20" />
              </div>
              <div class="actions">
                <button class="btn btn-primary" id="btn-pair">Appairer l'appareil</button>
              </div>
              <p class="sync-hint">Le code est généré par LouxosLab, il expire rapidement et ne peut être utilisé qu'une seule fois.</p>
            </div>
            `
          }
        </div>

        <!-- Consentement -->
        <div class="sync-card">
          <div class="sync-card-header">
            <div class="sync-card-title">Consentement de synchronisation</div>
          </div>
          <div class="field">
            <label>
              <input type="checkbox" id="sync-consent-diagnostic" ${state.consentDiagnostic ? "checked" : ""} />
              Autoriser la synchronisation des données de diagnostic (console, réseau, interactions)
            </label>
            <p class="sync-hint">
              Désactivé par défaut. Aucun corps de requête, cookie, mot de passe
              ou en-tête d'authentification n'est jamais collecté. Cette option
              est distincte de la synchronisation des snippets et réglages.
            </p>
          </div>
        </div>

        <!-- File d'opérations -->
        <div class="sync-card">
          <div class="sync-card-header">
            <div class="sync-card-title">File de synchronisation</div>
            <div class="sync-queue-count">${state.pendingCount} en attente • ${state.errorCount} erreur(s)</div>
          </div>
          <div class="sync-queue" id="sync-queue">
            ${state.pendingCount === 0 && state.errorCount === 0
              ? `<div class="sync-empty">Aucune opération en attente.</div>`
              : `<div class="sync-actions">
                   <button class="btn btn-primary" id="btn-process">Traiter la file</button>
                   <button class="btn" id="btn-clear-synced">Effacer les synchronisées</button>
                 </div>`
            }
          </div>
          ${state.lastError ? `<div class="msg error block">${escapeHtml(state.lastError)}</div>` : ""}
        </div>

        <!-- Note sur les routes API -->
        <div class="sync-card sync-note">
          <div class="sync-card-title">État des routes API LouxosLab</div>
          <p>
            Les routes dédiées à la synchronisation (échange de code d'appairage,
            lecture/écriture de l'état sync, inventaire des installations) ne sont
            pas encore disponibles côté LouxosLab. Ce module est prêt à les
            utiliser dès qu'elles seront implémentées et documentées dans OpenAPI.
          </p>
          <p class="sync-hint">
            Aucun bouton ne prétend synchroniser tant que les routes n'existent pas.
            Vos données restent locales et sous votre contrôle.
          </p>
        </div>
      </div>
    `;

    this.attachListeners();
  },

  attachListeners() {
    // Appairage
    const btnPair = document.getElementById("btn-pair");
    if (btnPair) {
      btnPair.addEventListener("click", async () => {
        const codeInput = document.getElementById("sync-pairing-code");
        const code = codeInput.value.trim();
        if (!code) {
          this.showMsg("Saisissez un code d'appairage.", "error");
          return;
        }
        // Préparation locale : stocker le code, attendre la validation serveur
        await SyncEngine.setPairing(code, new Date(Date.now() + 10 * 60 * 1000).toISOString());
        this.showMsg("Code d'appairage enregistré. Validez la connexion depuis LouxosLab.", "info");
        await this.render();
      });
    }

    // Révocation
    const btnRevoke = document.getElementById("btn-revoke");
    if (btnRevoke) {
      btnRevoke.addEventListener("click", async () => {
        await SyncEngine.markRevoked();
        this.showMsg("Appareil révoqué. La synchronisation est arrêtée.", "info");
        await this.render();
      });
    }

    // Consentement diagnostic
    const consentInput = document.getElementById("sync-consent-diagnostic");
    if (consentInput) {
      consentInput.addEventListener("change", async () => {
        await SyncEngine.setConsentDiagnostic(consentInput.checked);
        this.showMsg(consentInput.checked
          ? "Consentement diagnostic activé."
          : "Consentement diagnostic désactivé.", "info");
      });
    }

    // Traiter la file
    const btnProcess = document.getElementById("btn-process");
    if (btnProcess) {
      btnProcess.addEventListener("click", async () => {
        const result = await SyncEngine.processQueue();
        this.showMsg(`Traitement terminé : ${result.processed}/${result.total} opération(s).`, "success");
        await this.render();
      });
    }

    // Effacer synchronisées
    const btnClear = document.getElementById("btn-clear-synced");
    if (btnClear) {
      btnClear.addEventListener("click", async () => {
        await SyncEngine.clearSynced();
        await this.render();
      });
    }
  },

  showMsg(text, kind) {
    const existing = containerEl.querySelector(".sync-msg");
    if (existing) existing.remove();
    const el = document.createElement("div");
    el.className = `sync-msg msg ${kind} block`;
    el.textContent = text;
    containerEl.insertBefore(el, containerEl.firstChild.nextSibling);
    setTimeout(() => el.remove(), 5000);
  },
};

function escapeHtml(text) {
  if (text == null) return "";
  const d = document.createElement("div");
  d.textContent = String(text);
  return d.innerHTML;
}
