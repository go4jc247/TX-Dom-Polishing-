// The study's off check (John, 2026-12-10): can reading the table pick the safest off? Tennessee 51 hands where the
// bidder has trump control (the trump double and two more trumps) play John's line: pull trumps while any are out,
// cash the extras, keep the last. When the bidder must first lead an off, the choices are compared on that deal: the
// current bot's own lead; reading the table by voids (who has shown a void), sampling layouts of the hidden tiles that
// fit and picking the off its side most often wins, its partner taking it the tie-break; reading the table by how
// everyone played as well (each layout counted by how well it explains every play so far: one where an opponent
// would have played the 7-7 to take the lead but didn't counts for little); any off at random; and the best off, known
// only from the real hands. Each choice's trick is played out by the bots: whether the bidder's side took it, and
// whether a partner did.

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
/** Layouts of the hidden tiles sampled to read the table at each decision: by voids, and by how everyone played. */
export const LAYOUTS = 24;
export const TELL_LAYOUTS = 48;
/** How much a layout counts for each play in it that a bot holding those tiles wouldn't have made. */
const MISFIT = 0.2;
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
  /** The current bot's own lead: its side took the trick, a partner did, or it led its last trump instead. */
  readonly botSafe: number;
  readonly botPartner: number;
  readonly botTrump: number;
  /** Reading by how everyone played: its side took the trick, a partner did, and how sure it was. */
  readonly tellSafe: number;
  readonly tellPartner: number;
  readonly tellSure: number;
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
  botSafe: 0,
  botPartner: 0,
  botTrump: 0,
  tellSafe: 0,
  tellPartner: 0,
  tellSure: 0,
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

/** A move made: whose, and what. */
interface Made {
  readonly seat: number;
  readonly action: Action;
}

/**
 * Plays on with the bots, seat 0 leading John's line, until the bidder must lead an off: that moment, and every move
 * made since trump was named. Null when the hand ends first.
 */
function toFirstOff(start: GameState, c: Contract): { at: GameState; moves: Made[] } | null {
  let s = start;
  const moves: Made[] = [];
  while (s.phase === "play") {
    const lead = s.turn === 0 && s.trick.length === 0 ? trumpLead(s, c) : undefined;
    if (lead === null) return { at: s, moves };
    const a: Action | undefined = lead === undefined ? botMove(s) : { type: "play", tile: lead };
    if (a === undefined) return null;
    moves.push({ seat: s.turn, action: a });
    s = step(s, a);
  }
  return null;
}

/**
 * How well a layout explains how everyone played: each seat's tiles in it at the start (what it holds now and what it
 * has played), the hand replayed from `start`, and each play by another seat that a bot holding those tiles wouldn't
 * have made counting `MISFIT` against it.
 */
