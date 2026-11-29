# Rebuild: plan and progress

Requirements:
- R-001: multiplayer is reliable.
- R-002: server-client, thin client, own hand only, bots take dropped seats, one shared rules engine.
- R-003: hosted on MINI as a joshparrott.com app.
- R-004: private join codes.
- R-005: any change allowed.
- R-006: Texas 42 first, with a proper server-client architecture and code model, and no bugs.
- R-007: rebuild properly instead of patching bugs one by one.

Why: REVIEW.md lists what was wrong. Patching those one at a time is the "whack-a-mole" Josh ruled out. The rules,
the flow, the networking and the UI state are tangled in a 12k-line game.js full of globals, so the new app is
written from scratch with the old code as a reference. The module map is in ARCHITECTURE.md.

## Decisions

- **TypeScript, erasable syntax only.** Node 24 runs `src/` directly. esbuild bundles the client. `tsc --noEmit`
  runs strict. Why: the engine state, actions, events and protocol are shared by three programs, and the compiler
  keeps them in step.
- **Pure engine over JSON state.** `apply(state, seat, action) -> {state, events} | error`, and `view(state, seat)`.
  The seed for the shuffle lives in the state, and views never include it. Why: every game can be replayed and
  tested, saved to disk and resumed, and the same code runs on the server and in the browser.
- **One room host for online play and single player.** `src/host` runs on the server, and runs in the page for
  single player through a local transport that has the same interface as the WebSocket one.
- **Bots see only a seat's view.** They get exactly what a human at that seat sees.
- **The client renders; it never decides.** Legal moves for the seat to act come with its view.
- **The look stays the owners'.** The UI code is new, but the domino faces, textures, colours, sounds and table
  geometry (the upright v13 cross for T42) are carried over from the old app.
- **Old app untouched** until the new one replaces it. TN51 and Moon move to the new engine after T42.

## Protocol (draft)

Client to server:
- `create {name, rules}`
- `join {code, name}`
- `resume {code, token, lastEvent}`
- `sit {seat}`
- `start`
- `act {action}`
- `chat {text}`
- `leave`

Server to client:
- `joined {code, token, you}`
- `room {seats, phase}`
- `event {n, event, view}` (numbered, in order, each with the receiver's view after it)
- `snapshot {n, view}`
- `error {reason}`
- `chat`

Ground rules:
- Every action is checked against the engine.
- Each seat gets only its own view.
- A dropped seat has a grace period, then a bot plays it until its token comes back.
- Nobody takes a seat mid-game except with that seat's token.
- No client-side timeouts on human decisions.

## Steps

1. Rules spec for T42 from the old code: `docs/RULES-T42.md`. The owners' rule choices are listed at its end.
2. Toolchain: package.json, tsconfig (strict), esbuild build, Palladium testing framework.
3. Engine: tiles, rules options, contracts (trump, follow-me, doubles, Nello variants), bidding, play, scoring,
   marks, lay-down. Unit tests, plus a property test: thousands of random legal games, checking the invariants
   (every tile played once, 42 points per hand, legal follows, marks add up).
4. Bots: bid, trump and play from a view. Port the old AI's heuristics.
5. Room host and protocol: join codes, seat tokens, event log, bots, grace, resume. Tests with bot clients.
6. Server: HTTP and WebSocket, rooms saved to disk. Bot-client tests against a real server, including drops and
   reconnects.
7. Client: home, create and join by code, lobby, table, bid and trump panels, hand-end and game-end screens,
   single player through the local transport, offline shell.
8. Hosting: tx42.joshparrott.com on MINI (host.ps1 job on port 8152, tunnel route, DNS, gate passes WebSocket
   upgrades and the webmanifest), then Playwright end-to-end with four phones, then a real-phone test.
9. Later: TN51 and Moon on the same engine, then retire the old app.

## Progress

- 2026-11-28: fork, Palladium adoption, REVIEW.md. Old-app bug batch (v14.9.1, e90259e..607e702) fixed and
  reviewed. Josh then chose a proper rebuild (R-006, R-007). An abandoned extraction of the old classes was moved
  out of the repo. Step 1 is in progress.
