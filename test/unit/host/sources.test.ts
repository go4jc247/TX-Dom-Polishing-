// The real time and randomness sources: codes, tokens and seeds in the right form and not repeating, and timers that
// run and can be cancelled.

import { test } from "node:test";
import assert from "node:assert/strict";
import { isSeed } from "../../../src/engine/rng.ts";
import { JOIN_CODE_LENGTH, JOIN_CODE_LETTERS, TOKEN_PATTERN } from "../../../src/protocol/parse.ts";
import { cryptoRandomness, realTimers } from "../../../src/host/sources.ts";

test("codes, tokens and seeds have the right form and don't repeat", () => {
  const codes = new Set<string>();
  const letters = new Set<string>();
  for (let i = 0; i < 500; i++) {
    const code = cryptoRandomness.code();
    assert.equal(code.length, JOIN_CODE_LENGTH);
    for (const letter of code) {
      assert.ok(JOIN_CODE_LETTERS.includes(letter));
      letters.add(letter);
    }
    codes.add(code);
    assert.match(cryptoRandomness.token(), TOKEN_PATTERN);
    assert.ok(isSeed(cryptoRandomness.seed()));
  }
  assert.ok(codes.size > 490, "codes don't repeat");
  assert.equal(letters.size, JOIN_CODE_LETTERS.length, "every letter turns up");
});

test("a timer runs after its delay unless cancelled", async () => {
  const ran: string[] = [];
  realTimers.after(5, () => ran.push("kept"));
  const cancel = realTimers.after(5, () => ran.push("cancelled"));
  cancel();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.deepEqual(ran, ["kept"]);
});
