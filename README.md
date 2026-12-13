# CARLYX AI STUDIO

Mobile-first AI studio with a Qwen assistant, structured project planning and an asynchronous scene-production workflow.

## Architecture

- Browser: responsive HTML/CSS/JavaScript interface.
- HTTP application: `src/app.js`.
- Configuration: `src/config.js`.
- API routing: `src/routes/`.
- Security: `src/security/`.
- Input validation: `src/validation/`.
- Project planning and production orchestration: `src/services/`.
- External provider adapters: `src/providers/`.
- HTTP utilities: `src/http/`.
- Architecture decisions: `docs/ARCHITECTURE.md`.

Secrets remain on the server and are never returned to the browser.

## Project planning workflow

1. Create a project with title, brief, language, aspect ratio, visual style, target duration and character-continuity mode.
2. Qwen generates a structured plan with a logline, synopsis, characters and ordered scenes.
3. Review and approve scenes sequentially.
4. Request a revision from Qwen with written feedback when needed.

## Video production workflow (Phase D)

1. A scene must be approved before its render can be submitted.
2. The first scene is submitted to the configured video provider.
3. The next scene cannot be submitted until the previous scene has completed successfully.
4. The client can refresh the provider task status.
5. Completed scene media is streamed through authenticated CARLYX endpoints; provider URLs are not exposed to the browser.
6. Optional voiceover uses an OpenAI-compatible speech endpoint and the scene dialogue.

Authenticated endpoints:

- `GET /api/production/providers`
- `POST /api/projects/:projectId/scenes/:sceneId/render`
- `GET /api/projects/:projectId/scenes/:sceneId/render`
- `GET /api/projects/:projectId/scenes/:sceneId/video`
- `POST /api/projects/:projectId/voice`
- `GET /api/projects/:projectId/voice/:assetId`

### Provider contracts

The video adapter uses the CARLYX REST Video Jobs v1 contract:

- `POST {VIDEO_API_BASE_URL}/videos` with `model`, `prompt`, `seconds` and `size`; response must include `id` (or `task_id` / `job_id`).
- `GET {VIDEO_API_BASE_URL}/videos/:id` returns `status` (or `state`) and, on completion, optionally `video_url`, `output_url`, `output.url` or `result.url`.
- If no output URL is provided, the adapter downloads `GET {VIDEO_API_BASE_URL}/videos/:id/content`.
- Returned media URLs must use HTTPS and the same hostname as the configured API base URL. The downloaded file is limited to 150 MB.

The voice adapter uses an OpenAI-compatible `POST {VOICE_API_BASE_URL}/audio/speech` endpoint with `model`, `voice`, `input` and `response_format=mp3`.

These are explicit integration contracts, not a claim that any specific provider has already been tested or is compatible. A provider needs a small adapter if its API uses a different task or media contract.

### Render environment variables

Required for the existing assistant:

- `APP_ACCESS_TOKEN`: shared access secret, minimum 32 characters.
- `QWEN_API_KEY`: Qwen key.
- `QWEN_MODEL`: defaults to `qwen3.5-flash`.
- `QWEN_BASE_URL`: defaults to the Singapore DashScope endpoint.

Optional video provider:

- `VIDEO_API_BASE_URL`: HTTPS API root.
- `VIDEO_API_KEY`: private bearer token.
- `VIDEO_MODEL`: exact model ID from the provider.
- `VIDEO_PROVIDER_NAME`: display label; defaults to Custom REST video provider.

Optional speech provider:

- `VOICE_API_BASE_URL`: HTTPS API root.
- `VOICE_API_KEY`: private bearer token.
- `VOICE_MODEL`: exact speech model ID.
- `VOICE_NAME`: voice ID; defaults to `alloy`.

No video or voice provider is configured by default. Do not add credentials until the provider's actual free quota, API access, region support and terms have been checked. A provider's consumer website is not automatically an API.

## Prototype limitations

- Projects, render metadata and generated audio are stored in process memory. A restart or redeploy loses them.
- Video jobs run at the external provider; CARLYX does not run a GPU or host a video model.
- Status refresh is user-triggered; there is no durable background worker yet.
- The current phase streams individual scene clips. It does not concatenate them into a final film, add music, mix voice and scene audio, or export a final MP4.
- There is no persistent object storage, database, user accounts or distributed job queue.
- The shared access token is not individual user authentication.
- In-memory rate limiting is not distributed across multiple Render instances.

## Run locally

Requirements: Node.js 20+.

Set a private `APP_ACCESS_TOKEN` of at least 32 characters and the required provider credentials in environment variables. Then run:

```bash
npm start
```

Open http://localhost:3000.

## Render

The Blueprint declares optional video and speech environment variables as unsynchronized values. No service is deployed or paid provider enabled by this repository change.

## Tests

- `npm run check`: syntax checks for backend modules and browser script.
- `npm test`: Node.js built-in test suite.
