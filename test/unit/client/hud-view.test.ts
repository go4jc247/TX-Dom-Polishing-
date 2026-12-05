// The trump marker and the LEAD box (R-048): a suit is drawn as one end of a tile in the look the player picked, read
// from the same CSS properties as every tile, so a look set on the page shows on the markers too, even mid-game.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Pip } from "../../../src/engine/tiles.ts";
import { markMarkup, trumpCaption } from "../../../src/client/screens/hud-view.ts";
import { dominoDefs, face, LOOK_VARS } from "../../../src/client/ui/domino.ts";

const SUITS: readonly Pip[] = [0, 1, 2, 3, 4, 5, 6, 7];

/** Every look property the markup reads, with its fallback. */
function lookReads(markup: string): Map<string, string> {
  const reads = [...markup.matchAll(/var\((--dm-[\w-]+),(rgba?\([^)]*\)|[^)]*)\)/g)];
  return new Map(reads.map((m) => [m[1] ?? "", m[2] ?? ""]));
}

test("a suit's marker is drawn in the player's look, from the same properties as a tile", () => {
  const tileReads = lookReads(face("64", { trump: false, dim: false }));
  for (const n of SUITS) {
    const reads = lookReads(markMarkup({ kind: "pip", pip: n }));
    // An end has no centre line, and each suit reads only its own pip colour.
    for (const name of tileReads.keys()) {
      if (name.startsWith("--dm-p") || name === "--dm-line") continue;
      assert.ok(reads.has(name), `suit ${n} reads ${name}`);
    }
    for (const [name, fallback] of reads) assert.equal(fallback, LOOK_VARS[name], `${n} ${name}`);
  }
});

test("a suit's marker has its number of pips, each in that number's colour from the look", () => {
  for (const n of SUITS) {
    const markup = markMarkup({ kind: "pip", pip: n });
    const fills = [...markup.matchAll(/<circle class="pip" [^>]*style="fill:([^"]+)"/g)].map((m) => m[1]);
    assert.equal(fills.length, n, String(n));
    for (const fill of fills) assert.equal(fill, `var(--dm-p${n},${LOOK_VARS[`--dm-p${n}`] ?? ""})`);
    assert.match(markup, /^<svg [^>]*><rect [^>]*style="fill:var\(--dm-face,/, `${n} lies on the look's face`);
  }
});

test("a suit's marker clips its texture to its square, which the shared definitions hold", () => {
  const markup = markMarkup({ kind: "pip", pip: 4 });
  const clip = markup.match(/clip-path="url\(#([\w-]+)\)"/)?.[1] ?? "";
  assert.notEqual(clip, "");
  assert.match(dominoDefs({}), new RegExp(`<clipPath id="${clip}">`));
});

test("a suit's marker is a square: the face's outline is as high as it is wide", () => {
  const markup = markMarkup({ kind: "pip", pip: 3 });
  const viewBox = markup.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  assert.equal(viewBox?.[1], viewBox?.[2]);
});

test("a letter marker keeps its letter on its colour", () => {
  assert.equal(markMarkup({ kind: "doubles" }), `<span class="letter doubles">D</span>`);
  assert.equal(markMarkup({ kind: "noTrump" }), `<span class="letter noTrump">NT</span>`);
  // A Nello is called Low at the table (R-065), both ways it is played.
  assert.equal(markMarkup({ kind: "nello" }), `<span class="letter nello">Low</span>`);
  assert.equal(markMarkup({ kind: "nelloDoubles" }), `<span class="letter nelloDoubles">Low</span>`);
});

test("the trump marker's caption says TRUMP, or in a Low hand which way doubles go (R-065)", () => {
  assert.equal(trumpCaption({ kind: "pip", pip: 5 }), "TRUMP");
  assert.equal(trumpCaption({ kind: "doubles" }), "TRUMP");
  assert.equal(trumpCaption({ kind: "nello" }), "Regular");
  assert.equal(trumpCaption({ kind: "nelloDoubles" }), "Doubles catch doubles");
});
