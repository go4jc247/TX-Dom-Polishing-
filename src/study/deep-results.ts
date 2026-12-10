// Deep mode's results file (John, 2026-12-09): one line per hand with its tiles, the bot's trump, the games played and
// how many were made at each bid level. Like the sweep study's, game G of a hand is the same deal on every phone, so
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

/** Every hand played so far, in number order, with a header line. */
export function deepCsv(results: ReadonlyMap<number, DeepTally>, file: DeepFile = TN51_FILE): string {
  const header = ["id", "hand", "trump", "games", ...file.levels.map((l) => `made_${l}`)].join(",");
  const ids = [...results.keys()].sort((a, b) => a - b);
  const lines = ids.flatMap((id) => {
    const t = results.get(id);
    if (t === undefined || t.games === 0) return [];
    return [[id, file.hand(id).join(" "), t.trump, t.games, ...t.made].join(",")];
  });
  return [header, ...lines].join("\n") + "\n";
}

/** The results in a Deep CSV this page wrote; lines it can't read are skipped. */
export function fromDeepCsv(text: string, levels: readonly number[] = LEVELS): Map<number, DeepTally> {
  const out = new Map<number, DeepTally>();
  for (const row of text.split(/\r?\n/).slice(1)) {
    const cells = row.split(",");
    const numbers = [0, 3, ...levels.map((_, i) => 4 + i)].map((i) => Number(cells[i]));
    if (cells.length !== 4 + levels.length || !numbers.every((n) => Number.isInteger(n) && n >= 0)) continue;
    const [id = 0, games = 0, ...made] = numbers;
    if (made.every((m) => m <= games)) out.set(id, { trump: cells[2] ?? "", games, made });
  }
  return out;
}
