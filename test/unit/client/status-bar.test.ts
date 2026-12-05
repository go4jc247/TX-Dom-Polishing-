// The status bar's colour for each screen, when the strip is replaced, and that its colours are the page's own.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  HOME_BLUE,
  REPLACE_AT,
  replaceTimes,
  TABLE_GREEN,
  tintFor,
  underClock,
} from "../../../src/client/ui/status-bar.ts";

const css = (file: string): string => readFileSync(new URL(`../../../src/client/${file}`, import.meta.url), "utf8");

test("the table is green; home and the lobby are home blue", () => {
  assert.equal(tintFor("game"), TABLE_GREEN);
  assert.equal(tintFor("home"), HOME_BLUE);
  assert.equal(tintFor("lobby"), HOME_BLUE);
});

test("only the home screen reaches up under the clock, with the strip and its fade hidden there", () => {
  assert.equal(underClock("home"), true);
  assert.equal(underClock("lobby"), false);
  assert.equal(underClock("game"), false);
  assert.match(css("web/style.css"), /html\.standalone\.underClock #statusTint \{\s*display: none;/);
  assert.match(css("screens/home.css"), /html\.standalone\.underClock \.home::before \{\s*display: none;/);
});

test("an installed iPhone app draws the page under the status bar, as John's classic app does", () => {
  const meta = /<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" \/>/;
  assert.match(css("web/index.html"), meta);
});

test("the app can't be zoomed: no pinch or double-tap zoom, as in John's classic app", () => {
  assert.match(css("web/index.html"), /maximum-scale=1, user-scalable=no/);
  assert.match(css("web/style.css"), /touch-action: manipulation;/);
  assert.match(css("main.ts"), /"gesturestart", "gesturechange"/);
});

test("the strip is replaced at 0, 120, 400 and 1000 ms when the colour changes, both ways", () => {
  assert.deepEqual(REPLACE_AT, [0, 120, 400, 1000]);
  assert.deepEqual(replaceTimes(HOME_BLUE, "game"), REPLACE_AT);
  assert.deepEqual(replaceTimes(TABLE_GREEN, "home"), REPLACE_AT);
  assert.deepEqual(replaceTimes(TABLE_GREEN, "lobby"), REPLACE_AT);
});

test("the strip is left alone while the colour stays", () => {
  assert.deepEqual(replaceTimes(HOME_BLUE, "home"), []);
  assert.deepEqual(replaceTimes(HOME_BLUE, "lobby"), []);
  assert.deepEqual(replaceTimes(TABLE_GREEN, "game"), []);
});

test("home blue is the page's home colour", () => {
  assert.match(css("web/style.css"), new RegExp(`--home: ${HOME_BLUE};`));
});

/** A gradient's colour at `t` between two stops, in sRGB as CSS mixes them. */
function mix(a: string, b: string, t: number): string {
  const channel = (hex: string, i: number): number => Number.parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
  const parts = [0, 1, 2].map((i) => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * t));
  return `#${parts.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

test("table green is the felt at the middle of its top edge", () => {
  const felt = /\.felt \{[^}]*radial-gradient\(ellipse at center, #\w+ 0%, (#\w+) (\d+)%, (#\w+) 100%\)/.exec(
    css("screens/screens.css"),
  );
  if (felt === null) throw new Error("the felt's gradient was not found in screens.css");
  const [, mid = "", at = "", edge = ""] = felt;
  // A centred farthest-corner ellipse reaches the middle of the top edge at 1/sqrt(2) of its radius.
  const stop = Number(at) / 100;
  assert.equal(TABLE_GREEN, mix(mid, edge, (Math.SQRT1_2 - stop) / (1 - stop)));
});
