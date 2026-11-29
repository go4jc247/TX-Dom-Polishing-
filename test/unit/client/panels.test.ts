// The panels through every view of real games, under each Nello and doubles option: a panel offers exactly the moves
// the seat may make (no more, so it never sends a move the host refuses; no fewer, so no move is out of reach), only
// on the latest frame, and the hand's and game's end read the right way round for each team.

import assert from "node:assert/strict";
import { test } from "node:test";
import { teamOf } from "../../../src/engine/seats.ts";
import { SEATS } from "../../../src/engine/t42/table.ts";
import type { Bid } from "../../../src/engine/t42/bidding.ts";
import { bidChoices } from "../../../src/engine/t42/bidding.ts";
import { T42 } from "../../../src/engine/t42/ruleset.ts";
import type { Contract } from "../../../src/engine/core/contract.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import type { Action } from "../../../src/engine/t42/state.ts";
import { view } from "../../../src/engine/t42/view.ts";
import type { RoomInfo, SeatInfo } from "../../../src/protocol/messages.ts";
import type { BidMenu, ContractMenu, Panel } from "../../../src/client/ui/panels.ts";
import {
  bidMenu,
  canBid,
  canLayDown,
  currentMarks,
  highLine,
  NO_MARKS,
  nelloFor,
  panelOf,
  pinnedFrom,
  stepOf,
} from "../../../src/client/ui/panels.ts";
import { bidText } from "../../../src/client/ui/hud.ts";
import type { Table } from "../../../src/client/ui/table.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import { randomGame } from "./games.ts";

function* tables(): Generator<Table> {
  for (let n = 1; n <= 16; n += 1) {
    for (const move of randomGame(n)) for (const seat of SEATS) yield fromView(view(move.after, seat));
  }
}

const key = (a: Action): string => JSON.stringify(a);
const sorted = (actions: readonly Action[]): string[] => actions.map(key).sort();

/** Every move a bid panel can send: a step it lets you bid, its Nello bid, or pass. */
function bidMoves(menu: BidMenu): Action[] {
  const biddable = menu.steps.filter((_, i) => canBid(menu, i));
  const bids: Bid[] = biddable.flatMap((step) => [step, ...[nelloFor(menu, step)].filter((b) => b !== null)]);
  const moves: Action[] = bids.map((bid) => ({ type: "bid", bid }));
  return menu.pass ? [...moves, { type: "pass" }] : moves;
}

function contractMoves(menu: ContractMenu): Action[] {
  const pips: Contract[] = menu.pips.map((pip) => ({ kind: "pip", pip }));
  const all = [...pips, ...menu.doubles, ...(menu.noTrump === null ? [] : [menu.noTrump]), ...menu.nello];
  return all.map((contract) => ({ type: "contract", contract }));
}

function movesOf(panel: Panel | null): Action[] {
  if (panel?.kind === "bid") return bidMoves(panel.menu);
  if (panel?.kind === "contract") return contractMoves(panel.menu);
  if (panel?.kind === "call") {
    return [
      { type: "callDouble", call: true },
      { type: "callDouble", call: false },
    ];
  }
  return [];
}

function checkSteps(menu: BidMenu): void {
  const order = menu.steps.map((b) => (b.marks > 1 ? 100 + b.marks : b.points));
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
    "steps go lowest first",
  );
  assert.ok(
    menu.steps.every((b) => !b.nello),
    "Nello is a button, not a step",
  );
  assert.deepEqual(menu.steps[0], { points: 30, marks: 1, nello: false }, "the card opens on the opening bid");
}

test("every view of real games: a panel offers exactly the seat's moves, apart from tile plays and lay-down", () => {
  const seen = new Set<string>();
  for (const table of tables()) {
    const panel = panelOf(table, null, true);
    if (panel !== null) seen.add(panel.kind);
    if (panel?.kind === "bid") checkSteps(panel.menu);
    const offered = table.legal.filter((a) => a.type !== "play" && a.type !== "layDown");
    assert.deepEqual(sorted(movesOf(panel)), sorted(offered), `${table.phase}, seat ${table.seat}`);
    assert.equal(
      canLayDown(table),
      table.legal.some((a) => a.type === "layDown"),
    );
  }
  for (const kind of ["bid", "contract", "call", "handEnd", "gameEnd"]) assert.ok(seen.has(kind), `never ${kind}`);
});

test("an earlier frame offers no move, but still shows how a hand or game ended", () => {
  for (const table of tables()) {
    const panel = panelOf(table, null, false);
    if (table.phase === "handOver") assert.equal(panel?.kind, "handEnd");
    else if (table.phase === "gameOver") assert.equal(panel?.kind, "gameEnd");
    else assert.equal(panel, null);
  }
});

test("a hand's and a game's end read the right way round for each team", () => {
  let thrown = 0;
  for (const table of tables()) {
    const panel = panelOf(table, null, true);
    if (panel?.kind === "gameEnd") assert.equal(panel.won, table.winner === teamOf(table.seat));
    if (panel?.kind !== "handEnd") continue;
    // John's round-end layout (R-011): Team 1 then Team 2, each with its points this hand and its marks.
    assert.deepEqual(
      panel.end.teams.map((t) => t.name),
      ["Team 1", "Team 2"],
    );
    assert.deepEqual(
      panel.end.teams.map((t) => t.marks),
      [...table.marks],
    );
    if (table.result === null) {
      thrown += 1;
      assert.equal(panel.end.title, "Everyone passed");
      assert.deepEqual(
        panel.end.teams.map((t) => t.points),
        [0, 0],
      );
      continue;
    }
    assert.equal(panel.end.good, table.result.team === teamOf(table.seat));
    assert.deepEqual(
      panel.end.teams.map((t) => t.points),
      [...table.result.points],
    );
  }
  assert.ok(thrown > 0, "no hand was thrown in");
});

