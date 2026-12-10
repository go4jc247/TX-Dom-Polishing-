// The study's off check (John, 2026-12-10): can reading the table pick the safest off? Tennessee 51 hands where the
// bidder has trump control (the trump double and two more trumps) play John's line: pull trumps while any are out,
// cash the extras, keep the last. When the bidder must first lead an off, the choices are compared on that deal: the
// current bot's own lead; reading the table by voids (who has shown a void), sampling layouts of the hidden tiles that
// fit and picking the off its side most often wins, its partner taking it the tie-break; reading the table by how
// everyone played as well (each layout counted by how well it explains every play so far: one where an opponent
// would have played the 7-7 to take the lead but didn't counts for little); any off at random; and the best off, known
// only from the real hands. Each choice's trick is played out by the bots: whether the bidder's side took it, and
// whether a partner did.

import type { Contract } from "../engine/core/contract.ts";
import { isTrump } from "../engine/core/contract.ts";
import type { RngState } from "../engine/rng.ts";
import { seedRng } from "../engine/rng.ts";
import type { Tile } from "../engine/tiles.ts";
import { apply } from "../engine/t42/game.ts";
import type { Action, GameState } from "../engine/t42/state.ts";
import { contractsFor, DEEP_TN51, deepHand, tableFor } from "./deep.ts";
import type { Made, Worlds } from "./offs-read.ts";
import {
  botMove,
  fitOf,
  guessed,
  hasControl,
  one,
  pickOf,
  readOffs,
  step,
  toFirstOff,
  trickWith,
  trumpLead,
  worldsOf,
} from "./offs-read.ts";

/** The bid the hands are played at: the lowest, as the check is about one trick, not the bid. */
const LEVEL = 34;
/** Layouts of the hidden tiles sampled to read the table at each decision: by voids, and by how everyone played. */
export const LAYOUTS = 24;
export const TELL_LAYOUTS = 48;
const MARK = 0x0f;
/** The bid a whole hand is scored against: the level of the earlier whole-hand test. */
const MADE_AT = 37;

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
  /**
   * Who holds the top tile still out that beats each off (John: is the prediction correct?): guesses made, right by
   * reading voids, right by reading play, and a blind guess among the seats that could hold it (hundredths, summed).
   */
  readonly guesses: number;
  readonly voidsGuess: number;
  readonly playGuess: number;
  readonly blindGuess: number;
  /**
   * The hand played to the end (John: does it make the bot stronger?): the bidder's side's points, and bids of
   * `MADE_AT` made, by the current bot all the way, and by John's line choosing offs by each reading.
   */
  readonly botPoints: number;
  readonly voidsPoints: number;
  readonly playPoints: number;
  readonly botMade: number;
  readonly voidsMade: number;
  readonly playMade: number;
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
  guesses: 0,
  voidsGuess: 0,
  playGuess: 0,
  blindGuess: 0,
  botPoints: 0,
  voidsPoints: 0,
  playPoints: 0,
  botMade: 0,
  voidsMade: 0,
  playMade: 0,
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

/** How a reading picks the off to lead at `s`, given every move since trump was named. */
type Picker = (s: GameState, moves: readonly Made[], offs: readonly Tile[]) => Tile;

/** Seat 0's move on John's line: pull trumps while any are out, keep the last, then lead the off `pick` chooses. */
function lineMove(s: GameState, c: Contract, moves: readonly Made[], pick: Picker): Action | undefined {
  if (s.turn !== 0 || s.trick.length !== 0) return botMove(s);
  const lead = trumpLead(s, c);
  if (lead !== null) return { type: "play", tile: lead };
  const offs = (s.hands[0] ?? []).filter((t) => !isTrump(t, c));
  const [only] = offs;
  if (offs.length > 1) return { type: "play", tile: pick(s, moves, offs) };
  return only === undefined ? botMove(s) : { type: "play", tile: only };
}

/** The bidder's side's points with the hand played to the end from `start`: by the bots, or on John's line. */
function playOut(start: GameState, c: Contract, pick: Picker | null): number {
  let s = start;
  const moves: Made[] = [];
  while (s.phase === "play") {
    const a = pick === null ? botMove(s) : lineMove(s, c, moves, pick);
    if (a === undefined) break;
    moves.push({ seat: s.turn, action: a });
    s = step(s, a);
  }
  return s.points[0];
}

