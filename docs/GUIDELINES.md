# TX-Dom guidelines

What a change has to respect beyond `npm run check`: the decisions already made for this game, John's own choices,
the UI rules, and the code guidance a machine can't check. Read the section for the kind of change you are making.
When John makes a new decision, add it here in the same change.

## 1. How the game is built (decisions; don't undo them without John)

- **The engine is the only place a rule lives.** `apply(state, seat, action)` returns the new state and events, or an
  error; `view(state, seat)` is what that seat may see. State is plain JSON, never changed in place, so any game can
  be replayed from its seeds and moves, saved to disk and resumed.
- **One room host for online play and single player.** `src/host/` runs on the server, and in the page for single
  player through a local transport with the same interface as the WebSocket one. Every mode has one code path.
- **The server is the authority online.** Clients send moves; the server checks each against the engine and sends
  each seat its own view. A client never holds another seat's hand. Reconnecting resumes from the server's state,
  never from what a phone remembers.
- **Seats:** a dropped seat goes to a bot and its player can take it back (R-002). Rooms use private join codes, not a
  public room list (R-004). Ending a game, or the last person leaving a room, leaves no bot or timer running (R-028).
- **A fresh 128-bit seed for every deal**, drawn by the host from a crypto random source; the state keeps no seed.
  The shuffle itself is fast but not secret, so a seed must never be guessable from your own hand.
- **Bots see only a seat's view**, exactly what a human in that seat sees. Bot bidding weights are fitted by
  `node tools/calibrate-bots.ts <t42|tn51|moon>`; refit after changing how a bot judges a hand.
- **The client draws; it never decides.** The legal moves for the seat to act come with its view.
- **Sounds are timed to the animation** (R-012): each tile move carries its sound cue, booked on the Web Audio clock
  for the moment it lands. Never add a per-sound delay. After changing a sound file, run `node tools/onsets.ts`.
- **TypeScript with erasable syntax only** (Node runs `src/` directly; esbuild bundles it for the browser).

## 2. Game rule decisions

- The rules docs (`docs/RULES-*.md`) are the source. Tennessee 51 and Texas Moon choices followed the recommended
  answers in `docs/PLAN-TN51-MOON.md` (R-018).
- House choices to keep unless John changes them: all pass means a redeal (no forced dealer bid); no plunge, splash
  or sevens; Texas Moon's failed-bid scoring is a house variant; Doubles Follow Me "tier 2" is non-standard.
- Nel-O is offered at every bid on the slider when the "Nello only when bidding" setting is on; there is no separate
  Nello on/off setting (R-031). A declared Nel-O goes straight to the doubles question (R-036). Nello can be played
  doubles-catch-doubles or regular, declared by the bidder after winning the bid (R-033).
- **Don't make game decisions for the player; show information instead.** The bid card keeps the grey opening-bid
  safety filter and the "High bid" line rather than raising bids automatically.

- **42 terms come from *Winning 42*** by Dennis Roberson (Texas Tech University Press), John's authority for the
  game's language (2026-12-08). Words the game shows a player (walker, off, set, count, in the lead, pull in trumps)
  mean what the book says: a walker is a mid- to low-level domino led as the highest of its suit still unplayed, never
  a double, and not a domino played to someone else's lead. John has the book; don't copy its text into the repo.
  John's own choices on top: dominoes by their numbers (4-4, never "double four"), bots by seat ("P4").

## 3. John's look and feel

- **When John says an older version was right, measure it and match it; don't redesign.** The old app's
  measurements are in `docs/OLD-LOOK.md`, his item-by-item feedback in `docs/JOHN-FEEDBACK.md`.
- **Colours:** muted team colours #2b749d / #9e5e42 (bright colours are harder for him to read); bright blue pop-ups
  #3b82f6 to #1d4ed8, all pop-ups alike; bright gloss buttons. Don't change his colours in either direction without
  asking.
- **Menu top-left** (he is left-handed), BONES top-right.
- **The everyday screen stays simple:** no ticker, a short menu, score and marks in each team's box. The pop-ups carry
  the messages.
- **Windows are compact**, scaled to the screen and placed in the open middle, never over your hand. A pop-up never
  covers seat tags, tiles or its own slider (R-026).
- **The hand stays put.** A choice never reshuffles or unsorts it.
- **Previews always stay in view.** A picker or settings window with a preview keeps the preview fixed at the top (or
  the side when sideways); only the controls under it scroll.
- **On the iPhone, prove it on a phone.** Nothing cut off by the safe areas, upright or after turning sideways and back
  (R-021); never switch `viewport-fit` while the app runs.

## 4. UI quality rules (any visual change)

Code comments cite these by their ids (UI-0xx, MW-0xx), shown in brackets.

- **No layout shift** (UI-010). Using a control never moves or resizes anything around it. Reserve room for what
  can appear.
- **Nothing teleports.** Things move on and off; an instant show or a fade in place counts as teleporting. Content is
  ready before the motion starts, with no timer before it (UI-021).
- **Motion curves:** entries `cubic-bezier(.2,0,0,1)`, duration scaled to the distance, starting fully off screen;
  exits `cubic-bezier(.3,0,.8,.15)` at about 300 ms. Use the shared curves, never one-off durations. When one sheet
  replaces another, one rises as the other leaves.
