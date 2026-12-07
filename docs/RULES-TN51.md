# Tennessee 51 rules as built (reference spec for the rebuild)

Scope: Tennessee 51 only (`GAME_MODE === 'TN51'`). It describes what John's game does, so the new engine can play the
same game. It does not cover UI, animation or multiplayer, except where a choice screen is part of a rule.

Citations are `file:line` at `upstream/main` 25dbc58 (v14.13.3). Paths are relative to `assets/js/` unless they name
another file. These line numbers differ from RULES-T42.md, which cites v14.9.1.

Tennessee 51 runs on the same engine as Texas 42 (one `GameStateV6_4g` class, one `SessionV6_4g`). Where a rule is the
same as in Texas 42, this file says so and points at the section of RULES-T42.md instead of repeating it.

`../tx-dom-ref/TN51/` is John's older stand-alone TN51 repo (V12.4, 2026-02-28, one 3 MB `index.html`). It holds the
same engine, older. It is not the source of truth; upstream/main is.

Words: **seat** 0 to 5; **count** the six scoring tiles; **mark** the unit of game score; **high end** the larger pip.

---

## 1. Setup

1. Players: 6. Teams are `seat % 2`: seats 0, 2, 4 are Team 1 and seats 1, 3, 5 are Team 2, so team-mates alternate
   round the table (game.js:272).
2. Seats round the screen, from you: P1 bottom, P2 bottom-left, P3 top-left, P4 top, P5 top-right, P6 bottom-right
   (game.js:497). Your partners are P3 and P5 (upper left and right); your opponents P2, P4 and P6.
3. The set is **double-seven: 36 tiles**, every `[a,b]` with 0 <= b <= a <= 7 (`allDominoesForSet(7)`, game.js:173-177).
4. A TN51 session is `new SessionV6_4g(6, 7, 6, 7)`: 6 players, max pip 7, **6 tiles each**, 7 marks to win
   (game.js:1822, 3282). All 36 tiles are dealt; there is no widow and no boneyard (game.js:549-557).
5. A hand has **6 tricks**. Turn order is seat + 1 mod 6 (`_next_active_player`, game.js:293-300).
6. The dealer moves one seat each hand (game.js:547). The constructor sets `dealer = 0` (game.js:529), so seat 1
   deals first.
7. **51 points in a hand:** 6 tricks at 1 point each, plus 45 points of count (game.js:372-382):
   - 5 points: 5-0, 4-1, 3-2 (pips total 5);
   - 10 points: 7-3, 6-4, 5-5 (pips total 10).

## 2. Bidding

Same structure as Texas 42 (RULES-T42.md section 2), with these numbers:

1. Order: one bid or pass each, no second round (`advanceBidding`, game.js:8639-8663).
   - **The first bidder is the seat before the dealer** (`firstBidder = dealer - 1`, game.js:3826), then the dealer,
     then on round the table. This is REVIEW.md defect #5 (the dealer bids second). The T42 rebuild fixed it: the
     dealer's left bids first and the dealer last (see open question 1).
2. Point bids run **34 to 51**, 1 mark (game.js:3855-3858). A point bid must beat the high bid (game.js:9088).
3. Once the high bid is 51, point bids are closed and the slider is disabled (game.js:3943-3952).
4. Mark bids work as in Texas 42 (game.js:3904-3939, 9075-9081): **2x** may open the bidding, after that only one more
   mark than the high bid. A mark bid is recorded as 51 points for N marks.
5. **Nello** is declared from the bid card as in Texas 42, but at the 51 level (`getNelloButtonState`,
   game.js:3969-4025, `maxBid = 51` at game.js:3970 and 12217). "Nello restricted to 1x first" applies with 51 in place
   of 42 (game.js:3986-4007). **The rebuild differs (R-046):** Nello has its place on the bid ladder as in Texas 42
   (RULES-T42.md 2.4 item 5), with 51 for 42 and 102 for 84: a 1-mark Nello beats every points bid, 51 included;
   over it only 2 marks (102 or a 2-mark Nello); from any mark bid the next is exactly one mark more. The rebuild has no "Nello restricted to 1x first" setting.
6. All pass: the hand is thrown in and the next dealer deals (game.js:8668-8682). No forced bid.
7. No Plunge, Splash or Sevens, as in Texas 42.

## 3. Trump and contracts

1. The bid winner chooses a pip trump **0 to 7** (trump slider max 7, game.js:4703), Doubles, No Trump, or Nel-O when
   allowed (game.js:4681-4685). The rules for each are as in Texas 42 (RULES-T42.md 3.1 to 3.3), with eight pip suits.
