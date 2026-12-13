const form = document.getElementById("chatForm");
const input = document.getElementById("prompt");
const sendBtn = document.getElementById("sendBtn");
const messagesEl = document.getElementById("messages");
const welcome = document.getElementById("welcome");
const historyEl = document.getElementById("history");
const connectionText = document.getElementById("connectionText");
const statusDot = document.querySelector(".status-dot");
const chatArea = document.getElementById("chatArea");
const studioArea = document.getElementById("studioArea");
const composerWrap = document.getElementById("composerWrap");
let messages = [];
let busy = false;
let accessToken = sessionStorage.getItem("carlyx_access_token") || "";
let selectedProjectId = "";
let videoReady = false;
let voiceReady = false;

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

async function apiFetch(url, options = {}) {
  const token = requestAccessToken();
  if (!token) throw new Error("Jeton d'accès requis.");
  const headers = { ...(options.headers || {}), Authorization: "Bearer " + token };
  if (options.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  const response = await fetch(url, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) clearAccessToken();
  if (!response.ok) throw new Error(data.error || "La requête a échoué.");
  return data;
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
    if (!response.ok) addMessage("assistant", data.error || "Une erreur est survenue.", "error");
    else {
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

function showWorkspace(workspace) {
  const studio = workspace === "studio";
  chatArea.hidden = studio;
  studioArea.hidden = !studio;
  composerWrap.hidden = studio;
  document.getElementById("assistantNav").classList.toggle("active", !studio);
  document.getElementById("studioNav").classList.toggle("active", studio);
  document.getElementById("topTitle").innerHTML = studio ? "Studio de projets <span class=\"model-pill\">QWEN PLANNER</span>" : "Assistant <span class=\"model-pill\">QWEN CLOUD</span>";
  document.getElementById("sidebar").classList.remove("open");
  if (studio) refreshProjects();
}

async function fetchMedia(url) {
  const token = requestAccessToken();
  if (!token) throw new Error("Jeton d'accès requis.");
  const response = await fetch(url, { headers: { Authorization: "Bearer " + token } });
  if (response.status === 401) clearAccessToken();
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Le média ne peut pas être chargé.");
  }
  return response.blob();
}

function createText(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = value || "";
  return node;
}

async function refreshProjects() {
  const list = document.getElementById("projectList");
  list.replaceChildren(createText("p", "empty-state", "Chargement des projets…"));
  try {
    const data = await apiFetch("/api/projects");
    list.replaceChildren();
    if (!data.projects.length) list.append(createText("p", "empty-state", "Aucun projet pour le moment."));
    data.projects.forEach(project => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "project-list-item" + (project.id === selectedProjectId ? " selected" : "");
      button.append(createText("strong", "", project.title), createText("small", "", project.status + " · " + project.scenes.length + " scène(s)"));
      button.addEventListener("click", () => loadProject(project.id));
      list.append(button);
    });
    if (selectedProjectId) await loadProject(selectedProjectId, false);
  } catch (error) {
    list.replaceChildren(createText("p", "error-text", error.message));
  }
}

async function loadProject(id, updateList = true) {
  selectedProjectId = id;
  try {
    const data = await apiFetch("/api/projects/" + encodeURIComponent(id));
    renderProject(data.project);
    if (updateList) refreshProjects();
  } catch (error) {
    document.getElementById("projectDetails").replaceChildren(createText("p", "error-text", error.message));
  }
}

function renderProject(project) {
  const panel = document.getElementById("projectDetails");
  panel.replaceChildren();
  panel.append(createText("p", "eyebrow", "DOSSIER DE PRODUCTION"));
  panel.append(createText("h2", "", project.title));
  panel.append(createText("p", "project-status", project.status.replaceAll("_", " ")));
  if (project.logline) panel.append(createText("p", "project-logline", project.logline));
  if (project.synopsis) panel.append(createText("p", "project-synopsis", project.synopsis));
  if (!project.scenes.length) {
    const planButton = createText("button", "primary-btn", "Générer le plan avec Qwen");
    planButton.type = "button";
    planButton.addEventListener("click", async () => {
      planButton.disabled = true;
      planButton.textContent = "Qwen prépare les scènes…";
      try {
        const data = await apiFetch("/api/projects/" + project.id + "/plan", { method: "POST" });
        renderProject(data.project);
        refreshProjects();
      } catch (error) {
        planButton.disabled = false;
        planButton.textContent = "Réessayer la planification";
        panel.append(createText("p", "error-text", error.message));
      }
    });
    panel.append(planButton);
    return;
  }

  panel.append(createText("h3", "scene-section-title", "Scénario · " + project.scenes.length + " scènes"));
  const firstUnapproved = project.scenes.findIndex(scene => scene.status !== "approved");
  project.scenes.forEach((scene, index) => {
    const card = createText("article", "scene-card", "");
    const heading = document.createElement("div");
    heading.className = "scene-heading";
    heading.append(createText("strong", "", "SCÈNE " + String(scene.order).padStart(2, "0") + " — " + scene.title));
    heading.append(createText("span", "scene-state " + (scene.status === "approved" ? "approved" : ""), scene.status === "approved" ? "APPROUVÉE" : "À VALIDER"));
    card.append(heading);
    card.append(createText("p", "scene-description", scene.description));
    card.append(createText("p", "scene-meta", scene.durationSeconds + " secondes · " + (scene.revision ? "Version " + (scene.revision + 1) : "Version initiale")));
    card.append(createText("p", "scene-prompt", scene.visualPrompt));
    if (scene.dialogue) card.append(createText("p", "scene-dialogue", "Dialogue : " + scene.dialogue));
    if (scene.feedback) card.append(createText("p", "scene-feedback", "Retour précédent : " + scene.feedback));
    if (scene.status !== "approved") {
      const actions = document.createElement("div");
      actions.className = "scene-actions";
      const approve = createText("button", "small-primary", "Approuver");
      approve.type = "button";
      approve.disabled = index !== firstUnapproved;
      approve.title = approve.disabled ? "Valide les scènes dans l'ordre." : "Approuver cette scène";
      approve.addEventListener("click", async () => {
        approve.disabled = true;
        try {
          const data = await apiFetch("/api/projects/" + project.id + "/scenes/" + scene.id + "/approve", { method: "POST" });
          renderProject(data.project);
          refreshProjects();
        } catch (error) {
          approve.disabled = false;
          panel.append(createText("p", "error-text", error.message));
        }
      });
      const revise = createText("button", "small-secondary", "Demander une correction");
      revise.type = "button";
      revise.addEventListener("click", async () => {
        const feedback = window.prompt("Décris précisément la correction souhaitée pour cette scène :");
        if (!feedback || !feedback.trim()) return;
        revise.disabled = true;
        revise.textContent = "Correction en cours…";
        try {
          const data = await apiFetch("/api/projects/" + project.id + "/scenes/" + scene.id + "/revise", {
            method: "POST", body: JSON.stringify({ feedback })
          });
          renderProject(data.project);
        } catch (error) {
          revise.disabled = false;
          revise.textContent = "Demander une correction";
          panel.append(createText("p", "error-text", error.message));
        }
      });
      actions.append(approve, revise);
      card.append(actions);
    }
    if (scene.status === "approved") {
      const production = document.createElement("div");
      production.className = "scene-actions";
      if (!scene.render) {
        const renderButton = createText("button", "small-primary", videoReady ? "Lancer le rendu vidéo" : "Fournisseur vidéo non configuré");
        renderButton.type = "button";
        renderButton.disabled = !videoReady;
        renderButton.addEventListener("click", async () => {
          renderButton.disabled = true;
          renderButton.textContent = "Envoi au fournisseur…";
          try {
            const data = await apiFetch("/api/projects/" + project.id + "/scenes/" + scene.id + "/render", { method: "POST" });
            renderProject(data.project);
            refreshProjects();
          } catch (error) {
            renderButton.disabled = !videoReady;
            renderButton.textContent = "Réessayer le rendu";
            panel.append(createText("p", "error-text", error.message));
          }
        });
        production.append(renderButton);
      } else {
        production.append(createText("span", "render-status", "Rendu : " + scene.render.status));
        if (["queued", "processing"].includes(scene.render.status)) {
          const refresh = createText("button", "small-secondary", "Actualiser l'état");
          refresh.type = "button";
          refresh.addEventListener("click", async () => {
            refresh.disabled = true;
            try {
              const data = await apiFetch("/api/projects/" + project.id + "/scenes/" + scene.id + "/render");
              renderProject(data.project);
            } catch (error) {
              refresh.disabled = false;
              panel.append(createText("p", "error-text", error.message));
            }
          });
          production.append(refresh);
        }
        if (scene.render.status === "completed") {
          const play = createText("button", "small-secondary", "Lire la vidéo");
          play.type = "button";
          play.addEventListener("click", async () => {
            play.disabled = true;
            play.textContent = "Chargement…";
            try {
              const media = await fetchMedia("/api/projects/" + project.id + "/scenes/" + scene.id + "/video");
              const player = document.createElement("video");
              player.className = "scene-video";
              player.controls = true;
              player.playsInline = true;
              player.src = URL.createObjectURL(media);
              card.append(player);
              play.remove();
            } catch (error) {
              play.disabled = false;
              play.textContent = "Réessayer la lecture";
              card.append(createText("p", "error-text", error.message));
            }
          });
          production.append(play);
        }
        if (scene.render.status === "failed") production.append(createText("span", "error-text", scene.render.error || "Échec du rendu."));
      }
      card.append(production);
    }
    panel.append(card);
  });
  if (project.status === "ready_for_production") panel.append(createText("p", "success-text", "Toutes les scènes sont approuvées. Tu peux maintenant lancer les rendus, une scène après l'autre."));
  const allRendered = project.scenes.length > 0 && project.scenes.every(scene => scene.render?.status === "completed");
  if (allRendered) {
    panel.append(createText("p", "success-text", "Toutes les scènes ont été générées. Les fichiers sont disponibles individuellement."));
    if (voiceReady && project.voice?.status === "completed" && project.voice.id) {
      const playVoice = createText("button", "small-secondary", "Écouter la narration");
      playVoice.type = "button";
      playVoice.addEventListener("click", async () => {
        playVoice.disabled = true;
        try {
          const audio = await fetchMedia("/api/projects/" + project.id + "/voice/" + project.voice.id);
          const player = document.createElement("audio");
          player.controls = true;
          player.className = "voice-player";
          player.src = URL.createObjectURL(audio);
          panel.append(player);
          playVoice.disabled = false;
        } catch (error) {
          playVoice.disabled = false;
          panel.append(createText("p", "error-text", error.message));
        }
      });
      panel.append(playVoice);
    }
    if (voiceReady && project.scenes.some(scene => scene.dialogue && scene.dialogue.trim())) {
      const voiceButton = createText("button", "small-primary", project.voice?.status === "completed" ? "Régénérer la narration" : "Générer la voix off");
      voiceButton.type = "button";
      voiceButton.addEventListener("click", async () => {
        voiceButton.disabled = true;
        voiceButton.textContent = "Génération de la voix…";
        try {
          const data = await apiFetch("/api/projects/" + project.id + "/voice", { method: "POST" });
          renderProject(data.project);
          const audio = await fetchMedia(data.audioUrl);
          const player = document.createElement("audio");
          player.controls = true;
          player.className = "voice-player";
          player.src = URL.createObjectURL(audio);
          panel.append(player);
        } catch (error) {
          voiceButton.disabled = false;
          voiceButton.textContent = "Réessayer la voix off";
          panel.append(createText("p", "error-text", error.message));
        }
      });
      panel.append(voiceButton);
    } else if (!voiceReady) {
      panel.append(createText("p", "form-note", "Voix off indisponible : configure un fournisseur vocal compatible."));
    }
    if (project.finalVideo?.status === "completed") {
      const playFinal = createText("button", "small-primary", "Lire le film final");
      playFinal.type = "button";
      playFinal.addEventListener("click", async () => {
        playFinal.disabled = true;
        try {
          const media = await fetchMedia("/api/projects/" + project.id + "/final-video");
          const player = document.createElement("video");
          player.className = "scene-video";
          player.controls = true;
          player.playsInline = true;
          player.src = URL.createObjectURL(media);
          panel.append(player);
        } catch (error) {
          panel.append(createText("p", "error-text", error.message));
        } finally { playFinal.disabled = false; }
      });
      panel.append(playFinal);
    } else {
      const assembleButton = createText("button", "small-primary", "Assembler le film final");
      assembleButton.type = "button";
      assembleButton.addEventListener("click", async () => {
        assembleButton.disabled = true;
        assembleButton.textContent = "Assemblage FFmpeg en cours…";
        try {
          const result = await apiFetch("/api/projects/" + project.id + "/assemble", { method: "POST" });
          renderProject(result.project);
          const media = await fetchMedia(result.videoUrl);
          const player = document.createElement("video");
          player.className = "scene-video";
          player.controls = true;
          player.playsInline = true;
          player.src = URL.createObjectURL(media);
          panel.append(player);
        } catch (error) {
          assembleButton.disabled = false;
          assembleButton.textContent = "Réessayer l'assemblage";
          panel.append(createText("p", "error-text", error.message));
        }
      });
      panel.append(assembleButton);
    }
  }
}

document.getElementById("newProjectForm").addEventListener("submit", async event => {
  event.preventDefault();
  const button = document.getElementById("createProjectBtn");
  button.disabled = true;
  button.textContent = "Création du projet…";
  const payload = {
    title: document.getElementById("projectTitle").value,
    brief: document.getElementById("projectBrief").value,
    language: document.getElementById("projectLanguage").value,
    aspectRatio: document.getElementById("projectRatio").value,
    visualStyle: document.getElementById("projectStyle").value,
    durationSeconds: Number(document.getElementById("projectDuration").value),
    continuity: document.getElementById("projectContinuity").value
  };
  try {
    const created = await apiFetch("/api/projects", { method: "POST", body: JSON.stringify(payload) });
    selectedProjectId = created.project.id;
    document.getElementById("projectDetails").replaceChildren(createText("p", "empty-state", "Projet créé. Qwen prépare maintenant le plan…"));
    await refreshProjects();
    const planned = await apiFetch("/api/projects/" + selectedProjectId + "/plan", { method: "POST" });
    renderProject(planned.project);
    await refreshProjects();
  } catch (error) {
    document.getElementById("projectDetails").replaceChildren(createText("p", "error-text", error.message));
  } finally {
    button.disabled = false;
    button.textContent = "Créer et générer le plan";
  }
});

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
document.getElementById("assistantNav").addEventListener("click", () => showWorkspace("assistant"));
document.getElementById("studioNav").addEventListener("click", () => showWorkspace("studio"));
document.getElementById("refreshProjects").addEventListener("click", refreshProjects);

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
  videoReady = Boolean(data.videoProviderConfigured);
  voiceReady = Boolean(data.voiceProviderConfigured);
}).catch(() => { connectionText.textContent = "Service indisponible"; });
