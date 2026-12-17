/**
 * LouxosCorporation Inspector — Page d'accueil / Onboarding.
 * S'ouvre automatiquement à l'installation de l'extension.
 * Permet d'enregistrer la clé API LouxosLab et le jeton Firebase.
 */

function sendMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(response);
      }
    });
  });
}

function setMsg(el, text, kind) {
  if (!el) return;
  el.textContent = text;
  el.className = "msg" + (kind ? " " + kind : "");
  el.style.display = text ? "block" : "none";
}

const apiKeyInput = document.getElementById("api-key");
const firebaseTokenInput = document.getElementById("firebase-token");
const btnSave = document.getElementById("btn-save");
const btnSkip = document.getElementById("btn-skip");
const formMsg = document.getElementById("form-msg");
const linkDoc = document.getElementById("link-doc");

btnSave.addEventListener("click", async () => {
  const key = apiKeyInput.value.trim();
  const token = firebaseTokenInput.value.trim();

  if (!key) {
    setMsg(formMsg, "Saisissez votre clé API LouxosLab (llx_…).", "error");
    return;
  }
  if (!key.startsWith("llx_")) {
    setMsg(formMsg, "La clé API doit commencer par llx_.", "error");
    return;
  }
  if (!token) {
    setMsg(formMsg, "Saisissez le jeton Firebase (X-Louxos-User-Token).", "error");
    return;
  }

  btnSave.disabled = true;
  btnSave.textContent = "Enregistrement…";
  try {
    const res1 = await sendMessage({ type: "auth:setKey", apiKey: key });
    if (!res1.ok) {
      setMsg(formMsg, res1.error || "Échec de la clé API.", "error");
      return;
    }

    const res2 = await sendMessage({ type: "auth:setFirebaseToken", token: token });
    if (!res2.ok) {
      setMsg(formMsg, res2.error || "Échec du jeton Firebase.", "error");
      return;
    }

    setMsg(formMsg, "Connexion enregistrée avec succès. Vous pouvez fermer cet onglet et utiliser l'extension.", "success");
    btnSave.textContent = "Enregistré";
  } catch (err) {
    setMsg(formMsg, err.message || "Erreur inconnue.", "error");
  } finally {
    btnSave.disabled = false;
  }
});

btnSkip.addEventListener("click", () => {
  setMsg(formMsg, "");
  apiKeyInput.value = "";
  firebaseTokenInput.value = "";
});

linkDoc.addEventListener("click", (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: chrome.runtime.getURL("LOUXOSLAB_INTEGRATION.md") });
});
