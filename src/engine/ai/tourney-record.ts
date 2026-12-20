// The bot tournament's full record (John, 2026-12-20: "log an entire game with minimal characters", with "the bots'
// decisions, why they chose"): each hand of a mini game as one short line that holds what everyone was dealt, every
// bid, the contract and every play, each bid and play with a one-letter reason. A tile is one character (its place in
// ALPHABET); a play is one character too, the tile's position in its player's hand and the reason together. Who plays
// next is never written: the bidder leads, play goes round the table and each trick's winner leads the next, so
// `replayHand` rebuilds the hand by playing the line back through the engine. The export's guide (client/ui/
// tourney-file.ts) explains it all for a reader without the code.

import type { Contract } from "../core/contract.ts";
import { trickWinner } from "../core/contract.ts";
import type { GameId, GameState, Action as AnyAction, SeatView } from "../games.ts";
import { GAMES } from "../games.ts";
import type { MoonBid, MoonState } from "../moon/state.ts";
import type { Seat } from "../seats.ts";
import { teamOf } from "../seats.ts";
import type { Bid } from "../t42/bidding.ts";
import type { GameState as PairState } from "../t42/state.ts";
import { DEFAULT_OPTIONS } from "../t42/options.ts";
import type { Tile } from "../tiles.ts";
import type { Why } from "./why.ts";

/** The 62 characters of the record, in order: a tile's or a play's character is its place here. */
export const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** A tile's place in the double-seven set, high end first: 0-0 is 0, 1-0 is 1, 1-1 is 2, ... 7-7 is 35. */
export function tileIndex(t: Tile): number {
  const hi = Number(t[0]);
  return (hi * (hi + 1)) / 2 + Number(t[1]);
}

export function tileChar(t: Tile): string {
  return ALPHABET[tileIndex(t)] ?? "?";
}

/** The tile a character stands for, or null. */
export function charTile(c: string): Tile | null {
  const i = ALPHABET.indexOf(c);
  if (i < 0 || i > 35) return null;
  let hi = 0;
  while (((hi + 1) * (hi + 2)) / 2 <= i) hi += 1;
  return `${hi}${i - (hi * (hi + 1)) / 2}` as Tile;
}

/**
 * Why a play was made, its letter and its meaning: what the full bot meant (W to X, from its own notes, why.ts) or the
 * character's own touch on it (s, o). A play's character is ALPHABET[position * 8 + reason].
 */
export const PLAY_REASONS = [
  ["W", "wins: a sure winner, pulling or drawing trump, the bidder's order of winners"],
  ["T", "throws: can't win, gives up a spare, leads the tile it needs least or an off it can afford"],
  ["K", "count: gives count to a team-mate who has the trick, or fights for a trick with count"],
  ["S", "signal: a team-mate of the bidder tells the bidder about its doubles (Tennessee 51)"],
  ["D", "deals: played out or solved likely deals and took the tile that does best"],
  ["X", "plain: the plain rules, or the only tile it may play"],
  ["s", "slip: the character slipped (low Steady or Memory) and played another tile than the full bot"],
  ["o", "overtook: the character took its own team-mate's trick (low Team)"],
] as const;

/** Why a bid or pass was made: as the full bot would, or the character's Nerve made it bolder or more cautious. */
export const BID_REASONS = [
  ["F", "as the full bot would bid"],
  ["B", "bolder than the full bot: a higher bid, or a bid where it would pass"],
  ["C", "more cautious than the full bot: a lower bid, or a pass where it would bid"],
  ["D", "defending: never bids (the offense-against-defense test)"],
] as const;

const REASONS_PER_PLAY = 8;
const W = 0;
const T = 1;
const K = 2;
const S = 3;
const D = 4;
const X = 5;
const SLIP = 6;
const OVER = 7;

/** The full bot's reason for a play, from its notes; checked in this order, the first that fits. */
const PLAY_NOTES: readonly (readonly [RegExp, number])[] = [
  [/signals the bidder/, S],
  [/gives it count|fights for a trick with count/, K],
  [/likely deals|Searched the deals|played out|Played out/, D],
  [
    /can't win|gives up a spare|needs least|Kept the lead|no sure winner|net the most count|least likely to take|throws/,
    T,
  ],
  [
    /sure winner|cashes|pulls trump|draws trump|sweep order|John's order|flush out|takes the trick|strongest tile|0-0/,
    W,
  ],
];

function playReason(why: Why): number {
  return PLAY_NOTES.find(([re]) => re.test(why.basic))?.[1] ?? X;
}

const isPair = (s: GameState): s is PairState => s.game !== "moon";

