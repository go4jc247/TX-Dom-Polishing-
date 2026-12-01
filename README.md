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
```

`npm run e2e` is a placeholder: there are no end-to-end tests yet (`test/e2e/` doesn't exist).

The pre-commit hook runs `npm run check`, and the GitHub workflow (`.github/workflows/check.yml`) runs it on every
push and pull request.

## Build

`npm run build` writes `dist/`: `index.html` with the script and styles inline and a version stamp made from its
contents, plus the images and sounds under `dist/assets/` with content-hashed names. Phones pick up a new build
through the service worker's version check.

## Deploy

Where it runs today, John's hosting options (including Render, where his old relay runs) and the code changes each
option needs are in `docs/HOSTING.md`. Read that first; this section is the generic part.

The server is one Node process that serves the built page and the game's WebSocket at `/ws`, and keeps every room in
a file on disk so a restart resumes the games.

On the server:

1. Node 24 or newer.
2. `npm ci` (the build needs the dev dependencies), then `npm run build`.
3. `npm start`, kept running by whatever the host uses for services (systemd, pm2, a container). It stops cleanly
   on SIGINT, SIGTERM and SIGHUP, writing every waiting room change first.

Settings, from the environment:

| Variable | Default | What it is |
|---|---|---|
| `PORT` | `8152` | The port it listens on |
| `TX_DOM_DATA` | `data` | The folder for saved rooms (relative to the working directory); must be writable and kept between restarts |
| `TX_DOM_DIST` | `dist` | The built client to serve |

Every other setting (rate limits, message sizes, room pacing) is fixed in `src/server/config.ts`.

The server listens on 127.0.0.1 only, so put a reverse proxy in front of it for the outside world: HTTPS, forwarding
both normal requests and the WebSocket upgrade on `/ws` to `127.0.0.1:<PORT>`. The server already sends
`Cache-Control: no-cache` for the page and a year's cache for the hashed assets; keep the proxy or CDN from
overriding that, or phones can pair a new page with old files.

## Where things are

- `ARCHITECTURE.md`: the module map (what each folder does and what it may import).
- `docs/RULES-T42.md`, `docs/RULES-TN51.md`, `docs/RULES-MOON.md`: the game rules.
- `docs/GUIDELINES.md`: decisions and UI rules for changes.
- `docs/HOSTING.md`: where it's hosted and the options for moving it.
- `REQUIREMENTS.md`: what was asked for during the rebuild, in the words used.
- `CLAUDE.md`: notes for Claude Code.
