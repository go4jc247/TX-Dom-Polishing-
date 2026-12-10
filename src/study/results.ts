// The study's results as a CSV file (John, 2026-12-09). Game N of a hand is the same deal on every phone, and each
// phone plays a hand's games from game 0 up, so two results for one hand differ only in how far they got: merging
// keeps the one with more games. A phone loads any results file (its own, another phone's, or a merged one) to
// mark that work done.

import type { Tile } from "../engine/tiles.ts";
import type { Combo } from "./combos.ts";
import type { Tally } from "./play.ts";
import type { Counted } from "./runner.ts";

export type Results = ReadonlyMap<number, Tally>;

const HEADER = "id,holding,trump,off,games,swept,lost_to_trump,lost_other,swept_pct";

const dashed = (t: Tile | null): string => (t === null ? "none" : `${t[0]}-${t[1]}`);

/** One hand's line. */
function line(combo: Combo, t: Tally): string {
  const pct = t.games === 0 ? "" : ((100 * t.swept) / t.games).toFixed(1);
  const cells = [combo.id, combo.holding.join(" "), combo.pip, dashed(combo.off), t.games, t.swept];
  return [...cells, t.lostToTrump, t.lostOther, pct].join(",");
}

/** Every hand played so far, in number order, with a header line. */
export function toCsv(combos: readonly Combo[], results: Results): string {
  const lines = combos.flatMap((c) => {
    const t = results.get(c.id);
    return t === undefined || t.games === 0 ? [] : [line(c, t)];
  });
  return [HEADER, ...lines].join("\n") + "\n";
}

const whole = (cell: string | undefined): number => {
  const n = Number(cell);
  return Number.isInteger(n) && n >= 0 ? n : -1;
};

/** The results in a CSV this page wrote; lines it can't read are skipped. */
export function fromCsv(text: string): Map<number, Tally> {
  const out = new Map<number, Tally>();
  for (const row of text.split(/\r?\n/).slice(1)) {
    const cells = row.split(",");
    const [id, games, swept, lostToTrump, lostOther] = [0, 4, 5, 6, 7].map((i) => whole(cells[i]));
    if ([id, games, swept, lostToTrump, lostOther].some((n) => n === undefined || n < 0)) continue;
    const t = { games: games ?? 0, swept: swept ?? 0, lostToTrump: lostToTrump ?? 0, lostOther: lostOther ?? 0 };
    if (t.swept + t.lostToTrump + t.lostOther === t.games) out.set(id ?? 0, t);
  }
  return out;
}

/** Two sets of results together: for each hand, whichever got further. */
export function merge<T extends Counted>(a: ReadonlyMap<number, T>, b: ReadonlyMap<number, T>): Map<number, T> {
  const out = new Map(a);
  for (const [id, t] of b) if (t.games > (out.get(id)?.games ?? 0)) out.set(id, t);
  return out;
}

/** How many of `ids` have at least `games` games. */
export function doneCount(ids: readonly number[], results: ReadonlyMap<number, Counted>, games: number): number {
  return ids.filter((id) => (results.get(id)?.games ?? 0) >= games).length;
}
