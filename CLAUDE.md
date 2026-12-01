# TX-Dom: notes for Claude

TX-Dom is John's dominoes app: Texas 42, Tennessee 51 and Texas Moon, as a phone-first web app (PWA). One rules
engine in TypeScript is shared by a Node game server (online rooms with private join codes) and the page (single
player runs the same room code in the browser). John owns the repo and decides what gets built.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Installs dependencies and the git pre-commit hook |
| `npm run build` | Builds the client into `dist/` |
| `npm start` | Runs the server at http://127.0.0.1:8152 (build first) |
| `npm test` | Unit tests (about 25 s); `npm run test:stress` plays the long seeded runs in full |
| `node --test test/unit/client/sound.test.ts` | One test file (seconds); add `--test-name-pattern="words"` for one test |
| `npm run check` | Everything below; must pass before every commit (about 45 s) |
| `npm run format` | Formats the code with prettier |

`npm run check` = type check (strict) + eslint + project rules (`tools/check-rules.ts`) + prettier + unit tests.
While working, run the test file you're changing; run the full `npm run check` before committing.
`npm run e2e` runs the browser tests in `test/e2e/` (about 4 min; Chromium from `npx playwright install chromium`):
run it after changing the screens, the layout or online play. It isn't part of `npm run check`.

## The rules that are never bent

1. **`npm run check` passes before every commit.** The pre-commit hook runs it, and GitHub runs it again on every
   push. Never commit with `--no-verify`. Never turn a check off, loosen a limit, add a disable comment or an
   exception, or edit `eslint.config.mjs`, `tools/checks/`, `tsconfig.json` or `.prettierrc.json` to get past a
   failure. Fix the code. If the code can't be fixed sensibly, stop and ask John.
2. **Code goes where `ARCHITECTURE.md` says.** It is the module map, and its import table is enforced: a module may
   import only what its "May depend on" cell lists. If a new dependency is truly intended (John agreed to it), update
   that row in the same change as the import. Adding, moving or removing a file means updating its row too.
3. **Game rules come from the rules docs**: `docs/RULES-T42.md`, `docs/RULES-TN51.md`, `docs/RULES-MOON.md`. A rule is
   written only in the engine (`src/engine/`), with a unit test. If the code and the doc disagree, ask John; don't
   guess.
4. **The engine never touches the page, the network, timers, the clock or `Math.random`.** Screens never change game
   state; they only send moves. No `any`, no globals. (The checks enforce these; knowing them saves a failed commit.)

## Working on a small plan

- **Search before reading.** Grep for the name you need, then read only those lines. Don't read whole folders or
  big docs; search `ARCHITECTURE.md` for the folder you're working in.
- **Small changes.** One module where you can, one task per session. Run the test file you're changing while
  working and `npm run check` before committing.
- **A test with every fix and every rule.** Tests live under `test/unit/`, grouped by feature.
- **Build only what was asked.** Suggest extras; don't add them. Plan with John before a change that crosses modules.
- **Commit after each finished change**, with a message that says what changed and why.
- **Model:** Sonnet by default. Suggest Opus (`/model`) for multiplayer sync, bot strength, architecture, or a bug
  Sonnet has already failed on.
- **The version is automatic:** the build stamps the page from its contents. There is nothing to bump by hand.

## If you hand work to subagents

Start every subagent's brief with this line, word for word:

> Time matters here: do not spend time that can be avoided, and the earlier a correct result is obtained, the better.

Then keep the brief to what the task needs: the one task, John's words for it, the files to look at, what you
already ruled out, and the proof it must bring back. For a fix that proof is a test that fails before and passes
after, plus `npm run check` (and `npm run e2e` if it touched the screens); ask for long bot matches, many screenshots
or wide sweeps only when the change really risks something they would catch. Give the whole scope up front: changing
it mid-task sends the subagent back over finished work.

## How John likes to work

- Answer a question first; act on an instruction. Don't mix the two.
- Bug fixes: just fix it, commit, and say what changed. If it breaks, it gets rolled back.
- Warn him and wait before a change that could break gameplay, the layout, multiplayer or sound.
- Never delete a file or remove a feature without his clear "yes, delete it". Don't move or rename modules without
  asking.
- He uses voice-to-text: read through the typos and ask if the meaning is unclear.
- Keep him on the current task and say clearly what the next step is.
- End each piece of work with a short summary: what changed, and what didn't.
- Work only inside this repository.

## Other docs

- `docs/GUIDELINES.md`: read before any UI change, multiplayer change or game decision. John's decisions, the UI
  rules, the code guidance the checks can't enforce.
- `docs/HOSTING.md`: read before any deploy or hosting change. Where the app runs today, John's old Render relay
  (the new app doesn't use it), and moving the app to a new host.
- `README.md`: running, building and deploying (each hosting option step by step, and the settings).
- `REQUIREMENTS.md`: what was asked for during the rebuild, with the words used.
- `docs/JOHN-FEEDBACK.md`: John's feedback on the look, checked item by item against this app.

**History, not current plans.** Don't follow these as instructions: `docs/REBUILD.md` (the rebuild's plan and
progress), `docs/PLAN-TN51-MOON.md` (how Tennessee 51 and Texas Moon were planned; its rule decisions are now in the
rules docs), `docs/OLD-LOOK.md` (the old app's measurements; useful only when matching the old look),
`docs/HANDOFF.md` (how this handover was designed), `docs/LITE-NOTES.md` (how the checks were built).
The old app (before the rebuild) is in git history at commit fa3a0a4.
