const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readConfig } = require("../src/config");
const { InMemoryProjectStore } = require("../src/services/project-store");

test("PostgreSQL connection configuration accepts postgres URLs and rejects other schemes", () => {
  assert.equal(readConfig({ DATABASE_URL: "postgresql://user:pass@db.example.test/app?sslmode=require" }).databaseUrl.startsWith("postgresql://"), true);
  assert.throws(() => readConfig({ DATABASE_URL: "https://example.test/db" }), /URL PostgreSQL/);
});

test("in-memory media storage enforces per-file and per-project size limits", async () => {
  const store = new InMemoryProjectStore();
  store.create({ id: "project-1", updatedAt: new Date().toISOString() });
  const saved = await store.saveAsset({
    id: "asset-1", projectId: "project-1", kind: "voice",
    contentType: "audio/mpeg", buffer: Buffer.from("voice"), createdAt: new Date().toISOString()
  });
  assert.equal(saved.size, 5);
  const restored = await store.getAsset("project-1", "asset-1");
  assert.equal(restored.buffer.toString(), "voice");
  assert.equal(await store.getAsset("project-2", "asset-1"), null);
  assert.throws(() => store.saveAsset({
    id: "asset-large", projectId: "project-1", kind: "final_video",
    contentType: "video/mp4", buffer: Buffer.alloc(120 * 1024 * 1024 + 1), createdAt: new Date().toISOString()
  }), /120 Mo/);
});
