# Texas 42 rules as built (reference spec for the rebuild)

Scope: Texas 42 only (`GAME_MODE === 'T42'`). Tennessee 51 and Texas Moon are out of scope.
This file describes what the current code does, so the new engine can play the same game.
It does not cover UI, animation or multiplayer.

Citations are `file:line`. Paths are relative to `assets/js/` unless they name another file.
`game.js` is the game, `ai-engine.js` is the AI, and `index.html` is in the project root.
The code is version v14.9.1 (game.js:6).
These files were removed when the old app was retired (R-038); read them at fa3a0a4 (`git show fa3a0a4:<path>`).

Words used below:
- **Seat**: 0 to 3. Seats 0 and 2 are Team 1; seats 1 and 3 are Team 2.
- **Count**: the five scoring tiles, worth 35 points in all.
- **Mark**: the unit of game score. One hand is worth at least one mark.
- **High end**: the larger pip on a tile.

---

## 1. Setup

1. The set is double-six: 28 tiles, each `[a,b]` with 0 <= b <= a <= 6 (game.js:187-191).
2. The tiles are shuffled with Fisher-Yates (game.js:201-206).
3. A T42 session is `new SessionV6_4g(4, 6, 7, 7)`: 4 players, max pip 6, 7 tiles each, 7 tricks (game.js:3173).
4. All 28 tiles are dealt. There is no widow and no boneyard.
5. Teams are `seat % 2`, so partners sit opposite each other (game.js:286).
6. Turn order is seat+1 mod 4 (game.js:309).
7. The dealer moves one seat left each hand (game.js:580).
   - The constructor sets `dealer = 0` (game.js:559) and the first deal adds one, so seat 1 deals first.
   - The dealer carries over into a new game. Neither New Game (game.js:10330) nor Restart (game.js:11244) resets it.
8. There are 42 points in a hand: 7 tricks at 1 point each, plus 35 points of count.
9. The game is played to a set number of marks, 7 by default (section 6).

## 2. Bidding

### 2.1 Order
1. The first bidder is the seat after the dealer. The dealer bids last (game.js:3713-3736).
2. Each player gets **exactly one** bid or pass, with no second round (`advanceBidding`, game.js:8370).
3. A pass is final for that player (`humanPass`, game.js:8891).

### 2.2 Point bids
1. Point bids run from 30 to 42 (game.js:3743-3748).
2. The lowest legal bid is the larger of 30 and the current high bid + 1 (game.js:3744).
3. A point bid must beat the current high bid (`actualBid <= highBid` is rejected, game.js:8814).
4. A point bid is worth 1 mark.
5. Once the high bid is 42, point bids are closed (game.js:3815-3820). From then on the only options are a mark bid, Nello or pass.

### 2.3 Mark bids (2x, 3x, ...)
1. A mark bid "Nx" is recorded as a bid of 42 worth N marks. It turns on multiplier mode (`inMultiplierMode = true`, `highMultiplier = N`; game.js:8800-8808).
2. When multiplier mode is off, the mark-bid option offers **2x**. It is offered at any time, including as the **opening bid** and before anyone has bid 42 (game.js:3777-3803; the old guard was removed, see the comment at 3789).
3. When multiplier mode is on, the mark-bid option offers exactly highMultiplier + 1 (game.js:3795-3799).
4. So the jump limit is one mark per bid. There is no way to jump from 2x to 4x. The opening mark bid is at most 2x.
5. In multiplier mode the engine **skips the must-beat check** (game.js:8814). Only the UI's +1 offer keeps a mark bid legal. The new engine should enforce `N > highMultiplier` itself.
6. The AI rule for outbidding is: a higher point bid, or the same point bid with more marks (game.js:8348-8351). The old AI never bid more than 2 marks (ai-engine.js:8-144); John (2026-12-05): there is no limit, so the bots may bid 3x, 4x and up, one mark more each bid, whenever their expected marks say so.

