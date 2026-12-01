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
  (Retired 2026-11-30, R-038.)

## Texas 42 rule decisions (from RULES-T42.md section 7)

Kept as the owners built them: one round of bidding; all pass throws the hand in and the next dealer deals; the
opening mark bid is at most 2x, then only one more mark at a time; Nello is a 42-level bid, the partner sits out
and the bidder leads; no Plunge, Splash or Sevens; Doubles trump with Doubles Follow Me; No Trump is doubles-high;
Call for the Double; the hand ends the moment it is made or set, and a set costs the bid's marks.

Fixed in the rebuild:
- The engine enforces the bid rules (the old app only limited its own buttons).
- "Nello declared" belongs to the winning bid, never to whoever declared last. An undeclared Nello is open only where
  a Nello for the same marks could have been bid instead, so not declaring can't choose a Nello's marks (R-046).
- The game's end is a typed result, not matched from text. The first dealer is drawn from the seed.
- A lay-down is offered only when it is certain from the bidder's own view (their hand and the played tiles), so it
  can't be wrong and never leaks a hand. There is no accept or contest step.
- Call for the Double is offered after any trump lead but the double on trick 1, whether or not the bidder holds the
  double, so the offer doesn't show where the double is (RULES-T42.md 7.20).
- The engine accepts only a move from the seat's legal list and stores the listed copy, never the client's object.

For the owners to confirm:
- With "Must declare Nello" off, an undeclared Nello is open only where declaring it would have been legal. This
  removes some Nello contracts the old app allowed (a 2x won before any Nello, then played as Nello).
- In Nello the partner who sits out keeps their 7 tiles unplayed; the UI should show them face down or set aside.

## Protocol

Types in `src/protocol/messages.ts`; every client message is checked by `parseClientMessage`.

Client to server:
- `create {name, options?}` (missing options take the defaults)
- `join {code, name}` (code in any case; refused while a game is on or when the room is full)
- `resume {code, token, after}` (`after` is the last event number the client holds, or `null` when it holds none,
  as after a page reload: it is then sent the view only, numbered from the room's next event)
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
  resume, the events after `after`: empty if nothing was missed, and empty with another `n` when the client can't
  simply carry on because the missed events are no longer kept (an earlier game). A player's first resume after a
  restart, when `after` is past the last event the room file held, gets the events from the file's end instead, so `n` is
  at or before `after`: the file can be older than what the client saw, and the events numbered since may differ.
- **The client's rule:** it holds the next number it expects. When an update's `n` is that number it applies the
  events. Any other `n`, before or after, means it drops what it holds, takes the view as it is, and expects
  `n + events.length` next.
- `chat {seat, name, text}`
- `error {reason, message}`; `replaced` when the seat was resumed on another connection, which then closes;
  `tooFast` when a message went over a rate limit (it is dropped, the connection stays); `roomClosed` when the room
  closed under the player (sent to everyone in a room that hit an error).

Ground rules:
- Every action is checked against the engine.
- Each seat gets only its own view.
- A dropped seat has a grace period. After it, in a game a bot covers the seat until its token comes back; outside a
  game the seat is freed. Covered seats open when the game ends.
- Nobody takes a seat mid-game except with that seat's token.
- With nobody connected the room waits; no bot moves.
- Event numbers carry on across games in a room.
- No client-side timeouts on human decisions.

## Server

All settings are in `src/server/config.ts`; `PORT` (default 8152), `HOST` (the address it listens on, default
`127.0.0.1`; `0.0.0.0` on a hosting service), `TX_DOM_CLIENT_ADDRESS` (below), `TX_DOM_DATA` and `TX_DOM_DIST` come
from the environment. A value that isn't allowed stops the start.

- **Rooms on disk.** One JSON file per room in the data folder, written 500 ms after the first change since the last
  write (changes in between collect into one write) and removed when the room closes. Each file is written to a
  temporary name and renamed over the old one. A write that fails keeps its change and is tried again every 500 ms;
  the failure is logged once, and the recovery once. The file holds the options, players, leader,
  ready list, since when nobody has been connected (`emptySince`, null while someone is) and the match as its seed
  plus every move (`src/host/saved.ts`, format 2, which names the room's game; a format-1 file is a Texas 42 room,
  and a file without `emptySince` loads as a room someone was connected to); loading replays the moves
  through the engine. A file that is damaged, from another format, or holds another room's code is renamed `.bad`
  and logged, and the server starts without it.
- **Restart.** Saved rooms open under their old codes with every player away and the grace period running. A lobby
  nobody returns to closes after grace; in a game, bots cover seats after grace, and the room closes after the idle
  time if nobody comes back.
- **Idle cleanup.** A room with nobody connected closes 12 hours after it emptied. The time it emptied is saved with
  the room, so a restart doesn't reset it: the server restarts every few hours, and before R-028 rooms everyone had
  dropped out of were kept for ever. Bots make no move while nobody is connected.
- **A room that errors closes, alone.** An exception inside a room, from a message or from one of its timers, is
  logged with the room's code, every player in it (and one coming in when it failed) gets `roomClosed`, and the room
  is closed and its file removed.
  Other rooms play on.
- **Shutdown order** (SIGINT, SIGTERM, SIGHUP, and SIGBREAK on Windows): stop taking messages and cut every socket without telling the rooms, cancel
  every room's timers, write every waiting change, exit. Nothing changes after the write, and players get their
  grace period when the server comes back.
- **Rate limits** (token buckets): create, join and resume per client address, so trying codes or opening rooms is
  slow even across new connections; every message per connection; chat per connection. Where the address comes
  from is `TX_DOM_CLIENT_ADDRESS` (R-040): `cloudflare-tunnel` (the default) takes `CF-Connecting-IP` only when the
  socket comes from loopback (`cloudflared` on the same machine); `x-forwarded-for` takes the right-most
  `X-Forwarded-For` entry, the one a hosting service's proxy added (the entries left of it are the client's own
  and can be forged); `socket` takes the socket's address. Each falls back to the socket's address. An IPv6
  address counts by its /64 network (one home or phone line gets a whole /64); an IPv4 address written as IPv6
  (`::ffff:…`) counts as the IPv4 address.
