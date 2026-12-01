// The strength harness (tools/match.ts): bot against bot on the same seeded deals, every seating of the two, in each
// game. It must run each game to its end, repeat itself exactly, call today's bots even with the baseline (today's
// bots frozen at a commit, tools/baseline.ts) and tell a stronger bot from a weaker one. Later stages of R-042 add
// their "the new bot beats the baseline" matches here.

import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseAction } from "../../../../src/engine/ai/bot.ts";

import type { GameId } from "../../../../src/engine/games.ts";
import { loadBaseline, loadBotAt, STAGE2_COMMIT } from "../../../../tools/baseline.ts";
import type { Bot, MatchResult } from "../../../../tools/match.ts";
import { playMatch } from "../../../../tools/match.ts";
import { games } from "../../scale.ts";

/**
 * Games a baseline match plays where today's bots should come out even with it: 4 (Texas Moon 6) in `npm test`; 200
 * and 60 in `npm run test:stress`. Texas 42's bots play by search since R-042 stage 2 and beat it (below). The full
 * counts R-042 measures by (1000, 1000, 300) come from `node tools/bot-match.ts`.
 */
const EVEN_GAMES: { readonly [Game in Exclude<GameId, "t42">]: number } = { tn51: games(4, 200), moon: games(6, 60) };

const baseline = await loadBaseline();
/** Skips the baseline matches, saying why, where git or the baseline commit is missing (a shallow clone). */
const skipBaseline = "missing" in baseline ? baseline.missing : false;

const GAME_IDS = ["t42", "tn51", "moon"] as const;

/** A bot that plays the first move it is offered: legal, and no attempt to play well. */
const firstMove: Bot = (view) => view.legal[0] ?? null;

/** A result without its decision times, which are the clock's and differ from run to run. */
function untimed(result: MatchResult): unknown {
  return { ...result, time: null };
}

for (const game of GAME_IDS) {
  test(`a ${game} match plays every seating of every deal to the end, and the same deals play the same match`, () => {
    const spec = { game, games: game === "moon" ? 12 : 4, a: chooseAction, b: firstMove, firstDeal: 7 };
    const result = playMatch(spec);
    const seatings = game === "moon" ? 6 : 2;
    assert.equal(result.games, spec.games);
    assert.equal(result.deals, spec.games / seatings);
    assert.equal(result.a.wins + result.b.wins, result.games, "every game has one winner");
    assert.ok(result.hands >= result.games && result.a.contracts + result.b.contracts > 0);
    assert.ok(result.time[0].decisions > 0 && result.time[1].decisions > 0, "both bots were asked for moves");
    assert.deepEqual(untimed(playMatch(spec)), untimed(result));
  });

  test(`${game}: today's bots beat a bot that plays the first move offered`, () => {
    const result = playMatch({ game, games: game === "moon" ? 12 : 8, a: chooseAction, b: firstMove });
    assert.ok(result.share.low > 0.5, JSON.stringify(result.share));
  });
}

for (const game of ["tn51", "moon"] as const) {
  test(`${game}: today's bots against the baseline come out even`, { skip: skipBaseline }, () => {
    if (!("bot" in baseline)) return;
    const result = playMatch({ game, games: EVEN_GAMES[game], a: chooseAction, b: baseline.bot });
    assert.ok(result.share.low <= 0.5 && result.share.high >= 0.5, JSON.stringify(result.share));
  });
}

/** Games Texas 42's bots, playing trump hands by search (ai/search-play.ts), play against the baseline: 2 in `npm test`, 400 in `npm run test:stress`. */
const SEARCH_GAMES = games(2, 400);

test(
  "t42: today's bots, playing by search, play whole games against the baseline, the same way every time",
  { skip: skipBaseline },
  () => {
    if (!("bot" in baseline)) return;
    const spec = { game: "t42" as const, games: 2, a: chooseAction, b: baseline.bot, firstDeal: 3 };
    const result = playMatch(spec);
    assert.ok(result.a.contracts + result.b.contracts > 0 && result.time[0].playMs.length > 0);
    assert.deepEqual(untimed(playMatch(spec)), untimed(result));
  },
);

test(
  "t42: today's bots, playing by search, beat the baseline",
  { skip: skipBaseline || (SEARCH_GAMES < 100 && "its full count runs in npm run test:stress") },
  () => {
    if (!("bot" in baseline)) return;
    const result = playMatch({ game: "t42", games: SEARCH_GAMES, a: chooseAction, b: baseline.bot });
    assert.ok(result.share.low > 0.5, JSON.stringify(result.share));
  },
);

const stage2 = await loadBotAt(STAGE2_COMMIT);
/** Skips the stage 2 matches, saying why, where git or that commit is missing. */
const skipStage2 = "missing" in stage2 ? stage2.missing : false;

/**
 * Games Texas 42's bots, bidding by expected marks (ai/auction.ts, R-042 stage 3), play against the bots before it
 * (stage 2: the same search play with the old bidding; "beat the baseline" above covers the baseline): 2 games in
 * `npm test`, 400 in `npm run test:stress`. 1000 games: `node tools/bot-match.ts t42 1000 today <bot> 16`.
 */
const BIDDING_GAMES = games(2, 400);

test(
  "t42: today's bots, bidding by expected marks, play whole games against stage 2's, the same way every time",
  { skip: skipStage2 },
  () => {
    if (!("bot" in stage2)) return;
    const spec = { game: "t42" as const, games: 2, a: chooseAction, b: stage2.bot, firstDeal: 5 };
    const result = playMatch(spec);
    assert.ok(result.a.bids > 0 && result.a.contracts > 0, "today's bots bid and play contracts");
    assert.deepEqual(untimed(playMatch(spec)), untimed(result));
  },
);

test(
  "t42: today's bots, bidding by expected marks, beat stage 2's",
  { skip: skipStage2 || (BIDDING_GAMES < 100 && "its full count runs in npm run test:stress") },
  () => {
    if (!("bot" in stage2)) return;
    const result = playMatch({ game: "t42", games: BIDDING_GAMES, a: chooseAction, b: stage2.bot });
    assert.ok(result.share.low > 0.5, JSON.stringify(result.share));
  },
);
