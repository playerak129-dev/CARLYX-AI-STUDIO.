# CARLYX AI STUDIO — Architecture

## Responsibilities

- `src/config.js`: validates and centralizes environment configuration.
- `src/app.js`: creates the HTTP server and serves allowlisted public assets.
- `src/routes/`: defines API contracts and dispatches use cases.
- `src/security/`: shared bearer-token verification and in-memory rate limiting.
- `src/validation/`: validates chat, project and scene-correction inputs.
- `src/services/`: project orchestration, temporary project store and Qwen text adapter.
- `src/providers/`: isolates external provider calls and server-side secrets.
- `src/http/`: JSON request parsing and response headers.

## Project lifecycle

`draft → in_review → ready_for_production`

- A project begins as a validated creative brief.
- Qwen produces a structured plan with characters and ordered scenes.
- Every scene starts at `pending_approval`.
- Approval is sequential: scene N cannot be approved before all earlier scenes.
- A pending scene can be revised through Qwen using explicit user feedback.
- The project becomes ready only after all scenes are approved.

## Current storage boundary

`InMemoryProjectStore` is a deliberate prototype adapter. It supports create, read, list and update operations, but data is lost when the process restarts and is not shared across instances. Replace it with a persistent repository adapter before production use. Do not claim durability.

## Provider boundary

Qwen is used for planning, text generation and scene corrections only. The project workflow does not render video or create media assets. Video generation, provider jobs, retries, cost tracking and asset storage belong to the production phase.

## Security and scaling limits

- The bearer token is shared, not per-user authentication.
- The in-memory rate limiter resets on restart and is not distributed.
- Project endpoints are protected by the same access-token gate as chat.
- Secrets remain in server environment variables and are never included in browser responses.
