// Deep mode's results file (John, 2026-12-09): one line per hand with its tiles, the bot's trump, the games played,
// how many were made at each bid level, and the runner-up trump tried on the same deals with its results. Like the sweep study's, game G of a hand is the same deal on every phone, so
// merging keeps whichever result for a hand got further.

import type { Tile } from "../engine/tiles.ts";
import type { DeepTally } from "./deep.ts";
import { deepHand, LEVELS } from "./deep.ts";

/** What a Deep results file needs of its game: the bid levels and each hand's tiles. */
export interface DeepFile {
  readonly levels: readonly number[];
  hand(id: number): readonly Tile[];
}

const TN51_FILE: DeepFile = { levels: LEVELS, hand: (id) => deepHand(id) };

const columns = (name: string, levels: readonly number[]): string[] => levels.map((l) => `${name}_${l}`);

/** Every hand played so far, in number order, with a header line. Per level: made with the bot's trump; then the
 * games where a runner-up was also tried, the bot's trump's makes in those games, and the runner-up's. */
export function deepCsv(results: ReadonlyMap<number, DeepTally>, file: DeepFile = TN51_FILE): string {
  const l = file.levels;
  const header = ["id", "hand", "trump", "games", ...columns("made", l), "trump2"];
  const extra = [...columns("tried", l), ...columns("top", l), ...columns("second", l)];
  const ids = [...results.keys()].sort((a, b) => a - b);
  const lines = ids.flatMap((id) => {
    const t = results.get(id);
    if (t === undefined || t.games === 0) return [];
    const runner = l.map((_, i) => [t.split[i] ?? 0, t.top[i] ?? 0, t.second[i] ?? 0]);
    const cells = [...runner.map((r) => r[0]), ...runner.map((r) => r[1]), ...runner.map((r) => r[2])];
    return [[id, file.hand(id).join(" "), t.trump, t.games, ...t.made, t.trump2, ...cells].join(",")];
  });
  return [[...header, ...extra].join(","), ...lines].join("\n") + "\n";
}

const counts = (cells: readonly string[]): number[] | null => {
  const numbers = cells.map(Number);
  return numbers.every((n) => Number.isInteger(n) && n >= 0) ? numbers : null;
};

/** The runner-up counts of a line, zero in 15.71's layout (which has none); null if they can't be read. */
function runnerCells(cells: readonly string[], k: number): number[] | null {
  if (cells.length === 4 + k) return Array.from({ length: 3 * k }, () => 0);
  return cells.length === 5 + 4 * k ? counts(cells.slice(5 + k)) : null;
}

/** Whether a tally's counts are possible: no more made than played. */
function fits(t: DeepTally): boolean {
  const within = (row: readonly number[], of: (i: number) => number): boolean => row.every((m, i) => m <= of(i));
  const tried = (i: number): number => t.split[i] ?? 0;
  return within([...t.made, ...t.split], () => t.games) && within(t.top, tried) && within(t.second, tried);
}

/** One line of a Deep CSV, in this version's layout or 15.71's; null if it can't be read. */
function lineOf(cells: readonly string[], levels: readonly number[]): [number, DeepTally] | null {
  const k = levels.length;
  const [idCell = "", , trump = "", gamesCell = ""] = cells;
  const head = counts([idCell, gamesCell, ...cells.slice(4, 4 + k)]);
  const runner = runnerCells(cells, k);
  if (head === null || runner === null) return null;
  const [id = 0, games = 0, ...made] = head;
  const t: DeepTally = {
    trump,
    trump2: cells.length === 4 + k ? "" : String(cells[4 + k]),
    games,
    made,
    split: runner.slice(0, k),
    top: runner.slice(k, 2 * k),
    second: runner.slice(2 * k),
  };
  return fits(t) ? [id, t] : null;
}

/** The results in a Deep CSV this page wrote; lines it can't read are skipped. */
export function fromDeepCsv(text: string, levels: readonly number[] = LEVELS): Map<number, DeepTally> {
  const out = new Map<number, DeepTally>();
  for (const row of text.split(/\r?\n/).slice(1)) {
    const line = lineOf(row.split(","), levels);
    if (line !== null) out.set(...line);
  }
  return out;
}
