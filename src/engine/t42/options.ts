// The house-rule options a Texas 42 game is played with (docs/RULES-T42.md section 6). Fixed for the whole game.

export type NelloDoubles = "regular" | "ownSuit" | "bidderPicks";
export type DoublesFollowMe = "on" | "off" | "bidderPicks";

export interface Options {
  /** The game ends when a team reaches this many marks. */
  readonly marksToWin: number;
  /** The bidder may call for the trump double on the first trick (pip trump only). */
  readonly callForDouble: boolean;
  /** Nello can only be declared while bidding; it is not offered when choosing trump. */
  readonly mustDeclareNello: boolean;
  /** In Nello, doubles are the high tile of their suit (regular), a suit of their own, or the bidder picks (R-033). */
  readonly nelloDoubles: NelloDoubles;
  /** With doubles as trump, a follower with no double must play a tile with the led double's pip. */
  readonly doublesFollowMe: DoublesFollowMe;
  /**
   * Bot setting (R-087): the bidder's bot team-mates signal their doubles with a cheap discard, and a bot bidder reads
   * its team-mates' discards that way. Chosen when the game is made, like every option, so never changed mid-game.
   */
  readonly botSignal: boolean;
}

export const MARKS_TO_WIN_CHOICES: readonly number[] = [3, 7, 15];

export const DEFAULT_OPTIONS: Options = {
  marksToWin: 7,
  callForDouble: true,
  mustDeclareNello: false,
  nelloDoubles: "bidderPicks",
  doublesFollowMe: "on",
  botSignal: true,
};

/** The Doubles Follow Me rules a bidder naming doubles may choose between: the table's, or either when theirs to pick. */
export function followMeChoices(options: Options): boolean[] {
  return options.doublesFollowMe === "bidderPicks" ? [true, false] : [options.doublesFollowMe === "on"];
}

/** The values each option may take. */
const ALLOWED: { readonly [K in keyof Options]: readonly Options[K][] } = {
  marksToWin: MARKS_TO_WIN_CHOICES,
  callForDouble: [true, false],
  mustDeclareNello: [true, false],
  nelloDoubles: ["regular", "ownSuit", "bidderPicks"],
  doublesFollowMe: ["on", "off", "bidderPicks"],
  botSignal: [true, false],
};

/** Options from untrusted input (a client's create message): missing fields take the default, bad ones are refused. */
export function parseOptions(input: unknown): Options | string {
  if (input === undefined) return DEFAULT_OPTIONS;
  if (typeof input !== "object" || input === null || Array.isArray(input)) return "options must be an object";
  const merged: Record<string, unknown> = { ...DEFAULT_OPTIONS, ...input };
  for (const [key, allowed] of Object.entries(ALLOWED)) {
    if (!(allowed as readonly unknown[]).includes(merged[key])) {
      return `${key} must be one of ${allowed.join(", ")}`;
    }
  }
  const known = Object.keys(ALLOWED).map((key) => [key, merged[key]]);
  return Object.fromEntries(known) as unknown as Options;
}
