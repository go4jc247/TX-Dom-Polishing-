// The study's off check (John, 2026-12-10): can reading the table pick the safest off? Tennessee 51 hands where the
// bidder has trump control (the trump double and two more trumps) play John's line: pull trumps while any are out,
// cash the extras, keep the last. When the bidder must first lead an off, three choices are compared on that deal:
// reading the table (what has been played: who has shown a void), sampling layouts of the hidden tiles that fit and
// picking the off its side most often wins, its partner taking it the tie-break; any off at random; and the best off,
// known only from the real hands. Each choice's trick is played out by the bots: whether the bidder's side took it,
// and whether a partner did.

import { chooseAction } from "../engine/ai/bot.ts";
import type { Contract } from "../engine/core/contract.ts";
import { follows, isTrump, ledSuit, rankIn } from "../engine/core/contract.ts";
import type { RngState } from "../engine/rng.ts";
import { seedRng, shuffle } from "../engine/rng.ts";
import type { Tile } from "../engine/tiles.ts";
import { apply } from "../engine/t42/game.ts";
import type { Action, GameState } from "../engine/t42/state.ts";
import { view } from "../engine/t42/view.ts";
import { contractsFor, DEEP_TN51, deepHand, tableFor } from "./deep.ts";

/** The bid the hands are played at: the lowest, as the check is about one trick, not the bid. */
const LEVEL = 34;
/** Layouts of the hidden tiles sampled to read the table at each decision. */
export const LAYOUTS = 24;
const MARK = 0x0f;

export interface OffTally {
  readonly trump: string;
  readonly games: number;
  /** Deals that reached a first off lead with more than one off to choose from. */
  readonly decisions: number;
  /** Offs to choose from, summed over the decisions (random's chances are out of these). */
  readonly offs: number;
  /** The bidder's side took the trick: reading's pick, every off summed (random), the best off. */
  readonly readSafe: number;
  readonly randomSafe: number;
  readonly bestSafe: number;
  /** A partner took the trick, likewise. */
  readonly readPartner: number;
  readonly randomPartner: number;
  readonly bestPartner: number;
  /** Reading's own chance for its pick, in hundredths, summed: to set against how often it was right. */
  readonly readSure: number;
}

export const NO_OFFS: OffTally = {
  trump: "",
  games: 0,
  decisions: 0,
  offs: 0,
  readSafe: 0,
  randomSafe: 0,
  bestSafe: 0,
  readPartner: 0,
  randomPartner: 0,
  bestPartner: 0,
  readSure: 0,
};

const COUNTS = Object.keys(NO_OFFS).filter((k) => k !== "trump") as Exclude<keyof OffTally, "trump">[];

export function addOffs(a: OffTally, b: OffTally): OffTally {
  const out: Record<string, number | string> = { trump: b.trump === "" ? a.trump : b.trump };
  for (const k of COUNTS) out[k] = a[k] + b[k];
  return out as unknown as OffTally;
}

export const offCounts = (t: OffTally): number[] => COUNTS.map((k) => t[k]);
export const OFF_COLUMNS: readonly string[] = COUNTS;

/** A tally from its counts in `OFF_COLUMNS` order. */
export function offsFrom(trump: string, counts: readonly number[]): OffTally {
  const out: Record<string, number | string> = { trump };
  COUNTS.forEach((k, i) => (out[k] = counts[i] ?? 0));
  return out as unknown as OffTally;
}

/** Whether the bidder holds trump control: the trump double and at least two more trumps. */
export function hasControl(hand: readonly Tile[], c: Contract): boolean {
  return c.kind === "pip" && hand.includes(`${c.pip}${c.pip}` as Tile) && hand.filter((t) => isTrump(t, c)).length >= 3;
}

const step = (s: GameState, a: Action): GameState => {
  const r = apply(s, s.turn, a);
  if (!r.ok) throw new Error(`the off check's move was refused: ${r.message}`);
  return r.state;
};
const botMove = (s: GameState): Action | undefined => chooseAction(view(s, s.turn)) ?? view(s, s.turn).legal[0];
const played = (s: GameState): Tile[] => [
  ...s.tricks.flatMap((t) => t.plays.map((p) => p.tile)),
  ...s.trick.map((p) => p.tile),
];

