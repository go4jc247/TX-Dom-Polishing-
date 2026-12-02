// The double-dummy search: with every hand open, can the bidding side still gain `need` from the tricks left? A yes/no
// question searched depth first, AND over the other side's moves and OR over the bidding side's (alpha-beta with a
// null window), with alike tiles searched once, the likeliest moves first, a transposition table at the start of each
// trick, and a budget of search nodes set by the caller. The search plays and takes back moves on its own scratch
// state; nothing it is given is changed.

import type { Measure } from "./objective.ts";
import type { MoveList, Turn } from "./ordering.ts";
import { distinctMoves, orderMoves, promote } from "./ordering.ts";
import type { CompiledRules } from "./rules.ts";
import { bit, tilesIn } from "./rules.ts";
import { sureTricks, topTrump } from "./sure-tricks.ts";
import { leaderKey, tileKey, TranspositionTable } from "./table.ts";

/** Plays in a hand: up to six seats, up to eight tricks. */
const MAX_PLAYS = 48;
/** Tiles in a hand, at most. */
const MAX_HAND = 8;

/** Thrown when the search has used its budget of nodes; the answer is then unknown. */
export class OutOfBudget extends Error {}

/** The search's starting point, in tile numbers. */
export interface SearchStart {
  readonly rules: CompiledRules;
  readonly measure: Measure;
  /** The seat after each seat in turn order, passing over those sitting out. */
  readonly nextSeat: readonly number[];
  /** Seats playing to each trick. */
  readonly inPlay: number;
  /** Each seat's hand as a mask (a seat sitting out: empty). */
  readonly hands: readonly number[];
  /** The trick in progress: tile numbers and their seats, in order. */
  readonly trickTiles: readonly number[];
  readonly trickSeats: readonly number[];
  readonly leader: number;
  readonly doubleCalled: boolean;
  readonly callOpen: boolean;
  /** Nodes the search may visit in all its questions together. */
  readonly budget: number;
}

export class Search {
  readonly rules: CompiledRules;
  private readonly measure: Measure;
  /** Each side's measure grows by the tricks it takes itself (every objective but Nello). */
  private readonly sidesScoreOwnTricks: boolean;
  private readonly nextSeat: readonly number[];
  private readonly inPlay: number;
  private readonly hands: Int32Array;
  // Every play since the start, trick after trick: the trick in progress starts at `base`.
  private readonly trickTile = new Int8Array(MAX_PLAYS);
  private readonly trickSeat = new Int8Array(MAX_PLAYS);
  /** Where the tile winning its trick so far is, after each play. */
  private readonly trickBest = new Int8Array(MAX_PLAYS);
  private base = 0;
  /** Each ply's moves, best first, at `ply * MAX_HAND`; written by move ordering. */
  private readonly moves: MoveList = {
    tiles: new Int8Array(MAX_PLAYS * MAX_HAND),
    scores: new Int16Array(MAX_PLAYS * MAX_HAND),
    at: 0,
  };
  private readonly turnNow: Turn = {
    seat: 0,
    lead: -1,
    best: 0,
    bestSeat: 0,
    others: 0,
  };
  /** Every tile still in a hand or in the trick. */
  private liveMask = 0;
  /** The move that settled the last question tryMoves answered, or -1 when every move had to be tried. */
  private settledBy = -1;
  private readonly table = new TranspositionTable();
  private readonly budget: number;
  private trickLength = 0;
  private leader: number;
  private turn: number;
  private doubleCalled: boolean;
  private callOpen: boolean;
  private tricksLeft: number;
  private countLeft = 0;
  private handsKey = 0;
  private visited = 0;

  constructor(start: SearchStart) {
    this.rules = start.rules;
    this.measure = start.measure;
    this.sidesScoreOwnTricks = start.measure.favoured.every((f, seat) => f === start.measure.scores[seat]);
    this.nextSeat = start.nextSeat;
    this.inPlay = start.inPlay;
    this.budget = start.budget;
    this.leader = start.leader;
    this.turn = start.leader;
    this.doubleCalled = start.doubleCalled;
    this.callOpen = start.callOpen;
    // The trick's tiles go back into their hands first, so the key and the counts cover the whole trick, and are
    // then played again in order.
    this.hands = Int32Array.from(start.hands);
    start.trickTiles.forEach((t, i) => {
      const seat = start.trickSeats[i] ?? 0;
      this.hands[seat] = (this.hands[seat] ?? 0) | bit(t);
    });
    this.hands.forEach((hand, seat) => {
      for (const t of tilesIn(hand)) this.handsKey ^= tileKey(seat, t);
    });
    this.liveMask = this.handsMask();
    const all = tilesIn(this.liveMask);
    this.countLeft = all.reduce((sum, t) => sum + (this.rules.count[t] ?? 0), 0);
    this.tricksLeft = all.length / this.inPlay;
    start.trickTiles.forEach((t, i) => this.place(start.trickSeats[i] ?? 0, t));
  }

