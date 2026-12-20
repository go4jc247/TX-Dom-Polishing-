// Watching a kept tournament hand face up (John, 2026-12-20: "a face up replay button that allows you to watch any game
// with all dominoes face up and view from any perspective. And filter games by details. You will see bidding, trump
// pick and playing"): a hand's line (engine/ai/tourney-record.ts) played back into frames, one per move, each with
// every hand face up, the trick on the table, the bids, the contract, the score and what the mover did and why; and a
// summary of every kept hand, for finding hands by game, character, outcome, contract and the characters' touches.

import type { Contract } from "../../engine/core/contract.ts";
import type { GameId, GameState } from "../../engine/games.ts";
import type { Tile } from "../../engine/tiles.ts";
import type { ReplayedMove } from "../../engine/ai/tourney-record.ts";
import { ALPHABET, BID_REASONS, PLAY_REASONS, parseHand, replayHand } from "../../engine/ai/tourney-record.ts";
import type { KeptGame } from "./tourney-file.ts";
import { contractWords, moveWords } from "./tourney-file.ts";

/** A seat as the replay shows it: who sits there, and its team (Texas Moon: each seat its own). */
export interface ReplaySeat {
  readonly name: string;
  /** A, B or C: the mini game's characters; "-" a partner. */
  readonly letter: string;
  readonly team: number;
}

/** One moment of a hand: the table after a move (or the deal). */
export interface Frame {
  /** "Deal", "Bidding", "Trump", "Trick 3". */
  readonly step: string;
  /** The move in words, with the bot's reason. */
  readonly said: string;
  /** The seat that just moved; null at the deal. */
  readonly mover: number | null;
  /** Every seat's dominoes not yet played. */
  readonly hands: readonly (readonly Tile[])[];
  /** The dominoes on the table: the trick being played, or the one just finished. */
  readonly trick: readonly { readonly seat: number; readonly tile: Tile }[];
  /** The seat that won the trick just finished; null otherwise. */
  readonly winner: number | null;
  /** Each seat's bid so far as it reads ("34", "Pass"), "" before it has bid. */
  readonly bids: readonly string[];
  readonly contract: Contract | null;
  /** Points each team took (Texas 42, Tennessee 51) or tricks each seat took (Texas Moon). */
  readonly score: readonly number[];
  /** Seats sitting this hand out (Nello). */
  readonly out: readonly number[];
  /** The Texas Moon widow, once face up. */
  readonly widow: Tile | null;
}

export interface Replay {
  readonly game: GameId;
  readonly seats: readonly ReplaySeat[];
  readonly frames: readonly Frame[];
}

const TEAMED = (game: GameId): boolean => game !== "moon";

function seatsOf(game: GameId, letters: string, who: readonly string[]): ReplaySeat[] {
  return [...letters].map((letter, seat) => {
    const n = "ABC".indexOf(letter);
    return { letter, name: n < 0 ? "Partner" : (who[n] ?? "?"), team: TEAMED(game) ? seat % 2 : seat };
  });
}

function scoreOf(state: GameState): number[] {
  if (state.game !== "moon") return [...state.points];
  return state.hands.map((_, seat) => state.tricks.filter((t) => t.winner === seat).length);
}

/** What a seat's bid reads as on the table. */
function bidLabel(m: ReplayedMove): string | null {
  const a = m.action;
  if (a.type === "pass") return "Pass";
  if (a.type !== "bid") return null;
  if ("tricks" in a.bid) return a.bid.shoot ? "Shoot" : String(a.bid.tricks);
  if (a.bid.nello) return "Nello";
  return a.bid.marks > 1 ? `${a.bid.marks} marks` : String(a.bid.points);
}

function stepOf(m: ReplayedMove, tricks: number): string {
  if (m.action.type === "bid" || m.action.type === "pass") return "Bidding";
  if (m.action.type === "swap" || m.action.type === "keep") return "Widow";
  if (m.action.type === "contract") return "Trump";
  return `Trick ${tricks}`;
}

/** The move in words: who, what, and the reason the bot gave. */
function saidOf(m: ReplayedMove, name: string): string {
  if (m.action.type !== "play") return `${name} ${moveWords(m.action, m.reason) ?? ""}`;
  const why = PLAY_REASONS.find(([l]) => l === m.reason)?.[1] ?? "";
  return `${name} plays ${m.action.tile[0]}-${m.action.tile[1]}: ${why}`;
}

