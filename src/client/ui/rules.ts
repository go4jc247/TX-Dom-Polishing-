// The games and house rules as the screens name them: the games a new game may be, the game last chosen on this
// device, and each option's label and its choices' names. The rules card on the home screen offers them as logo
// buttons and chips; the in-game settings sheet lists the game's own rules, read-only.

import type { GameId, Options } from "../../engine/games.ts";
import { GAME_IDS } from "../../engine/games.ts";
import { DEFAULT_OPTIONS, MARKS_TO_WIN_CHOICES, parseOptions } from "../../engine/t42/options.ts";
import { rulesetOf } from "../../engine/t42/rulesets.ts";

export const GAME_NAMES: { readonly [Id in GameId]: string } = {
  t42: "Texas 42",
  tn51: "Tennessee 51",
  moon: "Texas Moon",
};

/** The games a new game may be: every game, in the registry's order. */
export const GAMES_OFFERED: readonly GameId[] = GAME_IDS;

/** The game last chosen, from what this device kept: Texas 42 when nothing kept is a game on offer. */
export function keptGame(text: string | null): GameId {
  return GAMES_OFFERED.find((game) => game === text) ?? "t42";
}

/**
 * Rules kept since R-033 carry this mark. Rules kept before it that say Regular for Doubles in Nello can't tell a
 * player's choice from the old default, so they take today's default, Bidder picks, once (a deliberate Regular has to
 * be chosen again); every other rule stays.
 */
const KEPT_SINCE_R033 = { kept: "R-033" } as const;

/** The house rules last chosen, from what this device kept: the defaults when nothing usable is kept. */
export function keptOptions(text: string | null): Options {
  if (text === null) return DEFAULT_OPTIONS;
  let kept: unknown;
  try {
    kept = JSON.parse(text);
  } catch {
    return DEFAULT_OPTIONS;
  }
  const parsed = parseOptions(kept);
  if (typeof parsed === "string") return DEFAULT_OPTIONS;
  const sinceR033 = typeof kept === "object" && kept !== null && "kept" in kept && kept.kept === KEPT_SINCE_R033.kept;
  if (sinceR033 || parsed.nelloDoubles !== "regular") return parsed;
  return { ...parsed, nelloDoubles: DEFAULT_OPTIONS.nelloDoubles };
}

/** The house rules as this device keeps them, marked as kept since R-033. */
export function optionsToKeep(options: Options): string {
  return JSON.stringify({ ...options, ...KEPT_SINCE_R033 });
}

export type Choice = readonly [unknown, string];

export interface Rule {
  readonly key: keyof Options;
  readonly label: string;
  readonly choices: readonly Choice[];
}

const ON_OFF: readonly Choice[] = [
  [true, "On"],
  [false, "Off"],
];

const CALL_FOR_DOUBLE: Rule = { key: "callForDouble", label: "Call for the double", choices: ON_OFF };

const DOUBLES_FOLLOW_ME: Rule = {
  key: "doublesFollowMe",
  label: "Doubles follow me",
  choices: [
    ["on", "On"],
    ["off", "Off"],
    ["bidderPicks", "Bidder picks"],
  ],
};

/**
 * The house rules, each named with the game's own numbers (Nello's first bid of all the points is 42 or 51). Texas
 * Moon has no marks and no Nello: it plays by Call for the Double and Doubles Follow Me alone (RULES-MOON.md 7).
 */
export function rulesFor(game: GameId): readonly Rule[] {
  if (game === "moon") return [CALL_FOR_DOUBLE, DOUBLES_FOLLOW_ME];
  const allPoints = rulesetOf(game).allPoints;
  return [
    { key: "marksToWin", label: "Marks to win", choices: MARKS_TO_WIN_CHOICES.map((n) => [n, String(n)] as const) },
    CALL_FOR_DOUBLE,
    { key: "mustDeclareNello", label: "Nello only when bidding", choices: ON_OFF },
    { key: "nelloRestrictFirst", label: `Nello is 1 mark until a ${allPoints} bid`, choices: ON_OFF },
    {
      key: "nelloDoubles",
      label: "Doubles in Nello",
      choices: [
        ["regular", "Regular"],
        ["ownSuit", "Doubles catch doubles"],
        ["bidderPicks", "Bidder picks"],
      ],
    },
    DOUBLES_FOLLOW_ME,
  ];
}

export interface RuleLine {
  readonly label: string;
  readonly value: string;
}

/** Every rule some game is played with, once each, as the first game to have it names it: Texas 42's, in its order. */
export function everyRule(): Rule[] {
  const rules = GAME_IDS.flatMap(rulesFor);
  return rules.filter((rule, i) => rules.findIndex((r) => r.key === rule.key) === i);
}

/** Each rule a game is played with, by name, in the rules card's order. */

export function ruleLines(game: GameId, options: Options): RuleLine[] {
  return rulesFor(game).map((rule) => ({
    label: rule.label,
    value: rule.choices.find(([value]) => value === options[rule.key])?.[1] ?? String(options[rule.key]),
  }));
}
