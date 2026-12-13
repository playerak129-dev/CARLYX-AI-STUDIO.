async function createQwenReply({ messages, config, fetchImpl = fetch, maxTokens = 1800 }) {
  if (!config.qwenApiKey) {
    return { status: 503, body: { error: "Le service Qwen n'est pas configuré. Ajoute QWEN_API_KEY dans les variables Render." } };
  }
  let endpoint;
  try {
    endpoint = new URL(config.qwenBaseUrl);
    if (endpoint.protocol !== "https:" || !endpoint.hostname) throw new Error("Invalid endpoint");
  } catch {
    return { status: 500, body: { error: "L'adresse du fournisseur Qwen est invalide. Vérifie QWEN_BASE_URL." } };
  }
  try {
    const upstream = await fetchImpl(endpoint.toString().replace(/\/$/, "") + "/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + config.qwenApiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.qwenModel,
        messages: [
          { role: "system", content: "Tu es CARLYX, un assistant IA utile, précis et honnête. Réponds dans la langue de l'utilisateur." },
          ...messages
        ],
        stream: false,
        temperature: 0.7,
        max_tokens: Math.min(Math.max(Number(maxTokens) || 1800, 256), 6000)
      }),
      signal: AbortSignal.timeout(config.qwenTimeoutMs)
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("Qwen API error:", upstream.status);
      if ([401, 403].includes(upstream.status)) return { status: 502, body: { error: "Accès Qwen refusé. Vérifie la clé API, les autorisations et la région." } };
      if (upstream.status === 429) return { status: 429, body: { error: "Limite ou quota Qwen atteint. Réessaie plus tard ou vérifie ton compte fournisseur." }, headers: { "Retry-After": "60" } };
      return { status: 502, body: { error: "Le fournisseur Qwen a retourné une erreur. Vérifie la configuration et réessaie." } };
    }
    const answer = data?.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) return { status: 502, body: { error: "Qwen a renvoyé une réponse vide ou dans un format inattendu." } };
    return { status: 200, body: { reply: answer, model: data.model || config.qwenModel } };
  } catch (error) {
    console.error("Chat request failed:", error.name || "Error");
    if (["TimeoutError", "AbortError"].includes(error.name)) return { status: 504, body: { error: "Qwen met trop de temps à répondre. Réessaie." } };
    return { status: 502, body: { error: "Connexion au fournisseur Qwen impossible. Vérifie le réseau et réessaie." } };
  }
}
module.exports = { createQwenReply };
