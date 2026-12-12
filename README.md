# CARLYX AI STUDIO

A mobile-first web chat interface powered by a cloud-hosted Qwen model.

## Architecture

- Browser: responsive HTML/CSS/JavaScript interface.
- Backend: Node.js built-in HTTP server.
- Model: Qwen Cloud API (remote inference; no local model download).
- Hosting: Render.

The Qwen API key is stored only in the Render environment and is never sent to the browser.

## Run locally

Requirements: Node.js 20+.

```bash
npm start
```

Open http://localhost:3000. Configure `QWEN_API_KEY` before sending chat messages.

## Render deployment

1. Create a new Web Service from this repository.
2. Runtime: Node. Build command: `npm install`. Start command: `npm start`.
3. Add environment variable `QWEN_API_KEY` with your Qwen Cloud key.
4. Set `QWEN_MODEL` to a model enabled for your account.
5. Set `QWEN_BASE_URL` to the endpoint matching the region where the key was created.
6. Deploy and verify `/api/health`.

A Qwen Cloud key may be usage-billed. A zero-dollar project budget does not guarantee free or unlimited model inference. Check provider pricing and quotas before using a paid key.

## Environment variables

- `PORT`: supplied by Render.
- `QWEN_API_KEY`: required secret.
- `QWEN_MODEL`: defaults to `qwen3.5-flash`.
- `QWEN_BASE_URL`: defaults to the Singapore OpenAI-compatible endpoint. The API key and endpoint region must match.

## Current scope

First milestone: text chat with Qwen Cloud. Image, audio, video, user accounts, persistent conversation storage, and streaming are intentionally not included yet.
