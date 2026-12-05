# Teh Tarik Tiles — Void Deck

Learn Singapore mahjong by voice so you can play with family. A 2.5D HDB void-deck (CNY)
mahjong table in the browser: you vs 3 local bots, Singapore rules (148 tiles with
flowers, seasons and animals), simple tai scoring.

## Stack
- `web/` — Vite + TypeScript + Three.js (all visuals generated in code), mahjong engine in `web/src/engine/` (vitest)
- `server/` — Express (TypeScript): serves the built app, `POST /api/gemini/*` routes (Vertex AI, default model `gemini-4-hydrogen`, project `justbuildlah26sin-6760`, location `global`; auth via the Cloud Run service account, no API key; override with `GEMINI_MODEL` / `GOOGLE_CLOUD_PROJECT` / `GOOGLE_CLOUD_LOCATION`)
- `Dockerfile` — Cloud Run image, listens on `$PORT`

## Run
```bash
pnpm install
pnpm test
pnpm dev            # web on :5174 (proxies /api to :8081)
pnpm --filter server dev   # server on :8081
pnpm build && pnpm start   # production build served by Express
```

## License
MIT
