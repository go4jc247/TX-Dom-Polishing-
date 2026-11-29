import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_OPTIONS, parseOptions } from "../../../../src/engine/t42/options.ts";

test("no options gives the defaults, and missing fields take their default", () => {
  assert.deepEqual(parseOptions(undefined), DEFAULT_OPTIONS);
  assert.deepEqual(parseOptions({}), DEFAULT_OPTIONS);
  assert.deepEqual(parseOptions({ marksToWin: 15, nelloDoubles: "ownSuit" }), {
    ...DEFAULT_OPTIONS,
    marksToWin: 15,
    nelloDoubles: "ownSuit",
  });
});

test("a value outside an option's choices is refused with the option's name", () => {
  for (const bad of [{ marksToWin: 5 }, { marksToWin: "7" }, { callForDouble: "yes" }, { doublesFollowMe: null }]) {
    const result = parseOptions(bad);
    assert.equal(typeof result, "string", JSON.stringify(bad));
    assert.ok(String(result).startsWith(Object.keys(bad)[0] ?? "?"), String(result));
  }
});

test("options that aren't an object are refused", () => {
  for (const bad of [null, 7, "rules", [], [7], true]) assert.equal(typeof parseOptions(bad), "string", String(bad));
});

test("unknown fields are dropped, never kept in the game's options", () => {
  const parsed = parseOptions(JSON.parse('{"marksToWin":3,"cheat":true,"__proto__":{"evil":1}}'));
  assert.deepEqual(parsed, { ...DEFAULT_OPTIONS, marksToWin: 3 });
  assert.equal(Object.getPrototypeOf(parsed), Object.prototype);
});
