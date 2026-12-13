const { createQwenReply } = require("../providers/qwen");

async function generateQwenText(messages, { config, maxTokens = 3000 }) {
  const result = await createQwenReply({ messages, config, maxTokens });
  if (result.status !== 200) {
    const error = new Error(result.body?.error || "Le service Qwen est indisponible.");
    error.statusCode = result.status;
    throw error;
  }
  return result.body.reply;
}

module.exports = { generateQwenText };
