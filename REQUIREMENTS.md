# tx-dom: requirements

What the user wants, built from their feedback. Rebuilt by `palladium req` from
`.palladium/requirements.yaml`; don't edit it by hand. Full history: `palladium req show R-001`.

## Active (5)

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