- **Gestures:** a swipe release continues from the finger's position and speed (UI-025, R-030). Anything that
  follows the finger changes only `transform` and `opacity`, once per frame (UI-038). Scrolling a list never closes
  its sheet; only a deliberate swipe does (UI-036). Overlays swipe away and Back closes the top layer first, as
  phones have taught people (MW-017).
- **Layers:** every pop-up (menu, BONES, sheets, cards) opens and closes through the one shared layer model
  (`src/client/ui/layers.ts`, `src/client/screens/layers.ts`): tap outside or Escape closes it (R-013). Only the
  controls catch taps, with no dead zones around them. A closing press never activates what lies under the finger
  (UI-027).
- **Sheets cover the page; they don't push it.** Honour `prefers-reduced-motion` (UI-028).
- **Nothing is cut off:** keep inside the safe areas, work down to a 320 px wide phone, never split a word across
  lines. Moving tiles move as whole elements.
- **Contrast:** shapes and markers at least 3:1 against what's behind them (UI-050); small text at least 4.5:1 on
  every surface. Tiles have a clean edge and a light border.
- **Never flash the screen white**, while opening, loading or changing screens.
- **Tap targets** at least 44 x 44 px (the hit area can be bigger than what's drawn).
- **Use the shared components** (layers, sheets, swipe, routes for tile motion) rather than writing a one-off copy.
- Fix layout problems by design, not by patching one case (R-014).
- **Installed iPhone app:** a manifest (MW-010), and the page drawn under the status bar (`black-translucent`, as in
  John's classic app, 2026-12-04: the home screen reaches up under the clock; the table and lobby colour the bar with
  the strip); the page at least screen-tall when installed (MW-011).
- **Updates:** the page is never cached stale (MW-021); the service worker answers from its cache with a clone and
  compares version stamps, never whole pages (MW-023).

## 5. Code guidance the checks can't enforce

- **Plan:** search first, put code where the map says, build only what was asked, plan big changes with John first.
- **Names say what things are.** Follow TypeScript's usual conventions; lint and prettier do the mechanical part.
- **Comments explain why**, not what the code already says.
- **No copied blocks.** Extract shared code on the third copy at the latest. (Nothing checks this yet.)
- **Settings live in one place:** server settings in `src/server/config.ts`.
- **No secrets in code.** The game has none today; if one is ever needed, read it from the environment.
- **Code you touch gets a little better**, never worse.
- **Unit tests are fast and self-contained:** no network, no real timers, no files outside the test.
- **ES modules only** (`import` / `export`).
- **Keep generated files out of git** (`node_modules/`, `dist/`, `data/` are ignored).
- **Keep the standard files current** in the same change: `ARCHITECTURE.md`, `README.md`, `CLAUDE.md`, this file.
- **Commit after every finished change.**

## 6. Testing

- Every rule has a unit test. A bug fix comes with the test that would have caught it.
- Layout changes are checked at phone upright, phone sideways and desktop (widths 360, 390 and 430 px for phones).
- A multiplayer change is tried with two or more browsers in one room.
- There is no end-to-end (Playwright) suite in the repo yet; `npm run e2e` has nothing to run.
- `npm run rules:test-files` lists source modules no test imports. It isn't part of the check yet (many screens have
  no test); don't add to the list.

## 7. Ideas John recorded for later (not started)

From his old notes: a Hand Analyzer (simulate thousands of hands from any point, including a proposed bid and trump;
an advanced option, not for everyday play); a Pure 42 mode; a tutorial; a physics shuffle as an optional extra; a 3D
table as a separate interface; replacing the compressed sound files with his original high-quality ones. Build any of
these only when John asks.

Hand sorting modes (John, 2026-12-09; a future update, not started): a game setting with two modes for the tiles in
your hand.
- **Manual:** you move your tiles freely to any slot.
- **Auto:** the hand sorts itself: trumps at the left, then doubles, then the other tiles highest to lowest, the top
  number first and then the second (so 6-5 before 6-4). The hand closes up the gaps left by played tiles and stays
  centred.
- **Trying a trump before bidding (auto):** from the deal until you bid, tapping one of your tiles sorts the hand as
  if that suit were trump: the first tap tries its top number, a second tap its other number.

Until then your tiles stay where they are when you play one (gaps are not closed).

**Bot play: keep the last trump while the offs aren't winners (John, 2026-12-10, from a study replay).** A Tennessee
51 bot held three high sixes as trump; the first two pulled every trump out, and it led its third anyway, giving up
control with offs that couldn't win. John's rule of thumb: don't play your last trump while your offs aren't good
winners. Lead an off instead and keep the trump: if a trick then comes with no points on it and no chance of the
opponents getting real points, throw an off away; if it carries a lot of points, trump it to win it and take back the
lead, then lead a different off. By then you know more about what your partners hold, so you can pick the off most
likely to find your partner's double or the highest tile of that suit. For the bot fixes after the trump choice.

**Signalling to a partner through play (John, 2026-12-09; a side quest for later).** Not real signals (the
tournament rules ban them): the choice of which off to throw says something. Throwing a low tile whose high end is a
number you hold the double of; throwing a tile you hold neither double of; playing the highest off (in Texas 42 the
6-5) or its double early to show you hold it. A partner notices an odd play, such as a 2-1 thrown when a 6-6 was
led, when that tile could have been kept.
