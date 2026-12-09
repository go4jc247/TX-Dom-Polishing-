// Lay-down: a player shows their hand and takes every remaining trick for their team (RULES-T42.md 7.14). Any player
// may, at any point in the play, their turn or not (R-068). It is allowed only when it is certain from what that player
// can see (their own hand and the tiles already played), whatever the hidden tiles are and however the others play, so
// offering it never leaks anyone's hand and a claim can't be wrong.
//
// On lead, they lead trumps from the top until nobody else can hold one, then the rest. Each holder must follow trump,
// so after as many trump leads as there are hidden trumps, none are left: those leads must each beat every hidden
// trump. After that a lead wins when no hidden tile of its suit outranks it. Not on lead, they must first be sure to
// win the trick being played, whatever is led and played to it, with a tile that leaves a hand certain on lead.
//
// John (2026-12-07) adds a second claim to a points bid: a trump no hidden tile outranks wins whatever trick it is
// played to, so a player holding trumps like that has their tricks' points for sure, and when those points alone make
// the bid (the bidder's side) or set it (the other side), they may lay down too. Each claim names the tiles it rests
// on, so the table can show why. Two more sure tricks count (John): a tile that wins the trick on the table now
// whatever the hidden tiles are (once trumps are gone, a double led to can be one), and a trump count: each of a
// player's trumps lies in its own trick, and the other team can overtrump at most as many of those tricks as there are
// trumps out of this player's sight, so holding more trumps than that wins the difference in tricks for sure.

import type { PerSeat, Seat } from "../seats.ts";
import { atSeat } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import { countPoints } from "../tiles.ts";
import type { Contract, Play, Suit } from "./contract.ts";
import { follows, isTrump, ledSuit, legalPlays, rankIn, trickWinner } from "./contract.ts";
import type { Trick } from "./trick.ts";
import { playedTiles } from "./trick.ts";

function trumpRanks(tiles: readonly Tile[], c: Contract): number[] {
  return tiles
    .filter((t) => isTrump(t, c))
    .map((t) => rankIn(t, "trump", c))
    .sort((a, b) => b - a);
}

/**
 * Whether the bidder's trumps draw every hidden trump, each lead winning its trick. One seat might hold every hidden
 * trump, but never more tiles than the bidder has left (on lead, every seat holds as many), so the leads needed are
 * the hidden trumps or the bidder's tiles, whichever is fewer (R-068).
 */
function drawsTrumps(hand: readonly Tile[], hidden: readonly Tile[], c: Contract): boolean {
  const theirs = trumpRanks(hidden, c);
  const [theirBest] = theirs;
  if (theirBest === undefined) return true;
  const ours = trumpRanks(hand, c);
  const lastNeeded = ours[Math.min(theirs.length, hand.length) - 1];
  return lastNeeded !== undefined && lastNeeded > theirBest;
}

function topOfItsSuit(t: Tile, hidden: readonly Tile[], c: Contract): boolean {
  const suit = ledSuit(t, c);
  const rank = rankIn(t, suit, c);
  return !hidden.some((h) => follows(h, suit, c) && rankIn(h, suit, c) > rank);
}

/**
 * Why a lay-down is certain: every trick left, its tiles (`keys`, starting with `wins` when it takes the trick on the
 * table now); sure tricks (`keys`, starting with `wins` when it takes
 * the trick on the table now) whose points decide the bid; or more trumps (`keys`) than are out of sight (`against`),
 * winning `tricks` tricks for sure.
 */
export type LayDownClaim =
  | {
      readonly kind: "sweep";
      readonly keys: readonly Tile[];
      readonly wins?: Tile;
      /** The suit led to the trick `wins` takes, so the reason can say "the top five left". */
      readonly led?: Suit;
      /** Before anyone leads to the trick: the tile that takes each suit that may be led. */
      readonly answers?: readonly Answer[];
      /** How many trumps are out of the claimant's sight, so the reason can say how many its trumps pull. */
      readonly trumpsOut: number;
    }
  | {
      readonly kind: "sure";
      readonly keys: readonly Tile[];
      readonly wins?: Tile;
      readonly led?: Suit;
      /** The tiles with count already on the table that `wins` takes with it, so the reason can name them (John). */
      readonly counted?: readonly Tile[];
      readonly points: number;
      /** The points the claimant's team had already, so the reason can add them up (John). */
      readonly before: number;
      readonly outcome: "made" | "set";
    }
  | {
      /** A Nello bidder who can take no trick whatever is led (John, 2026-12-09): `keys` is the bidder's hand. */
      readonly kind: "nello";
      readonly keys: readonly Tile[];
    }
  | {
      readonly kind: "outnumber";
      readonly keys: readonly Tile[];
      readonly against: number;
      readonly tricks: number;
      readonly points: number;
      readonly before: number;
      readonly outcome: "made" | "set";
    };

