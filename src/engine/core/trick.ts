// Tricks, as every game plays them: a tile leaves a hand and joins the trick, and once each seat in play has played,
// the contract decides who takes it. What a trick is worth is each game's own rule, so it is passed in.

import type { PerSeat } from "../seats.ts";
import { atSeat } from "../seats.ts";
import type { Tile } from "../tiles.ts";
import type { Contract, Play } from "./contract.ts";
import { trickWinner } from "./contract.ts";

/** A finished trick: its plays in order, who took it, and what it scored. */
export interface Trick {
  readonly plays: readonly Play[];
  readonly winner: Play["seat"];
  readonly points: number;
}

/** Every tile played this hand: the finished tricks' tiles, then the trick in progress. */
export function playedTiles(tricks: readonly Trick[], trick: readonly Play[]): Tile[] {
  return [...tricks.flatMap((t) => t.plays), ...trick].map((p) => p.tile);
}

/** The hands and trick after `play`: its tile leaves the player's hand and joins the trick. */
export function withPlay(
  hands: PerSeat<readonly Tile[]>,
  trick: readonly Play[],
  play: Play,
): { readonly hands: PerSeat<readonly Tile[]>; readonly trick: readonly Play[] } {
  const after: PerSeat<readonly Tile[]> = [...hands];
  after[play.seat] = atSeat(hands, play.seat).filter((t) => t !== play.tile);
  return { hands: after, trick: [...trick, play] };
}

/** Whether every one of the `inPlay` seats has played to the trick. */
export function trickIsComplete(trick: readonly Play[], inPlay: number): boolean {
  return trick.length >= inPlay;
}

/** A complete trick taken: the contract names its winner, and `pointsFor` what its tiles score in this game. */
export function takenTrick(
  plays: readonly Play[],
  contract: Contract,
  pointsFor: (tiles: readonly Tile[]) => number,
): Trick {
  return { plays, winner: trickWinner(plays, contract).seat, points: pointsFor(plays.map((p) => p.tile)) };
}
