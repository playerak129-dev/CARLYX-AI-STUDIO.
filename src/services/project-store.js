const { randomUUID } = require("node:crypto");

class InMemoryProjectStore {
  constructor() {
    this.projects = new Map();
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
    return [...this.projects.values()]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(project => structuredClone(project));
  }

  update(id, updater) {
    const current = this.projects.get(id);
    if (!current) return null;
    const next = updater(structuredClone(current));
    this.projects.set(id, structuredClone(next));
    return this.get(id);
  }
}

function createProjectId() {
  return randomUUID();
}

module.exports = { InMemoryProjectStore, createProjectId };