/** The two readings as pickers for a hand played from `named`, each decision sampling its own layouts. */
function pickers(named: GameState, c: Contract, id: number, game: number): [Picker, Picker] {
  const rng = (moves: readonly Made[]): RngState => seedRng([id + 1, game + 1, MARK + 0x100, moves.length]);
  const byVoids: Picker = (s, moves, offs) =>
    pickOf(offs, readOffs(s, c, offs, worldsOf(s, c, rng(moves), { layouts: LAYOUTS, weigh: () => 1 })));
  const byPlay: Picker = (s, moves, offs) => {
    const weigh = (w: GameState): number => fitOf(named, moves, w);
    return pickOf(offs, readOffs(s, c, offs, worldsOf(s, c, rng(moves), { layouts: TELL_LAYOUTS, weigh })));
  };
  return [byVoids, byPlay];
}

/** The whole hand played three ways from `named`: the bidder's side's points and bids made. */
function wholeHand(named: GameState, c: Contract, id: number, game: number): Partial<OffTally> {
  const [byVoids, byPlay] = pickers(named, c, id, game);
  const [bot, voids, play] = [playOut(named, c, null), playOut(named, c, byVoids), playOut(named, c, byPlay)];
  const made = (points: number): number => one(points >= MADE_AT);
  return {
    botPoints: bot,
    voidsPoints: voids,
    playPoints: play,
    botMade: made(bot),
    voidsMade: made(voids),
    playMade: made(play),
  };
}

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
  const at = { named: named.state, ...reached };
  return {
    ...none,
    ...decided(at, c, offs, seedRng([id + 1, game + 1, MARK, 5])),
    ...wholeHand(at.named, c, id, game),
  };
}

/** The first off decision scored: the choices' tricks, and the guesses at who holds what. */
function decided(
  at: { named: GameState; at: GameState; moves: readonly Made[] },
  c: Contract,
  offs: readonly Tile[],
  rng: RngState,
): Partial<OffTally> {
  const read = worldsOf(at.at, c, rng, { layouts: LAYOUTS, weigh: () => 1 });
  const told = worldsOf(at.at, c, rng, { layouts: TELL_LAYOUTS, weigh: (w) => fitOf(at.named, at.moves, w) });
  const [guesses = 0, voidsGuess = 0, playGuess = 0, blindGuess = 0] = guessed(at.at, c, offs, read, told);
  return { ...scored(at.at, c, offs, read, told), guesses, voidsGuess, playGuess, blindGuess };
}

/** Who took the trick each way of choosing: true when the bidder's side did, and when a partner did. */
type Took = { readonly ours: boolean; readonly partner: boolean };
const NOBODY: Took = { ours: false, partner: false };

/** The choices scored on the real deal at the decision `s`: the counts of one game's decision. */
function scored(
  s: GameState,
  c: Contract,
  offs: readonly Tile[],
  readWorlds: Worlds,
  toldWorlds: Worlds,
): Partial<OffTally> {
  const truth = offs.map((off) => trickWith(s, off));
  const took = (t: Tile): Took => truth[offs.indexOf(t)] ?? NOBODY;
  const read = readOffs(s, c, offs, readWorlds);
  const told = readOffs(s, c, offs, toldWorlds);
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
    `Sure of: voids ${pct(t.readSure, 100 * d)}, play ${pct(t.tellSure, 100 * d)}. ` +
    `Who holds the top tile that beats the off, guessed right: voids ${pct(t.voidsGuess, t.guesses)}, play ` +
    `${pct(t.playGuess, t.guesses)}, blind ${pct(t.blindGuess, 100 * t.guesses)}. ` +
    `Whole hand, points and ${MADE_AT} bids made: bot ${(t.botPoints / d).toFixed(1)}, ${pct(t.botMade, d)}; ` +
    `line with voids ${(t.voidsPoints / d).toFixed(1)}, ${pct(t.voidsMade, d)}; line with play ` +
    `${(t.playPoints / d).toFixed(1)}, ${pct(t.playMade, d)}.`
  );
}
