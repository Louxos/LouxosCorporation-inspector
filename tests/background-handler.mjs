// tests/background-handler.mjs
//
// Tests automatisés des handlers du service worker (background/background.js)
// avec API simulée et stockage mocké.
// Vérifie :
//   - defaultSettings : collecte console/réseau/interactions désactivée par défaut
//   - queue:remove : suppression individuelle d'une opération en attente
//   - auth:refreshFirebase : renouvellement du jeton Firebase
//   - settings:get / settings:set

import {
  setHandler,
  clearFetchCalls,
  storageSet,
  storageClear,
  dispatchMessage,
} from "./mock-env.mjs";

// Importe le service worker (enregistre ses handlers de messages).
import "../background/background.js";

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (cond) {
    passed++;
    console.log("  PASS -", msg);
  } else {
    failed++;
    console.error("  FAIL -", msg);
  }
}

async function assertRejects(promise, msg) {
  try {
    await promise;
    assert(false, msg + " (aucune exception)");
  } catch (e) {
    assert(true, msg + " -> " + e.message);
  }
}

function report(name) {
  console.log(`\n[${name}] ${passed} réussi(s), ${failed} échec(s)`);
  return failed;
}

let totalFailed = 0;

// ---------------------------------------------------------------------------
// Groupe 1 : defaultSettings (collecte désactivée par défaut)
// ---------------------------------------------------------------------------

async function groupDefaultSettings() {
  console.log("\n== defaultSettings (collecte désactivée par défaut) ==");

  storageClear();
  clearFetchCalls();

  // Rien n'est stocké : settings:get doit renvoyer defaultSettings
  const res = await dispatchMessage({ type: "settings:get" });
  assert(res.ok === true, "settings:get renvoie ok:true");
  const s = res.settings;
  assert(s.collectConsole === false, "collectConsole === false par défaut");
  assert(s.collectNetwork === false, "collectNetwork === false par défaut");
  assert(s.collectInteractions === false, "collectInteractions === false par défaut");
  assert(s.detectPii === true, "detectPii === true par défaut");
  assert(s.maxConsoleEntries === 500, "maxConsoleEntries === 500");
  assert(s.maxNetworkEntries === 300, "maxNetworkEntries === 300");

  storageClear();
  return failed;
}

// ---------------------------------------------------------------------------
// Groupe 2 : settings:set fusionne avec defaultSettings
// ---------------------------------------------------------------------------

async function groupSettingsSet() {
  console.log("\n== settings:set ==");

  storageClear();
  storageSet("llx_settings", { collectConsole: true, collectNetwork: true });

  const res = await dispatchMessage({ type: "settings:set", settings: { collectInteractions: true } });
  assert(res.ok === true, "settings:set renvoie ok:true");
  const s = res.settings;
  assert(s.collectConsole === true, "collectConsole conservé (fusion)");
  assert(s.collectNetwork === true, "collectNetwork conservé (fusion)");
  assert(s.collectInteractions === true, "collectInteractions mis à jour");
  assert(s.detectPii === true, "d'autres clés gardent leur valeur par défaut");

  storageClear();
  return failed;
}

// ---------------------------------------------------------------------------
// Groupe 3 : queue:remove (suppression individuelle)
// ---------------------------------------------------------------------------

async function groupQueueRemove() {
  console.log("\n== queue:remove (suppression individuelle d'une opération) ==");

  storageClear();

  // Préparer une file avec 3 opérations
  await storageSet("llx_sync_queue", [
    { id: "op-1", type: "createTicket", payload: {}, createdAt: Date.now() - 2000 },
    { id: "op-2", type: "updateTicket", payload: { id: "t-1" }, createdAt: Date.now() - 1000 },
    { id: "op-3", type: "createTicket", payload: {}, createdAt: Date.now() },
  ]);

  // Supprimer op-2
  const res = await dispatchMessage({ type: "queue:remove", queueId: "op-2" });
  assert(res.ok === true, "queue:remove renvoie ok:true");
  assert(res.remaining === 2, "il reste 2 opérations après suppression");

  const list = await dispatchMessage({ type: "queue:list" });
  const ids = list.queue.map((o) => o.id);
  assert(!ids.includes("op-2"), "op-2 a été retirée de la file");
  assert(ids.includes("op-1") && ids.includes("op-3"), "op-1 et op-3 restent");

  // Tentative de supprimer un ID inexistant -> erreur
  const res2 = await dispatchMessage({ type: "queue:remove", queueId: "n'existe pas" });
  assert(res2.ok === false, "queue:remove renvoie ok:false pour un ID inconnu");
  assert(res2.error && res2.error.includes("introuvable"), "message d'erreur pertinent");

  storageClear();
  return failed;
}

// ---------------------------------------------------------------------------
// Groupe 4 : auth:refreshFirebase (renouvellement du jeton)
// ---------------------------------------------------------------------------

async function groupRefreshFirebase() {
  console.log("\n== auth:refreshFirebase (renouvellement du jeton Firebase) ==");

  storageClear();
  storageSet("llx_api_key", "llx_test_cle_12345678");

  // Simuler GET /api/v1/sessions/current (utilisé pour vérifier le jeton)
  setHandler((url, init) => {
    if (String(url).endsWith("/api/v1/sessions/current") && init.method === "GET") {
      const firebase = init.headers && (init.headers["X-Louxos-User-Token"] || init.headers["x-louxos-user-token"]);
      if (firebase === "jeton_firebase_valide") {
        return new Response(JSON.stringify({ session: { id: "sess-1", status: "online" } }), {
          status: 200, headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ error: { code: "unauthorized", message: "Jeton rejeté" } }), {
        status: 401, headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ error: { code: "not_found", message: "Route inconnue" } }), {
      status: 404, headers: { "content-type": "application/json" },
    });
  });

  // Jeton valide
  const res = await dispatchMessage({ type: "auth:refreshFirebase", token: "jeton_firebase_valide" });
  assert(res.ok === true, "jeton valide : auth:refreshFirebase renvoie ok:true");

  // Le jeton est stocké
  const state = await dispatchMessage({ type: "auth:getState" });
  assert(state.firebaseToken === true, "le jeton Firebase est marqué configuré");

  // Jeton vide -> erreur
  const resEmpty = await dispatchMessage({ type: "auth:refreshFirebase", token: "" });
  assert(resEmpty.ok === false, "jeton vide : ok:false");
  assert(resEmpty.error && resEmpty.error.includes("requis"), "message 'Jeton Firebase requis'");

  // Jeton rejeté par LouxosLab
  storageSet("llx_api_key", "llx_test_cle_12345678");
  const resBad = await dispatchMessage({ type: "auth:refreshFirebase", token: "jeton_mauvais" });
  assert(resBad.ok === false, "jeton rejeté par l'API : ok:false");

  setHandler(null);
  storageClear();
  return failed;
}

// ---------------------------------------------------------------------------
// Exécution
// ---------------------------------------------------------------------------

(async () => {
  totalFailed += await groupDefaultSettings();
  totalFailed += await groupSettingsSet();
  totalFailed += await groupQueueRemove();
  totalFailed += await groupRefreshFirebase();

  console.log(`\n========================================`);
  console.log(`TOTAL : ${passed} réussi(s), ${totalFailed} échec(s)`);
  console.log(`========================================`);
  process.exitCode = totalFailed === 0 ? 0 : 1;
})();
