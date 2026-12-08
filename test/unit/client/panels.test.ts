// The panels through every view of real games, under each Nello and doubles option: a panel offers exactly the moves
// the seat may make (no more, so it never sends a move the host refuses; no fewer, so no move is out of reach), only
// on the latest frame, and the hand's and game's end read the right way round for each team.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Seat } from "../../../src/engine/seats.ts";
import { seatsOf, teamOf } from "../../../src/engine/seats.ts";
import type { Bid } from "../../../src/engine/t42/bidding.ts";
import { bidChoices, nelloChoices } from "../../../src/engine/t42/bidding.ts";
import { T42 } from "../../../src/engine/t42/ruleset.ts";
import { rulesetOf } from "../../../src/engine/t42/rulesets.ts";
import { TN51 } from "../../../src/engine/tn51/ruleset.ts";
import type { Contract } from "../../../src/engine/core/contract.ts";
import type { NelloDoubles } from "../../../src/engine/t42/options.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import { apply, newGame } from "../../../src/engine/t42/game.ts";
import type { GameState } from "../../../src/engine/t42/state.ts";
import type { Action } from "../../../src/engine/games.ts";
import { view } from "../../../src/engine/t42/view.ts";
import type { RoomInfo, SeatInfo } from "../../../src/protocol/messages.ts";
import type { BidMenu, BidStep, ContractMenu, Panel, TeamEnd } from "../../../src/client/ui/panels.ts";
import { claimWords, layDownOffer, tileWords } from "../../../src/client/ui/claim-words.ts";
import {
  bidMenu,
  contractMove,
  canBid,
  canLayDown,
  currentMarks,
  extraAt,
  extraFor,
  highLine,
  NO_MARKS,
  panelOf,
  pinnedFrom,
  stepOf,
} from "../../../src/client/ui/panels.ts";
import { inPlay } from "../engine/t42/fixtures.ts";
import { bidText } from "../../../src/client/ui/hud.ts";
import type { PartnershipTable as Table } from "../../../src/client/ui/table.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import { randomGame } from "./games.ts";
import { accepted } from "../engine/t42/fixtures.ts";

/** Every seat's view of real games: Texas 42's, then Tennessee 51's, whose Nello sits out an opponent. */
function* tables(): Generator<Table> {
  for (const ruleset of [T42, TN51]) {
    for (let n = 1; n <= 16; n += 1) {
      for (const move of randomGame(n, ruleset)) {
        for (const seat of seatsOf(ruleset.seatRing)) yield fromView(view(move.after, seat));
      }
    }
  }
}

const key = (a: Action): string => JSON.stringify(a);

/** The partnership bid a step of the card makes. */
function bidOf(step: BidStep | undefined): Bid | undefined {
  return step?.bid.type === "bid" && "points" in step.bid.bid ? step.bid.bid : undefined;
}
const sorted = (actions: readonly Action[]): string[] => actions.map(key).sort();

/** Every move a bid panel can send: a step it lets you bid, the Nello bid that goes with a step, or pass. */
function bidMoves(menu: BidMenu): Action[] {
  const moves = [...menu.steps.flatMap((step, i) => (canBid(menu, i) ? [step.bid] : [])), ...menu.extras.values()];
  return menu.pass ? [...moves, { type: "pass" }] : moves;
}

/** Every move a trump card can send: each choice, and each Nello once for each opponent it may sit out. */
function contractMoves(menu: ContractMenu): Action[] {
  const pips: Contract[] = menu.pips.map((pip) => ({ kind: "pip", pip }));
  const all = [...pips, ...menu.doubles, ...(menu.noTrump === null ? [] : [menu.noTrump])];
  return [...all.map((contract) => contractMove(contract, null)), ...nelloMoves(menu)];
}

function nelloMoves(menu: ContractMenu): Action[] {
  const opponents = menu.sitOut.length === 0 ? [null] : menu.sitOut.map((choice) => choice.seat);
  return menu.nello.flatMap((contract) => opponents.map((seat) => contractMove(contract, seat)));
}

function movesOf(panel: Panel | null): Action[] {
  if (panel?.kind === "bid") return bidMoves(panel.menu);
  if (panel?.kind === "contract") return contractMoves(panel.menu);
  if (panel?.kind === "nelloOnly") return nelloMoves(panel.menu);
  if (panel?.kind === "call") {
    return [
      { type: "callDouble", call: true },
      { type: "callDouble", call: false },
    ];
  }
  return [];
}