/** A bid as written: "." a pass, "34" a plain bid, "m2" a bid of 2 marks, "n1" Nello for 1 mark; Moon "5" or "s". */
function bidToken(bid: Bid | MoonBid | null): string {
  if (bid === null) return ".";
  if ("tricks" in bid) return bid.shoot ? "s" : String(bid.tricks);
  if (bid.nello) return `n${bid.marks}`;
  return bid.marks > 1 ? `m${bid.marks}` : String(bid.points);
}

/** How high a bid reaches, to tell a bolder or more cautious one: -1 for a pass. */
function bidHeight(bid: Bid | MoonBid | null): number {
  if (bid === null) return -1;
  if ("tricks" in bid) return bid.shoot ? 8 : bid.tricks;
  return bid.points + bid.marks * 100;
}

const actionBid = (a: AnyAction | null): Bid | MoonBid | null => (a !== null && a.type === "bid" ? a.bid : null);

/** A contract as written: a pip 0-7, D doubles (follow me), d doubles, n no trump, N Nello, O Nello doubles apart. */
function contractToken(c: Contract): string {
  switch (c.kind) {
    case "pip":
      return String(c.pip);
    case "doubles":
      return c.followMe ? "D" : "d";
    case "noTrump":
      return "n";
    case "nello":
      return c.doublesOwnSuit ? "O" : "N";
  }
}

function contractFrom(token: string): Contract | null {
  if (/^[0-7]$/.test(token)) return { kind: "pip", pip: Number(token) as 0 } as Contract;
  if (token === "D" || token === "d") return { kind: "doubles", followMe: token === "D" };
  if (token === "n") return { kind: "noTrump" };
  if (token === "N" || token === "O") return { kind: "nello", doublesOwnSuit: token === "O" };
  return null;
}

/**
 * Writes one hand as it is played: `start` with the deal, `move` for every move with the bot's reasons, `line` at the
 * end. Who sits where is a letter per seat: A and B the mini game's characters (C the third in Texas Moon), - a partner.
 */
export class HandRecord {
  readonly #seats: string;
  readonly #dealer: Seat;
  readonly #deal: string;
  /** Each seat's hand as play began, for a play's position: the deal, the bidder's after a Moon widow trade. */
  #hands: (readonly Tile[])[];
  readonly #bids: string[] = [];
  #widow = "";
  #contract = "";
  #plays = "";

  constructor(start: GameState, seats: string) {
    this.#seats = seats;
    this.#dealer = start.dealer;
    this.#hands = start.hands.map((h) => [...h]);
    const deal = start.hands.map((h) => h.map(tileChar).join("")).join("");
    this.#deal = start.game === "moon" ? `${deal}/${tileChar(start.widow)}` : deal;
  }

  /** Notes `action` by `seat` in `before` (the state it was chosen in): `full` the full bot's move and `why` its notes. */
  move(before: GameState, view: SeatView, action: AnyAction, full: AnyAction | null, why: Why): void {
    if (action.type === "bid" || action.type === "pass") this.#bids.push(bidEntry(action, full));
    else if (action.type === "swap" || action.type === "keep") this.#widow = this.#trade(before.turn, action);
    else if (action.type === "contract") this.#contract = contractEntry(action);
    else if (action.type === "play") this.#plays += this.#play(before, view, action.tile, full, why);
    else this.#plays += SIGNS[action.type === "layDown" ? "layDown" : action.call ? "call" : "noCall"];
  }

  #trade(seat: Seat, action: AnyAction): string {
    const hand = this.#hands[seat] ?? [];
    return action.type === "swap" ? `w${ALPHABET[hand.indexOf(action.tile)] ?? "?"}` : "wk";
  }

  #play(before: GameState, view: SeatView, tile: Tile, full: AnyAction | null, why: Why): string {
    if (before.tricks.length === 0 && before.trick.length === 0 && this.#plays === "")
      this.#hands = before.hands.map((h) => [...h]);
    const position = (this.#hands[before.turn] ?? []).indexOf(tile);
    const touched = full?.type === "play" && full.tile !== tile;
    const reason = touched ? touch(view, before, tile) : playReason(why);
    return ALPHABET[position * REASONS_PER_PLAY + reason] ?? "?";
  }

  /** A pass by a seat that only defends (the offense-against-defense test). */
  defend(): void {
    this.#bids.push(".D");
  }

  /** The hand as one line, with its result after a bar: M or S (made or set) and the points or scores. */
  line(end: GameState): string {
    const head = `${this.#seats} d${this.#dealer} ${this.#deal} ${this.#bids.join("")}${this.#widow} ${this.#contract} ${this.#plays}`;
    return `${head} |${resultOf(end)}`;
  }
}

