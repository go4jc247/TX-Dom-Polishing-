# TX-Dom

Texas 42, Tennessee 51 and Texas Moon dominoes as a phone-first web app: play against bots on your own, or online
with friends in a private room. One rules engine (TypeScript) runs in the game server and in the page.

## Run it

Needs Node 24 or newer (`engines` in `package.json`).

```sh
npm install      # dependencies, and the git pre-commit hook
npm run build    # builds the client into dist/
npm start        # serves it at http://127.0.0.1:8152
```

Open http://127.0.0.1:8152 in a browser. Single player works without the server once the page has loaded (it is an
installable PWA); online rooms need the server.

## Test

```sh
npm test            # unit tests (node:test)
npm run test:stress # the long seeded runs (random games, bot games) at their full counts
npm run check       # type check, lint, project rules, format check and unit tests: what every commit must pass
node --test test/unit/client/sound.test.ts   # one test file
npm run e2e         # browser tests (about 4 min): two phones online in Tennessee 51 and Texas Moon, Texas 42 at six sizes
```

`npm run e2e` needs Playwright's Chromium once: `npx playwright install chromium`. It builds the client into a
temporary folder and starts its own server, so nothing else needs to be running. It isn't part of `npm run check`;
run it after a change to the screens, the layout or online play. A failing test saves screenshots in
`test-results/e2e/`.

The pre-commit hook runs `npm run check`, and the GitHub workflow (`.github/workflows/check.yml`) runs it on every
push and pull request.

## Build

`npm run build` writes `dist/`: `index.html` with the script and styles inline and a version stamp made from its
contents, plus the images and sounds under `dist/assets/` with content-hashed names. Phones pick up a new build
through the service worker's version check.

## Deploy

Where it runs today and John's old Render relay are in `docs/HOSTING.md`. This section is how to deploy it.

The server is one Node process. It serves the built page and the game's WebSocket at `/ws` from the same address,
and keeps every room in a file on disk so a restart resumes the games. Every option below needs:

- Node 24 (`engines` in `package.json`).
- The build: `npm ci --include=dev` (the build needs the dev dependencies), then `npm run build`.
- `npm start` kept running: restarted if it stops, and after a reboot or deploy.
- HTTPS in front (phones need it for the installable app), passing the WebSocket upgrade on `/ws` through.
- A folder for saved rooms that survives restarts (`TX_DOM_DATA`). Without one the app still works, but each restart
  or deploy ends the games in progress.

### Settings

From the environment. A value that isn't allowed stops the server at start-up with a message saying why.

| Variable | Default | What it is |
|---|---|---|
| `PORT` | `8152` | The port it listens on. |
| `HOST` | `127.0.0.1` | The IP address it listens on. `127.0.0.1` when a tunnel or proxy on the same machine reaches it; `0.0.0.0` on a hosting service (Render, Fly, Railway), whose proxy reaches it from outside. |
| `TX_DOM_CLIENT_ADDRESS` | `cloudflare-tunnel` | Where each player's address comes from. The server limits how fast one address can create and join rooms (10 tries, then one every 6 s), so it must see each player's own address, not the proxy's. `cloudflare-tunnel`: Cloudflare's `CF-Connecting-IP`, trusted only from `cloudflared` on the same machine. `x-forwarded-for`: the last `X-Forwarded-For` entry, the one the proxy in front added (a player can write the earlier entries, so those are ignored). `socket`: the connection's own address, when players reach the server directly. |
| `TX_DOM_DATA` | `data` | The folder for saved rooms (relative to the working folder). Must be writable and kept between restarts. |
| `TX_DOM_DIST` | `dist` | The built client to serve. |

Every other setting (rate limits, message sizes, room pacing) is fixed in `src/server/config.ts`.

### Option A: a hosting service like Render

John already has a Render account (his old relay runs there). Render builds from the GitHub repo and gives HTTPS and
WebSockets. Facts below are from Render's docs as of December 2026; check https://render.com/pricing for prices.

