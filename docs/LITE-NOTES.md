# Palladium Lite: notes for Pallas

The handoff fork's worked example of a "Lite" setup (R-020, docs/HANDOFF.md), built by hand so Pallas can generalise
it. Source of every copied config: Palladium's clone at release **1.16**, commit **bb7d120**. Paths below are in that
clone.

## Step a: the rails

### Files added or copied

| File in the fork | Source in Palladium (1.16, bb7d120) | What changed from the source, and why |
|---|---|---|
| `eslint.config.mjs` | `technologies/eslint/config/eslint.config.mjs` | The adapter's environment variables are gone: the rules Palladium turns on for this project (CONV-003, STATIC-002 to STATIC-007, JS-001, JS-002, TS-002 to TS-005) are written in, with the limits from `frameworks/coding/static-checks/system.md` (50 lines, cognitive 15, depth 4, cyclomatic 10, 5 params; the same as the config's fallbacks). Plugins are bare imports from the project's own `node_modules` (no `PALLADIUM_NODE_MODULES` / `createRequire`). Dropped: the Claude Code mod section (CMOD-008, CMOD-009: the project has no mod), the per-file classic-script mode for `.js` (the adapter's choice; the project is `"type": "module"` and has no `.js` files), JSX parsing (no `.jsx` / `.tsx` files). Added: global ignores for what `.gitignore` ignores (`dist/`, `data/`, `test-results/`, `.claude/worktrees/`), which Palladium's file list left out by itself. Kept: every rule at `error`, `reportUnusedDisableDirectives: "off"` (the no-disable rule comes as its own check in step b). |
| `.prettierrc.json` | `technologies/prettier/config/prettierrc.json` | None (printWidth 120, double quotes, semicolons, trailing commas, `endOfLine: auto`). |
| `tsconfig.json` (existing) | compared with `technologies/tsc/technology.md` and `run/typecheck.mjs` | `skipLibCheck` turned from `true` to `false`: Palladium forces it off. The project still passes, and the check costs about 0.2 s more. Already the same: `strict` (plus `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and others Palladium doesn't ask for), `noEmit`. Gaps left: Palladium checks without the project's `node_modules` (so `@types/*` don't load and package types are `any`); the fork checks with them, which is stricter, and is what a normal `tsc` does. Palladium also sets `ignoreDeprecations: "6.0"`; the fork uses no deprecated option, so it isn't needed. |
| `package.json` (existing) | `package.json` (Palladium's toolchain) | devDependencies at Palladium's exact versions: `eslint` 10.15.0, `eslint-plugin-sonarjs` 4.2.2, `typescript-eslint` 8.74.0, `prettier` 3.10.1, and `typescript` **6.0.3, down from the fork's ^7.0.2** (see below). `@eslint/js` (in Palladium's list) is left out: the config doesn't import it. Scripts added: `lint`, `format`, `format:check`, `check`, `prepare`. |
| `tools/git-hooks.ts` + `test/unit/tools/git-hooks.test.ts` | new | The `prepare` script. In a git checkout whose top folder is the project, with no hooks of its own, it sets `core.hooksPath` to `.githooks`. Outside git, with no git installed, or with the project inside another repository it does nothing; when the checkout already has a pre-commit hook or another `core.hooksPath`, it leaves them alone and prints how to call `.githooks/pre-commit` from them (as `palladium hooks` does). Node, so it works the same on Windows, macOS and Linux. |
| `.githooks/pre-commit` | new | `exec npm run check`. Tracked with mode 755 so git runs it on macOS and Linux. |
| `.gitattributes` | new | `.githooks/* text eol=lf`: on a Windows checkout with `core.autocrlf` the hook would get CRLF endings, and sh would then look for a script named `check\r`. The hook's unit test fails on a CRLF hook. |
| `.github/workflows/check.yml` | new | On every push and pull request: checkout, `setup-node` with `node-version-file: package.json` (reads `engines.node`, `>=24`), `npm ci`, `npm run check`. Not run here. |

### `npm run check`

`npm run typecheck && npm run lint && npm run format:check && npm test`: stops at the first failure.

- `typecheck`: `tsc --noEmit -p .` (unchanged).
- `lint`: `eslint .` with the config above.
- `format:check`: `prettier --check` on `**/*.{ts,mts,cts,js,mjs,cjs,css}`. Palladium's prettier covers JavaScript and
  TypeScript only; CSS is added because it already passes and nothing else formats it. Markdown, JSON and YAML are
  left out: 13 files would fail (the docs, `.palladium/` and `palladium.yaml`, which Palladium writes, and two
  replay fixtures under `test/unit/engine/replays/`), and Palladium doesn't format them either.
- `test`: the unit tests (unchanged; 689 tests).

The fork's code passed lint and format as it was: no code changes were needed.

Timings on MINI_IT13 (Windows 11, Node 24.19), two runs each:

| Step | Run 1 | Run 2 | Palladium's check, for comparison |
|---|---|---|---|
| typecheck | 3.2 s | 3.5 s | |
| lint | 11.6 s | 11.4 s | eslint ~34 s |
| format:check | 2.8 s | 2.4 s | |
| test | 26.1 s | 23.9 s | node-test ~57 s |
| **check (all)** | **42.5 s** | **41.8 s** | |

(The very first `eslint .` took 21.5 s: a cold disk cache.) `python -m palladium check` on the same tree takes about
90 s.

### The pre-commit hook

About 42 s per commit. That's slow for a person, acceptable for an agent (it fits inside a 2-minute tool timeout) and
keeps the rule simple: the commit runs exactly what CI runs. If it grows, the proposal is: the hook runs typecheck,
lint and prettier on the staged files only (a few seconds), and the full unit suite moves to CI and to `npm run check`
before a push. The hook checks the working tree, not the staged snapshot, so an unstaged fix can let a broken staged
file through; CI checks the committed tree and catches it.

While the fork is still subscribed to Palladium, this machine runs both hooks: Palladium's `.git/hooks/pre-commit`
(installed by `palladium hooks`, which VC-002 asks for) has `sh .githooks/pre-commit || exit 1` added before its own
line, and `prepare` leaves it alone (no `core.hooksPath`). After the unsubscribe step, delete `.git/hooks/pre-commit`
and `pre-push` and run `npm install`, which then sets `core.hooksPath`. A fresh clone (John's) gets `core.hooksPath`
straight away.

### For Josh or Pallas to decide

1. **TypeScript 6.0.3 instead of 7.** typescript-eslint 8.74.0 needs `typescript >=4.8.4 <6.1.0`, and TypeScript 7's
   npm package has no JavaScript compiler API (its main export is only `lib/version.cjs`), so the linter can't run on
   it. The fork now uses 6.0.3, the compiler Palladium already type-checks this project with; the code passes on both.
   The alternative is keeping TypeScript 7 for `tsc` under an npm alias next to 6.0.3 for the linter: two compilers
   for John's agents to keep straight, so not done.
2. **`eslint-plugin-sonarjs` 4.2.2** has a moderate `npm audit` advisory (its bundled `minimatch`, a denial of service
   on crafted glob patterns; dev-only, the patterns are the config's own). 4.2.3 fixes it. Kept at Palladium's version;
   Palladium's own toolchain carries the same advisory.
3. **Formatting beyond code** (Markdown, JSON): left out, as above. Turning it on means reformatting 13 files, some of
   them Palladium's own until the unsubscribe step.

## Step b: the rules as checks

### What `npm run check` runs now

`npm run typecheck && npm run lint && npm run rules && npm run format:check && npm test`: stops at the first failure.
`lint` is now `eslint . --max-warnings 0`, so a warning fails it too. `rules` is `node tools/check-rules.ts`.

| Rule (brief item) | Where | How it works |
|---|---|---|
| 1. Import boundaries | `tools/check-rules.ts`, `tools/checks/architecture.ts`, `boundaries.ts`, `imports.ts` | Reads the "## Modules" table of `ARCHITECTURE.md`, the one place the boundaries are written. A file belongs to the row with the longest path containing it. A module may import its own folder (with everything under it) and every backticked `src/...` or `tools/...` path in its "May depend on" cell: a folder with everything under it, or one file. Words in brackets are notes for people, not checked. "nothing" or "—" means only its own folder; "everything" (the tests) means no limit. Imports are read with the TypeScript parser (static, re-export, dynamic; type-only imports count too). It also fails on a file in no row, and on a path in the table that doesn't exist. Covers `src/` and `tools/`. |
| ARCH-002 (comes with 1) | `tools/checks/cycles.ts` | No import cycles: Palladium's import-cycles logic (Tarjan's strongly connected components; type-only imports don't count), on the same graph. |
| 2. Engine purity | `eslint.config.mjs`, block for `src/engine/**/*.ts` | `no-restricted-globals` (the page: `window`, `document`, `navigator`, `location`, storage, `self`; the network: `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`; timers: `setTimeout` and the rest, `requestAnimationFrame`, `queueMicrotask`; the clock: `Date`, `performance`; also `crypto`, `globalThis`, `process`, `Buffer`, `require`), `no-restricted-properties` (`Math.random`), and `@typescript-eslint/no-restricted-imports` (any import that isn't relative: no `node:*`, no package). `Date` used only as a type is allowed (it reads no clock). |
| 3. Screens never change game state | `eslint.config.mjs`, block for `src/client/screens/**/*.ts`, and the boundary table | A screen may not import `src/host/` (the room host is the only thing that applies a move); may import `src/client/state/` only as `import type` (never the reducer or the controller); may not import the engine's state changers (`apply`, `applyHost`, `newGame`, `applyMoon`, `applyMoonHost`, `newMoonGame`), nor reach them through the registry (`GAMES[id].apply`, `const { apply } = GAMES[id]`). The client state is already `readonly` throughout, so tsc stops a screen writing to it. In the table, `src/host/` moved from the screens row to the new `src/client/` row (only `app.ts` starts a room host). |
| 4. No `any` | eslint `@typescript-eslint/no-explicit-any` (step a) | Unchanged. |
| 4. No globals | eslint, every file | `no-global-assign`, and `no-restricted-syntax`: no exported `let` or `var` (a mutable value every importer shares), no `declare global`, no assignment to `globalThis.x`, `window.x` or `self.x`. Module-private state behind the module's own functions stays allowed (ARCH-004 allows it). |
| 4. No disable comments | `tools/checks/suppressions.ts` (in `rules`), and eslint `linterOptions.noInlineConfig: true` | The checker fails on `eslint-disable`, `prettier-ignore`, `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error` and `jscpd:ignore` in any `.ts`, `.mts`, `.cts`, `.js`, `.mjs`, `.cjs` or `.css` file under `src/`, `tools/`, `test/` and the top folder: Palladium's suppression-scan markers that apply to these languages. `noInlineConfig` makes ESLint ignore every inline config comment anyway (it then warns, which `--max-warnings 0` fails). |
| 5. Size and complexity | eslint (step a) plus `max-lines` | Step a had the per-function caps (STATIC-002 to STATIC-006) but **not file length**: added `max-lines` 500 with nothing skipped (Palladium's line-count counts newlines), on every code file including declaration files. The longest file today has 499 lines (`src/client/ui/layout/frame.ts`). |
| 6. Every source module has a test file | `tools/checks/test-files.ts`; **not in `npm run check`**: `npm run rules:test-files` | A module under `src/` counts as tested when a file under `test/unit/` (a test, or a helper the tests share) imports it. **The existing code fails it: 34 of 126 modules** (listed below), so per Josh's rule it is built and tested but not switched on, and nothing was baselined or exempted. |

Every message says what is wrong and what the rule is, in plain words, and what to do (fix the code; change
ARCHITECTURE.md only for a dependency John agreed to). The checkers have their own unit tests in
`test/unit/tools/checks/` and `test/unit/tools/check-rules.test.ts`.

**Which "test file" definition.** The repo's tests aren't one file per module: they are named by feature
(`test/unit/client/moon-ui.test.ts`, `test/unit/engine/t42/random-games.test.ts`), so a same-name rule
(`src/x/y.ts` to `test/unit/x/y.test.ts`) fails 60 of 126 modules. The import rule above is the honest version of
"has a test file" for this layout, and still fails 34. Modules with none today:

- `src/client/app.ts`, `src/client/main.ts` (wiring and the page's entry)
- `src/client/screens/`: `about-card`, `bones-view`, `burst-view`, `card`, `dom`, `game-screen`, `home`, `hud-view`,
  `lobby`, `menu-view`, `panel-view`, `picker-view`, `prefs`, `rules-card`, `settings-view`, `sheet-swipe`,
  `status-tint`, `texture-files`, `update-check` (19: the DOM layer; ARCHITECTURE.md's Playwright tests would cover
  them, but there is no `test/e2e/` in the repo, see below)
- `src/client/ui/layout/`: `cross`, `hex`, `moon` (tested only through `boards.ts` and `frame.ts`)
- `src/client/web/sw.ts`, `worker-link.ts` (the browser side of the service worker; `offline.ts` is tested)
- `src/engine/ai/nello.ts`, `ai/reading.ts`, `core/moves.ts`, `moon/widow.ts`, `t42/play.ts` (tested only through
  `game.ts`, `bot.ts` and the seeded random games)
- `src/host/presence.ts` (through `room.ts`), `src/server/main.ts`, `src/server/server.ts` (through `app.ts`)

### Changes to ARCHITECTURE.md (the boundary check reads it)

- The `src/client/screens/` row was wrapped onto two lines, which broke the Markdown table: joined.
- `src/client/app.ts` and `src/client/main.ts` were in no row (described inside the screens and web rows): a new
  `src/client/` row holds them, with `src/engine/` (types) and `src/host/` (single player). Its folders below are its
  parts, so `app.ts` may import them.
- The tools row said "—", but `calibrate-bots.ts` and `calibrate-moon.ts` import the engine and `onsets.ts` imports
  `src/client/screens/sound.ts`, as the row's own text describes: now listed. The row also names `check-rules.ts`.
- A paragraph under the table says how the check reads it.

No source file changed for this step: apart from the two map gaps above, the existing code passed every switched-on
rule as it was.

**Precision left on the table.** Folder entries cover everything under them, which is how the table is written
(`src/engine/` in the ui, screens and ai rows means the whole engine), but it makes some rows looser than their
bracketed notes: `src/engine/core/` lists `src/engine/` "(tiles, seats)", so the check would let core import a game's
folder. Writing file paths instead (`src/engine/tiles.ts`, `src/engine/seats.ts`) tightens a row with no change to the
checker. Not done here: it is a design call for Josh or John, not a transcription.

### Palladium's rules for this project, and how the fork enforces each

Frameworks in `palladium.yaml`: coding, requirements, testing (and core, always). Languages: TypeScript, and
JavaScript (`eslint.config.mjs`). Rule files: the clone at 1.16, bb7d120.

| Rule | How the fork enforces it | Why |
|---|---|---|
| ARCH-001 Module map kept current | `rules`: every file in a row, every path in the table exists, imports match the rows (`tools/check-rules.ts`) | The map is what the boundary check reads, so a stale map fails |
| ARCH-002 No circular imports | `rules` (`tools/checks/cycles.ts`) | Palladium's auto rule; same logic |
| ARCH-003 UI, logic and I/O separate | `rules` boundaries, plus the eslint engine and screens blocks | The table and the purity rules are this rule made concrete for tx-dom |
| ARCH-004 No shared mutable globals | eslint `no-restricted-syntax` (exported `let`, `declare global`, global-object writes), `no-global-assign` | Brief item 4 |
| CONV-001 Names say what things are | guidance only | Judgement; step c docs |
| CONV-002 Follow the language's conventions | guidance only | Judgement; the mechanical part is lint and format |
| CONV-003 No bug-prone patterns | eslint (step a, the CONV list) | Palladium's auto rule |
| CONV-004 Comments explain why | guidance only | Judgement |
| DUP-001 No copied blocks | **guidance only for now (open)** | Palladium's own dup-finder is Python, and Palladium dropped jscpd as untrusted; a Node duplicate finder is a step of its own. Decision for Josh or Pallas |
| DUP-002 Extract on the third copy | guidance only | Judgement |
| FMT-001 Formatted by the language's formatter | prettier `format:check` (step a) | Palladium's auto rule |
| OBJ-001 to OBJ-010 | dropped | Palladium's TypeScript technology doesn't map `coding/object-design` (it checks it for C# and Python only) |
| PLAN-001 to PLAN-005 | guidance only | How an agent works; step c's CLAUDE.md workflow (search first, place by the map, build only what's asked, plan big changes) |
| REV-001 Independent review at each checkpoint | dropped | HANDOFF: no review agents for John; `/code-review` by his choice |
| REV-002 No gaming the guardrails | guidance only, backed by the checks | "Never weaken a check; fix the code or ask John" goes in CLAUDE.md; disable comments fail the check |
| REV-003 Every push carries a review decision | dropped | Palladium's review gate |
| STATIC-001 Files stay small (500) | eslint `max-lines` 500 (added in step b) | Step a didn't cover file length |
| STATIC-002 to STATIC-006 | eslint (step a): 50 lines, cognitive 15, depth 4, cyclomatic 10, 5 params | Palladium's limits |
| STATIC-007 No dead code | eslint unused variables and private members (step a) | Palladium's auto rule |
| BRF-001, BRF-002 Briefing hooks, work from the briefing | dropped | No Palladium briefing for John |
| CFG-001 No secrets in code | guidance only | The game has no secrets (the server reads none); Palladium's secret-scan isn't ported. Could become a small checker if one ever appears |
| CFG-002 Configuration in one place | guidance only | Already true (`src/server/config.ts`); judgement |
| CTX-001 to CTX-006 | dropped | Palladium's context-saving rules for its own sessions; the short CLAUDE.md replaces them |
| EXC-001 Existing code may not get worse | dropped | No baseline: the check starts at zero |
| EXC-002 Code you touch gets better | guidance only | Judgement |
| EXC-003 Agents don't grant themselves exceptions | `rules` (suppression markers) and eslint `noInlineConfig`; there is no exceptions file | Brief item 4 |
| ESLINT-001 Don't silence ESLint | as EXC-003 | The config is the project's own now; "don't weaken it" goes in CLAUDE.md |
| MAN-001 to MAN-003 | dropped | Palladium's manifest and lock |
| TPL-001 Standard files | guidance only | README, ARCHITECTURE.md and CLAUDE.md exist; step c |
| TPL-002 Start from a template | dropped | Not a new project |
| VC-001 Commit after every change | guidance only | Workflow; CLAUDE.md |
| VC-002 Git hooks installed | `prepare` runs `tools/git-hooks.ts` (step a) | Installs `.githooks/pre-commit` |
| VC-003 Dependencies and generated files out of git | guidance only | `.gitignore` already covers `node_modules/`, `dist/` and `data/`; no check needed at this size |
| REQ-001 to REQ-006 | dropped | HANDOFF: no requirements log for John; his decisions go into docs/GUIDELINES.md (step c) |
| TEST-001 Tests pass | `npm test` in `check` | Palladium's auto rule |
| TEST-002 New logic comes with tests | partly: the test-file checker (built, not switched on: 34 modules fail) | See above; decision for Josh |
| TEST-003 Unit tests fast and self-contained | guidance only | Judgement (the suite runs in about 25 s) |
| E2E-001 to E2E-004 | guidance only | There is no `test/e2e/` in the repo (see below) |
| TS-001 Strict type check | `typecheck` (step a) | Palladium's auto rule |
| TS-002 No explicit any | eslint (step a) | Palladium's auto rule; brief item 4 |
| TS-003 No non-null assertions | eslint (step a) | Palladium's auto rule |
| TS-004, JS-001 No var | eslint `no-var` (step a) | Palladium's auto rule |
| TS-005, JS-002 Strict equality | eslint `eqeqeq` smart (step a) | Palladium's auto rule |
| JS-003 ES modules | guidance only, enforced in effect | `"type": "module"`, and the no-globals rules |
| JS-004 No large inline scripts | dropped | The only inline script is the build's bundle in `dist/index.html`, which is generated |

### tx-dom specifics a generic mode couldn't guess

- **What the engine may not touch.** The engine's folders come from the table, but the list (page, network, timers,
  clock, `Math.random`) is this project's, and it covers the bots in `src/engine/ai/` too.
- **What "change game state" means here.** The room host applies moves (`src/host/`); the engine's state changers are
  `apply`, `applyHost`, `newGame` and the Moon versions, also reachable through `GAMES[id]`; the client state is
  `readonly`. A generic mode can't know these names.
- **`app.ts` and `main.ts` sit in `src/client/` above the module folders**, and only `app.ts` may start a room host.
- **The test layout is by feature, not one file per module**, so "has a test file" had to mean "imported by a test".
- **Stale claim found.** ARCHITECTURE.md's `test/` row and the `e2e` script in `package.json` describe Playwright tests
  with four phones and bot-client tests against a real server, but there is no `test/e2e/` (it was never in git).
  The row wasn't changed (it isn't a boundary); step c or Josh should fix the text or bring the tests.

### Timings (MINI_IT13, Windows 11, Node 24.19)

| Step | Step a | Step b |
|---|---|---|
| typecheck | 3.2 / 3.5 s | 4.0 s |
| lint | 11.6 / 11.4 s | 14.3 s |
| rules | | 1.1 s |
| format:check | 2.8 / 2.4 s | 2.8 s |
| test | 26.1 / 23.9 s | 25.0 s (717 tests, 28 of them new) |
| **check (all)** | **42.5 / 41.8 s** | **44.1 / 43.6 s** |

`npm run rules:test-files` takes 1.4 s. The pre-commit hook now costs about 44 s; step a's proposal for a faster hook
still stands.

### For Josh or Pallas to decide

1. **The test-file rule** fails on 34 modules. Options: write real tests for them (the screens need a DOM or the
   missing Playwright suite), or define the rule differently. Until then it runs on its own and isn't in the check.
2. **DUP-001** has no checker in the fork.
3. **Tightening the boundary rows** to file paths where the brackets name files (core, tn51, moon, protocol, host).
4. The two **map additions** (the `src/client/` row; the tools row's dependencies) are transcriptions of what the map
   already said in words; confirm they are what you want.

## Step c: the owner docs

### Files written, and their sources

| File | Sources | What it holds |
|---|---|---|
| `CLAUDE.md` (new, 72 lines) | HANDOFF section 2; this file's rule table (REV-002, PLAN-001 to PLAN-005, VC-001); John's old CLAUDE.md (model preference, workflow preference, token-efficiency rules, rules 1, 4, 6, 7, 9, 10) | What the project is; the commands; four rules never bent (`npm run check` before every commit and no `--no-verify` or weakened check; the enforced map; rules from `docs/RULES-*.md`; engine and screens purity); small-plan habits; how John likes to work; which docs are current and which are history |
| `docs/GUIDELINES.md` (new, about 120 lines) | HANDOFF section 3; ARCHITECTURE's "Rules for this project"; REBUILD's Decisions; REVIEW's "rule choices to confirm"; REQUIREMENTS (R-002, R-004, R-012, R-013, R-014, R-018, R-021, R-026, R-028, R-030, R-031, R-033, R-036); JOHN-FEEDBACK's lessons; John's old CLAUDE.md (previews in view, his backlog); `admin\standards\ui.md` and `mobile-web.md` | Seven sections: how the game is built, game rule decisions, John's look and feel, UI quality rules (with the UI-/MW- ids the code's comments cite), the guidance-only rules from the table above, testing, his ideas for later |
| `README.md` (rewritten; was two lines) | `package.json`, `src/server/config.ts`, `main.ts`, `static-files.ts`, `tools/build.ts`, the workflow | Run, test, build, deploy: Node per `engines`, `npm ci`, `npm run build`, `npm start`; `PORT` (8152), `TX_DOM_DATA` (`data`), `TX_DOM_DIST` (`dist`); the server listens on 127.0.0.1 only, so a reverse proxy carries HTTPS and the `/ws` upgrade |

UI standards left out as not fitting a domino-games PWA: UI-004 to UI-006 (instruction text), UI-013 (text-size
setting), UI-035, UI-037, UI-039 (zoom, picture throw, picture grid), UI-053 (picture sharpness), UI-060 to UI-072
(reading text and picture layout), MW-004, MW-014, MW-018 (inputs and the keyboard), MW-020 and MW-022 (joshparrott.com
hosting), MW-031's ui_test.py (a script on Josh's machine). The checklist's evidence scripts (`contrast_sheet.py` and
the rest) live on Josh's machine, so GUIDELINES states the rule without them.

### Other changes in step c

- `docs/JOHN-CLAUDE.md` removed. Carried: Sonnet by default, Opus for hard cases; previews always in view; just fix
  bugs; answer first, then act; warn before risky changes; no deletions or feature removals without his clear yes; no
  restructuring without asking; voice-to-text; keep him focused; a summary at delivery; work only in the repo; his
  backlog (Hand Analyzer, Pure 42, tutorial, physics shuffle, 3D table, better sound files). Dropped as the old app's:
  the three version locations (the build stamps the version now), main before gh-pages, iCloud and Mac paths, the
  old file architecture and lazy loading. `docs/JOHN-FEEDBACK.md` now points to it in git.
- `ARCHITECTURE.md`: the `test/` row no longer claims Playwright four-phone tests (step b's stale claim; there is no
  `test/e2e/`), and REBUILD.md is named as history rather than "plan and progress".

## Step d: unsubscribed from Palladium

### Files removed

`palladium.yaml`, `palladium.lock`, `.palladium/` (`.gitattributes`, `baseline.json`, `requirements.yaml`,
`reviews.jsonl`), `REVIEW.md` (its rule choices went to GUIDELINES; the old app's defects it lists died with the old
app), `.claude/settings.json` (it only turned on Palladium's self-compact plugin), and the untracked `.palladium/local/`
(this month's telemetry and tool results; a copy is in `tx-dom-ref\scratch\lite-cd\palladium-local-backup\`).

### Requirements

`REQUIREMENTS.md` stays as a plain record: the "rebuilt by `palladium req`, don't edit by hand" header is replaced, all
38 requirements keep their ids and text. Checked against `.palladium/requirements.yaml`: it held three of Josh's quotes
in full that the rendered file had cut short (R-021, R-025, R-033; now in full), the 47 feedback messages (now a
"Josh's feedback, in order" section), and each requirement's earlier wordings (left in git, and the header says where:
`git show ee8e3ce:.palladium/requirements.yaml`).

### Other Palladium mentions

- `eslint.config.mjs`, `tools/checks/cycles.ts`, `tools/checks/suppressions.ts`: comments no longer cite Palladium
  or its rule ids (which John's agents can't look up); they say what each rule does.
- Code comments citing Josh's standards (UI-010 and the like) are kept: GUIDELINES section 4 now gives those ids.
- Left, as history or Josh's own words: `docs/HANDOFF.md`, `docs/REBUILD.md`, this file, and `REQUIREMENTS.md` (R-020,
  and feedback F-023 and F-047, quoted word for word; the header's pointer into git).
- Nothing in `package.json`, the scripts, the workflow, `.gitignore`, `.gitattributes` or `ARCHITECTURE.md` named it.

### Git hooks on this machine

Palladium's `.git/hooks/pre-commit` and `pre-push` deleted; `npm install` then set `core.hooksPath` to `.githooks`, so
a commit runs `npm run check` and nothing else (step d's commit was the first). Palladium's Claude Code hooks find a
project by the nearest `palladium.yaml` at or above a path (`engine/palladium/locate.py`, `find_project_root`); none
is left in the fork or above it, so they treat the fork as an ordinary folder.

### tx-dom specifics

- A Palladium pre-commit refuses a commit while `REQUIREMENTS.md` differs from its log (REQ-004), even when the change
  is unstaged: step c's commit had to set the edited file aside. A generic unsubscribe should change REQUIREMENTS.md
  in the same commit that removes the log.
- The server's host is fixed at 127.0.0.1 in `config.ts`, so any deploy needs a reverse proxy; README says so.
- One unit test is timing-sensitive: "without Web Audio, a file is played from its measured onset, 5 ms early"
  (`test/unit/client/sound.test.ts:355`) failed once in a full check under load (1 audio made where 0 were expected)
  and passed on every rerun; its `out.now()` likely reads the real clock while the timers are mocked.

### Timings (MINI_IT13, Node 24.19)

`npm run check` after step d: **43.7 s** (717 tests). `npm run build`: about 1 s of work, 10 s with npm's start-up.

### For Josh or Pallas to decide

1. **The flaky sound test** above: fix it (a mocked clock for `now()`) before it blocks one of John's commits.
2. **No end-to-end tests:** the `e2e` script and the `playwright` dev dependency remain with nothing to run. Bring the
   four-phone tests, or drop the script and the dependency.
3. **Hosting:** R-003 (hosting on Josh's machine) is still in REQUIREMENTS as history; where John hosts it is his call.
   If his host can't run a reverse proxy, `config.ts`'s fixed 127.0.0.1 needs a `HOST` setting.
4. The step a and b items above still stand (TypeScript 6, sonarjs advisory, the test-file rule, DUP-001, tightening
   the boundary rows).