function checkSteps(menu: BidMenu, table: Table): void {
  const bids = menu.steps.map(bidOf).filter((b) => b !== undefined);
  assert.equal(bids.length, menu.steps.length, "every step is a bid");
  const order = bids.map((b) => (b.marks > 1 ? 100 + b.marks : b.points));
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
    "steps go lowest first",
  );
  assert.ok(
    bids.every((b) => !b.nello),
    "Nello is a button, not a step",
  );
  const opening = { points: rulesetOf(table.game).minBid, marks: 1, nello: false };
  assert.deepEqual(bids[0], opening, "the card opens on the game's opening bid");
}

test("every view of real games: a panel offers exactly the seat's moves, apart from tile plays and lay-down", () => {
  const seen = new Set<string>();
  for (const table of tables()) {
    const panel = panelOf(table, null, true);
    if (panel !== null) seen.add(panel.kind);
    if (panel?.kind === "bid") checkSteps(panel.menu, table);
    const offered = table.legal.filter((a) => a.type !== "play" && a.type !== "layDown");
    assert.deepEqual(sorted(movesOf(panel)), sorted(offered), `${table.phase}, seat ${table.seat}`);
    assert.equal(
      canLayDown(table),
      table.legal.some((a) => a.type === "layDown"),
    );
  }
  for (const kind of ["bid", "contract", "nelloOnly", "call", "teamEnd", "gameEnd"])
    assert.ok(seen.has(kind), `never ${kind}`);
});

test("an earlier frame offers no move, but still shows how a hand or game ended", () => {
  for (const table of tables()) {
    const panel = panelOf(table, null, false);
    if (table.phase === "handOver") assert.equal(panel?.kind, "teamEnd");
    else if (table.phase === "gameOver") assert.equal(panel?.kind, "gameEnd");
    else assert.equal(panel, null);
  }
});

test("a hand's and a game's end read the right way round for each team", () => {
  let thrown = 0;
  const outcomes = new Set<string>();
  for (const table of tables()) {
    const panel = panelOf(table, null, true);
    if (panel?.kind === "gameEnd") assert.equal(panel.won, table.winner === teamOf(table.seat));
    if (panel?.kind !== "teamEnd") continue;
    const { end } = panel;
    // R-051: each team's marks in the game, Team 1's first.
    assert.deepEqual(
      end.teams.map((t) => [t.team, t.name, t.marks]),
      [
        [0, "Team 1", table.marks[0]],
        [1, "Team 2", table.marks[1]],
      ],
    );
    if (table.result === null) {
      thrown += 1;
      assert.deepEqual([end.title, end.won, end.bid], ["Everyone passed", null, null]);
    } else outcomes.add(checkBidLine(table, end));
  }
  assert.ok(thrown > 0, "no hand was thrown in");
  assert.ok(outcomes.has("made") && outcomes.has("set"), [...outcomes].join());
});

/** A played hand's end: won or lost for your team, and the bidding team's bid and how it went; returns that word. */
function checkBidLine(table: Table, end: TeamEnd): string {
  const result = table.result;
  if (result === null) throw new Error("no result");
  const won = result.team === teamOf(table.seat);
  assert.equal(end.won, won);
  assert.equal(end.title, won ? "You won the hand" : "You lost the hand");
  const bidder = teamOf(result.bidder);
  assert.deepEqual([end.bid?.team, end.bid?.name], [bidder, `Team ${bidder + 1}`]);
  const said = { made: "made", set: "set", nelloMade: "made", nelloCaught: "caught" }[result.outcome];
  // A Nello played on a 42 bid is said as the Nello it was.
  const nello = result.contract.kind === "nello";
  assert.equal(end.bid?.text, `bid ${bidText({ ...result.bid, nello })} · ${said}`);
  return said;
}

