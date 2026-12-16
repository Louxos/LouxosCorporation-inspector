/**
 * LouxosCorporation Inspector — Détection et protection des données sensibles.
 *
 * Détection automatique de motifs potentiellement sensibles dans les textes
 * collectés (console, network, DOM, rapports). L'utilisateur garde la main :
 * les détections sont proposées, jamais transmises sans validation.
 *
 * Les masquages appliqués aux exports (PNG via l'éditeur, HTML/JSON via le
 * générateur de rapports) sont irréversibles sur les fichiers exportés.
 */

export const PATTERNS = [
  {
    id: "email",
    label: "Adresse e-mail",
    regex: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
    severity: "high",
  },
  {
    id: "phone",
    label: "Numéro de téléphone",
    regex: /(?:\+?\d{1,3}[\s\-.]?)?(\(?\d{1,4}\)?[\s\-.]?)\d{1,4}[\s\-.]?\d{1,4}[\s\-.]?\d{1,9}/g,
    severity: "high",
  },
  {
    id: "api_key",
    label: "Clé API / token",
    regex: /\b(?:llx_)[A-Za-z0-9\-_]{8,}\b|\b(?:sk_live|sk_test|pk_live|pk_test|ghp_|github_pat_|AIza[0-9A-Za-z\-_]{35}|[Aa]pi[_-]?[kK]ey["'\s:=]+[A-Za-z0-9\-_.]{16,})\b/g,
    severity: "critical",
  },
  {
    id: "bearer_token",
    label: "Jeton d'authentification (Bearer)",
    regex: /\bBearer\s+[A-Za-z0-9\-_=\.]+\b/g,
    severity: "critical",
  },
  {
    id: "ip_address",
    label: "Adresse IP",
    regex: /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g,
    severity: "low",
  },
  {
    id: "ssn_like",
    label: "Identifiant type numéro de sécurité sociale",
    regex: /\b\d{3}[\s-]?\d{2}[\s-]?\d{4}\b/g,
    severity: "high",
  },
];

/**
 * Détecte les données sensibles dans un texte.
 * Retourne une liste de correspondances avec positions (pour masquage).
 */
export function detectSensitiveText(text) {
  if (typeof text !== "string") return [];
  const matches = [];
  for (const pattern of PATTERNS) {
    const rx = new RegExp(pattern.regex.source, "g");
    let match;
    while ((match = rx.exec(text)) !== null) {
      matches.push({
        patternId: pattern.id,
        label: pattern.label,
        severity: pattern.severity,
        value: match[0],
        index: match.index,
        end: match.index + match[0].length,
      });
    }
  }
  // dédupliquer les intervalles identiques
  const unique = [];
  const seen = new Set();
  for (const m of matches) {
    const key = `${m.index}:${m.end}:${m.patternId}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(m);
    }
  }
  return unique.sort((a, b) => a.index - b.index);
}

/**
 * Masque les données sensibles dans un texte (remplacement irréversible).
 */
export function redactText(text, matches = null) {
  if (typeof text !== "string") return text;
  const ms = matches || detectSensitiveText(text);
  if (ms.length === 0) return text;
  const out = [];
  let cursor = 0;
  for (const m of ms) {
    if (m.index < cursor) continue; // chevauchement : garder le premier
    out.push(text.slice(cursor, m.index));
    out.push(`[${m.label.toUpperCase()} MASQUÉ]`);
    cursor = m.end;
  }
  out.push(text.slice(cursor));
  return out.join("");
}

/**
 * Masque les données sensibles d'un objet de manière récursive (chaînes de
 * caractères uniquement). Utilisé pour nettoyer les entrées console/network
 * avant stockage ou export.
 */
export function redactObject(value, matches = null) {
  if (typeof value === "string") return redactText(value, matches);
  if (Array.isArray(value)) return value.map((v) => redactObject(v, matches));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = redactObject(v, matches);
    return out;
  }
  return value;
}

/**
 * Estime si une URL contient des paramètres sensibles potentiels (token, key,
 * secret, password, email...) sans enregistrer leur valeur.
 */
export function sensitiveUrlParams(url) {
  try {
    const u = new URL(url);
    const sensitiveKeys = [
      "token", "apikey", "api_key", "key", "secret", "password", "passwd",
      "pwd", "email", "authorization", "session", "sessionid", "session_id",
      "auth", "code", "otp", "reset", "email",
    ];
    for (const [k] of u.searchParams) {
      if (sensitiveKeys.includes(k.toLowerCase())) return true;
    }
  } catch (_) {}
  return false;
}
