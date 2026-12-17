// tests/runner.mjs
//
// Lance la suite de tests automatisés avec API simulée.
// Aucun navigateur, aucun appel réseau réel requis.

import { execFileSync } from "child_process";
import path from "path";

const tests = [
  "api-simulee.mjs",
  "privacy.mjs",
  "background-handler.mjs",
];

let globalPassed = 0;
let globalFailed = 0;

for (const t of tests) {
  const file = path.join(process.cwd(), "tests", t);
  console.log(`\n########################################`);
  console.log(`# TEST : ${t}`);
  console.log(`########################################`);
  try {
    const out = execFileSync(process.execPath, [file], {
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
    });
    console.log(out);
    // extraire le total de la dernière ligne "TOTAL : N réussi(s), M échec(s)"
    const m = out.match(/TOTAL : (\d+) réussi\(s\), (\d+) échec\(s\)/);
    if (m) {
      globalPassed += Number(m[1]);
      globalFailed += Number(m[2]);
    }
  } catch (err) {
    const out = err.stdout ? err.stdout.toString() : "";
    const stderr = err.stderr ? err.stderr.toString() : "";
    console.log(out);
    console.error(stderr);
    const m = out.match(/TOTAL : (\d+) réussi\(s\), (\d+) échec\(s\)/);
    if (m) {
      globalPassed += Number(m[1]);
      globalFailed += Number(m[2]);
    } else {
      globalFailed++;
      console.error(`ÉCHEC d'exécution de ${t}`);
    }
  }
}

console.log(`\n========================================`);
console.log(`SUITE COMPLÈTE : ${globalPassed} réussi(s), ${globalFailed} échec(s)`);
console.log(`========================================`);
process.exitCode = globalFailed === 0 ? 0 : 1;