- **Socket limits.** Messages over 4 KB close the connection (1009). Text that isn't JSON and binary frames get
  `badMessage`. Each socket is pinged every 25 s and dropped if it didn't answer the last ping. A client more than
  1 MB behind on reading is dropped rather than queued for. An exception while handling a message is logged and
  closes that one socket.
- **Static files.** GET and HEAD only, from the built client folder. Paths that reach outside it, hidden files and
  unknown file types are 404. Hashed bundles (`assets/<name>-<8 character hash>.js` or `.css`, which the client
  build must produce) are cached for a year; everything else is `no-cache`.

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
   Step 7c finishes lean (Josh, 2026-11-29: playable first, polish later and only what he asks for after playing):
   1. HUD and choice-card views, DOM helpers, sound (done, uncommitted at the time of writing).
   2. In parallel: home screen with the rules card and the online lobby (agent); banners and the BONES drawer
      (agent); the game screen that joins tiles, HUD, card and menu (me).
   3. `app.ts` routes between screens; `main.ts` starts it. Old game files deleted.
   4. tsc, tests, Palladium check, commit, then one review for the whole of step 7c.
8. Hosting: tx42.joshparrott.com on MINI (host.ps1 job on port 8152, tunnel route, DNS, gate passes WebSocket
   upgrades and the webmanifest), then Playwright end-to-end with four phones, then a real-phone test.
9. Later: TN51 and Moon on the same engine, then retire the old app. **Done 2026-11-30 (R-038).**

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
- 2026-11-29: step 6, the server (`src/server/`). Node HTTP and `ws` on one port: the built client, WebSockets at
  `/ws`, rooms saved to disk and loaded back on start, idle cleanup, rate limits and socket limits (see Server).
  Connection tracking and the grace and idle timers moved out of `Room` into `Presence`. Tests start a real server
  on a free port: four WebSocket clients playing a whole game with every event once and in order, a dropped
  connection resumed with nothing missed, a replaced connection, the server stopped mid-game and started again
  from the same folder with all four players resuming and finishing, each rate limit, bad and oversize frames,
  other WebSocket paths, and the HTTP rules. Unit tests cover the save format, the disk store, the limiters and
  static paths. After review: a room whose code throws closes alone with `roomClosed` (tested from a message and
  from a timer), failed writes are retried, IPv6 is limited per /64, and a restart from a room file older than what
  players saw is tested end to end (players reset from the view and the numbering carries on).
