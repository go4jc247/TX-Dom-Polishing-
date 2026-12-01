// Prints a match between two bots (match.ts): games won by each with a 95% interval, how each bids and how its
// contracts fare, and how long each takes to decide a move.
// Run: node tools/bot-match.ts <t42|tn51|moon> [games] [bot A] [bot B]   (bots: today, search, baseline; `today` by
// default)

import { chooseAction } from "../src/engine/ai/bot.ts";
import { isGameId } from "../src/engine/games.ts";
import { loadBaseline } from "./baseline.ts";
import type { Bot, BotTally, MatchResult, Timing } from "./match.ts";
import { playMatch } from "./match.ts";

/**
 * The bots a match can name: today's, the baseline (today's as of 2026-12-01) where git has it, and `search`, kept as
 * a name for today's since R-042 wired its search play (search-play.ts) into Texas 42's trump hands.
 */
async function namedBots(): Promise<{ readonly [name: string]: Bot }> {
  const baseline = await loadBaseline();
  const today = { today: chooseAction, search: chooseAction };
  if ("bot" in baseline) return { ...today, baseline: baseline.bot };
  console.error(baseline.missing);
  return today;
}

const BIG_NAME = { t42: "84", tn51: "102", moon: "shoot" } as const;

function percent(part: number, whole: number): string {
  return whole === 0 ? "-" : `${((100 * part) / whole).toFixed(1)}%`;
}

function madeOf(made: number, of: number): string {
  return `${of} (${percent(made, of)} made)`;
}

/** Decision times in the play of a hand: median, 95th percentile and the longest. */
function playTimes(ms: readonly number[]): string {
  const sorted = [...ms].sort((x, y) => x - y);
  const at = (p: number): string =>
    (sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0).toFixed(2);
  return `p50 ${at(0.5)} p95 ${at(0.95)} max ${at(1)}`;
}

function rows(result: MatchResult): [string, (tally: BotTally, time: Timing) => string][] {
  return [
    ["games won", (t) => `${t.wins} (${percent(t.wins, result.games)})`],
    ["bid rate", (t) => percent(t.bids, t.bidTurns)],
    ["average bid", (t) => (t.pointBids === 0 ? "-" : (t.pointBidTotal / t.pointBids).toFixed(2))],
    ["contracts", (t) => madeOf(t.made, t.contracts)],
    [BIG_NAME[result.game], (t) => madeOf(t.bigMade, t.big)],
    ["Nello", (t) => madeOf(t.nelloMade, t.nello)],
    ["ms a move", (_, time) => `${(time.totalMs / time.decisions).toFixed(3)} (max ${time.maxMs.toFixed(1)})`],
    ["ms a play", (_, time) => playTimes(time.playMs)],
  ];
}

function table(result: MatchResult, names: readonly [string, string]): string {
  const width = 36;
  const lines = [`${"".padEnd(14)}${`A: ${names[0]}`.padEnd(width)}B: ${names[1]}`];
  for (const [label, cell] of rows(result)) {
    lines.push(`${label.padEnd(14)}${cell(result.a, result.time[0]).padEnd(width)}${cell(result.b, result.time[1])}`);
  }
  const { mean, low, high } = result.share;
  const share = (x: number): string => (100 * x).toFixed(1);
  lines.push(
    `A's share of games: ${share(mean)}% (95% interval ${share(low)}-${share(high)}%)`,
    `all passed (thrown in): ${percent(result.thrownIn, result.hands)} of ${result.hands} hands`,
  );
  return lines.join("\n");
}

async function main(): Promise<void> {
  const [game, games = "1000", a = "today", b = "today"] = process.argv.slice(2);
  const bots = await namedBots();
  const botA = bots[a];
  const botB = bots[b];
  if (!isGameId(game) || botA === undefined || botB === undefined || !(Number(games) > 0)) {
    console.error(`usage: node tools/bot-match.ts <t42|tn51|moon> [games] [bot A] [bot B]; bots: ${Object.keys(bots)}`);
    process.exitCode = 2;
    return;
  }
  const start = performance.now();
  const result = playMatch({ game, games: Number(games), a: botA, b: botB });
  const seconds = ((performance.now() - start) / 1000).toFixed(1);
  console.log(`${game}: ${result.games} games on ${result.deals} deals, every seating of A and B (${seconds} s)`);
  console.log(table(result, [a, b]));
}

await main();
