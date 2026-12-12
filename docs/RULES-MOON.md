# Texas Moon rules as built (reference spec for the rebuild)

Scope: Texas Moon only (`GAME_MODE === 'MOON'`). It describes what John's game does, so the new engine can play the
same game. It does not cover UI, animation or multiplayer, except where a choice screen is part of a rule.

Citations are `file:line` at `upstream/main` 25dbc58 (v14.13.3). Paths are relative to `assets/js/` unless they name
another file. These line numbers differ from RULES-T42.md, which cites v14.9.1.

Moon runs on the same engine as Texas 42 and Tennessee 51, with `GAME_MODE === 'MOON'` branches. Where a rule is the
same as in Texas 42, this file says so and points at RULES-T42.md.

Words: **seat** 0 to 2; **widow** the one undealt tile; **score** a player's game points (John's code keeps them in
`team_marks`).

---

## 1. Setup

1. Players: **3, each for themselves.** A player's "team" is their own seat (`team_of`, game.js:272); every scoring
   array has three entries (game.js:217-218, 523).
2. Seats round the screen, from you: P1 bottom, P2 left, P3 right (game.js:504-505; layout in John's CLAUDE.md
   v14.9.0). Seat colours `MOON_SEAT_COLORS`: blue #3b82f6, red #ef4444, green #22c55e (game.js:2061).
3. The set is **22 tiles: the double-six set without the six blank tiles, keeping the double blank**
   (`moonDominoesForSet`, game.js:178-186).
4. A Moon session is `new SessionV6_4g(3, 6, 7, 21)`: 3 players, max pip 6, **7 tiles each** (game.js:3272).
   21 tiles are dealt; **the 22nd is the widow** (game.js:549-565).
5. A hand has **7 tricks** of 3 tiles. Turn order is seat + 1 mod 3 (game.js:293-300).
6. The dealer moves one seat each hand (game.js:547); seat 1 deals first (game.js:529).
7. **There is no count.** Every trick is worth 1 point (`_score_trick_points`, game.js:372-373).

## 2. Bidding

1. One bid or pass each, no second round (game.js:8639-8663). **The first bidder is the seat before the dealer**
   (game.js:3826), as in TN51 (open question 1).
2. Bids are **tricks, 4 to 7** (game.js:3855-3858). A bid must beat the high bid (game.js:9088).
3. **Shoot the Moon** is offered in place of the 2x button (game.js:3904-3913, 3932-3934). It is a bid of 7 flagged
   as a shoot (game.js:9071-9074, 9086).
   - A shoot beats any plain bid, a plain 7 included. **A shoot ends the auction: nobody after the shooter bids, shoots
     or passes, and the shooter goes straight on to the widow** (John, 2026-12-11). John's old code let a later player
     shoot over a shoot, the last shooter winning (game.js:9088).
   - Once the high bid is 7 the number slider is disabled; only Pass or Shoot remain (game.js:3943-3952).
4. No mark bids and no Nello in Moon: the Nello button is hidden (game.js:4180-4190) and `set_trump` refuses Nello in
   Moon (game.js:652).
5. All pass: the hand is thrown in and the next dealer deals (game.js:8668-8682).
6. An earlier version allowed bids from 1 (`../tx-dom-ref/TN51/index.html:12271`); upstream's minimum is 4.

## 3. The widow

1. During bidding the widow lies face down on the table (`updateWidowDisplay`, game.js:6008-6016).
2. The bid winner, before choosing trump, sees the widow and may **swap any one tile of their hand for it, or keep
   their hand** (`swapWidow` / `skipWidow`, game.js:697-719; phase `MOON_WIDOW`, game.js:8831-8839, 8884-8897).
   The hand stays at 7 tiles.
3. The tile left in the widow spot (the discard, or the untouched widow) **is then face up to everyone** for the rest
   of the hand (game.js:6017-6021). It is out of play.
4. Then the bid winner chooses trump (`afterWidowSwap`, game.js:6092-6170).

## 4. Trump and contracts

1. Choices: a pip **0 to 6** (game.js:4703), Doubles or No Trump (game.js:4681-4685; Nello never offered).
   With the blanks gone, 0 trump is the double blank alone.
2. Pip, Doubles and No Trump work as in Texas 42 (RULES-T42.md 3.1 to 3.3).
3. **Call for the Double** applies in Moon: `shouldShowCallForDouble` has no mode check (game.js:9557-9585), and Game
   Settings does not hide it for Moon (game.js:12776-12797).
