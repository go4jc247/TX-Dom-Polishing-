// Deep mode's results file (John, 2026-12-09): one line per hand with its tiles, the bot's trump, the games played and
// how many were made at each bid level. Like the sweep study's, game G of a hand is the same deal on every phone, so
// merging keeps whichever result for a hand got further.

import type { DeepTally } from "./deep.ts";
import { deepHand, LEVELS } from "./deep.ts";

const HEADER = ["id", "hand", "trump", "games", ...LEVELS.map((l) => `made_${l}`)].join(",");

/** Every hand played so far, in number order, with a header line. */
export function deepCsv(results: ReadonlyMap<number, DeepTally>): string {
  const ids = [...results.keys()].sort((a, b) => a - b);
  const lines = ids.flatMap((id) => {
    const t = results.get(id);
    if (t === undefined || t.games === 0) return [];
    return [[id, deepHand(id).join(" "), t.trump, t.games, ...t.made].join(",")];
  });
  return [HEADER, ...lines].join("\n") + "\n";
}

/** The results in a Deep CSV this page wrote; lines it can't read are skipped. */
export function fromDeepCsv(text: string): Map<number, DeepTally> {
  const out = new Map<number, DeepTally>();
  for (const row of text.split(/\r?\n/).slice(1)) {
    const cells = row.split(",");
    const numbers = [0, 3, ...LEVELS.map((_, i) => 4 + i)].map((i) => Number(cells[i]));
    if (cells.length !== 4 + LEVELS.length || !numbers.every((n) => Number.isInteger(n) && n >= 0)) continue;
    const [id = 0, games = 0, ...made] = numbers;
    if (made.every((m) => m <= games)) out.set(id, { trump: cells[2] ?? "", games, made });
  }
  return out;
}
