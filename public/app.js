const form = document.getElementById("chatForm");
const input = document.getElementById("prompt");
const sendBtn = document.getElementById("sendBtn");
const messagesEl = document.getElementById("messages");
const welcome = document.getElementById("welcome");
const historyEl = document.getElementById("history");
const connectionText = document.getElementById("connectionText");
const statusDot = document.querySelector(".status-dot");
let messages = [];
let busy = false;
let accessToken = sessionStorage.getItem("carlyx_access_token") || "";

function addMessage(role, content, extra = "") {
  const item = document.createElement("div");
  item.className = "message " + role + (extra ? " " + extra : "");
  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.textContent = role === "user" ? "V" : "C";
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = content;
  item.append(avatar, bubble);
  messagesEl.appendChild(item);
  item.scrollIntoView({ behavior: "smooth", block: "end" });
  return bubble;
}

function updateHistory() {
  if (!messages.length) {
    historyEl.innerHTML = '<p class="empty-history">Tes conversations apparaîtront ici.</p>';
    return;
  }
  historyEl.replaceChildren();
  const row = document.createElement("div");
  row.className = "side-link";
  row.textContent = messages.find(m => m.role === "user")?.content.slice(0, 32) || "Nouvelle discussion";
  historyEl.appendChild(row);
}

function requestAccessToken() {
  if (accessToken) return accessToken;
  const entered = window.prompt("Jeton d’accès CARLYX (il restera uniquement dans cette session) :");
  if (!entered) return "";
  accessToken = entered.trim();
  if (accessToken) sessionStorage.setItem("carlyx_access_token", accessToken);
  return accessToken;
}

function clearAccessToken() {
  accessToken = "";
  sessionStorage.removeItem("carlyx_access_token");
  connectionText.textContent = "Jeton effacé · reconnecte-toi";
}

async function sendMessage(text) {
  const content = text.trim();
  if (!content || busy) return;
  const token = requestAccessToken();
  if (!token) return;
  busy = true;
  welcome.hidden = true;
  messages.push({ role: "user", content });
  addMessage("user", content);
  input.value = "";
  input.style.height = "auto";
  sendBtn.disabled = true;
  const loading = addMessage("assistant", "CARLYX réfléchit…", "typing");
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
      body: JSON.stringify({ messages })
    });
    const data = await response.json();
    loading.parentElement.remove();
    if (response.status === 401) clearAccessToken();
    if (!response.ok) {
      addMessage("assistant", data.error || "Une erreur est survenue.", "error");
    } else {
      messages.push({ role: "assistant", content: data.reply });
      addMessage("assistant", data.reply);
    }
  } catch {
    loading.parentElement.remove();
    addMessage("assistant", "Connexion impossible. Vérifie Internet puis réessaie.", "error");
  } finally {
    busy = false;
    sendBtn.disabled = false;
    input.focus();
    updateHistory();
  }
}

form.addEventListener("submit", e => { e.preventDefault(); sendMessage(input.value); });
input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 180) + "px";
});
input.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); }
});
document.querySelectorAll(".suggestion").forEach(button => {
  button.addEventListener("click", () => sendMessage(button.dataset.prompt || ""));
});
document.getElementById("newChat").addEventListener("click", resetChat);
document.getElementById("clearChat").addEventListener("click", resetChat);
document.getElementById("accessBtn").addEventListener("click", clearAccessToken);
document.getElementById("mobileMenu").addEventListener("click", () => document.getElementById("sidebar").classList.toggle("open"));

function resetChat() {
  if (busy) return;
  messages = [];
  messagesEl.replaceChildren();
  welcome.hidden = false;
  updateHistory();
  document.getElementById("sidebar").classList.remove("open");
}

fetch("/api/health").then(r => r.json()).then(data => {
  connectionText.textContent = !data.accessConfigured ? "Accès sécurisé à configurer" : (data.providerConfigured ? "Service prêt · " + data.model : "Clé Qwen à configurer");
  statusDot.classList.toggle("online", data.providerConfigured && data.accessConfigured);
}).catch(() => { connectionText.textContent = "Service indisponible"; });
