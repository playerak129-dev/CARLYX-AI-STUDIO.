const { test } = require("node:test");
const assert = require("node:assert/strict");
const { InMemoryProjectStore } = require("../src/services/project-store");
const { ProductionOrchestrator } = require("../src/services/production-orchestrator");
const { RestVideoProvider, normalizeStatus, safeProviderUrl } = require("../src/providers/video-rest");
const { RestSpeechProvider } = require("../src/providers/speech-rest");
const { readConfig } = require("../src/config");

function sampleProject() {
  return {
    id: "project-00000000-0000-4000-8000-000000000001",
    title: "Court métrage",
    aspectRatio: "9:16",
    status: "ready_for_production",
    scenes: [
      { id: "scene-00000000-0000-4000-8000-000000000001", order: 1, status: "approved", durationSeconds: 5, visualPrompt: "Une rue sous la pluie.", dialogue: "Je suis là." },
      { id: "scene-00000000-0000-4000-8000-000000000002", order: 2, status: "approved", durationSeconds: 5, visualPrompt: "Une porte s'ouvre.", dialogue: "Entre." }
    ]
  };
}

test("video statuses are normalized and provider media URLs are restricted to the configured host", () => {
  assert.equal(normalizeStatus("succeeded"), "completed");
  assert.equal(normalizeStatus("in_progress"), "processing");
  assert.equal(normalizeStatus("failed"), "failed");
  assert.equal(safeProviderUrl("https://video.example.test/file.mp4", "https://video.example.test/v1"), "https://video.example.test/file.mp4");
  assert.throws(() => safeProviderUrl("https://attacker.example/file.mp4", "https://video.example.test/v1"), /non autorisée/);
  assert.throws(() => safeProviderUrl("http://video.example.test/file.mp4", "https://video.example.test/v1"), /non autorisée/);
});

test("video adapter submits a job and reads its status through the provider REST contract", async () => {
  const calls = [];
  const config = {
    videoApiKey: "test-key",
    videoBaseUrl: "https://video.example.test/v1",
    videoModel: "video-test",
    videoMaxDurationSeconds: 30,
    videoTimeoutMs: 1000
  };
  const provider = new RestVideoProvider(config, async (url, options) => {
    calls.push({ url: String(url), options });
    if (options.method === "POST") return new Response(JSON.stringify({ id: "job-123", status: "queued" }), { status: 200 });
    return new Response(JSON.stringify({ status: "succeeded", video_url: "https://video.example.test/files/clip.mp4" }), { status: 200 });
  });
  const submitted = await provider.submit({ prompt: "A cinematic shot", durationSeconds: 5, aspectRatio: "9:16" });
  assert.equal(submitted.id, "job-123");
  assert.equal(calls[0].url, "https://video.example.test/v1/videos");
  assert.match(calls[0].options.body, /720x1280/);
  const status = await provider.status("job-123");
  assert.equal(status.status, "completed");
  assert.equal(status.videoUrl, "https://video.example.test/files/clip.mp4");
});

test("production enforces approval and sequential scene rendering, then exposes generated media", async () => {
  const store = new InMemoryProjectStore();
  const project = sampleProject();
  store.create(project);
  let taskCount = 0;
  const videoProvider = {
    config: { videoProviderName: "Test Provider" },
    submit: async () => ({ id: "task-" + (++taskCount), status: "queued" }),
    status: async () => ({ status: "completed", videoUrl: "https://video.example.test/clip.mp4" }),
    download: async () => ({ buffer: Buffer.from("fake-video"), contentType: "video/mp4" })
  };
  const speechProvider = { generate: async () => ({ buffer: Buffer.from("fake-audio"), contentType: "audio/mpeg" }) };
  const production = new ProductionOrchestrator({ projectStore: store, videoProvider, speechProvider });

  const first = await production.startScene(project.id, project.scenes[0].id);
  assert.equal(first.render.status, "queued");
  const secondEarly = await production.startScene(project.id, project.scenes[1].id);
  assert.equal(secondEarly.status, 409);

  const completed = await production.refreshScene(project.id, project.scenes[0].id);
  assert.equal(completed.render.status, "completed");
  const second = await production.startScene(project.id, project.scenes[1].id);
  assert.equal(second.render.status, "queued");

  const video = await production.getSceneVideo(project.id, project.scenes[0].id);
  assert.equal(video.contentType, "video/mp4");
  assert.equal(video.buffer.toString(), "fake-video");

  const voice = await production.generateVoice(project.id);
  assert.equal(voice.project.voice.status, "completed");
  const audio = await production.getVoice(project.id, voice.project.voice.id);
  assert.equal(audio.contentType, "audio/mpeg");
});

test("unconfigured providers fail closed and HTTP provider URLs are rejected", async () => {
  assert.throws(() => readConfig({ PORT: "3000", VIDEO_API_BASE_URL: "http://insecure.example/v1" }), /HTTPS/);
  const config = readConfig({ PORT: "3000" });
  const provider = new RestVideoProvider(config, async () => { throw new Error("must not be called"); });
  await assert.rejects(() => provider.submit({ prompt: "x", durationSeconds: 5, aspectRatio: "16:9" }), error => error.statusCode === 503);
});

test("concurrent duplicate scene submissions are blocked before a second provider call", async () => {
  const store = new InMemoryProjectStore();
  const project = sampleProject();
  store.create(project);
  let release;
  let calls = 0;
  const videoProvider = {
    config: { videoProviderName: "Test Provider" },
    submit: async () => {
      calls += 1;
      await new Promise(resolve => { release = resolve; });
      return { id: "locked-task", status: "queued" };
    }
  };
  const production = new ProductionOrchestrator({
    projectStore: store,
    videoProvider,
    speechProvider: { generate: async () => ({ buffer: Buffer.from("a"), contentType: "audio/mpeg" }) }
  });
  const firstPromise = production.startScene(project.id, project.scenes[0].id);
  await new Promise(resolve => setImmediate(resolve));
  const duplicate = await production.startScene(project.id, project.scenes[0].id);
  assert.equal(duplicate.status, 409);
  assert.equal(calls, 1);
  release();
  const first = await firstPromise;
  assert.equal(first.render.status, "queued");
});

test("provider base URLs reject embedded credentials and query parameters", () => {
  assert.throws(() => readConfig({ PORT: "3000", VIDEO_API_BASE_URL: "https://user:pass@video.example.test/v1" }), /identifiants/);
  assert.throws(() => readConfig({ PORT: "3000", VOICE_API_BASE_URL: "https://voice.example.test/v1?token=x" }), /paramètres/);
});

test("speech adapter sends text to the configured OpenAI-compatible endpoint", async () => {
  let call;
  const provider = new RestSpeechProvider({
    voiceApiKey: "voice-test-key",
    voiceBaseUrl: "https://speech.example.test/v1",
    voiceModel: "speech-test",
    voiceName: "voice-1",
    voiceTimeoutMs: 1000
  }, async (url, options) => {
    call = { url: String(url), options };
    return new Response(Buffer.from("mp3-data"), { status: 200, headers: { "content-type": "audio/mpeg" } });
  });
  const result = await provider.generate("Bonjour, CARLYX.");
  assert.equal(call.url, "https://speech.example.test/v1/audio/speech");
  assert.equal(JSON.parse(call.options.body).input, "Bonjour, CARLYX.");
  assert.equal(result.contentType, "audio/mpeg");
  assert.equal(result.buffer.toString(), "mp3-data");
});
