# Teh Tarik Tiles — Neon

Learn Singapore mahjong by voice so you can play with family. A 2.5D neon-arcade
mahjong table in the browser: you vs 3 local bots, Singapore rules (148 tiles with
flowers, seasons and animals), simple tai scoring.

## Stack
- `web/` — Vite + TypeScript + Three.js (all visuals generated in code), mahjong engine in `web/src/engine/` (vitest)
- `server/` — Express (TypeScript): serves the built app, `POST /api/gemini/*` routes (key from `GEMINI_API_KEY`, server-side only)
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
