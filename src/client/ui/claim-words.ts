// A lay-down in plain words (John, R-069), said from your seat for the lay-down card (its button naming the tile) and
// the hand's end: a one-line verdict to accept at a glance ("Player 4 takes all remaining tricks", "Team 2 is set"),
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
  /** Why the hand is certain, behind a "Why?" (John); null where the game gives no claim (Texas Moon). */
  readonly why: string | null;
  readonly button: string;
}

export function layDownOffer(table: Table, room: RoomInfo | null): LayDownOffer {
  const move = table.legal.find((a) => a.type === "layDown");
  const claim = move !== undefined && "claim" in move ? move.claim : undefined;
  if (claim === undefined || table.game === "moon")
    return { head: "Lay down your hand?", why: null, button: "Lay Down" };
  // a sweep's button names the tile it starts from (the one taking this trick, or its top tile)
  const named = claim.kind === "sweep" ? claim.keys.slice(0, 1) : claim.keys;
  const words = claimWords(table, table.seat, claim, room);
  return { head: words.line, why: words.why, button: `Lay Down ${listed(named)}` };
}

const PIP_WORDS = ["blank", "one", "two", "three", "four", "five", "six", "seven"];

/** A tile as players say it: "6-4", or "double four". */
export function tileWords(tile: Tile): string {
  const [high, low] = [Number(tile[0]), Number(tile[1])];
  return high === low ? `double ${PIP_WORDS[high] ?? String(high)}` : `${high}-${low}`;
}

/** Tiles named in a list: "6-4", "double four and 6-4". */
function listed(tiles: readonly Tile[]): string {
  const words = tiles.map(tileWords);
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1) ?? ""}`;
}

/** A lay-down in words: a one-line verdict to accept at a glance, and why it is certain, for whoever taps "Why?". */
export interface ClaimWords {
  readonly line: string;
  readonly why: string;
}

const SUIT_WORDS = ["blanks", "ones", "twos", "threes", "fours", "fives", "sixes", "sevens"];

/** A seat by name, from your seat: "You", a person's name, or "Player 3" for a bot (the seat's number). */
function who(table: PartnershipTable, seat: Seat, room: RoomInfo | null): string {
  if (seat === table.seat) return "You";
  const info = room?.seats[seat];
  return info?.kind === "human" ? info.name : `Player ${seat + 1}`;
}

/** A team, from your seat: "Your team" or "Team 2". */
function teamWords(table: PartnershipTable, team: Team): string {
  return team === teamOf(table.seat) ? "Your team" : teamName(team);
}

/** Who bid the hand: the result's bidder at its end, else the high bidder. */
function bidderOf(table: PartnershipTable): Seat | null {
  return table.result?.bidder ?? table.high?.seat ?? null;
}

/**
 * A lay-down in plain words (John): a verdict ("Player 4 takes all remaining tricks", "Team 2 is set", "Your team is
 * sure to make its 32"), and why, domino by domino.
 */
export function claimWords(
  table: PartnershipTable,
  seat: Seat,
  claim: LayDownClaim,
  room: RoomInfo | null,
): ClaimWords {
  const name = who(table, seat, room);
  if (claim.kind === "sweep") {
    const takes = name === "You" ? "You take" : `${name} takes`;
    return { line: `${takes} all remaining tricks.`, why: sweepWhy(table, name, claim, room) };
  }
  const bidder = bidderOf(table);
  const bidTeam = bidder === null ? teamOf(seat) : teamOf(bidder);
  const bid = bidWords(table);
  const line =
    claim.outcome === "set"
      ? `${teamWords(table, bidTeam)} is set.`
      : `${teamWords(table, bidTeam)} is sure to make its${bid}.`;
  const reason = claim.kind === "sure" ? sureWhy(name, claim) : outnumberWhy(name, claim);
  const end = claim.outcome === "set" ? `enough to set the${bid}` : `enough to make the${bid}`;
  return { line, why: `${reason}: ${end}.` };
}

/** Whether `t` is a trump of the hand being played. */
function trump(table: PartnershipTable, t: Tile): boolean {
  return table.contract !== null && isTrump(t, table.contract);
}

/** A plan following what came before it: "Then Player 4 leads ...", "Then the double one ...". */
function then(text: string): string {
  if (text === "") return "";
  const lower = text.startsWith("You ") || text.startsWith("The ") ? text[0]?.toLowerCase() + text.slice(1) : text;
  return ` Then ${lower}`;
}

/** "leads", or "lead" after "You". */
function leads(name: string): string {
  return name === "You" ? "lead" : "leads";
}

/** "Your", or "Player 4's". */
function whoseOf(name: string): string {
  return name === "You" ? "Your" : `${name}'s`;
}

/**
 * How the rest of a sweep goes once `name` is on lead: "Player 4 leads the 5-4: no trump left can beat it, and it
 * draws every trump still out. The double one, the top of its suit, takes the last trick."
 */