/** Trumps the bidder can't see: neither in its hand nor played. */
function trumpsUnseen(s: GameState, c: Contract): number {
  const seen = new Set([...(s.hands[0] ?? []), ...played(s)]);
  return DEEP_TN51.rules.tiles.filter((t) => isTrump(t, c) && !seen.has(t)).length;
}

const byRank = (tiles: readonly Tile[], c: Contract): Tile[] =>
  [...tiles].sort((a, b) => rankIn(b, ledSuit(b, c), c) - rankIn(a, ledSuit(a, c), c));

/** John's line until an off: lead the top trump while trumps are out, then cash extras, keeping the last. */
export function trumpLead(s: GameState, c: Contract): Tile | null {
  const mine = s.hands[0] ?? [];
  const trumps = byRank(
    mine.filter((t) => isTrump(t, c)),
    c,
  );
  const offs = mine.filter((t) => !isTrump(t, c));
  const pull = trumpsUnseen(s, c) > 0 || trumps.length > 1 || offs.length === 0;
  return trumps.length > 0 && pull ? (trumps[0] ?? null) : null;
}

/** Plays on with the bots, seat 0 leading John's line, until the bidder must lead an off (or the hand is over). */
function toFirstOff(start: GameState, c: Contract): GameState | null {
  let s = start;
  while (s.phase === "play") {
    if (s.turn === 0 && s.trick.length === 0) {
      const lead = trumpLead(s, c);
      if (lead === null) return s;
      s = step(s, { type: "play", tile: lead });
      continue;
    }
    const a = botMove(s);
    if (a === undefined) return null;
    s = step(s, a);
  }
  return null;
}

/** Who took the trick led with `off`: 0 the bidder's side (1 when a partner), else -1. */
function trickWith(s: GameState, off: Tile): { ours: boolean; partner: boolean } {
  let t = step(s, { type: "play", tile: off });
  const tricks = t.tricks.length;
  while (t.phase === "play" && t.tricks.length === tricks) {
    const a = botMove(t);
    if (a === undefined) break;
    t = step(t, a);
  }
  const winner = t.tricks[tricks]?.winner ?? 1;
  return { ours: winner % 2 === 0, partner: winner % 2 === 0 && winner !== 0 };
}

/** The suits each seat has shown it can't follow, from the tricks played so far. */
function voidsOf(s: GameState, c: Contract): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const plays of s.tricks.map((t) => t.plays)) {
    const lead = plays[0];
    if (lead === undefined) continue;
    const suit = ledSuit(lead.tile, c);
    for (const p of plays.slice(1))
      if (!follows(p.tile, suit, c)) out.set(p.seat, [...(out.get(p.seat) ?? []), JSON.stringify(suit)]);
  }
  return out;
}

/** A layout of the other seats' tiles that fits their counts and every void shown, or null if none was found. */
function layout(s: GameState, c: Contract, rng: RngState): [GameState, RngState] | null {
  const hidden = s.hands.slice(1).flat();
  const voids = voidsOf(s, c);
  let r = rng;
  for (let tries = 0; tries < 200; tries++) {
    const [deck, next] = shuffle(hidden, r);
    r = next;
    let at = 0;
    const hands = s.hands.map((h, seat) => (seat === 0 ? h : deck.slice(at, (at += h.length))));
    const fits = hands.every((h, seat) =>
      h.every((t) => !(voids.get(seat) ?? []).some((v) => follows(t, JSON.parse(v), c))),
    );
    if (fits) return [{ ...s, hands: hands as unknown as GameState["hands"] }, r];
  }
  return null;
}

/** Reading the table: each off's chance, over sampled layouts, that the bidder's side takes it (a partner, tie-break). */
export function readOffs(s: GameState, c: Contract, offs: readonly Tile[], rng: RngState): Map<Tile, number> {
  const worlds: GameState[] = [];
  let r = rng;
  for (let w = 0; w < LAYOUTS; w++) {
    const got = layout(s, c, r);
    if (got === null) break;
    worlds.push(got[0]);
    r = got[1];
  }
  const out = new Map<Tile, number>();
  for (const off of offs) {
    let score = 0;
    for (const w of worlds) {
      const t = trickWith(w, off);
      score += (t.ours ? 1 : 0) + (t.partner ? 0.01 : 0);
    }
    out.set(off, worlds.length === 0 ? 0 : score / worlds.length);
  }
  return out;
}

