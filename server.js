const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, "public");
const MODEL = process.env.QWEN_MODEL || "qwen3.5-flash";
const BASE_URL = (process.env.QWEN_BASE_URL || "https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1").replace(/\/$/, "");
const MAX_BODY = 1_000_000;
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 20;
const clients = new Map();

function send(res, status, data, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
  res.end(JSON.stringify(data));
}

function rateLimited(req) {
  const key = req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const current = clients.get(key) || { start: now, count: 0 };
  if (now - current.start > WINDOW_MS) { current.start = now; current.count = 0; }
  current.count += 1;
  clients.set(key, current);
  return current.count > MAX_REQUESTS;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (Buffer.byteLength(body) > MAX_BODY) {
        reject(new Error("La requête est trop volumineuse."));
        req.destroy();
      }
    });
    req.on("end", () => {
      try { resolve(JSON.parse(body || "{}")); }
      catch { reject(new Error("Format JSON invalide.")); }
    });
    req.on("error", reject);
  });
}

async function handleChat(req, res) {
  if (rateLimited(req)) return send(res, 429, { error: "Trop de requêtes. Réessaie dans une minute." });
  const apiKey = process.env.QWEN_API_KEY;
  if (!apiKey) return send(res, 503, { error: "Le service Qwen n'est pas encore configuré. Ajoute QWEN_API_KEY dans les variables Render." });

  let body;
  try { body = await readBody(req); }
  catch (error) { return send(res, 400, { error: error.message }); }

  if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 40) {
    return send(res, 400, { error: "Historique de conversation invalide." });
  }
  const allowed = new Set(["user", "assistant"]);
  const messages = body.messages.map(m => ({
    role: m && allowed.has(m.role) ? m.role : "",
    content: typeof (m && m.content) === "string" ? m.content.slice(0, 12000) : ""
  }));
  if (messages.some(m => !m.role || !m.content.trim())) {
    return send(res, 400, { error: "Chaque message doit contenir un rôle et un texte valides." });
  }

  try {
    const upstream = await fetch(BASE_URL + "/chat/completions", {
      method: "POST",
      headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: "system", content: "Tu es CARLYX, un assistant IA utile, précis et honnête. Réponds dans la langue de l'utilisateur." }, ...messages],
        stream: false,
        temperature: 0.7,
        max_tokens: 1800
      }),
      signal: AbortSignal.timeout(90_000)
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("Qwen API error:", upstream.status, data && data.message ? data.message : "upstream error");
      return send(res, upstream.status === 429 ? 429 : 502, {
        error: upstream.status === 401 ? "Clé Qwen refusée. Vérifie QWEN_API_KEY et sa région dans Render." :
          upstream.status === 429 ? "Limite ou quota Qwen atteint. Vérifie ton compte fournisseur." :
          "Le fournisseur Qwen a retourné une erreur. Vérifie la configuration et réessaie."
      });
    }
    const answer = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (typeof answer !== "string" || !answer.trim()) return send(res, 502, { error: "Qwen a renvoyé une réponse vide." });
    return send(res, 200, { reply: answer, model: data.model || MODEL });
  } catch (error) {
    console.error("Chat request failed:", error.message);
    return send(res, 504, { error: "Qwen ne répond pas pour le moment. Réessaie." });
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/api/health") {
    return send(res, 200, { status: "ok", app: "CARLYX AI STUDIO", providerConfigured: Boolean(process.env.QWEN_API_KEY), model: MODEL });
  }
  if (req.method === "POST" && url.pathname === "/api/chat") return handleChat(req, res);
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "Méthode non autorisée." });

  const requested = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname).replace(/^\/+/, "");
  const filePath = path.resolve(PUBLIC_DIR, requested);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, { error: "Accès refusé." });
  fs.readFile(filePath, (error, content) => {
    if (error) return send(res, 404, { error: "Page introuvable." });
    const ext = path.extname(filePath);
    const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml" };
    res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream", "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=3600" });
    res.end(content);
  });
});

server.listen(PORT, "0.0.0.0", () => console.log("CARLYX AI STUDIO listening on " + PORT));
