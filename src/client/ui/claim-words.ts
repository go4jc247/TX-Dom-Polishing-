// A lay-down in plain words (John, R-069), said from your seat for the lay-down card (its button naming the tile), the
// hand's end, and the game's end when its last hand was laid down (John, 2026-12-11), in every game: a one-line verdict to accept at a glance ("P4 takes all remaining tricks", "Team 2 is set"),
// and behind "Why?" the reason, domino by domino: the tile taking this trick or each lead, the trumps nobody can beat,
// the plan for the rest, or more trumps than are out.

import type { Seat, Team } from "../../engine/seats.ts";
import { teamOf } from "../../engine/seats.ts";
import type { Tile } from "../../engine/tiles.ts";
import { countPoints } from "../../engine/tiles.ts";
import type { Suit } from "../../engine/core/contract.ts";
import { isTrump } from "../../engine/core/contract.ts";
import type { LayDownClaim } from "../../engine/core/laydown.ts";
import type { RoomInfo } from "../../protocol/messages.ts";
import { bidText, teamName } from "./hud.ts";
import type { PartnershipTable, Table } from "./table.ts";

/** The lay-down card's words: why the hand is certain, and its button naming the tiles it rests on (John). */
export interface LayDownOffer {
  readonly head: string;
  /** Why the hand is certain, behind a "Why?" (John); null where the move carries no claim. */
  readonly why: string | null;
  readonly button: string;
}

export function layDownOffer(table: Table, room: RoomInfo | null): LayDownOffer {
  const move = table.legal.find((a) => a.type === "layDown");
  const claim = move !== undefined && "claim" in move ? move.claim : undefined;
  if (claim === undefined) return { head: "Lay down your hand?", why: null, button: "Lay Down" };
  // a sweep's button names the tile it starts from (the one taking this trick, or its top tile); a Nello's names none
  const named = claim.kind === "sweep" ? claim.keys.slice(0, 1) : claim.kind === "nello" ? [] : claim.keys;
  const words = claimWords(table, table.seat, claim, room);
  return { head: words.line, why: words.why, button: named.length === 0 ? "Lay Down" : `Lay Down ${listed(named)}` };
}

const PIP_WORDS = ["blank", "one", "two", "three", "four", "five", "six", "seven"];
const SUIT_WORDS = ["blanks", "ones", "twos", "threes", "fours", "fives", "sixes", "sevens"];

/** A tile as players write it, by its numbers, high end first: "6-4", "4-4" (John: never "double four"). */
export function tileWords(tile: Tile): string {
  const [high, low] = [Number(tile[0]), Number(tile[1])];
  return `${Math.max(high, low)}-${Math.min(high, low)}`;
}

/** Tiles named in a list: "6-4", "4-4 and 6-4". */
function listed(tiles: readonly Tile[]): string {
  const words = tiles.map(tileWords);
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1) ?? ""}`;
}

/** "1 point", "12 points". */
function points(n: number): string {
  return `${n} ${n === 1 ? "point" : "points"}`;
}

/** A lay-down in words: a one-line verdict to accept at a glance, and why it is certain, for whoever taps "Why?". */
export interface ClaimWords {
  readonly line: string;
  readonly why: string;
}

/** A seat by name, from your seat: "You", a person's name, or "P4" for a bot (the seat's number, John). */
function who(table: Table, seat: Seat, room: RoomInfo | null): string {
  if (seat === table.seat) return "You";
  const info = room?.seats[seat];
  return info?.kind === "human" ? info.name : `P${seat + 1}`;
}

/** A team, from your seat: "Your team" or "Team 2"; `lower` for the middle of a sentence. */
function teamWords(table: PartnershipTable, team: Team, lower = false): string {
  if (team !== teamOf(table.seat)) return teamName(team);
  return lower ? "your team" : "Your team";
}

/** Who bid the hand: the result's bidder at its end, else the high bidder. */
function bidderOf(table: PartnershipTable): Seat | null {
  return table.result?.bidder ?? table.high?.seat ?? null;
}

/**
 * A lay-down in plain words (John): a verdict ("P4 takes all remaining tricks", "Team 2 is set", "Your team is sure
 * to make its 32"), and why, domino by domino, in a 42 player's words.
 */
export function claimWords(table: Table, seat: Seat, claim: LayDownClaim, room: RoomInfo | null): ClaimWords {
  const name = who(table, seat, room);
  if (claim.kind === "sweep") {
    const takes = name === "You" ? "You take" : `${name} takes`;
    return { line: `${takes} all remaining tricks.`, why: sweepWhy(table, name, claim, room) };
  }
  if (claim.kind === "nello") {
    const cant = name === "You" ? "You can't" : `${name} can't`;
    const has = name === "You" ? "you have" : `${name} has`;
    return {
      line: `${cant} take a trick: the Nel-O is made.`,
      why: `Every domino ${has} left is lower than every domino still out of its suit, so whatever is led beats it.`,
    };
  }
  // Texas Moon lays down only to take every trick left: a sweep, said above.
  if (table.game === "moon") return { line: "", why: "" };
  const bidder = bidderOf(table);
  const bidTeam = bidder === null ? teamOf(seat) : teamOf(bidder);
  const bid = bidWords(table);
  const line =
    claim.outcome === "set"
      ? `${teamWords(table, bidTeam)} is set.`
      : `${teamWords(table, bidTeam)} is sure to make its${bid}.`;
  const reason = claim.kind === "sure" ? sureWhy(table, name, claim) : outnumberWhy(name, claim);
  return { line, why: `${reason} ${tally(table, { seat, bidTeam, bid }, claim)}` };
}

