# tx-dom: requirements

What Josh asked for during the rebuild (2026-11-28 to 2026-11-30), each requirement with his words. A
plain record now, edited by hand. New decisions by John go in `docs/GUIDELINES.md`. Earlier wordings of
clarified or changed requirements are in git: `git show ee8e3ce:.palladium/requirements.yaml`.

## Active (67)

### Architecture

- **R-006** Texas 42 comes first: a proper server/client architecture, a properly designed code model, and no bugs
  > "My main priority is Texas 42 being setup with a proper server/client architecture, proper code model done correctly, and working without bugs."
- **R-007** Rebuild properly instead of patching bugs one at a time; rewriting from scratch is allowed
  > "I don't want wackamole on the bugs, the original codebase may be badly done and rebuilding from scratch will be trivial. Don't be afraid to redo it properly"

### Engine

- **R-018** TN51 and Moon rules decisions are the agent's call (Josh doesn't know these games); use the recommended answers in docs/PLAN-TN51-MOON.md and build them, TN51 first _(clarified 2026-11-29)_
  > "I don't know anything about Texas Moon or Tennessee 51 so you just handle it"

### Hosting

- **R-003** The multiplayer server is hosted on MINI as one of Josh's joshparrott.com apps.
  > "hosting on mini on joshparrott.com for now as one of my apps."

### Layout

- **R-021** On the installed iPhone app the table and the home screen stay inside the safe margins (nothing cut off at the bottom), and stay right after turning the phone sideways and back (nothing cut off at the top, BONES still there)
  > "There are layout problems. First two show clear violation of the save margin at the bottom. After changing layout to horizontal and back I get the issue in the third (cutting off at the top and bones button gone"

### Multiplayer

- **R-001** Multiplayer works reliably: every player in a room sees the same game, start to finish.
  > "especially fix the multiplayer which is broken"
- **R-002** Multiplayer is server-client: the server owns rooms, seats, the deal, move checking, AI for empty or dropped seats, timeouts and scores; each phone gets only its own hand and is a thin client that animates server events; a dropped seat goes to AI and its player can reclaim it; one shared rules engine runs in browser and server.
  > "we are fixing multiplayer, we are changing how it will be served (your thin client etc. and everything you called out in the server-client plan is good)"
- **R-004** Multiplayer rooms use private join codes instead of the fixed public room list.
  > "yes private join codes"

### Process

- **R-005** Any change needed to fix the game is allowed, including removing or restructuring code, without per-item approval.
  > "we are fixing the game, you are free to make any changes needed."
- **R-020** The project is handed over to John, who manages the repo afterwards: no full Palladium and no reviews from our side; the handoff is a 'Palladium Lite' (checks that run without Palladium or Claude usage) plus project-specific guidelines for his agents, sized for a $20 Claude plan; built with Pallas (Palladium provides the Lite mode), and the handoff changes (unsubscribing from Palladium etc.) are made in a fork of the current repo, not in this one _(clarified 2026-11-30)_
  > "Yes coordinate with Pallas. I want you to make a fork of the current repo for these changes (unsubscribing etc."

### Rebuild

- **R-038** Retire the old app now: Josh has played the new Tennessee 51 and Texas Moon
  > "1 I played them and they seem fine."
- **R-039** The handoff docs tell John's agent how the app is hosted and what his hosting options are, including the
  relay he already has (done in `docs/HOSTING.md`)
  > "Claude code only is fine. Close the other gaps. His agent doesn't know anything about the hosting, so make sure
  > that's included. He already has some render relay or something, so it should know what his options are for
  > hosting."

### Rules

- **R-031** The Nel-O button is offered at every bid on the slider, not only at 42, whenever the existing 'Nello only when bidding' setting is on; no new Nello on/off setting _(clarified 2026-11-30)_
  > "Don't add a nello on/off setting. There is a setting that says nello only when bidding, which is what i was referring to by settings"
- **R-033** Nello can be played doubles-catch-doubles (doubles are their own suit) or regular; the bidder declares it after winning the bid and the table is told then; bots play both ways; also in Moon/TN51 where it fits naturally; built last, after telemetry is run and documented
  > "When going nil (nelo) you can go doubles catch doubles (doubles are their own suit) or regular (the way nelo works in 42 now). Implement this (along with bots understanding how to play the new way). This change should be done after each of the other changes. Run telemetry after everything but doubles catch doubles feature, document it, then continue with that feature. I don't know how to play Texas moon or tn51, so if doubles catch doubles naturally fits there feel free to implement it. After winning the bid is when you declare doubles catch doubles, and the table gets to know at that point"

### Server

- **R-028** Ending a game in the middle leaves no stray bot processes, including a hosted multiplayer game when the last person leaves
  > "Confirm ending games in the middle doesn't leave stray bot processes. Including if I host a multiplayer game and I'm the last person to leave."

### Ui

- **R-008** Keep building on our own screens: fix John's recorded feedback (docs/JOHN-FEEDBACK.md) and Josh's to-dos on top of them; no full redesign to John's look for now _(changed 2026-11-29)_
  > "Fix these feedbacks along with the ones I gave you. Don't do a full redesign, for now we will build on our own work. Don't do the other game modes yet."
- **R-009** The current screens work on desktop and phone until the redesign: BONES drawer above the tiles, tiles in the right orientation, name tags fit their seat, and the trump marker as large as in John's game (modelled on his) _(clarified 2026-11-29)_
  > "Trump is still not large enough. Model after John's game"
- **R-010** On a phone held sideways the score boxes keep 'Team 1' / 'Team 2' on one line
  > "Yes mark it down as needing fixing"
- **R-011** The hand-end pop-up uses John's round-end layout, with our text size
  > "Use his round end pop up layout, but use our text size"
- **R-012** Sounds are timed exactly: each animation move carries its sound cue (start, landing, and the trick's pour as its first tile lands in the trick history, R-037), scheduled on the Web Audio clock for the moment the tile lands, each sound started at its first audible sample, re-checked if the animation is cancelled or skipped; sounds preloaded and decoded through Web Audio, unlocked on the first tap; no audio library _(clarified 2026-11-30)_
  > "the pour dominoes sound effect that happens when the dominoes go to their log area is way off (like maybe 400-500 ms late)."
- **R-013** Menu, BONES and every pop-up like them close on a tap or click outside, through one shared object model for such layers, not one-off handlers
  > "Menu and bones pop ups (and any like them) need close on click outside (this needs a proper object model and not just one offs"
- **R-014** Changing screen orientation always lays the table out fully for the new shape; fixed by correct design, not patches
  > "Sometimes screen orientation change doesn't load the new properly (do not wackamole this, correct design only)"
- **R-015** In landscape the right panel's trick history goes back to the earlier arrangement (tiles lying sideways, as before R-015's change); the upright arrangement is worse _(changed 2026-11-29; Tennessee 51's history now stands, turned with the screen, R-076, 2026-12-09; every game's since R-081, 2026-12-13)_
  > "This is not what I meant about the fomioes organization. The other way is better Thant this."
- **R-016** The BONES drop-down is clearly visible against the table
  > "Bones drop down does not have good visibility"