/** The trick on the table after a move: the one just finished (and who won it), or the one being played. */
function tableOf(m: ReplayedMove): { trick: Frame["trick"]; winner: number | null; number: number } {
  const after = m.after;
  const finished = after.tricks.length > m.before.tricks.length ? after.tricks.at(-1) : undefined;
  const plays = finished?.plays ?? after.trick;
  return {
    trick: plays.map((p) => ({ seat: p.seat, tile: p.tile })),
    winner: finished?.winner ?? null,
    number: after.tricks.length + (finished === undefined ? 1 : 0),
  };
}

function widowOf(after: GameState, prev: Frame): Tile | null {
  return after.game === "moon" && after.widowShown ? after.widow : prev.widow;
}

function frameOf(m: ReplayedMove, seats: readonly ReplaySeat[], bids: string[], prev: Frame): Frame {
  const label = bidLabel(m);
  if (label !== null) bids[m.seat] = label;
  const table = tableOf(m);
  return {
    step: stepOf(m, table.number),
    said: saidOf(m, seats[m.seat]?.name ?? "?"),
    mover: m.seat,
    hands: m.after.hands,
    trick: table.trick,
    winner: table.winner,
    bids: [...bids],
    contract: m.after.contract,
    score: scoreOf(m.after),
    out: m.after.game === "moon" ? [] : m.after.sittingOut,
    widow: widowOf(m.after, prev),
  };
}

/** A kept hand played back into frames, the deal first; null when its line doesn't read or replay. */
export function replayOf(game: GameId, line: string, who: readonly string[]): Replay | null {
  const hand = parseHand(game, line);
  if (hand === null) return null;
  const seats = seatsOf(game, hand.seats, who);
  const bids = seats.map(() => "");
  const deal: Frame = {
    step: "Deal",
    said: `${seats[hand.dealer]?.name ?? "?"} deals.`,
    mover: null,
    hands: hand.hands,
    trick: [],
    winner: null,
    bids: [...bids],
    contract: null,
    score: TEAMED(game) ? [0, 0] : seats.map(() => 0),
    out: [],
    widow: null,
  };
  const frames: Frame[] = [deal];
  const replay = replayHand(game, line, (m) => frames.push(frameOf(m, seats, bids, frames.at(-1) ?? deal)));
  return "error" in replay ? null : { game, seats, frames };
}

/** A kept hand as the filters see it. */
export interface HandSummary {
  readonly game: GameId;
  /** The mini game's number and the hand's place in it (0 the first). */
  readonly i: number;
  readonly hand: number;
  readonly who: readonly string[];
  readonly line: string;
  /** The test the hand was played for. */
  readonly test: "standard" | "offDef";
  readonly bidder: string;
  /** The winning bid as it reads ("36", "Nello", "Shoot"). */
  readonly bid: string;
  readonly contract: string;
  readonly made: boolean;
  readonly result: string;
  /** The points (or Moon scores) as the result reads, the bidder's side first in a partnership game. */
  readonly score: string;
  readonly slips: number;
  readonly bolder: number;
  readonly cautious: number;
  readonly layDown: boolean;
}

const BID_TOKEN = /([.s]|[0-9]{1,2}|[mn][0-9])([FBCD])/g;

function bidReads(token: string): string {
  if (token === "s") return "Shoot";
  if (token.startsWith("n")) return "Nello";
  return token.startsWith("m") ? `${token.slice(1)} marks` : token;
}

/** The winning bid and who made it, from the bid entries in order from the seat after the dealer. */
function winningBid(game: GameId, line: string): { seat: number; token: string; reasons: string } | null {
  const hand = parseHand(game, line);
  if (hand === null) return null;
  const n = hand.seats.length;
  let won: { seat: number; token: string } | null = null;
  const reasons: string[] = [];
  [...hand.bids.matchAll(BID_TOKEN)].forEach(([, token = "", reason = ""], k) => {
    reasons.push(reason);
    if (token !== ".") won = { seat: (hand.dealer + 1 + k) % n, token };
  });
  return won === null ? null : { ...(won as { seat: number; token: string }), reasons: reasons.join("") };
}

const reasonCount = (plays: string, r: number): number =>
  [...plays].filter((c) => {
    const k = ALPHABET.indexOf(c);
    return k >= 0 && k % 8 === r;
  }).length;