test("every bid on the card has its step, a Nello bid the step it goes with", () => {
  for (const table of tables()) {
    const panel = panelOf(table, null, true);
    if (panel?.kind !== "bid") continue;
    for (const action of table.legal) {
      if (action.type !== "bid") continue;
      const index = stepOf(panel.menu, action.bid);
      const found: Bid | undefined = panel.menu.steps[index];
      if (found === undefined || !canBid(panel.menu, index)) throw new Error(JSON.stringify(action));
      assert.equal(found.points, action.bid.points);
      assert.equal(found.marks, action.bid.marks);
      if (action.bid.nello) assert.deepEqual(nelloFor(panel.menu, found), action.bid);
    }
  }
  assert.equal(stepOf(menuOver(null), { points: 2, marks: 1, nello: false }), -1);
});

test("Next Hand and a refused lay-down hold only in the hand and phase they were made in", () => {
  const marks = { ready: 3, declined: 3 };
  assert.deepEqual(currentMarks(marks, { phase: "handOver", handNo: 3 }), { ready: 3, declined: null });
  assert.deepEqual(currentMarks(marks, { phase: "play", handNo: 3 }), { ready: null, declined: 3 });
  // Hand numbers start again with each game: a mark from hand 3 of the last game must not hold in this one's.
  const later = currentMarks(currentMarks(marks, { phase: "bidding", handNo: 0 }), { phase: "handOver", handNo: 3 });
  assert.deepEqual(later, NO_MARKS);
  assert.deepEqual(currentMarks(marks, { phase: "handOver", handNo: 4 }), NO_MARKS);
});

/** The bid card over a high bid, from the engine's own legal bids, with pass. */
function menuOver(high: Bid | null): BidMenu {
  const bids: Action[] = bidChoices(T42, high, DEFAULT_OPTIONS).map((bid) => ({ type: "bid", bid }));
  return bidMenu([...bids, { type: "pass" }]);
}

const one = (points: number): Bid => ({ points, marks: 1, nello: false });
const markBid = (n: number): Bid => ({ points: 42, marks: n, nello: false });

test("the bid card opens on the opening bid, not raised to the lowest legal one (D2)", () => {
  const first = menuOver(null);
  assert.deepEqual(first.steps[0], one(30));
  assert.equal(first.firstLegal, 0, "first to bid: the opening bid may be bid");
  assert.ok(canBid(first, 0));

  const over34 = menuOver(one(34));
  assert.deepEqual(over34.steps.map(bidText), [
    "30",
    "31",
    "32",
    "33",
    "34",
    "35",
    "36",
    "37",
    "38",
    "39",
    "40",
    "41",
    "42",
    "2x",
  ]);
  assert.equal(over34.firstLegal, 5);
  assert.ok(!canBid(over34, 0), "the card opens on 30, which can't be bid over 34");
  assert.ok(!canBid(over34, 4), "nor can 34 itself");
  assert.ok(canBid(over34, 5) && canBid(over34, 13));
  assert.ok(!canBid(over34, 14), "nothing past the last step");

  const over2x = menuOver(markBid(2));
  assert.deepEqual(over2x.steps.at(-2), markBid(2), "2x shows, under the high bid");
  assert.deepEqual(over2x.steps.at(-1), markBid(3));
  assert.equal(over2x.firstLegal, over2x.steps.length - 1, "only 3x may be bid over 2x");
  assert.equal(nelloFor(over2x, markBid(2)), null, "no Nel-O under the high bid");
});

test("the bid card says who holds the high bid, as the tags name them (D3)", () => {
  const player = (name: string): SeatInfo => ({ kind: "human", name, connected: true, covered: false });
  const seats: RoomInfo["seats"] = [player("Ann"), { kind: "bot" }, player("Ben"), { kind: "bot" }];
  const room: RoomInfo = { code: "WXYZ", game: "t42", phase: "playing", leader: null, options: DEFAULT_OPTIONS, seats };
  assert.equal(highLine({ high: null, seat: 0 }, room), "No bids yet");
  assert.equal(highLine({ high: { seat: 2, bid: one(34) }, seat: 0 }, room), "High bid: 34 by Ben");
  assert.equal(highLine({ high: { seat: 1, bid: markBid(2) }, seat: 0 }, room), "High bid: 2x by Bot");
  assert.equal(highLine({ high: { seat: 0, bid: one(30) }, seat: 0 }, room), "High bid: 30 by You");
  assert.equal(highLine({ high: { seat: 2, bid: one(31) }, seat: 0 }, null), "High bid: 31 by Bot");
});

test("a card pins the rows of buttons at its foot and lets the parts above them scroll (D5)", () => {
  assert.equal(pinnedFrom([false, false, false, true]), 3);
  assert.equal(pinnedFrom([false, true, true]), 1);
  assert.equal(pinnedFrom([false, true, false]), 3);
  assert.equal(pinnedFrom([false, false]), 2);
  assert.equal(pinnedFrom([]), 0);
});
