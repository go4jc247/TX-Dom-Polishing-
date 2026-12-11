// The study's Texas Moon check-up (John, 2026-12-10): one run for the two gaps the Moon studies left. When the bot
// names no trump, the discard check found other choices made the bid far more often (16 points at 5 and 6 tricks);
// and on suit hands the bot's widow choice sat 4 to 5 points under the best, which may be only the luck of picking the
// best of eight. So, on deals none of the earlier studies played: every widow and bid where the bot names no trump,
// and one widow per hand at 5 and 6 tricks where it names a suit. Each is played nine ways: each of the eight discards
// (the widow back, or any of the hand's seven) with the bot naming trump, and the bot's own discard naming its second
// choice of trump instead. Even and odd deals are kept apart, so a best choice found on one half can be fairly tested
// on the other.

import { chooseAction } from "../engine/ai/bot.ts";
import { chanceOf, prospects } from "../engine/ai/moon/judge.ts";
import { MOON_BIDDING } from "../engine/ai/moon/weights.ts";
import type { Contract } from "../engine/core/contract.ts";
import type { Tile } from "../engine/tiles.ts";
import { applyMoon } from "../engine/moon/game.ts";
import type { MoonState } from "../engine/moon/state.ts";
import { moonView } from "../engine/moon/view.ts";
import { MOON_LEVELS, moonChoices, moonHand, playOn, tableFor, WIDOWS } from "./deep-moon.ts";
import { DISCARDS, optionOf } from "./moon-check.ts";

/** Deals start here, past every deal the earlier Moon studies played. */
const FRESH = 10_000;
/** The bids the suit hands are rechecked at: where the gap showed. */
const RECHECK_LEVELS: readonly number[] = [5, 6];
/** Ways each case is played: the eight discards, then the bot's discard with its second trump. */
export const WAYS = DISCARDS + 1;

export interface CheckupTally {
  readonly games: number;
  /** The cases played: "widow.bid.nt" or "widow.bid.suit", then the bot's own discard (0 the widow back, 1-7 a tile). */
  readonly cases: readonly string[];
  /** Made counts: case by case, way by way, even deals then odd. */
  readonly made: readonly number[];
}

export const NO_CHECKUP: CheckupTally = { games: 0, cases: [], made: [] };

export function addCheckup(a: CheckupTally, b: CheckupTally): CheckupTally {
  const cases = a.cases.length > 0 ? a.cases : b.cases;
  const n = Math.max(a.made.length, b.made.length);
  const made = Array.from({ length: n }, (_, i) => (a.made[i] ?? 0) + (b.made[i] ?? 0));
  return { games: a.games + b.games, cases, made };
}

/** Hand `id`'s cases, from the bot's own choices: every no-trump choice, and widow `id` mod 15 at 5 and 6 tricks. */
export function casesOf(id: number): string[] {
  const hand = moonHand(id);
  const choices = moonChoices(id);
  const k = MOON_LEVELS.length;
  return choices.flatMap((choice, i) => {
    const [widow, level] = [Math.floor(i / k), MOON_LEVELS[i % k] ?? 0];
    const nt = choice.endsWith("/noTrump");
    const recheck = !nt && widow === id % WIDOWS && RECHECK_LEVELS.includes(level);
    return nt || recheck ? [`${widow}.${level}.${nt ? "nt" : "suit"}.${optionOf(hand, choice)}`] : [];
  });
}

/** The trump the bot rates next after its own pick, with the widow settled; undefined if it has none. */
function secondTrump(state: MoonState): Contract | undefined {
  const seen = moonView(state, 0);
  const pick = chooseAction(seen);
  const bid = state.high?.bid;
  if (pick?.type !== "contract" || bid === undefined || bid === null || seen.widow === null) return undefined;
  const others = seen.legal.flatMap((a) =>
    a.type === "contract" && a.contract.kind !== "nello" && JSON.stringify(a.contract) !== JSON.stringify(pick.contract)
      ? [a.contract]
      : [],
  );
  const judged = prospects(MOON_BIDDING, { tiles: seen.hand, shown: seen.widow }, others);
  const best = judged.reduce<(typeof judged)[number] | undefined>(
    (a, b) => (a === undefined || chanceOf(MOON_BIDDING, b, bid) > chanceOf(MOON_BIDDING, a, bid) ? b : a),
    undefined,
  );
  return best?.contract;
}

/** Whether way `way` made the bid on the deal: a discard with the bot naming trump, or the bot's with its second. */
function madeWay(start: MoonState, hand: readonly Tile[], way: number, botDiscard: number): boolean {
  const discard = way < DISCARDS ? way : botDiscard;
  const tile = hand[discard - 1];
  const moved = applyMoon(start, 0, discard === 0 || tile === undefined ? { type: "keep" } : { type: "swap", tile });
  if (!moved.ok) throw new Error(`the check-up's widow move was refused: ${moved.message}`);
  if (way < DISCARDS) return playOn(moved.state, null).result?.made === true;
  const atTrump = playOn(moved.state, "contract");
  const second = secondTrump(atTrump);
  if (second === undefined) return false;
  const named = applyMoon(atTrump, 0, { type: "contract", contract: second });
  if (!named.ok) throw new Error(`the check-up's trump was refused: ${named.message}`);
  return playOn(named.state, null).result?.made === true;
}

