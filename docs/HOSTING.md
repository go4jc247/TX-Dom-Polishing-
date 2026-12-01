# Hosting

Read this before any change to where or how the app runs. Where to host is John's decision; this page gives the
facts and the options. Prices and free-tier limits change: check the provider's current pages before recommending
one.

## Where it runs today

- **Live now:** https://tx42.joshparrott.com, run by Josh on his own machine during the rebuild, behind a Cloudflare
  Tunnel. Josh's site adds a gate in front of it that only lets in links carrying a join code (`?join=...`); that gate is
  part of Josh's site, not this repo. The app stays there until John moves it and Josh agrees to switch it off.
- **John's old setup (before the rebuild):** the page on GitHub Pages
  (https://go4jc247.github.io/TX-Dom-Polishing/), and online play through John's relay on Render,
  `wss://tn51-tx42-relay.onrender.com`. That relay only grouped phones into rooms and forwarded every message to every
  phone; one phone (the host) ran the game.

**The new app does not use the relay, and can't.** The new server runs the game itself: it deals, checks every move,
keeps each player's hand private and saves every room to disk so a restart resumes the games. Nothing in this repo
connects to the relay. Once the new server is hosted, the relay can be switched off; its Render service (or account)
can be reused to host the new server (option A).

## What the server needs

- One long-running Node 24+ process (`npm ci`, `npm run build`, `npm start`), always on while people play.
- WebSockets. The page talks to the server at `/ws` on the same address it was loaded from (`src/client/app.ts`), so
  the page and the server must be served together, from one address.
- HTTPS in front of it (phones need it for the installable app and the service worker).
- A writable folder that survives restarts and deploys, for the saved rooms (`TX_DOM_DATA`, default `data/`). Without
  one the app still works, but every restart or deploy ends the games in progress.
- Settings: `PORT`, `TX_DOM_DATA`, `TX_DOM_DIST` (see README). The listening address is fixed to 127.0.0.1 in
  `src/server/config.ts`.

### Tied to Josh's site (change these when it moves)

- **Offline start needs `?join=` today.** The service worker (`routeOf` in `src/client/web/offline.ts`) answers with
  the saved page only for a visit to `/` that carries a `?join=` code, because Josh's gate sends visitors to that
  address. On any other host the addresses have no code, so the page never opens offline and never opens instantly
  from the saved copy. When the app moves, change `routeOf` to treat every visit to `/` as the page, and update its
  tests in `test/unit/client/offline.test.ts`.
- Harmless elsewhere, no change needed: the manifest link's `crossorigin="use-credentials"` (`src/client/web/
  index.html`; the gate needed it), `/_join` passing straight to the network, and the version check that ignores the
  script Cloudflare adds to pages.

GitHub Pages alone can't host it: Pages serves files only, with no server and no `/ws`. A Pages copy would give
single player only.

## Options

### A. Render web service (John already has a Render account)

- Create a Web Service from the GitHub repo: build command `npm ci && npm run build`, start command `npm start`,
  Node 24. Render gives HTTPS and WebSockets, and sets `PORT` itself.
- **Two code changes first, plus the offline change above** (small, each with tests; plan them with John):
  1. **Listen on all addresses.** Render's proxy can only reach a server listening on `0.0.0.0`. Add a `HOST`
     setting to `loadConfig` in `src/server/config.ts` (default `127.0.0.1`, so other setups are unchanged), set
     `HOST=0.0.0.0` on Render, and add it to the README's settings table.
  2. **Know each player's address behind Render's proxy.** `clientAddress` in `src/server/server.ts` trusts only
     Cloudflare's `CF-Connecting-IP`, and only from a local tunnel. Behind Render every player would look like
     Render's proxy, so everyone would share one join limit (10 joins, then one every 6 s) and one message limit.
     Teach it to read the address Render passes on (`X-Forwarded-For`; check Render's docs for which entry to
     trust), switched on by a setting so other setups can't be spoofed.
- **Free instance:** sleeps after 15 minutes without visitors, and the next visit waits about a minute while it
  wakes. Its disk is wiped on every restart, deploy and sleep, so rooms in progress are lost; a monthly cap of free
  hours applies across the account. Fine for trying it out, not for game nights.
- **Paid instance:** no sleeping. Attach a persistent disk and set `TX_DOM_DATA` to a folder on it so rooms survive
  restarts and deploys. A service with a disk runs one instance and has a short gap on each deploy; both are fine
  here.

### B. Stay where it is

Josh's machine keeps running it at tx42.joshparrott.com. No changes are needed, but it depends on Josh's machine and
Josh's agreement, and deploying a new version means asking Josh.

### C. An always-on machine of John's (a home PC, mini PC or small VPS) with a Cloudflare Tunnel

This is how it runs today, so the server code works as it is (only the offline change above is needed, unless John
also puts a join-code gate in front): the tunnel reaches the server on 127.0.0.1 and passes each
player's address in `CF-Connecting-IP`. Needs a machine that stays on, Node 24, `cloudflared`, and a domain on
Cloudflare. Run `npm start` as a service that restarts on failure and at boot. The `data/` folder is on that
machine's disk, so rooms survive restarts.

### D. Other app hosts (Fly.io, Railway and similar)

The same as Render: the same code changes, plus a persistent volume for `TX_DOM_DATA`.

## Moving it

1. Deploy on the new host and open it: the page's `<meta name="tx42-version">` should match a local `npm run build`.
2. To keep games in progress, stop the old server and copy its `data/` folder to the new one before starting it.
3. Share the new address. Phones that installed the app from the old address keep that old copy; they need to open
   the new address (and install it again from there).
4. Ask Josh to switch off the old one, and switch off the relay on Render.

On any host other than Josh's there is no join-code gate in front: anyone with the address can open the app. Rooms
stay private by their join codes, and the server limits how fast anyone can try codes.
