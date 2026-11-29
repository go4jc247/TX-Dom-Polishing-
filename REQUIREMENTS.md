# tx-dom: requirements

What the user wants, built from their feedback. Rebuilt by `palladium req` from
`.palladium/requirements.yaml`; don't edit it by hand. Full history: `palladium req show R-001`.

## Active (9)

### Architecture

- **R-006** Texas 42 comes first: a proper server/client architecture, a properly designed code model, and no bugs
  > "My main priority is Texas 42 being setup with a proper server/client architecture, proper code model done correctly, and working without bugs."
- **R-007** Rebuild properly instead of patching bugs one at a time; rewriting from scratch is allowed
  > "I don't want wackamole on the bugs, the original codebase may be badly done and rebuilding from scratch will be trivial. Don't be afraid to redo it properly"

### Hosting

- **R-003** The multiplayer server is hosted on MINI as one of Josh's joshparrott.com apps.
  > "hosting on mini on joshparrott.com for now as one of my apps."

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

### Ui

- **R-008** Keep the current new screens for now: finish and test the back end and multiplayer first, then redo the front end to match the brother's look (his live site as the spec), on top of GameClient
  > "let's keep our screens for now and we will return to them afterwards"
- **R-009** The current screens work on desktop and phone until the redesign: BONES drawer draws above the tiles, tiles lie in the right orientation on desktop, name tags fit their seat (not stretched across the side or top/bottom), the trump marker is readable on desktop
  > "here are some other problems: 1. bones renders under the dominos 2. on desktop the dominoes render in the wrong orientation 3. on desktop the name tags are too long for left/right players 4. on mobile..."
