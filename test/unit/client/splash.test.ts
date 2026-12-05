// The loading screen's timing: on for 1.5 s, the bar full before anything leaves, the fade when it opens elsewhere,
// the logo's glide onto home, home's sunburst and buttons coming in after, and the transform that takes the logo onto
// home's.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  glideTransform,
  LANDING,
  landAt,
  landingMs,
  linksAt,
  SPLASH,
  splashEnd,
} from "../../../src/client/ui/splash.ts";

const css = readFileSync(new URL("../../../src/client/screens/splash.css", import.meta.url), "utf8");

test("the loading screen is on for 1.5 s, as John asked, then fades away when it opens anywhere but home", () => {
  assert.equal(SPLASH.leaveAtMs, 1500);
  assert.equal(splashEnd(SPLASH), 1750);
  assert.equal(splashEnd({ fillMs: 100, leaveAtMs: 300, textOutMs: 50, glideMs: 400, fadeMs: 200 }), 500);
});

test("the bar is full before LOADING fades and the logo glides, and the logo lands soon after", () => {
  assert.ok(SPLASH.fillMs > 0 && SPLASH.fillMs <= SPLASH.leaveAtMs);
  assert.ok(SPLASH.textOutMs > 0 && SPLASH.textOutMs <= SPLASH.glideMs, "the words are gone before the logo lands");
  assert.equal(landAt(SPLASH), SPLASH.leaveAtMs + SPLASH.glideMs);
  assert.ok(landAt(SPLASH) - SPLASH.leaveAtMs <= 600, "the logo lands within 0.6 s of leaving");
});

test("the links fade in once the last button is in place; home's part ends with that or the burst", () => {
  const timing = { burstMs: 400, riseMs: 600, staggerMs: 80, linksMs: 400 };
  assert.equal(linksAt(timing, 3), 760);
  assert.equal(linksAt(timing, 1), 600);
  assert.equal(linksAt(timing, 0), 600);
  assert.equal(landingMs(timing, 3), 1160);
  assert.equal(landingMs({ ...timing, burstMs: 2000 }, 3), 2000);
  assert.ok(landingMs(LANDING, 3) <= 1500);
});

test("the glide moves the logo onto home's logo, scaling it to the same width", () => {
  assert.equal(
    glideTransform({ left: 45, top: 272, width: 300 }, { left: 45, top: 150, width: 300 }),
    "translate(0px, -122px) scale(1)",
  );
  assert.equal(
    glideTransform({ left: 10, top: 20, width: 200 }, { left: 30, top: 10, width: 300 }),
    "translate(20px, -10px) scale(1.5)",
  );
  assert.equal(
    glideTransform({ left: 0, top: 0, width: 0 }, { left: 5, top: 5, width: 9 }),
    "translate(5px, 5px) scale(1)",
  );
});

test("its styles have the bar's fill, the fade and the hand-over", () => {
  assert.match(css, /@keyframes splashFill \{/);
  assert.match(css, /@keyframes splashOut \{/);
  assert.match(css, /\.splash\.leaving \{/);
});