- 2026-11-29: step 7, part 1: the client's network and state, no UI yet. `src/client/net/`: one `Transport`
  interface; the WebSocket transport retries after 250 ms growing to 4 s and starts over once a socket opens; the
  local transport runs a `src/host` room in the page and copies every message through JSON on a later tick, as a
  socket would; `LocalStore` keeps the single-player room in localStorage in the server's save format.
  `src/client/state/`: the state as plain data and a pure reducer for the client's rule, and `GameClient`, which
  resumes its seat on every new connection, sends moves only while online (never queued), queues one create or join
  until the connection opens, remembers the seat across reloads, and after `replaced` waits for the player to take
  the seat back (two tabs would otherwise take it from each other forever). Moves wait until the host answers what
  the client asked on this connection (`waiting`: an entry or a resume), so nothing is sent from a seat the host
  hasn't given back yet; a resume refused for a reason that leaves the seat (too fast: four phones can share one
  address) is asked again after 1, 2, 4, then 8 s; any other refusal of a resume lets the seat go, so it is never
  asked forever. A stored seat is checked against the code and token formats before it is used. A create or join
  lost to a dropped connection is reported (`lost`), so the player can try again. The UI hears "online" in the same
  change as the resume or entry, so nothing it sends on hearing it gets in first. Leaving remakes the connection,
  so nothing still on its way (a late `joined`, a bot's move) puts the client back in the room; room messages
  reaching a client with no seat are ignored. A transport whose down listener already reconnected makes no second
  connection, and a connection that never opened never goes down. Tests: the reducer, the controller over a fake
  transport, the WebSocket transport over fake sockets, single-player games to the end through the local transport
  with a page reload from storage, and two phones over real WebSockets to a real server finishing a game while one
  connection is cut three times, and after a reload.
- 2026-11-29: step 7, part 2: the build and the offline shell. `tools/build.ts` bundles the client with esbuild and
  puts its script and styles inside `index.html` (`tools/page.ts`, which refuses a bundle that would end its element
  early and stamps a version from the filled page), so a phone never pairs a saved page with other scripts. Images
  and sounds the client imports get content-hashed names under `dist/assets/`; files from earlier builds are kept,
  and the page is written last by renaming a finished file. The service worker (`src/client/web/offline.ts`, tested
  in Node over a fake cache) opens the page from its saved copy at once and fetches a fresh one behind it; a new
  version stamp replaces the saved copy, drops bundles it no longer uses and tells open pages. It answers only
  navigations to `/` that carry the join code, so the gate can still add the code to a bare address, and saves a
  copy that is never marked redirected and carries no cookie. The server answers `If-None-Match` with 304 and
  caches the hashed images and sounds for good. Manifest and icons sit at fixed addresses.
- 2026-11-30: step 9 (R-038). Josh played the new Tennessee 51 and Texas Moon, so the old app is gone: the root
  `index.html`, `sw.js`, `manifest.webmanifest` and `cover-test.html`, `assets/js/`, `assets/css/`, and the images and
  sounds only it used (the bgm1-3 music, `splash-bg.png`, `icon-512.png`). `assets/` keeps the images and sounds the
  client imports. The old files stay in git history: read them at fa3a0a4 (`git show fa3a0a4:assets/js/game.js`).
- 2026-12-01: R-040, any host. `HOST` and `TX_DOM_CLIENT_ADDRESS` settings (above; the defaults keep Josh's tunnel
  setup as it was). The service worker answers every navigation to `/` from the saved page, with or without
  `?join=`, since on other hosts the address carries no code. Josh's gate still works: a first visit has no worker,
  so the gate answers it, and a browser only gets the worker after the gate let it in.

## To do (Josh, 2026-11-29, after playing)

Not started. Each is a requirement in REQUIREMENTS.md; fix by design, not one-off patches.

- [ ] R-010: phone sideways, the score boxes wrap "Team 1" onto two lines.
- [ ] R-009: the trump marker is still too small; model it on John's game (docs/OLD-LOOK.md, his CLAUDE.md).
- [ ] R-011: the hand-end pop-up uses John's round-end layout, with our text size.
- [ ] R-012: sounds timed exactly to what they belong to; design a timing system (sound cues carried with the
      animation plan, not per-sound delays).
- [ ] R-013: Menu, BONES and every layer like them close on a tap outside, through one shared layer model.
- [ ] R-014: an orientation change sometimes doesn't lay the table out for the new shape; find the design flaw.
- [ ] R-015: landscape right panel shows dominoes flat; use the regular upright orientation unless it breaks the layout.
- [ ] R-016: the BONES drop-down is hard to see against the table.
