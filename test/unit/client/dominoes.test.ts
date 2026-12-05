// The dominoes' look (R-017): John's styles resolve to his values, Original is exactly the tiles' own look whatever was
// chosen before, the look kept as text comes back the same, anything kept that is bad reads as Original, and Custom's
// controls behave as in his picker.

import assert from "node:assert/strict";
import { test } from "node:test";
import { LOOK_VARS } from "../../../src/client/ui/domino.ts";
import type { Look } from "../../../src/client/ui/dominoes.ts";
import {
  DEFAULT_LOOK,
  FACES,
  faceOf,
  inkOn,
  lookFrom,
  lookText,
  lookVars,
  makeUnique,
  ownerOf,
  PICKED_PIPS,
  STYLE_IDS,
  surprise,
  SWATCHES,
  withFace,
  withMode,
  withPattern,
  withPreset,
  withSwatch,
} from "../../../src/client/ui/dominoes.ts";

const DOTS = ["--dm-p1", "--dm-p2", "--dm-p3", "--dm-p4", "--dm-p5", "--dm-p6"];

function dots(look: Look): string[] {
  const vars = lookVars(look);
  return DOTS.map((name) => vars[name] ?? "");
}

test("Original is the default and sets every property to the tiles' own value (F5)", () => {
  assert.equal(DEFAULT_LOOK.preset, "original");
  assert.deepEqual(lookVars(DEFAULT_LOOK), LOOK_VARS);
  assert.deepEqual(lookFrom(null), DEFAULT_LOOK);
});

test("Custom offers Original's pip colours for one to seven first, in order (R-058)", () => {
  const hex = (rgba: string): string =>
    "#" +
    (/\d+,\d+,\d+/.exec(rgba)?.[0] ?? "")
      .split(",")
      .map((c) => Number(c).toString(16).padStart(2, "0"))
      .join("");
  const original = PICKED_PIPS.map((n) => hex(LOOK_VARS[`--dm-p${n}`] ?? ""));
  assert.deepEqual(SWATCHES.slice(0, 7), original);
  assert.equal(new Set(SWATCHES).size, SWATCHES.length);
});

test("no tweak of another style or of Custom leaks into Original", () => {
  let look = withPreset(DEFAULT_LOOK, "neon");
  look = withPattern(withFace(look, "wood"), "same");
  look = withSwatch(withMode(look, "one", 1), 1, "#d62828").look;
  assert.deepEqual(lookVars(withPreset(look, "original")), LOOK_VARS);
});

test("every style sets every property the tiles read", () => {
  for (const preset of STYLE_IDS) {
    assert.deepEqual(Object.keys(lookVars({ ...DEFAULT_LOOK, preset })).sort(), Object.keys(LOOK_VARS).sort(), preset);
  }
});

test("John's presets resolve to his faces, dot colours and glow", () => {
  const classic = lookVars(withPreset(DEFAULT_LOOK, "classic"));
  assert.equal(classic["--dm-face"], "#f7dca1");
  assert.equal(classic["--dm-hi"], "#fbe9c2");
  assert.equal(classic["--dm-edge"], "#d7c9a8");
  assert.equal(classic["--dm-tex"], "url(#dmTex-ivory)");
  assert.equal(classic["--dm-tex-on"], "1");
  assert.deepEqual(dots(withPreset(DEFAULT_LOOK, "classic")), [
    "#36b258",
    "#f0c73d",
    "#e74c3c",
    "#00b2ff",
    "#9b59b6",
    "#a76e34",
  ]);
  assert.deepEqual(new Set(dots(withPreset(DEFAULT_LOOK, "tournament"))), new Set(["#141416"]));
  assert.equal(faceOf(withPreset(DEFAULT_LOOK, "tournament")), "white");
  assert.deepEqual(new Set(dots(withPreset(DEFAULT_LOOK, "midnight"))), new Set(["#f4f1ea"]));
  assert.equal(faceOf(withPreset(DEFAULT_LOOK, "midnight")), "black");
  assert.deepEqual(new Set(dots(withPreset(DEFAULT_LOOK, "vintage"))), new Set(["#5b3a1e"]));
  assert.equal(faceOf(withPreset(DEFAULT_LOOK, "vintage")), "cream");
  assert.deepEqual(dots(withPreset(DEFAULT_LOOK, "casino")), [
    "#d62828",
    "#1d4ed8",
    "#15803d",
    "#d62828",
    "#1d4ed8",
    "#15803d",
  ]);
  const neon = lookVars(withPreset(DEFAULT_LOOK, "neon"));
  assert.equal(neon["--dm-glow"], "url(#dmGlow)");
  assert.equal(lookVars(withPreset(DEFAULT_LOOK, "classic"))["--dm-glow"], "none");
});

test("dark faces get light lines and a weaker bevel; light faces dark ones", () => {
  const midnight = lookVars(withPreset(DEFAULT_LOOK, "midnight"));
  assert.equal(midnight["--dm-line"], "rgba(235,235,235,0.75)");
  assert.equal(midnight["--dm-bevel"], "0.12");
  const vintage = lookVars(withPreset(DEFAULT_LOOK, "vintage"));
  assert.equal(vintage["--dm-line"], "rgba(0,0,0,0.90)");
  assert.equal(vintage["--dm-bevel"], "0.4");
});

test("the pattern direction picks how tiles turn the texture; wood only turns over", () => {
  const classic = withPreset(DEFAULT_LOOK, "classic");
  const turn = (look: Look): string => {
    const vars = lookVars(look);
    return `${vars["--dm-flip"]}${vars["--dm-spin"]}`;
  };
  assert.equal(turn(withPattern(classic, "same")), "00");
  assert.equal(turn(withPattern(classic, "flip")), "10");
  assert.equal(turn(withPattern(classic, "random")), "01");
  const wood = withFace(DEFAULT_LOOK, "wood");
  assert.equal(turn(withPattern(wood, "random")), "10");
  assert.equal(turn(withPattern(wood, "same")), "00");
});

