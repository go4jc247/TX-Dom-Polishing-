// The bot tournament's full record as one text file (John, 2026-12-20: "make sure you have an explanation in the
// text ... just in case the code changes you have a cheat sheet"): a guide that explains every character of the
// record, one real hand decoded step by step by the app itself, then every kept mini game, each with who played and
// the app's version. Pure: the app reads the games from the device and zips and shares the file.

import type { GameId } from "../../engine/games.ts";
import { GAME_IDS } from "../../engine/games.ts";
import type { Action } from "../../engine/games.ts";
import { DEFAULT_OPTIONS } from "../../engine/t42/options.ts";
import type { Result } from "../../engine/ai/tournament.ts";
import { CHARACTERS } from "../../engine/ai/characters.ts";
import {
  ALPHABET,
  BID_REASONS,
  PLAY_REASONS,
  parseHand,
  replayHand,
  replayedResult,
} from "../../engine/ai/tourney-record.ts";
import type { ReplayedMove } from "../../engine/ai/tourney-record.ts";
import { GAME_NAMES } from "./rules.ts";

const SEATS = { t42: 4, tn51: 6, moon: 3 } as const;

/** One kept mini game (client/net/tourney-records.ts keeps them): its number, who played, the version, its lines. */
export interface KeptGame {
  readonly i: number;
  readonly who: readonly string[];
  readonly version: string;
  readonly lines: readonly string[];
  /** The test it was played for: "offDef" an offense-against-defense mini game; standard when left out. */
  readonly test?: string;
}

const tileWord = (t: string): string => `${t[0]}-${t[1]}`;

/** The tile table: each character and its tile, a row per high end. */
function tileTable(): string {
  const rows: string[] = [];
  for (let hi = 0; hi <= 7; hi++) {
    const cells: string[] = [];
    for (let lo = 0; lo <= hi; lo++) cells.push(`${ALPHABET[(hi * (hi + 1)) / 2 + lo] ?? "?"}=${hi}-${lo}`);
    rows.push(`  ${cells.join("  ")}`);
  }
  return rows.join("\n");
}

function playTable(): string {
  const rows: string[] = [];
  for (let position = 0; position < 7; position++) {
    const cells = PLAY_REASONS.map(([letter], r) => `${ALPHABET[position * 8 + r] ?? "?"}=${letter}`);
    rows.push(`  position ${position + 1}:  ${cells.join("  ")}`);
  }
  return rows.join("\n");
}

const GUIDE_START = (version: string, exported: string): string => `TX-DOM BOT TOURNAMENT: FULL GAME RECORD
App version ${version}, exported ${exported}.

This file holds every bot tournament mini game kept on the device, every hand in full: what each player was dealt,
every bid, the trump, and every domino played, each bid and play with the reason the bot gave. This guide explains
every character, so the games can be read and replayed by hand or by any program, even after the app changes.

==== 1. THE MINI GAMES ====
Texas 42 and Tennessee 51: two characters, A and B, on opposing teams. Each deal is played twice with A and B
swapping seats (and so their cards). In Texas 42 each character has a steady average partner ("-" in the seats). In
Tennessee 51 each team is three copies of its character.
Texas Moon: three characters, A, B and C, each playing alone; each deal is played three times so each character
sits in every seat.
A deal everyone passes is thrown in and dealt again; thrown-in deals are left out of the record.
Offense-vs-defense mini games (marked "offense-vs-defense" after the version): every seat is one of the two
characters (or one character against itself). One side is the offense and bids as it would; the other is the
defense and never bids (its passes are marked D). In Texas 42 and Tennessee 51 the offense is the even team (seats 0,
2, 4); in Texas Moon it is seat 0 alone, or seats 0 and 1 together. Each deal is played again with the characters'
roles swapped, so each holds the offense's cards once; a deal the offense passes out is dealt again until it bids.
Rules options in force: ${JSON.stringify(DEFAULT_OPTIONS)}.

==== 2. A MINI GAME ====
A heading line, then one line per hand:
  #5347 A=Rosa B=Junior v15.134
#5347 is the mini game's number, which also fixes its deals in the app. v is the app version that played it: a later
version may play the same deal differently, so the lines here, not the number, are the record.

==== 3. A HAND'S LINE ====
Six parts separated by spaces, then the result after a bar:
  SEATS dDEALER DEAL BIDS CONTRACT PLAYS |RESULT
  ABABAB d4 wvjb31md7620usgfc5tqpnieyxoa98zrlkh4 34F.F.F.F.F.F D 01GFGx8Fy9ihohrhz9Cu1p! |M0-34

SEATS: who sits in each seat, seat 0 first: A, B or C (the characters in the heading), - a partner. Seats go
round the table in playing order; in Texas 42 and Tennessee 51 the even seats (0, 2, 4) are one team, the odd seats
(1, 3, 5) the other.
dDEALER: the seat that dealt. The seat after it bids first.
`;

