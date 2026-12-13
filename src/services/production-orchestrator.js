const { randomUUID } = require("node:crypto");
const { assembleVideo } = require("./video-assembler");

class ProductionOrchestrator {
  constructor({ projectStore, videoProvider, speechProvider, videoAssembler = assembleVideo, config = {} }) {
    this.projectStore = projectStore;
    this.videoProvider = videoProvider;
    this.speechProvider = speechProvider;
    this.config = config;
    this.videoAssembler = videoAssembler;
    this.pendingSubmissions = new Set();
    this.pendingVoice = new Set();
    this.pendingAssembly = new Set();
  }
  getProject(id) { return this.projectStore.get(id); }

  async startScene(projectId, sceneId) {
    const project = await this.getProject(projectId);
    if (!project) return { error: "Projet introuvable.", status: 404 };
    const index = project.scenes.findIndex(scene => scene.id === sceneId);
    if (index < 0) return { error: "Scène introuvable.", status: 404 };
    const scene = project.scenes[index];
    if (scene.status !== "approved") return { error: "Cette scène doit être approuvée avant son rendu.", status: 409 };
    if (project.scenes.slice(0, index).some(item => item.render?.status !== "completed")) return { error: "Les scènes doivent être générées dans l'ordre. Termine d'abord le rendu précédent.", status: 409 };
    if (scene.render && ["queued", "processing", "completed"].includes(scene.render.status)) return { error: "Un rendu existe déjà pour cette scène. Consulte son état avant d'en lancer un autre.", status: 409 };
    const lockKey = projectId + ":" + sceneId;
    if (this.pendingSubmissions.has(lockKey)) return { error: "Un envoi est déjà en cours pour cette scène.", status: 409 };
    this.pendingSubmissions.add(lockKey);
    try {
      const submitted = await this.videoProvider.submit({ prompt: scene.visualPrompt, durationSeconds: scene.durationSeconds, aspectRatio: project.aspectRatio });
      const render = {
        id: randomUUID(), providerTaskId: submitted.id, provider: this.videoProvider.config.videoProviderName,
        status: ["queued", "processing", "completed", "failed"].includes(submitted.status) ? submitted.status : "queued",
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), videoUrl: ""
      };
      const updated = await this.projectStore.update(projectId, current => {
        current.scenes[index].render = render;
        current.status = render.status === "completed" && current.scenes.every(item => item.render?.status === "completed") ? "media_ready" : "rendering";
        current.updatedAt = new Date().toISOString();
        return current;
      });
      return { project: updated, render: publicRender(render) };
    } finally { this.pendingSubmissions.delete(lockKey); }
  }

  async refreshScene(projectId, sceneId) {
    const project = await this.getProject(projectId);
    if (!project) return { error: "Projet introuvable.", status: 404 };
    const index = project.scenes.findIndex(scene => scene.id === sceneId);
    if (index < 0) return { error: "Scène introuvable.", status: 404 };
    const render = project.scenes[index].render;
    if (!render) return { error: "Aucun rendu n'a été lancé pour cette scène.", status: 404 };
    if (["completed", "failed"].includes(render.status)) return { project, render: publicRender(render) };
    const status = await this.videoProvider.status(render.providerTaskId);
    const updated = await this.projectStore.update(projectId, current => {
      const target = current.scenes[index].render;
      target.status = status.status; target.videoUrl = status.videoUrl || target.videoUrl;
      target.error = status.error || ""; target.updatedAt = new Date().toISOString();
      current.status = current.scenes.every(scene => scene.render?.status === "completed")
        ? "media_ready" : (current.scenes.some(scene => scene.render?.status === "failed") ? "render_attention" : "rendering");
      current.updatedAt = new Date().toISOString();
      return current;
    });
    return { project: updated, render: publicRender(updated.scenes[index].render) };
  }

  async getSceneVideo(projectId, sceneId) {
    const project = await this.getProject(projectId);
    if (!project) return { error: "Projet introuvable.", status: 404 };
    const scene = project.scenes.find(item => item.id === sceneId);
    if (!scene) return { error: "Scène introuvable.", status: 404 };
    if (scene.render?.status !== "completed") return { error: "La vidéo n'est pas encore prête.", status: 409 };
    return this.videoProvider.download(scene.render.providerTaskId, scene.render.videoUrl);
  }

  async generateVoice(projectId) {
    const project = await this.getProject(projectId);
    if (!project) return { error: "Projet introuvable.", status: 404 };
    if (!project.scenes.length || project.scenes.some(scene => typeof scene.dialogue !== "string" || !scene.dialogue.trim())) return { error: "Ajoute des dialogues aux scènes avant de générer la narration.", status: 409 };
    const script = project.scenes.map(scene => scene.dialogue.trim()).join("\n\n");
    if (script.length > 12000) return { error: "Le texte vocal dépasse la limite de 12 000 caractères.", status: 413 };
    if (this.pendingVoice.has(projectId)) return { error: "Une génération vocale est déjà en cours pour ce projet.", status: 409 };
    this.pendingVoice.add(projectId);
    try {
      const audio = await this.speechProvider.generate(script);
      const assetId = randomUUID();
      const createdAt = new Date().toISOString();
      await this.projectStore.saveAsset({ id: assetId, projectId, kind: "voice", ...audio, createdAt });
      const updated = await this.projectStore.update(projectId, current => {
        current.voice = { id: assetId, status: "completed", provider: "configured-speech-provider", createdAt };
        delete current.finalVideo;
        if (current.scenes.every(scene => scene.render?.status === "completed")) current.status = "media_ready";
        current.updatedAt = createdAt;
        return current;
      });
      return { project: updated, audioUrl: "/api/projects/" + projectId + "/voice/" + assetId };
    } finally { this.pendingVoice.delete(projectId); }
  }

  async getVoice(projectId, assetId) {
    return this.projectStore.getAsset(projectId, assetId);
  }

  async assembleProject(projectId) {
    const project = await this.getProject(projectId);
    if (!project) return { error: "Projet introuvable.", status: 404 };
    if (!project.scenes.length || project.scenes.some(scene => scene.render?.status !== "completed")) return { error: "Toutes les scènes doivent être générées avant l'assemblage.", status: 409 };
    if (this.pendingAssembly.has(projectId)) return { error: "Un assemblage est déjà en cours pour ce projet.", status: 409 };
    this.pendingAssembly.add(projectId);
    try {
      const orderedScenes = [...project.scenes].sort((a, b) => a.order - b.order);
      const voice = project.voice?.id ? await this.projectStore.getAsset(projectId, project.voice.id) : null;
      const assembled = await this.videoAssembler({
        clipSources: orderedScenes,
        downloadClip: scene => this.videoProvider.download(scene.render.providerTaskId, scene.render.videoUrl),
        voice, aspectRatio: project.aspectRatio,
        ffmpegPath: this.config.ffmpegPath,
        timeoutMs: this.config.assemblyTimeoutMs || 300000,
        maxOutputBytes: this.config.maxFinalVideoBytes || 120 * 1024 * 1024
      });
      const assetId = randomUUID();
      const createdAt = new Date().toISOString();
      await this.projectStore.saveAsset({ id: assetId, projectId, kind: "final_video", ...assembled, createdAt });
      const updated = await this.projectStore.update(projectId, current => {
        current.finalVideo = { id: assetId, status: "completed", contentType: assembled.contentType, size: assembled.buffer.length, createdAt };
        current.status = "exported";
        current.updatedAt = createdAt;
        return current;
      });
      return { project: updated, videoUrl: "/api/projects/" + projectId + "/final-video" };
    } finally { this.pendingAssembly.delete(projectId); }
  }

  async getFinalVideo(projectId) {
    const project = await this.getProject(projectId);
    if (!project?.finalVideo?.id) return null;
    return this.projectStore.getAsset(projectId, project.finalVideo.id);
  }
}

function publicRender(render) {
  if (!render) return null;
  const { videoUrl, ...safe } = render;
  return safe;
}
module.exports = { ProductionOrchestrator, publicRender };