1. Push the repo to GitHub.
2. In the Render dashboard: **New** > **Web Service**, connect the GitHub repo and pick the branch.
3. Language **Node**. Build command `npm ci --include=dev && npm run build`. Start command `npm start`.
4. Instance type: **Free** to try it (see the limits below); a paid instance for real use.
5. Environment variables:
   - `NODE_VERSION` = `24` (without it Render takes the newest Node that `>=24` allows).
   - `HOST` = `0.0.0.0` (Render's proxy can only reach a server listening on `0.0.0.0`).
   - `TX_DOM_CLIENT_ADDRESS` = `x-forwarded-for`.
   - `TX_DOM_DATA` = `/var/data` (paid instance with a disk, next step).
   - Don't set `PORT`: Render sets it and the server reads it.
6. Paid instance only: add a persistent disk (**Advanced** > **Add Disk**, or the service's **Disks** page), mount
   path `/var/data`, 1 GB is plenty. Only files under the mount path survive a deploy or restart.
7. Create the service and wait for the deploy. Open `https://<service-name>.onrender.com`: the page's
   `<meta name="tx42-version">` should match a local `npm run build`. Start an online room from two phones.
8. Optional: a custom domain under the service's **Settings** > **Custom Domains**.

The Free instance is for trying it out, not for game nights: it sleeps after 15 minutes without traffic and the next
visit waits about a minute while it wakes; it can't have a disk, so its files (the saved rooms) are lost on every
restart, deploy and sleep, and Render may restart it at any time; the account gets 750 free instance hours a month. A
paid instance with a disk doesn't sleep and keeps the rooms. A service with a disk runs one instance and is briefly
down on each deploy; players reconnect and the rooms load back from the disk.

Render's docs don't say which `X-Forwarded-For` entry its proxy adds. If players joining at the same time get "too
many" refusals, the last entry is Render's own address rather than the player's; `clientIp` in
`src/server/server.ts` is where the address is read.

**Updating:** push to the branch Render deploys; it builds and deploys again by itself (Auto-Deploy).

### Option B: Cloudflare Tunnel on a Raspberry Pi or one of John's own machines

How it runs today on Josh's machine. The machine needs no open ports: `cloudflared` connects out to Cloudflare, and
Cloudflare serves the HTTPS address. The default settings are right for this option.

What it needs:

- A Raspberry Pi 4 or 5 with a 64-bit OS (Raspberry Pi OS 64-bit), or any PC that stays on.
- Node 24 (from nodejs.org, NodeSource or nvm; on a Pi, the Linux ARM64 build) and git.
- A Cloudflare account with a domain on it (the tunnel publishes a hostname on that domain).

Steps on Linux or a Pi:

1. Get the code and build it:
   ```sh
   git clone <repo-url> ~/tx-dom && cd ~/tx-dom
   npm ci --include=dev && npm run build
   ```
2. Run it as a service. Save as `/etc/systemd/system/tx-dom.service` (replace `pi` with the user that owns the folder,
   and the node path with what `which node` prints):
   ```ini
   [Unit]
   Description=TX-Dom game server
   After=network-online.target
   Wants=network-online.target

   [Service]
   User=pi
   WorkingDirectory=/home/pi/tx-dom
   ExecStart=/usr/bin/node src/server/main.ts
   Restart=always
   RestartSec=5

   [Install]
   WantedBy=multi-user.target
   ```
   Then `sudo systemctl daemon-reload && sudo systemctl enable --now tx-dom`. `systemctl status tx-dom` shows it
   running; `journalctl -u tx-dom -f` shows its log. Rooms are saved in `~/tx-dom/data`.
3. Make the tunnel. In the Cloudflare dashboard: **Networking** > **Tunnels** > **Create a tunnel**, name it, pick
   the machine's system and run the install command it shows on the machine (it installs `cloudflared` as a service
   that starts at boot). Then on the tunnel's **Routes** tab: **Add route** > **Published application**, a subdomain
   and your domain, and Service URL `http://127.0.0.1:8152`. Write `127.0.0.1`, not `localhost`: `localhost` can
   mean the IPv6 address, where the server isn't listening.
4. Open `https://<subdomain>.<domain>` and start an online room from two phones.

On Windows: run `npm start` in the project folder at startup with a Task Scheduler task (run whether logged on or
not, restart on failure) or a service wrapper such as NSSM; the dashboard's Windows install command makes
`cloudflared` a service.

**Updating:** on the machine, `git pull && npm ci --include=dev && npm run build && sudo systemctl restart tx-dom`.

### Option C: any server with a reverse proxy (a VPS and the like)

Run it as in option B (a systemd service), with a reverse proxy such as Caddy or nginx in front on the same machine:

- HTTPS for the domain, forwarding to `http://127.0.0.1:8152`, including the WebSocket upgrade on `/ws` (Caddy's
  `reverse_proxy` does this by itself; nginx needs `proxy_http_version 1.1` and the `Upgrade` and `Connection`
  headers).
- The proxy adds the player's address to `X-Forwarded-For` (nginx: `proxy_set_header X-Forwarded-For
  $proxy_add_x_forwarded_for`), and the server has `TX_DOM_CLIENT_ADDRESS=x-forwarded-for`.
- Keep `HOST=127.0.0.1` so only the proxy can reach the server: anyone reaching it directly could write their own
  `X-Forwarded-For`.

### Notes for every option

- The server sends `Cache-Control: no-cache` for the page and a year's cache for the hashed assets. Keep a proxy or
  CDN from overriding that, or phones can pair a new page with old files.
- It stops cleanly on SIGINT, SIGTERM and SIGHUP, writing every waiting room change first; a restart loads the
  rooms back, and players get a grace period to reconnect. To move hosts without ending games, stop the old server
  and copy its `TX_DOM_DATA` folder to the new one before starting it.
- Off Josh's site there is no join-code gate in front: anyone with the address can open the app. Rooms stay private
  by their join codes, and the server limits how fast anyone can try codes.

## Where things are

- `ARCHITECTURE.md`: the module map (what each folder does and what it may import).
- `docs/RULES-T42.md`, `docs/RULES-TN51.md`, `docs/RULES-MOON.md`: the game rules.
- `docs/GUIDELINES.md`: decisions and UI rules for changes.
- `docs/HOSTING.md`: where it's hosted today, John's old relay, and moving it to a new host.
- `REQUIREMENTS.md`: what was asked for during the rebuild, in the words used.
- `CLAUDE.md`: notes for Claude Code.
