// Records the games in t42-games.json: `node test/unit/engine/replays/record.ts`. First run from a checkout of commit
// 708c149, before the engine was generalised; run again here for R-046, whose bidding refused a move those games made
// (a first Nello for 2 marks), and for John's rule of 2026-12-07 (no Nello after a points bid below 42). Run it again only when a rule change makes a recorded move illegal. With `--digests` it
// keeps the recorded moves and takes each step's digest anew, for a change to what the states, events or views hold
// that leaves every recorded move legal: run so for R-068, when the views began to offer lay-downs out of turn.

import { readFileSync, writeFileSync } from "node:fs";
import type { Seed } from "../../../../src/engine/rng.ts";
import { chooseAction } from "../../../../src/engine/ai/bot.ts";
import { apply, applyHost, newGame } from "../../../../src/engine/t42/game.ts";
import { T42 } from "../../../../src/engine/t42/ruleset.ts";
import type { Options } from "../../../../src/engine/t42/options.ts";
import { DEFAULT_OPTIONS } from "../../../../src/engine/t42/options.ts";
import type { Action, ApplyResult, GameState } from "../../../../src/engine/t42/state.ts";
import { view } from "../../../../src/engine/t42/view.ts";
import type { Chooser } from "../t42/fixtures.ts";
import { randomPlayer } from "../t42/fixtures.ts";
import type { RecordedGame, RecordedMove } from "./recorded.ts";
import { RECORDED_FILE, RECORDED_SEATS, stepDigest } from "./recorded.ts";

const HOUSE_RULES: Options = {
  marksToWin: 3,
  callForDouble: false,
  mustDeclareNello: true,
  nelloDoubles: "bidderPicks",
  doublesFollowMe: "bidderPicks",
  botSignal: false,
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

/** A recorded game's moves played again, with each step's digest taken anew. */
function redigested(game: RecordedGame): RecordedGame {
  const started = newGame(T42, game.options, game.seed);
  let state = started.state;
  const digests = [stepDigest(state, started.events, viewsOf(state))];
  for (const move of game.moves) {
    const result =
      "deal" in move
        ? applyHost(state, { type: "nextHand", seed: move.deal })
        : apply(state, move.seat, move.action as Action);
    if (!result.ok) throw new Error(`a recorded move was refused: ${result.message}`);
    digests.push(stepDigest(result.state, result.events, viewsOf(result.state)));
    state = result.state;
  }
  return { ...game, digests };
}

function recordAll(): RecordedGame[] {
  const games: RecordedGame[] = [];
  for (let seed = 1; seed <= 12; seed++) {
    const options = seed % 2 === 0 ? HOUSE_RULES : { ...DEFAULT_OPTIONS, marksToWin: 3 };
    const random = randomPlayer(seed);
    const players =
      seed <= 4
        ? [chooseAction, chooseAction, chooseAction, chooseAction]
        : [chooseAction, random, random, chooseAction];
    games.push(recordGame(seed, options, players));
  }
  return games;
}

const kept = (): readonly RecordedGame[] => JSON.parse(readFileSync(RECORDED_FILE, "utf8")) as readonly RecordedGame[];
const games = process.argv.includes("--digests") ? kept().map(redigested) : recordAll();
writeFileSync(RECORDED_FILE, JSON.stringify(games) + "\n");
