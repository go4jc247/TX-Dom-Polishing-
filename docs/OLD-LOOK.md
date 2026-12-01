# The old game's look (v14.9), as a reference for the rebuilt client

Measured from the old files (assets/css/styles.css = CSS, assets/js/game.js = G, index.html = H) before they are
removed (they were, by R-038; read them at fa3a0a4 with `git show fa3a0a4:<path>`). The owner prefers the
original muted team colours and the bright blue pop-ups; upright Texas 42 is the v13 cross. Keep to these unless
the owner asks otherwise.

## Colours and type

- Font: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; text rgba(255,255,255,.95).
- Felt: #1a8f37, #0f6e2a, #0a4f1d. Table = radial at 50% 35% (A 0, B 55%, C 100%) with a vignette on top
  (rgba(255,255,255,.10) 0, rgba(0,0,0,.08) 45%, rgba(0,0,0,.32) 100%). Top colour = color-mix(#0f6e2a 90%, #000):
  page background and a fade over the top 96px in portrait.
- Teams: #2b749d (team 1, blue), #9e5e42 (team 2, brick).
- Score boxes: rgba(0,0,0,.45), border rgba(255,255,255,.10), 4px left border in the team colour, radius 10, padding
  3px 8px. Label 10px (letter-spacing .3px), value 18px/800, tally marks beside (2px strokes), 3px progress bar
  rgba(255,255,255,.10) under. Labels "Team 1" / "Team 2".
- Pop-up skin: linear-gradient(135deg, #3b82f6, #1d4ed8); edge rgba(255,255,255,.25); shadow 0 14px 36px
  rgba(0,0,0,.5), 0 0 0 1px rgba(0,0,0,.2); radius 16; text #eef4fc. Game end: 5px top band #4ade80 (won) / #f87171.
- Buttons (gloss): padding 10px 18px, radius 10, 14px/700, text-shadow 0 1px 2px rgba(0,0,0,.3), shadow 0 4px 12px
  rgba(0,0,0,.25) + inset 0 1px 0 rgba(255,255,255,.3). Gradients top to bottom: green #4ade80→#22c55e, blue
  #60a5fa→#3b82f6, red #f87171→#ef4444, amber #fbbf24→#f59e0b, grey #9ca3af→#6b7280, Nello purple #a78bfa→#7c3aed,
  neutral rgba(255,255,255,.2).

## The domino ("Original" style)

- 1:2 (56×112 base), corner radius .214w. Face rgba(245,236,221,.96), pure white when trump; vertical shading 2% to
  white at top, 2% to black at bottom; inner bevel rgba(255,255,255,.75) at .40, 2px, inset 1; border #d7d7d7
  (trump #e8e8e8) 1.4px.
- Pips: per half (w × h/2) offsets .27w / .27·(h/2), radius ≈ .127w. Layouts: 1 centre; 2 diagonal; 3 diagonal;
  4 corners; 5 corners + centre; 6 two columns of three. Colours: 0 rgba(20,20,22,.95), 1 rgba(54,178,88,.98),
  2 rgba(240,199,61,.98), 3 rgba(231,76,60,.98), 4 rgba(0,178,255,.98), 5 rgba(155,89,182,.98), 6 rgba(167,110,52,.98).
  Each pip: radial gradient lighter at top-left, darker edge, small white highlight.
- Centre line: across the pip area at h/2, width max(2, .6·pip radius), rgba(0,0,0,.9), round caps, faint highlight
  above and shadow below. Tiles you can't play: pips and line at .35.
- Back: cream rgba(232,222,205,.92), slightly lighter top, border rgba(224,224,224,1) max(2, .02w).
- Shadow rgba(0,0,0,.28), blur 11, 10px down. Trick winner: white glow. Lay-down glow rgba(255,213,74,.95).

## Upright Texas 42 table (the v13 cross)

- Margin m = max(6, round(.02·min(W,H))).
- Your hand: scale s1 = min((W-2m)/(56·7.48), .22H/112, 1.6); upright, face up, pitch 1.08 tile widths, centred,
  centre y = H-(m+4)-56·s1.
- Top: trick history box at safe top + 42: tiles lying flat, 4 rows (one per seat), 7.25 tiles wide (team 2 offset a
  quarter tile, filled from the right), 1px gaps; box rgba(0,0,0,.25), radius 12, inset shadow. Score bar 4px under it.
  Table = from under the score bar (+m) to above your hand (-m).
- Opponents' scale sO (≤ .9): largest where column|tag|play|LEAD|play|tag|column fits the width and the top row fits.
  Partner (top) row face down, rotated 180; left/right columns at the edges, rotated 270/90, centred on the play line.
- Play line y = halfway between the top row's bottom and your hand's top. LEAD box LW = max(40, 71sO+4), LH = 1.4LW,
  centred on it. Played tiles lie flat at scale sO: partner above the LEAD box, yours below (LH/2+8+28sO), left/right
  beside it (LW/2+4+56sO). Faint placeholders rgba(0,0,0,.10) radius 8 under played spots; bids show there during
  bidding (bid #4ade80, pass rgba(255,255,255,.5), winning bid #fbbf24).
- Seat tags: 22px tall pill, 11px/800, team colour, shadow 0 1px 4px rgba(0,0,0,.35). Turn: border #fde68a, ring 3px
  rgba(253,230,138,.45), glow 14px rgba(253,230,138,.7), scale 1.15. Left/right tags between column and played tile;
  partner/you tags halfway between played spot and hand.
- Trump marker in the table's top-left corner: 34×34 white, radius 8, shadow, "TRUMP" 9px/800 under; a pip square,
  or NT on #666, D on #d97706, N on #9333ea.
- LEAD box: border 3px rgba(255,255,255,.4), radius 6, "LEAD" 12px/800 rgba(255,255,255,.5); shows the led suit as a
  pip square once led.
- Top corners: "☰ Menu" left (the owner is left-handed), "▼ BONES" right; 40px tall, rgba(0,0,0,.22), border
  rgba(255,255,255,.14), radius 10, 13px/800.

## Panels

- Game card: k = clamp(min(W,H)/390, .9, 1.45); width 300k (min 270); radius 18k; placed in the open middle between
  the score bar and your hand. Header 11.5k/800 caps, letter-spacing 1.6, rgba(255,255,255,.85). Buttons padding 11k,
  radius 12k, 15k/800. Big value 40k. Chips: pills 12.5k, rgba(255,255,255,.1), active #1d4ed8. Slider: track 10k,
  fill #bfdbfe, rest rgba(255,255,255,.16), thumb 26-30k #f6f9ff with a 3k #1d4ed8 ring.
- Bid: "Your Bid", value, Pass chip | slider (min bid..42) | 2× chip; "Bid N" / "Pass" (green), "Nello N×" (purple)
  when allowed.
- Trump: "Pick Trump", 60px pip preview labelled "Ns Trump" / "Doubles Trump" / "No Trump"; slider 0-6; chips Doubles /
  No Trump / Nel-O; "Confirm Trump".
- Nello doubles: "Nello Doubles Mode" — Regular / Doubles Only. Doubles follow me: "When a double leads, must others
  follow?" — "Yes — Follow Me" / "No — Any Trump".
- Call for the double: "Call for the Double" / "Play Regular"; others see "CALLED FOR DOUBLE".
- Lay-down: "Lay Down Hand" / "No Thanks".
- Hand end: blue card; result line 16px/900 — "Bid Made!" / "Nel-O Success!" #4ade80, "Bid Failed!" / "SET!" /
  "Nel-O Failed!" #f87171; round points Team 1 | Team 2; marks t1 #93c5fd – t2 #fca5a5; "Next Round" (green) or
  "Waiting for host…".
- Game end: "Your Team Wins! 🎉" / "Your Team Lost"; marks per team 26px bold, points; "New Game" (amber).

## Home and splash

- Home: radial(50% 35%, #0178ff 0, #01001e 80%) with slow swaying conic light rays (alpha .04-.22, ±6° over 10s); logo
  assets/images/home-logo.png at min(75vw, 300px); button column gap 28, 18px, padding 14px 32px: New Game (green),
  Resume (blue), Multiplayer (purple).
- Splash: splash-bg.png min(70vw, 300px), "LOADING...", 200×4 bar #60a5fa→#bfdbfe.

## Motion and sound

- Old timings at default speed: play 200ms, flip 300, collect 350 (60ms stagger per tile), trump flip 400, opponent
  delay 300 ±15%. No animated deal (tiles appear, your hand flips up). Quadratic ease-in-out. The rebuild follows
  admin standards (M3 easing, never teleport, reduced motion) instead.
- Sounds (assets/audio): sfx-play1/3 on a tile landing (random), sfx-shuffle at the deal/trump, sfx-collect on a
  trick, sfx-click (0.4) on buttons, sfx-invalid (0.8), win-song / lose-song at game end, bgm1-3 playlist.
- Images kept: home-logo.png, splash-bg.png, logo-t42.png, the icons.
