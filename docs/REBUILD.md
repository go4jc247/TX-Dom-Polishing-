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
  Why: every game can be replayed and tested, saved to disk and resumed, and the same code runs on the server and
  in the browser.
- **A fresh 128-bit seed for every deal, from the host.** `newGame(options, seed)` and the host's
  `{type: "nextHand", seed}` each carry a seed the host draws from a crypto RNG (`crypto.getRandomValues`), and the
  state keeps no seed at all. Why: the shuffle (sfc32) is fast but not secret, and a 32-bit seed can be found by
  trying them all against your own hand. With a new 128-bit seed each deal there is nothing to find. A thrown-in hand
  goes to `handOver` like any other, so the host deals every hand. The room log keeps the seeds, so games replay.
- **One room host for online play and single player.** `src/host` runs on the server, and runs in the page for
  single player through a local transport that has the same interface as the WebSocket one.
- **Bots see only a seat's view.** They get exactly what a human at that seat sees.
- **The client renders; it never decides.** Legal moves for the seat to act come with its view.
- **The look stays the owners'.** The UI code is new, but the domino faces, textures, colours, sounds and table
  geometry (the upright v13 cross for T42) are carried over from the old app.
- **Old app untouched** until the new one replaces it. TN51 and Moon move to the new engine after T42.

## Texas 42 rule decisions (from RULES-T42.md section 7)

Kept as the owners built them: one round of bidding; all pass throws the hand in and the next dealer deals; the
opening mark bid is at most 2x, then only one more mark at a time; Nello is a 42-level bid, the partner sits out
and the bidder leads; no Plunge, Splash or Sevens; Doubles trump with Doubles Follow Me; No Trump is doubles-high;
Call for the Double; the hand ends the moment it is made or set, and a set costs the bid's marks.

Fixed in the rebuild:
- The engine enforces the bid rules (the old app only limited its own buttons).
- "Nello declared" belongs to the winning bid, never to whoever declared last. An undeclared Nello is open only where
  declaring it with that bid would have been legal, so "Nello restricted to 1x first" can't be dodged.
- The game's end is a typed result, not matched from text. The first dealer is drawn from the seed.
- A lay-down is offered only when it is certain from the bidder's own view (their hand and the played tiles), so it
  can't be wrong and never leaks a hand. There is no accept or contest step.
- Call for the Double is offered after any trump lead but the double on trick 1, whether or not the bidder holds the
  double, so the offer doesn't show where the double is (RULES-T42.md 7.20).
- The engine accepts only a move from the seat's legal list and stores the listed copy, never the client's object.

For the owners to confirm:
- With "Must declare Nello" off, an undeclared Nello is open only where declaring it would have been legal. This
  removes some Nello contracts the old app allowed under "Nello restricted to 1x first".
- In Nello the partner who sits out keeps their 7 tiles unplayed; the UI should show them face down or set aside.

## Protocol

Types in `src/protocol/messages.ts`; every client message is checked by `parseClientMessage`.

Client to server:
- `create {name, options?}` (missing options take the defaults)
- `join {code, name}` (code in any case; refused while a game is on or when the room is full)
- `resume {code, token, after}` (`after` is the last event number the client holds)
- `sit {seat}` (lobby only)
- `start` (the leader only)
- `act {action}` (checked by the engine)
- `ready` (at hand end; the next hand is dealt when every connected player is ready)
- `chat {text}`
- `leave`

Server to client:
- `joined {code, token, seat}`
- `room {room}` (seats, leader, phase; sent to everyone on every change). While the leader is disconnected the lead
  passes to the lowest connected player.
- `update {n, events, view}`: the events numbered from `n`, in order, then the receiver's view after them. On
  resume, the events after `after`: empty if nothing was missed, and empty with `n` past `after + 1` when the missed
  events are no longer kept (an earlier game), so the client starts again from the view.
- `chat {seat, name, text}`
- `error {reason, message}`; `replaced` when the seat was resumed on another connection, which then closes.

Ground rules:
- Every action is checked against the engine.
- Each seat gets only its own view.
- A dropped seat has a grace period. After it, in a game a bot covers the seat until its token comes back; outside a
  game the seat is freed. Covered seats open when the game ends.
- Nobody takes a seat mid-game except with that seat's token.
- With nobody connected the room waits; no bot moves.
- Event numbers carry on across games in a room.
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
  out of the repo. Steps 1 and 2 done.
- 2026-11-28: step 3, the Texas 42 engine (`src/engine/t42/`), with unit tests and 400 random games checked move by
  move (tile conservation, points, marks, refusals of illegal and malformed moves, no hidden tiles in views, replay,
  JSON, hands ending exactly when made, set or caught in Nello, and every offered lay-down played out to prove it
  wins every trick). Each deal now takes a 128-bit seed from the host.
- 2026-11-29: step 4, the bots (`src/engine/ai/`). Written fresh on the new view model rather than ported. A bot is a pure function of its seat's view. It tracks what each seat can still hold (voids shown by
  failing to follow), pulls trump, gives count only when no one left to play can take the trick, calls for the
  double when it lacks it, lays down when sure, and plays Nello as bidder or defender. Bidding predicts the points
  a hand takes for each contract from its shape; the weights are fitted by simulating thousands of hands played by
  these same bots (`tools/calibrate-bots.ts`). Nello's chance is a logistic curve in ln(1 + exposure), and a hand
  that could lay down at its first lead counts as certain, so bots do bid Nello, 42 and marks. Tests: whole bot
  games with every move accepted and the same seed replaying the same game, bots beating random players, set
  positions with a clear right play, and card reading under each doubles rule.
- 2026-11-29: step 5, the room host (`src/host/`) and protocol (`src/protocol/`). A room's record and its match are
  plain immutable data (the seed plus every move replays the match), ready for step 6 to save. The seat is a
  player's identity and the token proves it on resume. Time and randomness are injected, so the tests run whole
  games on a fake clock: lobby and refusals, four players each seeing only their own hand, bot pacing, drops
  covered after grace and resumed with exactly the missed events, a second connection replacing the first, a room
  with nobody connected waiting, leaving mid-game, and a second game. Left for step 6: rooms where everyone dropped
  mid-game stay until someone resumes (idle cleanup), and rate limits on joins and chat.