/** The tile a claimant takes a trick with when `suit` is led to it. */
export interface Answer {
  readonly suit: Suit;
  readonly tile: Tile;
}

/** What a sure-tricks claim sees of the hand being played, from the claiming seat. */
export interface SureView {
  readonly seat: Seat;
  /** Any other seat, standing for whoever plays a hidden tile. */
  readonly rival: Seat;
  readonly hand: readonly Tile[];
  /** The trick on the table. */
  readonly trick: readonly Play[];
  /** The tiles this seat may play to it, or none when it has played to it or someone else is to lead. */
  readonly mayPlay: readonly Tile[];
  /** Every tile out of this seat's sight: not in its hand, not played. */
  readonly hidden: readonly Tile[];
  /** How many other seats have still to play to the trick on the table. */
  readonly othersToPlay: number;
  readonly contract: Contract;
  /** A trick's points from its tiles. */
  readonly worth: (tiles: readonly Tile[]) => number;
}

/** The sure tricks of a claim: the tiles, the trick-winning one first, and their points. */
export interface SureTricks {
  readonly keys: readonly Tile[];
  readonly wins: Tile | null;
  /** The tiles with count on the table that `wins` takes. */
  readonly counted: readonly Tile[];
  readonly points: number;
}

/** Whether `t` played now takes the trick on the table, whatever hidden tile the seats still to play add to it. */
function winsNow(v: SureView, t: Tile): boolean {
  const plays = [...v.trick, { seat: v.seat, tile: t }];
  if (trickWinner(plays, v.contract).seat !== v.seat) return false;
  if (v.othersToPlay === 0) return true;
  return v.hidden.every((h) => trickWinner([...plays, { seat: v.rival, tile: h }], v.contract).seat === v.seat);
}

/**
 * The most points this seat is sure of: a tile that takes the trick on the table now (with that trick's points), and
 * the trumps no hidden tile outranks among the rest. Without such a tile, a trump on the table may beat one of those
 * trumps played to it, so it counts against them.
 */
export function sureTricks(v: SureView): SureTricks | null {
  const onTable = v.trick.filter((p) => p.seat !== v.seat).map((p) => p.tile);
  const bosses = bossTrumps(v.hand, [...v.hidden, ...onTable], v.contract);
  let best: SureTricks | null =
    bosses.length === 0
      ? null
      : { keys: bosses, wins: null, counted: [], points: bosses.reduce((n, t) => n + v.worth([t]), 0) };
  for (const t of v.mayPlay.filter((m) => winsNow(v, m))) {
    const rest = bossTrumps(
      v.hand.filter((h) => h !== t),
      v.hidden,
      v.contract,
    );
    const now = v.worth([...v.trick.map((p) => p.tile), t]);
    const points = rest.reduce((n, b) => n + v.worth([b]), now);
    const counted = v.trick.map((p) => p.tile).filter((x) => countPoints(x) > 0);
    if (best === null || points > best.points) best = { keys: [t, ...rest], wins: t, counted, points };
  }
  return best;
}

/**
 * The tricks this seat's trumps are sure of by count alone: each of its trumps lies in its own trick, and only a trump
 * of the other team can take such a trick from it, so holding more trumps than are out of sight (on the table from
 * another seat, or hidden) wins the difference. Its trumps, how many are out of sight, and the tricks; or null.
 */
export function outnumbers(v: SureView): { keys: Tile[]; against: number; tricks: number } | null {
  const keys = v.hand
    .filter((t) => isTrump(t, v.contract))
    .sort((a, b) => rankIn(b, "trump", v.contract) - rankIn(a, "trump", v.contract));
  const onTable = v.trick.filter((p) => p.seat !== v.seat).map((p) => p.tile);
  const against = [...v.hidden, ...onTable].filter((t) => isTrump(t, v.contract)).length;
  return keys.length > against ? { keys, against, tricks: keys.length - against } : null;
}

/** The trumps in `tiles` that no hidden tile outranks, highest first: each wins whatever trick it is played to. */
export function bossTrumps(tiles: readonly Tile[], hidden: readonly Tile[], c: Contract): Tile[] {
  const [theirBest] = trumpRanks(hidden, c);
  return tiles
    .filter((t) => isTrump(t, c) && (theirBest === undefined || rankIn(t, "trump", c) > theirBest))
    .sort((a, b) => rankIn(b, "trump", c) - rankIn(a, "trump", c));
}