test("the look kept as text comes back the same", () => {
  const looks: Look[] = [
    DEFAULT_LOOK,
    withPattern(withPreset(DEFAULT_LOOK, "neon"), "flip"),
    withSwatch(withMode(withFace(DEFAULT_LOOK, "marble"), "unique", 2), 2, "#ff4fd8").look,
  ];
  for (const look of looks) assert.deepEqual(lookFrom(lookText(look)), look);
});

test("anything kept that is bad reads as Original", () => {
  const good = JSON.parse(lookText(withPreset(DEFAULT_LOOK, "classic"))) as Record<string, unknown>;
  const custom = good["custom"] as Record<string, unknown>;
  const bad = [
    "",
    "not json",
    "null",
    "42",
    "[]",
    JSON.stringify({ ...good, preset: "rainbow" }),
    JSON.stringify({ ...good, pattern: "sideways" }),
    JSON.stringify({ ...good, custom: null }),
    JSON.stringify({ ...good, custom: { ...custom, face: "original" } }),
    JSON.stringify({ ...good, custom: { ...custom, mode: "two" } }),
    JSON.stringify({ ...good, custom: { ...custom, one: "red" } }),
    JSON.stringify({ ...good, custom: { ...custom, each: ["#000000"] } }),
    JSON.stringify({ ...good, custom: { ...custom, each: Array(8).fill("url(x)") } }),
  ];
  for (const text of bad) assert.deepEqual(lookFrom(text), DEFAULT_LOOK, text);
  assert.equal(lookFrom(JSON.stringify(good)).preset, "classic");
});

test("Custom: one colour paints every number; changing a Custom control switches to Custom", () => {
  const one = withMode(DEFAULT_LOOK, "one", 3);
  assert.equal(one.preset, "custom");
  assert.equal(one.custom.one, DEFAULT_LOOK.custom.each[3]);
  const red = withSwatch(one, 3, "#d62828");
  assert.equal(red.selected, 3);
  assert.deepEqual(new Set(dots(red.look)), new Set(["#d62828"]));
  assert.equal(withFace(withPreset(DEFAULT_LOOK, "neon"), "navy").preset, "custom");
  assert.equal(FACES.navy.light, true);
});

test("Custom: a colour each moves on to the next number; All different swaps a colour another number had", () => {
  const each = withMode(DEFAULT_LOOK, "each", 1);
  const picked = withSwatch(each, 1, "#d62828");
  assert.equal(picked.selected, 2);
  assert.equal(picked.look.custom.each[1], "#d62828");
  assert.equal(withSwatch(each, 6, "#d62828").selected, 7);
  assert.equal(withSwatch(each, 7, "#d62828").selected, 7, "the last number stays selected");
  const unique = withMode(DEFAULT_LOOK, "unique", 1);
  const before = unique.custom.each;
  const swapped = withSwatch(unique, 1, before[2] ?? "").look.custom.each;
  assert.equal(swapped[1], before[2]);
  assert.equal(swapped[2], before[1]);
  assert.equal(ownerOf(unique.custom, 1, before[2] ?? ""), 2);
  assert.equal(ownerOf(each.custom, 1, before[2] ?? ""), null);
});

test("All different leaves no two numbers the same colour", () => {
  const out = makeUnique(["#141416", "#d62828", "#d62828", "#d62828", "#1d4ed8", "#1d4ed8", "#d62828", "#141416"]);
  assert.equal(new Set(out.slice(1, 8)).size, 7);
  assert.equal(out[1], "#d62828");
});

test("Surprise me picks a face and colours that show on it, all different unless repeats are allowed", () => {
  let n = 0;
  const random = (): number => {
    n = (n * 9301 + 49297) % 233280;
    return n / 233280;
  };
  for (let i = 0; i < 40; i += 1) {
    const look = surprise(withMode(DEFAULT_LOOK, "one", 1), random);
    assert.equal(look.preset, "custom");
    assert.equal(look.custom.mode, "unique");
    const colours = look.custom.each.slice(1, 8);
    assert.equal(new Set(colours).size, 7);
    for (const c of colours) assert.ok(SWATCHES.includes(c), c);
    if (FACES[look.custom.face].light) assert.ok(!colours.includes("#141416"));
    else assert.ok(!colours.includes("#f4f1ea"));
  }
});

test("a number on a swatch is black on light colours and white on dark ones", () => {
  assert.equal(inkOn("#f4f1ea"), "#000");
  assert.equal(inkOn("#39ff88"), "#000");
  assert.equal(inkOn("#141416"), "#fff");
  assert.equal(inkOn("#1d4ed8"), "#fff");
});

test("every style colours the sevens too, from John's eighth dot colour; the picker offers 1 to 7", () => {
  assert.equal(lookVars(withPreset(DEFAULT_LOOK, "classic"))["--dm-p7"], "#3b82f6");
  assert.equal(lookVars(withPreset(DEFAULT_LOOK, "neon"))["--dm-p7"], "#4d7cff");
  assert.equal(lookVars(withPreset(DEFAULT_LOOK, "tournament"))["--dm-p7"], "#141416");
  assert.equal(lookVars(DEFAULT_LOOK)["--dm-p7"], "rgba(59,130,246,.98)");
  const one = withMode(withPreset(DEFAULT_LOOK, "custom"), "one", 1);
  assert.equal(lookVars(withSwatch(one, 1, "#d62828").look)["--dm-p7"], "#d62828");
  assert.deepEqual([...PICKED_PIPS], [1, 2, 3, 4, 5, 6, 7]);
});