### 2.4 Nello declared during bidding
1. A Nello button sits beside the bid controls in every T42 bidding turn, whatever the settings (game.js:4052-4061).
2. Its state comes from `getNelloButtonState` (game.js:3843-3905):
   - If the slider is below 42, the button is gray. **Nello is only ever a 42-level bid.**
   - When "Nello restricted to 1x first" is on (the default):
     - If nobody has bid 42 and there are no mark bids yet, Nello must be 1x (game.js:3866-3872).
     - If someone has bid 42 but there are no mark bids, Nello must be at least 2x (game.js:3873-3880).
     - In multiplier mode, Nello must be at least highMultiplier + 1 (game.js:3881-3888).
   - When the restriction is off, any Nello marks level is valid (game.js:3892-3904).
3. A declared Nello is submitted as a bid of 42 (1x) or "Nx" (game.js:11888-11894). It follows the same must-beat rules as other bids.
4. Declaring sets `_nelloWasDeclared` and `_nelloDeclaredMarks` (game.js:8848-8851).
5. **The rebuild differs (R-046, replacing R-031's ranking): Nello has its own place on the bid ladder.**
   - The ladder, lowest first: the points bids 30 to 42 (1 mark), then Nello for 1 mark, then 2 marks (84 or a 2-mark Nello), then 3 marks (3x or a 3-mark Nello), and so on.
   - A Nello beats every points bid, 42 included, and no points bid beats a Nello: once a Nello stands, the only bids are 84 or a 2-mark Nello. From any mark bid the next bid is exactly one mark more, Nello or not: a 3-mark Nello beats 84, and 84 never beats a 2-mark Nello (3x does).
   - A Nello bid has no point number: it reads "Nel-O" for 1 mark, "2x Nel-O" and so on above that, and is worth its marks.
   - A Nello's marks are never the bidder's choice: the first Nello (the opening bid, or over a points bid) is always 1 mark, and each later one is one mark more than the bid it beats. The rebuild has no "Nello restricted to 1x first" setting (removed by R-046); a saved setting or game that still carries it loads and ignores it.
   - So at any moment exactly one Nello may be bid. The Nel-O button bids it from every step of the slider (R-031, R-045); its label shows its marks when they are 2 or more.

### 2.5 All pass
1. If every player passes, the hand is thrown in and redealt (game.js:8396-8410).
2. The redeal goes through `startNewHand`, which advances the dealer.
3. There is no forced dealer bid and no minimum bid by the dealer.

### 2.6 Special bids not offered
1. There is no Plunge, Splash, Sevens or Follow-Me bid (a search for these names finds only the splash screen). REVIEW.md lists this as an owner choice.
2. "Low" or doubles-low variants do not exist.

### 2.7 End of bidding
1. The high bidder wins the bid. `current_bid = highBid` and `bid_marks = highMarks` (game.js:8413-8425).
2. **Declared Nello always skips trump selection** and goes straight to Nello play. The condition is just `_nelloWasDeclared`; a comment says it depends on declare mode, but the code does not check it (game.js:8626-8676).
3. Otherwise the bid winner picks trump (section 3). The AI picks through `aiChooseTrump` (ai-engine.js:146-298, game.js:8530ff).
4. `_nelloAllowedAtTrump` decides whether Nello appears at trump selection (game.js:8681-8698):
   - If "Must declare Nello" is on, it is false.
   - If the restriction is on:
     - With no mark bids and a high bid below 42, Nello is allowed only at 1 mark.
     - At 42 with no mark bids, it is allowed at up to 2 marks.
     - In multiplier mode, it is allowed at up to highMultiplier + 1. The winning bid always meets this, so it is always allowed.
   - Otherwise it is true.
5. **The rebuild differs (R-031, R-046):** Nello is offered at trump selection after a winning bid of 42 or a mark bid, where a Nello for the same marks could have been bid instead (2.4 item 5). John (2026-12-07): a points bid below 42, such as a 31, can't turn into a Nello. "Must declare Nello" still removes it, and a 2x won over a points bid or as the opening bid can't be played as Nello, since a first Nello is always 1 mark.

## 3. Trump and contracts

The bid winner chooses one of the following (game.js:4549-4600, index.html:798-802):
- a pip trump, 0 to 6 (slider max 6);
- Doubles;
- No Trump;
- Nel-O, but only if `current_bid >= 42 or inMultiplierMode`, and `_nelloAllowedAtTrump` (game.js:4555-4557, 4573). The rebuild offers it after any bid (2.7 item 5).

Doubles trump is available in T42; the line that would hide it is commented out (game.js:4575).

How the engine stores the choice (`set_trump`, game.js:676-712):
- `trump_mode`: `PIP`, `DOUBLES` or `NONE`.
- `trump_suit`: the pip, or null.
- `contract`: `NORMAL` or `NELLO`.

The bid winner leads the first trick in every contract (game.js:678-680).

### 3.1 Pip trump (`PIP`)
1. A tile is trump if either end equals the trump pip (game.js:292).
2. Trump tiles belong only to trump. They never follow another suit (game.js:378).
3. Trump rank: the trump double is highest. The others rank by their other end, so 6-trump down to 0-trump (game.js:409-412).
4. Non-trump suits: a tile belongs to both of its pips' suits when following. When it is led, it leads its high end (section 4).
5. Non-trump rank in the led suit: the double of that suit is highest, then by the other end (game.js:398-403).

### 3.2 Doubles trump (`DOUBLES`)
1. The seven doubles are trump. No other tile is trump (game.js:291).
2. Trump rank: by pip, 6-6 high and 0-0 low (game.js:407-409).
3. A double never follows a pip suit; it is trump only.
4. Non-doubles form the pip suits. Within a suit they rank by their other end (game.js:401-402); there is no double in a suit.
5. "Doubles Follow Me" (DFM) changes the follow rule when a double is led. See 4.3 and section 6.

### 3.3 No Trump (`NONE`)
1. Nothing is trump (game.js:290).
2. The led tile's high end is the suit. Doubles are the high tile of their own suit (game.js:400).
3. This is "doubles high" only. There is no doubles-low and no doubles-as-own-suit option for No Trump.
4. The AI may return "NT". `set_trump("NT")` maps it to `trump_mode NONE` (game.js:683).

### 3.4 Nel-O (`contract = NELLO`)
1. The bidder must lose every trick.
2. The bidder's partner (bidder + 2) **sits out**: their hand is emptied, and only three seats play (game.js:689-694). A trick is complete after 3 tiles (game.js:430).
3. There is no trump (`set_trump_suit(null)`, game.js:688).
4. The bidder leads.
5. `bid_marks` comes from the declared Nello marks or `highMarks` (game.js:686-687, 9570). The default is 1.
6. How doubles work depends on the "Nello Doubles" setting (game.js:9575-9592):
   - **Regular**: as in No Trump. Doubles are the high tile of their high-pip suit.
   - **Doubles Only**: `nello_doubles_suit = true`. The doubles are their own seventh suit (code -2):
     - A led double makes doubles the suit.
     - Doubles rank by pip.
     - A double never follows a pip suit.
     - (game.js:323, 341-345, 375, 451-458, 481)
   - **Player Picks**: the bidder chooses each hand. The AI chooses with `aiChooseNelloDoublesMode` (game.js:9460, 9584-9588).
   - **The rebuild differs (R-033):** the choices are named **Regular**, **Doubles catch doubles** (Doubles Only) and
     **Bidder picks** (Player Picks), and **Bidder picks is the default**. Whoever wins the bid with a Nello, declared
     with the bid or named at trump selection, then declares "Regular" or "Doubles catch doubles" on the trump card
     ("Doubles in Nel-O?"). A table set to Regular or Doubles catch doubles plays that one, and a declared Nello goes
     straight to play as before.
   - **The table is told (R-033):** from the moment it is declared to the hand's end, every seat's trump marker shows
     the Nello: a purple **N** for Regular, and for Doubles catch doubles an **N** on purple cut across by the doubles'
     amber. A double led in Doubles catch doubles shows the doubles' amber **D** in the LEAD box.
   - The bots judge a Nello bid by the better of the Nellos the table allows and, winning it, declare the one likelier
     to make (R-033).
7. The AI never chooses Nello in T42 (ai-engine.js:159). The rebuild's bots do (R-033 and before).
   - `setupAINello` (game.js:4988) would seat Nello the TN51 way (`seatNelloWithRandomSitOut`, game.js:535). That is wrong for T42.
   - That path cannot be reached in single player.

### 3.5 Call for the Double (house rule, default on)
1. The bidder may call when all of these hold (`shouldShowCallForDouble`, game.js:9269-9297):
   - the setting is on;
   - the contract is not Nello;
   - trump is a **pip**;
   - it is trick 1, right after the lead;
   - the bidder led;
   - the lead is a trump but not the trump double;
   - the bidder does not hold the trump double.
2. If the bidder calls, `force_double_trump = true`. Whoever holds the trump double must play it on this trick (game.js:348-351).
3. A human bidder is asked. The AI always calls (`aiShouldCallForDouble` returns true, game.js:9301-9305).
4. The flag clears after the trick (game.js:9877-9884) and at each new hand (game.js:7700-7708, 9925-9930).

## 4. Play

### 4.1 Leading
1. The bid winner leads trick 1 (game.js:678-680).
2. The winner of each trick leads the next one (game.js:436-437).

### 4.2 Suit of a trick (`_led_suit_for_trick`, game.js:316-329)
1. If Nello Doubles Only is in force and the lead is a double, the suit is "doubles" (-2).
2. Otherwise, if the lead is a trump tile, the suit is trump (-1).
3. Otherwise **the high end of the led tile is the suit**. Leading 5-2 leads fives.

### 4.3 Following (`legal_indices_for_player`, game.js:331-384)
1. A player may lead any tile.
2. **Doubles led (Nello Doubles Only):** a player must play a double if they have one. Otherwise any tile is legal (game.js:341-345).
3. **Trump led:**
   - A player must play a trump if they have one. Otherwise any tile is legal (game.js:347, 375).
   - Call for the Double: if a call is active and the player holds the trump double, it is their only legal tile (game.js:348-351).
   - DFM, applied only when trump is Doubles, DFM is active this hand, and a double was led (game.js:353-373):
     - Tier 1: a player with any double must play a double.
     - Tier 2: a player with no double must play a tile that has the led double's pip. Example: 4-4 led means a tile with a 4.
     - Tier 3: otherwise any tile is legal.
4. **Pip suit led:**
   - A player must play a tile that has the suit pip **and is not trump** (game.js:378).
   - In Nello Doubles Only, doubles are skipped (game.js:377).
   - Otherwise any tile is legal (game.js:381).
5. An illegal play throws "Must follow suit if possible." (game.js:425).

### 4.4 Trick winner (`_determine_trick_winner`, game.js:447-490)
1. **Doubles suit led** (Nello Doubles Only): the highest double wins (game.js:451-458).
2. **Any trump played:** the highest trump wins, by `_trump_rank` (game.js:460-469).
3. **No trump played:** the highest tile of the led suit wins.
   - Only tiles that have the suit pip, are not trump, and are not an exiled double count (game.js:476-487).
   - Rank: that suit's double first, then by the other end (game.js:398-403).
4. The rule is the same in every contract. Only the trump set and the doubles mode change.
5. In Nello, all of this applies, with no trump and 3 active seats.

### 4.5 Trick points
1. Each trick scores 1 point plus its count (`_score_trick_points`, game.js:386-396).
2. A tile counts 5 if its pips sum to 5 (5-0, 4-1, 3-2), and 10 if they sum to 10 (6-4, 5-5).
3. Points go to the team of the trick winner (game.js:431-433).

## 5. Scoring

### 5.1 Normal contracts (pip, Doubles, No Trump)
1. **Made** means the bidder's team has at least `current_bid` points (`_is_bid_made`, game.js:784-793).
2. **Set** means the bidder's team points plus all points not yet won are below `current_bid` (`_check_for_set`, game.js:758-765; total 42).
3. **The hand ends as soon as it is made or set**, or after 7 tricks (game.js:854-860). Remaining tiles are not played.
4. If made, the bidder's team gains `bid_marks`. If set, the defenders gain `bid_marks` (game.js:878-889).
5. A failed bid scores the same marks as a made one. There is no extra penalty for being set.
6. A bid of 42 must win all 7 tricks, since it needs every point. It is worth 1 mark. "Nx" is worth N marks and must also take every point.
7. The points total does not carry over between hands. Only marks do.

### 5.2 Nel-O
1. The hand ends the moment the bidder takes a trick (`_nello_caught_point`, game.js:796-803), or after all tricks.
2. If the bidder's team took 0 tricks, the bidder's team gains `bid_marks`. Otherwise the defenders gain `bid_marks` (game.js:868-875).
3. Nello is worth the bid's marks: 1 for a plain 42-level Nello, N for an "Nx" Nello. In the rebuild a Nello with any points bid is worth 1 mark (2.4 item 5).

### 5.3 Lay-down (early claim)
1. The check runs only when the bidder is about to lead (`checkLayDown`, game.js:940-984). It is skipped when:
   - the contract is Nello;
   - the bidder has fewer than 2 tiles;
   - the offer was already declined or contested this hand.
2. `detectLayDownHand` (game.js:1637-1813) decides whether the bidder's own hand wins every remaining trick.
3. A human bidder is offered a lay-down. An AI bidder always lays down when the detector says yes (game.js:986-989).
4. The old game let the human **accept** or **contest** an AI's lay-down (game.js:1111-1137). **No contest (John,
   2026-12-07):** a lay-down is offered only when it is certain with right play, so every lay-down, a bot's or a
   person's, ends the hand at once; whoever wants to see why taps "Why?" (item 8).