/** The signs in the plays that are no play. */
const SIGNS = { call: "+", noCall: "=", layDown: "!" } as const;

/** A bid or pass and its reason: as the full bot would, bolder or more cautious. */
function bidEntry(action: AnyAction, full: AnyAction | null): string {
  const [mine, meant] = [bidHeight(actionBid(action)), bidHeight(actionBid(full))];
  const reason = mine === meant ? "F" : mine > meant ? "B" : "C";
  return bidToken(actionBid(action)) + reason;
}

/** The contract, and in a Tennessee 51 Nello the opponent sitting out. */
function contractEntry(action: AnyAction): string {
  if (action.type !== "contract") return "";
  const out = "opponentOut" in action && action.opponentOut !== undefined ? String(action.opponentOut) : "";
  return contractToken(action.contract) + out;
}

/** A character's own play: overtaking its team-mate's trick, or else a slip. */
function touch(view: SeatView, before: GameState, tile: Tile): number {
  if (!isPair(before) || view.game === "moon" || before.trick.length === 0 || before.contract === null) return SLIP;
  if (before.contract.kind === "nello") return SLIP;
  const winning = trickWinner(before.trick, before.contract).seat;
  const mine = trickWinner([...before.trick, { seat: before.turn, tile }], before.contract).seat;
  return winning !== before.turn && teamOf(winning) === teamOf(before.turn) && mine === before.turn ? OVER : SLIP;
}

function resultOf(end: GameState): string {
  const r = end.result;
  if (r === null) return "?";
  if (end.game === "moon") {
    const m = (end as MoonState).result;
    return m === null ? "?" : `${m.made ? "M" : "S"}${m.scored.join(",")}`;
  }
  const p = r as PairState["result"];
  if (p === null) return "?";
  const made = p.outcome === "made" || p.outcome === "nelloMade";
  return `${made ? "M" : "S"}${p.points.join("-")}`;
}

/** The pieces of a hand's line. */
export interface HandLine {
  readonly seats: string;
  readonly dealer: Seat;
  readonly hands: readonly (readonly Tile[])[];
  readonly widow: Tile | null;
  readonly bids: string;
  readonly contract: string;
  readonly plays: string;
  readonly result: string;
}

const HAND_SIZES: { readonly [G in GameId]: { seats: number; size: number } } = {
  t42: { seats: 4, size: 7 },
  tn51: { seats: 6, size: 6 },
  moon: { seats: 3, size: 7 },
};

/** Splits a hand's line into its pieces; null when it doesn't read. */
export function parseHand(game: GameId, line: string): HandLine | null {
  const parts = /^(\S+) d(\d) (\S+) (\S+) (\S+) (\S*) \|(\S*)$/.exec(line.trim())?.slice(1);
  if (parts?.length !== 7) return null;
  const [seats, dealer, dealText, bids, contract, plays, result] = parts as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  const [dealt, widowChar] = dealText.split("/") as [string, string | undefined];
  const hands = handsOf(game, dealt);
  if (hands === null) return null;
  const widow = widowChar === undefined ? null : charTile(widowChar);
  return { seats, dealer: Number(dealer) as Seat, hands, widow, bids, contract, plays, result };
}

/** The deal's characters as each seat's hand; null when they aren't a deal of this game. */
function handsOf(game: GameId, dealt: string): Tile[][] | null {
  const { seats: n, size } = HAND_SIZES[game];
  const tiles = [...dealt].map(charTile);
  if (tiles.length !== n * size || tiles.some((t) => t === null)) return null;
  return Array.from({ length: n }, (_, s) => tiles.slice(s * size, (s + 1) * size) as Tile[]);
}

/** A bid token back into the action it stands for, as the legal moves write it. */
function bidAction(game: GameId, token: string): AnyAction {
  if (token === ".") return { type: "pass" };
  if (game === "moon")
    return token === "s"
      ? { type: "bid", bid: { tricks: 7, shoot: true } }
      : { type: "bid", bid: { tricks: Number(token), shoot: false } };
  const all = game === "t42" ? 42 : 51;
  if (token.startsWith("n")) return { type: "bid", bid: { points: all, marks: Number(token.slice(1)), nello: true } };
  if (token.startsWith("m")) return { type: "bid", bid: { points: all, marks: Number(token.slice(1)), nello: false } };
  return { type: "bid", bid: { points: Number(token), marks: 1, nello: false } };
}

