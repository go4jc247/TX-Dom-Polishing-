// Recorded Texas 42 bot moves: a digest of every move the bots chose in a hundred seeded games, bots against bots and
// against random players, under three sets of table options. The replays (recorded.ts) hold too few bot decisions to
// notice a change in how the bots bid; this corpus covers every kind of decision, and its test asserts that it does.

import { createHash } from "node:crypto";
import type { PerSeat, Seat } from "../../../../src/engine/seats.ts";
import { seatsOf } from "../../../../src/engine/seats.ts";
import { bidValue } from "../../../../src/engine/ai/bidding.ts";
import { chooseAction } from "../../../../src/engine/ai/bot.ts";
import type { Options } from "../../../../src/engine/t42/options.ts";
import { DEFAULT_OPTIONS } from "../../../../src/engine/t42/options.ts";
import { T42 } from "../../../../src/engine/t42/ruleset.ts";
import type { Action } from "../../../../src/engine/t42/state.ts";
import type { SeatView } from "../../../../src/engine/t42/view.ts";
import type { Chooser } from "../t42/fixtures.ts";
import { movedBeforeR031, playGame, randomPlayer } from "../t42/fixtures.ts";

/** One game's bot moves as recorded: a digest of them in order, and how many there were. */
export interface RecordedBotGame {
  readonly digest: string;
  readonly decisions: number;
}

export const BOT_MOVES_FILE = new URL("t42-bot-moves.json", import.meta.url);

export const BOT_GAMES = 100;

/**
 * The replays' two option sets (the default rules as they were recorded, with Nello's doubles Regular as before R-033
 * made Bidder picks the default, so a change of default doesn't rewrite these games; and house rules where Nello is
 * declared with the bid and the bidder picks how doubles play), and a third with the doubles rules neither uses, Nello
 * named after an ordinary bid. All to 7 marks, for more hands per game.
 */
const OPTION_SETS: readonly Options[] = [
  { ...DEFAULT_OPTIONS, nelloDoubles: "regular" },
  {
    marksToWin: 7,
    callForDouble: false,
    mustDeclareNello: true,
    nelloRestrictFirst: false,
    nelloDoubles: "bidderPicks",
    doublesFollowMe: "bidderPicks",
  },
  {
    marksToWin: 7,
    callForDouble: true,
    mustDeclareNello: false,
    nelloRestrictFirst: false,
    nelloDoubles: "ownSuit",
    doublesFollowMe: "off",
  },
];

/** Where bots sit: all four seats, one team against random players, or one of each team (seats 0 and 3). */
const BOT_SEATS: readonly (readonly Seat[])[] = [
  [0, 1, 2, 3],
  [0, 2],
  [0, 3],
];

/**
 * A random player that bids low: it opens the auction with the lowest bid and passes after anyone else bid, so the
 * bots get to raise; any other move is random. A plain random player bids so high that bots rarely raise it.
 */
function lowBidder(seed: number): Chooser {
  const pick = randomPlayer(seed);
  return (view) => {
    if (view.phase !== "bidding") return pick(view);
    const pass = view.legal.find((a) => a.type === "pass") ?? null;
    if (view.high !== null) return pass;
    const bids = view.legal.flatMap((a) => (a.type === "bid" && !a.bid.nello ? [a] : []));
    return bids.sort((a, b) => bidValue(a.bid) - bidValue(b.bid))[0] ?? pass;
  };
}

/**
 * A random player choosing only from the moves there were when the corpus was recorded (Nello only with a bid of all
 * the points, before R-031), so its games stay as recorded and only a change in the bots shows.
 */
function movingAsBeforeR031(pick: Chooser): Chooser {
  return (view) => pick({ ...view, legal: view.legal.filter((move) => movedBeforeR031(T42, view.high?.bid, move)) });
}

/**
 * The kinds of decision the corpus must hold for it to notice a change in how the bots bid, name and play. A Nello is
 * either a bid declaring it or naming it as the contract after an ordinary bid, as the options have it.
 */
export type DecisionKind =
  | "opening bid"
  | "raise"
  | "mark bid"
  | "pass"
  | "pip contract"
  | "doubles contract"
  | "no-trump contract"
  | "Nello"
  | "call"
  | "play"
  | "lay-down";

function bidKind(view: SeatView, action: Action & { type: "bid" }): DecisionKind {
  if (action.bid.nello) return "Nello";
  if (action.bid.marks > 1) return "mark bid";
  return view.high === null ? "opening bid" : "raise";
}

const CONTRACT_KINDS = { pip: "pip contract", doubles: "doubles contract", noTrump: "no-trump contract" } as const;

function kindOf(view: SeatView, action: Action): DecisionKind | null {
  switch (action.type) {
    case "bid":
      return bidKind(view, action);
    case "contract":
      return action.contract.kind === "nello" ? "Nello" : CONTRACT_KINDS[action.contract.kind];
    case "callDouble":
      return action.call ? "call" : null;
    case "pass":
    case "play":
      return action.type;
    case "layDown":
      return "lay-down";
  }
}

/** One game's bot moves, and how many of each kind of decision they held. */
export interface BotGame {
  readonly recorded: RecordedBotGame;
  readonly kinds: ReadonlyMap<DecisionKind, number>;
}

/** Plays corpus game `g`, every bot move kept as it is chosen. */
export function playBotGame(g: number): BotGame {
  const moves: (Action | null)[] = [];
  const kinds = new Map<DecisionKind, number>();
  const bot: Chooser = (view) => {
    const action = chooseAction(view);
    moves.push(action);
    const kind = action === null ? null : kindOf(view, action);
    if (kind !== null) kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
    return action;
  };
  const seed = 1000 + g;
  const botSeats = BOT_SEATS[g % BOT_SEATS.length] ?? [];
  const random = movingAsBeforeR031(g % 2 === 0 ? lowBidder(seed) : randomPlayer(seed));
  const players: PerSeat<Chooser> = seatsOf(T42.seatRing).map((seat) => (botSeats.includes(seat) ? bot : random));
  playGame(T42, seed, players, OPTION_SETS[Math.floor(g / BOT_SEATS.length) % OPTION_SETS.length]);
  const digest = createHash("sha256").update(JSON.stringify(moves)).digest("hex").slice(0, 16);
  return { recorded: { digest, decisions: moves.length }, kinds };
}
