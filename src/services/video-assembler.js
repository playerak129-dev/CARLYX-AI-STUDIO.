const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const runFile = promisify(execFile);

function buildFfmpegArgs({ clipPaths, voicePath, outputPath, aspectRatio }) {
  const portrait = aspectRatio === "9:16";
  const width = portrait ? 720 : 1280;
  const height = portrait ? 1280 : 720;
  const args = ["-hide_banner", "-loglevel", "error", "-y"];
  for (const clip of clipPaths) args.push("-i", clip);
  if (voicePath) args.push("-i", voicePath);
  const filters = clipPaths.map((_, index) =>
    `[${index}:v:0]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v${index}]`
  );
  filters.push(clipPaths.map((_, index) => `[v${index}]`).join("") + `concat=n=${clipPaths.length}:v=1:a=0[vout]`);
  args.push("-filter_complex", filters.join(";"), "-map", "[vout]");
  if (voicePath) args.push("-map", `${clipPaths.length}:a:0`, "-af", "apad", "-c:a", "aac", "-b:a", "128k", "-shortest");
  else args.push("-an");
  args.push("-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-threads", "1", "-pix_fmt", "yuv420p", "-movflags", "+faststart", outputPath);
  return args;
}

async function assembleVideo({ clips, clipSources, downloadClip, voice, aspectRatio, ffmpegPath = "ffmpeg", timeoutMs = 300000, maxOutputBytes = 120 * 1024 * 1024, maxTotalInputBytes = 150 * 1024 * 1024 }) {
  const sources = Array.isArray(clips) ? clips : clipSources;
  if (!Array.isArray(sources) || sources.length < 1 || sources.length > 30) throw new Error("L'assemblage exige entre 1 et 30 clips.");
  if (!Array.isArray(clips) && typeof downloadClip !== "function") throw new Error("Téléchargement des clips non configuré.");
  if (!["9:16", "16:9"].includes(aspectRatio)) throw new Error("Format vidéo non pris en charge.");
  if (voice && (!voice.buffer?.length || !String(voice.contentType || "").startsWith("audio/"))) throw new Error("Le fichier de narration est invalide.");
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), "carlyx-export-"));
  try {
    const clipPaths = [];
    let totalInputBytes = 0;
    for (let index = 0; index < sources.length; index += 1) {
      const clip = Array.isArray(clips) ? clips[index] : await downloadClip(sources[index]);
      if (!clip?.buffer?.length || !String(clip.contentType || "").startsWith("video/")) throw new Error("Un clip vidéo téléchargé est invalide.");
      if (clip.buffer.length > 150 * 1024 * 1024) throw new Error("Un clip dépasse la limite de 150 Mo.");
      totalInputBytes += clip.buffer.length;
      if (totalInputBytes > maxTotalInputBytes) {
        const error = new Error("Le volume total des clips dépasse la limite d'assemblage.");
        error.statusCode = 413;
        throw error;
      }
      const clipPath = path.join(workspace, `scene-${String(index + 1).padStart(2, "0")}.mp4`);
      await fs.writeFile(clipPath, clip.buffer, { flag: "wx", mode: 0o600 });
      clipPaths.push(clipPath);
    }
    let voicePath = "";
    if (voice) {
      voicePath = path.join(workspace, "narration.mp3");
      await fs.writeFile(voicePath, voice.buffer, { flag: "wx", mode: 0o600 });
    }
    const outputPath = path.join(workspace, "carlyx-final.mp4");
    const args = buildFfmpegArgs({ clipPaths, voicePath, outputPath, aspectRatio });
    try {
      await runFile(ffmpegPath, args, { timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024, windowsHide: true });
    } catch (error) {
      const message = error.code === "ENOENT" ? "FFmpeg est introuvable sur ce serveur." :
        (error.killed ? "L'assemblage a dépassé le temps autorisé." : "FFmpeg n'a pas pu assembler les clips.");
      const wrapped = new Error(message);
      wrapped.statusCode = error.code === "ENOENT" ? 503 : 502;
      throw wrapped;
    }
    const stat = await fs.stat(outputPath);
    if (!stat.size || stat.size > maxOutputBytes) {
      const error = new Error("La vidéo finale est vide ou dépasse la limite de stockage.");
      error.statusCode = 413;
      throw error;
    }
    return { buffer: await fs.readFile(outputPath), contentType: "video/mp4" };
  } finally {
    await fs.rm(workspace, { recursive: true, force: true }).catch(() => {});
  }
}
module.exports = { assembleVideo, buildFfmpegArgs };
