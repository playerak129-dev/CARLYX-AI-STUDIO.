const { test } = require("node:test");
const assert = require("node:assert/strict");
const { InMemoryProjectStore } = require("../src/services/project-store");
const { ProductionOrchestrator } = require("../src/services/production-orchestrator");
const { buildFfmpegArgs } = require("../src/services/video-assembler");

test("FFmpeg export normalizes portrait and landscape clips and mixes narration", () => {
  const args = buildFfmpegArgs({
    clipPaths: ["/tmp/scene-01.mp4", "/tmp/scene-02.mp4"],
    voicePath: "/tmp/voice.mp3",
    outputPath: "/tmp/final.mp4",
    aspectRatio: "9:16"
  });
  const filter = args[args.indexOf("-filter_complex") + 1];
  assert.match(filter, /scale=720:1280/);
  assert.match(filter, /concat=n=2:v=1:a=0/);
  assert.ok(args.includes("2:a:0"));
  assert.ok(args.includes("libx264"));
  assert.ok(args.includes("+faststart"));
  const landscape = buildFfmpegArgs({
    clipPaths: ["/tmp/clip.mp4"],
    outputPath: "/tmp/out.mp4",
    aspectRatio: "16:9"
  });
  assert.match(landscape[landscape.indexOf("-filter_complex") + 1], /scale=1280:720/);
  assert.ok(landscape.includes("-an"));
});

test("final export requires every scene and persists the assembled MP4 asset", async () => {
  const store = new InMemoryProjectStore();
  const project = {
    id: "project-00000000-0000-4000-8000-000000000001",
    aspectRatio: "9:16",
    status: "media_ready",
    scenes: [
      { id: "scene-00000000-0000-4000-8000-000000000001", order: 1, render: { status: "completed", providerTaskId: "job-1" } },
      { id: "scene-00000000-0000-4000-8000-000000000002", order: 2, render: { status: "completed", providerTaskId: "job-2" } }
    ]
  };
  store.create(project);
  let assembledCount = 0;
  const production = new ProductionOrchestrator({
    projectStore: store,
    videoProvider: {
      download: async taskId => ({ buffer: Buffer.from(taskId), contentType: "video/mp4" })
    },
    speechProvider: {},
    videoAssembler: async ({ clipSources, downloadClip, aspectRatio }) => {
      assembledCount += 1;
      assert.equal(clipSources.length, 2);
      const clips = await Promise.all(clipSources.map(downloadClip));
      assert.equal(clips.length, 2);
      assert.equal(aspectRatio, "9:16");
      return { buffer: Buffer.from("final-mp4"), contentType: "video/mp4" };
    }
  });
  const result = await production.assembleProject(project.id);
  assert.equal(result.project.status, "exported");
  assert.equal(result.project.finalVideo.status, "completed");
  assert.equal(assembledCount, 1);
  const stored = await production.getFinalVideo(project.id);
  assert.equal(stored.contentType, "video/mp4");
  assert.equal(stored.buffer.toString(), "final-mp4");
});

test("final export refuses projects with unfinished scenes", async () => {
  const store = new InMemoryProjectStore();
  const project = {
    id: "project-00000000-0000-4000-8000-000000000002",
    scenes: [{ id: "scene-1", order: 1, render: { status: "queued" } }]
  };
  store.create(project);
  const production = new ProductionOrchestrator({
    projectStore: store,
    videoProvider: {},
    speechProvider: {},
    videoAssembler: async () => { throw new Error("must not run"); }
  });
  const result = await production.assembleProject(project.id);
  assert.equal(result.status, 409);
});