  /** Nodes visited so far. */
  get nodes(): number {
    return this.visited;
  }

  /** Tricks still to finish, the one in progress among them. */
  get tricksToPlay(): number {
    return this.tricksLeft;
  }

  /** The seat to play now. */
  get toPlay(): number {
    return this.turn;
  }

  /** Every tile the seat to play may play. */
  legalMoves(): number {
    return this.rules.legal(this.hands[this.turn] ?? 0, this.leadTile(), this.doubleCalled);
  }

  /** Every tile still in a hand or in the trick. */
  live(): number {
    return this.liveMask;
  }

  /** Every tile still in a hand or in the trick but not in the hand of the seat to play. */
  outside(): number {
    return this.liveMask & ~(this.hands[this.turn] ?? 0);
  }

  /** Whether leading `t` now offers a call for the double. */
  mayCall(t: number): boolean {
    return this.trickLength === 0 && this.callOpen && this.rules.callable(t);
  }

  /** Whether, after the seat to play plays `t` (calling for the double or not), the measure can still gain `need`. */
  reachesAfter(t: number, call: boolean, need: number): boolean {
    return this.tryMove(t, call, need);
  }

  /** Whether the measure can still gain `need` from here, with best play by every seat. */
  reaches(need: number): boolean {
    return this.reach(need);
  }

  /** The most the measure could still gain: every trick left, with all the count when it is points. */
  most(): number {
    return this.tricksLeft + (this.measure.countsPoints ? this.countLeft : 0);
  }

  private handsMask(): number {
    return this.hands.reduce((mask, hand) => mask | hand, 0);
  }

  private leadTile(): number {
    return this.trickLength === 0 ? -1 : (this.trickTile[this.base] ?? -1);
  }

  /**
   * At a trick's start, whether what each side is sure to take settles the question: yes when the bidding side's sure
   * gain reaches `need`, no when the other side's leaves less than `need` to gain; null when neither does. A side is
   * sure of its leader's sure tricks, and of the trick the top trump takes (whoever holds it). The larger of the two,
   * not their sum: when the leader's sure tricks don't hold the top trump they hold no trump at all, and none outside
   * it either. Only for a measure that counts a side's own tricks (not Nello, where the bidder plays to lose them).
   */
  private settledBySureTricks(need: number): boolean | null {
    if (!this.sidesScoreOwnTricks) return null;
    const hand = this.hands[this.leader] ?? 0;
    const leaderSure = sureTricks(this.rules, hand, this.liveMask & ~hand, this.measure.countsPoints);
    const leaderOurs = this.measure.favoured[this.leader] === 1;
    const top = this.topTrumpTrick();
    const ours = Math.max(leaderOurs ? leaderSure : 0, top.ours ? top.worth : 0);
    const theirs = Math.max(leaderOurs ? 0 : leaderSure, top.ours ? 0 : top.worth);
    if (need <= ours) return true;
    return need > this.most() - theirs ? false : null;
  }

  /**
   * What the trick the top trump takes is sure to add to the measure for the side holding it (0 when no trump is
   * left: only that tile's count is sure, not the others'), and whether that is the bidding side.
   */
  private topTrumpTrick(): { worth: number; ours: boolean } {
    const top = topTrump(this.rules, this.liveMask);
    if (top < 0) return { worth: 0, ours: false };
    const worth = 1 + (this.measure.countsPoints ? (this.rules.count[top] ?? 0) : 0);
    const holder = this.hands.findIndex((hand) => (hand & bit(top)) !== 0);
    return { worth, ours: this.measure.favoured[holder] === 1 };
  }

  private reach(need: number): boolean {
    if (need <= 0) return true;
    if (need > this.most()) return false;
    this.visited++;
    if (this.visited > this.budget) throw new OutOfBudget("the search used its budget of nodes");
    return this.trickLength > 0 ? this.tryMoves(need, -1) : this.reachFromTrickStart(need);
  }

  /** `reach` at a trick's start: what the table knows, then the leader's sure tricks, before searching. */
  private reachFromTrickStart(need: number): boolean {
    const key = this.handsKey ^ leaderKey(this.leader);
    const known = this.table.find(key, this.hands, this.leader);
    if (known !== null && known.lower >= need) return true;
    if (known !== null && known.upper < need) return false;
    const sure = this.settledBySureTricks(need);
    if (sure !== null) return sure;
    const reached = this.tryMoves(need, known !== null ? known.move : -1);
    this.table.record(key, this.hands, this.leader, {
      need,
      reached,
      most: this.most(),
      move: this.settledBy,
    });
    return reached;
  }

