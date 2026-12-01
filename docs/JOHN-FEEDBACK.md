# John's UI feedback, checked against our app

This file collects what John said about how his game should look and behave while he built Texas 42 / TN51 / Moon
with Claude: complaints, corrections, preferences, rejected attempts, approvals and lessons he recorded. Each item is
checked against our rebuilt Texas 42 client (`src/client/`). It is a review of his feedback, not a list of his
features. Sources, most useful first: his project file `CLAUDE.md`, kept as `docs/JOHN-CLAUDE.md` until the handoff (now in git: `git show ee8e3ce:docs/JOHN-CLAUDE.md`) (version notes v13 to v14.13.3, read from
`upstream/main` after `git fetch upstream main` on 2026-11-29, which added v14.9.1 to v14.13.3 on top of the fork's
v14.9.0); his commit history (`git log upstream/main`, 120 commits, 2026-03-20 to 2026-11-29); comments in his code
that record his choices (`assets/js`, `assets/css` on `upstream/main`); and the TN51 reference clone in
`../tx-dom-ref/TN51` (5 commits). The other reference clones hold no UI feedback. Written 2026-11-29.

**How to read it.** Text in “quotes” is John's own wording as his files record it. *Italic* text is Claude's note in
his files, so it is a paraphrase. "His game.js:N" means `upstream/main:assets/js/game.js` line N. Our line numbers
are from the working tree on 2026-11-29. Status: **Met**, **Partly**, **Conflicts**, **Not covered yet**, **N/A**
(not applicable: names the mode we don't have). R-0NN = an open requirement in `REQUIREMENTS.md`.

## Colours and contrast

| # | When · source | John's feedback | Our app | Status |
|---|---|---|---|---|
| A1 | 2026-11-27 · v14.5.6, c495bc2 | *"owner prefers the ORIGINAL muted look - bright colours are harder to read for him."* Tags went back to v13's muted #2b749d / #9e5e42, score boxes to rgba(0,0,0,.45). *"Don't brighten UI colours without asking."* | Team colours are #2b749d / #9e5e42 (`screens.css:5-6`, used by `.tag` 126-133 and `.score` 97-103); score box rgba(0,0,0,.45) (`screens.css:96`). | Met |
| A2 | 2026-11-28 · v14.8.1, 3788784 | He liked the new bid window's size but wanted “a nice blue” and all pop-ups to look alike. | The choice card, menu sheet and banner card use one blue gradient (`screens.css:7-8, 239, 387`; `bits.css` `.bn-card`). Ours runs top to bottom; his runs at 135deg. | Met |
| A3 | 2026-11-28 · v14.8.2, 2cbeef4 | The navy was too dull: “bring back the brightness”. His original bright blue #3b82f6→#1d4ed8 came back, and so did the original bright gloss buttons (green #4ade80→#22c55e, purple Nello, red No). | Blue matches (`screens.css:7-8`). Our buttons are a shade darker than his: go #22c55e→#15803d, no #ef4444→#b91c1c, nello #a855f7→#7e22ce (`screens.css:44-52`), against his #4ade80→#22c55e, #f87171→#ef4444, #a78bfa→#7c3aed (`docs/OLD-LOOK.md`, Buttons). Slider fill #bfdbfe and thumb ring #1d4ed8 match (`screens.css:319, 329`). R-008. | Conflicts |
| A4 | 2026-11-27 · v14.5.4/5, 9229adb, e04d6ef | Tally marks: *"ORIGINAL 2px strokes/colours (owner: not thicker)"*, filling the full height of the marks box. | Strokes are 2px (`hud-view.ts:107`) but white, where his are team-coloured rgba(59,130,246,.9) / rgba(239,68,68,.9) (his game.js:5586-5587). Ours are a fixed 20px-tall SVG (`hud-view.ts:103`), not the box's height. | Partly |

## Table layout (upright)

| # | When · source | John's feedback | Our app | Status |
|---|---|---|---|---|
| B1 | 2026-02-27 · TN51 clone 7868cd3, 1099e4f | A zoom feature was rolled back (“Rollback to V12.2: Revert letterboxing and zoom changes”), then letterboxing came back without it (“zoom feature removed”). | No zoom. The layout is computed for the screen (`layout/frame.ts:235-272`). | Met |
| B2 | 2026-11-28 · v14.7.0, 054e410 | For the Texas 42 rebuild: “use what we've done for TN51” (his game.js:2953). He reversed this the same day (B3). | — | N/A (superseded by B3) |
| B3 | 2026-11-28 · v14.7.2, 5c24a47 | *"T42 upright was already right in v13"*: “use the OG for comparison (only dominoes and markers)”. That means the v13 cross, with played tiles the same size as the opponents' tiles. The new top (history and scores) and the trump corner stayed. | The v13 cross (`layout/cross.ts:1-4, 74-111`). Played tiles use the opponents' scale (`layout/cross.ts:197`). LEAD box is max(40, 71s+4), 1.4× tall (`layout/cross.ts:38-39`). History and scores are on top (`layout/frame.ts:251-255`). | Met |
| B4 | 2026-11-28 · v14.7.3 8cc1ffb; v14.7.6 0243870 | Trick history: *"owner: no gaps"* (his game.js:2708). For Texas 42: *"7 slots + 0.25 tile between teams = 7.25 tiles across; 1px gap between tiles and rows."* | 7 slots plus a 0.25 team gap, with 1px gaps (`layout/frame.ts:184, 202-211, 274-286`). Our box radius is 8 (`screens.css:83`); his is 12. | Met |
| B5 | 2026-11-27 · v14.5.4, 9229adb; kept in v14.7.0/14.7.2 | Trump marker goes in the table's top-left corner, under the score bar (*"owner's pick"*, his game.js:2741). | Top-left under the scores; sideways it may go bottom-left (`layout/frame.ts:318-330`). Size: at least 34×48, growing with the LEAD box (`layout/frame.ts:180-181, 230-233`). Josh still finds it too small. R-009. | Partly |
| B6 | 2026-11-28 · v14.7.4, 7e84cb9 | “get rid of that ticker”. His CSS comment: *"the status ticker is an annoyance; the centre pop-ups already say what matters."* | No status line. The only note is "Called for the double", under LEAD during play (`hud.ts:112`, `hud-view.ts:167-168`). The turn shows as a tag glow (`screens.css:134-138`). | Met |
| B7 | 2026-11-28 · v14.7.5, 9faf0af | *"separate MARKS pill REMOVED (owner asked: score + marks in each team's own box)"*, because the separate box *"didn't say whose marks were whose"*. Upright, marks sit beside the score. Sideways, the boxes get taller with the marks under the score. | One box per team holds name, points and marks (`hud-view.ts:117-123`). It is the same single row sideways (`screens.css:90-100`), so it has no taller sideways form, and "Team 1" can wrap (R-010). | Partly |
| B8 | 2026-11-28 · v14.7.7, 30e8d3b | "☰ Menu" goes top left (*"the owner is left-handed; the menu opens on the left"*) and "▼ BONES" top right, both 40px tall. | Menu top left (`layout/frame.ts:256`, `game-screen.ts:212-221`). The sheet opens from the top left (`screens.css:389`, `game-screen.ts:256-257`). BONES is top right (`layout/frame.ts:258`, `bones-view.ts:17-18`). Both are 40px (`layout/frame.ts:169`). | Met |

## Landscape

| # | When · source | John's feedback | Our app | Status |
|---|---|---|---|---|
| C1 | 2026-11-27 · v14.3.4, ae15743; v14.7.0 | Sideways the hand is a big row, *"about 19% of the screen height, roughly the box the owner drew"* (TN51). The Texas 42 rebuild kept *"hand keeps >= 0.19H"*. | The hand is as big as fits, up to 22% of the height (`layout/frame.ts:311-316`). At 844×390 that works out to the full 22%, from the formula, not measured on screen. | Met |

His side-panel notes (v14.3.0/14.3.1: history in a right panel with the tiles standing) are Claude's design and quote
no reaction from him. Josh's R-015 covers our version: our tiles stand only when that keeps them bigger
(`layout/frame.ts:288-309`).

## Pop-ups and windows

| # | When · source | John's feedback | Our app | Status |
|---|---|---|---|---|
| D1 | 2026-11-28 · v14.8.0, 2f195a8 (approved in v14.8.1) | *"owner: big, bulky, out of proportion; wants a sizing algorithm and a good slider."* That became cards about 300pt × k, k = min(W,H)/390 within 0.9-1.45, at least 270 wide, set in the open middle and shrinking until nothing overflows. In v14.8.1 he “liked the new bid window size”. | 300 × k with the same k and clamp, centred in the open middle, shrinking to fit (`panel-view.ts:35-42, 74-78, 312-326`). Thick filled slider with a 30px thumb (`screens.css:313-331`). Ours has no 270 minimum and can shrink to k 0.6. | Met |
| D2 | 2026-11-29 · v14.10.4 0e15335 → v14.10.5 6c8ad5b | *"OWNER'S SAFETY FILTER - the bid window deliberately keeps the opening bid ("4", grey button) after someone bid higher, so nobody bids high without noticing (another app burned him). DON'T auto-raise it"*. Claude's v14.10.4 auto-raise was reverted. | Our slider starts at the lowest legal bid and the Bid button is live straight away. The steps are the legal bids only (`panels.ts:57-60`), and the card opens on the first of them (`panel-view.ts:151-161, 176`). This is the behaviour he reverted. | Conflicts |
| D3 | 2026-11-29 · v14.10.4/5 | *"The real problem was not seeing who bid what"*. So the bid card gained a line: "High bid: 4 by P2" / "No bids yet". | Our card shows only the header, value, slider and buttons (`panel-view.ts:177`). The bid labels sit at the played spots (`hud-view.ts:170-173`), inside the open box the card is centred in (`layout/frame.ts:363-364`), so the card covers them. That comes from reading the geometry, not from measuring the screen. | Not covered yet |
| D4 | 2026-11-29 · v14.12.0, 7f8faf8 | The Moon widow card sat on the hand: “claustrophobic”. He had it moved to the open middle (his game.js:5761). | Our cards never cover your hand: the open box ends above it (`layout/frame.ts:110-115, 364`). The widow itself is Moon-only. | Met |
| D5 | 2026-11-26 · to-do stage 1 (agreed with him), 0d4a168 | Pop-ups are never taller than the screen: the middle scrolls and the buttons stay pinned. | The card shrinks to k 0.6 and then stops. Past that it can run off the open area, and nothing scrolls (`panel-view.ts:318-323`). | Partly |

## Menu and buttons

| # | When · source | John's feedback | Our app | Status |
|---|---|---|---|---|
| E1 | 2026-11-28 · CLAUDE.md 4c, v14.10.0 891325e | *"the menu was built for his diagnostics; make it simple for mainstream players."* Home goes at the top, with a home icon. | The menu is short, and its first item is the way out: "Home", or "Leave" online (`game-screen.ts:212-252, 265-268`). It has no home icon. | Met |
| E2 | same | These items stay in the menu: Hint, Game Settings (*"owner unsure what else - ask"*), Check for Updates, and New Game (renamed from "Restart Game"). | Our menu has only Home/Leave and Sound (`game-screen.ts:250`). Updates install silently and show on the next load (`worker-link.ts:1-2`, `main.ts:9`), so never mid-game, but there is no manual check. | Not covered yet |
| E3 | 2026-11-28 · v14.10.1, 542ab43 | New Hand and Notes: “completely delete”. | Neither exists in ours. | Met |
| E4 | 2026-11-28 · 4c | Bones comes out of the menu, because it has its own button. | BONES is its own button only (`bones-view.ts:27`). | Met |
| E5 | 2026-11-28 · 4c | Game Log, Advanced AI Log and Monte Carlo go into a "Diagnostics & Training" submenu. Replay Hand is disabled. | — | N/A (we have no logs, analyzer or replay) |
| E6 | 2026-11-28 · 4c; v14.10.0 (his game.js:12808) | Pass & Play is chosen when setting up a game: *"not an in-game option"*. | — | N/A (we have no Pass & Play) |
| E7 | 2026-11-28 · 4c; v14.13.3 notes | About moves to the home screen, *"somewhere subtle. No menu button needed on the home screen."* It became quiet "About · Check for Updates" links under the buttons. | Our home has no menu button (`home.ts:214-258`), but it has no About or Check for Updates links either. | Partly |
| E8 | 2026-11-26 · to-do 4 | The Hand Analyzer (Monte Carlo) is *"an advanced option, not for everyday play"*. | — | N/A (we have no analyzer) |
| E9 | 2026-11-29 · v14.12.3, e0ef55d | The paintbrush (colour/burst editor) on the picker and home screen is *"not wanted long-term"*. | Ours has no such editor. | Met |
| E10 | 2026-11-29 · v14.12.3 | No BONES button on the home screen. | BONES belongs to the game screen, which is hidden at home (`game-screen.ts:66`). | Met |

## Tiles and dominoes

| # | When · source | John's feedback | Our app | Status |
|---|---|---|---|---|
| F1 | 2026-11-27 · v14.6.1, 05a3bb6 | *"PREVIEWS ALWAYS STAY IN VIEW (owner's standing rule)"*. Any picker or settings window with a preview keeps the preview fixed at the top (at the side when sideways), and only the controls scroll. | The domino picker's preview sits above the controls upright and beside them sideways; only the controls scroll (`screens/picker.css`). R-017. | Met |
| F2 | 2026-11-27 · v14.6.1 | Domino textures: *"(e.g. wood) could look more natural later - fine for now."* | His textures are used as he has them (`ui/dominoes.ts`); making them look more natural is still open. R-017. | Partly |
| F3 | 2026-11-27 · v14.6.3 56ba095, v14.6.4 c62fe70 | The faces use his own texture images (ivory, white, cream, wood, navy, black), plus new faces he supplied: Marble and Flowers. | All eight faces, with his texture files, in the picker's presets and Custom (`ui/dominoes.ts`, `screens/texture-files.ts`). Original stays flat. R-017. | Met |
| F4 | 2026-11-27 · v14.6.3 | Classic's ivory texture came out yellower than the old #f5ecdd. *"asked owner if that's OK"*. No answer is recorded. | Classic uses his ivory texture untinted, and it is yellower than #f5ecdd; a side-by-side is with Josh to decide. R-017. | Partly |
| F5 | 2026-11-28 · v14.7.1, 4295b5a | "Original" was wrong on his phone because it picked up old saved tweaks. “look back to what the original default was” (his domino-picker.js:13). He wants the true built-in default. | Our tiles are the built-in Original, drawn from measured values with no saved tweaks: face rgba(245,236,221,.96), white when trump, border #d7d7d7, pip colours and centre line (`domino.ts:1-25, 97-131`). | Met |
| F6 | 2026-11-27 · v14.6.0, 8004b3c | Developer mode: “remove it ... all traces”. | Ours has no developer mode or layout sliders. | Met |

## Animation and motion

| # | When · source | John's feedback | Our app | Status |
|---|---|---|---|---|
| G1 | 2026-11-29 · v14.13.0 4ca9093 → v14.13.3 25dbc58 | Living sunburst on home and the game picker (*"owner's design"*). The first try *"looked like solid streaks that always ran off the screen"*. Fixed: soft-edged *"like the old conic burst"*, visibly growing and shrinking, slowly turning, with downward slices faded so the buttons stay clean. | Our home is a plain radial gradient with no rays (`home.css:8`). `docs/OLD-LOOK.md` lists the older swaying rays. R-008. | Not covered yet |

## Sound

| # | When · source | John's feedback | Our app | Status |
|---|---|---|---|---|
| H1 | 2026-03-20 · e73562e (backlog "Audio Quality Upgrade") | The audio files are heavily compressed. *"User has original high-quality source files"*, to be swapped in later (on hold). | We play the same compressed files (`sound.ts:4-11`). Josh's R-012 (sound timing) is a separate item. John left no timing feedback. | Not covered yet |

## iPhone and home-screen app

| # | When · source | John's feedback | Our app | Status |
|---|---|---|---|---|
| I1 | 2026-11-27 · v14.4.1 d5a667f → v14.4.3 897d89f → v14.4.4 e8f43c1 | Pushing content below the status-bar blur was undone, and so was stretching the page to the bottom (it *"cut off the hand on the iPhone"*). *"Do NOT push content down or stretch the page (14.4.1 / 14.4.3 attempts, both reverted)."* | Content starts at the safe-area top (`layout/frame.ts:237-244`). No stretch beyond the MW-011 minimum height (`style.css:21-23`). | Met |
| I2 | 2026-11-27 · v14.4.5 cef3b84, v14.4.6 0898c95, v14.4.7 577856a | The status bar is solid table green in the game and home blue at home, and it *"switches from blue to green as soon as Start Game is tapped"* (proven on his phone). | `theme-color` is fixed at home blue #0a3e8a (`web/index.html:8`, `manifest.json:11`). Nothing gives the game its own top colour. Not checked on a phone. | Not covered yet |
| I3 | 2026-11-27 · v14.4.8, c46bb2a | A real manifest with orientation "any" (iOS ignored the old inline one, which said portrait). | `manifest.json:9` has orientation "any", linked at `web/index.html:12`. | Met |
| I4 | 2026-11-27 · v14.4.9, 8b0faf8 | *"NEVER switch viewport-fit while the app runs"*. Switching it made taps land above the buttons. | `viewport-fit=cover` is static (`web/index.html:5`). No code in `src/client` changes it. | Met |
| I5 | 2026-11-27 · v14.5.1, aaa7f94 | From his phone's readout (screen 844, page 797): position:fixed is clipped at 797. The full-screen layers became position:absolute + 100lvh, *"CONFIRMED on the phone"*. | Our full-screen layers are position:fixed (`screens.css:61-66, 350-352`; `home.css:3-6`), relying on MW-011's html.standalone min-height (`style.css:21-23`). That fix was proven on Josh's phone for another app, not on John's iOS 27 phone. | Partly |
| I6 | 2026-11-27 · v14.5.0, a4ca240 | Upright, 16px more room under the clock, *"so iOS's top blur clears the buttons"*. It was kept. | Menu and BONES sit right at the safe-area top (`layout/frame.ts:244, 256, 258`). | Not covered yet |

## TN51 and Texas Moon (not built yet: R-018)

| # | When · source | John's feedback | Status |
|---|---|---|---|
| M1 | 2026-11-26 · 15d4a52 | TN51 first: *"owner's call: hex table, 60-degree seats are the hardest and what breaks"*. | N/A (TN51) |
| M2 | 2026-11-27 · v14.3.2, 161a37b | TN51 sideways: the row across from you may run off the top, *"like the 42 example"* he gave. | N/A (TN51) |
| M3 | 2026-11-29 · v14.11.1, 5d92918 | Widow swap with 8 dominoes upright was “too busy”. It was replaced by a swipe-up swap that keeps 7. | N/A (Moon) |
| M4 | 2026-11-29 · v14.12.0 (his game.js:7532) | When the Moon history regroups: *"owner: no animation, make room straight away"*. | N/A (Moon) |
| M5 | 2026-11-29 · v14.12.2 a7dabeb, v14.13.1 34795d9 | Widow Confirm *"used to unsort the hand"*. Then: *"no reshuffle, keep the highlights"*. | N/A (Moon). For comparison, our Texas 42 hand keeps its dealt order (`sprites.ts:70-78`). |
| M6 | 2026-11-29 · v14.12.3 | He removed the Moon "Under Construction" notice. | N/A (Moon) |

## Process and working style (no app status)

| When · source | What he set | Bearing on us |
|---|---|---|
| CLAUDE.md, Project context | *"User uses voice-to-text — expect typos, decipher intent, ask if unclear."* | Read his notes and messages for intent, not literally. |
| CLAUDE.md, Workflow | *"Bug fixes: Just do it. … fix it, commit, and report what changed. If it breaks, we roll back."* Also *"Answer questions, then act."* and keep him on the current task, stating the next step. | Same working style as Josh's. |
| CLAUDE.md Rules 4, 6, 10; 2243d15 (claude-chat.js restored); cover-test.html kept | No feature or file removal without his clear "yes delete it". Warn before anything that could break the game. Every delivery says what changed and what did not. | Binds work handed back to him. Our fork works under R-005 instead. |
| 2026-11-26 · 11795e3 | *"No beta switch (owner: nobody else uses it yet); replace the old tables directly and rely on git history to roll back."* | Fits our rebuild: replace, don't run two versions side by side. |
| 2026-11-28 · v14.7.6 | *"Owner is focusing on Texas 42 upright for now."* | Upright Texas 42 is the view he has checked most. |
| v14.4.x–14.5.x | iPhone fixes counted only once proven on his home-screen app (readouts, test page, deleting and re-adding the icon). | Phone behaviour needs his phone to confirm (I2, I5). |

## Lessons and working rules from his feedback

- **Measure the version he approved and match it; don't redesign.** He recorded this himself in v14.7.2: *"Lesson:
  when the owner says an older version was right, measure it and match it - don't redesign."* The same thing happened
  with the v13 cross (B3), the true "Original" domino (F5), the v13 tag colours (A1) and the original tally strokes
  (A4).
- **Don't change his colours without asking, in either direction.** Table furniture stays muted (tags, score boxes:
  A1). Pop-ups and buttons stay his bright original blue and gloss (A3). Both were "go back to the original"
  corrections.