- **R-017** The domino picker is implemented right after the current fixes, using the themes from John's repo (his presets, faces/textures, pip colours, pattern direction), with his fixed-preview rule _(clarified 2026-11-29)_
  > "yeah, you can implement the domino picker right after: Use the themes from his repo."
- **R-019** An in-game Game Settings sheet holds what a player may change during play, chosen by our judgment (we design games; John's list is not the guide)
  > "We make games John doesn't. Use your judgment for the game settings what belongs there and what doesn't"
- **R-022** In landscape the BONES drawer is much larger than the small box over the trick history
  > "Then bones should be much larger than this in horizontal view"
- **R-023** On an installed iPhone app the page's top edge fades from the status bar's colour into the screen's gradient (home and game), so there is no hard line under the status bar.
  > "Any way to get the top bar to match these gradients? ... Yeah let's try the fade"
- **R-024** Highlight trumps is an option in Game Settings (on by default); when on, trump tiles show the stronger mark only (white face plus a gold edge), when off every tile looks alike.
  > "What's with the different shade of these two dominoes? ... Make it an option and only show stronger."
- **R-025** When a trick is taken, its dominoes leave the table toward the seat that won it, then drop into their place in the trick history from above; built as one reusable motion framework (any game, any tile move), not a one-off
  > "Also, as a framework for how dominoes go front table to the log (or whatever we call it), have the domines leav toward the player that one the trick, then drop in place from top. Don't one off this. Make it a function/framework that's reusable"
- **R-026** The TN51 bid pop-up must not cover seat tags, tiles or its own slider thumb
  > "This is a problem with tn51 pop up"
- **R-027** Bids sit in outlined slots where the dominoes go during play; the slots stay during play and the winning bid stays in its slot; same design in every game
  > "On 42 the bids should be in the slots the dominoes fit during play. Also the winning bid should stay in that cutout during play (and the cutouts should stay). Same design for the other games"
- **R-029** The game start settings sit behind a game settings button instead of being shown by default
  > "Move all the game start settings into a game settings button instead of showing it by default"
- **R-030** The popup drawers on the menu (new game and game settings) close with a swipe down that follows the finger, not an instant snap
  > "Pop up draws on menu for new game and game settings need swipe down close control (it should move with finger, not instant snapping)"
- **R-032** A won trick moves all the way to the trick winner, pauses, then goes into place; the pause follows fast/normal speed
  > "When trick goes toward the winner of the trick, it should too the trick all the way to the winner, pause then go into place (account for how long to pause based on fast/normal mode as well)"
- **R-034** No stray line across the dominoes on desktop
  > "sometimes there is this line across the domineos on desktop"
- **R-035** BONES is smaller on desktop and sideways, about 75% of its current size
  > "desktop bones is too big. also too big on horizontal (porbably needs to just be 75% its current size)"
- **R-036** A declared Nel-O doesn't show a Choose trump screen with a lone Nel-O button; it goes straight to the doubles question
  > "playing nel-o has an initial screen that says "choose trump" with a button that says Nel-O. clicking that takes me to the doubles question. the choose trump and nelo button make no sense"
- **R-037** The pour sound plays when the dominoes land in the trick history, not 400-500 ms late
  > "the pour dominoes sound effect that happens when the dominoes go to their log area is way off (like maybe 400-500 ms late)."

### Added in tx-dom after the handoff

- **R-042** Competent, efficient, strong bots in every game, not just fixes for the symptoms: bidding that weighs what each bid means (32 can't lose a ten count; 33 is about as easy as 32), 84 (a straight off versus the double to the off), Nello regular and doubles-catch-doubles; defence against each bid (against 84, save a double or an off to the double); partner play in 84 (save a domino to catch partner; save an off so it looks like partner could hold it); walkers (when a domino becomes a walker, making walkers by pulling a suit or waiting); tracking who played what to read hands and decide from what is left; no partner conventions: bots keep information hidden from the other team as long as possible (e.g. holding a blank-one keeps the other side guessing about ones instead of letting them throw off the double-one). Claude designs the approach. Tuned in tx-dom first, then brought to the fork _(clarified 2026-12-01)_

  > "No real partner conventions. It's more about changing the information that can be read about the game. For example, if somebody bids 84 their whole hand is basically set out there's nothing to do but ..."

- **R-043** Bots think on the same thread as the game (no Web Worker or worker_thread) for now; their decisions stay fast enough for that.

  > "For now we will keep the bots on the same thread"

- **R-044** Refreshing the site must not stutter or block buttons while the home starburst plays, on desktop as well as phone; Josh sees the stutter on desktop, phone seems fine. _(clarified 2026-12-01)_

  > "it actually seems fine on phone, it's desktop that is stuttering"

- **R-045** The Nel-O button on the bid card is never blocked while a Nello may be bid: with the slider under the high bid it bids Nello at the lowest legal level.

  > "also nelo is blocked when the bid is below the high bid. nelo shouldn't ever be blocked"

- **R-046** Texas 42 Nello ranking: a Nello bid has no point number (never '30 Nello' or '42 Nello'); it is just Nello. It beats every points bid, 42 included, and no points bid beats it. The first Nello is always 1 mark; its marks rise only from the bids before it, never by the bidder's choice: over a Nello only 2 marks (84 or a 2-mark Nello), and from any mark bid the next bid is exactly one mark more, Nello or not (a 3-mark Nello beats 84). _(clarified 2026-12-01)_

  > "hmm... I am realizing when I bid nello it says "30 nello" or "42 nello". that is not a real thing. there is nello which starts at 1 mark and can increase from there only based on previous bids. is tha..."

- **R-047** The bid card never shows a scroll bar when its content fits (on desktop it showed one that scrolled only a few pixels).

  > "see screenshot from desktop where this scroll bar does nothing (scrolls a few pixels)"

- **R-048** The lead and trump shown during play, and the trump choices on the trump selection screen, are drawn in the domino style the player has selected. _(clarified 2026-12-01)_

  > "I assume the R-048 will also apply to trump selection. just make sure it does"

- **R-049** Texas 42 bot: while the other team may still hold a trump, the bidder keeps leading trumps (bleeding them) rather than cashing an off or leading a side suit, unless another lead is clearly better; this hand is a test position

  > "Why did the bot throw off ok turn two instead of bleeding the rest if the trumps? [I proposed a test position from his hand plus a tie-break: the bidder keeps leading trumps while the other team might..."

- **R-050** Texas 42 bot bidding: a bot overbids its partner's bid only with high confidence; it never bids more marks than the team needs to win the game; it doesn't gamble a mark bid on getting its partner into the lead with a hand that can't make it; and a weak hand (such as 2-2, 6-5, 3-0, 2-0, 4-3, 6-4, 0-0) is never rated as able to take every trick _(clarified 2026-12-01)_

  > "Well hold on. Before you go claiming it just over rated its odds, what on earth is this hand? In what world does it win 84?"

- **R-051** The hand-end card's tally marks lean only slightly (the slant on a phone was too drastic), and nothing on the team tabs and boxes is clipped at the left, right or bottom. _(clarified 2026-12-02)_

  > "A few issues. Slant of tally's looks too drastic on phone. We have clipping o the left right and bottom of the team objects"

- **R-052** Each team's colour is defined in one place and every part of the UI that shows a team's colour uses it, so changing it there changes it everywhere

  > "Team colors need to be reusable (change it one place to change everywhere)"

- **R-053** After R-051 and R-052, the remaining one-off UI pieces are made reusable: colours typed in by hand become shared colour definitions, and pieces built separately in each place (score boxes, seat tags, buttons' styles and the like) become shared components

  > "okay go ahead and note that we will need to handle the other one offs afterwards"

- **R-054** Once trump is named the hand sorts itself, slowly enough to follow: trumps first, highest to lowest, then each other suit together with its double leading, and each tile turned so the suit it is sorted under is at the top. The player can also drag a tile sideways to move it in the hand; the others slide over, a tap still plays and a swipe up still trades. A drag after trump is named keeps that order until the next hand. Played tiles still leave their spot empty. _(clarified 2026-12-02)_

  > "the auto sort is a little too fast, and it should put the sorting suit at the top (flip the domino). also before you build that I want your perspective on how we could allow flipping the dominoes manu..."

- **R-055** A long press on one of your tiles, without moving it, lifts it up off the table and turns it end over end (the other end on top) right away, while it is still held. Once raised it can be moved along the hand like a drag; letting go puts it back down. A press that starts by moving is a drag and never turns the tile. _(changed 2026-12-02)_

  > "make the spin happen before I release instead. allow me to change the position of the domino once it is raised, just don't let me spin if I start by moving it"

- **R-056** When you drag one of your tiles along the hand and another tile slides out of its way, the shuffle sound plays.

  > "When moving a domino and a domino moves out of the way play the Shuffle."

- **R-057** On desktop a right click on one of your tiles turns it end over end (the other end on top) in place, one click per turn, with no lift.

  > "on desktop I want right click to rotate as well (just one click)."

- **R-058** Custom's dot colours to pick from include the Original dominoes' pip colours (one to seven), shown first

  > "Add the original domino colors in with the optional dots colors"

- **R-059** Texas 42 bots get a larger search budget for every play in the first two tricks of a hand (the opening lead and trick 2), enough to fully solve all of the deals they sample; fewer than a minimum number of solved deals never overrules the old play; afterwards the bidding correction is re-run against the stronger play _(clarified 2026-12-03)_

  > "Also I assume it's extra budget for turns 1 and 2"

- **R-060** Texas 42 bot bidding, tried and not shipped: a bot reading a bot partner's bids with the bots' own bidding (would I have bid this in my partner's seat?), with or without the 70% rule between bot partners, tied the old bots in matches of two new bots against two old (best variant 50.1% of 4000 games, 95% interval 49.2-51.0%) and costs about 0.2 s a bid, so the bots keep today's reading and the 70% rule for every partner. The variants stay in git history (81448ba, c5c114e, 7b2e579) to match again _(changed 2026-12-03)_

  > "update the requirement"

- **R-061** The BONES drawer lays out the set as in John's game: the doubles across the top row, highest first, and under each double that suit's tiles in trump order, down the column and then right along its row (an L), so each suit reads highest to lowest. Once trump is named, trump tiles in the drawer are highlighted like trumps in the hand (following the Highlight trumps option, R-024)

  > "then do the bones drawer fix [relayed from his brother: "The idea was the top row was all of the doubles, and then you follow the top row down until it gets to an elbow and then to the right, so it's ..."

- **R-062** Find a way to make the bots much better through thorough exploration and testing (prompted by a Texas 42 hand where the bot partner led into a suit nobody had shown instead of toward the suit its partner had thrown count from); a change ships only if bot matches show it plays better

  > "Do thorough exploration and testing to find a way to make the bots much better"

- **R-063** When a seat bids or passes, its bid space, the white outline together with the bid in it, animates to catch the player's attention: a pass makes it vibrate, at a pace that matches the bid's wiggle (fewer, slower shakes than the first version); a bid pops up off the table and does a cute 'look at me' wiggle, lively but not frantic, above everything near it (the LEAD box's outline never shows through it). The next bid is not shown until the animation has finished. Josh approved the look of the bid (2026-12-04). The mock-up recreates the game's real table components. Mock-up first for Josh to see. _(clarified 2026-12-04)_

  > "it looks good. now a few additional things: 1. the pass is now a little too fast compared to the wobble (maybe it does one too many shakes 2. next bid should not start until the animation has complete..."

- **R-064** When trump is named, the trump marker animates to show the trump that was selected: it pops up big in the middle of the table, wiggles to catch the eye like a bid, then glides down to its usual corner. Only the marker's square moves; the caption under it (TRUMP, Regular, Doubles catch doubles) is hidden while the marker pops, wiggles and glides, and fades in once the marker has settled in its corner. Not on a game reopened or caught up; the first lead waits for it. Mock-up first for Josh to see. _(changed 2026-12-04)_

  > "the trump word should also be hidden and fade into place"

- **R-065** The game calls the Nello contract 'Low' everywhere a player sees it: the bid ('Low', '2x Low'), the bid card's button, the doubles question and the rules settings. In a Low hand the trump marker says 'Low', and the caption under it says 'Regular' or 'Doubles catch doubles' instead of TRUMP, stacked and centred, the lines set close together. When the Low marker is shown as trump is named, that caption is hidden until the marker has settled in its corner, then fades in. Nel-O and Nello no longer appear. _(clarified 2026-12-04)_

  > "hide the regular/dcd text until it falls in place, then fade it in"

- **R-066** The win or lose music fades out when the player starts a new game or leaves to the menu

  > "deploy these changes along with fading the win/lose music out on new game or leave to menu"

- **R-067** Game settings has an export of the current game's log (the full record that replays it: seed and every move) with two buttons: copy it to the clipboard, and download it as a JSON file, so a hand can be sent off and analysed exactly. _(clarified 2026-12-05)_

  > "Okay build the log export. It can go in game settings. Copy to clipboard or download the json or whatever it is"
  > "The copy game option was supposed to have a json export, that was my requirement"

- **R-068** A player or a bot may lay down when it is not their turn, not only the bidder on their lead: whenever their hand is certain to take every remaining trick from what they can see (holding all the remaining trumps and the rest doubles is one such hand), the lay down is offered to a player and taken by a bot at once, and the remaining tricks go to their team. Certain counts what every seat can hold: no seat holds more tiles than it has left, so the lay down is offered as early as it is sure (e.g. the top trump to win this trick and the only trump left that can lead the last one). _(clarified 2026-12-05)_

  > "Also allow players and bots to trigger laydown hand if it's not their turn (all remaining trumps and doubles is a lay down)"
  > "I want the early lay down fix done"

- **R-069** A player or a bot may also lay down when sure tricks decide the bid: trumps nobody can beat, a tile sure to
  take the trick on the table, or more trumps than anyone else can hold (four against an 84). The button names the
  tile, the card and the hand's end give a one-line verdict with "Why?" opening the reason, and the key tiles grow
  together on the screen, flip and shake. Bots lay down at once; people choose; nobody contests a lay-down. Texas Moon
  keeps only the lay-down for every trick. _(John, 2026-12-07)_
  > "It will say lay down to 64 not just to lay down hand." "But automatic humans get their choice"
  > "if someone has four Trump's and their opponent bid 84 they are automatic win"
  > "give these short explanation and not even explain why ... and then maybe a little? This says why, and you can
  > click on it and it'll explain why with a little more detail" — "I agree no contest go ahead and put that in"
  > "The main thing is the information window is covering up the visual explanation." (Why? raises the card over the
  > trick history, and the reason names the count already on the table)
- **R-070** Background music: the old game's three songs, off until turned on (Game Settings → Music), playing round
  under everything while sound is on, stepping aside for the win or lose song. A sound button beside the menu, a drawn
  speaker (not an emoji), opens sliders for the music's volume and the sound effects' volume. _(John, 2026-12-07)_
  > "maybe at the top of the screen next to the menu would be like a mute button to turn the sound on and off"
  > "I have the background music by default off. And when and lose song will only play if you have the sound on"
  > "I want a sound icon that is not an emoji. And when click you see sliders for music volume control and sound
  > effects volume control sliders."
- **R-072** The hand-end card no longer shows the marks (the scoreboard does): it says the marks the hand gave ("Team 2
  gains 1 mark"), and the scoreboard box that gained them swells, draws the new strokes in and sparkles. "Why?" hides
  the card and shows the reason in a small box over the trick history ("You lost the hand because:" and the reason),
  with the card's buttons and Back. A laid-down hand's key tiles grow, flip and shake, then settle back to their size
  in their places and stay lit, so they cover nothing for long. _(John, 2026-12-08)_
  > "it can grow and shake and then go back down. Just stay highlighted I think that would fix the whole thing" —
  > "there's really no reason for it to contain the score because the score at
  > the top updates anyway" — "when you click the why I want the window to disappear and just a small square
  > containing the reason why"
- **R-073** A lay-down's reason speaks a 42 player's language: "P4" for a bot's seat (no "he"), dominoes by their
  numbers (4-4), why a tile takes its trick ("the top trump left", "the high four", "the top five left"), "a walker"
  only for a domino led as the highest of its suit left and five or less in it (Winning 42, the terms authority), the
  trumps a lead pulls in counted, "1 point", and the points won before when a set rests on them.
  _(John, 2026-12-08)_
  > "I really don't like how it has the phrase 'nothing still to be played'" — "A walker refers to something that
  > normally can be beat but is the last of it suit" — "I don't want you to use the word form of any of the dominoes
  > double Four is 4-4" — "I like P4 short hand for player 4. No he"
  > "A walker is only considered a Walker when it's lead" — "let's say it's number five or less in that suit"
- **R-074** At a game's end the music fades to silence, then the end song starts (at the louder of the music and
  effects levels, so it plays even with effects turned down); a new game fades the song out over two seconds, a short
  pause, then the music starts again. No crossfades either way. _(John, 2026-12-08)_
- **R-075** Tennessee 51 held sideways is laid out like John's own game (his screenshots, 2026-12-09): the other
  seats' rows spread to the screen's edges (into a notch's margin on the left), the lower ones running down beside your
  hand; your hand rests on the bottom edge; your hand, LEAD and your partner's row centred on one line; the played tiles
  as big as his bid boxes; your partner's row half off the top, enough to count its tiles, coming down into full view
  over its tag (never over the trick) once shown; the ☰ menu alone in the corner; the trump marker beside your hand.
  _(John, 2026-12-09)_
- **R-076** Tennessee 51 held sideways: on the right a thin score line (the two teams side by side, their marks under
  their points) over the trick history, which is the upright one turned a quarter, its tiles standing and as big as
  the rest of the height lets them; BONES a strip down the right edge, its word running down it, with the sound button
  at its foot, both in a notch's margin. BONES opens a drawer over that whole block, an ✕ just outside its top-left
  corner: its tiles stand, as big as fit, in John's order (the doubles across the top, highest left; each row below the
  rest of a suit ending with its blank at the right; one tile at the bottom right). Texas 42 and Texas Moon follow once
  Tennessee 51 is right. _(John, 2026-12-09)_
- **R-077** The bots' 84 bidding uses John's own measured odds: for each of the 212 hands his study played (a trump
  holding and one covered off, 2,000 games each), the bot takes his measured chance of every trick; other hands keep
  the bot's estimate. The bid is still weighed by expected marks against passing and the lower bids, seat by seat, with
  no fixed percentage. Later: judge a hand as a defending hand (high tiles, few tiles to go under, few voids, against a
  low bid), and why the bots bid 30 to 32 or 84 but never 36. _(John, 2026-12-09)_
- **R-078** A Nello bidder lays down once no tile left in their hand can ever be the highest when following a lead,
  as soon as a defender has the lead (mid-trick too), never at their own first lead (both defenders might be void in
  its suit). RULES-T42 5.3 item 9. _(John, 2026-12-09)_
- **R-079** Under the two teams' scores, the high bid stays in sight for the whole hand ("P4 bid 32", "You bid 31", a
  person's name for a person; a Nel-O reads "Low"), since the bid labels get covered by played tiles. Only the winning
  bid. Texas 42 and Tennessee 51. _(John, 2026-12-09)_
- **R-081** Held sideways, every game's trick history is the upright one turned a quarter clockwise: a row per trick,
  its tiles standing (replaces R-015's flat tiles on a phone). _(John, 2026-12-13)_
  > "when you have it in landscape mode, the dominoes need to be vertical. It's like you rotate the whole thing 90°
  > clockwise so columns become rows and rows become columns ... that is for every single game"
- **R-082** A phone on its side: on the home screen (and Multiplayer and Check for Updates) the logo much bigger on the
  left with the sunburst behind it, the buttons on the right; choosing a game, the three logos stacked down the left,
  the Game Settings rules in the buttons' column. _(John, 2026-12-13)_
- **R-083** The lay-down offer: two short lines ("Lay down?" and "Why?", then the buttons) between the trick and your
  hand; it may cover your own tag, never a tile, and where two lines don't fit (sideways) one thin line, the trick
  moving up to make room for it. Its "Why?" box sideways fills the side panel from top to bottom, clear of the table.
  _(John, 2026-12-13)_
  > "it's OK to shrink the button down and minimize the window, but it's not OK to cover up Domino's" — "it should
  > cover up your placeholder ... you can put the lay down and why on one line and the buttons on the next line" —
  > "if you can move the whole center up is fine"
- **R-084** Held sideways, every game has the side block Tennessee 51 had (R-076): the ☰ menu alone in the top left,
  the BONES strip and sound button at the right edge. The trick history stands down the panel's whole height at the
  far right, as big as that lets it be, and the score boxes stack in a narrow column to its left (Texas 42 and
  Tennessee 51 one team over the other, Texas Moon its three). On a short phone the panel keeps to about a quarter of
  the width so the table keeps its room. The bid card sits in the middle of the table, over the empty play. The
  lay-down bar upright sits right on top of your hand, wider, the open middle's whole width where the other seats'
  rows leave room. _(John, 2026-12-13, iPhone review)_
  > "expand this out so it has a full vertical of the screen and then ... the team one and two could go to the left of
  > it stacked on top of each other" — "the bid should be in the center not off to the side" — "the lay down
  > questionnaire should be right on top of your dominoes ... It could be a little bit wider"
- **R-085** A seat a bot plays is named by its seat in short form ("P3") wherever a bot was called "Bot" (its tag, the
  bid card, the hand's end, Texas Moon's scores), and its tag shows a small robot's head after the name; so does a
  player's tag while a bot covers for them after they drop, until they come back. Tags show a name's first word, cut
  to eight letters, so every seat's fits. Texas Moon's hand end says a bid's outcome for whoever reads it: "Bid made!"
  only for your own; another's reads "P2 made their bid" or "P2 was set!". _(John, 2026-12-13, after his network
  game)_
  > "the message needs to be different based on who's receiving the message" — "the name tags probably need to be
  > abbreviated" — "a little robot icon" — "when a bot is playing, it should have in short form which player it is and
  > then have the bot icon there"
- **R-086** Every finished game is kept, without limit: single-player games on the device (IndexedDB), online games
  on the server (one file per game in the data folder's history/). Game Settings shows how many are kept and
  downloads them all as one file. Each game says who sat where: a bot, with how it plays and the app's version; a
  player, with their name, a hidden tag of ten random letters and digits made once on their device (it stays when
  they change their name, and is kept twice on the device so it survives as much as the phone allows), and their
  device (kind, browser, screen size, home-screen app or browser). Every move says who made it (a bot covering a
  dropped player is marked), and every bot move has its reason: a basic one in words and an advanced one with the
  options it weighed and their chances. With every hand's deal and the final score, the history can replay each hand
  with the bots' reasons later. The reasons stay out of a game log taken while the game is played. _(John,
  2026-12-13)_
  > "an unlimited history, something that could be taken in and evaluated ... a real way of seeing how the bots
  > actually played" — "have it save everything ... note if it's a bot and details about the bot, like what version
  > it is ... and identify which human player it is" — "a random generated tag ... it'll stay consistent even if they
  > change their name ... a string of say 10 random characters" — "identify what phone it is, or at least the screen
  > size"
- **R-087** The partner double signal, in Tennessee 51 and Texas 42. When the bidder leads trump and a bot team-mate
  can't follow or give count, it throws an honest signal: a tile whose high end is a double it holds ("I have this
  double"), or one it holds neither double of. Of those it throws the one that hurts its hand least, and only if
  that tile is already its first or second choice to throw: never a high domino or a double given up to signal. In
  Texas 42 the partner signals only among the tiles the search finds equally good. A bot bidder reads its
  team-mates' throws that way. It is a bot setting, "Bots: partner signal", on by default, chosen with the rules when
  a game is made and fixed for the game ("you could change it mid game and tweak it based on your hand"). In the
  game log the team-mate's reason says what its signal tells, and the bidder's says "Based on P3's dominoes played, I
  believe P3 might have the 5-5"; at the hand's end the log checks it ("P3: I had the 5-5: you were right"), in the
  log only. A bot team-mate's tag carries a small glowing ⓘ, like a message badge; a tap opens a short explanation
  of the signal, so a player can signal to a bot partner. _(John, 2026-12-13 and 14)_
  > "keep the signal in ... if they're going to be sacrificing a good helping hand ... that's a bad idea. But if
  > they've got some low dominoes that aren't really going to be very consequential, then use that to signal" —
  > "this one I can signal by saying I don't have any of these doubles ... you look to see which one would hurt your
  > hand the least, and you throw it" — "it should only be in the log" — "a little information icon ... near your
  > partner bot's name"
- **R-088** John's lead plans, tried before the bidder's lead by playing the hand out on the deals it reads, every
  seat as the bots play, against its usual play; a plan is led when it makes the bid more often, or as often with
  more points (tested over thousands of hands before going in; where a plan lost, it was left out). The run-out, once
  no trump is left with an opponent and the hand is the last trumps, doubles and at
  most one off covered by its double: trumps, then doubles, the covering double last, then the off. Damage control,
  while trumps are out and the bidder holds two or more and a double: the doubles first, hoping an opponent trumps
  in, then the lowest trump to get back in, then the high trumps. Texas Moon's bidder tries both while its bid is open
  (2,000 hands: 8 more bids made, 10 saved and 2 lost). Texas 42's search already plays the hand out on solved deals,
  so there the run-out orders the tiles the search finds equally good. Tennessee 51 keeps its own lead reading: tried
  there, the plans made 5 to 8 fewer bids in 4,000 hands. No-trump bidders already lead their doubles first (the Tennessee 51 read lead and the Texas Moon order, John, 2026-12-10 and 11).
  _(John, 2026-12-14)_
  > "if the bot is going to run statistics ... if it sees that pattern, it should run that statistic ... and see if
  > that particular play order gets better results" — "you'll stop playing trumps because you know that you're going
  > to be set anyway ... you'd switch and start playing all of your doubles, and what you're hoping is that they're
  > going to jump in with a trump"
- **R-089** The songs at a game's end (win and lose) follow the music slider, not the sound effects: music on, they
  play; music down, they play quietly; music off, neither plays, and turning the music off fades one that is playing.
  _(John, 2026-12-14)_
  > "The win lose song should follow the music slider. Music on, you hear win lose songs; music down, win lose song
  > low; music off you hear neither."
- **R-090** In Texas Moon, a bot that can't win the trick throws its dead dominoes first: a domino is worth what it can
  still catch (how many of the bidder's possible dominoes it would beat if led, or every other player's once the bid
  is decided), not how high it is. The 0-0, and the 1-1 unless ones are trump, catch nothing, as no one can lead a
  blank or a one. A live domino that a higher one could pull out of the hand counts half unless another of its suit
  protects it ("keep two of something"). Over 4,000 hands against the old throws, the opponents set the bidder in 200
  hands the old throws didn't, and missed 23 that they set. _(John, 2026-12-14)_
  > "the value of domino is not how high it is it is how much what it could catch" · "you keep the double two because
  > it still has a chance to catch something where the double six has no value at that point" · "the goal is usually
  > to try to make sure that you keep two of something that could set something"
- **R-091** In Texas Moon, a player against the bidder reads the bidder's hand: of the hands he could hold, the likely
  ones can make the bid he made and would rather lose the tile lying face up than any tile kept. Each of the bidder's
  tiles then counts toward a throw by its chance of being in his hand. On the same 4,000 hands as R-090: bids made
  2,815 (old throws), 2,638 (R-090), 2,590 (with the reading); against R-090, 69 more sets and 21 fewer.
  _(John, 2026-12-14)_
  > "you should definitely look at the discard based on what you think might be in his hand and the discard and figure
  > out if the discard is worse than what he kept and keep the ones that make the most logical sense"
- **R-092** In Texas Moon, a player against an open bid who can't win the trick tries each tile it could throw
  against the bidder's likely hands (R-091): the bidder leads in the order worst for it, and it follows as well as it
  can; it throws the tile that keeps the best chance of the tricks the set needs. On a tie, a dead tile that no lead
  can call for goes first. This keeps a protector's protector: the 3-1 takes the 1-1 so the 5-1 can take the 5-5 so
  the 5-4 survives to catch the 4-1. _(John's bug report, 2026-12-14)_
  > "Never throw the last protector of a catcher while a dead tile is still in hand"
- **R-093** When two or three throws are equally good, a Moon bot picks among them by a number drawn from the position
  rather than always the first in hand order, so it doesn't lean the same way every time. The engine never uses
  Math.random: the same position always gets the same pick. _(John, 2026-12-14)_
  > "if you have a 2 way split or a 3 way it should randomly pick an option" · "Ok random seed is fine."
- **R-094** A Texas Moon bidder with blanks trump plays the hand as at no trump, its doubles first, then walkers and
  offs, and never leads the 0-0 (in the Moon set, the only trump) while it can lead anything else: it keeps it to trump
  back into the lead after losing a trick. The trump choice plays each contract out, so it names blanks when this
  makes the bid more often. _(John, 2026-12-14)_
  > "If you make the 0-0 trump never play it first playing your doubles first otherwise there's no reason in making it
  > trump."
- **R-095** The game history saves each game as each round ends, marked unfinished until the game is over, and the
  game log download shows the bots' reasons and the deals of every finished round; only the round being played is
  kept out. The log is for checking the bots' logic round by round. _(John, 2026-12-14)_
  > "when I said don't lock it until the game is over, I meant round, that way no one could download the current round
  > and see what people have" · "The game log is not about the game. It's about a round to see the logic"
- **R-096** Texas Moon's set alert: the trick that sets the bidder stays on the table 1.5 seconds longer; once the tile
  that took it has landed, it grows and jiggles, and a label just above it says who is set, green when another player
  is set ("P2 is set!") and red when it is you ("You're set"). The host's bots wait as much longer after that trick.
  Only Texas Moon for now. _(John, 2026-12-14)_
  > "the domino that sets it in the middle kind of jiggles and expands as soon as it's played. And then words will show
  > up ... saying which player is set ... a one to two second little pause ... if it's opponent set, it's a good
  > thing. If it's you, then it's a bad thing."
- **R-097** A Tennessee 51 bidder leading with its last trump and no trump left out (John's off check, 2026-12-10: it keeps its last trump)
  gives up the lead with an off only when it can afford to lose that trick: in at least 75% of the deals it reads,
  the bid can still be made with that trick and its count gone to the other side. Otherwise it keeps the lead. John's
  own run of 1,846 such hands in the tester page: bids made 1,501 against 1,480 (60 made only with the rule, 39 only
  without), and about a point more a hand. _(John, 2026-12-14)_
  In Texas 42 too, on the deals its search reads (John: "Add it."): there it rarely changes the play, as the search
  already picks the lead that makes the bid most often; John's run of 248 such hands: 158 bids made against 157.
  > "he should only come back in if he can afford to lose that trick"
- **R-098** Bot characters: thirty in six tiers of five (Newcomers, Kitchen table, Club regulars, Seasoned, Sharks,
  Masters), each with nine skills from 1 to 10 in each game (bid, nerve, trump, memory, read, team, look, steady,
  special) that turn parts of the full bot down; The Professor is the full bot, unchanged, and plays any seat nobody
  picked a character for. Before a game, the leader taps an empty seat's bot to pick its character, online in the
  lobby and in single player on a table shown first (New Game on the home screen); the menu's New Game starts at once
  with the last game's bots. A room keeps its picks in its saved file. _(John, 2026-12-14 and 2026-12-15)_
  > "six categories and each category have five different players ... about 30 different characters"
  > "it'll take you to the same menu when starting a player game essentially it'll have the same setup and you can
  > click a bot and pick which AI personality you want to play against or be your partner"
- **R-099** A bot tournament that runs in the background of the app: Game Settings sets how hard it works (Off, Light:
  one thread resting as long as it plays, Medium: one thread, Full: a thread per spare core, at most four), and it
  plays only while no bot of this device's games, nor the Hint, is thinking: it pauses as soon as one starts, in
  single player and online. Mini games as on the tournament page: two characters, with steady partners in Texas 42 and
  each team three copies of its character in Tennessee 51 (four deals, sides swapped; a tie on marks is a draw), three
  in Texas Moon (two deals, every seat); the
  game furthest behind goes next, and close ratings meet most often. The Bot tournament screen shows each game's tiers,
  the leaderboard and each character's stats, copies the results and the log, and resets them. _(John, 2026-12-15)_
  > "in settings have it run games in the background when idle. And what is idle? Idle is anytime the AI isn't being
  > used ... as soon as you play. The AI needs to do calculations. Then it pauses."
  > "Have a setting that will let you select different options of how aggressive it searches."
  > "Tennessee 51 just do three copies of the same player ... three of the same versus three, that's probably the
  > best option" _(John, 2026-12-20)_
  The Bot tournament screen switches each game on or off, so it can play only some of them; the last one on stays on.
  > "choose which ones I want to run and exclude certain ones ... I could skip those and just do tn 51"
  > _(John, 2026-12-20)_
  Reset asks which games to start again and keeps the others; the leaderboard sorts by all games or by one game.
  > "When I click reset, give me an option to reset just one of the games or have a check box where I can select the
  > games I want to reset and preserve another one. Also in the leaderboard, I want to be able to sort it by game"
  > _(John, 2026-12-20)_
  Every mini game is kept on the device in full, a line per hand: the deal, every bid, the contract and every play,
  each bid and play with the bot's reason in one character. Save every game zips them into one text file whose guide
  explains every character, with a hand decoded step by step, and hands it to the Share sheet.
  > "Invent a compact way that you could list what each player was dealt, and showing who won the lead and each trick"
  > "Could you also add the bots decisions why they chose that decision?" "Let's go simpler 85 characters make sure
  > you have an explanation in the text and export as a zip file ... make sure you're exporting it to the share sheet"
  > _(John, 2026-12-20)_
  Watch games: every kept hand, filtered by game, character, outcome, contract and the characters' own touches, opens
  face up and steps through the deal, every bid, the trump and every play with the bot's reason, from any seat.
  > "add a face up replay button that allows you to watch any game with all dominoes face up and view from any
  > perspective. And filter games by details. You will see bidding, trump pick and playing" _(John, 2026-12-20)_
  The tournament can run a second test, offense against defense: every seat one of two characters (or one against
  itself), one side bidding as it would and the other never bidding; each deal played again with the roles and cards
  swapped; in Texas Moon one seat or two on offense. Every pair meets equally. Its standings (bid rate, made, sets on
  defense, against itself) are kept apart from the ratings.
  > "one team never bids and the other team only bids when they normally would ... this will be offensive versus
  > defensive data ... you pick your game and then you pick what you're testing" _(John, 2026-12-20)_
- **R-080** A study page for Tennessee 51 bots that runs on a phone (`study.html`, not linked from the game): every trump
  holding, with a covered off or with doubles only, played many times at all points to measure trump control and
  overall control. Games per hand can be raised (50, then 500, then 2,000) and only the new games are played; the hands
  are cut into sections shared between phones (odd and even, or fours in turn); each phone shares a results file, and
  loading any results file marks that work done. _(John, 2026-12-09)_
  > "do the same thing that we did for 84 where you have whatever combinations of Trump's that are possible and then
  > doubles and a covered off ... split it up into sections ... one phone does all the odd numbers of the other ones do
  > even" — "they could report back what has been done and then you could update the completed versions ... I start
  > out with only 50 games each just to get a general idea and then I go up to save 500 and then I go up to 2000"
  > "when you win or lose, it doesn't switch to the win or lose [song] ... make sure that when you start a new game,
  > the winning or losing song fades out and fades in the regular game song" — "the regular song needs to fade out to
  > silence and then the losing song start, no Crossfade ... then there will be a slight pause before the new song"
- **R-071** Once a game is over, its game log (R-067) also lists every hand's deal, plain to read, for reviewing the
  play for errors; never while the game is played, which would show the other hands. _(John, 2026-12-07)_

  > "game log doesnt log the deal(this should only be logged after game is over to avoid peaking. This is important
  > for reviewing for errors."

- **R-100** A seventh tier under the Newcomers, the Learners: five characters who bid only a plainly strong hand, about
  one hand in ten, and play much as the Newcomers do. And every bot bids up to its own number: when the bidding is
  already past it, it passes, and goes over only now and then, more often the higher its Nerve (the risk-taker scale:
  one time in six at Nerve 5). Weak bots had always jumped to the next bid, so even the Newcomers bid 6 and 7 in Texas
  Moon all the time. _(John, 2026-12-15)_

  > "we don't want a beginner that's like a rogue bidder ... one out of six times it would go higher, and the rest of
  > the time it would pass"

- **R-101** Your own rating in each game, on the same scale as the characters', from every game you finish, single
  player and online, against the ratings at the table (a bot by its character's, a person at the start, 1500); you
  show on the tournament's leaderboard ranked among the characters. _(John, 2026-12-15)_

  > "Yes I think you should get her rating"

- **R-102** The bots' names in the game: the score boxes and tags show each bot's character name, cut short when it
  doesn't fit, at the least its initials, and every message uses the full name, never "P2". _(John, 2026-12-15)_

  > "It should have their name or a truncated version of their name if it's not going to fit. At minimum have their
  > initials and when it refers to them in the game, it should put in their actual name."

- **R-103** A tournament you play in, from Tournament on the home screen. You pick the game, the starting lineup
  (4 to 16 teams; 6 to 18 Texas Moon players, in threes), the marks to win each match, the opponents (beginners,
  mixed or experts) and, in Texas 42 and Tennessee 51, your bot partners. Texas 42 and Tennessee 51 are a knockout
  bracket seeded by rating, the top seeds passing round one when the lineup isn't a power of two. Texas Moon is
  three to a table: first a set rotation of three games, everyone meeting as many others as it can, standing by
  games won, then rounds won by making your own bid, then points; then the top players play knockout tables of three,
  the winner of each moving on, to a final table. Your tables are real games; the bots' play out on their own. The
  bracket shows every round, the winners bold and those out greyed, your team marked all the way. _(John,
  2026-12-15)_
  > "it would be nice to have a way that you could play a tournament like a regular style tournament"
  > "It should be an organized rotation. Like a predetermined list of who plays who"
  > "Make sure the bots don't play their tournament hand until you finish your game." (2026-12-15: the bots'
  > tables of a round wait until your table of that round is played; once you're out they all play on.)
- **R-104** The tournament screen in John's look: a gold-framed navy stage, the game's name in shiny gold, a red
  TOURNAMENT plaque, a red banner with your next match, glossy blue tables with gold edges and gold lines, and raised
  Play, Give up and Close buttons. "Think of it as a whole tournament is an area where all the text fits … it's
  unchangeable and you can zoom in and zoom out": every round to the Final laid out once at one size, names whole,
  dragged and pinched. A round's end: "after it highlights all of them then you can animate the arrows": the winners
  turn gold together with a little hello, the losers grey out, then the lines light at once, then the names land.
  The camera: "when you start out, it should be a wide angle show you the whole tree and then it should zoom in on
  the relevant section with you in it … when something is happening, it zooms in and focuses on what is necessary";
  dragging or pinching takes over until the next thing happens. _(John, 2026-12-15)_
- **R-105** The tournament's results: "a large pop up … with name plaques for winners", his picture copied: the
  game's name, TOURNAMENT, a "Tournament results" ribbon, a podium of gold steps with gold, silver and bronze
  trophies and plaques. Only the final stands on it, "whoever was in the very final, two teams or three
  individuals", and it shows when the tournament ends whether or not you got that far ("you should always be able to
  see the final"). Only the trophies move, "more epic animation instead of bouncy fun": each comes down out of its
  spotlight onto its step, 1st last with a burst of light. A Results button opens it again. _(John, 2026-12-15)_

- **R-106** Try a trump before it is named: from the deal until trump is named, in every game, a quick tap on one of
  your tiles sorts your hand as if a trump were named, to practise reading the hand. A non-double tries its high end,
  then its low end, then no trumps; a double tries its number, then doubles, then no trumps; the fourth tap goes back
  to the start. A tap on a tile not marked as the trump tried starts its cycle afresh; on one marked, it goes on to
  the next in that tile's cycle. Under a tried trump the trumps lie first, marked as trumps are, the trump number on
  top, then your other doubles, then the rest; under no trumps nothing is marked, the doubles first, then the rest.
  The tiles glide to their places. A long press and drag still moves a tile; once trump is named the hand sorts as
  before and the trial is dropped. _(John, 2026-12-15)_
  > "if you just tap on it, this is the behavior it will have. When it organizes your dominoes, it should start with
  > Trumps like it does, making the Trump on top like it does, then it should be all of your doubles, and then your
  > non-doubles on the right. As soon as it deals, after the deal and before the game starts, if you click on a
  > domino, whatever the high number is on that, it will organize your dominoes as if that is the Trump."
  > "If a domino has two numbers on it and it is currently a Trump and you click on that it'll make the opposite
  > number as the presumed Trump. If you click on a double it'll make that number the presumed Trump. If you click on
  > it again, it will presume that doubles is Trumps. If you click it a third time it presumes no Trumps and it
  > unhighlights everything and organizes them doubles first and then non-doubles."
  > "Yes the fourth tap goes back to the beginning."
  > "If you tap an unhighlighted domino it cycles from the start; if it's already highlighted like it's a proposed
  > Trump then it will cycle to the next number."
- **R-107** A bold bot raises its bid only when the raise is logical, and only now and then: at most one step (2
  points, a trick in Texas Moon) past the full bot's own bid, only when the full bot's own numbers give the higher bid
  a fair chance (an even chance in Texas 42), and by chance, more often the higher its Nerve and the better its
  bidding, so the Newcomers almost never do. Bold bots had always jumped above their own reckoning: a bot bid 34 in
  Texas 42 where its own reckoning said 30. _(John, 2026-12-15)_
  > "Bots should have a risk slider and that would be how often they would go against their risk to bid on a lower
  > hand. I don't want any of them to be overbidders all the time, especially not in training or beginners."
  > "A logical raise is fine and an illogical raise is not. Just limit how bold bold can be."

- **R-108** Naming trump asks for Confirm: "when you click it, it selects, highlights and you have to confirm it. If
  you have a proposed Trump and it's still in your hand, this Trump will automatically be selected and you just hit
  confirm; if you tap the dominoes in your hand proposing a different Trump, it will highlight that Trump on the menu
  also. So there's two ways to select the Trump … You always have to hit confirm." And trying trumps (R-106): a tile
  shows both its trumps before no trumps, "you click the double six for sixes, and then you click the double six again
  for doubles. If you click one of the other doubles … it should switch to the alternate." _(John, 2026-12-16)_
- **R-109** The weaker bots bid on a hand's look only with an even chance by the full bot's own reckoning, a risky bid
  now and then by Nerve; the bold ones open on a near hand only now and then, with an even chance (John's bot
  tournament: Hank Jr. bid 1028 times in Texas 42 and made 39%). "I don't want any of them to be overbidders all the
  time especially not in training or beginners." _(John, 2026-12-16)_
## Josh's feedback, in order

Every message the requirements above were built from, word for word.

- **F-001** (2026-11-28 20:03) "especially fix the multiplayer which is broken"
- **F-002** (2026-11-28 20:54) "we are fixing multiplayer, we are changing how it will be served (your thin client etc. and everything you called out in the server-client plan is good)"
- **F-003** (2026-11-28 20:54) "hosting on mini on joshparrott.com for now as one of my apps."
- **F-004** (2026-11-28 20:54) "yes private join codes"
- **F-005** (2026-11-28 20:54) "we are fixing the game, you are free to make any changes needed."
- **F-006** (2026-11-28 22:07) "My main priority is Texas 42 being setup with a proper server/client architecture, proper code model done correctly, and working without bugs."
- **F-007** (2026-11-28 22:07) "I don't want wackamole on the bugs, the original codebase may be badly done and rebuilding from scratch will be trivial. Don't be afraid to redo it properly"
- **F-008** (2026-11-29 10:26) "let's keep our screens for now and we will return to them afterwards"
- **F-009** (2026-11-29 11:17) "here are some other problems: 1. bones renders under the dominos 2. on desktop the dominoes render in the wrong orientation 3. on desktop the name tags are too long for left/right players 4. on mobile the name tags are too wide for top/bottom players 5. on desktop the trump icon in top left is too small"
- **F-010** (2026-11-29 12:04) "Yes mark it down as needing fixing"
- **F-011** (2026-11-29 12:04) "Trump is still not large enough. Model after John's game"
- **F-012** (2026-11-29 12:04) "Use his round end pop up layout, but use our text size"
- **F-013** (2026-11-29 12:04) "Sounds need to be timed exactly and we will need to devise a system for this"
- **F-014** (2026-11-29 12:04) "Menu and bones pop ups (and any like them) need close on click outside (this needs a proper object model and not just one offs"
- **F-015** (2026-11-29 12:04) "Sometimes screen orientation change doesn't load the new properly (do not wackamole this, correct design only)"
- **F-016** (2026-11-29 12:04) "Landscape view puts the dominoes horizontal in the right panel (intentional? Prefer the regular orientation unless it causes layout problems)"
- **F-017** (2026-11-29 12:04) "Bones drop down does not have good visibility"
- **F-018** (2026-11-29 12:14) "Domino picker we will implement"
- **F-019** (2026-11-29 12:14) "Tn51 and moon will be implemented"
- **F-020** (2026-11-29 12:47) "Fix these feedbacks along with the ones I gave you. Don't do a full redesign, for now we will build on our own work. Don't do the other game modes yet."
- **F-021** (2026-11-29 13:03) "We make games John doesn't. Use your judgment for the game settings what belongs there and what doesn't"
- **F-022** (2026-11-29 13:03) "yeah, you can implement the domino picker right after: Use the themes from his repo."
- **F-023** (2026-11-29 13:29) "Document this design approach and when we are done at a later point, we can send it to Pallas. One correction though we will be handing over the project to John. We're not going to be running full palladium on this. He will manage the repo going forward. As to where it's being hosted that is not relevant right now so the handoff needs to be like a palladium light and also include project specific guidelines"
- **F-024** (2026-11-29 14:09) "alright yeah build it"
- **F-025** (2026-11-29 15:28) "There are layout problems. First two show clear violation of the save margin at the bottom. After changing layout to horizontal and back I get the issue in the third (cutting off at the top and bones button gone"
- **F-026** (2026-11-29 15:56) "This is not what I meant about the fomioes organization. The other way is better Thant this."
- **F-027** (2026-11-29 15:56) "Then bones should be much larger than this in horizontal view"
- **F-028** (2026-11-29 16:06) "Any way to get the top bar to match these gradients? ... Yeah let's try the fade"
- **F-029** (2026-11-29 17:28) "What's with the different shade of these two dominoes? ... Make it an option and only show stronger."
- **F-030** (2026-11-29 17:28) "Then implement the alternate domino looks. Then after that tack tn and moon"
- **F-031** (2026-11-29 17:46) "I don't know anything about Texas Moon or Tennessee 51 so you just handle it"
- **F-032** (2026-11-29 18:15) "Also, as a framework for how dominoes go front table to the log (or whatever we call it), have the domines leav toward the player that one the trick, then drop in place from top. Don't one off this. Make it a function/framework that's reusable"
- **F-033** (2026-11-30 07:04) "This is a problem with tn51 pop up"
- **F-034** (2026-11-30 08:12) "On 42 the bids should be in the slots the dominoes fit during play. Also the winning bid should stay in that cutout during play (and the cutouts should stay). Same design for the other games"
- **F-035** (2026-11-30 08:12) "Confirm ending games in the middle doesn't leave stray bot processes. Including if I host a multiplayer game and I'm the last person to leave."
- **F-036** (2026-11-30 08:12) "Move all the game start settings into a game settings button instead of showing it by default"
- **F-037** (2026-11-30 13:59) "Pop up draws on menu for new game and game settings need swipe down close control (it should move with finger, not instant snapping)"
- **F-038** (2026-11-30 13:59) "Nello only shows up when bid slider is on 42 (should always be available if enabled in game settings"
- **F-039** (2026-11-30 13:59) "When trick goes toward the winner of the trick, it should too the trick all the way to the winner, pause then go into place (account for how long to pause based on fast/normal mode as well)"
- **F-040** (2026-11-30 13:59) "When going nil (nelo) you can go doubles catch doubles (doubles are their own suit) or regular (the way nelo works in 42 now). Implement this (along with bots understanding how to play the new way). This change should be done after each of the other changes. Run telemetry after everything but doubles catch doubles feature, document it, then continue with that feature. I don't know how to play Texas moon or tn51, so if doubles catch doubles naturally fits there feel free to implement it. After winning the bid is when you declare doubles catch doubles, and the table gets to know at that point"
- **F-041** (2026-11-30 14:07) "Don't add a nello on/off setting. There is a setting that says nello only when bidding, which is what i was referring to by settings"
- **F-042** (2026-11-30 17:52) "sometimes there is this line across the domineos on desktop"
- **F-043** (2026-11-30 17:52) "desktop bones is too big. also too big on horizontal (porbably needs to just be 75% its current size)"
- **F-044** (2026-11-30 17:52) "playing nel-o has an initial screen that says "choose trump" with a button that says Nel-O. clicking that takes me to the doubles question. the choose trump and nelo button make no sense"
- **F-045** (2026-11-30 17:52) "the pour dominoes sound effect that happens when the dominoes go to their log area is way off (like maybe 400-500 ms late)."
- **F-046** (2026-11-30 21:57) "1 I played them and they seem fine."
- **F-047** (2026-11-30 21:57) "Yes coordinate with Pallas. I want you to make a fork of the current repo for these changes (unsubscribing etc."