5. On accept, the bidder's team gets every remaining trick: 1 point each, plus all count still in any hand (game.js:1146-1212). Then the hand is scored normally.
6. The old game played the hand out on a contest (`contestLayDown`, game.js:1214); the rebuild has no contest (item 4).
7. **Sure trumps (John, 2026-12-07).** A seat may also lay down when it holds trumps that no hidden tile outranks and
   their tricks alone decide the bid: each such trump wins its trick, worth 1 point plus its own count. If those points
   bring the bidder's team to the bid, the bid is made; if they put the other team past what the bid leaves it, the bid
   is set. Example: a 32 bid in fours, an opponent holding the 6-4 with the 4-4 already played: 1 trick + 10 count = 11
   sets the 32. The hand ends there, the claimed points going to that seat's team. Not in Nello.
   Two more sure tricks count (John, later the same day): a tile that takes the trick on the table now whatever the
   hidden tiles are (trumps gone, the double of the suit led), counted with that trick's points and with the sure
   trumps left after it; and a trump count, for each trump lies in its own trick and only the other team's trumps can
   take one from it, so holding more trumps than anyone else can hold wins the difference in tricks (four trumps
   against an 84 set it). In Texas Moon a lay-down still claims every trick left, nothing less.
8. A lay-down names the tiles it rests on (a sweep: the tile that takes the trick on the table, then the rest, e.g. the
   4-4 taking the 4-0 led, then the 6-6 and 0-0): the button says "Lay Down 6-4", and the key tiles grow, flip and
   shake, then settle back to their size and stay lit. The card and the hand's end give a one-line verdict ("P4 takes all
   remaining tricks", "Team 2 is set"), with "Why?" opening the reason domino by domino in a 42 player's words (John,
   2026-12-08): dominoes by their numbers (4-4, never "double four"); why a tile takes its trick ("the top trump left",
   "the high four" for a double, "a walker" when everything above it is gone); the trumps it pulls, counted; and the
   points won before when a set rests on them ("Team 2 already has 11 points, and this makes 12"). Bots lay down at once; a person gets
   the choice (John).