/**
 * The points adding up to the verdict: "Team 2 already has 11 points, and this makes 12: your team can't make the
 * 31." (John: a set that rests on points won before has to say them), or "That's 16 points: ..." when there were none.
 */
function tally(
  table: PartnershipTable,
  hand: { readonly seat: Seat; readonly bidTeam: Team; readonly bid: string },
  claim: Extract<LayDownClaim, { kind: "sure" | "outnumber" }>,
): string {
  const after =
    claim.outcome === "set"
      ? `${teamWords(table, hand.bidTeam, true)} can't make the${hand.bid}`
      : `enough to make the${hand.bid}`;
  if (claim.before === 0) return `That's ${points(claim.points)}: ${after}.`;
  const team = teamWords(table, teamOf(hand.seat));
  return `${team} already has ${points(claim.before)}, and this makes ${claim.before + claim.points}: ${after}.`;
}

/** Whether `t` is a trump of the hand being played. */
function trump(table: Table, t: Tile): boolean {
  return table.contract !== null && isTrump(t, table.contract);
}

/** Whether `t` is a double. */
function double(t: Tile): boolean {
  return t[0] === t[1];
}

/**
 * Why a tile is sure to take a trick played to it, as a 42 player says it: "the top trump left", "the high four" (a
 * double), or "the top five left" for the suit `led`. Never "a walker": that is only a domino led (lead()).
 */
function standing(table: Table, t: Tile, led?: Suit): string {
  if (trump(table, t)) return "the top trump left";
  if (double(t)) return `the high ${PIP_WORDS[Number(t[0])] ?? t[0]}`;
  const suit = typeof led === "number" ? led : Math.max(Number(t[0]), Number(t[1]));
  return `the top ${PIP_WORDS[suit] ?? String(suit)} left`;
}

/**
 * A non-double, non-trump domino led as the highest of its suit left, as Winning 42 says it (John, 2026-12-08): "a
 * walker" when it is a mid- to low-level one, five or less in its suit; else "the top six left".
 */
function lead(t: Tile): string {
  const [high, low] = [Math.max(Number(t[0]), Number(t[1])), Math.min(Number(t[0]), Number(t[1]))];
  return low <= WALKER_MOST ? "a walker" : `the top ${PIP_WORDS[high] ?? String(high)} left`;
}

/** The highest a domino's number in its suit may be for it to be a walker when led: five (John). */
const WALKER_MOST = 5;

/** "leads", or "lead" after "You". */
function leads(name: string): string {
  return name === "You" ? "lead" : "leads";
}

/** "Your", or "P4's". */
function whoseOf(name: string): string {
  return name === "You" ? "Your" : `${name}'s`;
}

/** "you" in the middle of a sentence, a name as it is. */
function inSentence(name: string): string {
  return name === "You" ? "you" : name;
}

/**
 * How the rest of a sweep goes once `name` is on lead (John): "P4 leads the 5-4 to pull in the last trump" (or "the
 * last 2 trumps", or "the top trump left" with none to pull), "and the 1-1 and the 2-0 (a walker) take the last
 * tricks."
 */
function plan(table: Table, name: string, tiles: readonly Tile[], how: Plan): string {
  const trumps = tiles.filter((t) => trump(table, t));
  const others = tiles.filter((t) => !trump(table, t));
  const rest = lastTricks(others);
  if (trumps.length === 0) {
    if (rest === "") return "";
    return how.after ? `Then ${rest}.` : `${capital(rest)}.`;
  }
  const pulls = pulling(trumps.length, how.trumpsOut);
  const lead = `${how.after ? `Then ${inSentence(name)}` : name} ${leads(name)} the ${listed(trumps)}${pulls}`;
  return rest === "" ? `${lead}.` : `${lead}, and ${rest}.`;
}

/** "the 1-1 and the 2-0 (a walker) take the last tricks", or nothing for no tiles. */
function lastTricks(tiles: readonly Tile[]): string {
  if (tiles.length === 0) return "";
  const named = tiles.map((t) => (double(t) ? `the ${tileWords(t)}` : `the ${tileWords(t)} (${lead(t)})`));
  return `${listedWords(named, "and")} ${tiles.length === 1 ? "takes the last trick" : "take the last tricks"}`;
}