/** Every kept hand of `game`, newest first. */
export function summaries(game: GameId, kept: readonly KeptGame[]): HandSummary[] {
  const out: HandSummary[] = [];
  for (const k of kept)
    k.lines.forEach((line, hand) => {
      const parsed = parseHand(game, line);
      const won = winningBid(game, line);
      if (parsed === null || won === null) return;
      const n = "ABC".indexOf(parsed.seats[won.seat] ?? "-");
      out.push({
        game,
        i: k.i,
        hand,
        who: k.who,
        line,
        test: k.test === "offDef" ? "offDef" : "standard",
        bidder: n < 0 ? "Partner" : (k.who[n] ?? "?"),
        bid: bidReads(won.token),
        contract: parsed.contract,
        made: parsed.result.startsWith("M"),
        result: parsed.result,
        score: bidderFirst(game, parsed.result.slice(1), won.seat),
        slips: reasonCount(parsed.plays, 6) + reasonCount(parsed.plays, 7),
        bolder: [...won.reasons].filter((r) => r === "B").length,
        cautious: [...won.reasons].filter((r) => r === "C").length,
        layDown: parsed.plays.includes("!"),
      });
    });
  return out.reverse();
}

/** A partnership hand's points with the bidder's side first ("39-0"); Texas Moon's scores as they are. */
function bidderFirst(game: GameId, points: string, bidder: number): string {
  if (!TEAMED(game) || bidder % 2 === 0) return points;
  return points.split("-").reverse().join("-");
}

/** What the list is narrowed to; "any" lets everything through. */
export interface HandFilter {
  /** A character who played in the mini game, or null for anyone. */
  readonly who: string | null;
  readonly outcome: "any" | "made" | "set";
  readonly contract: "any" | "pip" | "doubles" | "noTrump" | "nello";
  readonly touch: "any" | "slip" | "bolder" | "cautious" | "layDown";
  readonly test: "any" | "standard" | "offDef";
}

export const NO_FILTER: HandFilter = { who: null, outcome: "any", contract: "any", touch: "any", test: "any" };

const CONTRACT_KIND: Readonly<Record<string, HandFilter["contract"]>> = {
  D: "doubles",
  d: "doubles",
  n: "noTrump",
  N: "nello",
  O: "nello",
};

function contractKind(token: string): HandFilter["contract"] {
  return CONTRACT_KIND[token.slice(0, 1)] ?? "pip";
}

const TOUCHES: { readonly [T in HandFilter["touch"]]: (s: HandSummary) => boolean } = {
  any: () => true,
  slip: (s) => s.slips > 0,
  bolder: (s) => s.bolder > 0,
  cautious: (s) => s.cautious > 0,
  layDown: (s) => s.layDown,
};

export function matches(s: HandSummary, f: HandFilter): boolean {
  if (f.who !== null && !s.who.includes(f.who)) return false;
  if (f.test !== "any" && s.test !== f.test) return false;
  if (f.outcome !== "any" && s.made !== (f.outcome === "made")) return false;
  if (f.contract !== "any" && contractKind(s.contract) !== f.contract) return false;
  return TOUCHES[f.touch](s);
}

/** A hand in one line for the list: "#812 hand 3 · Big Jim bid 36, 4s · made 40-11", the score's dash one that never breaks. */
export function summaryLine(s: HandSummary): string {
  const c = contractFromToken(s.contract);
  const what = c === null ? s.contract : contractWords(c);
  const touched = s.slips > 0 ? ` · ${s.slips} slip${s.slips > 1 ? "s" : ""}` : "";
  return `#${s.i} hand ${s.hand + 1} · ${s.bidder} bid ${s.bid}, ${what} · ${s.made ? "made" : "set"} ${s.score.replaceAll("-", "\u2011")}${touched}`;
}

function contractFromToken(token: string): Contract | null {
  const t = token.slice(0, 1);
  if (/^[0-7]$/.test(t)) return { kind: "pip", pip: Number(t) } as Contract;
  if (t === "D" || t === "d") return { kind: "doubles", followMe: t === "D" };
  if (t === "n") return { kind: "noTrump" };
  return t === "N" || t === "O" ? { kind: "nello", doublesOwnSuit: t === "O" } : null;
}

/** The bid reasons' meanings, for the replay's legend. */
export const BID_REASON_WORDS = BID_REASONS;