4. **Doubles Follow Me:** Game Settings hides the DFM choice for Moon ("no DFM", game.js:12784), but the saved
   `doublesFollowMe` value (default on) still applies when Doubles are trump (game.js:9819-9830; AI: game.js:6160).
   See open question 4.
5. The bid winner leads the first trick (game.js:642-646).

## 5. Play

As in Texas 42 (RULES-T42.md section 4; game.js:301-367, 384-479), with 3 seats.

## 6. Scoring

1. **All 7 tricks are always played**; the hand never ends early (game.js:777-779).
2. With B the bid and the bidder's tricks T (`maybe_finish_hand`, game.js:774-826):
   - **Bid made** (T >= B): the bidder scores **B** (not T); each other player scores their own tricks
     (game.js:800-806).
   - **Bid failed (set)** (T < B): the bidder scores **-B**; each other player scores their own tricks (John,
     2026-12-12, from pagat.com's Moon rules: the others do not get the bid. John's old code scored the bidder 0 and
     gave each other player their tricks + B, game.js:807-815, as Texas 42 scores a set).
   - **Shoot made** (all 7 tricks): the bidder scores **+21** (game.js:787-790).
   - **Shoot failed:** the bidder scores **-21**; each other player scores their tricks (game.js:791-798).
3. Scores can go below zero (a set bid or a failed shoot).
4. **Game end: the first hand after which anyone has 21 or more.** The winner is the top score; on a tie for top,
   the lowest seat (`indexOf`, game.js:818-822). The Marks to Win setting is hidden for Moon (game.js:12784-12790)
   and its value is never used (`marks_to_win` is read only for teams, game.js:862).
5. Lay-down: offered to the bidder at their lead as in Texas 42 (`checkLayDown`, game.js:907); on accept the bidder
   takes every remaining trick (`acceptLayDown` Moon branch, game.js:1143-1156). The rebuild's certain-only lay-down
   applies (RULES-T42.md 7.14), with the face-up widow tile counted as out of play. Like a Texas 42 sweep, the
   lay-down says why it is certain (the tiles it rests on), and the hand's result keeps that, so "Why?" can be asked
   at the hand's end and at the game's end (John, 2026-12-11).

## 7. Settings

Moon shows no Moon-only settings. Hidden for Moon: Marks to Win, Must declare Nello, Nello restricted, Nello Doubles,
DFM (game.js:12775-12797). Shown: Call for the Double (**On** / Off).

## 8. AI behaviour worth knowing (not rules)

- Bids 4 to 7 from the shared hand evaluator (ai-engine.js:8-144, `minBid 4`).
- **Shoots** when its evaluation is 7 at 2 marks (game.js:8579-8581).
- Widow: swaps its lowest-value tile (pip sum, +10 for a double) for the widow when the widow is worth more
  (`aiWidowSwap`, game.js:5891-5921). The trump bonus in that code never applies: trump is not chosen yet.
- Plays with no partner (ai-engine.js:349, 1036-1037).

## 9. Defects found (fix in the rebuild)

1. **A shoot can be inherited.** The AI sets the auction's shoot flag before checking it can outbid
   (game.js:8579-8581 vs 8617). If it then passes, whoever wins the bid is playing a shoot. Tie the shoot to the
   winning bid, as the T42 rebuild did for Nello.
2. **AI may name Nello in Moon.** `aiChooseTrump` returns "NELLO" at a bid of 7 unless "Must declare Nello" is on
   (ai-engine.js:159-172); Moon's `set_trump` then treats "NELLO" as a pip (game.js:652, 687, 263: `Number("NELLO")`).
3. **John's lay-down detector reads only two "teams"** of played tricks (game.js:1656), so it misses P3's tricks.
4. The AI's shoot is stored with 2 "marks" and turns on multiplier mode (game.js:8626-8629), which nothing in Moon
   uses. The rebuild has no marks in Moon.

## 10. Open questions

1. **Bid order.** The seat before the dealer bids first and the dealer second (game.js:3826). Recommended: as the T42
   rebuild, dealer's left first, dealer last.
2. **Shoot over a shoot.** Decided (John, 2026-12-11): no. A shoot ends the auction; nobody after it bids or passes (2.3).
3. **The face-up discard** tells the others what the bidder threw away (3.3). Recommended: keep it (John's design).
4. **Doubles Follow Me in Moon** is hidden but still applied from the saved setting (4.4). Recommended: Moon shows
   the same Call for the Double and DFM options as 42, with the same defaults.
5. **A tie at the top** at game end goes to the lowest seat (6.4). Recommended: the higher score wins; equal top
   scores play another hand.
6. **First dealer:** recommended as T42, drawn from the seed.
