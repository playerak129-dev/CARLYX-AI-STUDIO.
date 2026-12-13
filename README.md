# CARLYX AI STUDIO

Mobile-first AI studio with Qwen planning, sequential scene production, optional narration, PostgreSQL persistence and FFmpeg MP4 export.

## Architecture

- Browser: responsive HTML/CSS/JavaScript interface.
- HTTP application: `src/app.js`.
- Configuration: `src/config.js`.
- API routing: `src/routes/`.
- Security: `src/security/`.
- Input validation: `src/validation/`.
- Project planning, production, storage and export: `src/services/`.
- External provider adapters: `src/providers/`.
- HTTP utilities: `src/http/`.

Secrets remain on the server and are never returned to the browser.

## Project planning

1. Create a project with title, brief, language, aspect ratio, visual style, target duration and character-continuity mode.
2. Qwen generates a structured plan with a logline, synopsis, characters and ordered scenes.
3. Review and approve scenes sequentially.
4. Request a revision from Qwen with written feedback when needed.

## Video production

1. A scene must be approved before its render can be submitted.
2. Scenes are submitted in order; a later scene waits until the previous scene has completed.
3. The client can refresh provider task status.
4. Completed scene media is streamed through authenticated CARLYX endpoints. Provider URLs are not exposed to the browser.
5. Optional voiceover uses an OpenAI-compatible speech endpoint.
6. Once all scenes are complete, FFmpeg normalizes and concatenates them into an MP4. If a narration asset exists, it is added as the final audio track.
7. The final MP4 and narration are saved as database assets when PostgreSQL is configured.

Authenticated endpoints:

- `GET /api/production/providers`
- `POST /api/projects/:projectId/scenes/:sceneId/render`
- `GET /api/projects/:projectId/scenes/:sceneId/render`
- `GET /api/projects/:projectId/scenes/:sceneId/video`
- `POST /api/projects/:projectId/voice`
- `GET /api/projects/:projectId/voice/:assetId`
- `POST /api/projects/:projectId/assemble`
- `GET /api/projects/:projectId/final-video`

## Persistence

When `DATABASE_URL` is set, CARLYX uses PostgreSQL for project documents and media assets. The schema is created automatically on first database access:

- `carlyx_projects`: project JSON documents and update timestamps.
- `carlyx_assets`: voice and final-video binary assets.

Project updates use a database transaction and row lock. The app uses a small connection pool. The database URL is never returned to the browser.

If `DATABASE_URL` is absent, the app intentionally falls back to in-memory storage for local demos. Memory mode loses projects and media on restart; the health endpoint reports the active storage mode.

Media guardrails:

- Maximum 120 MiB per saved media asset.
- Maximum 250 MiB saved assets per project.
- Maximum 150 MiB total downloaded scene inputs per export.
- Scene clips are downloaded and written to a temporary workspace one at a time.
- Final export is limited to 120 MiB.
- Temporary FFmpeg files are deleted after export.

The binary media is stored in PostgreSQL for this prototype. This is suitable only for small projects and is not a substitute for dedicated object storage at scale. Keep an eye on the database provider's storage and egress quotas.

### Zero-cost database setup

For a $0 prototype, Neon Free is the recommended PostgreSQL target: its published allowance currently includes 1 GB of database storage, 100 compute-hours and 5 GB of monthly public transfer per project; compute scales to zero after five minutes of inactivity. Limits and plan terms can change. Create a database in Neon, copy its PostgreSQL connection string, then add it as the private `DATABASE_URL` environment variable in Render.

Do not use Render Free Postgres as permanent storage: Render currently states that free Postgres databases expire after 30 days. Render Free web services also have ephemeral local filesystems, so the temporary FFmpeg workspace must never be treated as persistent storage.

## FFmpeg export

The export pipeline uses the system FFmpeg executable; no binary is bundled into the repository.

- Portrait projects are normalized to 720x1280.
- Landscape projects are normalized to 1280x720.
- Output is H.264 video, AAC narration when present, 30 fps and fast-start MP4.
- Scene audio is currently discarded; the optional generated narration becomes the audio track.
- Subtitles, background music, multi-track mixing and a timeline editor are not included yet.

Render's native Node runtime currently lists FFmpeg as available at build and runtime. If deploying to another host, install FFmpeg and set `FFMPEG_PATH` if its executable is not named `ffmpeg`.

## Provider contracts

The video adapter uses the CARLYX REST Video Jobs v1 contract:

- `POST {VIDEO_API_BASE_URL}/videos` with `model`, `prompt`, `seconds` and `size`; response must include `id` (or `task_id` / `job_id`).
- `GET {VIDEO_API_BASE_URL}/videos/:id` returns `status` (or `state`) and, on completion, optionally `video_url`, `output_url`, `output.url` or `result.url`.
- If no output URL is provided, the adapter downloads `GET {VIDEO_API_BASE_URL}/videos/:id/content`.
- Returned media URLs must use HTTPS and the exact configured API origin. Individual downloaded files are limited to 150 MiB.

The voice adapter uses an OpenAI-compatible `POST {VOICE_API_BASE_URL}/audio/speech` endpoint with `model`, `voice`, `input` and `response_format=mp3`.

These are integration contracts, not a claim that a specific vendor has already been tested. A provider with a different API contract needs a dedicated adapter.

## Environment variables

Required for the assistant:

- `APP_ACCESS_TOKEN`: shared access secret, minimum 32 characters.
- `QWEN_API_KEY`: Qwen key.
- `QWEN_MODEL`: defaults to `qwen3.5-flash`.
- `QWEN_BASE_URL`: defaults to the Singapore DashScope endpoint.

Persistent storage:

- `DATABASE_URL`: PostgreSQL connection string (optional for local demo; required for persistent projects and media).

Export:

- `FFMPEG_PATH`: FFmpeg executable path; defaults to `ffmpeg`.

Optional video provider:

- `VIDEO_API_BASE_URL`: HTTPS API root.
- `VIDEO_API_KEY`: private bearer token.
- `VIDEO_MODEL`: exact model ID from the provider.
- `VIDEO_PROVIDER_NAME`: display label.

Optional speech provider:

- `VOICE_API_BASE_URL`: HTTPS API root.
- `VOICE_API_KEY`: private bearer token.
- `VOICE_MODEL`: exact speech model ID.
- `VOICE_NAME`: voice ID; defaults to `alloy`.

No database or video/voice provider credentials are configured in the repository. Do not add credentials until the service's free quota, API access, region support and terms have been checked. A consumer website is not automatically an API.

## Current prototype limits

- PostgreSQL persistence is optional and has not been connected to a real database in this repository's CI.
- Video and speech provider adapters have not been validated against a selected production vendor.
- Video jobs are external; CARLYX does not run a GPU or host a video model.
- Status refresh is user-triggered; there is no durable background worker yet.
- The shared access token is not individual user authentication.
- In-memory rate limiting is not distributed across multiple instances.
- There is no multi-user account system or full editing timeline.

## Run locally

Requirements: Node.js 20+ and FFmpeg for final export.

Install dependencies:

```bash
npm install
```

Set a private `APP_ACCESS_TOKEN` (32 characters minimum). Set `DATABASE_URL` if persistent storage is needed. Set Qwen and media provider credentials only when those integrations are available.

Start:

```bash
npm start
```

Open http://localhost:3000.

## Render

The Blueprint declares `DATABASE_URL`, FFmpeg and optional provider settings. No service is deployed and no paid provider has been enabled by this code change.

## Tests

- `npm run check`: syntax checks for backend modules and browser script.
- `npm test`: Node.js built-in test suite.
