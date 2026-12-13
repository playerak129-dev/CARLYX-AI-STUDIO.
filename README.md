# CARLYX AI STUDIO

Mobile-first AI studio with a Qwen Cloud assistant and a first project-planning workflow.

## Architecture

- Browser: responsive HTML/CSS/JavaScript interface.
- HTTP application: `src/app.js`.
- Configuration: `src/config.js`.
- API routing: `src/routes/`.
- Security: `src/security/`.
- Input validation: `src/validation/`.
- Project orchestration and temporary store: `src/services/`.
- Provider adapters: `src/providers/`.
- HTTP utilities: `src/http/`.
- Architecture decisions: `docs/ARCHITECTURE.md`.

The Qwen API key stays on the server and is never sent to the browser.

## Project workflow (Phase C)

1. Create a project with title, creative brief, language, aspect ratio, visual style, target duration and character-continuity mode.
2. Ask Qwen to generate a structured plan containing a logline, synopsis, characters and ordered scenes.
3. Review each scene in the Studio workspace.
4. Approve scenes sequentially, or request a Qwen revision with written feedback.
5. The project becomes `ready_for_production` after every scene is approved.

Authenticated API endpoints:

- `GET /api/projects`
- `POST /api/projects`
- `GET /api/projects/:projectId`
- `POST /api/projects/:projectId/plan`
- `POST /api/projects/:projectId/scenes/:sceneId/approve`
- `POST /api/projects/:projectId/scenes/:sceneId/revise`

All project endpoints use the same shared bearer token as chat.

## Important prototype limitations

- Projects and scenes are stored in process memory only. They are lost when the server restarts or redeploys.
- There are no individual accounts, roles, persistent database, durable file storage or video-rendering engine yet.
- Qwen generates text plans and scene prompts only. It does not generate video.
- Scene approval is a production gate; it does not trigger a video render in this phase.
- The rate limiter is process-local and resets on restart; it is not shared between multiple instances.
- The shared access token is not individual user authentication.

The next production phase must connect a video-generation provider and job lifecycle. Persistent storage should be added before relying on project data operationally.

## Run locally

Requirements: Node.js 20+.

Set `APP_ACCESS_TOKEN` to a private random secret of at least 32 characters and set `QWEN_API_KEY` to a valid provider key. Then run:

```bash
npm start
```

Open http://localhost:3000.

## Render environment

- `PORT`: supplied by Render; defaults to 3000 locally.
- `APP_ACCESS_TOKEN`: required shared access secret, minimum 32 characters.
- `QWEN_API_KEY`: private provider key.
- `QWEN_MODEL`: defaults to `qwen3.5-flash`.
- `QWEN_BASE_URL`: defaults to the Singapore OpenAI-compatible endpoint; must match the API key region.

Qwen inference may be usage-billed unless the provider account has credits or an applicable free offer. Check the provider's current pricing and quota before use.

## Tests

- `npm run check`: syntax checks for backend modules and browser script.
- `npm test`: Node.js built-in test suite.
