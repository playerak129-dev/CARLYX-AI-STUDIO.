const DEFAULT_QWEN_BASE_URL = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";
function secureBaseUrl(value, label, allowEmpty = true) {
  const raw = String(value || "").trim().replace(/\/$/, "");
  if (!raw && allowEmpty) return "";
  let parsed;
  try { parsed = new URL(raw); } catch { throw new Error(label + " n'est pas une URL valide."); }
  if (parsed.protocol !== "https:") throw new Error(label + " doit utiliser HTTPS.");
  if (parsed.username || parsed.password || parsed.search || parsed.hash) throw new Error(label + " ne doit pas contenir d’identifiants, de paramètres ou de fragment.");
  return raw;
}
function readConfig(env = process.env) {
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT doit être un entier entre 1 et 65535.");
  const qwenBaseUrl = secureBaseUrl(env.QWEN_BASE_URL || DEFAULT_QWEN_BASE_URL, "QWEN_BASE_URL", false);
  const videoBaseUrl = secureBaseUrl(env.VIDEO_API_BASE_URL, "VIDEO_API_BASE_URL");
  const voiceBaseUrl = secureBaseUrl(env.VOICE_API_BASE_URL, "VOICE_API_BASE_URL");
  const databaseUrl = String(env.DATABASE_URL || "").trim();
  if (databaseUrl && !/^postgres(?:ql)?:\/\//i.test(databaseUrl)) throw new Error("DATABASE_URL doit être une URL PostgreSQL.");
  return Object.freeze({
    port,
    databaseUrl,
    appName: "CARLYX AI STUDIO",
    accessToken: env.APP_ACCESS_TOKEN || "",
    qwenApiKey: env.QWEN_API_KEY || "",
    qwenModel: (env.QWEN_MODEL || "qwen3.5-flash").trim(),
    qwenBaseUrl,
    videoApiKey: env.VIDEO_API_KEY || "",
    videoBaseUrl,
    videoModel: (env.VIDEO_MODEL || "").trim(),
    videoProviderName: (env.VIDEO_PROVIDER_NAME || "Custom REST video provider").trim(),
    videoMaxDurationSeconds: 30,
    videoTimeoutMs: 120000,
    voiceApiKey: env.VOICE_API_KEY || "",
    voiceBaseUrl,
    voiceModel: (env.VOICE_MODEL || "").trim(),
    voiceName: (env.VOICE_NAME || "alloy").trim(),
    voiceTimeoutMs: 120000,
    maxBodyBytes: 1_000_000,
    maxMessages: 40,
    maxMessageChars: 12_000,
    maxConversationChars: 60_000,
    rateLimitWindowMs: 60_000,
    rateLimitMax: 20,
    qwenTimeoutMs: 90_000,
    ffmpegPath: (env.FFMPEG_PATH || "ffmpeg").trim(),
    assemblyTimeoutMs: 300_000,
    maxFinalVideoBytes: 120 * 1024 * 1024
  });
}
module.exports = { readConfig, DEFAULT_QWEN_BASE_URL, secureBaseUrl };
