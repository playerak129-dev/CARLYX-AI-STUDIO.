const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { readConfig } = require("./config");
const { sendJson, SECURITY_HEADERS } = require("./http/respond");
const { InMemoryRateLimiter } = require("./security/rate-limiter");
const { createApiRouter } = require("./routes/api");
const { createProjectRouter } = require("./routes/projects");
const { ProjectOrchestrator } = require("./services/project-orchestrator");
const { generateQwenText } = require("./services/qwen-text");
const { RestVideoProvider } = require("./providers/video-rest");
const { RestSpeechProvider } = require("./providers/speech-rest");
const { ProductionOrchestrator } = require("./services/production-orchestrator");
const { createProjectStore } = require("./services/project-store");

const PUBLIC_DIR = path.join(__dirname, "..", "public");
const PUBLIC_FILES = new Set(["index.html", "styles.css", "app.js"]);
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml"
};

function createApp({ config = readConfig(), projectStore } = {}) {
  const rateLimiter = new InMemoryRateLimiter({
    windowMs: config.rateLimitWindowMs,
    maxRequests: config.rateLimitMax
  });
  const persistentStore = projectStore || createProjectStore(config);\n  const orchestrator = new ProjectOrchestrator({ store: persistentStore, generateText: (messages, options) => generateQwenText(messages, { ...options, config }) });
  const videoProvider = new RestVideoProvider(config);
  const speechProvider = new RestSpeechProvider(config);
  const production = new ProductionOrchestrator({ projectStore: orchestrator.store, videoProvider, speechProvider, config });
  const projectRouter = createProjectRouter({ orchestrator, production, config });
  const handleApi = createApiRouter({ config, rateLimiter, projectRouter });

  const server = http.createServer(async (req, res) => {
    let url;
    try {
      url = new URL(req.url, "http://localhost");
    } catch {
      return sendJson(res, 400, { error: "Adresse de requête invalide." });
    }

    try {
      if (await handleApi(req, res, url)) return;
    } catch (error) {
      console.error("Unhandled request error:", error.name || "Error");
      return sendJson(res, 500, { error: "Une erreur interne est survenue." });
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      return sendJson(res, 405, { error: "Méthode non autorisée." }, { Allow: "GET, HEAD" });
    }

    let requested;
    try {
      const pathname = decodeURIComponent(url.pathname);
      requested = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    } catch {
      return sendJson(res, 400, { error: "Adresse de fichier invalide." });
    }

    if (!PUBLIC_FILES.has(requested)) {
      return sendJson(res, 404, { error: "Page introuvable." });
    }

    fs.readFile(path.join(PUBLIC_DIR, requested), (error, content) => {
      if (error) return sendJson(res, 404, { error: "Fichier introuvable." });
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        "Content-Type": MIME_TYPES[path.extname(requested)] || "application/octet-stream",
        "Cache-Control": requested === "index.html" ? "no-cache" : "public, max-age=3600"
      });
      res.end(req.method === "HEAD" ? undefined : content);
    });
  });

  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;
  server.keepAliveTimeout = 5_000;
  server.projectStore = persistentStore;
  server.on("close", () => {
    if (typeof persistentStore.close === "function") persistentStore.close().catch(error => console.error("Storage shutdown failed:", error.name || "Error"));
  });
  return server;
}

module.exports = { createApp };
