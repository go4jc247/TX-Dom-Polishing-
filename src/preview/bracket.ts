// The tournament screen on its own (John, 2026-12-15: "make it like it actually would be in the game, but don't put
// it in the game yet"): the game's real BracketView and bracket, with no games behind it. Play ends every table of the
// round being played, yours too, with made-up scores, so the round's end can be watched; Give up goes back to the
// real setup; once you're out, the other rounds end by themselves. Built by tools/build.ts as bracket-preview.html, not linked from the game.

import "../client/web/style.css";
import "../client/screens/screens.css";
import "./bracket.css";
import { CHARACTERS } from "../engine/ai/characters.ts";
import type { Bracket, Setup, TableResult } from "../client/ui/bracket.ts";
import { newBracket, pending, record, yourNext } from "../client/ui/bracket.ts";
import { BracketView } from "../client/screens/bracket-view.ts";
import type { BracketActions } from "../client/screens/bracket-view.ts";
import { Layers } from "../client/screens/layers.ts";

const RATING_STEP = 60;
const RATING_BASE = 1300;
const MOON_TARGET = 21;

const rating = (c: number): number => RATING_BASE + (CHARACTERS[c]?.tier ?? 0) * RATING_STEP;
const below = (n: number): number => Math.floor(Math.random() * n);

/** A made-up result for a table: a winner at random, the winner at the target and the others short of it. */
function madeUp(b: Bracket, who: readonly number[]): TableResult {
  const target = b.game === "moon" ? MOON_TARGET : b.target;
  const k = below(who.length);
  return {
    winner: who[k] ?? 0,
    scores: who.map((_, i) => (i === k ? target : below(target))),
    bidsMade: who.map(() => below(4)),
  };
}

/** Every table still to play in the earliest round that has one, ended. */
function endRound(b: Bracket): Bracket {
  const open = pending(b);
  const round = Math.min(...open.map((p) => p.round));
  let now = b;
  for (const p of open.filter((x) => x.round === round))
    now = record(now, p, madeUp(now, b.rounds[p.round]?.tables[p.table]?.who ?? []));
  return now;
}

let bracket: Bracket | null = null;
const watchers: (() => void)[] = [];
/** Once you're out, the others' rounds end by themselves, as the bots' tables would in the game. */
const OTHERS_MS = 5000;
let others: ReturnType<typeof setTimeout> | undefined;

function changed(): void {
  watchers.forEach((fn) => fn());
  clearTimeout(others);
  const b = bracket;
  if (b !== null && b.champion === null && yourNext(b) === null)
    others = setTimeout(() => {
      bracket = endRound(b);
      changed();
    }, OTHERS_MS);
}

const actions: BracketActions = {
  get bracket() {
    return bracket;
  },
  botsPlaying: 0,
  start(setup: Setup) {
    bracket = newBracket(setup, rating, RATING_BASE + 3 * RATING_STEP, Math.random);
    changed();
  },
  quit() {
    bracket = null;
    changed();
  },
  play() {
    if (bracket !== null) bracket = endRound(bracket);
    changed();
  },
  watch(fn) {
    watchers.push(fn);
  },
};

const view = new BracketView(document.body, actions, { play: () => undefined }, new Layers(document));
const regular = CHARACTERS.findIndex((c) => c.tier === 3);
actions.start({ game: "t42", size: 16, target: 3, partners: [regular], opponents: "mixed" });
view.open();
document.getElementById("pvOpen")?.addEventListener("click", () => view.open());
