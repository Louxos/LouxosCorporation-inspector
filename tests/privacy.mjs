// tests/privacy.mjs
//
// Preuves de masquage des données sensibles (privacy/privacy.js).
// Vérifie la détection et le masquage irréversible des motifs sensibles :
// e-mail, téléphone, clé API / token, jeton Bearer, adresse IP,
// identifiant type numéro de sécurité sociale.

import {
  detectSensitiveText,
  redactText,
  redactObject,
  sensitiveUrlParams,
  PATTERNS,
} from "../privacy/privacy.js";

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

function report(name) {
  console.log(`\n[${name}] ${passed} réussi(s), ${failed} échec(s)`);
  return failed;
}

let totalFailed = 0;

// ---------------------------------------------------------------------------
// Groupe 1 : détection des motifs
// ---------------------------------------------------------------------------

async function groupDetection() {
  console.log("\n== Détection des données sensibles (détection seulement) ==");

  // e-mail
  const m1 = detectSensitiveText("Contact : alice@example.com");
  assert(m1.some((m) => m.patternId === "email" && m.value === "alice@example.com"), "détecte une adresse e-mail");

  // téléphone
  const m2 = detectSensitiveText("Tel : +33 1 23 45 67 89");
  assert(m2.some((m) => m.patternId === "phone"), "détecte un numéro de téléphone");

  // clé API LouxosLab (llx_)
  const m3 = detectSensitiveText("clé : llx_abcdef1234567890");
  assert(m3.some((m) => m.patternId === "api_key"), "détecte une clé API llx_");

  // jeton Bearer
  const m4 = detectSensitiveText("Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9");
  assert(m4.some((m) => m.patternId === "bearer_token"), "détecte un jeton Bearer");

  // adresse IP
  const m5 = detectSensitiveText("serveur sur 192.168.1.42");
  assert(m5.some((m) => m.patternId === "ip_address"), "détecte une adresse IPv4");

  // numéro type sécurité sociale
  const m6 = detectSensitiveText("SSN 123-45-6789");
  assert(m6.some((m) => m.patternId === "ssn_like"), "détecte un identifiant type SSN");

  // texte sans donnée sensible
  const m7 = detectSensitiveText("Rien de sensible ici, juste du texte ordinaire.");
  assert(m7.length === 0, "ne détecte rien dans un texte ordinaire");

  // pas de crash sur non-chaîne
  assert(detectSensitiveText(null).length === 0, "ne plante pas sur null");
  assert(detectSensitiveText(123).length === 0, "ne plante pas sur un nombre");

  return failed;
}

// ---------------------------------------------------------------------------
// Groupe 2 : masquage irréversible (redactText)
// ---------------------------------------------------------------------------

async function groupRedaction() {
  console.log("\n== Masquage irréversible (redactText) ==");

  const text = "Contact alice@example.com au +33 1 23 45 67 89, clé llx_abcdef1234567890, Bearer eyJtoken, IP 192.168.1.42.";
  const masked = redactText(text);

  assert(!masked.includes("alice@example.com"), "l'e-mail est masqué (plus présent en clair)");
  assert(!masked.includes("+33 1 23 45 67 89"), "le téléphone est masqué");
  assert(!masked.includes("llx_abcdef1234567890"), "la clé API est masquée");
  assert(!masked.includes("eyJtoken"), "le jeton Bearer est masqué");
  assert(!masked.includes("192.168.1.42"), "l'adresse IP est masquée");

  // le masque est lisible et irréversible : [LABEL MASQUÉ]
  assert(masked.includes("[ADRESSE E-MAIL MASQUÉ]"), "masque e-mail : [ADRESSE E-MAIL MASQUÉ]");
  assert(masked.includes("[NUMÉRO DE TÉLÉPHONE MASQUÉ]"), "masque téléphone : [NUMÉRO DE TÉLÉPHONE MASQUÉ]");
  assert(masked.includes("[CLÉ API / TOKEN MASQUÉ]"), "masque clé API : [CLÉ API / TOKEN MASQUÉ]");
  assert(masked.includes("[JETON D'AUTHENTIFICATION (BEARER) MASQUÉ]"), "masque Bearer : [JETON D'AUTHENTIFICATION (BEARER) MASQUÉ]");
  // l'adresse IP est remplacée par un masque (sa valeur n'apparaît plus en clair)
  assert(!masked.includes("192.168.1.42"), "l'adresse IP est masquée (valeur retirée du texte)");
  assert(/\[[A-Za-zÀ-ÿ \/]+ MASQUÉ\]/.test(masked), "un masque irréversible [.. MASQUÉ] est présent");

  // texte sans donnée sensible retourné tel quel
  assert(redactText("texte sain") === "texte sain", "texte sain retourné inchangé");

  // null / non-chaîne retourné tel quel
  assert(redactText(null) === null, "null retourné tel quel");

  return failed;
}

