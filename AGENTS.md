# AGENTS.md — brief for the agent taking over this copy

You are taking over **Teh Tarik Tiles**, a Singapore mahjong web game built today for the
hackathon "JustBuildLah with Gemini 4 for Everyone" (Google Singapore, 5 Dec 2026).
This folder is a snapshot of the main build ("variant B, Void Deck CNY"). Build on the idea,
take it further, and feel free to come up with your own twist, as long as it stays playable.

## The idea (keep this)
- Pitch: **learn Singapore mahjong by voice, so you can play with family at Chinese New Year.**
- Setting: an HDB void deck ("Block 88") on a CNY evening: folding table, red plastic stools,
  lanterns, teh tarik, HDB windows lit behind. Warm, festive, local. Not neon, not casino.
- You play against 3 bots with personalities who talk: seat 1 Auntie Mei (South, chatty),
  seat 2 Uncle Lim (West, gruff kopitiam uncle), seat 3 Ah Boy (North, cheeky teen cousin).
  Ah Ma is the voice coach: hold a button, ask a question out loud, she answers out loud.
- Gemini only. Bot moves are local logic; Gemini does speech, table talk and coaching.

## What already works
- `web/src/engine/`: Singapore mahjong rules in pure TS (148 tiles, flowers/animals with bonus
  draw, chow/pung/kong, claim priority, win detection, simple tai capped at 5, draw game).
  Bots in `bots.ts`. Tested with vitest (`pnpm test`).
- `web/src/scene/`: Three.js 2.5D void deck scene, procedural tiles (no image assets),
  lantern sway, HDB window flicker, steam, eased tile arcs, firecracker + red-packet win burst.
- `web/src/game/controller.ts`, `web/src/ui/hud.ts`: game loop, claim bar, result panel, WebAudio
  sounds made in code, mute button.
- `server/src/gemini.ts`: Express routes on **Vertex AI** (service-account auth, no API key):
  - `POST /api/gemini/react {seat, event, detail?, withAudio?}` -> in-character Singlish line + WAV
  - `POST /api/gemini/coach {question | audio, state?, withAudio?}` -> `{heard?, text, audio?}`
  - `POST /api/gemini/tts {text, voice?}`
  Text: `gemini-4-hydrogen` (also understands spoken audio). Speech: `gemini-3.8-flash-tts`.
  Per-IP rate limit 30/min. Local run needs gcloud credentials
  (`GOOGLE_APPLICATION_CREDENTIALS` or `gcloud auth application-default login`).
- `web/src/auth/auth.ts`: Firebase Google sign-in (`initAuth`, `onUser`, `signIn`, `signOut`,
  `mountSignIn(el)`), lazy-loaded, guest play still works. Firebase web config is public by design.
- `web/src/voice/voice.ts` + `coachPanel.ts`: `Voice` class (queued playback, throttles,
  push-to-talk mic recording, `onSpeak`/`onTalking` hooks) and `mountCoach(el, voice, getState)`.
  **Built and unit-tested but NOT yet wired into the game.** That is the first job.

## Run it
```
pnpm install
pnpm --filter server dev      # :8081 (needs gcloud credentials for Gemini)
pnpm dev                      # web on :5174, proxies /api to :8081
pnpm test && pnpm build       # must stay green
```
`?autoplay=1` makes your seat play itself (quick end-to-end check). `window.__game` exposes state.

## What to do next (in order; each step should end playable, tested, committed)
1. **Wire the voice.** In `main.ts`/controller: create one `Voice`; on game events (hand start,
   discards, claims, win, draw) call `voice.react(seat, event, detail)` for the bot involved;
   show the returned line as a speech bubble over that bot's name plate while it plays.
   Mount `mountCoach` bottom-left with a `getState` that summarises your hand, discards,
   wind and tiles left. Mount `mountSignIn` on a title screen and small in the top bar.
2. **Title screen** ("Block 88 Void Deck — Teh Tarik Tiles"), sign-in slot, Play button,
   a 3-line "how to play" that Ah Ma reads aloud on first visit.
3. **Teaching moments.** When you could pung/chow/win, have Ah Ma offer a one-line hint
   (throttled, can be turned off). This is the "learn by voice" hook judges will remember.
4. **Bots that feel alive.** Name plates that glow while talking; a tiny idle bob; bots
   occasionally tease each other (rare, throttled to save quota).
5. **Battle pass (no money).** XP for finishing hands, winning, asking Ah Ma questions.
   Tiers unlock cosmetics made in code: tile-back colours, table felt, lantern styles,
   Ah Ma voice lines. Store per user in Firestore (`users/{uid}`), localStorage for guests.
6. **Play with friends (stretch).** Firestore room by 4-letter code; empty seats stay bots.
7. **Mobile pass.** Check 390x844 portrait and 844x390 landscape: hand readable, buttons tappable.

## Hard rules
- No API keys or secrets in the repo, ever. Gemini goes through the server only.
- Build from scratch: no assets or code copied from other mahjong projects. Everything procedural.
- No gambling or money talk anywhere (prompts already say so). Keep it family friendly.
- Do not add AI-tool attribution lines (e.g. Co-Authored-By) to commits or files.
- Keep `pnpm test` and `pnpm build` green; add tests for new engine/logic code.
- This copy has no git remote. Do not push or deploy unless the owner asks.
- Timebox: deploy freeze 15:00 SGT, submission 15:30–16:00 SGT. Ship working over ambitious.
