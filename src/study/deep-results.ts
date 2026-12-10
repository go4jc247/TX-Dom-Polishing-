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
  /** Moon: the hand's widows (or widow and discard options) in the order their made counts are kept, level by level. */
  widows?: (id: number) => readonly string[];
  /** How many of them there are: Moon's 15 widows, or the discard check's 120 options. */
  readonly slots?: number;
}

/** Widows (or options) per hand in a file that keeps them, else none. */
const widowCount = (file: DeepFile): number => (file.widows === undefined ? 0 : (file.slots ?? 0));

const TN51_FILE: DeepFile = { levels: LEVELS, hand: (id) => deepHand(id) };

const columns = (name: string, levels: readonly number[]): string[] => levels.map((l) => `${name}_${l}`);

/** Every hand played so far, in number order, with a header line. Per level: made with the bot's trump; then the
 * games where a runner-up was also tried, the bot's trump's makes in those games, and the runner-up's. */
export function deepCsv(results: ReadonlyMap<number, DeepTally>, file: DeepFile = TN51_FILE): string {
  const l = file.levels;
  const header = ["id", "hand", "trump", "games", ...columns("made", l), "trump2"];
  const slots = Array.from({ length: widowCount(file) }, (_, w) => columns(`w${w + 1}`, l)).flat();
  const extra = [
    ...columns("tried", l),
    ...columns("top", l),
    ...columns("second", l),
    ...(slots.length ? ["widows", ...slots, "choices"] : []),
  ];
  const ids = [...results.keys()].sort((a, b) => a - b);
  const lines = ids.flatMap((id) => {
    const t = results.get(id);
    if (t === undefined || t.games === 0) return [];
    const runner = l.map((_, i) => [t.split[i] ?? 0, t.top[i] ?? 0, t.second[i] ?? 0]);
    const cells = [...runner.map((r) => r[0]), ...runner.map((r) => r[1]), ...runner.map((r) => r[2])];
    const widows = file.widows === undefined ? [] : [file.widows(id).join(" "), ...t.widows, t.choices.join(" ")];
    return [[id, file.hand(id).join(" "), t.trump, t.games, ...t.made, t.trump2, ...cells, ...widows].join(",")];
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
  return cells.length >= 5 + 4 * k ? counts(cells.slice(5 + k, 5 + 4 * k)) : null;
}

/**
 * A line's per-widow counts, after the runner-up's columns and the widows' names, and the bot's choices after them
 * (missing in 15.74's files); null if they don't fit.
 */
function widowCells(cells: readonly string[], k: number, slots: number): [number[], string[]] | null {
  const from = 5 + 4 * k + (slots > 0 ? 1 : 0);
  if (slots === 0) return cells.length === 5 + 4 * k || cells.length === 4 + k ? [[], []] : null;
  const end = from + slots * k;
  if (cells.length !== end && cells.length !== end + 1) return null;
  const numbers = counts(cells.slice(from, end));
  const choices = cells[end] === undefined || cells[end] === "" ? [] : cells[end].split(" ");
  return numbers === null ? null : [numbers, choices];
}

/** Whether a tally's counts are possible: no more made than played. */
function fits(t: DeepTally): boolean {
  const within = (row: readonly number[], of: (i: number) => number): boolean => row.every((m, i) => m <= of(i));
  const tried = (i: number): number => t.split[i] ?? 0;
  return within([...t.made, ...t.split], () => t.games) && within(t.top, tried) && within(t.second, tried);
}

/** One line of a Deep CSV, in this version's layout or 15.71's; null if it can't be read. */
function lineOf(cells: readonly string[], file: DeepFile): [number, DeepTally] | null {
  const k = file.levels.length;
  const head = counts([cells[0], cells[3], ...cells.slice(4, 4 + k)].map(String));
  const [runner, widows] = [runnerCells(cells, k), widowCells(cells, k, widowCount(file))];
  if (head === null || runner === null || widows === null) return null;
  const [id = 0, games = 0, ...made] = head;
  const t: DeepTally = {
    trump: String(cells[2]),
    trump2: cells.length > 4 + k ? String(cells[4 + k]) : "",
    games,
    made,
    split: runner.slice(0, k),
    top: runner.slice(k, 2 * k),
    second: runner.slice(2 * k),
    widows: widows[0],
    choices: widows[1],
  };
  return fits(t) ? [id, t] : null;
}

/** The results in a Deep CSV this page wrote; lines it can't read are skipped. */
export function fromDeepCsv(text: string, file: DeepFile = TN51_FILE): Map<number, DeepTally> {
  const out = new Map<number, DeepTally>();
  for (const row of text.split(/\r?\n/).slice(1)) {
    const line = lineOf(row.split(","), file);
    if (line !== null) out.set(...line);
  }
  return out;
}