function fitOf(start: GameState, moves: readonly Made[], world: GameState): number {
  const dealt = world.hands.map((h, seat) => [
    ...h,
    ...moves.flatMap((m) => (m.seat === seat && m.action.type === "play" ? [m.action.tile] : [])),
  ]);
  let s: GameState = { ...start, hands: dealt as unknown as GameState["hands"] };
  let weight = 1;
  for (const m of moves) {
    if (m.seat !== 0 && m.action.type === "play") {
      const would = botMove(s);
      if (would?.type !== "play" || would.tile !== m.action.tile) weight *= MISFIT;
    }
    s = step(s, m.action);
  }
  return weight;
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

/** How a reading weighs the layouts it samples: how many, and each one's weight (1 for every layout: voids only). */
export interface Weighing {
  readonly layouts: number;
  weigh(world: GameState): number;
}

/** Reading the table: each off's chance, over sampled layouts, that the bidder's side takes it (a partner, tie-break). */
export function readOffs(
  s: GameState,
  c: Contract,
  offs: readonly Tile[],
  rng: RngState,
  how: Weighing,
): Map<Tile, number> {
  const worlds: [GameState, number][] = [];
  let r = rng;
  for (let w = 0; w < how.layouts; w++) {
    const got = layout(s, c, r);
    if (got === null) break;
    worlds.push([got[0], how.weigh(got[0])]);
    r = got[1];
  }
  const total = worlds.reduce((sum, [, weight]) => sum + weight, 0);
  const out = new Map<Tile, number>();
  for (const off of offs) {
    let score = 0;
    for (const [w, weight] of worlds) {
      const t = trickWith(w, off);
      score += weight * ((t.ours ? 1 : 0) + (t.partner ? 0.01 : 0));
    }
    out.set(off, total === 0 ? 0 : score / total);
  }
  return out;
}

/** The off a reading picks: its likeliest. */
const pickOf = (offs: readonly Tile[], read: ReadonlyMap<Tile, number>): Tile =>
  offs.reduce((a, b) => ((read.get(b) ?? 0) > (read.get(a) ?? 0) ? b : a));

/** One deal of hand `id` (with trump control, the bot's trump `c`): the choices at its first off lead. */
export function checkOne(id: number, game: number, c: Contract): OffTally {
  const hand = deepHand(id);
  const none = { ...NO_OFFS, trump: c.kind === "pip" ? String(c.pip) : "", games: 1 };
  const start = tableFor(DEEP_TN51, hand, id, game, LEVEL);
  const named = apply({ ...start, options: { ...start.options, playEveryTrick: true } }, 0, {
    type: "contract",
    contract: c,
  });
  const reached = named.ok ? toFirstOff(named.state, c) : null;
  const offs = reached === null ? [] : (reached.at.hands[0] ?? []).filter((t) => !isTrump(t, c));
  if (!named.ok || reached === null || offs.length < 2) return none;
  const rng = seedRng([id + 1, game + 1, MARK, 5]);
  const tells: Weighing = { layouts: TELL_LAYOUTS, weigh: (w) => fitOf(named.state, reached.moves, w) };
  return { ...none, ...scored(reached.at, c, offs, rng, tells) };
}

/** Who took the trick each way of choosing: true when the bidder's side did, and when a partner did. */
type Took = { readonly ours: boolean; readonly partner: boolean };
const NOBODY: Took = { ours: false, partner: false };
const one = (yes: boolean): number => (yes ? 1 : 0);

/** The choices scored on the real deal at the decision `s`: the counts of one game's decision. */
function scored(
  s: GameState,
  c: Contract,
  offs: readonly Tile[],
  rng: RngState,
  tells: Weighing,
): Omit<OffTally, "trump" | "games"> {
  const truth = offs.map((off) => trickWith(s, off));
  const took = (t: Tile): Took => truth[offs.indexOf(t)] ?? NOBODY;
  const read = readOffs(s, c, offs, rng, { layouts: LAYOUTS, weigh: () => 1 });
  const told = readOffs(s, c, offs, rng, tells);
  const [pick, tellPick] = [pickOf(offs, read), pickOf(offs, told)];
  const bot = botMove(s);
  const botOff = bot?.type === "play" && offs.includes(bot.tile) ? took(bot.tile) : null;
  const ours = truth.filter((t) => t.ours).length;
  const partner = truth.filter((t) => t.partner).length;
  return {
    decisions: 1,
    offs: offs.length,
    readSafe: one(took(pick).ours),
    randomSafe: ours,
    bestSafe: one(ours > 0),
    readPartner: one(took(pick).partner),
    randomPartner: partner,
    bestPartner: one(partner > 0),
    readSure: Math.round(100 * Math.min(1, read.get(pick) ?? 0)),
    botSafe: one(botOff?.ours === true),
    botPartner: one(botOff?.partner === true),
    botTrump: one(botOff === null),
    tellSafe: one(took(tellPick).ours),
    tellPartner: one(took(tellPick).partner),
    tellSure: Math.round(100 * Math.min(1, told.get(tellPick) ?? 0)),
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
  const d = t.decisions;
  return (
    `${d.toLocaleString()} off decisions. Our side took the trick: bot ${pct(t.botSafe, d)} (it led its last trump ` +
    `${pct(t.botTrump, d)}), reading voids ${pct(t.readSafe, d)}, reading play ${pct(t.tellSafe, d)}, random ` +
    `${pct(t.randomSafe, t.offs)}, best ${pct(t.bestSafe, d)}. A partner took it: bot ${pct(t.botPartner, d)}, ` +
    `voids ${pct(t.readPartner, d)}, play ${pct(t.tellPartner, d)}, random ${pct(t.randomPartner, t.offs)}. ` +
    `Sure of: voids ${pct(t.readSure, 100 * d)}, play ${pct(t.tellSure, 100 * d)}.`
  );
}
