# Handoff to John: "Palladium Lite" design

Status: design, agreed with Josh on 2026-11-29 (R-020). Build it when the rebuild is done; then send this document to
Pallas as a proposal for a Palladium handoff mode.

## The situation

Josh's agents are rebuilding the game under full Palladium. When the foundation is solid, the project goes back to
John, who manages the repo from then on. His agents run on a $20 Claude plan, mostly Sonnet, and his old code shows
what happens without rails: one 12,000-line file, shared globals, rules mixed into drawing, multiplayer that drifted
out of sync. After the handoff there is no full Palladium and no review from Josh's side. Where the game is hosted is
out of scope here.

So the handoff has to keep the project on the rails by itself, at almost no cost to John's Claude usage.

## What full Palladium costs, and why John can't carry it

- About 6,000 tokens of briefing at the start of every session, and a reminder on every message.
- Guardrail output fed back to the agent after edits and at the end of every turn.
- Independent reviews by fresh agents: about as much again as the building itself (telemetry review, tx-dom-ref).
- It is enforced by hooks installed on the machine, from a repo on Josh's LAN; John's Mac has neither.

On a $20 plan that would use up much of each usage window before any real work.

## The principle

Most of what keeps a project on the rails doesn't need to be read by the agent. Checks that run outside Claude cost
no tokens and can't be talked out of. So the handoff puts the rails into the repo as machine checks, and keeps what the
agent reads short.

## What John gets

### 1. Rails in the repo (no Palladium, no Claude usage)

- One command, `npm run check`: type check (strict), lint, format, architecture boundaries, unit tests.
- Every config it needs lives in the repo (today some live in Palladium's clone or a scratch folder; move them in).
- It runs on every commit (a git pre-commit hook installed by `npm install`, e.g. via a `prepare` script) and on
  GitHub for every push (a GitHub Actions workflow), so a red check is visible even if a hook was skipped.
- Boundary rules that make the bad habits impossible rather than discouraged:
  - modules may only import what ARCHITECTURE.md allows (an import-boundary lint rule per folder);
  - the engine never touches the page, the network, timers, the clock or Math.random;
  - screens never change game state; they only send moves;
  - no globals, no `any`, no disable comments (lint rule that forbids eslint-disable), a size and complexity cap
    per function and file;
  - every source module has a test file (a small script in the check).
- The baseline of old findings goes away with the old app's files, so the check starts at zero.

### 2. A short CLAUDE.md (read once per session)

One to two pages, replacing John's old CLAUDE.md (which describes the old app and would steer his agents wrong):

- what the project is, and that ARCHITECTURE.md says where every kind of code goes;
- the core rules (below), each one line;
- the workflow: small changes, a test with every change, run `npm run check` before committing, never weaken a check
  to make it pass (fix the code, or ask John);
- how to add the common things: a rule (engine + test), a screen element (ui/ decides, screens/ draws), a setting, a
  game mode;
- a pointer to the project guidelines below for anything visual;
- use Sonnet by default; keep each task to one module where possible.

### 3. Project-specific guidelines (docs/GUIDELINES.md, read when relevant)

The rules that come from this game and from John's own feedback, so his agents keep what he already decided:

- **Architecture rules:** the engine is the only place a rule lives; the server is the authority online; single player
  runs the same room code in the page; state is plain JSON, never mutated, replayable from seed and moves.
- **Multiplayer:** a client never holds another seat's hand; every change goes through the server's move check;
  reconnecting resumes from the server's state, never from what a phone remembers.
- **John's UI decisions** (from docs/JOHN-FEEDBACK.md): muted team colours (#2b749d / #9e5e42, don't brighten without
  asking); bright blue pop-ups (#3b82f6 -> #1d4ed8); Menu top-left (left-handed), BONES top-right; previews always stay
  in view; when an older version was right, measure it and match it rather than redesign; the bid window's grey
  opening-bid safety filter; the high-bid line; no ticker; score and marks in each team's box.
- **UI quality rules** that apply to any change (a short form of Josh's standards): no layout shift, M3 easing,
  reduced motion, nothing teleports, tap-outside closes a layer through the shared layer model, contrast 3:1 / 4.5:1,
  nothing cut off.
- **Testing:** every rule has a unit test; layout changes are checked at phone upright, phone sideways and desktop;
  the Playwright four-phone test before a release.

### 4. What John does not get

- No Palladium install, briefing, per-message hooks, requirements log or review gate.
- No independent review agents. If he wants a second opinion on a big change, a single `/code-review` on the diff is
  the cheap option, by his choice.
- No self-compact mod.

## Proposal for Pallas (later)

A Palladium "handoff" (or "lite") profile that, from a subscribed project, generates the above: the in-repo check
command and configs with the project's manifest choices baked in, the git hook and CI workflow, the short CLAUDE.md
and a GUIDELINES.md from the project's ARCHITECTURE.md, requirements and recorded decisions; and then unsubscribes the
project so it runs on its own.

## Checklist before the handoff

- [x] Old app files removed (after TN51 and Moon are rebuilt, R-018); baseline at zero. Done 2026-11-30 (R-038).
- [ ] `npm run check` runs every check from repo-local configs; pre-commit hook and GitHub Actions workflow in place.
- [ ] Import-boundary, no-disable, test-file and size rules added and passing.
- [ ] New CLAUDE.md and docs/GUIDELINES.md written; John's old CLAUDE.md replaced.
- [ ] README says how to run, test, build and deploy.
- [ ] This document sent to Pallas.
