# Plan: Tennessee 51 and Texas Moon on the new engine (R-018)

Status: decisions settled (R-018, below). Built: stage 1 (groundwork), stage 2 (the Tennessee 51 engine) and stage 3 (Tennessee 51 bots: the shared AI reads seats, teams and the set from the ruleset; bidding weights fitted by `node tools/calibrate-bots.ts tn51 4000`; a Nello bidder sits out the opponent whose bidding showed least, `src/engine/ai/sit-out.ts`), stage 4 (TN51 on screen),
stage 5 (the Texas Moon engine, `src/engine/moon/`, registered as `moon` and accepted by rooms and saves),
stage 6 (Texas Moon bots, `src/engine/ai/moon/`: tricks expected per contract
fitted by `node tools/calibrate-bots.ts moon 4000`, a bid weighing every tile the widow could be, a shoot from a 45%
chance of all seven tricks (a made shoot all but wins the game; the threshold was chosen by simulated games), the
widow trade that leaves the hand bidding best, and play on the shared
reading with the bidder against the other two while the bid is open, then each for themselves) and stage 7 (Texas
Moon on screen: offered beside the other two games on New Game and Create Game, a room of 3 seats; the cross with
the widow at the top, `src/client/ui/layout/moon.ts`; three score boxes with the bid and tricks; the history grouped
by winner with a strip in the winner's colour, `src/client/ui/history.ts`; the bid card with Shoot the Moon; the
widow card, where the bid winner swipes a tile up to trade it and confirms, or keeps the hand; the three-player hand
and game ends). Stage 8 (retire the old app) is done (R-038). Moon is played
with the table options, reading Call for the Double and Doubles Follow Me, so `moon/` has no `options.ts`; it has a
`moves.ts` (every legal move, as `t42/` has) beyond the layout below. Rules: `docs/RULES-TN51.md`, `docs/RULES-MOON.md`.

## The three games side by side

| | Texas 42 | Tennessee 51 | Texas Moon |
|---|---|---|---|
| Players | 4, two teams of 2 | 6, two teams of 3 (alternate seats) | 3, each for themselves |
| Tiles | double-six, 28 | double-seven, 36 | double-six minus blanks but 0-0, 22 |
| Hand / tricks | 7 / 7 | 6 / 6 | 7 / 7, plus a widow |
| Points | 42 (7 tricks + 35 count) | 51 (6 tricks + 45 count) | 1 per trick, no count |
| Bids | 30-42, 2x, +1 mark, Nello | 34-51, 2x, +1 mark, Nello | 4-7 tricks, Shoot the Moon |
| Nello sit-out | partner | both team-mates + one opponent the bidder picks | no Nello |
| Hand ends | made or set | made or set | always all 7 tricks |
| Game | marks (3/7/15) | marks (3/7/15) | first to 21 points |

TN51 is Texas 42 with other numbers and one Nello difference. Moon shares the tiles, trump, following and trick rules,
but its auction, widow, scoring and three-sided table are its own.

## What generalises and what stays per game

