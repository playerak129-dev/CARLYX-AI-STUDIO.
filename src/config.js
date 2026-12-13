const DEFAULT_QWEN_BASE_URL = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";
function readConfig(env = process.env) {
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT doit être un entier entre 1 et 65535.");
  const qwenBaseUrl = (env.QWEN_BASE_URL || DEFAULT_QWEN_BASE_URL).replace(/\/$/, "");
  let parsed;
  try { parsed = new URL(qwenBaseUrl); } catch { throw new Error("QWEN_BASE_URL n'est pas une URL valide."); }
  if (parsed.protocol !== "https:") throw new Error("QWEN_BASE_URL doit utiliser HTTPS.");
  return Object.freeze({ port, appName:"CARLYX AI STUDIO", accessToken:env.APP_ACCESS_TOKEN||"", qwenApiKey:env.QWEN_API_KEY||"", qwenModel:(env.QWEN_MODEL||"qwen3.5-flash").trim(), qwenBaseUrl, maxBodyBytes:1_000_000, maxMessages:40, maxMessageChars:12_000, maxConversationChars:60_000, rateLimitWindowMs:60_000, rateLimitMax:20, qwenTimeoutMs:90_000 });
}
module.exports={readConfig,DEFAULT_QWEN_BASE_URL};
