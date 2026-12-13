const http = require("node:http");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, "public");
const MODEL = (process.env.QWEN_MODEL || "qwen3.5-flash").trim();
// Official Singapore Model Studio OpenAI-compatible endpoint.
// Override this when the API key belongs to another region.
const BASE_URL = (process.env.QWEN_BASE_URL || "https://dashscope-intl.aliyuncs.com/compatible-mode/v1").replace(/\/$/, "");
const MAX_BODY = 1_000_000;
const ACCESS_TOKEN = process.env.APP_ACCESS_TOKEN || "";
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 20;
const clients = new Map();
let requestsSinceSweep = 0;

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
};

function send(res, status, data, headers = {}) {
  if (res.headersSent || res.destroyed) return;
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers
  });
  res.end(JSON.stringify(data));
}

function hasValidAccess(req) {
  if (ACCESS_TOKEN.length < 32) return false;
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) return false;
  const supplied = Buffer.from(header.slice(7), "utf8");
  const expected = Buffer.from(ACCESS_TOKEN, "utf8");
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

function rateLimited(req) {
  const key = req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const current = clients.get(key) || { start: now, count: 0 };

  if (now - current.start >= WINDOW_MS) {
    current.start = now;
    current.count = 0;
  }
  current.count += 1;
  clients.set(key, current);

  requestsSinceSweep += 1;
  if (requestsSinceSweep >= 250 || clients.size > 5000) {
    requestsSinceSweep = 0;
    for (const [address, entry] of clients) {
      if (now - entry.start >= WINDOW_MS) clients.delete(address);
    }
  }
  return current.count > MAX_REQUESTS;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const declaredLength = Number(req.headers["content-length"] || 0);
    if (declaredLength > MAX_BODY) {
      req.resume();
      const error = new Error("La requête est trop volumineuse.");
      error.statusCode = 413;
      reject(error);
      return;
    }

    const chunks = [];
    let size = 0;
    let settled = false;

    req.on("data", chunk => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        settled = true;
        const error = new Error("La requête est trop volumineuse.");
        error.statusCode = 413;
        reject(error);
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (settled) return;
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(JSON.parse(raw || "{}"));
      } catch {
        const error = new Error("Format JSON invalide.");
        error.statusCode = 400;
        reject(error);
      }
    });

    req.on("error", error => {
      if (settled) return;
      settled = true;
      reject(error);
    });
  });
}

function validateMessages(input) {
  if (!Array.isArray(input) || input.length === 0 || input.length > 40) {
    return { error: "Historique de conversation invalide." };
  }

  const messages = [];
  let totalLength = 0;
  for (const item of input) {
    if (!item || !["user", "assistant"].includes(item.role) ||
        typeof item.content !== "string" || !item.content.trim()) {
      return { error: "Chaque message doit contenir un rôle et un texte valides." };
    }
    const content = item.content.trim();
    if (content.length > 12000) {
      return { error: "Un message dépasse la limite autorisée." };
    }
    totalLength += content.length;
    if (totalLength > 60000) {
      return { error: "La conversation est trop longue. Commence une nouvelle discussion." };
    }
    messages.push({ role: item.role, content });
  }
  return { messages };
}