function plan(table: PartnershipTable, name: string, tiles: readonly Tile[]): string {
  const trumps = tiles.filter((t) => trump(table, t));
  const others = tiles.filter((t) => !trump(table, t));
  const parts: string[] = [];
  if (trumps.length > 0) {
    const one = trumps.length === 1;
    const it = one ? "it" : "them";
    parts.push(
      `${name} ${leads(name)} the ${listed(trumps)}: no trump left can beat ${it}, and ${one ? "it draws" : "they draw"} every trump still out.`,
    );
  }
  if (others.length > 0) {
    const one = others.length === 1;
    parts.push(
      `The ${listed(others)}, the top of ${one ? "its suit, takes the last trick" : "their suits, take the last tricks"}.`,
    );
  }
  return parts.join(" ");
}

/** Why a sweep is certain: the tile taking this trick (or each lead), then the plan for the rest. */
function sweepWhy(
  table: PartnershipTable,
  name: string,
  claim: Extract<LayDownClaim, { kind: "sweep" }>,
  room: RoomInfo | null,
): string {
  if (claim.wins !== undefined) {
    const rest = claim.keys.filter((t) => t !== claim.wins);
    const now = `${whoseOf(name)} ${tileWords(claim.wins)} takes this trick: nothing still to be played can beat it.`;
    return `${now}${then(plan(table, name, rest))}`;
  }
  const answers = claim.answers ?? [];
  if (answers.length === 0) return plan(table, name, claim.keys);
  const leader = who(table, table.turn, room);
  const whatever = `Whatever ${leader === "You" ? "you" : leader} ${leads(leader)}`;
  const tiles = [...new Set(answers.map((a) => a.tile))];
  const [only] = tiles;
  if (tiles.length === 1 && only !== undefined) {
    const rest = claim.keys.filter((t) => t !== only);
    return `${whatever}, ${whoseOf(name).toLowerCase() === "your" ? "your" : whoseOf(name)} ${tileWords(only)} takes it.${then(plan(table, name, rest))}`;
  }
  const each = tiles.map((t) => {
    const suits = answers.filter((a) => a.tile === t).map((a) => suitWords(a.suit));
    return `the ${tileWords(t)} takes ${listedWords(suits)}`;
  });
  const after = `Then ${name === "You" ? "you" : name} ${leads(name)} trumps from the top, and the rest are the top of their suits.`;
  return `${whatever}, ${name === "You" ? "you" : name} can take it: ${each.join("; ")}. ${after}`;
}

function suitWords(suit: Suit): string {
  if (suit === "trump") return "a trump";
  if (suit === "doubles") return "a double";
  return `a lead of ${SUIT_WORDS[suit] ?? String(suit)}`;
}

function listedWords(words: readonly string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} or ${words.at(-1) ?? ""}`;
}

/** Why sure tricks are sure: the tile taking this trick, and the trumps nobody can beat, then their points. */
function sureWhy(name: string, claim: Extract<LayDownClaim, { kind: "sure" }>): string {
  const bosses = claim.keys.filter((t) => t !== claim.wins);
  const one = bosses.length === 1;
  const top = `${listed(bosses)} ${one ? "is the highest trump" : "are the highest trumps"} left, so ${one ? "it wins a trick" : "each wins a trick"} whatever is played`;
  const now =
    claim.wins === undefined
      ? ""
      : `${tileWords(claim.wins)} takes this trick${countedWords(claim.counted ?? [])}: nothing still to be played can beat it`;
  const reason = [now, bosses.length > 0 ? `${now === "" ? "" : "and the "}${top}` : ""]
    .filter((p) => p !== "")
    .join(", ");
  return `${whoseOf(name)} ${reason}. That's ${claim.points} sure points`;
}

/** The count already on the table that a trick-taking tile wins with it: " and the 6-4 on it (10 count)". */
function countedWords(tiles: readonly Tile[]): string {
  if (tiles.length === 0) return "";
  const count = tiles.reduce((n, t) => n + countPoints(t), 0);
  return ` and the ${listed(tiles)} on it (${count} count)`;
}

/** Why more trumps than are out win a trick. */
function outnumberWhy(name: string, claim: Extract<LayDownClaim, { kind: "outnumber" }>): string {
  const holds = name === "You" ? "You hold" : `${name} holds`;
  const tricks = claim.tricks === 1 ? "one of them wins a trick" : `${claim.tricks} of them win a trick`;
  return `${holds} ${claim.keys.length} trumps, and only ${claim.against} more are out. Each trump falls in its own trick, and only a higher trump can take it, so at least ${tricks}. That's ${claim.points} sure ${claim.points === 1 ? "point" : "points"}`;
}

/** The bid being played, as players say it, with a space before it; empty when there is none. */
function bidWords(table: PartnershipTable): string {
  const high = table.result?.bid ?? table.high?.bid ?? null;
  return high === null ? "" : ` ${bidText(high)}`;
}