const GUIDE_DEAL = (): string => `
==== 4. THE DEAL: ONE CHARACTER PER DOMINO ====
Each domino is one character, its place in this alphabet (62 characters, 0-9 then a-z then A-Z):
  ${ALPHABET}
The double-seven set, numbered high end first (0-0 is 0, 1-0 is 1, 1-1 is 2, 2-0 is 3 ... 7-7 is 35):
${tileTable()}
Texas 42 uses the double-six set (0 to r); Texas Moon uses 22 of those (no blanks except the 0-0).
The deal lists each seat's hand in turn, seat 0 first, each hand highest first as the app sorts it:
  Texas 42: 4 hands of 7 (28 characters). Tennessee 51: 6 hands of 6 (36). Texas Moon: 3 hands of 7 (21), then
  "/" and the widow.

==== 5. BIDS ====
One entry per bid in bidding order, from the seat after the dealer round the table. Each entry is the bid and its
reason letter:
  .  a pass            34  a bid of 34 points        m2  a bid of 2 marks        n1  Nello for 1 mark
  Texas Moon: 4 to 7 a bid of that many tricks; s shooting the moon (bidding ends there).
Reason letters for bids:
${BID_REASONS.map(([l, m]) => `  ${l}  ${m}`).join("\n")}
"The full bot" is The Professor: the bot with every skill at the top. Each character plays the full bot's move,
then its own skills may change it: Nerve makes bids bolder or more cautious; low Steady, Memory or Team make slips.
Texas Moon: after the bids, "w" and the bid winner's widow choice: wk keeps the hand; w and a position (0 the first
domino of the bidder's hand as dealt, 1 the second ...) trades that domino for the widow.

==== 6. CONTRACT ====
  0-7  that number is trump         D  doubles are trump (doubles follow me)     d  doubles, follow me off
  n    no trump                     N  Nello                                     O  Nello, doubles their own suit
In Tennessee 51 a Nello contract is followed by the seat of the opponent who sits out (N3). In Nello the bidder's
team-mates also sit out.
`;

const GUIDE_PLAYS = (): string => `
==== 7. PLAYS: ONE CHARACTER PER DOMINO PLAYED ====
Who plays is never written; it is worked out, as at the table:
  - The bidder leads the first trick.
  - Play goes round the table (seat 0, 1, 2 ...), skipping seats that sit out.
  - The winner of each trick leads the next.
  - A trick is won by the highest trump played; with no trump, by the highest domino of the suit led (a domino
    led is of its higher end's suit, a trump of the trump suit; a double is the highest of its suit). The full
    rules are in the app's rules docs (docs/RULES-T42.md, RULES-TN51.md, RULES-MOON.md).
Each play's character is ALPHABET[position x 8 + reason]: position is which domino of that player's hand it is
(0 the first, as the hand is listed in the deal; for the Texas Moon bidder, the hand after the widow trade, sorted
highest first), reason is one of these:
${PLAY_REASONS.map(([l, m], r) => `  ${r} ${l}  ${m}`).join("\n")}
So: position = (place of the character in the alphabet) divided by 8, rounded down; reason = the remainder.
Every play character:
${playTable()}
Three signs that are not plays:
  +  the leader called for the trump double (whoever holds it must play it this trick)
  =  the leader could call for the double and did not
  !  the player whose turn it is lays its hand down: it takes every trick left, and the hand ends.
A hand often ends before the last trick, as soon as the bid is surely made or set.

==== 8. RESULT ====
M made or S set, then the points each team took (Texas 42, Tennessee 51: the even seats' team first) or what each
seat scored (Texas Moon).
`;

/** What one move of a replayed hand says, in words; null for a move said elsewhere (a play). */
export function moveWords(a: Action, reason: string): string | null {
  const why = `[${reason}: ${BID_REASONS.find(([l]) => l === reason)?.[1] ?? ""}]`;
  if (a.type === "bid") return `${bidSaid(a.bid)} ${why}`;
  if (a.type === "pass") return `passes ${why}`;
  if (a.type === "swap") return `trades ${tileWord(a.tile)} for the widow`;
  if (a.type === "contract") return `names ${contractWords(a.contract)}`;
  if (a.type === "callDouble") return a.call ? "calls for the trump double" : "doesn't call for the double";
  return PLAIN_WORDS[a.type] ?? null;
}

/** Moves said the same way every time. */
const PLAIN_WORDS: Partial<Record<Action["type"], string>> = { keep: "keeps the hand", layDown: "lays its hand down" };

function bidSaid(bid: Extract<Action, { type: "bid" }>["bid"]): string {
  if (!("tricks" in bid)) return `bids ${bidWords(bid)}`;
  return bid.shoot ? "shoots the moon" : `bids ${bid.tricks}`;
}