- **Previews stay in view** in any picker or settings window (F1).
- **The everyday screen stays simple.** No ticker (B6), a short menu (E1), diagnostics tucked away (E5, E8), no
  editors he doesn't want (E9). The pop-ups carry the messages.
- **Windows are compact, scaled to the screen and in the open middle, never on your hand** (D1, D4).
- **Don't make game decisions for the player. Show information instead.** He kept the grey opening bid as a safety
  filter and added a "High bid" line rather than auto-raising (D2, D3).
- **The hand stays put.** A choice never reshuffles or unsorts it, and the screen shouldn't get busy (M3, M5).
- **He is left-handed:** the menu goes on the left (B8).
- **On the iPhone, prove it on his phone.** Don't push content down or stretch the page, and never switch
  viewport-fit while the app runs (I1, I4, I5).
- **Removals need his explicit word.** When he means it, he says "completely delete" or "remove it ... all traces"
  (E3, F6).

## Conflicts and gaps to settle (for the R-008 redesign, most important first)

1. Bid card starts at the lowest legal bid, with the Bid button live. That is the auto-raise he reverted (D2).
2. No "High bid: N by Pn" line, and our bid card covers the bid labels (D3).
3. Button gradients are darker than his bright original gloss (A3).
4. Menu lacks Hint, Game Settings, New Game and Check for Updates, and home lacks the quiet About / Check for Updates
   links (E2, E7).
5. Home has no living sunburst, just a plain gradient (G1).
6. Sideways score boxes don't get taller with the marks under the score, and "Team 1" can wrap (B7, R-010).
7. Tally marks are white and 20px tall, not team-coloured and full box height (A4).
8. iPhone: no green status bar in the game, and our position:fixed layers are untested on his iOS 27 phone (I2, I5,
   I6).
9. Domino picker with a fixed preview, his textures, Marble/Flowers, and the open ivory question (F1-F4, R-017).
10. Trump marker size is still open (B5, R-009). Pop-ups don't scroll when they would be taller than the space (D5).
