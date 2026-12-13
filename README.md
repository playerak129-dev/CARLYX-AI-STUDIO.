# CARLYX AI STUDIO

Mobile-first web studio foundation with a modular Node.js backend and Qwen Cloud chat.

## Architecture

- Browser: responsive HTML/CSS/JavaScript interface.
- HTTP application: src/app.js.
- Configuration: src/config.js.
- API routing: src/routes/.
- Security: src/security/.
- Input validation: src/validation/.
- Provider adapters: src/providers/.
- HTTP utilities: src/http/.
- Architecture decisions: docs/ARCHITECTURE.md.

The Qwen API key is stored only in the server environment and is never sent to the browser.

## Run locally

Requirements: Node.js 20+.

Set APP_ACCESS_TOKEN to a private random secret of at least 32 characters and set QWEN_API_KEY to a valid provider key. Then run:

```bash
npm start
```

Open http://localhost:3000.

## Render deployment

1. Create a Web Service from this repository.
2. Runtime: Node. Build command: npm install. Start command: npm start.
3. Configure APP_ACCESS_TOKEN as a private secret (32 characters minimum).
4. Configure QWEN_API_KEY as a private secret.
5. Set QWEN_MODEL to a model enabled for your account (default: qwen3.5-flash).
6. Keep QWEN_BASE_URL aligned with the region of the API key.
7. Deploy and verify /api/health.

Inference may be usage-billed unless your account has credits or an applicable free offer. Check provider pricing and quota before use.

## Environment variables

- PORT: supplied by Render; defaults to 3000 locally.
- APP_ACCESS_TOKEN: required shared access secret, minimum 32 characters. It is not individual user authentication.
- QWEN_API_KEY: required secret for chat.
- QWEN_MODEL: defaults to qwen3.5-flash.
- QWEN_BASE_URL: defaults to the Singapore OpenAI-compatible endpoint.

## Current scope and honest limitations

The current product remains a Qwen text-chat prototype. It does not yet provide video generation, user accounts, persistent projects, durable file storage, or conversation persistence. The rate limiter is process-local and resets on restart; it must be replaced by a shared store before scaling to multiple instances.

The modular structure prepares the future Project, Scene, GenerationJob and Asset domains without pretending that persistence or a video engine already exists.

## Tests

- npm run check: syntax checks for the entry point, backend modules and browser script.
- npm test: Node.js built-in test suite.
