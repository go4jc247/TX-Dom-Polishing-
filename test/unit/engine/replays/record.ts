// Records the games in t42-games.json: `node test/unit/engine/replays/record.ts`. Run from a checkout of commit 708c149,
// before the engine was generalised (with this file's newGame call taking no ruleset, as it did then); running it here
// only rewrites the file from the engine as it is now, which defeats its purpose.

import { writeFileSync } from "node:fs";
import type { Seed } from "../../../../src/engine/rng.ts";
import { chooseAction } from "../../../../src/engine/ai/bot.ts";
import { apply, applyHost, newGame } from "../../../../src/engine/t42/game.ts";
import { T42 } from "../../../../src/engine/t42/ruleset.ts";
import type { Options } from "../../../../src/engine/t42/options.ts";
import { DEFAULT_OPTIONS } from "../../../../src/engine/t42/options.ts";
import type { ApplyResult, GameState } from "../../../../src/engine/t42/state.ts";
import { view } from "../../../../src/engine/t42/view.ts";
import type { Chooser } from "../t42/fixtures.ts";
import { randomPlayer } from "../t42/fixtures.ts";
import type { RecordedGame, RecordedMove } from "./recorded.ts";
import { RECORDED_FILE, RECORDED_SEATS, stepDigest } from "./recorded.ts";

const HOUSE_RULES: Options = {
  marksToWin: 3,
  callForDouble: false,
  mustDeclareNello: true,
  nelloRestrictFirst: false,
  nelloDoubles: "bidderPicks",
  doublesFollowMe: "bidderPicks",
};

function nextStep(
  state: GameState,
  seed: number,
  players: readonly Chooser[],
): { move: RecordedMove; next: ApplyResult } {
  if (state.phase === "handOver") {
    const deal: Seed = [seed, state.handNo, 7, 7];
    return { move: { deal }, next: applyHost(state, { type: "nextHand", seed: deal }) };
  }
  const seat = state.turn;
  const action = players[seat]?.(view(state, seat)) ?? null;
  if (action === null) throw new Error(`seat ${seat} found no move`);
  return { move: { seat, action }, next: apply(state, seat, action) };
}

function viewsOf(state: GameState): object[] {
  return RECORDED_SEATS.map((seat) => view(state, seat));
}

function recordGame(seed: number, options: Options, players: readonly Chooser[]): RecordedGame {
  const first: Seed = [seed, 11, 22, 33];
  const started = newGame(T42, options, first);
  let state = started.state;
  const moves: RecordedMove[] = [];
  const digests = [stepDigest(state, started.events, viewsOf(state))];
  while (state.phase !== "gameOver") {
    const { move, next: result } = nextStep(state, seed, players);
    if (!result.ok) throw new Error(`a recorded move was refused: ${result.message}`);
    moves.push(move);
    digests.push(stepDigest(result.state, result.events, viewsOf(result.state)));
    state = result.state;
  }
  return { options, seed: first, moves, digests };
}

const games: RecordedGame[] = [];
for (let seed = 1; seed <= 12; seed++) {
  const options = seed % 2 === 0 ? HOUSE_RULES : { ...DEFAULT_OPTIONS, marksToWin: 3 };
  const random = randomPlayer(seed);
  const players =
    seed <= 4 ? [chooseAction, chooseAction, chooseAction, chooseAction] : [chooseAction, random, random, chooseAction];
  games.push(recordGame(seed, options, players));
}
writeFileSync(RECORDED_FILE, JSON.stringify(games) + "\n");