2. The bid winner leads the first trick (game.js:642-646).
3. Nel-O is offered at trump selection only when the bid is 51 or a mark bid, and the Nello options allow it
   (game.js:4681-4685; `_nelloAllowedAtTrump`, game.js:8767-8780 and 8955-8973, with 51 for 42). The rebuild offers
   it after a winning bid of 51 or a mark bid with which it could have been declared (R-031; John, 2026-12-07:
   a points bid below 51 can't turn into a Nello; RULES-T42.md 2.7 item 5).
4. A Nello declared while bidding skips trump selection (game.js:8735-8762, 8902-8949), as in Texas 42.

### 3.1 Nel-O in Tennessee 51 (differs from Texas 42)

1. **The bidder's two team-mates sit out, and the bidder picks one of the three opponents to sit out.** Three seats
   play: the bidder against two opponents (`showNelloOpponentSelection`, game.js:4907-4955; `_executeNelloSetup`,
   game.js:4983-5011).
2. The sitting-out seats' hands are emptied (game.js:5039-5042); a trick is complete when every active seat has
   played (game.js:419). With 6 tiles each there are still 6 tricks; 18 of the 36 tiles are never played.
3. No trump; the bidder leads (game.js:5007-5009, 5045-5046). Nello Doubles applies as in Texas 42 (game.js:5013-5037).
   **The rebuild differs (R-033)** as Texas 42 does (RULES-T42.md 3.4 item 6): by default the bidder declares Regular or
   Doubles catch doubles after winning the bid, on the same card where it picks the opponent to sit out, and the trump
   marker tells the table which. With doubles their own suit the double-seven set has eight doubles, 0-0 to 7-7; the
   sit-out and three-handed play are unchanged.
4. A human bidder may cancel the opponent choice and go back to trump selection (`cancelNelloOpponent`,
   game.js:5104-5111).
5. **The AI bidder picks the opponent at random** (`setupAINello`, game.js:5114-5132, `Math.random` at 5132), and
   always plays its Nello for **1 mark**, whatever was bid (`setupAINello(winnerSeat, 1)`, game.js:8847). Bug: a 2x
   bid should be worth 2.
6. A second, older TN51 Nello path in `set_trump` sits out **seats 2 and 4** whoever bid (game.js:665-669). It is only
   reached from other callers (multiplayer and replay) and contradicts 3.1.1. Treat it as dead.

### 3.2 Call for the Double and Doubles Follow Me

Both apply in Tennessee 51 exactly as in Texas 42 (RULES-T42.md 3.5 and 4.3; `shouldShowCallForDouble`,
game.js:9557-9585, has no mode check; DFM at game.js:9819-9830).

## 4. Play

As in Texas 42 (RULES-T42.md section 4): the led tile's high end is the suit unless it is trump; follow suit if you
can; a trump tile belongs only to trump; highest trump wins, else the highest tile of the led suit
(game.js:301-367, 384-479). With a double-seven set every suit has 8 tiles and its double ranks highest.

## 5. Scoring

1. **Made:** the bidder's team has at least the bid in points. **Set:** the bidder's team points plus all points not
   yet won are below the bid, with 51 points in all (`_check_for_set`, game.js:729-750; total at 743).
2. The hand ends the moment it is made or set, or after 6 tricks (game.js:826-830).
3. Made: the bidder's team gains the bid's marks. Set: the defenders gain them (game.js:849-859).
4. Nel-O: the hand ends as soon as the bidder takes a trick; 0 tricks means the bidder's team gains the marks, else
   the defenders do (game.js:766-772, 840-848).
5. Lay-down: offered to the bidder at their lead, as in Texas 42 (`checkLayDown`, game.js:907-950;
   `acceptLayDown`, game.js:1127). The rebuild's certain-only lay-down applies (RULES-T42.md 7.14).
6. Game end: a team reaches **marks to win** (game.js:862-865). Only one team scores per hand, so no ties.

## 6. Settings

The same Game Settings as Texas 42, shared keys (index.html:837-839; game.js:12711-12716, 3340-3344):

| Setting | Values (default **bold**) |
|---|---|
| Marks to Win | 3 / **7** / 15 |
| Call for the Double | **On** / Off |
| Must declare Nello | On / **Off** |
| Nello restricted to 1x first | **On** / Off. The rebuild has no such setting: a first Nello is always 1 mark (R-046) |
| Nello Doubles | **Regular** / Doubles Only / Player Picks. The rebuild (R-033): Regular / Doubles catch doubles / **Bidder picks** |
| Doubles Follow Me | **Always On** / Always Off / Player Picks |

## 7. AI behaviour worth knowing (not rules)

The rebuild writes its own bots (docs/REBUILD.md step 4); these are John's, for reference:
- Bids 34 to 51 from trump length, doubles and covered offs; at most 2 marks (ai-engine.js:8-144).
- A hand of 4+ blanks with the 0-1 and only low tiles bids 51 (ai-engine.js:22-36) and then picks Nello at trump
  selection unless "Must declare Nello" is on (ai-engine.js:159-172). So John's TN51 AI does play Nello.
- The first two bidders pass a minimum bid (game.js:8552); a late bidder rescues an all-pass with a minimum bid
  (game.js:8524-8545); it won't outbid its own team by 2 or less (game.js:8593).
- Always calls for the double; always chooses DFM.

## 8. Open questions

1. **Bid order.** John's code has the seat before the dealer bid first and the dealer second (game.js:3826). The T42
   rebuild treats this as a bug (dealer's left first, dealer last). Recommended: same fix for TN51.
2. **First dealer.** John's first dealer is seat 1 and carries into a new game; the T42 rebuild draws it from the
   seed. Recommended: same as T42.
3. **AI Nello marks** (3.1.5) and the dead seats-2-and-4 path (3.1.6) are bugs; the rebuild uses 3.1.1 for everyone,
   and the bid's own marks.
4. **Which opponent sits out** is the bidder's choice; for a bot it must be a deterministic choice from its own view,
   not random.
5. **Sat-out hands.** Three seats' tiles are never played in a TN51 Nello. Show them face down set aside, as decided
   for the T42 Nello partner.
6. **Lay-down defects** in John's detector (RULES-T42.md 7.14) apply here too; the rebuild's certain-only check
   replaces it.
