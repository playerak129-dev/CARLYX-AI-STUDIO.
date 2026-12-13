# CARLYX AI STUDIO — Architecture

## Service boundaries

- `src/config.js`: validates environment configuration.
- `src/app.js`: HTTP server and dependency composition.
- `src/routes/`: authenticated API contracts.
- `src/security/`: shared access-token verification and process-local rate limiting.
- `src/validation/`: input validation.
- `src/services/project-orchestrator.js`: Qwen planning, approvals and revisions.
- `src/services/production-orchestrator.js`: provider jobs, narration, final assembly and asset retrieval.
- `src/services/project-store.js`: in-memory demo store and PostgreSQL implementation.
- `src/services/video-assembler.js`: bounded temporary workspace and FFmpeg pipeline.
- `src/providers/video-rest.js`: asynchronous REST video adapter.
- `src/providers/speech-rest.js`: OpenAI-compatible speech adapter.

## Storage design

The in-memory store is used only when `DATABASE_URL` is absent. When configured, `PostgresProjectStore` creates `carlyx_projects` and `carlyx_assets` on first access.

Project documents are stored as JSONB. Updates use `SELECT ... FOR UPDATE` inside a transaction to avoid lost updates. Media assets are stored as BYTEA, with a 120 MiB per-asset cap and a 250 MiB total cap per project. This is a prototype storage strategy; move large media to object storage before scaling.

The connection pool is limited to five clients. A free database may sleep between requests; the first request after inactivity can be slower. The database connection string is a server-only secret.

## Project and render lifecycles

Planning: `draft → in_review → ready_for_production`.

Each scene begins pending approval. Scenes are approved in order. A scene must be approved before rendering. Scene N cannot be submitted until scene N-1 has completed. Provider tasks are tracked as `queued`, `processing`, `completed` or `failed`.

## Final export

All scene jobs must be completed. The assembler downloads clips one at a time, writes them to a private temporary directory, and enforces a 150 MiB total input cap. FFmpeg normalizes the videos to 720x1280 or 1280x720, 30 fps, then concatenates them in scene order. Scene audio is discarded. If a narration asset exists, it is muxed as the output audio track.

The MP4 output is capped at 120 MiB, saved to the asset store, and streamed through an authenticated route. Temporary files are deleted in a finally block. FFmpeg runs without a shell and has a bounded timeout.

No subtitle rendering, music track, or timeline mixing is included.

## Security and operational limits

- Media routes require the shared access token.
- Provider media URLs are restricted to the configured provider origin over HTTPS.
- Provider downloads have a 150 MiB per-file cap.
- Final export and database media storage are size-limited.
- FFmpeg paths are passed as executable arguments, never through a shell.
- The shared bearer token is not individual user authentication.
- The rate limiter is process-local and not distributed.
- Render Free services have ephemeral local filesystems; only PostgreSQL-backed project/assets survive service restarts. The temporary FFmpeg workspace is deliberately disposable.
- A durable job queue, object storage, multi-user authentication and distributed rate limiting remain future work.
