class RestSpeechProvider {
  constructor(config, fetchImpl = fetch) {
    this.config = config;
    this.fetch = fetchImpl;
  }

  get configured() {
    return Boolean(this.config.voiceApiKey && this.config.voiceBaseUrl && this.config.voiceModel);
  }

  async generate(text) {
    if (!this.configured) {
      const error = new Error("Voix non configurée. Ajoute VOICE_API_BASE_URL, VOICE_API_KEY et VOICE_MODEL dans Render.");
      error.statusCode = 503;
      throw error;
    }
    let response;
    try {
      response = await this.fetch(new URL("audio/speech", this.config.voiceBaseUrl + "/"), {
        method: "POST",
        headers: {
          Authorization: "Bearer " + this.config.voiceApiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg"
        },
        body: JSON.stringify({
          model: this.config.voiceModel,
          voice: this.config.voiceName,
          input: text,
          response_format: "mp3"
        }),
        signal: AbortSignal.timeout(this.config.voiceTimeoutMs)
      });
    } catch (error) {
      const failure = new Error(error.name === "TimeoutError" ? "La génération vocale prend trop de temps." : "Connexion au fournisseur vocal impossible.");
      failure.statusCode = error.name === "TimeoutError" ? 504 : 502;
      throw failure;
    }
    if (!response.ok) {
      const failure = new Error("Le fournisseur vocal a retourné une erreur (HTTP " + response.status + ").");
      failure.statusCode = response.status === 429 ? 429 : 502;
      throw failure;
    }
    const contentType = response.headers.get("content-type") || "audio/mpeg";
    if (!contentType.startsWith("audio/")) {
      const failure = new Error("Le fournisseur vocal n'a pas retourné un fichier audio.");
      failure.statusCode = 502;
      throw failure;
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length || buffer.length > 30 * 1024 * 1024) {
      const failure = new Error("Le fichier audio est vide ou dépasse 30 Mo.");
      failure.statusCode = 413;
      throw failure;
    }
    return { buffer, contentType };
  }
}

module.exports = { RestSpeechProvider };
