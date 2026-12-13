const { sendJson } = require("../http/respond");
const { readJsonBody } = require("../http/read-body");
const { validateProjectInput, validateRevisionInput } = require("../validation/projects");

function createProjectRouter({ orchestrator, config }) {
  return async function handleProjects(req, res, url) {
    if (url.pathname === "/api/projects" && req.method === "GET") {
      sendJson(res, 200, { projects: orchestrator.list() });
      return true;
    }
    if (url.pathname === "/api/projects" && req.method === "POST") {
      let body;
      try { body = await readJsonBody(req, config.maxBodyBytes); }
      catch (error) { sendJson(res, error.statusCode || 400, { error: error.message }); return true; }
      const validated = validateProjectInput(body);
      if (validated.error) { sendJson(res, 400, { error: validated.error }); return true; }
      sendJson(res, 201, { project: orchestrator.create(validated.value) });
      return true;
    }

    const match = url.pathname.match(/^\/api\/projects\/([a-f0-9-]{36})(?:\/plan|\/scenes\/([a-f0-9-]{36})\/(approve|revise))?$/i);
    if (!match) return false;
    const [, projectId, sceneId, action] = match;

    if (!sceneId && !action && req.method === "GET") {
      const project = orchestrator.get(projectId);
      sendJson(res, project ? 200 : 404, project ? { project } : { error: "Projet introuvable." });
      return true;
    }
    if (url.pathname.endsWith("/plan") && req.method === "POST") {
      try {
        const project = await orchestrator.generatePlan(projectId);
        sendJson(res, project ? 200 : 404, project ? { project } : { error: "Projet introuvable." });
      } catch (error) {
        sendJson(res, error.statusCode || 502, { error: error.message || "Impossible de générer le plan." });
      }
      return true;
    }
    if (sceneId && action === "approve" && req.method === "POST") {
      const result = orchestrator.approveScene(projectId, sceneId);
      sendJson(res, result.error ? result.status : 200, result.error ? { error: result.error } : { project: result.project });
      return true;
    }
    if (sceneId && action === "revise" && req.method === "POST") {
      let body;
      try { body = await readJsonBody(req, config.maxBodyBytes); }
      catch (error) { sendJson(res, error.statusCode || 400, { error: error.message }); return true; }
      const validated = validateRevisionInput(body);
      if (validated.error) { sendJson(res, 400, { error: validated.error }); return true; }
      try {
        const result = await orchestrator.reviseScene(projectId, sceneId, validated.value.feedback);
        sendJson(res, result.error ? result.status : 200, result.error ? { error: result.error } : { project: result.project });
      } catch (error) {
        sendJson(res, error.statusCode || 502, { error: error.message || "Impossible de corriger cette scène." });
      }
      return true;
    }
    sendJson(res, 405, { error: "Méthode non autorisée." }, { Allow: "GET, POST" });
    return true;
  };
}

module.exports = { createProjectRouter };