/** Games `from` up to `to` of Moon hand `id`: every case, every way, on fresh deals. */
export function playCheckup(id: number, from: number, to: number): CheckupTally {
  const hand = moonHand(id);
  const cases = casesOf(id);
  const made = Array.from({ length: cases.length * WAYS * 2 }, () => 0);
  for (let g = from; g < to; g++)
    cases.forEach((key, c) => {
      const [widow = 0, level = 0, , bot = 0] = key.split(".").map(Number);
      const start = tableFor(hand, id, WIDOWS * (FRESH + g) + widow, level);
      for (let way = 0; way < WAYS; way++) {
        const at = (c * WAYS + way) * 2 + (g % 2);
        if (madeWay(start, hand, way, bot)) made[at] = (made[at] ?? 0) + 1;
      }
    });
  return { games: to - from, cases, made };
}

/** The check-up's results file: one line per hand, its tiles, games, cases and made counts. */
export function checkupCsv(results: ReadonlyMap<number, CheckupTally>): string {
  const ids = [...results.keys()].sort((a, b) => a - b);
  const lines = ids.flatMap((id) => {
    const t = results.get(id);
    return t === undefined || t.games === 0
      ? []
      : [[id, moonHand(id).join(" "), t.games, t.cases.join(" "), t.made.join(" ")].join(",")];
  });
  return [["id", "hand", "games", "cases", "made"].join(","), ...lines].join("\n") + "\n";
}

/** The results in a check-up file; lines it can't read are skipped. */
export function fromCheckupCsv(text: string): Map<number, CheckupTally> {
  const out = new Map<number, CheckupTally>();
  for (const row of text.split(/\r?\n/).slice(1)) {
    const [id, , games, cases = "", made = ""] = row.split(",");
    const keys = cases === "" ? [] : cases.split(" ");
    const counts = made === "" ? [] : made.split(" ").map(Number);
    const numbers = [Number(id), Number(games), ...counts];
    const fits = counts.length === keys.length * WAYS * 2 && numbers.every((n) => Number.isInteger(n) && n >= 0);
    if (fits) out.set(Number(id), { games: Number(games), cases: keys, made: counts });
  }
  return out;
}

/** One kind of case summed: deals, and makes by the bot, the widow back, the second trump, and the best way. */
interface Score {
  deals: number;
  bot: number;
  keep: number;
  second: number;
  /** The best way picked on one half of the deals and scored on the other: a fair best. */
  fair: number;
  /** The best way in hindsight on all the deals: flattered by luck. */
  hindsight: number;
}

const NO_SCORE: Score = { deals: 0, bot: 0, keep: 0, second: 0, fair: 0, hindsight: 0 };

/** A case's score: `even` and `odd` are its ways' made counts on each half. */
function scoreCase(even: readonly number[], odd: readonly number[], bot: number, games: number): Score {
  const all = even.map((e, w) => e + (odd[w] ?? 0));
  const best = (half: readonly number[]): number => half.indexOf(Math.max(...half.slice(0, DISCARDS)));
  return {
    deals: games,
    bot: all[bot] ?? 0,
    keep: all[0] ?? 0,
    second: all[DISCARDS] ?? 0,
    fair: (odd[best(even)] ?? 0) + (even[best(odd)] ?? 0),
    hindsight: Math.max(...all.slice(0, DISCARDS)),
  };
}

function scoresOf(results: ReadonlyMap<number, CheckupTally>, kind: string): Score {
  let s = NO_SCORE;
  for (const t of results.values())
    t.cases.forEach((key, c) => {
      const [, , k, bot = "0"] = key.split(".");
      if (k !== kind) return;
      const ways = Array.from({ length: WAYS }, (_, w) => (c * WAYS + w) * 2);
      const one = scoreCase(
        ways.map((at) => t.made[at] ?? 0),
        ways.map((at) => t.made[at + 1] ?? 0),
        Number(bot),
        t.games,
      );
      s = Object.fromEntries(Object.entries(s).map(([f, v]) => [f, v + one[f as keyof Score]])) as unknown as Score;
    });
  return s;
}

/** The check-up's score so far, no-trump cases and suit rechecks. */
export function checkupSummary(results: ReadonlyMap<number, CheckupTally>): string {
  const line = (title: string, s: Score): string => {
    const pct = (n: number): string => `${Math.round((100 * n) / Math.max(1, s.deals))}%`;
    return (
      `${title}: ${s.deals.toLocaleString()} deals. Made: bot ${pct(s.bot)}, widow back ${pct(s.keep)}, its second ` +
      `trump ${pct(s.second)}, best discard (fair) ${pct(s.fair)}, best in hindsight ${pct(s.hindsight)}.`
    );
  };
  return `${line("When the bot names no trump", scoresOf(results, "nt"))} ${line("Suit hands at 5 and 6", scoresOf(results, "suit"))}`;
}
