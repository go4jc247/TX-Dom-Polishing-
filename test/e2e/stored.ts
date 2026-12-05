// A single-player game set up off the page and stored as the page keeps it, for tests that start at a given moment:
// the engine's own bots play the match to that moment, then the page is given the room and its seat and reloaded.

import type { Page } from "playwright";
import { chooseAction } from "../../src/engine/ai/bot.ts";
import type { GameId, Options } from "../../src/engine/games.ts";
import type { Seed } from "../../src/engine/rng.ts";
import type { Seat } from "../../src/engine/seats.ts";
import type { Match } from "../../src/host/match.ts";
import { dealNext, playMove, viewOf } from "../../src/host/match.ts";
import { newRoom } from "../../src/host/room-record.ts";
import { toSaved } from "../../src/host/saved.ts";

/** As much of a game's state as the bots' loop reads. */
export interface Played {
  readonly phase: string;
  readonly marks: readonly number[];
  readonly turn: Seat;
}

/**
 * The match played on by the bots until `until` holds; each next hand is dealt with `deal(hand)` (without it, a hand's
 * end that isn't the moment asked for is an error). Fails if the game ends first.
 */
export function botsPlay(match: Match, until: (game: Played) => boolean, deal?: (hand: number) => Seed): Match {
  let played = match;
  for (let hand = 1, moves = 0; moves < 10_000; moves++) {
    const game = played.game as Played;
    if (until(game)) return played;
    if (game.phase === "gameOver" || (game.phase === "handOver" && deal === undefined)) break;
    if (game.phase === "handOver" && deal !== undefined) {
      played = dealNext(played, deal(hand++)).match;
      continue;
    }
    const step = playMove(played, game.turn, chooseAction(viewOf(played, game.turn)));
    if ("ok" in step) throw new Error(step.message);
    played = step.match;
  }
  throw new Error("the bots never reached the moment asked for");
}

/** A single-player room with the phone's player in seat 0 (proved by `token`), as the page stores it, and its seat. */
export interface StoredSolo {
  readonly code: string;
  readonly game: GameId;
  readonly options: Options;
  readonly token: string;
  readonly match: Match;
}

/** Opens `url`, gives the page the stored room and seat, and reloads it: home then offers Resume. */
export async function openStored(page: Page, url: string, solo: StoredSolo): Promise<void> {
  const room = newRoom(solo.code, solo.game, solo.options);
  const you = { name: "You", token: solo.token, covered: false };
  const players = room.players.map((_, seat) => (seat === 0 ? you : null));
  const saved = JSON.stringify(toSaved({ ...room, leader: 0, players, match: solo.match }));
  const seat = JSON.stringify({ code: solo.code, token: solo.token, seat: 0 });
  await page.goto(url);
  await page.evaluate(
    ([kept, seating]: readonly [string, string]) => {
      localStorage.setItem("tx42.solo.room", kept);
      localStorage.setItem("tx42.solo.seat", seating);
    },
    [saved, seat] as const,
  );
  await page.reload();
}
