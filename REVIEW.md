# Full review, 2026-11-28 (fork jparro00/TX-Dom-Polishing-, branch `palladium`)

Three independent reviewers read the code at v14.9.0 (commit 7037c61 + Palladium adoption aa6c076).
Starred items were confirmed by running code (9,000 simulated AI hands in Node; 2-3 headless browsers on a
local copy of the relay protocol). Everything else is from reading the code.
The old app it reviews was retired by R-038 (2026-11-30); its files are at fa3a0a4 (`git show fa3a0a4:<path>`).

Palladium's static baseline (1,848 findings, `.palladium/baseline.json`) is separate: mostly `var`
(953), copied blocks (298) and over-long or over-nested functions. game.js (13,040 lines) and
multiplayer.js (5,069) are god files.

## How multiplayer works today

- `wss://tn51-tx42-relay.onrender.com` is a dumb relay: it groups sockets into named rooms and forwards
  every message to everyone in the room. It knows nothing about the game. Its source is not public.
- The host is whichever phone hears no `seat_assign` within 3 s of joining. The host deals, runs the
  rules and the AI seats, and answers guests' `*_intent` messages with `*_confirmed` broadcasts. Every
  phone applies confirmed moves to its own copy of the game. Older direct `play`/`bid`/`trump` handlers
  are still wired in.
- The deal and `state_sync` carry every hand to every phone; other hands are only drawn face down.
- Recovery: heartbeats, up to 50 reconnect tries, host state in localStorage, guest play logs for host
  resume. No host migration: if the host phone sleeps, the table stops.
- Nothing authenticates the sender of a message.

## Multiplayer defects (ranked)

1. \* Call for Double freezes the table if a guest takes over 5 s to decide (multiplayer.js:1974-1990,
   2278-2284, 3548). On by default and common.
2. \* Moon, AI wins the bid: guests freeze in NEED_TRUMP (trump_confirmed sent before
   widow_swap_confirmed; game.js:8471, 5901, 8474; multiplayer.js:2794).
3. \* Moon, a guest wins the bid: never gets the widow swap (`_guestShowTrumpSelection` 2453-2491).
4. \* Seats never change hands mid-game: a late joiner takes an AI seat and freezes the hand
   (`mpHandleHello` 1006-1029); a player leaving leaves a dead "human" seat (392-400); the host leaving
   freezes everyone.
5. The normal menu flow reuses a bare status socket (observer.js:22-49, multiplayer.js:239-251), so
   heartbeat and auto-reconnect are never installed.
6. Two hosts when two people join an empty room within 3 s (474-490); hosts accept each other's player
   lists (1113).
7. "Resume MP Game" crashes: `createSprite` / `getTrickPosition` don't exist (4181, 4199, observer.js:570);
   missed-plays reconciliation is dead code and scores wrongly.
8. Reconnect/refresh during bidding restarts bidding (no bidding state in `mpSendGameState` 4254-4283);
   wrong-seat bid/pass intents are dropped silently, so the guest hangs; `state_sync` doesn't clear the
   play queue.
9. \* Every hand end sends two `play_confirmed` for the last tile (2006+2068, 3738+3781, game.js:7592+7675,
   9363+9391), which can offer a guest a turn in a finished hand.
10. Host has no re-entrancy guard (`mpHandlePlayIntent`, `mpPlayAITurn` share `isAnimating`); a lead
    accepted during the collect animation is wiped (unconfirmed timing).
11. \* Guest scores wrong: only tricks finished by a guest carry `teamPoints`; guest trick counter stuck at 1;
    Moon scores built with 2 entries (P3 lost); rematch resets marks to 2 entries (NaN in Moon,
    mp-social.js:97, 198).
12. Nello for guests: declared Nello refused at trump (2459-2460); TN51 guest Nello sends trump before
    opponent choice and the host hardcodes active seats [0,1,3,5] (game.js:666).