/** What leading `n` trumps does: " to pull in the last 2 trumps", or ", the top trump left" with none out to pull. */
function pulling(n: number, trumpsOut: number): string {
  if (trumpsOut === 0) return `, the top ${n === 1 ? "trump" : "trumps"} left`;
  return ` to pull in the last ${trumpsOut === 1 ? "trump" : `${trumpsOut} trumps`}`;
}

/** How a sweep's plan is told: whether it follows a first sentence, and the trumps still out to pull. */
interface Plan {
  readonly after: boolean;
  readonly trumpsOut: number;
}

function capital(text: string): string {
  return (text[0]?.toUpperCase() ?? "") + text.slice(1);
}

/** Why a sweep is certain: the tile taking this trick (or each lead), then the plan for the rest. */
function sweepWhy(
  table: Table,
  name: string,
  claim: Extract<LayDownClaim, { kind: "sweep" }>,
  room: RoomInfo | null,
): string {
  if (claim.wins !== undefined) {
    const rest = claim.keys.filter((t) => t !== claim.wins);
    const now = `${whoseOf(name)} ${tileWords(claim.wins)} is ${standing(table, claim.wins, claim.led)}, so it takes this trick.`;
    return `${now} ${plan(table, name, rest, { after: true, trumpsOut: claim.trumpsOut })}`.trim();
  }
  const answers = claim.answers ?? [];
  if (answers.length === 0) return plan(table, name, claim.keys, { after: false, trumpsOut: claim.trumpsOut });
  const leader = who(table, table.turn, room);
  const whatever = `Whatever ${inSentence(leader)} ${leads(leader)}`;
  const tiles = [...new Set(answers.map((a) => a.tile))];
  const [only] = tiles;
  if (tiles.length === 1 && only !== undefined) {
    const rest = claim.keys.filter((t) => t !== only);
    const takes = `${whatever}, ${inSentence(name)} ${name === "You" ? "take" : "takes"} it with the ${tileWords(only)}, ${standing(table, only, answers[0]?.suit)}.`;
    return `${takes} ${plan(table, name, rest, { after: true, trumpsOut: claim.trumpsOut })}`.trim();
  }
  const each = tiles.map((t) => {
    const suits = answers.filter((a) => a.tile === t).map((a) => suitWords(a.suit));
    return `the ${tileWords(t)} takes ${listedWords(suits, "or")}`;
  });
  const after = `Then ${inSentence(name)} ${leads(name)} the trumps from the top, and the rest take the last tricks.`;
  return `${whatever}, ${inSentence(name)} can take it: ${each.join("; ")}. ${after}`;
}

function suitWords(suit: Suit): string {
  if (suit === "trump") return "a trump";
  if (suit === "doubles") return "a double";
  return `a lead of ${SUIT_WORDS[suit] ?? String(suit)}`;
}

function listedWords(words: readonly string[], joint: "and" | "or"): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} ${joint} ${words.at(-1) ?? ""}`;
}

/**
 * Why sure tricks are sure: "P4's 4-4 is the high four, so it takes this trick and the 6-4 (10 count)." and "The 6-4
 * is the top trump left, so it takes a trick too."
 */
function sureWhy(table: PartnershipTable, name: string, claim: Extract<LayDownClaim, { kind: "sure" }>): string {
  const parts: string[] = [];
  if (claim.wins !== undefined) {
    const taking = `this trick${countedWords(claim.counted ?? [])}`;
    parts.push(
      `${whoseOf(name)} ${tileWords(claim.wins)} is ${standing(table, claim.wins, claim.led)}, so it takes ${taking}.`,
    );
  }
  const bosses = claim.keys.filter((t) => t !== claim.wins);
  if (bosses.length > 0) {
    const one = bosses.length === 1;
    const top = `${listed(bosses)} ${one ? "is the top trump" : "are the top trumps"} left, so ${one ? "it takes a trick" : "each takes a trick"}`;
    parts.push(parts.length === 0 ? `${whoseOf(name)} ${top}.` : `The ${top} too.`);
  }
  return parts.join(" ");
}

/** The count already on the table that a trick-taking tile wins with it: " and the 6-4 (10 count)". */
function countedWords(tiles: readonly Tile[]): string {
  if (tiles.length === 0) return "";
  const count = tiles.reduce((n, t) => n + countPoints(t), 0);
  return ` and the ${listed(tiles)} (${count} count)`;
}

/** Why more trumps than are out win a trick: "P4 holds 4 trumps and only 3 more are out, so one of them takes a trick." */
function outnumberWhy(name: string, claim: Extract<LayDownClaim, { kind: "outnumber" }>): string {
  const holds = name === "You" ? "You hold" : `${name} holds`;
  const tricks = claim.tricks === 1 ? "one of them takes a trick" : `${claim.tricks} of them take a trick`;
  return `${holds} ${claim.keys.length} trumps and only ${claim.against} more are out, so ${tricks}.`;
}

/** The bid being played, as players say it, with a space before it; empty when there is none. */
function bidWords(table: PartnershipTable): string {
  const high = table.result?.bid ?? table.high?.bid ?? null;
  return high === null ? "" : ` ${bidText(high)}`;
}
