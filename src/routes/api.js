const { sendJson } = require("../http/respond");
const { readJsonBody } = require("../http/read-body");
const { hasValidAccess } = require("../security/access");
const { validateMessages } = require("../validation/messages");
const { createQwenReply } = require("../providers/qwen");

function createApiRouter({ config, rateLimiter, projectRouter }) {
  return async function handleApi(req, res, url) {
    if (req.method === "GET" && url.pathname === "/api/health") {
      sendJson(res, 200, {
        status: "ok",
        app: config.appName,
        providerConfigured: Boolean(config.qwenApiKey),
        accessConfigured: config.accessToken.length >= 32,
        model: config.qwenModel,
        projectStudio: true,
        videoProviderConfigured: Boolean(config.videoApiKey && config.videoBaseUrl && config.videoModel),
        voiceProviderConfigured: Boolean(config.voiceApiKey && config.voiceBaseUrl && config.voiceModel),\n        persistenceConfigured: Boolean(config.databaseUrl)
      });
      return true;
    }
    if (!url.pathname.startsWith("/api/")) return false;
    if (config.accessToken.length < 32) {
      sendJson(res, 503, { error: "Accès sécurisé non configuré. Définis APP_ACCESS_TOKEN (32 caractères minimum) dans les variables d’environnement." });
      return true;
    }
    if (!hasValidAccess(req, config.accessToken)) {
      sendJson(res, 401, { error: "Accès refusé. Saisis le jeton d’accès du studio." }, { "WWW-Authenticate": "Bearer" });
      return true;
    }
    if (rateLimiter.isLimited(req.socket.remoteAddress || "unknown")) {
      sendJson(res, 429, { error: "Trop de requêtes. Réessaie dans une minute." }, { "Retry-After": "60" });
      return true;
    }

    if (url.pathname.startsWith("/api/projects") || url.pathname.startsWith("/api/production")) {
      if (projectRouter && await projectRouter(req, res, url)) return true;
      sendJson(res, 404, { error: "Route de projet introuvable." });
      return true;
    }

    if (url.pathname !== "/api/chat") {
      sendJson(res, 404, { error: "Route API introuvable." });
      return true;
    }
    if (req.method !== "POST") {
      sendJson(res, 405, { error: "Méthode non autorisée." }, { Allow: "POST" });
      return true;
    }

    let body;
    try { body = await readJsonBody(req, config.maxBodyBytes); }
    catch (error) { sendJson(res, error.statusCode || 400, { error: error.message || "Impossible de lire la requête." }); return true; }
    const validated = validateMessages(body.messages, config);
    if (validated.error) { sendJson(res, 400, { error: validated.error }); return true; }
    const result = await createQwenReply({ messages: validated.messages, config });
    sendJson(res, result.status, result.body, result.headers);
    return true;
  };
}

module.exports = { createApiRouter };
