// tests/api-simulee.mjs
//
// Tests automatisés du client API LouxosLab (background/api.js) avec une API
// simulée. Aucun appel réseau réel. Vérifie :
//   - validateAttachment (limite 4 Mio)
//   - postAttachment (POST /api/v1/tickets/{id}/attachments, jeton Firebase,
//     Idempotency-Key, FormData multipart)
//   - headers / headersWithUserToken (Authorization + X-Louxos-User-Token)
//   - getApiKey (lecture stockage)

import {
  setHandler,
  getFetchCalls,
  clearFetchCalls,
  storageSet,
  storageClear,
  lastFetchCall,
} from "./mock-env.mjs";
import { api, LouxosLabApi, LouxosLabError } from "../background/api.js";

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

async function assertRejects(fn, msg) {
  try {
    const result = typeof fn === "function" ? fn() : fn;
    if (result && typeof result.then === "function") await result;
    assert(false, msg + " (aucune exception levée)");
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
// Groupe 1 : validateAttachment
// ---------------------------------------------------------------------------

async function groupValidateAttachment() {
  console.log("\n== validateAttachment (limite 4 Mio) ==");

  const fourMio = 4 * 1024 * 1024;

  // fichier valide (3 Mio, < 4 Mio)
  const smallFile = new File(["x".repeat(3 * 1024 * 1024)], "petit.txt", { type: "text/plain" });
  assert(api.validateAttachment(smallFile) === true, "accepte un fichier de 3 Mio (<= 4 Mio)");

  // fichier exactement à la limite (4 Mio) -> accepté
  const limitFile = new File(["x".repeat(fourMio)], "limite.txt", { type: "text/plain" });
  assert(api.validateAttachment(limitFile) === true, "accepte un fichier de exactement 4 Mio");

  // fichier trop lourd (5 Mio)
  const bigFile = new File(["x".repeat(5 * 1024 * 1024)], "gros.txt", { type: "text/plain" });
  await assertRejects(
    () => api.validateAttachment(bigFile),
    "rejette un fichier de 5 Mio (> 4 Mio)"
  );

  // null
  await assertRejects(
    () => api.validateAttachment(null),
    "rejette null"
  );

  // une chaîne de caractères (ni File ni Blob)
  await assertRejects(
    () => api.validateAttachment("pas un fichier"),
    "rejette une chaîne de caractères"
  );

  // message d'erreur code file_too_large
  try {
    api.validateAttachment(bigFile);
    assert(false, "code file_too_large (aucune exception)");
  } catch (e) {
    assert(e instanceof LouxosLabError && e.code === "file_too_large", "code file_too_large renseigné");
  }

  return failed;
}

// ---------------------------------------------------------------------------
// Groupe 2 : postAttachment avec API simulée
// ---------------------------------------------------------------------------

async function groupPostAttachment() {
  console.log("\n== postAttachment (route POST /api/v1/tickets/{id}/attachments) ==");

  storageClear();
  clearFetchCalls();
  storageSet("llx_api_key", "llx_test_cle_12345678");
  storageSet("llx_firebase_token", "firebase_jwt_simule");

  // Handler d'API simulé
  setHandler((url, init) => {
    const u = String(url);
    if (u.endsWith("/api/v1/tickets/ticket-abc/attachments") && init.method === "POST") {
      const auth = init.headers && (init.headers.Authorization || init.headers.authorization);
      const firebase = init.headers && (init.headers["X-Louxos-User-Token"] || init.headers["x-louxos-user-token"]);
      const hasFile = init.body && init.body instanceof FormData;
      if (!auth || !auth.startsWith("Bearer llx_")) {
        return new Response(JSON.stringify({ error: { code: "unauthorized", message: "Clé invalide" } }), {
          status: 401, headers: { "content-type": "application/json" },
        });
      }
      if (!firebase) {
        return new Response(JSON.stringify({ error: { code: "forbidden", message: "Jeton Firebase manquant" } }), {
          status: 403, headers: { "content-type": "application/json" },
        });
      }
      if (!hasFile) {
        return new Response(JSON.stringify({ error: { code: "invalid_body", message: "Fichier manquant" } }), {
          status: 422, headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ ok: true, attachment: { id: "att-1", name: "capture.png", size: 1234 } }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    }
    if (u.endsWith("/api/v1/tickets/ticket-inconnu/attachments") && init.method === "POST") {
      return new Response(JSON.stringify({ error: { code: "not_found", message: "Ticket introuvable" } }), {
        status: 404, headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ error: { code: "not_found", message: "Route inconnue" } }), {
      status: 404, headers: { "content-type": "application/json" },
    });
  });

  const file = new File(["contenu fictif de capture"], "capture.png", { type: "image/png" });

  // 1. appel réussi : retourne l'attachment
  const result = await api.postAttachment("ticket-abc", file);
  assert(result.ok === true, "postAttachment renvoie ok:true en cas de succès");
  assert(result.attachment && result.attachment.id === "att-1", "postAttachment renvoie les métadonnées de l'attachment");

  const call = lastFetchCall();
  assert(call && call.url.endsWith("/api/v1/tickets/ticket-abc/attachments"), "URL de la requête : /api/v1/tickets/{id}/attachments");
  assert(call && call.init.method === "POST", "méthode HTTP : POST");
  assert(call && call.init.body instanceof FormData, "corps : FormData (multipart)");

  // 2. en-têtes : Authorization Bearer + X-Louxos-User-Token
  const h = call.init.headers;
  assert(h && (h.Authorization || h.authorization) === "Bearer llx_test_cle_12345678", "en-tête Authorization: Bearer <clé API>");
  assert(
    h && (h["X-Louxos-User-Token"] || h["x-louxos-user-token"]) === "firebase_jwt_simule",
    "en-tête X-Louxos-User-Token : jeton Firebase"
  );

  // 3. Content-Type absent (boundary multipart gérée par le navigateur)
  assert(!h || !("content-type" in h) && !h["Content-Type"], "Content-Type absent (boundary multipart auto)");

  // 4. Idempotency-Key transmis
  const key = "idem-abc-123";
  await api.postAttachment("ticket-abc", file, { idempotencyKey: key });
  const call2 = lastFetchCall();
  assert(call2 && call2.init.headers && call2.init.headers["Idempotency-Key"] === key, "Idempotency-Key transmis");

  // 5. erreur 404 -> LouxosLabError
  await assertRejects(
    api.postAttachment("ticket-inconnu", file),
    "ticket inconnu lève LouxosLabError (404)"
  );

  // 6. pas de clé API -> headers() sans Authorization (le simulateur renvoie 401)
  storageClear();
  await assertRejects(
    api.postAttachment("ticket-abc", file),
    "absence de clé API lève une erreur (401 simulé)"
  );

  setHandler(null);
  storageClear();
  return failed;
}

// ---------------------------------------------------------------------------
// Groupe 3 : headers / headersWithUserToken
// ---------------------------------------------------------------------------

async function groupHeaders() {
  console.log("\n== headers / headersWithUserToken ==");

  storageClear();
  storageSet("llx_api_key", "llx_test_cle_12345678");
  storageSet("llx_firebase_token", "jeton_firebase_simule");

  const h1 = await api.headers();
  assert((h1.Authorization || h1.authorization) === "Bearer llx_test_cle_12345678", "headers() inclut Authorization: Bearer");
  assert(h1["Content-Type"] === "application/json", "headers() inclut Content-Type: application/json");
  assert(!h1["X-Louxos-User-Token"], "headers() seul n'inclut pas X-Louxos-User-Token");

  const h2 = await api.headersWithUserToken();
  assert((h2.Authorization || h2.authorization) === "Bearer llx_test_cle_12345678", "headersWithUserToken inclut Authorization");
  assert(h2["X-Louxos-User-Token"] === "jeton_firebase_simule", "headersWithUserToken inclut X-Louxos-User-Token");

  // pas de jeton Firebase
  storageClear();
  storageSet("llx_api_key", "llx_test_cle_12345678");
  const h3 = await api.headersWithUserToken();
  assert(!h3["X-Louxos-User-Token"], "sans jeton Firebase, X-Louxos-User-Token absent");

  storageClear();
  return failed;
}

// ---------------------------------------------------------------------------
// Groupe 4 : getApiKey (stockage)
// ---------------------------------------------------------------------------

async function groupGetApiKey() {
  console.log("\n== getApiKey (stockage local) ==");

  storageClear();
  assert(await api.getApiKey() === null, "retourne null si aucune clé stockée");

  storageSet("llx_api_key", "llx_cle_stockage");
  assert(await api.getApiKey() === "llx_cle_stockage", "retourne la clé stockée");

  storageClear();
  return failed;
}

// ---------------------------------------------------------------------------
// Exécution
// ---------------------------------------------------------------------------

(async () => {
  totalFailed += await groupValidateAttachment();
  totalFailed += await groupPostAttachment();
  totalFailed += await groupHeaders();
  totalFailed += await groupGetApiKey();

  console.log(`\n========================================`);
  console.log(`TOTAL : ${passed} réussi(s), ${totalFailed} échec(s)`);
  console.log(`========================================`);
  process.exitCode = totalFailed === 0 ? 0 : 1;
})();