/** A play in words, with the trick it starts and the winner of the trick it ends. */
function playWords(m: ReplayedMove, name: (seat: number) => string, trick: number): string[] {
  if (m.action.type !== "play") return [];
  const why = PLAY_REASONS.find(([l]) => l === m.reason)?.[1] ?? "";
  const out = m.before.trick.length === 0 ? [`Trick ${trick}:`] : [];
  out.push(`  ${name(m.seat)} plays ${tileWord(m.action.tile)} [${m.reason}: ${why}]`);
  const won = m.after.tricks.length > m.before.tricks.length ? m.after.tricks.at(-1) : undefined;
  if (won !== undefined) out.push(`  ${name(won.winner)} wins the trick`);
  return out;
}

/** A hand decoded move by move, by playing its line back through the app's own rules. */
export function explainHand(game: GameId, line: string, who: readonly string[]): string {
  const hand = parseHand(game, line);
  if (hand === null) return "(this line doesn't read)";
  const name = (seat: number): string => {
    const n = "ABC".indexOf(hand.seats[seat] ?? "-");
    return `seat ${seat} (${n < 0 ? "partner" : (who[n] ?? "?")})`;
  };
  const out = [line, `${name(hand.dealer)} deals.`];
  hand.hands.forEach((h, s) => out.push(`  ${name(s)} holds ${h.map(tileWord).join(" ")}`));
  if (hand.widow !== null) out.push(`  the widow is ${tileWord(hand.widow)}`);
  let trick = 0;
  const replay = replayHand(game, line, (m) => {
    const said = moveWords(m.action, m.reason);
    if (said !== null) out.push(`${name(m.seat)} ${said}`);
    if (m.action.type === "play" && m.before.trick.length === 0) trick += 1;
    out.push(...playWords(m, name, trick));
  });
  out.push("error" in replay ? `(couldn't replay: ${replay.error})` : `Result: ${replayedResult(replay.state)}`);
  return out.join("\n");
}

function bidWords(bid: { points: number; marks: number; nello: boolean }): string {
  if (bid.nello) return `Nello for ${bid.marks} mark${bid.marks > 1 ? "s" : ""}`;
  return bid.marks > 1 ? `${bid.marks} marks` : String(bid.points);
}

export function contractWords(c: { kind: string; pip?: number; followMe?: boolean; doublesOwnSuit?: boolean }): string {
  if (c.kind === "pip") return `${c.pip ?? 0}s as trump`;
  if (c.kind === "doubles") return `doubles as trump${c.followMe === true ? " (follow me)" : ""}`;
  if (c.kind === "noTrump") return "no trump";
  return `Nello${c.doublesOwnSuit === true ? " (doubles their own suit)" : ""}`;
}

/** The order an example is looked for in: the game played most lately first. */
const EXAMPLE_ORDER: readonly GameId[] = ["tn51", "t42", "moon"];

/** A kept hand with a good few plays, decoded: the guide's worked example. */
function workedExample(kept: { readonly [Game in GameId]: readonly KeptGame[] }): string {
  for (const g of EXAMPLE_ORDER)
    for (const k of kept[g].slice(0, 50))
      for (const line of k.lines) {
        const plays = parseHand(g, line)?.plays ?? "";
        if (plays.length >= 18) return `${GAME_NAMES[g]} #${k.i}, a hand:\n${explainHand(g, line, k.who)}`;
      }
  return "(no games kept yet)";
}

/** One finished mini game as it is kept: who played by name, the app's version and the hand lines. */
export function keptGame(r: Result, version: string): KeptGame {
  const who = r.who.map((c) => CHARACTERS[c]?.name ?? "?");
  return { i: r.i, who, version, lines: r.record, ...(r.kind === "offDef" ? { test: "offDef" } : {}) };
}

/** The whole file: the guide, one hand decoded, then every game's kept mini games. */
export function tourneyFileText(
  kept: { readonly [Game in GameId]: readonly KeptGame[] },
  version: string,
  now: number,
): string {
  const worked = workedExample(kept);
  const parts = GAME_IDS.map((g) => {
    const games = kept[g].map((k) => {
      const names = k.who.map((n, x) => `${"ABC"[x] ?? "?"}=${n}`).join(" ");
      const test = k.test === "offDef" ? " offense-vs-defense" : "";
      return [`#${k.i} ${names} v${k.version}${test}`, ...k.lines].join("\n");
    });
    return `==== ${GAME_NAMES[g].toUpperCase()}: ${kept[g].length} mini games (${SEATS[g]} seats) ====\n${games.join("\n")}`;
  });
  return `${GUIDE_START(version, new Date(now).toISOString())}${GUIDE_DEAL()}${GUIDE_PLAYS()}
==== 9. A HAND DECODED, STEP BY STEP ====
${worked}

${parts.join("\n\n")}
`;
}

/** The file's name for a day: "tx-dom-tournament-2026-12-20.txt" (".zip" for the zip around it). */
export function tourneyFileName(now: number, ext: "txt" | "zip"): string {
  return `tx-dom-tournament-${new Date(now).toISOString().slice(0, 10)}.${ext}`;
}