13. Saved player id expires after 15 min and is never refreshed (3952): a reconnecting guest gets a new seat.
14. Stale detector never fires (every heartbeat refreshes activity); heartbeat acks grow with players².
15. Observer mode only handles legacy actions: spectators see the deal and nothing after.
16. Security: every hand is broadcast to everyone, observers included.
17. Security: any client can send moves for any seat or act as host; bid amount, trump phase/seat and
    widow hands are unchecked; guests accept deal/state_sync/seat_assign from anyone.
18. Security: player names go into innerHTML (multiplayer.js:1140): script injection to the room.
19. Cleanup: legacy handlers (596-651), no-op `mpHandleNello`, `currentTrick++` twice per trick.

## Game engine defects (ranked)

The core is sound: in 9,000 simulated hands the AI never played illegally, T42 always totalled 42, TN51 51,
Moon 7 tricks, count tiles and trick winners were right.

1. \* Resuming a saved game scores the last trick twice and breaks the hand (autoSave at game.js:7365 runs
   before `current_trick` is cleared at 7658 / 9888; replay.js:61). 200/200 resumes broke.
2. \* Moon New Game / Restart reset marks to two players (game.js:10352, 11266; replay.js:413): P3 becomes
   NaN and the game never ends.
3. Stale lay-down offer freezes the AI after the human declines it and an opponent wins a trick
   (game.js:7545-7550, 920, 9798/9914).
4. \* Moon lay-down awards nothing (game.js:1120 uses team maths).
5. \* Dealer bids second, not last (game.js:3693 `firstBidder = dealer - 1`).
6. TN51 AI Nello always plays for 1 mark (game.js:8605).
7. \* `set_trump('NELLO')` in TN51 hardcodes active seats [0,1,3,5] (game.js:666).
8. Moon game end picks the winner from two players only (game.js:9027, 10309, 819).
9. Resume drops this hand's house rules (doubles as suit, call for double, DFM) and Moon trick slots
   (snapshot game.js:876, replay.js:82).
10. Replay hand uses dealer + 1 (replay.js:419-425).
11. Hand Analyzer: wrong totals (monte-carlo.js:376/462 use 51 for T42, 21 for Moon) and fixed Nello seats (280).
12. New Hand / Restart during AI bidding or play can carry the old hand's timers into the new one
    (game.js:8591, 9976).
13. AI bid evaluation misranks the 2nd/3rd trump for most suits (ai-engine.js:100-106).
14. Moon lay-down detection ignores P3's tricks (game.js:1630); conservative only.

Rule choices to confirm with the owners: all-pass redeals (no forced dealer bid); no plunge/splash/sevens;
Moon failed-bid scoring is a house variant; Doubles Follow Me "tier 2" is non-standard.

## App shell, offline and security (ranked)

1. Lazy-load stubs can recurse until the stack overflows (game.js:11-18, multiplayer.js:3880-3881,
   game.js:11287-11288), e.g. tapping Observe before observer.js has loaded.
2. Saved "Flip Trump" off is ignored: orientation.js:130 forces it on every launch.
3. "Change Name" in the game menu does nothing (game.js:11227 -> 3283 opens the hidden home-screen editor).
4. First visit reloads the page by itself a few seconds in (index.html:92-94 + sw.js:72), losing a game
   already started.
5. Service worker fetch (sw.js:79-90): caches error responses, POSTs and 206 audio ranges; no timeout on
   weak signal; no offline fallback for page loads; update prompt doesn't really gate updates.
6. claude-chat.js is never loaded but published; its access check is a client-side name compare, and its
   room Moonroom005 is also the public "Moon #5" game room. Anyone can talk to whatever listens there.
7. Any guest can wipe chat or toggle No Table Talk for the room (mp-social.js:292, 364); rematch votes trust
   `move.seat`.
8. Junk text after `</html>` (index.html:1246-1253).
9. Minor: audio init runs twice on phones (sfx.js:508-509); result-song timers never cancelled
   (sfx.js:441, 447); rotation writes into old dev-slider keys (orientation.js:203-205); unguarded parse
   (popup-config.js:53); two permanent intervals.

Dead code for the owners to decide: cover-test.html (5.4 MB), claude-chat.js, the popup-position settings
UI, read-only legacy localStorage keys.
