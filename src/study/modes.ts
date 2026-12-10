// The study page's two modes (John, 2026-12-09): the sweep study of chosen hand shapes, and Deep mode's random hands.
// Each has its own hands, tallies, results file, storage and starting settings.

import { allCombos } from "./combos.ts";
import type { DeepTally } from "./deep.ts";
import { addDeep, DEEP_HANDS, NO_DEEP } from "./deep.ts";
import { deepCsv, fromDeepCsv } from "./deep-results.ts";
import type { Tally } from "./play.ts";
import { addTally, NO_GAMES } from "./play.ts";
import { fromCsv, toCsv } from "./results.ts";
import type { Counted, Mode, Tallies } from "./runner.ts";

export interface Kit<T extends Counted> extends Tallies<T> {
  readonly title: string;
  /** Hands numbered in this mode. */
  readonly total: number;
  /** Whether a night can finish every hand: false for Deep mode, which runs until paused. */
  readonly finite: boolean;
  readonly defaultGames: number;
  /** Where results and settings are kept. */
  readonly key: string;
  readonly file: string;
  read(text: string): Map<number, T>;
  write(results: ReadonlyMap<number, T>): string;
}

const combos = allCombos();

export const SWEEP: Kit<Tally> = {
  mode: "sweep",
  title: "Sweep study: chosen trump holdings, with a covered off or none, at all points",
  total: combos.length,
  finite: true,
  defaultGames: 50,
  none: NO_GAMES,
  add: addTally,
  key: "tn51-study",
  file: "tn51-study",
  read: fromCsv,
  write: (results) => toCsv(combos, results),
};

export const DEEP: Kit<DeepTally> = {
  mode: "deep",
  title: "Deep: random hands, the bot's trump, each deal played at 34, 37, 40, 43, 46 and 51",
  total: DEEP_HANDS,
  finite: false,
  defaultGames: 500,
  none: NO_DEEP,
  add: addDeep,
  key: "tn51-deep",
  file: "tn51-deep",
  read: fromDeepCsv,
  write: deepCsv,
};

export const kitOf = (mode: Mode): Kit<Tally> | Kit<DeepTally> => (mode === "deep" ? DEEP : SWEEP);
