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
