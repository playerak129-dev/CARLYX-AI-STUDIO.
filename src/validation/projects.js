const LANGUAGES = new Set(["fr", "ht", "en"]);
const ASPECT_RATIOS = new Set(["9:16", "16:9"]);
const CONTINUITY = new Set(["strict", "flexible"]);

function validateProjectInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Données du projet invalides." };
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const brief = typeof input.brief === "string" ? input.brief.trim() : "";
  const language = input.language || "fr";
  const aspectRatio = input.aspectRatio || "9:16";
  const visualStyle = typeof input.visualStyle === "string" ? input.visualStyle.trim() : "cinematic realism";
  const continuity = input.continuity || "strict";
  const durationSeconds = Number(input.durationSeconds || 60);

  if (title.length < 2 || title.length > 100) return { error: "Le titre doit contenir entre 2 et 100 caractères." };
  if (brief.length < 20 || brief.length > 5000) return { error: "La description doit contenir entre 20 et 5 000 caractères." };
  if (!LANGUAGES.has(language)) return { error: "Langue non prise en charge." };
  if (!ASPECT_RATIOS.has(aspectRatio)) return { error: "Format vidéo non pris en charge." };
  if (!CONTINUITY.has(continuity)) return { error: "Mode de continuité invalide." };
  if (!Number.isInteger(durationSeconds) || durationSeconds < 10 || durationSeconds > 900) return { error: "La durée doit être comprise entre 10 et 900 secondes." };
  if (!visualStyle || visualStyle.length > 120) return { error: "Le style visuel doit contenir au maximum 120 caractères." };

  return { value: { title, brief, language, aspectRatio, visualStyle, continuity, durationSeconds } };
}

function validateRevisionInput(input) {
  const feedback = typeof input?.feedback === "string" ? input.feedback.trim() : "";
  if (feedback.length < 3 || feedback.length > 2000) return { error: "La correction doit contenir entre 3 et 2 000 caractères." };
  return { value: { feedback } };
}

module.exports = { validateProjectInput, validateRevisionInput };
