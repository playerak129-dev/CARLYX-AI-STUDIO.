const { InMemoryProjectStore, createProjectId } = require("./project-store");

function extractJson(text) {
  if (typeof text !== "string") throw new Error("Réponse IA vide.");
  const cleaned = text.trim().replace(/^\`\`\`(?:json)?\s*/i, "").replace(/\s*\`\`\`$/, "");
  try { return JSON.parse(cleaned); } catch {}
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Qwen n'a pas renvoyé un objet JSON exploitable.");
  return JSON.parse(cleaned.slice(start, end + 1));
}

function validatePlan(plan, project) {
  if (!plan || typeof plan !== "object" || !Array.isArray(plan.scenes) || plan.scenes.length < 1 || plan.scenes.length > 30) {
    throw new Error("Le plan généré ne contient pas une liste de scènes valide.");
  }
  const scenes = plan.scenes.map((scene, index) => {
    const durationSeconds = Number(scene.durationSeconds);
    const title = String(scene.title || "").trim();
    const visualPrompt = String(scene.visualPrompt || "").trim();
    if (!title || title.length > 120 || !visualPrompt || visualPrompt.length > 3000 ||
        !Number.isInteger(durationSeconds) || durationSeconds < 3 || durationSeconds > 30) {
      throw new Error("Une scène générée contient des données invalides. Relance la planification.");
    }
    return {
      id: createProjectId(),
      order: index + 1,
      title,
      description: String(scene.description || "").slice(0, 1200),
      durationSeconds,
      visualPrompt,
      dialogue: String(scene.dialogue || "").slice(0, 2000),
      characters: Array.isArray(scene.characters) ? scene.characters.filter(x => typeof x === "string").slice(0, 12) : [],
      status: "pending_approval",
      feedback: "",
      revision: 0
    };
  });
  return {
    logline: String(plan.logline || project.title).slice(0, 300),
    synopsis: String(plan.synopsis || "").slice(0, 3000),
    characters: Array.isArray(plan.characters) ? plan.characters.slice(0, 20) : [],
    scenes
  };
}

class ProjectOrchestrator {
  constructor({ generateText, store = new InMemoryProjectStore() }) {
    this.generateText = generateText;
    this.store = store;
  }

  async create(input) {
    const now = new Date().toISOString();
    return this.store.create({
      id: createProjectId(),
      ...input,
      status: "draft",
      logline: "",
      synopsis: "",
      characters: [],
      scenes: [],
      createdAt: now,
      updatedAt: now
    });
  }

  list() {
    return this.store.list();
  }

  get(id) {
    return this.store.get(id);
  }

  async generatePlan(id) {
    const project = await this.get(id);
    if (!project) return null;
    const prompt = [
      "Tu es directeur créatif et scénariste pour CARLYX AI STUDIO.",
      "Crée un plan de production vidéo scène par scène. Respecte exactement le brief, la langue, le format, le style, la continuité et la durée cible.",
      "Chaque scène doit durer entre 3 et 30 secondes. Le total doit approcher la durée cible.",
      "Retourne uniquement un objet JSON valide, sans Markdown, avec cette structure :",
      '{"logline":"...","synopsis":"...","characters":[{"name":"...","description":"..."}],"scenes":[{"title":"...","description":"...","durationSeconds":10,"visualPrompt":"...","dialogue":"...","characters":["..."]}]}',
      "Le prompt visuel doit décrire le cadrage, le mouvement, l'éclairage, le décor, les personnages et la continuité. Les dialogues doivent être dans la langue choisie.",
      JSON.stringify({
        title: project.title,
        brief: project.brief,
        language: project.language,
        aspectRatio: project.aspectRatio,
        visualStyle: project.visualStyle,
        continuity: project.continuity,
        targetDurationSeconds: project.durationSeconds
      })
    ].join("\n\n");

    const generated = await this.generateText([{ role: "user", content: prompt }], { maxTokens: 5000 });
    const plan = validatePlan(extractJson(generated), project);
    return this.store.update(id, current => ({
      ...current,
      logline: plan.logline,
      synopsis: plan.synopsis,
      characters: plan.characters,
      scenes: plan.scenes,
      status: "in_review",
      updatedAt: new Date().toISOString()
    }));
  }

  approveScene(projectId, sceneId) {
    const project = await this.get(projectId);
    if (!project) return { error: "Projet introuvable.", status: 404 };
    const index = project.scenes.findIndex(scene => scene.id === sceneId);
    if (index < 0) return { error: "Scène introuvable.", status: 404 };
    const scene = project.scenes[index];
    if (scene.status !== "pending_approval") return { error: "Cette scène n'attend pas une approbation.", status: 409 };
    const earlierUnapproved = project.scenes.slice(0, index).some(item => item.status !== "approved");
    if (earlierUnapproved) return { error: "Approuve les scènes dans l'ordre, une par une.", status: 409 };

    return { project: this.store.update(projectId, current => {
      current.scenes[index].status = "approved";
      current.scenes[index].approvedAt = new Date().toISOString();
      current.updatedAt = new Date().toISOString();
      if (current.scenes.every(item => item.status === "approved")) current.status = "ready_for_production";
      return current;
    }) };
  }

  async reviseScene(projectId, sceneId, feedback) {
    const project = this.get(projectId);
    if (!project) return { error: "Projet introuvable.", status: 404 };
    const index = project.scenes.findIndex(scene => scene.id === sceneId);
    if (index < 0) return { error: "Scène introuvable.", status: 404 };
    const scene = project.scenes[index];
    if (!["pending_approval", "revision_requested"].includes(scene.status)) {
      return { error: "Seule une scène en attente peut être corrigée.", status: 409 };
    }

    const prompt = [
      "Révise uniquement cette scène pour CARLYX AI STUDIO en appliquant les retours de l'utilisateur.",
      "Conserve les personnages, le ton, la langue et la continuité du projet. Retourne uniquement un objet JSON valide avec les clés title, description, durationSeconds, visualPrompt, dialogue, characters.",
      JSON.stringify({ project: { title: project.title, language: project.language, visualStyle: project.visualStyle, continuity: project.continuity }, scene, feedback })
    ].join("\n\n");
    const generated = await this.generateText([{ role: "user", content: prompt }], { maxTokens: 2200 });
    const revised = extractJson(generated);
    const durationSeconds = Number(revised.durationSeconds);
    if (!String(revised.title || "").trim() || !String(revised.visualPrompt || "").trim() ||
        !Number.isInteger(durationSeconds) || durationSeconds < 3 || durationSeconds > 30) {
      throw new Error("La correction générée par Qwen est invalide. Réessaie avec des consignes plus précises.");
    }

    return { project: this.store.update(projectId, current => {
      const target = current.scenes[index];
      target.title = String(revised.title).slice(0, 120);
      target.description = String(revised.description || "").slice(0, 1200);
      target.durationSeconds = durationSeconds;
      target.visualPrompt = String(revised.visualPrompt).slice(0, 3000);
      target.dialogue = String(revised.dialogue || "").slice(0, 2000);
      target.characters = Array.isArray(revised.characters) ? revised.characters.filter(x => typeof x === "string").slice(0, 12) : target.characters;
      target.feedback = feedback;
      target.revision += 1;
      target.status = "pending_approval";
      delete target.approvedAt;
      current.status = "in_review";
      current.updatedAt = new Date().toISOString();
      return current;
    }) };
  }
}

module.exports = { ProjectOrchestrator, extractJson, validatePlan };
