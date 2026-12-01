# tx-dom: requirements

What the user wants, built from their feedback. Rebuilt by `palladium req` from
`.palladium/requirements.yaml`; don't edit it by hand. Full history: `palladium req show R-001`.

## Active (38)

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
  > "There are layout problems. First two show clear violation of the save margin at the bottom. After changing layout to horizontal and back I get the issue in the third (cutting off at the top and bones ..."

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

### Rules

- **R-031** The Nel-O button is offered at every bid on the slider, not only at 42, whenever the existing 'Nello only when bidding' setting is on; no new Nello on/off setting _(clarified 2026-11-30)_
  > "Don't add a nello on/off setting. There is a setting that says nello only when bidding, which is what i was referring to by settings"
- **R-033** Nello can be played doubles-catch-doubles (doubles are their own suit) or regular; the bidder declares it after winning the bid and the table is told then; bots play both ways; also in Moon/TN51 where it fits naturally; built last, after telemetry is run and documented
  > "When going nil (nelo) you can go doubles catch doubles (doubles are their own suit) or regular (the way nelo works in 42 now). Implement this (along with bots understanding how to play the new way). T..."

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
- **R-015** In landscape the right panel's trick history goes back to the earlier arrangement (tiles lying sideways, as before R-015's change); the upright arrangement is worse _(changed 2026-11-29)_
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
  > "Also, as a framework for how dominoes go front table to the log (or whatever we call it), have the domines leav toward the player that one the trick, then drop in place from top. Don't one off this. M..."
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
