const { sendJson } = require("../http/respond");
const { readJsonBody } = require("../http/read-body");
const { validateProjectInput, validateRevisionInput } = require("../validation/projects");

function createProjectRouter({ orchestrator, production, config }) {
  return async function handleProjects(req, res, url) {
    if (req.method === "GET" && url.pathname === "/api/production/providers") {
      sendJson(res, 200, {
        persistence: { configured: Boolean(config.databaseUrl), provider: config.databaseUrl ? "PostgreSQL" : "temporary memory" },
        video: {
          configured: Boolean(config.videoApiKey && config.videoBaseUrl && config.videoModel),
          provider: config.videoProviderName,
          protocol: "CARLYX REST Video Jobs v1"
        },
        voice: {
          configured: Boolean(config.voiceApiKey && config.voiceBaseUrl && config.voiceModel),
          protocol: "OpenAI-compatible Speech API"
        }
      });
      return true;
    }

    const voiceFile = url.pathname.match(/^\/api\/projects\/([a-f0-9-]{36})\/voice\/([a-f0-9-]{36})$/i);
    if (voiceFile && req.method === "GET") {
      const audio = await production.getVoice(voiceFile[1], voiceFile[2]);
      if (!audio) { sendJson(res, 404, { error: "Fichier vocal introuvable." }); return true; }
      res.writeHead(200, {
        "Content-Type": audio.contentType,
        "Content-Length": audio.buffer.length,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline; filename=\"carlyx-narration.mp3\""
      });
      res.end(audio.buffer);
      return true;
    }

    const assembleRoute = url.pathname.match(/^\/api\/projects\/([a-f0-9-]{36})\/assemble$/i);
    if (assembleRoute && req.method === "POST") {
      try {
        const result = await production.assembleProject(assembleRoute[1]);
        if (result.error) sendJson(res, result.status, { error: result.error });
        else sendJson(res, 201, { project: result.project, videoUrl: result.videoUrl });
      } catch (error) {
        sendJson(res, error.statusCode || 502, { error: error.message || "Assemblage vidéo impossible." });
      }
      return true;
    }

    const finalVideoRoute = url.pathname.match(/^\/api\/projects\/([a-f0-9-]{36})\/final-video$/i);
    if (finalVideoRoute && req.method === "GET") {
      try {
        const video = await production.getFinalVideo(finalVideoRoute[1]);
        if (!video) { sendJson(res, 404, { error: "Vidéo finale introuvable." }); return true; }
        res.writeHead(200, {
          "Content-Type": video.contentType,
          "Content-Length": video.buffer.length,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
          "Content-Disposition": "inline; filename=\"carlyx-final.mp4\""
        });
        res.end(video.buffer);
      } catch (error) {
        sendJson(res, error.statusCode || 502, { error: error.message || "Lecture de la vidéo finale impossible." });
      }
      return true;
    }

    const voiceRoute = url.pathname.match(/^\/api\/projects\/([a-f0-9-]{36})\/voice$/i);
    if (voiceRoute && req.method === "POST") {
      try {
        const result = await production.generateVoice(voiceRoute[1]);
        if (result.error) { sendJson(res, result.status, { error: result.error }); return true; }
        sendJson(res, 201, { project: result.project, audioUrl: result.audioUrl });
      } catch (error) {
        sendJson(res, error.statusCode || 502, { error: error.message || "Génération vocale impossible." });
      }
      return true;
    }

    const renderRoute = url.pathname.match(/^\/api\/projects\/([a-f0-9-]{36})\/scenes\/([a-f0-9-]{36})\/render$/i);
    if (renderRoute && ["POST", "GET"].includes(req.method)) {
      try {
        const result = req.method === "POST"
          ? await production.startScene(renderRoute[1], renderRoute[2])
          : await production.refreshScene(renderRoute[1], renderRoute[2]);
        sendJson(res, result.error ? result.status : 200, result.error ? { error: result.error } : { project: result.project, render: result.render });
      } catch (error) {
        sendJson(res, error.statusCode || 502, { error: error.message || "Opération de rendu impossible." });
      }
      return true;
    }

    const videoFile = url.pathname.match(/^\/api\/projects\/([a-f0-9-]{36})\/scenes\/([a-f0-9-]{36})\/video$/i);
    if (videoFile && req.method === "GET") {
      try {
        const result = await production.getSceneVideo(videoFile[1], videoFile[2]);
        if (result.error) { sendJson(res, result.status, { error: result.error }); return true; }
        res.writeHead(200, {
          "Content-Type": result.contentType,
          "Content-Length": result.buffer.length,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
          "Content-Disposition": "inline; filename=\"carlyx-scene.mp4\""
        });
        res.end(result.buffer);
      } catch (error) {
        sendJson(res, error.statusCode || 502, { error: error.message || "Lecture de la vidéo impossible." });
      }
      return true;
    }

    if (url.pathname === "/api/projects" && req.method === "GET") {
      sendJson(res, 200, { projects: await orchestrator.list() });
      return true;
    }
    if (url.pathname === "/api/projects" && req.method === "POST") {
      let body;
      try { body = await readJsonBody(req, config.maxBodyBytes); }
      catch (error) { sendJson(res, error.statusCode || 400, { error: error.message }); return true; }
      const validated = validateProjectInput(body);
      if (validated.error) { sendJson(res, 400, { error: validated.error }); return true; }
      sendJson(res, 201, { project: await orchestrator.create(validated.value) });
      return true;
    }

    const match = url.pathname.match(/^\/api\/projects\/([a-f0-9-]{36})(?:\/plan|\/scenes\/([a-f0-9-]{36})\/(approve|revise))?$/i);
    if (!match) return false;
    const [, projectId, sceneId, action] = match;

    if (!sceneId && !action && req.method === "GET") {
      const project = await orchestrator.get(projectId);
      sendJson(res, project ? 200 : 404, project ? { project } : { error: "Projet introuvable." });
      return true;
    }
    if (url.pathname.endsWith("/plan") && req.method === "POST") {
      try {
        const project = await orchestrator.generatePlan(projectId);
        sendJson(res, project ? 200 : 404, project ? { project } : { error: "Projet introuvable." });
      } catch (error) {
        sendJson(res, error.statusCode || 502, { error: error.message || "Impossible de générer le plan." });
      }
      return true;
    }
    if (sceneId && action === "approve" && req.method === "POST") {
      const result = await orchestrator.approveScene(projectId, sceneId);
      sendJson(res, result.error ? result.status : 200, result.error ? { error: result.error } : { project: result.project });
      return true;
    }
    if (sceneId && action === "revise" && req.method === "POST") {
      let body;
      try { body = await readJsonBody(req, config.maxBodyBytes); }
      catch (error) { sendJson(res, error.statusCode || 400, { error: error.message }); return true; }
      const validated = validateRevisionInput(body);
      if (validated.error) { sendJson(res, 400, { error: validated.error }); return true; }
      try {
        const result = await orchestrator.reviseScene(projectId, sceneId, validated.value.feedback);
        sendJson(res, result.error ? result.status : 200, result.error ? { error: result.error } : { project: result.project });
      } catch (error) {
        sendJson(res, error.statusCode || 502, { error: error.message || "Impossible de corriger cette scène." });
      }
      return true;
    }
    sendJson(res, 405, { error: "Méthode non autorisée." }, { Allow: "GET, POST" });
    return true;
  };
}

module.exports = { createProjectRouter };
