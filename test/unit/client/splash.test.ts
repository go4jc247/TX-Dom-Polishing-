// The loading screen's timing: about a second in all, the bar full before the screen fades, and the animations it
// names are in its styles.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SPLASH, splashEnd } from "../../../src/client/ui/splash.ts";

const css = readFileSync(new URL("../../../src/client/screens/splash.css", import.meta.url), "utf8");

test("the loading screen lasts about a second, as John asked", () => {
  assert.equal(splashEnd(SPLASH), 1000);
  assert.equal(splashEnd({ fillMs: 100, fadeAtMs: 300, fadeMs: 200 }), 500);
});

test("the bar is full before the screen starts to fade", () => {
  assert.ok(SPLASH.fillMs > 0);
  assert.ok(SPLASH.fillMs <= SPLASH.fadeAtMs);
  assert.ok(SPLASH.fadeMs > 0);
});

test("its styles have the bar's fill and the screen's fade", () => {
  assert.match(css, /@keyframes splashFill \{/);
  assert.match(css, /@keyframes splashOut \{/);
});
