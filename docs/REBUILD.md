# Multiplayer rebuild: plan and progress

Requirements: R-001 (reliable), R-002 (server-client, thin client, own hand only, AI takes dropped seats, one
shared rules engine), R-003 (hosted on MINI as a joshparrott.com app), R-004 (private join codes), R-005 (any
change allowed). Why: see REVIEW.md, "How multiplayer works today".

## Target shape

```
assets/js/engine/      ES modules, no DOM, run in the browser AND in Node
  tiles.js             tile helpers, count values, sets per mode
  game-state.js        trick play: legal moves, follow suit, trick winner, points (today GameStateV6_4g)
  session.js           hand/score/marks/dealer bookkeeping (today SessionV6_4g)
  bidding.js           bidding order and rules (today initBiddingRound/runBiddingStep/finalizeBidding)
  contracts.js         trump, Nello (active seats, doubles as suit), Call for Double, Doubles Follow Me
  moon.js              widow swap, Moon scoring
  lay-down.js          lay-down detection and award
  ai/                  bid, trump, play, widow choices (today ai-engine.js + choose_tile_ai)
  match.js             Match: one game as a state machine. apply(seat, action) -> events | error.
                       view(seat) -> what that seat may see. Deterministic given a seeded shuffle.
assets/js/engine-globals.js  module that exposes the engine to the classic scripts (game.js etc.)

server/                Node (ESM), port 8152, behind tx42.joshparrott.com (tunnel + join-code gate)
  server.js            HTTP: serves the app's static files; WebSocket on /ws
  rooms.js             Room: join code, seats + seat tokens, its Match, AI pacing, disconnect -> AI
  protocol.js          message validation and dispatch
  test/                bot clients play full T42 / TN51 / Moon games against a real server

assets/js/net/         the thin client
  connection.js        socket, reconnect with resume(code, token, lastEvent)
  table-client.js      turns server events into the existing animations; sends actions
```

## Protocol (draft)

Client -> server: `create {name, mode, marksToWin, rules}` · `join {code, name, token?}` · `seat {seat}` ·
`start` (room creator) · `act {action}` where action is one of bid / pass / trump / nello options / widow / call
double / play / lay down · `resume {code, token, lastEvent}` · `chat {text}` · `leave`.

Server -> client: `room {code, seats, you, token}` · `event {n, ...}` (numbered, in order) · `snapshot {n, view}` ·
`error {reason}` · `chat`.

Rules of the road: the server checks every action against the Match (right seat, right phase, legal move); each
seat is sent only its own hand (others: counts; revealed tiles only when the rules reveal them); a seat whose
socket drops gets a grace period, then AI plays it until its token reconnects; nobody joins a seat mid-game except
by its token; human decisions have no client-side timeouts.

## Phases

1. Shared engine: move the rules out of game.js into assets/js/engine/ (pure, tested in Node with the 9,000-hand
   simulation), game.js uses them. Single player must play exactly as before.
2. Match: the whole game flow as a state machine over the engine, with tests for every mode and contract.
3. Server: rooms, join codes, tokens, AI seats, resume; bot-client tests of full games.
4. Thin client: lobby (create / join by code / seats / start), event-driven table, reconnect. Remove the old
   host/relay code (multiplayer.js host logic, legacy handlers, observer mode unless rebuilt on the server).
5. Hosting: tx42.joshparrott.com on MINI (host.ps1 job, tunnel route, gate passes WebSocket upgrades and
   manifest.webmanifest), then a real-phone test.
6. Later (Josh: "may"): single player and Pass & Play run on a local Match too, and a Palladium OOP pass.

## Progress

- 2026-11-28: fork, Palladium adoption, REVIEW.md. Non-multiplayer bug batch (engine 1-12, shell 1/2/4/5/7,
  MP 18) committed e90259e..783437a as v14.9.1; independent review in progress. Next: phase 1.
