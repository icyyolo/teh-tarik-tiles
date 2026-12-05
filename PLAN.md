# PLAN — Teh Tarik Tiles (Void Deck CNY variant; folder name kept from the dropped neon direction)

Hackathon: JustBuildLah with Gemini 4, 5 Dec 2026. Core playable by 13:30 SGT, deploy freeze 15:00.

## Steps
- [x] 1. Scaffold: Vite + TS + Three.js web, Express TS server with stub `/api/gemini/*`, Dockerfile, LICENSE, README
- [x] 2. Singapore mahjong engine (pure TS, vitest): 148 tiles, bonus replacement, chow/pung/kong (exposed/concealed/added), claim priority, win detection, simple tai (cap 5), draw game
- [x] 3. Local rule-based bots (`web/src/engine/bots.ts`), `simulateHand` fuzz test over 200 seeds
- [x] 4. Void Deck CNY scene (see UI_CONCEPTS.md): HDB void deck at CNY twilight, emerald-felt folding table + wind compass, BLK 88 pillars, swinging red lantern garland, red stools, pineapple tarts + teh tarik, HDB skyline; ivory tiles with jade backs and gold hover outline; discard ring, lantern swing, win confetti. (Neon arcade direction dropped.)
- [x] 5. Game loop: you + 3 bots to a win or draw, claim bar, self-drawn win/kong, result panel with tai breakdown, Play again

## Notes
- `?autoplay=1` plays your seat with the bot logic at high speed (demo/verification). `window.__game` exposes the current game.
- Dev: web on :5174 (proxies `/api` to :8081), server on :8081.

## Later (not in this variant's core)
Gemini bot voices + voice coach (server routes already stubbed), Firebase Auth/Firestore, friend rooms.