/** Tiles from the top: trumps high to low, then the rest by their rank in their own suit. */
function fromTheTop(tiles: readonly Tile[], c: Contract): Tile[] {
  const order = (t: Tile): number => (isTrump(t, c) ? 100 : 0) + rankIn(t, ledSuit(t, c), c);
  return [...tiles].sort((a, b) => order(b) - order(a));
}

/** `hidden`: every tile not in the bidder's hand and not yet played. */
export function layDownIsCertain(hand: readonly Tile[], hidden: readonly Tile[], c: Contract): boolean {
  if (c.kind === "nello" || hand.length === 0) return false;
  if (!drawsTrumps(hand, hidden, c)) return false;
  return hand.filter((t) => !isTrump(t, c)).every((t) => topOfItsSuit(t, hidden, c));
}

/** A hand being played, as much of any game's state as the lay-down rule reads. */
export interface HandInPlay {
  readonly phase: string;
  readonly turn: Seat;
  readonly hands: PerSeat<readonly Tile[]>;
  readonly contract: Contract | null;
  readonly trick: readonly Play[];
  readonly tricks: readonly Trick[];
  readonly callPending: boolean;
  /** Call for the Double is in force this trick (contract.ts FollowRules). */
  readonly doubleCalled: boolean;
}

/** Whether `seat` wins the trick `plays`, whatever hidden tile anyone still to play adds to it. */
function surelyWinning(plays: readonly Play[], seat: Seat, hidden: readonly Tile[], c: Contract): boolean {
  if (trickWinner(plays, c).seat !== seat) return false;
  const other: Seat = seat === 0 ? 1 : 0;
  return hidden.every((tile) => trickWinner([...plays, { seat: other, tile }], c).seat === seat);
}

/** A player thinking of laying down, and what they know: their tiles, the tiles hidden from them, the contract. */
interface Claimant {
  readonly seat: Seat;
  readonly tiles: readonly Tile[];
  readonly hidden: readonly Tile[];
  readonly contract: Contract;
}

/**
 * Whether the claimant has a tile to play to `trick` (led, not yet played to by them) that surely wins it and leaves
 * a hand certain on lead. `forces`: the Call for the Double rules to be sure under (both, for a lead not yet made).
 */
function answers(trick: readonly Play[], who: Claimant, forces: readonly boolean[]): boolean {
  const { seat, tiles, contract: c } = who;
  const lead = trick[0]?.tile ?? null;
  const unseen = who.hidden.filter((h) => !trick.some((p) => p.tile === h));
  return forces.every((forceTrumpDouble) =>
    legalPlays(tiles, lead, c, { forceTrumpDouble }).some(
      (t) =>
        surelyWinning([...trick, { seat, tile: t }], seat, unseen, c) &&
        layDownIsCertain(
          tiles.filter((x) => x !== t),
          unseen,
          c,
        ),
    ),
  );
}

/**
 * The tiles a sweeping lay-down by `seat` rests on, to show (John): when it is still to play to the trick on the table,
 * the tile that surely takes it and leaves a hand certain on lead, then every other tile from the top. Seeing the 4-0
 * led, a hand of 6-6, 4-4 and 0-0 rests on the 4-4 taking this trick, then the 6-6 and 0-0 the rest.
 */
export function sweepKeys(hand: HandInPlay, seat: Seat, set: readonly Tile[]): SweepKeys {
  const tiles = atSeat(hand.hands, seat);
  const c = hand.contract;
  if (c === null || hand.trick.some((p) => p.seat === seat))
    return { keys: fromTheTop(tiles, c ?? NO_TRUMP), wins: null };
  const lead = hand.trick[0]?.tile ?? null;
  const hidden = hiddenFrom(hand, seat, set);
  if (lead === null) {
    const answers = hand.turn === seat ? [] : answersTo(hand, { seat, tiles, hidden, contract: c });
    return { keys: fromTheTop(tiles, c), wins: null, ...(answers.length > 0 ? { answers } : {}) };
  }
  const unseen = hidden.filter((h) => !hand.trick.some((p) => p.tile === h));
  const wins = winner(hand.trick, { seat, tiles, hidden: unseen, contract: c }, hand.doubleCalled);
  const rest = fromTheTop(
    tiles.filter((t) => t !== wins),
    c,
  );
  return { keys: wins === null ? rest : [wins, ...rest], wins };
}

