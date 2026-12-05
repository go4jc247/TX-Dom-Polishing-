// Prints a match between two bots (match.ts): games won by each with a 95% interval, how each bids and how its
// contracts fare (by level and contract), marks a hand, and how long each takes to decide a move. A long match can be
// played in parts at once, each part a process of its own on its own deals, joined at the end.
// Run: node tools/bot-match.ts <t42|tn51|moon> [games] [bot A] [bot B] [parts]   (bots: today, search, stage2, prer059,
// baseline, or the bots at any commit as @<full hash>; `today` by default; parts: processes, 1 by default)

import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chooseAction } from "../src/engine/ai/bot.ts";
import type { GameId } from "../src/engine/games.ts";
import { isGameId } from "../src/engine/games.ts";
import { BASELINE_COMMIT, loadBotAt, PRE_R059_COMMIT, STAGE2_COMMIT } from "./baseline.ts";
import type { Bot, BotTally, MatchResult, Timing } from "./match.ts";
import { joinMatches, playMatch } from "./match.ts";

/**
 * The bots a match can name: today's; `search`, kept as a name for today's since R-042 wired its search play into
 * Texas 42's trump hands; and, where git has them, `baseline` (the bots as of 2026-12-01, before R-042), `stage2`
 * (R-042 stage 2: search play with the old bidding) and `prer059` (before R-059's larger budget for tricks 1 and 2).
 */
async function namedBots(): Promise<{ readonly [name: string]: Bot }> {
  const bots: { [name: string]: Bot } = { today: chooseAction, search: chooseAction };
  for (const [name, commit] of [
    ["baseline", BASELINE_COMMIT],
    ["stage2", STAGE2_COMMIT],
    ["prer059", PRE_R059_COMMIT],
  ] as const) {
    const loaded = await loadBotAt(commit);
    if ("bot" in loaded) bots[name] = loaded.bot;
    else console.error(loaded.missing);
  }
  return bots;
}

/** A bot by name: one of `bots`, or the bots at any commit as `@<full hash>` (two versions of a change, say). */
async function botNamed(bots: { readonly [name: string]: Bot }, name: string): Promise<Bot | undefined> {
  if (bots[name] !== undefined || !/^@[0-9a-f]{40}$/.test(name)) return bots[name];
  const loaded = await loadBotAt(name.slice(1));
  if ("bot" in loaded) return loaded.bot;
  console.error(loaded.missing);
  return undefined;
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
    ["marks a hand", (t) => (t.marks / result.hands).toFixed(3)],
    ["ms a move", (_, time) => `${(time.totalMs / time.decisions).toFixed(3)} (max ${time.maxMs.toFixed(1)})`],
    ["ms a play", (_, time) => playTimes(time.playMs)],
  ];
}

/** A level's place in a list: points or tricks in order, then mark bids, each before its Nello. */
function levelOrder(level: string): number {
  const marks = /^(\d+)x/.exec(level);
  const number = marks !== null ? 100 + Number(marks[1]) : Number.parseInt(level, 10);
  return (Number.isNaN(number) ? 1000 : number) * 2 + Number(level.includes("Nello"));
}

/** Bids made by level, and contracts played and made by level and contract, for one bot. */
function byLevel(name: string, tally: BotTally): string[] {
  const order = (x: string, y: string): number => levelOrder(x) - levelOrder(y) || x.localeCompare(y);
  const bids = Object.keys(tally.bidsAt)
    .sort(order)
    .map((level) => `${level}: ${tally.bidsAt[level]}`);
  const played = Object.keys(tally.playedAt)
    .sort(order)
    .map((key) => {
      const [n, made] = tally.playedAt[key] ?? [0, 0];
      return `${key}: ${madeOf(made, n)}`;
    });
  return [`${name} bids by level: ${bids.join(", ")}`, `${name} contracts by level and contract: ${played.join(", ")}`];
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
    ...byLevel(`A (${names[0]})`, result.a),
    ...byLevel(`B (${names[1]})`, result.b),
  );
  return lines.join("\n");
}

/** Plays the match in `parts` processes at once, each on its own deals, and joins their results. */
async function inParts(args: readonly string[], games: number, parts: number, perDeal: number): Promise<MatchResult> {
  const run = promisify(execFile);
  const self = fileURLToPath(import.meta.url);
  const deals = Math.floor(games / perDeal);
  const each = Math.ceil(deals / parts);
  const started: Promise<{ stdout: string }>[] = [];
  for (let first = 1; first <= deals; first += each) {
    const part = [self, ...args, "--part", String(first), String(perDeal * Math.min(each, deals - first + 1))];
    started.push(run(process.execPath, part, { maxBuffer: 1 << 30 }));
  }
  const done = await Promise.all(started);
  return joinMatches(done.map(({ stdout }) => JSON.parse(stdout) as MatchResult));
}

/** A match as the command line names it. */
interface Named {
  readonly game: GameId;
  readonly games: number;
  readonly names: readonly [string, string];
  readonly bots: readonly [Bot, Bot];
  readonly parts: number;
}

/** The match `args` name, or null (with the usage printed) when they don't name one. */
async function namedMatch(args: readonly string[]): Promise<Named | null> {
  const [game, games = "1000", a = "today", b = "today", parts = "1"] = args;
  const bots = await namedBots();
  const botA = await botNamed(bots, a);
  const botB = await botNamed(bots, b);
  if (isGameId(game) && botA !== undefined && botB !== undefined && Number(games) > 0)
    return { game, games: Number(games), names: [a, b], bots: [botA, botB], parts: Number(parts) };
  console.error(
    `usage: node tools/bot-match.ts <t42|tn51|moon> [games] [bot A] [bot B] [parts]; bots: ${Object.keys(bots)}`,
  );
  process.exitCode = 2;
  return null;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const part = argv.indexOf("--part");
  const match = await namedMatch(part < 0 ? argv : argv.slice(0, part));
  if (match === null) return;
  const { game, games, names, bots, parts } = match;
  if (part >= 0) {
    const [first = 1, partGames = 0] = argv.slice(part + 1).map(Number);
    process.stdout.write(
      JSON.stringify(playMatch({ game, games: partGames, a: bots[0], b: bots[1], firstDeal: first })),
    );
    return;
  }
  const start = performance.now();
  const result =
    parts > 1
      ? await inParts([game, String(games), ...names], games, parts, game === "moon" ? 6 : 2)
      : playMatch({ game, games, a: bots[0], b: bots[1] });
  const seconds = ((performance.now() - start) / 1000).toFixed(1);
  console.log(`${game}: ${result.games} games on ${result.deals} deals, every seating of A and B (${seconds} s)`);
  console.log(table(result, names));
}

await main();
