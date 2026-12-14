// The player's settings (R-019) and the rules as the screens name them: the game speed kept as text comes back the
// same, anything else reads as Normal; Fast plays faster; and a game's rules are listed by name, every rule once.

import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_OPTIONS, parseOptions } from "../../../src/engine/t42/options.ts";
import { GAME_IDS } from "../../../src/engine/games.ts";
import {
  everyRule,
  GAMES_OFFERED,
  keptGame,
  keptOptions,
  optionsToKeep,
  ruleLines,
  rulesFor,
} from "../../../src/client/ui/rules.ts";
import { FAST_PACE, paceOf, SPEEDS, speedFrom, trumpsFrom } from "../../../src/client/ui/settings.ts";

test("the game speed kept comes back; nothing kept, or anything else, is Normal", () => {
  for (const [speed] of SPEEDS) assert.equal(speedFrom(speed), speed);
  for (const text of [null, "", "FAST", "slow", "2"]) assert.equal(speedFrom(text), "normal");
});

test("trump tiles are marked unless the player turned it off", () => {
  assert.equal(trumpsFrom("off"), false);
  for (const text of [null, "", "on", "OFF"]) assert.equal(trumpsFrom(text), true);
});

test("Fast plays the table faster than Normal", () => {
  assert.equal(paceOf("normal"), 1);
  assert.equal(paceOf("fast"), FAST_PACE);
  assert.ok(FAST_PACE > 1);
});

test("a game's rules are listed by name, in the rules card's order, each with its chosen value", () => {
  assert.deepEqual(ruleLines("t42", DEFAULT_OPTIONS), [
    { label: "Marks to win", value: "7" },
    { label: "Call for the double", value: "On" },
    { label: "Low only when bidding", value: "Off" },
    { label: "Doubles in Low", value: "Bidder picks" },
    { label: "Doubles follow me", value: "On" },
    { label: "Bots: partner signal", value: "On" },
  ]);
  const other = parseOptions({ marksToWin: 15, callForDouble: false, nelloDoubles: "ownSuit" });
  if (typeof other === "string") throw new Error(other);
  const lines = ruleLines("t42", other);
  assert.equal(lines.length, rulesFor("t42").length);
  assert.deepEqual(
    lines.map((l) => l.value),
    ["15", "Off", "Off", "Doubles catch doubles", "On", "On"],
  );
});

test("every value an option may take has a name", () => {
  for (const rule of rulesFor("t42")) {
    for (const [value] of rule.choices) {
      const options = parseOptions({ ...DEFAULT_OPTIONS, [rule.key]: value });
      if (typeof options === "string") throw new Error(`${rule.key} ${String(value)}: ${options}`);
      const line = ruleLines("t42", options).find((l) => l.label === rule.label);
      assert.equal(line?.value, rule.choices.find(([v]) => v === value)?.[1]);
    }
  }
});

test("Tennessee 51's rules name no points total of Texas 42, and no rule sets a Nello's marks (R-046)", () => {
  const labels = ruleLines("tn51", DEFAULT_OPTIONS).map((l) => l.label);
  assert.ok(!labels.some((l) => l.includes("42")));
  assert.ok(!labels.some((l) => l.includes("mark") && l.includes("Nello")));
});

test("rules kept with R-046's removed Nello setting load, and the setting is dropped", () => {
  const kept = JSON.stringify({ ...DEFAULT_OPTIONS, nelloRestrictFirst: false, kept: "R-033" });
  assert.deepEqual(keptOptions(kept), DEFAULT_OPTIONS);
});

test("every game is offered, Texas 42 first", () => {
  assert.deepEqual(GAMES_OFFERED, GAME_IDS);
  assert.equal(GAMES_OFFERED[0], "t42");
  assert.ok(GAMES_OFFERED.includes("moon"), "Texas Moon has its screen (stage 7)");
});

test("the rules card has a row for every rule some game has, once each, in Texas 42's order", () => {
  const keys = everyRule().map((rule) => rule.key);
  assert.deepEqual(
    keys,
    rulesFor("t42").map((rule) => rule.key),
  );
  for (const game of GAME_IDS) for (const rule of rulesFor(game)) assert.ok(keys.includes(rule.key), rule.key);
});

test("Texas Moon's rules are Call for the Double and Doubles Follow Me, named as in Texas 42", () => {
  assert.deepEqual(
    rulesFor("moon").map((rule) => rule.key),
    ["callForDouble", "doublesFollowMe"],
  );
  for (const rule of rulesFor("moon")) {
    assert.deepEqual(
      rule,
      rulesFor("t42").find((t42) => t42.key === rule.key),
    );
  }
});

test("the game kept on the device is a game on offer, or Texas 42 when nothing kept is", () => {
  assert.equal(keptGame("tn51"), "tn51");
  assert.equal(keptGame("t42"), "t42");
  assert.equal(keptGame(null), "t42");
  assert.equal(keptGame("moon"), "moon");

  assert.equal(keptGame("{}"), "t42");
});

test("the house rules kept on the device come back; Regular kept before R-033, the old default, becomes Bidder picks", () => {
  assert.deepEqual(keptOptions(null), DEFAULT_OPTIONS);
  assert.deepEqual(keptOptions("not json"), DEFAULT_OPTIONS);
  assert.deepEqual(keptOptions(JSON.stringify({ marksToWin: 99 })), DEFAULT_OPTIONS);
  const chosen = { ...DEFAULT_OPTIONS, marksToWin: 15, nelloDoubles: "regular" } as const;
  assert.deepEqual(keptOptions(JSON.stringify(chosen)), { ...chosen, nelloDoubles: "bidderPicks" });
  const ownSuit = { ...chosen, nelloDoubles: "ownSuit" } as const;
  assert.deepEqual(keptOptions(JSON.stringify(ownSuit)), ownSuit);
  assert.deepEqual(keptOptions(optionsToKeep(chosen)), chosen);
});
