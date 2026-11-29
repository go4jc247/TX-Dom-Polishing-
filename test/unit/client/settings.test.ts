// The player's settings (R-019) and the rules as the screens name them: the game speed kept as text comes back the
// same, anything else reads as Normal; Fast plays faster; and a game's rules are listed by name, every rule once.

import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_OPTIONS, parseOptions } from "../../../src/engine/t42/options.ts";
import { RULES, ruleLines } from "../../../src/client/ui/rules.ts";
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
  assert.deepEqual(ruleLines(DEFAULT_OPTIONS), [
    { label: "Marks to win", value: "7" },
    { label: "Call for the double", value: "On" },
    { label: "Nello only when bidding", value: "Off" },
    { label: "Nello is 1 mark until a 42 bid", value: "On" },
    { label: "Doubles in Nello", value: "Regular" },
    { label: "Doubles follow me", value: "On" },
  ]);
  const other = parseOptions({ marksToWin: 15, callForDouble: false, nelloDoubles: "bidderPicks" });
  if (typeof other === "string") throw new Error(other);
  const lines = ruleLines(other);
  assert.equal(lines.length, RULES.length);
  assert.deepEqual(
    lines.map((l) => l.value),
    ["15", "Off", "Off", "On", "Bidder picks", "On"],
  );
});

test("every value an option may take has a name", () => {
  for (const rule of RULES) {
    for (const [value] of rule.choices) {
      const options = parseOptions({ ...DEFAULT_OPTIONS, [rule.key]: value });
      if (typeof options === "string") throw new Error(`${rule.key} ${String(value)}: ${options}`);
      const line = ruleLines(options).find((l) => l.label === rule.label);
      assert.equal(line?.value, rule.choices.find(([v]) => v === value)?.[1]);
    }
  }
});
