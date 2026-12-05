// Corrects Texas 42's bidding chances against real play (R-042 stage 3). The curves (tools/fit-bidding.ts) come from a
// solver that sees every hand, so they promise too much. This plays seeded games of today's bots (bidding by
// auction.ts, playing by search) and records, for every contract played, the curve's chance for the bid and contract
// named, what the bidder's partner had said, and whether it was made; then fits per kind of bid (points, every trick,
// Nello) the logistic correction that makes predicted match made, and prints predicted against made in bands.
// Run: node tools/calibrate-bidding.ts play <first deal> <games> <out.json>   (a game a deal; shards run apart)
//      node tools/calibrate-bidding.ts fit <out.json files...> [--write]     (writes ai/t42/chance-calibration.ts)

import { readFileSync, writeFileSync } from "node:fs";
import { chooseAction } from "../src/engine/ai/bot.ts";
import type { Calibration, ChanceModel, PartnerSaid } from "../src/engine/ai/chances.ts";
import { calibrated, kindOf, logit, rawChances } from "../src/engine/ai/chances.ts";
import { featuresOf, laysDown, maskOf } from "../src/engine/ai/hand-features.ts";
import type { Tile } from "../src/engine/tiles.ts";
import { T42_CHANCE_CURVES } from "../src/engine/ai/t42/chance-curves.ts";
import { T42_CHANCE_CALIBRATION } from "../src/engine/ai/t42/chance-calibration.ts";
import type { GameEvent, GameState } from "../src/engine/games.ts";
import type { GameState as PartnershipState } from "../src/engine/t42/state.ts";
import type { Contract } from "../src/engine/core/contract.ts";
import type { Seat } from "../src/engine/seats.ts";
import type { Bid } from "../src/engine/t42/bidding.ts";
import { T42 } from "../src/engine/t42/ruleset.ts";
import { logisticRegression } from "./fit.ts";
import { playMatch } from "./match.ts";

type BidKind = keyof ChanceModel["calibration"];
const BID_KINDS: readonly BidKind[] = ["points", "allTricks", "nello"];

/**
 * One contract played: the bidder's hand, the contract, the bid's level among the curves' (`curve`; the calibration's
 * `level` is the same for points bids, 0 for the others), partner's word before the winning bid, and the result. The
 * curve's chance is worked out when fitting, from the curves as they are then.
 */
interface Played {
  readonly kind: BidKind;
  readonly hand: readonly Tile[];
  readonly contract: Contract;
  readonly curve: number;
  readonly partner: PartnerSaid;
  readonly level: number;
  made: boolean;
}

/** A contract played, with its curve's chance. */
type Scored = Played & { readonly raw: number };

function partnerBefore(state: PartnershipState, bidder: Seat): PartnerSaid {
  const at = state.bids.findIndex((b) => b.seat === bidder && b.bid !== null);
  const entry = state.bids.slice(0, at).find((b) => b.seat === (bidder + 2) % 4);
  if (entry === undefined) return "nothing";
  return entry.bid === null ? "passed" : "bid";
}

/** The kind of a bid named with `contract`, and its level among the curves' (Nello: its one curve). */
function kindAndLevel(bid: Bid, contract: Contract): { kind: BidKind; level: number } {
  if (contract.kind === "nello") return { kind: "nello", level: 0 };
  const level = Math.min(bid.points, T42.allPoints) - T42.minBid;
  return { kind: bid.points >= T42.allPoints ? "allTricks" : "points", level };
}

function contractPlayed(state: PartnershipState, seat: Seat): Played | null {
  const bid = state.high?.bid ?? null;
  if (state.contract === null || bid === null) return null;
  const { kind, level } = kindAndLevel(bid, state.contract);
  const { contract } = state;
  const hand = state.hands[seat] ?? [];
  return {
    kind,
    hand,
    contract,
    curve: level,
    partner: partnerBefore(state, seat),
    level: kind === "points" ? level : 0,
    made: false,
  };
}

function play(first: number, deals: number, out: string): void {
  const played: Played[] = [];
  let current: Played | null = null;
  const onApplied = (state: GameState, events: readonly GameEvent[]): void => {
    if (state.game !== "t42") return;
    const t42 = state as PartnershipState;
    for (const event of events) {
      if (event.type === "contractSet") {
        current = contractPlayed(t42, event.seat);
      }
      if (event.type === "handEnded" && current !== null) {
        current.made = "outcome" in event.result && ["made", "nelloMade"].includes(event.result.outcome);
        played.push(current);
        current = null;
      }
    }
  };
  playMatch({
    game: "t42",
    games: deals,
    a: chooseAction,
    b: chooseAction,
    firstDeal: first,
    onApplied,
    oneSeating: true,
  });
  writeFileSync(out, JSON.stringify(played));
  console.log(`${played.length} contracts played`);
}

/**
 * The contract with its curve's chance from today's curves; none for a hand that could lay down, which bids on
 * certainty and needs no correction.
 */