9. **Nello lay-down (John, 2026-12-09).** A Nello bidder lays down, and the Nello is made, once none of their tiles can
   ever be the highest when following a lead: in every suit a tile still out of their sight could be led in, each of
   their tiles of that suit is lower than every such tile, so whatever is led beats it. Only once a defender has the
   lead, which can be mid-trick: a defender's tile already beats the bidder's on the table, or a defender led and the
   bidder hasn't played. Never at the bidder's own first lead before anyone follows: even a perfect Nello hand takes
   that trick when both defenders are void in its suit (the bidder's partner, sitting out, holding the rest of it).
   The card reads "P2 can't take a trick: the Nel-O is made." and its button "Lay Down". Bots lay down at once.

### 5.4 Game end
1. A team wins when it reaches `marks_to_win` (game.js:893-896). The default is 7.
2. Only one team scores per hand, so there are no ties.
3. The UI finds the game end by searching the status string for "wins the game" (game.js:8992). The new engine should return a typed result instead.

## 6. Settings (T42-relevant)

All settings are in Game Settings (index.html:844-920) and are saved in localStorage.

| Name as shown | Key / variable | Values (default **bold**) | Affects |
|---|---|---|---|
| Marks to Win | `selectedMarksToWin` (game.js:12380); handler game.js:12399; applied game.js:12476 | Short 3 / **Standard 7** / Long 15 | 5.4. **Not saved**; it resets to 7 when the app reloads. |
| Call for the Double | `callForDoubleEnabled`, key `tn51_callForDouble` ('1'/'0') (game.js:12383, 12813-12824) | **On** / Off | 3.5, 4.3 |
| Must declare Nello | `nelloDeclareMode`, key `tn51_nello_declare` (game.js:3236-3239, 11177-11185) | On / **Off** | 2.7: removes Nello from trump selection. A Nello declared in bidding is always allowed. |
| Nello restricted to 1x first | `nelloRestrictFirst`, key `tn51_nello_restrict_first` (game.js:3237-3240, 11189-11198) | **On** / Off. The rebuild has no such setting: a first Nello is always 1 mark (R-046) | 2.4, 2.7 |
| Nello Doubles | `nelloDoublesMode`, key `tn51_nelloDoublesMode` (game.js:12384, 12831-12842) | **Regular** (`regular`) / Doubles Only (`doubles_only`) / Player Picks (`player_chooses`). The rebuild (R-033): "Doubles in Nello", Regular / Doubles catch doubles / **Bidder picks** | 3.4, 4.2-4.4 |
| Doubles Follow Me | `doublesFollowMe`, key `tn51_doublesFollowMe` (game.js:12385, 12867-12877) | **Always On** (`on`) / Always Off (`off`) / Player Picks (`player_chooses`) | 3.2, 4.3 |

How each setting applies:
- Settings are restored at start-up (game.js:12886-12916).
- Keys carry a `tn51_` prefix but are shared by all modes.
- DFM is resolved when Doubles trump is confirmed (game.js:9514-9524):
  - `on` turns it on for this hand.
  - `off` turns it off.
  - `player_chooses` asks the bidder.
- For AI bidders, DFM is active when `trump === 'DOUBLES' && doublesFollowMe !== 'off'` (game.js:8525, 8578, 5890, 5917). So under Player Picks the AI always says yes.

Not a setting: **play every trick** (`playEveryTrick`, John, 2026-12-10), for the bot analysis's study deals only. The
hand goes on to its last trick even once the bid is made or set, and nobody may lay down; the result is decided after
the last trick, as it would have been. It is not in Game Settings and a client cannot ask for it.

## 7. Ambiguities and differences from standard 42

Each item gives what the code does and how that differs from common tournament/house 42. For the rebuild, keep the owners' behavior unless marked "bug".

1. **All pass means a redeal** (game.js:8396-8410). Standard house play often forces the dealer to bid. REVIEW.md lists this as an owner choice. Keep it.
2. **There is one round of bidding**, one bid each. This is standard.
3. **2x can open the bidding** without a 42 bid first (game.js:3789). Many rule sets require a 42 bid before a 2-mark bid. Some allow 2 marks as the top opening bid. The code allows 2x at any time and +1 after that. That matches the common "max opening 2 marks" rule.
4. **The engine does not check mark bids** in multiplier mode (game.js:8814). The rebuild must check them.
5. **There is no Plunge, Splash or Sevens.** This is an owner choice (REVIEW.md).
6. **Doubles trump is offered, and DFM defaults to on.**
   - Standard 42 with doubles as trump makes doubles a suit that you follow with a double, or else play any tile.
   - DFM tier 2 (follow with a tile that has the led double's pip) is non-standard. REVIEW.md lists it as an owner choice.
7. **No Trump is doubles-high only.** Standard "follow-me" play often offers doubles high, doubles low, or doubles as their own suit. Nello has a doubles-as-suit option but no doubles-low.
8. **The hand ends the moment it is made or set.** Some tables play on, and some score a 42 bid only when all 7 tricks are won. Both give the same marks here, because the result is decided either way.
9. **A set costs exactly the bid's marks.** There is no extra penalty. This is standard.
10. **Nello:**
    - Nello is a 42-level contract. Its partner sits out. It is worth the bid's marks. The rebuild lets it go with any bid (R-031, 2.4 item 5).
    - The bidder leads, which is standard.
    - There is no option for the partner to play.
11. **Declared Nello skips trump selection whatever the setting** (game.js:8628). The code comment says otherwise. Treat the code as the intended behavior (V12.10.19).
12. **Probable bug: a declared Nello can be inherited by another bidder.**
    - `_nelloWasDeclared` is set when a human declares Nello (game.js:8850). It is cleared only when the next human bidding turn opens (game.js:4058).
    - An AI can outbid a 1x Nello with 42 at 2 marks (game.js:8348-8351).
    - The human gets no second turn, so `finalizeBidding` still sees the flag. It then plays Nello for the AI winner (game.js:8628).
    - The rebuild should tie "Nello declared" to the winning bid itself.
13. **`setupAINello` would seat out an opponent in T42** (game.js:4988, 535). This conflicts with `set_trump` (game.js:689-694). It is dormant. Use the `set_trump` rule: only the partner sits out.
14. **Lay-down detection claims too much** (game.js:1637-1813).
    - It does not compare the bidder's trumps against the trumps the opponents could still hold.
    - It counts non-trump doubles as sure winners even when opponents may still have trumps.
    - The AI lays down without being challenged, and a contest has no penalty.
    - The rebuild needs a correct "wins every remaining trick" proof, or must treat a lay-down as play-out.
15. **The marks setting is not saved** (game.js:12380-12399). The other settings are saved.
16. **The game end is found by matching text** (game.js:8992). Replace it with a typed result.
17. **The dealer carries over into a new game, and the first dealer is seat 1** (game.js:559, 580). Decide on purpose.
18. **REVIEW.md engine defects that still apply** (REVIEW.md:61-87):
    - #1: resume scores the last trick twice.
    - #3: a stale lay-down offer freezes the AI.
    - #9: resume drops the house-rule settings.
    - #10: replay moves the dealer one seat.
    - #11: the analyzer uses 51 points for T42.
    - #12: timers carry over between hands.
    - #13: the AI's trump ranking (ai-engine.js:100-106).
    - #5 (the dealer bid second) looks fixed: the first bidder is now dealer + 1 and the dealer is last (game.js:3716).
19. **AI behavior is not part of the rules.** Do not copy it into the engine:
    - bids of 30, 36 or 42 at 1-2 marks (ai-engine.js:8-144);
    - never picking Nello;
    - always calling for the double;
    - always choosing DFM.
20. **Offering Call for the Double tells everyone where the double is** (3.5, item 1). The call is offered only when
    the bidder lacks the trump double, so the offer itself shows every seat whether the bidder has it. The rebuild
    offers the call after any trump lead other than the double, whether or not the bidder holds it. Calling with the
    double in hand changes nothing.
