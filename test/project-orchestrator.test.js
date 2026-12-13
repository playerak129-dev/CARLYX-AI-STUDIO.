const { test } = require("node:test");
const assert = require("node:assert/strict");
const { ProjectOrchestrator, extractJson } = require("../src/services/project-orchestrator");
const { validateProjectInput } = require("../src/validation/projects");

const input = {
  title: "Mini-série test",
  brief: "Une histoire de famille, de secret et de seconde chance dans une ville côtière.",
  language: "fr",
  aspectRatio: "9:16",
  visualStyle: "cinéma réaliste",
  continuity: "strict",
  durationSeconds: 20
};
const plan = {
  logline: "Un secret bouleverse une famille.",
  synopsis: "Deux scènes racontent le début du conflit.",
  characters: [{ name: "Maya", description: "Jeune femme déterminée." }],
  scenes: [
    { title: "Le retour", description: "Maya revient chez elle.", durationSeconds: 10, visualPrompt: "Plan cinématographique de Maya devant sa maison.", dialogue: "Je suis rentrée.", characters: ["Maya"] },
    { title: "La lettre", description: "Elle découvre une lettre.", durationSeconds: 10, visualPrompt: "Gros plan sur une lettre dans ses mains.", dialogue: "Qu'est-ce que c'est ?", characters: ["Maya"] }
  ]
};

test("project input rejects missing brief and accepts supported settings", () => {
  assert.ok(validateProjectInput({ title: "x", brief: "court" }).error);
  const valid = validateProjectInput(input);
  assert.equal(valid.value.language, "fr");
  assert.equal(valid.value.durationSeconds, 20);
});

test("extractJson handles a fenced JSON response", () => {
  assert.deepEqual(extractJson("```json\n{\"ok\":true}\n```"), { ok: true });
});

test("orchestrator plans, enforces sequential approvals and completes the project", async () => {
  const orchestrator = new ProjectOrchestrator({ generateText: async () => JSON.stringify(plan) });
  const project = await orchestrator.create(input);
  const planned = await orchestrator.generatePlan(project.id);
  assert.equal(planned.status, "in_review");
  assert.equal(planned.scenes.length, 2);

  const secondTooSoon = await orchestrator.approveScene(project.id, planned.scenes[1].id);
  assert.equal(secondTooSoon.status, 409);

  const first = await orchestrator.approveScene(project.id, planned.scenes[0].id);
  assert.equal(first.project.scenes[0].status, "approved");
  const second = await orchestrator.approveScene(project.id, planned.scenes[1].id);
  assert.equal(second.project.status, "ready_for_production");
});

test("scene correction applies feedback and returns the scene to approval", async () => {
  let calls = 0;
  const orchestrator = new ProjectOrchestrator({ generateText: async () => {
    calls += 1;
    return calls === 1 ? JSON.stringify(plan) : JSON.stringify({
      title: "Le retour sous la pluie",
      description: "Maya arrive sous la pluie.",
      durationSeconds: 12,
      visualPrompt: "Plan large cinématographique de Maya sous la pluie, lumière froide.",
      dialogue: "Je suis enfin rentrée.",
      characters: ["Maya"]
    });
  }});
  const project = await orchestrator.create(input);
  const planned = await orchestrator.generatePlan(project.id);
  const scene = planned.scenes[0];
  const revised = await orchestrator.reviseScene(project.id, scene.id, "Ajoute une ambiance de pluie et une lumière froide.");
  assert.equal(revised.project.scenes[0].status, "pending_approval");
  assert.equal(revised.project.scenes[0].revision, 1);
  assert.match(revised.project.scenes[0].visualPrompt, /pluie/);
});

test("invalid Qwen plans are rejected instead of being saved", async () => {
  const orchestrator = new ProjectOrchestrator({ generateText: async () => "{\"scenes\":[{\"title\":\"bad\",\"durationSeconds\":90,\"visualPrompt\":\"x\"}]}" });
  const project = await orchestrator.create(input);
  await assert.rejects(() => orchestrator.generatePlan(project.id), /données invalides/);
  assert.equal((await orchestrator.get(project.id)).status, "draft");
});
