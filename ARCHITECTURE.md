# tx-dom: architecture

The module map. Agents read this before adding code, and put new code where it says.
Keep it current: update it in the same change that adds, moves or removes a module.

The game is being rebuilt (R-006, R-007): Texas 42 first, as a server-client app with one rules engine. The new code
lives in `src/`, `test/` and `tools/`. The old app (`index.html`, `assets/`, `sw.js`) stays as it is, as a reference
and for Tennessee 51 and Texas Moon, until the new app replaces it. Plan and progress: `docs/REBUILD.md`. Rules:
`docs/RULES-T42.md`.

## Modules (new app)

| Module | Its one job | May depend on |
|---|---|---|
| `src/engine/` | The rules. A match is plain JSON state; `apply(state, seat, action)` returns the new state and events, or an error. `view(state, seat)` is what that seat may see. Seeded shuffle; no DOM, Node, timers, clock or `Math.random`. Shared by every game: `tiles.ts` (the double-six set, count), `rng.ts` (seeded sfc32 and shuffle), `seats.ts` (seats, teams, turn order). | nothing |
| `src/engine/t42/` | Texas 42 (docs/RULES-T42.md): `options.ts` (table options and their validation), `contract.ts` (trump, following suit, trick winner), `bidding.ts` (legal bids, contract choices), `laydown.ts` (when a lay-down is certain), `state.ts` (state, actions, events), `play.ts` (playing tiles, Call for the Double, taking tricks, scoring a hand), `moves.ts` (every legal move for a seat, and matching a sent move to one), `game.ts` (`newGame`, `apply`, `applyHost`: dealing, the auction, the contract), `view.ts` (one seat's view). | `src/engine/` |
| `src/engine/ai/` | Bot decisions (bid, trump, play) from a seat's view only, so bots can't see hidden hands. Pure and deterministic. `bot.ts` is the entry (`chooseAction`); `knowledge.ts` and `reading.ts` track what each seat can hold; `play.ts` (trump hands) and `nello.ts` are play strategies; `shape.ts` and `bidding.ts` judge a hand and bid, with weights fitted by `tools/calibrate-bots.ts`. | `src/engine/` |
| `src/protocol/` | Message types between client and server, and the validator for client messages (join-code and token formats, name and chat limits). | `src/engine/` (types, and its option and seat validators) |
| `src/host/` | A room: seats, join code, seat tokens, its match, numbered event log, bots for empty or dropped seats, pacing and grace timers. Runs on the server, and in the browser for single player. Time and randomness come in through an injected clock and seed source. `rooms.ts` (every room by code, one session per connection), `room.ts` (one room's live side), `presence.ts` (who is connected, grace and idle timers), `room-record.ts` (a room's data and the pure changes to it), `match.ts` (the match and its numbered event log), `saved.ts` (the save format), `pacing.ts`, `sources.ts` (the clock, randomness and store interfaces). | `src/engine/`, `src/protocol/` |
| `src/server/` | Node: serves the built client, WebSocket at `/ws`, keeps every room on disk so a restart resumes games. `config.ts` (every setting), `limits.ts` (rate limiters), `disk-store.ts` (one file per room), `static-files.ts` (the built client), `server.ts` (HTTP and WebSocket), `app.ts` (puts store, rooms and server together; stops them in order), `main.ts` (reads the environment, starts the app, stops it on a signal). | `src/host/`, `src/protocol/` |
| `src/client/net/` | Transports with one interface: WebSocket (online, reconnects with a growing pause) and local (single player, a `src/host` room in the page), plus `local-store.ts`, which keeps the single-player room in the browser's storage. | `src/protocol/`, `src/host/` (local only) |
| `src/client/state/` | The client's state as plain data and the pure reducer for each server message (`state.ts`), the controller that holds it, resumes the seat on every new connection and sends the player's moves (`client.ts`), and the seat kept across page loads (`memory.ts`). | `src/client/net/`, `src/protocol/`, `src/engine/` (types and the seat validator) |
| `src/client/ui/` | Draws the table from the latest view and animates events; turns taps into actions. Never decides an outcome. `table.ts` (what the table shows: a seat's view stepped through events), `plan.ts` (the animation plan for a batch of events), `layout.ts` (where everything goes for a screen size, from the safe-area insets), `sprites.ts` (every tile as a keyed sprite on that layout), `domino.ts` (a tile's SVG markup), `stage.ts` (the moves from one frame's tiles to the next, on 28 elements that are never added or dropped), `playback.ts` (when each frame is shown: the queue, catch-up speed and skip), `tile-layer.ts` (the 28 tile elements, moved by the browser's animations), `hud.ts` (scores, tags, bids, trump: what the HUD shows), `panels.ts` (which choice card shows and what it offers), `bones.ts` (the BONES drawer's tiles), `route.ts` (which screen shows: home, lobby or table). | `src/client/state/`, `src/client/net/` (the `Later` timer type), `src/engine/` (types and pure helpers), `src/protocol/` (types) |
| `src/client/screens/` | The page's elements, drawn from what `src/client/ui/` decides. `game-screen.ts` is the table: the tiles, `hud-view.ts` (scores, tags, bids, trump, LEAD), `panel-view.ts` (the choice card: bid, trump, call, lay down, hand and game end), `bones-view.ts` (the BONES drawer) and the menu. Also `home.ts` (new game with the rules card, resume, create and join online), `lobby.ts` (seats and start), `banners.ts` (problems, replaced, reconnecting), `sound.ts`, `dom.ts` (small element helpers), and their CSS. `src/client/app.ts` routes between the screens over two `GameClient`s: single player (a room host in the page) and online. | `src/client/ui/`, `src/client/state/`, `src/client/net/`, `src/engine/` (types and pure helpers), `src/protocol/` (types and limits), `src/host/` (single player) |
| `src/client/web/` | The page's shell: `index.html` (the template the build fills), `style.css`, `manifest.json`, the service worker (`offline.ts`, the rules, tested in Node; `sw.ts`, which wires them to the browser) and `worker-link.ts`, the page's side of it. `src/client/main.ts` is the page's entry point. | — |
| `tools/` | Build (`build.ts`: esbuild bundles the client; its script and styles go inline in `index.html` with a version stamp, by `page.ts`; images and sounds get content-hashed names under `dist/assets/`, kept across builds), and `calibrate-bots.ts`, which refits the bots' bidding weights by simulation. | — |
| `test/` | Unit tests per module (node:test), bot-client tests against a real server, Playwright end-to-end tests with four phones. | everything |

## Rules for this project

- UI, logic and I/O stay in separate modules. The engine is the only place a rule is written down.
- The server is the authority online: clients send actions, the server checks them against the engine and sends each
  seat its own view. A client never holds another seat's hand.
- Single player runs the same room code locally, so every mode has one code path.
- Engine state is serializable and never mutated in place; every action is a pure step. Tests can replay any game
  from its seed and action list.
- TypeScript with only erasable syntax (Node runs `src/` directly; esbuild bundles it for the browser). Strict type
  check, no `any`.
