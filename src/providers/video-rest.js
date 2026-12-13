function safeProviderUrl(value, baseUrl) {
  const url = new URL(value, baseUrl);
  const base = new URL(baseUrl);
  if (url.protocol !== "https:" || url.origin !== base.origin || url.username || url.password) {
    throw new Error("Le fournisseur a retourné une URL média non autorisée.");
  }
  return url.toString();
}

class RestVideoProvider {
  constructor(config, fetchImpl = fetch) {
    this.config = config;
    this.fetch = fetchImpl;
  }

  get configured() {
    return Boolean(this.config.videoApiKey && this.config.videoBaseUrl && this.config.videoModel);
  }

  async request(path, options = {}) {
    if (!this.configured) {
      const error = new Error("Fournisseur vidéo non configuré. Ajoute VIDEO_API_BASE_URL, VIDEO_API_KEY et VIDEO_MODEL dans Render.");
      error.statusCode = 503;
      throw error;
    }
    let response;
    try {
      response = await this.fetch(new URL(path, this.config.videoBaseUrl + "/").toString(), {
        ...options,
        headers: {
          Authorization: "Bearer " + this.config.videoApiKey,
          Accept: "application/json",
          ...(options.headers || {})
        },
        signal: AbortSignal.timeout(this.config.videoTimeoutMs)
      });
    } catch (error) {
      const failure = new Error(error.name === "TimeoutError" ? "Le fournisseur vidéo met trop de temps à répondre." : "Connexion au fournisseur vidéo impossible.");
      failure.statusCode = error.name === "TimeoutError" ? 504 : 502;
      throw failure;
    }
    if (!response.ok) {
      const status = response.status;
      const failure = new Error(status === 429 ? "Quota vidéo atteint chez le fournisseur." : "Le fournisseur vidéo a refusé la requête (HTTP " + status + ").");
      failure.statusCode = status === 429 ? 429 : 502;
      throw failure;
    }
    return response;
  }

  async submit({ prompt, durationSeconds, aspectRatio }) {
    const seconds = Math.min(Math.max(Number(durationSeconds) || 5, 3), this.config.videoMaxDurationSeconds);
    const size = aspectRatio === "9:16" ? "720x1280" : "1280x720";
    const response = await this.request("videos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: this.config.videoModel, prompt, seconds, size })
    });
    const data = await response.json().catch(() => ({}));
    const id = data.id || data.task_id || data.job_id;
    if (typeof id !== "string" || !id.trim()) {
      const error = new Error("Le fournisseur vidéo n'a pas retourné d'identifiant de tâche valide.");
      error.statusCode = 502;
      throw error;
    }
    return { id, status: normalizeStatus(data.status || data.state || "queued") };
  }

  async status(id) {
    const response = await this.request("videos/" + encodeURIComponent(id), { method: "GET" });
    const data = await response.json().catch(() => ({}));
    const status = normalizeStatus(data.status || data.state || "processing");
    const rawUrl = data.video_url || data.output_url || data.output?.url || data.result?.url || "";
    let videoUrl = "";
    if (rawUrl) videoUrl = safeProviderUrl(rawUrl, this.config.videoBaseUrl);
    return { status, videoUrl, error: status === "failed" ? "Le fournisseur a échoué à générer cette scène." : "" };
  }

  async download(id, videoUrl = "") {
    const target = videoUrl || new URL("videos/" + encodeURIComponent(id) + "/content", this.config.videoBaseUrl + "/").toString();
    const url = safeProviderUrl(target, this.config.videoBaseUrl);
    let response;
    try {
      response = await this.fetch(url, {
        headers: { Authorization: "Bearer " + this.config.videoApiKey },
        signal: AbortSignal.timeout(this.config.videoTimeoutMs)
      });
    } catch {
      const error = new Error("Téléchargement de la vidéo impossible pour le moment.");
      error.statusCode = 502;
      throw error;
    }
    if (!response.ok) {
      const error = new Error("Le fournisseur n'a pas rendu le fichier vidéo disponible.");
      error.statusCode = 502;
      throw error;
    }
    const type = response.headers.get("content-type") || "video/mp4";
    if (!type.startsWith("video/") && type !== "application/octet-stream") {
      const error = new Error("Le fournisseur a retourné un fichier qui n'est pas une vidéo.");
      error.statusCode = 502;
      throw error;
    }
    const maxBytes = 150 * 1024 * 1024;
    const declaredLength = Number(response.headers.get("content-length") || 0);
    if (declaredLength > maxBytes) {
      const error = new Error("Le fichier vidéo dépasse la limite de 150 Mo.");
      error.statusCode = 413;
      throw error;
    }
    const chunks = [];
    let totalBytes = 0;
    if (response.body) {
      for await (const chunk of response.body) {
        const part = Buffer.from(chunk);
        totalBytes += part.length;
        if (totalBytes > maxBytes) {
          await response.body.cancel().catch(() => {});
          const error = new Error("Le fichier vidéo dépasse la limite de 150 Mo.");
          error.statusCode = 413;
          throw error;
        }
        chunks.push(part);
      }
    }
    if (!totalBytes) {
      const error = new Error("Le fichier vidéo est vide.");
      error.statusCode = 502;
      throw error;
    }
    return { buffer: Buffer.concat(chunks, totalBytes), contentType: type === "application/octet-stream" ? "video/mp4" : type };
  }
}

function normalizeStatus(status) {
  const value = String(status || "").toLowerCase();
  if (["completed", "complete", "succeeded", "success", "done"].includes(value)) return "completed";
  if (["failed", "error", "cancelled", "canceled"].includes(value)) return "failed";
  if (["queued", "pending", "created", "submitted"].includes(value)) return "queued";
  return "processing";
}

module.exports = { RestVideoProvider, normalizeStatus, safeProviderUrl };
