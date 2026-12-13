# CARLYX AI STUDIO

A mobile-first web chat interface powered by a cloud-hosted Qwen model.

## Architecture

- Browser: responsive HTML/CSS/JavaScript interface.
- Backend: Node.js built-in HTTP server.
- Model: Qwen3.5-Flash through Alibaba Cloud Model Studio.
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
3. Add `APP_ACCESS_TOKEN` as a private secret of at least 32 characters. Generate it with a password manager or a secure random generator. The browser stores the entered token only in the current session.
4. Add `QWEN_API_KEY` with an API key created in the Singapore region of Alibaba Cloud Model Studio.
5. Set `QWEN_MODEL` to a model enabled for your account. The default is `qwen3.5-flash`.
6. Keep `QWEN_BASE_URL` as `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` for a Singapore key. If your key belongs to another region, use that region's official endpoint instead.
7. Deploy and verify `/api/health`.

**Important:** Model Studio API keys are region-bound. The API key and endpoint must belong to the same region. Workspace-specific endpoints are also supported by Alibaba Cloud; use the endpoint shown in your Model Studio workspace if you choose that format.

Qwen API inference is usage-billed unless your account has applicable credits or a free promotion. The project hosting target is $0, but this does not guarantee free or unlimited model inference. Check the provider's current pricing and quota before using a key.

## Environment variables

- `PORT`: supplied by Render.
- `APP_ACCESS_TOKEN`: required shared access secret, minimum 32 characters. Without it, chat requests are blocked. This is temporary shared-token protection, not individual user accounts or role-based authentication.
- `QWEN_API_KEY`: required secret.
- `QWEN_MODEL`: defaults to `qwen3.5-flash`.
- `QWEN_BASE_URL`: defaults to the documented Singapore OpenAI-compatible endpoint. The API key and endpoint region must match.

## Current scope

First milestone: text chat with Qwen Cloud. Image, audio, video, user accounts, persistent conversation storage, and streaming are intentionally not included yet.
