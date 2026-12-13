# CARLYX AI STUDIO — Architecture

## Boundaries

- `src/config.js`: validates environment configuration and HTTPS provider roots.
- `src/app.js`: HTTP server and dependency composition.
- `src/routes/`: authenticated API contracts.
- `src/security/`: access-token verification and process-local rate limiting.
- `src/validation/`: chat, project and revision validation.
- `src/services/project-orchestrator.js`: Qwen project planning and scene approvals.
- `src/services/production-orchestrator.js`: scene job lifecycle, ordering and voice assets.
- `src/providers/video-rest.js`: asynchronous REST video provider adapter.
- `src/providers/speech-rest.js`: OpenAI-compatible speech adapter.
- `src/http/`: response headers and bounded JSON parsing.

## Planning lifecycle

`draft → in_review → ready_for_production`

Every scene starts pending approval. Scenes must be approved sequentially. Qwen revisions return the changed scene to pending approval.

## Production lifecycle

A scene must be approved. Scene 1 can be submitted first. Scene N cannot be submitted until scene N-1 has a completed render. A provider job is tracked as `queued`, `processing`, `completed` or `failed`. The client polls by requesting the render status endpoint; no in-process timer or durable worker is required.

Only a completed job can be streamed through the authenticated media route. Provider media URLs are not returned to the browser. The adapter restricts media URLs to HTTPS on the configured provider hostname to reduce SSRF risk.

The optional voice adapter accepts an OpenAI-compatible speech endpoint. Audio is held in memory and streamed only through an authenticated route.

## Provider contract and configuration

The video adapter is a generic CARLYX contract, not a vendor integration claim. It expects POST `/videos`, GET `/videos/:id`, and either a same-host HTTPS media URL or GET `/videos/:id/content`. A provider with a different contract needs a dedicated adapter. The voice adapter expects POST `/audio/speech`.

No external video or voice provider is selected or configured by default. Check current API access, free allowance, regional availability, licensing and pricing before adding credentials.

## Storage and deployment limits

The project store, render metadata and audio assets are in memory. They are lost on restart and not shared across instances. Render's ephemeral filesystem is not treated as durable storage. The current phase does not assemble scene clips into a finished film. Durable storage, job queues, FFmpeg-capable media assembly and a production provider integration remain future work.

The shared bearer token is temporary access control, not individual accounts or roles. The rate limiter is process-local and is not distributed.