function scored(p: Played): Scored[] {
  if (laysDown(maskOf(p.hand), p.contract)) return [];
  const raw = rawChances(T42_CHANCE_CURVES[kindOf(p.contract)], featuresOf(p.hand, p.contract))[p.curve] ?? 0;
  return [{ ...p, raw }];
}

function fitKind(played: readonly Scored[]): Calibration {
  const rows = played.map((p) => [
    1,
    logit(p.raw),
    Number(p.partner === "bid"),
    Number(p.partner === "passed"),
    p.level,
  ]);
  const w = logisticRegression(
    rows,
    played.map((p) => Number(p.made)),
    played.map(() => 1),
    played.map((p) => logit(p.raw)),
  );
  const round = (x: number): number => Number(x.toFixed(3));
  const [shift = 0, scale = 0, partnerBid = 0, partnerPassed = 0, perLevel = 0] = w.map(round);
  return { scale: round(1 + scale), shift, partnerBid, partnerPassed, perLevel };
}

/** Predicted (raw, then corrected) against made, in bands of the corrected chance. */
function report(kind: BidKind, played: readonly Scored[], cal: Calibration): string {
  const bands = new Map<number, { n: number; raw: number; fixed: number; made: number }>();
  for (const p of played) {
    const fixed = calibrated(cal, p.raw, p.partner, p.level);
    const band = Math.min(9, Math.floor(fixed * 10));
    const b = bands.get(band) ?? { n: 0, raw: 0, fixed: 0, made: 0 };
    bands.set(band, { n: b.n + 1, raw: b.raw + p.raw, fixed: b.fixed + fixed, made: b.made + Number(p.made) });
  }
  const cells = [...bands.entries()]
    .sort(([x], [y]) => x - y)
    .map(([, b]) => `${(b.raw / b.n).toFixed(2)}>${(b.fixed / b.n).toFixed(2)}:${(b.made / b.n).toFixed(2)} (${b.n})`);
  return `${kind}: ${played.length} played, ${JSON.stringify(cal)}\n  raw>corrected:made (n) ${cells.join("  ")}`;
}

function source(calibration: ChanceModel["calibration"], contracts: number): string {
  const body = BID_KINDS.map((kind) => {
    const { scale, shift, partnerBid, partnerPassed, perLevel } = calibration[kind];
    return `  ${kind}: { scale: ${scale}, shift: ${shift}, partnerBid: ${partnerBid}, partnerPassed: ${partnerPassed}, perLevel: ${perLevel} },`;
  });
  return [
    "// Texas 42's bidding chances corrected against real play (ai/chances.ts): double-dummy chances are optimistic, so",
    "// `node tools/calibrate-bidding.ts` plays seeded games with the search play and fits, per kind of bid, the",
    `// logistic correction that makes predicted chances match the contracts made (${contracts} contracts). Written by`,
    "// the tool, never by hand.",
    "",
    'import type { ChanceModel } from "../chances.ts";',
    "",
    'export const T42_CHANCE_CALIBRATION: ChanceModel["calibration"] = {',
    ...body,
    "};",
    "",
  ].join("\n");
}

/**
 * Fewer contracts of a kind than this and its correction is kept as it is: a fit to a handful says nothing (today's
 * bidder bids every trick almost only on hands that lay down, which need no correction).
 */
const MIN_CONTRACTS = 200;

function fit(files: readonly string[], write: boolean): void {
  const played = files.flatMap((file) => JSON.parse(readFileSync(file, "utf8")) as Played[]).flatMap(scored);
  const ofKind = (kind: BidKind): Scored[] => played.filter((p) => p.kind === kind);
  const calibration = Object.fromEntries(
    BID_KINDS.map((kind) => {
      const these = ofKind(kind);
      return [kind, these.length < MIN_CONTRACTS ? T42_CHANCE_CALIBRATION[kind] : fitKind(these)];
    }),
  ) as unknown as ChanceModel["calibration"];
  for (const kind of BID_KINDS) {
    const these = ofKind(kind);
    const kept = these.length < MIN_CONTRACTS ? ` (fewer than ${MIN_CONTRACTS}: kept as it was)` : "";
    console.log(report(kind, these, calibration[kind]) + kept);
  }
  if (!write) return;
  const out = new URL("../src/engine/ai/t42/chance-calibration.ts", import.meta.url);
  writeFileSync(out, source(calibration, played.length));
  console.log(`wrote ${out.pathname}`);
}

function main(): void {
  const [mode, ...rest] = process.argv.slice(2);
  const [first, deals, out] = rest;
  if (mode === "play" && out !== undefined) return play(Number(first), Number(deals), out);
  if (mode === "fit" && rest.length > 0)
    return fit(
      rest.filter((a: string) => a !== "--write"),
      rest.includes("--write"),
    );
  console.error("usage: calibrate-bidding.ts play <first deal> <deals> <out.json> | fit <files...> [--write]");
  process.exitCode = 2;
}

main();
