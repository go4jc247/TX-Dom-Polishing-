import { test } from "node:test";
import assert from "node:assert/strict";
import type { Contract, Play } from "../../../../../src/engine/core/contract.ts";
import { legalPlays, trickWinner } from "../../../../../src/engine/core/contract.ts";
import { CompiledRules } from "../../../../../src/engine/ai/search/rules.ts";
import type { RngState } from "../../../../../src/engine/rng.ts";
import { seedRng, shuffle } from "../../../../../src/engine/rng.ts";
import type { Seat } from "../../../../../src/engine/seats.ts";
import { DOUBLE_SIX, MOON_SET } from "../../../../../src/engine/tiles.ts";
import type { Tile } from "../../../../../src/engine/tiles.ts";
import { pick, T42_CONTRACTS } from "../../../../../tools/solver-deals.ts";
import { games } from "../../../scale.ts";

const SETS: readonly (readonly Tile[])[] = [DOUBLE_SIX, MOON_SET];

interface Case {
  readonly hand: Tile[];
  readonly trick: Tile[];
  readonly contract: Contract;
  readonly rules: CompiledRules;
}

/** Case `n`: a random hand, lead and three followers, from either set in turn, under each contract in turn. */
function randomCase(n: number, rng: RngState): [Case, RngState] {
  const set = SETS[n % 2] ?? DOUBLE_SIX;
  const contract = T42_CONTRACTS[n % T42_CONTRACTS.length] ?? {
    kind: "noTrump",
  };
  const [tiles, afterShuffle] = shuffle(set, rng);
  const [size, after] = pick(7, afterShuffle);
  const rules = new CompiledRules(set, contract);
  return [
    {
      hand: tiles.slice(0, size + 1),
      trick: tiles.slice(8, 12),
      contract,
      rules,
    },
    after,
  ];
}

test("the compiled rules allow exactly the tiles the engine allows, on random hands and leads", () => {
  let rng = seedRng([1, 2, 3, 4]);
  for (let n = 0; n < games(4000, 40000); n++) {
    const [{ hand, trick, contract, rules }, after] = randomCase(n, rng);
    rng = after;
    const lead = trick[0] ?? "00";
    for (const forceTrumpDouble of [false, true]) {
      const engine = legalPlays(hand, lead, contract, {
        forceTrumpDouble,
      }).sort();
      const fast = rules.tilesOf(rules.legal(rules.maskOf(hand), rules.numberOf(lead), forceTrumpDouble)).sort();
      assert.deepEqual(fast, engine, `${hand.join(" ")} on ${lead}, ${JSON.stringify(contract)}`);
    }
    assert.deepEqual(rules.tilesOf(rules.legal(rules.maskOf(hand), -1, false)).sort(), [...hand].sort());
  }
});

test("the compiled rules name the engine's trick winner, on random tricks", () => {
  let rng = seedRng([5, 6, 7, 8]);
  for (let n = 0; n < games(4000, 40000); n++) {
    const [{ trick, contract, rules }, after] = randomCase(n, rng);
    rng = after;
    const plays: Play[] = trick.map((tile, i) => ({ seat: i as Seat, tile }));
    const numbers = trick.map((t) => rules.numberOf(t));
    const lead = numbers[0] ?? 0;
    const best = numbers.reduce((winner, t) => (rules.beats(t, winner, lead) ? t : winner), lead);
    assert.equal(
      rules.tiles[best],
      trickWinner(plays, contract).tile,
      `${trick.join(" ")}, ${JSON.stringify(contract)}`,
    );
  }
});

test("a set bigger than one mask is refused", () => {
  assert.throws(() => new CompiledRules([...DOUBLE_SIX, ...MOON_SET], { kind: "noTrump" }), RangeError);
});
