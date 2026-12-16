// The tournament's results podium (R-105): only the final stands on it, the winner first, two teams or three
// players; the plaques' lines, the words under it, and a trophy for each place.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Bracket, Pending, Setup } from "../../../src/client/ui/bracket.ts";
import { newBracket, pending, record } from "../../../src/client/ui/bracket.ts";
import { CHARACTERS } from "../../../src/engine/ai/characters.ts";
import { plaqueFont, plaqueLines, podiumOf, resultWords, trophySvg } from "../../../src/client/ui/podium.ts";

const LINDA = CHARACTERS.findIndex((c) => c.id === "linda");

function stream(seed: number): () => number {
  let x = seed;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

const setup = (game: Setup["game"], size: number, partners: number[]): Setup => ({
  game,
  size,
  target: 3,
  partners,
  opponents: "mixed",
});

/** Plays the tournament out, each table won by `pick` of its places, the others scoring by place. */
function playOut(b: Bracket, pick: (who: readonly number[]) => number): Bracket {
  let now = b;
  while (now.champion === null) {
    const p: Pending | undefined = pending(now)[0];
    if (p === undefined) break;
    const who = now.rounds[p.round]?.tables[p.table]?.who ?? [];
    const k = pick(who);
    now = record(now, p, {
      winner: who[k] ?? 0,
      scores: who.map((_, i) => (i === k ? 21 : 10 - i)),
      bidsMade: who.map(() => 0),
    });
  }
  return now;
}

test("no podium until the tournament has a champion", () => {
  assert.equal(podiumOf(newBracket(setup("t42", 8, [LINDA]), () => 1500, 1500, stream(2))), null);
});

test("a team game's podium is the final's two teams, the winner first", () => {
  const b = playOut(
    newBracket(setup("t42", 8, [LINDA]), () => 1500, 1500, stream(2)),
    () => 0,
  );
  const places = podiumOf(b);
  assert.ok(places !== null);
  assert.equal(places.length, 2);
  assert.deepEqual(
    places.map((p) => [p.place, p.metal]),
    [
      [1, "gold"],
      [2, "silver"],
    ],
  );
  assert.equal(places[0]?.name, b.entrants[b.champion ?? -1]?.name);
});

test("Texas Moon's podium is the final table's three, by place, even when you went out earlier", () => {
  const youLose = (who: readonly number[]): number => (who[0] === 0 ? 1 : 0);
  const b = playOut(
    newBracket(setup("moon", 9, []), () => 1500, 1500, stream(5)),
    youLose,
  );
  const places = podiumOf(b);
  assert.ok(places !== null);
  assert.equal(places.length, 3);
  assert.deepEqual(
    places.map((p) => p.metal),
    ["gold", "silver", "bronze"],
  );
  assert.ok(places.every((p) => !p.you || p.place > 1));
});

test("plaques break a team before its &, and a long name before its last word", () => {
  assert.deepEqual(plaqueLines("You & Linda"), ["You", "& Linda"]);
  assert.deepEqual(plaqueLines("Bo, Gigi & Rusty"), ["Bo, Gigi", "& Rusty"]);
  assert.deepEqual(plaqueLines("The Professor"), ["The", "Professor"]);
  assert.deepEqual(plaqueLines("Tilly Mae"), ["Tilly Mae"]);
  assert.ok(plaqueFont(["Aunt Dot, Hank"], 138, 22) < 22, "a long line is set smaller");
  assert.equal(plaqueFont(["You"], 93, 36), 36);
});

test("the words under the podium, and a trophy for each place", () => {
  const you = { place: 1, metal: "gold" as const, name: "You & Linda", lines: [], you: true };
  const bot = { ...you, name: "Bo, Gigi & Rusty", you: false };
  assert.equal(resultWords([you]), "You won the tournament!");
  assert.equal(resultWords([bot]), "Bo, Gigi & Rusty won!");
  assert.match(trophySvg("gold", 1), /1<tspan[^>]*>st</);
  assert.match(trophySvg("silver", 2), /2<tspan[^>]*>nd</);
  assert.match(trophySvg("bronze", 3), /3<tspan[^>]*>rd</);
  assert.match(trophySvg("gold", 1), /pdShine/);
  assert.doesNotMatch(trophySvg("silver", 2), /pdShine/);
});
