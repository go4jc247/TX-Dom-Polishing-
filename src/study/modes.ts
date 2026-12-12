// The study page's modes (John, 2026-12-09): the sweep study of chosen Tennessee 51 hand shapes, and Deep mode's random hands
// for Tennessee 51, Texas 42 and Texas Moon.
// Each has its own hands, tallies, results file, storage and starting settings.

import { allCombos } from "./combos.ts";
import type { DeepTally } from "./deep.ts";
import { addDeep, DEEP_HANDS, DEEP_T42, DEEP_TN51, deepHand, noDeep } from "./deep.ts";
import { MOON_LEVELS, moonHand, moonWidows, WIDOWS } from "./deep-moon.ts";
import { OPTIONS, optionNames } from "./moon-check.ts";
import type { CheckupTally } from "./moon-checkup.ts";
import type { TuneTally } from "./moon-tune.ts";
import {
  addTune,
  brainBefore,
  fromTuneCsv,
  NO_TUNE,
  ROUNDS,
  roundOf,
  SLOTS,
  tuneCsv,
  tuneSummary,
} from "./moon-tune.ts";
import { addCheckup, checkupCsv, checkupSummary, fromCheckupCsv, NO_CHECKUP } from "./moon-checkup.ts";
import type { OffTally } from "./offs.ts";
import { addOffs, fromOffsCsv, NO_OFFS, offsCsv, offsSummary } from "./offs.ts";
import type { DeepFile } from "./deep-results.ts";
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
  /** A line of the results so far, shown under the progress (the off check's score); none in other modes. */
  summary?(results: ReadonlyMap<number, T>): string;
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

/** A Deep mode kit for one game. */
function deepKit(mode: Mode, title: string, games: number, key: string, file: DeepFile): Kit<DeepTally> {
  return {
    mode,
    title,
    total: DEEP_HANDS,
    finite: false,
    defaultGames: games,
    none: noDeep(file.levels, file.slots ?? 0),
    add: addDeep,
    key,
    file: key,
    read: (text) => fromDeepCsv(text, file),
    write: (results) => deepCsv(results, file),
  };
}

export const DEEP = deepKit(
  "deep",
  "Tennessee 51 Deep: random hands, the bot's trump, each deal played at 34, 37, 40, 43, 46 and 51",
  500,
  "tn51-deep",
  { levels: DEEP_TN51.levels, hand: (id) => deepHand(id) },
);

export const DEEP42 = deepKit(
  "deep42",
  "Texas 42 Deep: random hands, the bot's trump, each deal played at 30, 32, 35, 38 and 84. Slow: its bots search ahead.",
  20,
  "t42-deep",
  { levels: DEEP_T42.levels, hand: (id) => deepHand(id, DEEP_T42) },
);

export const MOON = deepKit(
  "moon",
  "Texas Moon Deep: random hands, each of the 15 widows in turn (games per hand: a multiple of 15), each deal played at 4, 5, 6 and 7 tricks (7 = a shoot)",
  300,
  "moon-widow",
  { levels: MOON_LEVELS, hand: moonHand, widows: moonWidows, slots: WIDOWS },
);

export const MOON_CHECK = deepKit(
  "moonx",
  "Texas Moon discard check: random hands; for each of the 15 widows, every discard (the widow back, or any of your 7), the bot naming trump, at 4, 5, 6 and 7 tricks. Games per hand = deals per option.",
  10,
  "moon-discards",
  { levels: MOON_LEVELS, hand: moonHand, widows: optionNames, slots: OPTIONS },
);

export const OFFS: Kit<OffTally> = {
  mode: "offs",
  title:
    "Tennessee 51 off check: with trump control, pull trumps, keep the last, then at the first off compare the bot's own lead, reading the table by voids, by how everyone played, a random off and the best off. Games per hand = deals.",
  total: DEEP_HANDS,
  finite: false,
  defaultGames: 20,
  none: NO_OFFS,
  add: addOffs,
  key: "tn51-offs3",
  file: "tn51-offs3",
  read: fromOffsCsv,
  write: offsCsv,
  summary: offsSummary,
};

export const CHECKUP: Kit<CheckupTally> = {
  mode: "moonfix",
  title:
    "Texas Moon check-up: on new deals, every widow and bid where the bot names no trump, and one widow per hand at 5 and 6 tricks in a suit; each played with all 8 discards and with the bot's second trump. Games per hand = deals.",
  total: DEEP_HANDS,
  finite: false,
  defaultGames: 40,
  none: NO_CHECKUP,
  add: addCheckup,
  key: "moon-checkup",
  file: "moon-checkup",
  read: fromCheckupCsv,
  write: checkupCsv,
  summary: checkupSummary,
};

export const TUNE: Kit<TuneTally> = {
  mode: "moontune",
  title:
    "Texas Moon bidding tuner: rounds of 1,000 whole games (40 hands of 25); one seat bids from what the earlier rounds learned (the real odds of each bid, and how often each score goes on to win), against today's bots. Round 1 is today's bot. Keep games at 25.",
  total: ROUNDS * SLOTS,
  finite: true,
  defaultGames: 25,
  none: NO_TUNE,
  add: addTune,
  key: "moon-tune",
  file: "moon-tune",
  read: fromTuneCsv,
  write: tuneCsv,
  summary: tuneSummary,
  group: roundOf,
  brainFor: (id, results) => brainBefore(results, roundOf(id)),
};

type AnyKit = Kit<Tally> | Kit<DeepTally> | Kit<OffTally> | Kit<CheckupTally> | Kit<TuneTally>;

const KITS: Readonly<Record<Mode, AnyKit>> = {
  sweep: SWEEP,
  deep: DEEP,
  deep42: DEEP42,
  moon: MOON,
  moonx: MOON_CHECK,
  offs: OFFS,
  moonfix: CHECKUP,
  moontune: TUNE,
};

export const kitOf = (mode: Mode): AnyKit => KITS[mode];

/** A mode from what a select or saved setting holds; the sweep study when it is none. */
export const modeOf = (value: string | null): Mode =>
  value === "deep" ||
  value === "deep42" ||
  value === "moon" ||
  value === "moonx" ||
  value === "offs" ||
  value === "moonfix" ||
  value === "moontune"
    ? value
    : "sweep";

/** The version number in the study page's text ("Version 15.76"), for Check for updates; "" if it has none. */
export function versionIn(text: string): string {
  return /Version (\d+(?:\.\d+)*)/.exec(text)?.[1] ?? "";
}