/** The state a hand starts from: the deal and dealer of the line, the first bidder to move. */
function startOf(game: GameId, hand: HandLine): GameState {
  const fresh = GAMES[game].newGame(DEFAULT_OPTIONS, [1, 1, 1, 1]).state;
  const n = HAND_SIZES[game].seats;
  const turn = ((hand.dealer + 1) % n) as Seat;
  if (fresh.game === "moon")
    return { ...fresh, dealer: hand.dealer, turn, hands: hand.hands.map((h) => [...h]), widow: hand.widow ?? "00" };
  return { ...fresh, dealer: hand.dealer, turn, hands: hand.hands.map((h) => [...h]) };
}

/** Plays a line's moves into a state one by one, reporting each; a move refused stops it. */
class Replayer {
  state: GameState;
  readonly #game: GameId;
  readonly #onMove: (move: ReplayedMove) => void;

  constructor(game: GameId, start: GameState, onMove: (move: ReplayedMove) => void) {
    this.#game = game;
    this.state = start;
    this.#onMove = onMove;
  }

  /** Plays `action` for the seat whose turn it is; why it was refused, or null. */
  step(action: AnyAction, reason = ""): string | null {
    const before = this.state;
    const applied = GAMES[this.#game].apply(before, before.turn, action);
    if (!applied.ok) return applied.message;
    this.state = applied.state;
    this.#onMove({ seat: before.turn, action, reason, before, after: this.state });
    return null;
  }

  bids(bids: string): string | null {
    for (const [, token = "", reason = ""] of bids.matchAll(/([.s]|[0-9]{1,2}|[mn][0-9])([FBCD])/g)) {
      const wrong = this.step(bidAction(this.#game, token), reason);
      if (wrong !== null) return `bid ${token}: ${wrong}`;
    }
    return null;
  }

  widow(bids: string): string | null {
    const choice = /w(.)$/.exec(bids)?.[1];
    if (choice === undefined) return null;
    const tile = (this.state.hands[this.state.turn] ?? [])[ALPHABET.indexOf(choice)];
    const wrong = this.step(choice === "k" || tile === undefined ? { type: "keep" } : { type: "swap", tile });
    return wrong === null ? null : `widow: ${wrong}`;
  }

  contract(token: string): string | null {
    if (this.state.phase !== "contract") return null;
    const contract = contractFrom(token.slice(0, 1));
    if (contract === null) return "no contract";
    const out = token.slice(1);
    const action = out === "" ? { contract } : { contract, opponentOut: Number(out) as Seat };
    const wrong = this.step({ type: "contract", ...action } as AnyAction);
    return wrong === null ? null : `contract: ${wrong}`;
  }

  plays(plays: string): string | null {
    const hands = this.state.hands.map((h) => [...h]);
    for (const c of plays) {
      if (this.state.phase !== "play") return "plays after the hand ended";
      const wrong = this.#playChar(c, hands);
      if (wrong !== null) return `play ${c}: ${wrong}`;
    }
    return null;
  }

  #playChar(c: string, hands: readonly (readonly Tile[])[]): string | null {
    if (c === "+" || c === "=") return this.step({ type: "callDouble", call: c === "+" });
    if (c === "!") return this.step({ type: "layDown" });
    const code = ALPHABET.indexOf(c);
    const tile = hands[this.state.turn]?.[Math.floor(code / REASONS_PER_PLAY)];
    const reason = PLAY_REASONS[code % REASONS_PER_PLAY]?.[0] ?? "";
    return tile === undefined ? "no such tile" : this.step({ type: "play", tile }, reason);
  }
}

/**
 * Plays a hand's line back through the engine, move by move: every move must be legal, so a line that replays is a
 * true record. The end state, or why it couldn't be replayed.
 */
export function replayHand(
  game: GameId,
  line: string,
  onMove: (move: ReplayedMove) => void = () => {},
): { state: GameState } | { error: string } {
  const hand = parseHand(game, line);
  if (hand === null) return { error: "the line doesn't read" };
  const r = new Replayer(game, startOf(game, hand), onMove);
  const wrong = r.bids(hand.bids) ?? r.widow(hand.bids) ?? r.contract(hand.contract) ?? r.plays(hand.plays);
  return wrong === null ? { state: r.state } : { error: wrong };
}

/** A move of a replayed hand: who made it, the move, its reason letter (bids and plays), and the state around it. */
export interface ReplayedMove {
  readonly seat: Seat;
  readonly action: AnyAction;
  readonly reason: string;
  readonly before: GameState;
  readonly after: GameState;
}

/** The result a replayed hand ends with, as a line writes it. */
export function replayedResult(end: GameState): string {
  return resultOf(end);
}