| Part | Shared | Per game |
|---|---|---|
| Tiles (`engine/tiles.ts`) | tile ids, count points, pips up to 7 | the set: 28 / 36 / 22 |
| Seats (`engine/seats.ts`) | seats 0-5, turn order, skipping sat-out seats | seat count; "sides" (who scores together): seat % 2, or the seat itself in Moon |
| Contract, follow, trick winner, lay-down | `t42/contract.ts`, `t42/laydown.ts` move to `engine/core/` unchanged | which contracts a game offers |
| Auction | one bid or pass each, dealer's left first | bid range, mark bids, Nello, shoot |
| State machine | phases, events, the host's `nextHand` deal, seeds | Moon adds a `widow` phase |
| View | own hand, hand counts, public history, legal moves | Moon: widow shown to the bidder in the widow phase, discard shown to all after |
| Rooms, lobby, protocol, saves | everything; a room carries its game | seat count comes from the game |
| Bots | knowledge and card reading (generalised to N seats, pips 0-7), play heuristics | bidding model fitted per game; TN51 sit-out pick; Moon widow swap and shoot |
| Layout | the frame: buttons, top band or side panel, your hand, open middle, bid rooms, trump corner | the table: cross (42), hexagon (51), cross with widow (Moon) |
| Trick history | slots = tricks, cells = seats; upright across, sideways down | by team (42, 51) or grouped by winner under each score box (Moon) |
| BONES drawer | triangle, a row per high end | the set: 7 rows / 8 rows / no blank row but 0-0 |
| HUD, round-end and game-end cards | layout and skin (R-011) | 2 team boxes, or 3 player boxes (Moon) |
| Domino face | everything | a 7-pip face and colour for TN51 (John's: game.js:6384, colour game.js:80) |

## Module layout

```
src/engine/
  tiles.ts        sets: DOUBLE_SIX, DOUBLE_SEVEN, MOON_SET; Pip 0..7
  seats.ts        Seat 0..5, SeatRing { seats, sideOf }, nextSeat skipping sat-out seats
  rng.ts          unchanged
  core/           contract.ts, laydown.ts, trick.ts (playing a tile, taking a trick), deal.ts
  t42/            the partnership game, now given a Ruleset: T42 is one, TN51 the other
  tn51/           ruleset.ts (6 seats, double-seven, 6 tricks, 34-51, Nello sit-outs), options.ts
  moon/           state.ts, bidding.ts (4-7, shoot), widow.ts, play.ts (scoring), game.ts, view.ts, options.ts
  games.ts        GAMES = { t42, tn51, moon }: newGame, apply, applyHost, view, findMove, parseOptions, seatRing
  ai/             shared reading/knowledge; bidding per game (ai/t42, ai/tn51, ai/moon weights)
```

- `host/`, `protocol/` and `host/saved.ts` call `games.ts`, never `t42/` directly. The state carries `game`.
- Saves go to format 2 with a `game` field; a format-1 file loads as Texas 42.
- Client: `ui/layout.ts` splits into `ui/layout/frame.ts` (shared), `cross.ts` (today's T42 geometry, unchanged),
  `hex.ts` (TN51); Moon is `cross.ts` with the widow in place of the partner's row. Geometry keeps its shape, with
  one entry per place instead of four.
- Client code that differs by game switches on `view.game` in `ui/` only (scores, history arrangement, round-end
  card, widow); `screens/` draws what `ui/` decides, as today.
- Each game's rules live only in its folder: the John-handoff rule (HANDOFF.md) stays simple.

## Layouts (our approach: measured from the screen, biggest size that fits, no coordinate tables)

All three keep the T42 frame: Menu top-left, BONES top-right, history and scores above the table upright and in a
panel on the right sideways, your hand along the bottom, trump marker in the table's top-left corner, the bid and
round-end cards in the open middle. The table is sized by the same search as `biggest()` in layout/cross.ts: the largest
opponent scale at which no box comes near another (rows, tags, played tiles, LEAD, trump, hand, Menu sideways).

### Tennessee 51, upright (6 seats)
- Top: history box with 6 slots across (team 2 from the right, a quarter-slot gap), each slot 6 flat tiles (one per
  seat), capped at about 20% of the height; then two team score boxes.
- Table: a regular hexagon with flat top and bottom edges, as large as fits between the scores and your hand. The
  five other rows lie along its five upper edges (P2 lower-left, P3 upper-left, P4 top, P5 upper-right, P6
  lower-right), each turned to face the middle, face down. Your hand is under the bottom edge, as in 42.
- Tags on the inside of each row, centred on it. Played tiles flat round LEAD: yours below, P4 above, P2 and P3 to
  the left (lower, upper), P6 and P5 to the right (lower, upper), at the opponents' scale.
- As built (stage 4, `layout/hex.ts`): six rows leave a phone's hexagon little room, so the played tiles keep at
  least 0.4 scale (readable pips) and the rows shrink instead; the slanted seats' tags are 56px wide (a long name is
  cut short), and slide along their rows, away from the middle line, where the side bids need the room. A 320-wide
  phone is too small for six seats: its table is cramped (on screen, but parts touch).

### Tennessee 51, sideways
- Right panel: history turned (6 slots running down, 6 cells across), scores under it, as T42 sideways.
- Table: the hexagon keeps 60-degree corners, but its top and bottom edges may grow to use the width (John's rule);
  your hand under the bottom edge; P4's row at the top beside the Menu, never under it. As built, the hexagon may
  also sit right of the middle when that keeps P3's row clear of the Menu (568x320).

### Texas Moon, upright (3 seats)
- Top: history with 7 slots of 3 tiles, tricks grouped by winner, each group centred over that player's score box,
  with a strip in the winner's colour; three score boxes (name, score, bid or tricks line) in John's seat colours.
- Table: the 42 cross without the partner row: P2's column left, P3's right, centred on the play line; the widow
  lies flat at the top centre with a WIDOW (later DISCARD) caption; played tiles left, right and below LEAD.

### Texas Moon, sideways
- Right panel: the three score boxes stacked down its left side, a third of its height each; the history beside
  them, 3 across, tricks running down, each group centred on its player's box.
- Table: the same cross with the widow at the top.

Every layout gets the same tests as T42's: unit tests at 375x667, 390x844, 430x932, 820x1180, their sideways sizes and
568x320 (nothing overlaps or leaves the safe area; R-021), and a screenshot pass per size.

## Stages (each one ships and is tested on its own)

1. **Groundwork, no visible change.** Move contract, lay-down and trick code to `core/`; seats, sides and tile sets
   generalised; `games.ts` registry; protocol and saves carry `game` (format 2, format 1 loads as 42); the tile
   layer and stage hold as many elements as the set has; the 7-pip face; layout split into frame + cross.
   Tests: every existing test passes, saved T42 games replay to the same states, a format-1 room file loads, a
   T42 screenshot at each size is pixel-identical.
2. **TN51 engine.** The TN51 ruleset and Nello sit-out choice. Tests: each rule in RULES-TN51.md, and 400 random
   games checked move by move (36 tiles once each, 51 points per hand, sat-out seats never move, marks add up,
   views hold no hidden tiles, replay from seeds).
3. **TN51 bots.** Bidding weights refitted by `tools/calibrate-bots.ts` for six seats and double-seven; team-mates
   instead of one partner; a deterministic sit-out pick. Tests: whole bot games, bots beat random players.
4. **TN51 on screen. Ships TN51.** Game choice on New Game and Create Room; lobby with 6 seats; hex layout both ways;
   history, scores, BONES (36), round-end and game-end cards; Nello sit-out picker card. Tests: layout unit tests,
   a single-player game to the end, Playwright online with 2 phones and 4 bots.
5. **Moon engine.** Auction with shoot, widow phase, trump, play, scoring, game end at 21. Tests: each rule in
   RULES-MOON.md; random games (22 tiles, 7 tricks always, the widow never in another seat's view until shown,
   scores add up; a shoot belongs to the winning bid).
6. **Moon bots.** Bidding in tricks fitted by simulation, when to shoot, widow swap (keep the hand that bids
   best), play with no partner. Tests as stage 3.
7. **Moon on screen. Ships Moon.** Cross-with-widow layout both ways, grouped history, three score boxes, widow
   swap, three-player round-end and game-end cards, lobby with 3 seats. Tests as stage 4, with 2 phones and a bot.
8. **Retire the old app** once Josh has played both (REBUILD.md step 9; the HANDOFF.md checklist's first item).
   Done 2026-11-30 (R-038): Josh played both.

## Risks

- **Stage 1 touches most files** (the four-seat types run through the client). Mitigation: types first, no behaviour
  change, guarded by the replay and screenshot tests; one review for the stage.
- **Six seats on a phone** leaves small tiles; the hexagon must still fit at 568x320. The fit search falls back to a
  cramped table there, as T42 does.
- **TN51 upright history** (6x6) takes height from the table; capped at 20%, sideways it moves to the panel.
- **Bot strength** depends on calibration runs per game; they take simulation time, not Josh's.
- **Hidden information in Moon**: the widow must never reach another seat before it is shown. Covered by the view
  tests, as hands are for T42.
- **John's code holds hidden or buggy behaviour** (Moon's hidden DFM, inherited shoot, AI Nello at 1 mark). The
  specs list each; the rebuild follows the spec, not the code, where they differ.
- **Six-player end-to-end tests** are slow; we use two phones plus bots, as four phones are used for 42.

## Decisions (settled 2026-11-29, R-018: Josh left them to us; every recommendation below is taken)

1. In John's code the seat before the dealer bids first and the dealer second (we fixed this in 42). Fix it the same
   way in TN51 and Moon? **Recommended: yes, dealer's left first, dealer last.**
2. In TN51 Nello the bidder's two team-mates sit out and the bidder picks which opponent sits out. Keep that?
   **Recommended: yes.**
3. In Moon a later player may shoot the moon over an earlier shoot; the last shooter plays it. Keep that?
   **Recommended: yes.**
4. In Moon the tile left in the widow spot (the discard) is shown face up to everyone after the swap. Keep that?
   **Recommended: yes.**
5. John hides Doubles Follow Me in Moon's settings but still applies the saved value. Should Moon show Call for the
   Double and Doubles Follow Me like 42, same defaults? **Recommended: yes.**
6. If two Moon players tie for the top score at 21 or more, John's code gives it to the lower seat. Play another hand
   instead? **Recommended: yes.**
7. How does a player pick the game? **Recommended: three logo buttons (John's logos) at the top of the New Game and
   Create Room cards, remembering the last choice; joining a room takes its game.**
8. Which first? **Recommended: TN51 (closest to 42), then Moon.**
9. Moon widow swap: John's latest design is swipe a tile up to trade it with the widow, then Confirm. Use it?
   **Recommended: yes, John's design.**

## Proposals (not part of this plan unless Josh asks)

- Show the tiles of seats sitting out a Nello face down, set aside, in both 42 and TN51 (open in REBUILD.md).
- A short rules card per game reachable from the menu.
