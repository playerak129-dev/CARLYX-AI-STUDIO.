const { test } = require("node:test");
const assert = require("node:assert/strict");
const { PostgresProjectStore } = require("../src/services/project-store");

function fakePool() {
  const projects = new Map();
  const assets = new Map();
  return {
    projects, assets,
    on() {},
    async query(sql, values = []) {
      if (sql.includes("CREATE TABLE") || sql.includes("CREATE INDEX")) return { rows: [] };
      if (sql.includes("INSERT INTO carlyx_projects")) {
        const document = JSON.parse(values[1]);
        projects.set(values[0], document);
        return { rows: [{ document }] };
      }
      if (sql.includes("SELECT document FROM carlyx_projects WHERE id")) {
        const document = projects.get(values[0]);
        return { rows: document ? [{ document }] : [] };
      }
      if (sql.includes("SELECT document FROM carlyx_projects ORDER")) {
        return { rows: [...projects.values()].map(document => ({ document })) };
      }
      if (sql.includes("UPDATE carlyx_projects SET")) {
        const document = JSON.parse(values[1]);
        projects.set(values[0], document);
        return { rows: [] };
      }
      if (sql.includes("SUM(octet_length(data))")) {
        const total = [...assets.values()].filter(asset => asset.projectId === values[0]).reduce((sum, asset) => sum + asset.buffer.length, 0);
        return { rows: [{ total: String(total) }] };
      }
      if (sql.includes("INSERT INTO carlyx_assets")) {
        assets.set(values[0], { id: values[0], projectId: values[1], kind: values[2], contentType: values[3], buffer: Buffer.from(values[4]), createdAt: values[5] });
        return { rows: [] };
      }
      if (sql.includes("SELECT id, project_id, kind, content_type, data, created_at")) {
        const asset = assets.get(values[1]);
        return { rows: asset && asset.projectId === values[0] ? [{
          id: asset.id, project_id: asset.projectId, kind: asset.kind,
          content_type: asset.contentType, data: asset.buffer, created_at: asset.createdAt
        }] : [] };
      }
      return { rows: [] };
    },
    async connect() {
      return { query: this.query.bind(this), release() {} };
    },
    async end() { this.closed = true; }
  };
}

test("PostgreSQL store persists projects, transactional updates and media assets", async () => {
  const pool = fakePool();
  const store = new PostgresProjectStore("postgresql://test:test@db.example.test/carlyx", { pool });
  const project = { id: "00000000-0000-4000-8000-000000000001", title: "Persist me", updatedAt: new Date().toISOString() };
  assert.equal((await store.create(project)).title, "Persist me");
  assert.equal((await store.get(project.id)).title, "Persist me");
  const updated = await store.update(project.id, current => ({ ...current, title: "Updated", updatedAt: new Date().toISOString() }));
  assert.equal(updated.title, "Updated");
  assert.equal((await store.list()).length, 1);

  await store.saveAsset({
    id: "00000000-0000-4000-8000-000000000002",
    projectId: project.id, kind: "voice", contentType: "audio/mpeg",
    buffer: Buffer.from("persistent-audio"), createdAt: new Date().toISOString()
  });
  const asset = await store.getAsset(project.id, "00000000-0000-4000-8000-000000000002");
  assert.equal(asset.buffer.toString(), "persistent-audio");
  assert.equal(await store.getAsset("00000000-0000-4000-8000-000000000003", asset.id), null);
  await store.close();
  assert.equal(pool.closed, true);
});
