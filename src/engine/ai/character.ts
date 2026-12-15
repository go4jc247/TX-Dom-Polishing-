// A bot character's skills (R-098, John, 2026-12-14: "humanistic levels ... different characters"): nine numbers from 1
// to 10, one set per game, that turn parts of the full bot down. All tens with Nerve 5 is the full bot exactly, The
// Professor. `chooseAction` sets the character for one move with `asCharacter`; the bot's parts read it with `skills`,
// the way why.ts's `explained` works: set for the length of one call on one thread, never kept.

export interface Skills {
  /** How well it judges a hand when bidding (1: by the look of it; 0, a Learner: only a plainly strong hand). */
  readonly bid: number;
  /** How boldly it bids: 5 is the full bot, lower passes and bids less, higher bids more and opens near hands. */
  readonly nerve: number;
  /** Trump handling: pulling, keeping the last trump, the leads read from the table. */
  readonly trump: number;
  /** Counting what has been played, late in a hand. */
  readonly memory: number;
  /** Reading the other hands from the bidding and the play. */
  readonly read: number;
  /** Partnership play: signals and not taking a team-mate's trick; in Texas Moon, throwing against the bidder. */
  readonly team: number;
  /** How far ahead it looks: the search's budget, the layouts played out. */
  readonly look: number;
  /** How seldom it slips. */
  readonly steady: number;
  /** The special bids and plays: Nello, mark bids, shooting the moon, the blanks lead. */
  readonly special: number;
}

export const FULL: Skills = {
  bid: 10,
  nerve: 5,
  trump: 10,
  memory: 10,
  read: 10,
  team: 10,
  look: 10,
  steady: 10,
  special: 10,
};

let current: Skills = FULL;
let currentName = "";

/** The skills of the character moving now: FULL outside `asCharacter`. */
export function skills(): Skills {
  return current;
}

/** Runs `fn` as the character `who` with skills `s`, then puts back whoever was moving. */
export function asCharacter<T>(s: Skills, who: string, fn: () => T): T {
  const [was, wasName] = [current, currentName];
  current = s;
  currentName = who;
  try {
    return fn();
  } finally {
    current = was;
    currentName = wasName;
  }
}

/**
 * A number in [0, 1) drawn from `text` and the character moving: the same position always draws the same, so a game
 * replays move for move from its seed, and two characters slip in different places.
 */
export function draw(text: string): number {
  const t = `${currentName}|${text}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}