test("every bid on the card has its step, a Nello bid the step it goes with", () => {
  for (const table of tables()) {
    const panel = panelOf(table, null, true);
    if (panel?.kind !== "bid") continue;
    for (const action of table.legal) {
      if (action.type !== "bid") continue;
      const index = stepOf(panel.menu, action);
      const found = bidOf(panel.menu.steps[index]);
      // A Nello goes with the step of its marks, 42 for the first, which a 42 standing leaves grey (R-046).
      if (action.bid.nello) {
        assert.deepEqual(extraAt(panel.menu, index), action);
        continue;
      }
      if (found === undefined || !canBid(panel.menu, index)) throw new Error(JSON.stringify(action));
      assert.equal(found.points, action.bid.points);
      assert.equal(found.marks, action.bid.marks);
    }
  }
  assert.equal(stepOf(menuOver(null), { type: "bid", bid: { points: 2, marks: 1, nello: false } }), -1);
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
  const bids: Action[] = bidChoices(T42, high).map((bid) => ({ type: "bid", bid }));
  return bidMenu("t42", [...bids, { type: "pass" }]);
}

const one = (points: number): Bid => ({ points, marks: 1, nello: false });
const markBid = (n: number, nello = false): Bid => ({ points: 42, marks: n, nello });

test("the bid card opens on the opening bid, not raised to the lowest legal one (D2)", () => {
  const first = menuOver(null);
  assert.deepEqual(bidOf(first.steps[0]), one(30));
  assert.equal(first.firstLegal, 0, "first to bid: the opening bid may be bid");
  assert.ok(canBid(first, 0));

  const over34 = menuOver(one(34));
  assert.deepEqual(
    over34.steps.map((step) => step.text),
    ["30", "31", "32", "33", "34", "35", "36", "37", "38", "39", "40", "41", "42", "2x"],
  );
  assert.equal(over34.firstLegal, 5);
  assert.ok(!canBid(over34, 0), "the card opens on 30, which can't be bid over 34");
  assert.ok(!canBid(over34, 4), "nor can 34 itself");
  assert.ok(canBid(over34, 5) && canBid(over34, 13));
  assert.ok(!canBid(over34, 14), "nothing past the last step");

  const over2x = menuOver(markBid(2));
  assert.deepEqual(bidOf(over2x.steps.at(-2)), markBid(2), "2x shows, under the high bid");
  assert.deepEqual(bidOf(over2x.steps.at(-1)), markBid(3));
  assert.equal(over2x.firstLegal, over2x.steps.length - 1, "only 3x may be bid over 2x");
  assert.equal(extraAt(over2x, over2x.steps.length - 2), null, "no Low under the high bid");
});

const nelloOf = (marks: number): Action => ({ type: "bid", bid: markBid(marks, true) });

test("one Nello may be bid at a time, the first for 1 mark, and it goes with the step of its marks (R-046)", () => {
  const first = menuOver(null);
  assert.deepEqual([...first.extras.values()], [nelloOf(1)]);
  assert.deepEqual(extraAt(first, 12), nelloOf(1), "a 1-mark Nello sits with 42, just under 2x");
  assert.deepEqual(first.extra, { label: "Low", kind: "nello" });
  assert.deepEqual([...menuOver(one(42)).extras.values()], [nelloOf(1)], "a Nello beats 42");
  const overNello = menuOver(markBid(1, true));
  assert.deepEqual([...overNello.extras.values()], [nelloOf(2)], "over a Nello, a 2-mark Nello");
  assert.deepEqual(bidOf(overNello.steps[overNello.firstLegal]), markBid(2), "or 84, and no points bid");
  assert.deepEqual([...menuOver(markBid(2)).extras.values()], [nelloOf(3)], "over 84, a 3-mark Nello");
});

test("the Low button bids the one legal Nello at every slider step, never blocked (R-031, R-045, R-046)", () => {
  for (const high of [null, one(34), one(42), markBid(1, true), markBid(2)]) {
    const menu = menuOver(high);
    const legal = [...menu.extras.values()];
    for (let i = 0; i < menu.steps.length; i++) assert.deepEqual(extraFor(menu, i), legal[0], `step ${i}`);
  }
});

test("the Low button is named for the one Nello: its marks only when 2 or more, never points (R-046)", () => {
  assert.equal(menuOver(one(42)).extra?.label, "Low");
  assert.equal(menuOver(markBid(1, true)).extra?.label, "2x Low");
  assert.equal(menuOver(markBid(2)).extra?.label, "3x Low");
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

test("Tennessee 51's bid card opens on 34 and runs to 51, then the mark bids", () => {
  const legal: Action[] = bidChoices(TN51, one(40)).map((bid) => ({ type: "bid", bid }));
  const menu = bidMenu("tn51", [...legal, { type: "pass" }]);
  const points = Array.from({ length: 51 - 34 + 1 }, (_, i) => String(34 + i));
  assert.deepEqual(
    menu.steps.map((step) => step.text),
    [...points, "2x"],
  );
  assert.equal(menu.steps[menu.firstLegal]?.text, "41", "the first step that beats 40");
});

test("a declared Nello asks only what is left of it; a Tennessee 51 Nello offers the three opponents by name", () => {
  const player = (name: string): SeatInfo => ({ kind: "human", name, connected: true, covered: false });
  const names = ["Ann", "Ben", "Cy", "Di", "Ed", "Flo"];
  const room: RoomInfo = {
    code: "WXYZ",
    game: "tn51",
    phase: "playing",
    leader: null,
    options: DEFAULT_OPTIONS,
    seats: names.map(player),
  };
  let asked = 0;
  let declaredT42 = 0;
  for (const table of tables()) {
    const panel = panelOf(table, room, true);
    if (panel?.kind !== "contract" && panel?.kind !== "nelloOnly") continue;
    const onlyNello = table.legal.every((a) => a.type === "contract" && a.contract.kind === "nello");
    assert.equal(panel.kind, onlyNello ? "nelloOnly" : "contract", "a declared Nello asks only what is left of it");
    if (table.game === "t42") {
      assert.deepEqual(panel.menu.sitOut, [], "Texas 42's Nello sits out no opponent");
      if (panel.kind === "nelloOnly") declaredT42 += 1;
      continue;
    }
    if (panel.menu.nello.length === 0) continue;
    asked += 1;
    const at = (n: number): Seat => seatsOf(TN51.seatRing)[(table.seat + n) % 6] ?? 0;
    assert.deepEqual(panel.menu.sitOut, [
      { seat: at(1), name: names[at(1)], place: "Left" },
      { seat: at(3), name: names[at(3)], place: "Across" },
      { seat: at(5), name: names[at(5)], place: "Right" },
    ]);
  }
  assert.ok(asked > 0, "no Tennessee 51 Nello was offered");
  assert.ok(declaredT42 > 0, "no Texas 42 declared Nello asked how the doubles play (R-033)");
});

test("the move for a Nello that sits an opponent out lists its fields as the engine does, so a hint finds it", () => {
  const nello: Contract = { kind: "nello", doublesOwnSuit: false };
  assert.equal(
    JSON.stringify(contractMove(nello, 3)),
    JSON.stringify({ type: "contract", contract: nello, opponentOut: 3 }),
  );
  assert.deepEqual(contractMove(nello, null), { type: "contract", contract: nello });
});

/** Each game, with "Nello only when bidding" off and on. */
const NELLO_TABLES = [T42, TN51].flatMap((ruleset) =>
  [false, true].map((mustDeclareNello) => ({ ruleset, mustDeclareNello })),
);

/**
 * The hand's first bidder bids the opening bid, declaring Nello with it or not, and everyone else passes: the state once
 * the auction is over, and the card its winner sees.
 */
function afterOpening(
  table: (typeof NELLO_TABLES)[number],
  nelloDoubles: NelloDoubles,
  nello: boolean,
  points = table.ruleset.allPoints,
): { readonly state: GameState; readonly panel: Panel | null; readonly where: string } {
  const { ruleset, mustDeclareNello } = table;
  let state: GameState = newGame(ruleset, { ...DEFAULT_OPTIONS, mustDeclareNello, nelloDoubles }, [36, 1, 0, 0]).state;
  const bidder = state.turn;
  state = accepted(apply(state, bidder, { type: "bid", bid: { points, marks: 1, nello } })).state;
  while (state.phase === "bidding") state = accepted(apply(state, state.turn, { type: "pass" })).state;
  const where = `${state.game}, Nello only when bidding ${mustDeclareNello}, doubles ${nelloDoubles}`;
  return { state, panel: panelOf(fromView(view(state, bidder)), null, true), where };
}

test("a Nello declared with the bid shows no Choose trump card with a lone Low: the doubles question comes first (R-036)", () => {
  for (const table of NELLO_TABLES) {
    const { state, panel, where } = afterOpening(table, "bidderPicks", true);
    assert.equal(state.phase, "contract", `${where}: the bidder picks how the doubles play`);
    assert.equal(panel?.kind, "nelloOnly", `${where}: no trump card`);
    const ways = panel?.kind === "nelloOnly" ? panel.menu.nello : [];
    assert.deepEqual(ways, nelloChoices(state.options), `${where}: Regular or Doubles catch doubles`);
  }
});

test("a Nello declared with the bid, its doubles fixed: Texas 42 starts play, Tennessee 51 asks only who sits out", () => {
  for (const table of NELLO_TABLES) {
    for (const fixed of ["regular", "ownSuit"] as const) {
      const { state, panel, where } = afterOpening(table, fixed, true);
      const nello: Contract = { kind: "nello", doublesOwnSuit: fixed === "ownSuit" };
      if (state.game === "t42") assert.deepEqual([state.phase, state.contract], ["play", nello], where);
      else
        assert.deepEqual([panel?.kind, panel?.kind === "nelloOnly" && panel.menu.nello], ["nelloOnly", [nello]], where);
    }
  }
});

test("a plain bid's trump card offers the trumps, and Low among them only at all the points, unless Nello is only declared with a bid", () => {
  for (const table of NELLO_TABLES) {
    const { panel, where } = afterOpening(table, "bidderPicks", false);
    assert.equal(panel?.kind, "contract", where);
    if (panel?.kind !== "contract") continue;
    assert.ok(panel.menu.pips.length > 0, `${where}: the trumps`);
    assert.equal(panel.menu.nello.length > 0, !table.mustDeclareNello, `${where}: Low`);
    // John, 2026-12-07: a points bid below all the points can't turn into a Nello
    const low = afterOpening(table, "bidderPicks", false, table.ruleset.minBid).panel;
    assert.equal(low?.kind === "contract" && low.menu.nello.length, 0, `${where}: no Low after the lowest bid`);
  }
});

// John, 2026-12-07: the lay-down card says why the hand is certain and its button names the tile; the hand's end says
// it again for everyone.
const SURE_HANDS = [
  ["00", "10", "20", "30", "50", "60", "11"],
  ["54", "41", "42", "43", "22", "33", "55"],
  ["21", "31", "32", "51", "52", "53", "61"],
  ["44", "64", "62", "63", "65", "66", "40"],
] as const;

test("a sure trick that sets the bid is offered by naming its trumps and why (John)", () => {
  const state = inPlay({
    hands: SURE_HANDS.map((h) => [...h]),
    bidder: 0,
    bid: { points: 32, marks: 1, nello: false },
    contract: { kind: "pip", pip: 4 },
  });
  const mine = fromView(view(state, 3));
  assert.deepEqual(layDownOffer(mine, null), {
    head: "Your double four and 6-4 trumps are sure to take 12 points: that sets your opponents' 32.",
    button: "Lay Down double four and 6-4",
  });
});

test("each lay-down says why in plain words, from your seat (John)", () => {
  const state = inPlay({
    hands: SURE_HANDS.map((h) => [...h]),
    bidder: 0,
    bid: { points: 32, marks: 1, nello: false },
    contract: { kind: "pip", pip: 4 },
  });
  const theirs = fromView(view(state, 0));
  const claim = { kind: "sure", keys: ["64"], points: 11, outcome: "set" } as const;
  assert.equal(
    claimWords(theirs, 3, claim, null),
    "An opponent's 6-4 trump is sure to take 11 points: that sets your 32.",
  );
  assert.equal(
    claimWords(theirs, 2, { ...claim, outcome: "made" }, null),
    "Your partner's 6-4 trump is sure to take 11 points: enough to make the 32.",
  );
  assert.equal(
    claimWords(theirs, 0, { kind: "sweep", keys: ["44", "33"] }, null),
    "Your double four wins the trick, and you'll win every trick after it.",
  );
  assert.equal(
    claimWords(theirs, 3, { kind: "sweep", keys: ["44", "66", "00"], wins: "44" }, null),
    "An opponent's double four wins this trick, and their double six and double blank win every trick after it.",
  );
  const wins = { kind: "sure", keys: ["44", "55"], wins: "44", points: 13, outcome: "set" } as const;
  assert.equal(
    claimWords(theirs, 3, wins, null),
    "An opponent's double four wins this trick and their double five trump wins another, for 13 sure points: that sets your 32.",
  );
  const more = {
    kind: "outnumber",
    keys: ["43", "42", "41", "40"],
    against: 3,
    tricks: 1,
    points: 1,
    outcome: "set",
  } as const;
  assert.equal(
    claimWords(theirs, 3, more, null),
    "An opponent's 4 trumps outnumber the 3 anyone else can hold, so a trick is sure: that sets your 32.",
  );
  assert.deepEqual(
    (["64", "44", "00"] as const).map((t) => tileWords(t)),
    ["6-4", "double four", "double blank"],
  );
});

test("a hand laid down on a sure trick ends saying why (John)", () => {
  const state = inPlay({
    hands: SURE_HANDS.map((h) => [...h]),
    bidder: 0,
    bid: { points: 32, marks: 1, nello: false },
    contract: { kind: "pip", pip: 4 },
  });
  const ended = apply(state, 3, { type: "layDown" });
  assert.ok(ended.ok);
  const panel = panelOf(fromView(view(ended.state, 0)), null, true);
  assert.equal(
    panel?.kind === "teamEnd" ? panel.end.why : null,
    "An opponent's double four and 6-4 trumps are sure to take 12 points: that sets your 32.",
  );
});