  /** The seat to play and the trick so far, for move ordering (in the one object reused at every node). */
  private turnSoFar(): Turn {
    const turn = this.turnNow;
    const best = this.trickBest[this.base + this.trickLength - 1] ?? 0;
    turn.seat = this.turn;
    turn.lead = this.leadTile();
    turn.best = this.trickTile[best] ?? 0;
    turn.bestSeat = this.trickSeat[best] ?? 0;
    turn.others = this.liveMask & ~(this.hands[this.turn] ?? 0);
    return turn;
  }

  /** Tries the seat to play's moves, `first` (a move that settled a question like this before) first. */
  private tryMoves(need: number, first: number): boolean {
    const favoured = this.measure.favoured[this.turn] === 1;
    const at = (this.base + this.trickLength) * MAX_HAND;
    this.moves.at = at;
    const moves = distinctMoves(this.rules, this.legalMoves(), this.liveMask, this.outside());
    const n = orderMoves(this.rules, moves, this.turnSoFar(), this.measure, this.moves);
    if (first >= 0 && (moves & bit(first)) !== 0) promote(this.moves, n, first);
    for (let i = at; i < at + n; i++) {
      const t = this.moves.tiles[i] ?? 0;
      const settled =
        this.tryMove(t, false, need) === favoured || (this.mayCall(t) && this.tryMove(t, true, need) === favoured);
      if (settled) {
        this.settledBy = t;
        return favoured;
      }
    }
    this.settledBy = -1;
    return !favoured;
  }

  /** Puts tile `t` from `seat`'s hand into the trick. */
  private place(seat: number, t: number): void {
    this.hands[seat] = (this.hands[seat] ?? 0) & ~bit(t);
    this.handsKey ^= tileKey(seat, t);
    const at = this.base + this.trickLength;
    this.trickTile[at] = t;
    this.trickSeat[at] = seat;
    const before = this.trickBest[at - 1] ?? 0;
    const wins = at === this.base || this.rules.beats(t, this.trickTile[before] ?? 0, this.trickTile[this.base] ?? 0);
    this.trickBest[at] = wins ? at : before;
    this.trickLength += 1;
    this.turn = this.nextSeat[seat] ?? 0;
  }

  /** Takes the last tile out of the trick and back into its seat's hand. */
  private unplace(): void {
    const at = this.base + this.trickLength - 1;
    const seat = this.trickSeat[at] ?? 0;
    const t = this.trickTile[at] ?? 0;
    this.hands[seat] = (this.hands[seat] ?? 0) | bit(t);
    this.handsKey ^= tileKey(seat, t);
    this.trickLength -= 1;
    this.turn = seat;
  }

  private tryMove(t: number, call: boolean, need: number): boolean {
    const calledBefore = this.doubleCalled;
    const openBefore = this.callOpen;
    if (this.trickLength === 0) {
      this.doubleCalled = call;
      this.callOpen = false;
    }
    this.place(this.turn, t);
    // Undone in `finally`: a search that runs out of budget throws, and its caller goes on with the next move.
    try {
      return this.trickLength === this.inPlay ? this.takeTrick(need) : this.reach(need);
    } finally {
      this.unplace();
      this.doubleCalled = calledBefore;
      this.callOpen = openBefore;
    }
  }

  /** The complete trick goes to its winner, who leads the next; the measure gains what it is worth. */
  private takeTrick(need: number): boolean {
    const winner = this.trickSeat[this.trickBest[this.base + this.trickLength - 1] ?? 0] ?? 0;
    let count = 0;
    for (let i = 0; i < this.trickLength; i++) count += this.rules.count[this.trickTile[this.base + i] ?? 0] ?? 0;
    const scored = this.measure.scores[winner] === 1;
    const value = scored ? 1 + (this.measure.countsPoints ? count : 0) : 0;
    const { leader, trickLength, doubleCalled } = this;
    this.leader = winner;
    this.turn = winner;
    this.base += trickLength;
    this.trickLength = 0;
    this.doubleCalled = false;
    this.tricksLeft -= 1;
    this.countLeft -= count;
    const liveBefore = this.liveMask;
    for (let i = 0; i < trickLength; i++) this.liveMask &= ~bit(this.trickTile[this.base - trickLength + i] ?? 0);
    try {
      return this.reach(need - value);
    } finally {
      this.leader = leader;
      this.base -= trickLength;
      this.trickLength = trickLength;
      this.doubleCalled = doubleCalled;
      this.tricksLeft += 1;
      this.countLeft += count;
      this.liveMask = liveBefore;
    }
  }
}