async function handleChat(req, res) {
  if (ACCESS_TOKEN.length < 32) {
    return send(res, 503, { error: "Accès sécurisé non configuré. Définis APP_ACCESS_TOKEN (32 caractères minimum) dans les variables d’environnement." });
  }
  if (!hasValidAccess(req)) {
    return send(res, 401, { error: "Accès refusé. Saisis le jeton d’accès du studio." }, { "WWW-Authenticate": "Bearer" });
  }
  if (rateLimited(req)) {
    return send(res, 429, { error: "Trop de requêtes. Réessaie dans une minute." }, { "Retry-After": "60" });
  }

  const apiKey = process.env.QWEN_API_KEY;
  if (!apiKey) {
    return send(res, 503, { error: "Le service Qwen n'est pas configuré. Ajoute QWEN_API_KEY dans les variables Render." });
  }

  let endpoint;
  try {
    endpoint = new URL(BASE_URL);
    if (endpoint.protocol !== "https:" || !endpoint.hostname) throw new Error("Invalid endpoint");
  } catch {
    return send(res, 500, { error: "L'adresse du fournisseur Qwen est invalide. Vérifie QWEN_BASE_URL." });
  }

  let body;
  try {
    body = await readBody(req);
  } catch (error) {
    return send(res, error.statusCode || 400, { error: error.message || "Impossible de lire la requête." });
  }

  const validated = validateMessages(body.messages);
  if (validated.error) return send(res, 400, { error: validated.error });

  try {
    const upstream = await fetch(endpoint.toString().replace(/\/$/, "") + "/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: "system", content: "Tu es CARLYX, un assistant IA utile, précis et honnête. Réponds dans la langue de l'utilisateur." },
          ...validated.messages
        ],
        stream: false,
        temperature: 0.7,
        max_tokens: 1800
      }),
      signal: AbortSignal.timeout(90_000)
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("Qwen API error:", upstream.status);
      if (upstream.status === 401 || upstream.status === 403) {
        return send(res, 502, { error: "Accès Qwen refusé. Vérifie la clé API, les autorisations et la région." });
      }
      if (upstream.status === 429) {
        return send(res, 429, { error: "Limite ou quota Qwen atteint. Réessaie plus tard ou vérifie ton compte fournisseur." }, { "Retry-After": "60" });
      }
      return send(res, 502, { error: "Le fournisseur Qwen a retourné une erreur. Vérifie la configuration et réessaie." });
    }

    const answer = data?.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) {
      return send(res, 502, { error: "Qwen a renvoyé une réponse vide ou dans un format inattendu." });
    }
    return send(res, 200, { reply: answer, model: data.model || MODEL });
  } catch (error) {
    console.error("Chat request failed:", error.name || "Error");
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      return send(res, 504, { error: "Qwen met trop de temps à répondre. Réessaie." });
    }
    return send(res, 502, { error: "Connexion au fournisseur Qwen impossible. Vérifie le réseau et réessaie." });
  }
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml"
};
const PUBLIC_FILES = new Set(["index.html", "styles.css", "app.js"]);

const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, "http://localhost");
  } catch {
    return send(res, 400, { error: "Adresse de requête invalide." });
  }

  if (req.method === "GET" && url.pathname === "/api/health") {
    return send(res, 200, {
      status: "ok",
      app: "CARLYX AI STUDIO",
      providerConfigured: Boolean(process.env.QWEN_API_KEY),
      accessConfigured: ACCESS_TOKEN.length >= 32,
      model: MODEL
    });
  }

  if (req.method === "POST" && url.pathname === "/api/chat") {
    return handleChat(req, res);
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    return send(res, 405, { error: "Méthode non autorisée." }, { Allow: "GET, HEAD, POST" });
  }

  let requested;
  try {
    requested = (url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname).replace(/^\/+/, ""));
  } catch {
    return send(res, 400, { error: "Adresse de fichier invalide." });
  }

  if (!PUBLIC_FILES.has(requested)) {
    return send(res, 404, { error: "Page introuvable." });
  }

  const filePath = path.join(PUBLIC_DIR, requested);
  fs.readFile(filePath, (error, content) => {
    if (error) return send(res, 404, { error: "Fichier introuvable." });
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      "Content-Type": MIME_TYPES[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": requested === "index.html" ? "no-cache" : "public, max-age=3600"
    });
    res.end(req.method === "HEAD" ? undefined : content);
  });
});

server.requestTimeout = 30_000;
server.headersTimeout = 15_000;
server.keepAliveTimeout = 5_000;

server.listen(PORT, "0.0.0.0", () => {
  console.log("CARLYX AI STUDIO listening on " + PORT);
});