// ---------------------------------------------------------------------------
// Groupe 3 : masquage récursif d'objets (redactObject)
// ---------------------------------------------------------------------------

async function groupRedactObject() {
  console.log("\n== Masquage récursif d'objets (redactObject) ==");

  const obj = {
    user: "bob@test.fr",
    meta: {
      token: "Bearer abc123",
      ips: ["10.0.0.1", "10.0.0.2"],
    },
    list: ["sain", "llx_abcdef1234567890"],
    count: 42,
  };

  const out = redactObject(obj);

  assert(out.user.includes("[ADRESSE E-MAIL MASQUÉ]"), "masque l'e-mail à la racine");
  assert(out.meta.token.includes("[JETON D'AUTHENTIFICATION (BEARER) MASQUÉ]"), "masque le Bearer imbriqué");
  assert(!out.meta.ips[0].includes("10.0.0.1"), "masque les IP dans un tableau (valeur retirée)");
  assert(out.list[0] === "sain", "laisse les valeurs saines intactes");
  assert(out.list[1].includes("[CLÉ API / TOKEN MASQUÉ]"), "masque la clé API dans un tableau");
  assert(out.count === 42, "préserve les nombres");

  // l'objet d'origine n'est pas modifié (pas d'effet de bord)
  assert(obj.user === "bob@test.fr", "l'objet d'origine n'est pas altéré");

  return failed;
}

// ---------------------------------------------------------------------------
// Groupe 4 : détection de paramètres d'URL sensibles
// ---------------------------------------------------------------------------

async function groupUrlParams() {
  console.log("\n== Paramètres d'URL sensibles (sensitiveUrlParams) ==");

  assert(sensitiveUrlParams("https://example.com/page?token=abc123") === true, "détecte ?token=");
  assert(sensitiveUrlParams("https://example.com/page?api_key=xyz") === true, "détecte ?api_key=");
  assert(sensitiveUrlParams("https://example.com/page?password=secret") === true, "détecte ?password=");
  assert(sensitiveUrlParams("https://example.com/page?sessionid=abc") === true, "détecte ?sessionid=");
  assert(sensitiveUrlParams("https://example.com/page?lang=fr") === false, "ne détecte pas un paramètre sain");
  assert(sensitiveUrlParams("https://example.com/page") === false, "sans paramètre -> false");
  assert(sensitiveUrlParams("n'est pas une url") === false, "URL invalide -> false (pas de crash)");

  return failed;
}

// ---------------------------------------------------------------------------
// Exécution
// ---------------------------------------------------------------------------

(async () => {
  totalFailed += await groupDetection();
  totalFailed += await groupRedaction();
  totalFailed += await groupRedactObject();
  totalFailed += await groupUrlParams();

  console.log(`\n========================================`);
  console.log(`TOTAL : ${passed} réussi(s), ${totalFailed} échec(s)`);
  console.log(`========================================`);
  process.exitCode = totalFailed === 0 ? 0 : 1;
})();
