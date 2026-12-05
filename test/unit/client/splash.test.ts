// The loading screen's timing: the bar full before anything leaves, about a second when it fades away, the logo's
// glide onto home, home's sunburst and buttons coming in after, and the transform that takes the logo onto home's.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { glideTransform, LANDING, landAt, landingMs, SPLASH, splashEnd } from "../../../src/client/ui/splash.ts";

const css = readFileSync(new URL("../../../src/client/screens/splash.css", import.meta.url), "utf8");

test("opening anywhere but home, the loading screen lasts about a second, as John asked", () => {
  assert.equal(splashEnd(SPLASH), 1000);
  assert.equal(splashEnd({ fillMs: 100, leaveAtMs: 300, textOutMs: 50, glideMs: 400, fadeMs: 200 }), 500);
});

test("the bar is full before LOADING fades and the logo glides, and the logo lands soon after", () => {
  assert.ok(SPLASH.fillMs > 0 && SPLASH.fillMs <= SPLASH.leaveAtMs);
  assert.ok(SPLASH.textOutMs > 0 && SPLASH.textOutMs <= SPLASH.glideMs, "the words are gone before the logo lands");
  assert.equal(landAt(SPLASH), SPLASH.leaveAtMs + SPLASH.glideMs);
  assert.ok(landAt(SPLASH) <= 1500, "the logo lands within a second and a half");
});

test("home's part lasts as long as its slowest piece: the sunburst, or the last button's rise", () => {
  assert.equal(landingMs({ burstMs: 900, riseMs: 600, staggerMs: 80 }, 4), 900);
  assert.equal(landingMs({ burstMs: 500, riseMs: 600, staggerMs: 100 }, 4), 900);
  assert.equal(landingMs({ burstMs: 500, riseMs: 600, staggerMs: 100 }, 0), 600);
  assert.ok(landingMs(LANDING, 4) <= 1200);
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