/** One deal of hand `id` (with trump control, the bot's trump `c`): the three choices at its first off lead. */
export function checkOne(id: number, game: number, c: Contract): OffTally {
  const hand = deepHand(id);
  const none = { ...NO_OFFS, trump: c.kind === "pip" ? String(c.pip) : "", games: 1 };
  const start = tableFor(DEEP_TN51, hand, id, game, LEVEL);
  const named = apply({ ...start, options: { ...start.options, playEveryTrick: true } }, 0, {
    type: "contract",
    contract: c,
  });
  const s = named.ok ? toFirstOff(named.state, c) : null;
  const offs = s === null ? [] : (s.hands[0] ?? []).filter((t) => !isTrump(t, c));
  if (s === null || offs.length < 2) return none;
  return { ...none, ...scored(s, c, offs, seedRng([id + 1, game + 1, MARK, 5])) };
}

/** The three choices scored on the real deal at the decision `s`: the counts of one game's decision. */
function scored(s: GameState, c: Contract, offs: readonly Tile[], rng: RngState): Omit<OffTally, "trump" | "games"> {
  const truth = offs.map((off) => trickWith(s, off));
  const read = readOffs(s, c, offs, rng);
  const pick = offs.reduce((a, b) => ((read.get(b) ?? 0) > (read.get(a) ?? 0) ? b : a));
  const chosen = truth[offs.indexOf(pick)] ?? { ours: false, partner: false };
  const ours = truth.filter((t) => t.ours).length;
  const partner = truth.filter((t) => t.partner).length;
  return {
    decisions: 1,
    offs: offs.length,
    readSafe: chosen.ours ? 1 : 0,
    randomSafe: ours,
    bestSafe: ours > 0 ? 1 : 0,
    readPartner: chosen.partner ? 1 : 0,
    randomPartner: partner,
    bestPartner: partner > 0 ? 1 : 0,
    readSure: Math.round(100 * Math.min(1, read.get(pick) ?? 0)),
  };
}

/** Games `from` up to `to` of hand `id`. Hands without trump control count their games with no decisions. */
export function playOffs(id: number, from: number, to: number): OffTally {
  const [c] = contractsFor(id);
  if (c === undefined || !hasControl(deepHand(id), c)) return { ...NO_OFFS, games: to - from };
  let tally = NO_OFFS;
  for (let g = from; g < to; g++) tally = addOffs(tally, checkOne(id, g, c));
  return tally;
}

/** The off check's results file: one line per hand, its tiles, the bot's trump and the counts. */
export function offsCsv(results: ReadonlyMap<number, OffTally>): string {
  const ids = [...results.keys()].sort((a, b) => a - b);
  const lines = ids.flatMap((id) => {
    const t = results.get(id);
    return t === undefined || t.games === 0 ? [] : [[id, deepHand(id).join(" "), t.trump, ...offCounts(t)].join(",")];
  });
  return [["id", "hand", "trump", ...OFF_COLUMNS].join(","), ...lines].join("\n") + "\n";
}

/** The results in an off check file; lines it can't read are skipped. */
export function fromOffsCsv(text: string): Map<number, OffTally> {
  const out = new Map<number, OffTally>();
  for (const row of text.split(/\r?\n/).slice(1)) {
    const cells = row.split(",");
    const numbers = [cells[0], ...cells.slice(3)].map(Number);
    if (cells.length !== 3 + OFF_COLUMNS.length || !numbers.every((n) => Number.isInteger(n) && n >= 0)) continue;
    const [id = 0, ...counts] = numbers;
    out.set(id, offsFrom(cells[2] ?? "", counts));
  }
  return out;
}

/** The off check's score so far: how often each choice kept the trick for the bidder's side, and found a partner. */
export function offsSummary(results: ReadonlyMap<number, OffTally>): string {
  const t = [...results.values()].reduce(addOffs, NO_OFFS);
  if (t.decisions === 0) return "No off decisions yet.";
  const pct = (n: number, of: number): string => `${Math.round((100 * n) / Math.max(1, of))}%`;
  return (
    `${t.decisions.toLocaleString()} off decisions. Our side took the trick: reading ${pct(t.readSafe, t.decisions)}, ` +
    `random ${pct(t.randomSafe, t.offs)}, best ${pct(t.bestSafe, t.decisions)}. A partner took it: reading ` +
    `${pct(t.readPartner, t.decisions)}, random ${pct(t.randomPartner, t.offs)}. Reading was sure of ` +
    `${pct(t.readSure, 100 * t.decisions)}.`
  );
}
