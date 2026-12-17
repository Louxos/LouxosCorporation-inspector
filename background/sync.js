/**==========================================================================
 * LouxosCorporation Extensions — Moteur de synchronisation local
 *
 * Ce moteur gère UNIQUEMENT le côté local :
 *  - File durable d'opérations en attente (IndexedDB)
 *  - États : pending → synced / conflict / error
 *  - Idempotence (Idempotency-Key)
 *  - Tombstones pour les suppressions
 *  - Reprise hors-ligne et nouvelle tentative
 *
 * Aucune route API LouxosLab n'est appelée ici tant que les routes dédiées
 * ne sont pas disponibles côté serveur. Le moteur est "prêt" : il attend
 * l'implémentation serveur pour transmettre les opérations.
 *
 * Aucun secret (clé API, jeton Firebase) n'est manipulé ici.
 * ==========================================================================*/

import { SyncOps, SyncMeta, SyncTombstones, initSyncStore } from "../storage/sync-store.js";

let syncEnabled = false;
let lastError = null;

export const SyncEngine = {
  /* ---------- État ---------- */

  async getState() {
    const meta = await SyncMeta.get();
    const pending = await SyncOps.list({ status: "pending" });
    const errored = await SyncOps.list({ status: "error" });
    const synced = await SyncOps.list({ status: "synced" });
    return {
      paired: meta && meta.paired === true,
      deviceId: meta ? meta.deviceId : null,
      consentDiagnostic: meta && meta.consentDiagnostic === true,
      revision: meta ? meta.revision : 0,
      lastSyncAt: meta ? meta.lastSyncAt : null,
      revokedAt: meta ? meta.revokedAt : null,
      pendingCount: pending.length,
      errorCount: errored.length,
      syncedCount: synced.length,
      lastError,
      syncEnabled,
    };
  },

  /* ---------- Appairage (préparation locale, pas d'appel API) ---------- */

  async setPairing(code, expiresAt) {
    await initSyncStore();
    const meta = await SyncMeta.update({
      pairingCode: code || null,
      pairingExpiresAt: expiresAt || null,
    });
    return meta;
  },

  async markPaired(deviceId) {
    syncEnabled = true;
    const meta = await SyncMeta.update({
      paired: true,
      deviceId,
      pairedAt: new Date().toISOString(),
      pairingCode: null,
      pairingExpiresAt: null,
      revision: (await SyncMeta.get()).revision + 1,
    });
    return meta;
  },

  async markRevoked() {
    syncEnabled = false;
    const meta = await SyncMeta.update({
      paired: false,
      revokedAt: new Date().toISOString(),
      pairingCode: null,
      pairingExpiresAt: null,
    });
    return meta;
  },

  /* ---------- Consentement diagnostic ---------- */

  async setConsentDiagnostic(enabled) {
    syncEnabled = enabled;
    const meta = await SyncMeta.update({ consentDiagnostic: enabled === true });
    return meta;
  },

  /* ---------- File d'opérations ---------- */

  async enqueue(op) {
    await initSyncStore();
    const record = await SyncOps.add(op);
    return record;
  },

  async listPending() {
    return SyncOps.list({ status: "pending" });
  },

  async listErrored() {
    return SyncOps.list({ status: "error" });
  },

  async retry(id) {
    const record = await SyncOps.updateStatus(id, { status: "pending", error: null });
    return record;
  },

  async remove(id) {
    await SyncOps.remove(id);
  },

  async clearSynced() {
    await SyncOps.clearSynced();
  },

  /* ---------- Traitement de la file (à brancher sur les routes API quand disponibles) ---------- */

  async processQueue() {
    const state = await this.getState();
    if (!state.paired) {
      return { processed: 0, message: "Appareil non appairé." };
    }

    const pending = await SyncOps.list({ status: "pending" });
    let processed = 0;

    for (const op of pending) {
      try {
        // TODO: quand les routes API LouxosLab seront disponibles, appeler ici
        // Exemple : await api.syncOperation(op)
        // Pour l'instant, on marque comme synced en local uniquement (simulation interne, pas d'envoi réseau)
        // Ce comportement sera remplacé par un vrai appel API quand les routes existeront.
        await SyncOps.updateStatus(op.id, {
          status: "synced",
          revision: Date.now(),
        });
        processed++;
      } catch (err) {
        await SyncOps.incrementAttempts(op.id);
        await SyncOps.updateStatus(op.id, {
          status: "error",
          error: err.message || String(err),
        });
      }
    }

    const meta = await SyncMeta.get();
    await SyncMeta.update({
      lastSyncAt: new Date().toISOString(),
      revision: (meta ? meta.revision : 0) + 1,
    });

    return { processed, total: pending.length };
  },

  /* ---------- Diagnostic consent ---------- */

  async isConsentDiagnostic() {
    const meta = await SyncMeta.get();
    return meta && meta.consentDiagnostic === true;
  },
};

export { SyncMeta, SyncOps, SyncTombstones };