/** A sweep's tiles, the one taking the trick on the table (if any) first, and how it answers each lead before one. */
export interface SweepKeys {
  readonly keys: Tile[];
  readonly wins: Tile | null;
  readonly answers?: Answer[];
}

const NO_TRUMP: Contract = { kind: "noTrump" };

/** The tile that surely takes `trick` and leaves the claimant's hand certain on lead, or null. */
function winner(trick: readonly Play[], who: Claimant, forceTrumpDouble: boolean): Tile | null {
  const { seat, tiles, hidden, contract: c } = who;
  const lead = trick[0]?.tile ?? null;
  const rest = (t: Tile): Tile[] => tiles.filter((x) => x !== t);
  return (
    legalPlays(tiles, lead, c, { forceTrumpDouble }).find(
      (t) => surelyWinning([...trick, { seat, tile: t }], seat, hidden, c) && layDownIsCertain(rest(t), hidden, c),
    ) ?? null
  );
}

/** Before anyone leads: for each suit a hidden tile could lead, the claimant's tile that takes it (first found). */
function answersTo(hand: HandInPlay, who: Claimant): Answer[] {
  const found = new Map<Suit, Tile>();
  for (const lead of who.hidden) {
    const suit = ledSuit(lead, who.contract);
    if (found.has(suit)) continue;
    const unseen = who.hidden.filter((h) => h !== lead);
    const tile = winner([{ seat: hand.turn, tile: lead }], { ...who, hidden: unseen }, false);
    if (tile !== null) found.set(suit, tile);
  }
  return [...found].map(([suit, tile]) => ({ suit, tile }));
}

/** Whether the claimant, not on lead, surely takes the trick being played (led or not) and every trick after it. */
function takesThisTrick(hand: HandInPlay, who: Claimant): boolean {
  const { seat, tiles, hidden, contract: c } = who;
  if (hand.trick.some((p) => p.seat === seat))
    return surelyWinning(hand.trick, seat, hidden, c) && layDownIsCertain(tiles, hidden, c);
  if (hand.trick.length > 0) return answers(hand.trick, who, [hand.doubleCalled]);
  return hidden.every((tile) => answers([{ seat: hand.turn, tile }], who, [false, true]));
}

/**
 * Whether `seat` may lay down now (R-068): any player, in the play, their turn or not, with two tricks or more left
 * and a claim that is certain whatever the hidden tiles are. Hidden is every tile of the game's `set` but their hand,
 * the tiles played and any tile `shown` face up out of play. Never in a Nello, where the bidder must lose every trick.
 */
export function mayLayDown(hand: HandInPlay, seat: Seat, set: readonly Tile[], shown: readonly Tile[] = []): boolean {
  const { contract } = hand;
  if (hand.phase !== "play" || hand.callPending || contract === null || contract.kind === "nello") return false;
  const tiles = atSeat(hand.hands, seat);
  const playedToThis = hand.trick.some((p) => p.seat === seat);
  if (tiles.length + (playedToThis ? 1 : 0) < 2) return false;
  const hidden = hiddenFrom(hand, seat, set, shown);
  if (hand.trick.length === 0 && seat === hand.turn) return layDownIsCertain(tiles, hidden, contract);
  return takesThisTrick(hand, { seat, tiles, hidden, contract });
}

/** Every tile of `set` hidden from `seat`: not in their hand, not played, not `shown` face up. */
export function hiddenFrom(hand: HandInPlay, seat: Seat, set: readonly Tile[], shown: readonly Tile[] = []): Tile[] {
  const seen = new Set([...atSeat(hand.hands, seat), ...playedTiles(hand.tricks, hand.trick), ...shown]);
  return set.filter((t) => !seen.has(t));
}

/**
 * Whether a Nello bidder's `hand` can never be the highest tile when following a lead (John, 2026-12-09): in every
 * suit a tile in `out` could be led in, each of the bidder's tiles of that suit ranks below every such tile, so
 * whatever is led to a trick outranks the bidder's. `out` is every tile the bidder can't see, with the lead on the
 * table. The caller makes sure a defender leads (never the bidder's own lead: both defenders might be void in it).
 */
export function nelloSafe(hand: readonly Tile[], out: readonly Tile[], c: Contract): boolean {
  return hand.every((t) =>
    out.every((u) => {
      const suit = ledSuit(u, c);
      return !follows(t, suit, c) || rankIn(t, suit, c) < rankIn(u, suit, c);
    }),
  );
}
