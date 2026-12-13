const { randomUUID } = require("node:crypto");

class InMemoryProjectStore {
  constructor() {
    this.projects = new Map();
    this.assets = new Map();
  }
  create(project) {
    this.projects.set(project.id, structuredClone(project));
    return this.get(project.id);
  }
  get(id) {
    const project = this.projects.get(id);
    return project ? structuredClone(project) : null;
  }
  list() {
    return [...this.projects.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(project => structuredClone(project));
  }
  update(id, updater) {
    const current = this.projects.get(id);
    if (!current) return null;
    const next = updater(structuredClone(current));
    this.projects.set(id, structuredClone(next));
    return this.get(id);
  }
  saveAsset(asset) {
    if (asset.buffer.length > 120 * 1024 * 1024) {
      const error = new Error("Le média dépasse la limite de stockage de 120 Mo.");
      error.statusCode = 413;
      throw error;
    }
    const used = [...this.assets.values()].filter(item => item.projectId === asset.projectId).reduce((sum, item) => sum + item.buffer.length, 0);
    if (used + asset.buffer.length > 250 * 1024 * 1024) {
      const error = new Error("Le projet a atteint sa limite de stockage de 250 Mo.");
      error.statusCode = 413;
      throw error;
    }
    this.assets.set(asset.id, { ...asset, buffer: Buffer.from(asset.buffer) });
    return { id: asset.id, projectId: asset.projectId, kind: asset.kind, contentType: asset.contentType, size: asset.buffer.length, createdAt: asset.createdAt };
  }
  getAsset(projectId, assetId) {
    const asset = this.assets.get(assetId);
    return asset && asset.projectId === projectId ? { ...asset, buffer: Buffer.from(asset.buffer) } : null;
  }
}

class PostgresProjectStore {
  constructor(databaseUrl, { pool } = {}) {
    if (!databaseUrl && !pool) throw new Error("DATABASE_URL est requis pour le stockage PostgreSQL.");
    const { Pool } = require("pg");
    this.pool = pool || new Pool({
      connectionString: databaseUrl,
      ssl: { rejectUnauthorized: true },
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      application_name: "carlyx-ai-studio"
    });
    this.pool.on("error", error => console.error("PostgreSQL pool error:", error.name || "Error"));
    this.ready = null;
  }
  async ensureReady() {
    if (!this.ready) {
      this.ready = this.pool.query(`
        CREATE TABLE IF NOT EXISTS carlyx_projects (
          id UUID PRIMARY KEY,
          document JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL
        );
        CREATE INDEX IF NOT EXISTS carlyx_projects_updated_at_idx ON carlyx_projects (updated_at DESC);
        CREATE TABLE IF NOT EXISTS carlyx_assets (
          id UUID PRIMARY KEY,
          project_id UUID NOT NULL REFERENCES carlyx_projects(id) ON DELETE CASCADE,
          kind TEXT NOT NULL CHECK (kind IN ('voice', 'final_video')),
          content_type TEXT NOT NULL,
          data BYTEA NOT NULL,
          created_at TIMESTAMPTZ NOT NULL
        );
        CREATE INDEX IF NOT EXISTS carlyx_assets_project_idx ON carlyx_assets (project_id, created_at DESC);
      `).catch(error => { this.ready = null; throw error; });
    }
    await this.ready;
  }
  async create(project) {
    await this.ensureReady();
    const result = await this.pool.query(
      "INSERT INTO carlyx_projects (id, document, updated_at) VALUES ($1, $2::jsonb, $3) RETURNING document",
      [project.id, JSON.stringify(project), project.updatedAt]
    );
    return result.rows[0].document;
  }
  async get(id) {
    await this.ensureReady();
    const result = await this.pool.query("SELECT document FROM carlyx_projects WHERE id = $1", [id]);
    return result.rows[0]?.document || null;
  }
  async list() {
    await this.ensureReady();
    const result = await this.pool.query("SELECT document FROM carlyx_projects ORDER BY updated_at DESC LIMIT 100");
    return result.rows.map(row => row.document);
  }
  async update(id, updater) {
    await this.ensureReady();
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const selected = await client.query("SELECT document FROM carlyx_projects WHERE id = $1 FOR UPDATE", [id]);
      if (!selected.rows[0]) { await client.query("ROLLBACK"); return null; }
      const next = updater(selected.rows[0].document);
      await client.query("UPDATE carlyx_projects SET document = $2::jsonb, updated_at = $3 WHERE id = $1", [id, JSON.stringify(next), next.updatedAt]);
      await client.query("COMMIT");
      return next;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }
  async saveAsset(asset) {
    await this.ensureReady();
    if (asset.buffer.length > 120 * 1024 * 1024) {
      const error = new Error("Le média dépasse la limite de stockage de 120 Mo.");
      error.statusCode = 413;
      throw error;
    }
    const usage = await this.pool.query("SELECT COALESCE(SUM(octet_length(data)), 0)::bigint AS total FROM carlyx_assets WHERE project_id = $1", [asset.projectId]);
    if (Number(usage.rows[0].total) + asset.buffer.length > 250 * 1024 * 1024) {
      const error = new Error("Le projet a atteint sa limite de stockage de 250 Mo.");
      error.statusCode = 413;
      throw error;
    }
    await this.pool.query(
      "INSERT INTO carlyx_assets (id, project_id, kind, content_type, data, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
      [asset.id, asset.projectId, asset.kind, asset.contentType, asset.buffer, asset.createdAt]
    );
    return { id: asset.id, projectId: asset.projectId, kind: asset.kind, contentType: asset.contentType, size: asset.buffer.length, createdAt: asset.createdAt };
  }
  async getAsset(projectId, assetId) {
    await this.ensureReady();
    const result = await this.pool.query(
      "SELECT id, project_id, kind, content_type, data, created_at FROM carlyx_assets WHERE project_id = $1 AND id = $2",
      [projectId, assetId]
    );
    const row = result.rows[0];
    return row ? { id: row.id, projectId: row.project_id, kind: row.kind, contentType: row.content_type, buffer: row.data, createdAt: row.created_at } : null;
  }
  async close() {
    await this.pool.end();
  }
}

function createProjectStore(config) {
  return config.databaseUrl ? new PostgresProjectStore(config.databaseUrl) : new InMemoryProjectStore();
}
function createProjectId() { return randomUUID(); }

module.exports = { InMemoryProjectStore, PostgresProjectStore, createProjectStore, createProjectId };
