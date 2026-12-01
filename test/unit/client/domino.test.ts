// The domino markup: the right pips at each end in each number's colour, the trump face for trump, faded marks for a
// tile you can't play, and a back with no pips. Every colour a look can change is read from a CSS property whose
// fallback is the Original value, so a tile with no look set is drawn exactly as before the picker (F5).

import assert from "node:assert/strict";
import { test } from "node:test";
import { DOUBLE_SEVEN, DOUBLE_SIX, high, low } from "../../../src/engine/tiles.ts";
import { back, face, LOOK_VARS, suitSquare, textureCut } from "../../../src/client/ui/domino.ts";

const PLAIN = { trump: false, dim: false };

function pips(markup: string): { readonly cx: number; readonly cy: number; readonly fill: string }[] {
  return [...markup.matchAll(/<circle class="pip" cx="([\d.]+)" cy="([\d.]+)" r="[\d.]+" style="fill:([^"]+)"/g)].map(
    (m) => ({ cx: Number(m[1]), cy: Number(m[2]), fill: m[3] ?? "" }),
  );
}

test("each end has its number of pips, all in that number's colour, the high end on top", () => {
  for (const t of DOUBLE_SIX) {
    const all = pips(face(t, PLAIN));
    const top = all.filter((p) => p.cy < 56);
    const bottom = all.filter((p) => p.cy > 56);
    assert.equal(top.length, high(t), t);
    assert.equal(bottom.length, low(t), t);
    assert.equal(new Set(top.map((p) => p.fill)).size <= 1, true, t);
    assert.equal(new Set(bottom.map((p) => p.fill)).size <= 1, true, t);
  }
  const [six] = pips(face("60", PLAIN));
  const [one] = pips(face("61", PLAIN)).filter((p) => p.cy > 56);
  assert.notEqual(six?.fill, one?.fill);
  assert.equal(six?.fill, "var(--dm-p6,rgba(167,110,52,.98))");
});

test("trump is marked with the trump face and a gold edge, a tile you can't play has faded marks, and the back has no pips", () => {
  const trump = face("64", { trump: true, dim: false });
  assert.match(trump, /<rect class="dmTrump" [^>]*style="fill:var\(--dm-hi,#fff\)"/);
  assert.match(trump, /<rect class="dmTrump" [^>]*fill="none" stroke="#e2ad2b"/);
  assert.doesNotMatch(face("64", PLAIN), /dmTrump/, "a tile that isn't trump has no trump parts to hide or show");
  assert.doesNotMatch(face("64", PLAIN), /opacity="0?\.35"/);
  assert.match(face("64", { trump: false, dim: true }), /<g opacity="0?\.35">/);
  assert.equal(pips(back()).length, 0);
});

test("the Original values are the tiles as measured before the picker, with no texture or glow (F5)", () => {
  const measured = ["rgba(245,236,221,.96)", "#d7d7d7", "#fff", "rgb(232,222,205)", "rgb(224,224,224)"];
  const names = ["--dm-face", "--dm-edge", "--dm-hi", "--dm-back", "--dm-back-edge"];
  assert.deepEqual(
    names.map((name) => LOOK_VARS[name]),
    measured,
  );
  assert.equal(LOOK_VARS["--dm-line"], "rgba(0,0,0,.9)");
  assert.equal(LOOK_VARS["--dm-bevel"], ".4");
  assert.equal(`${LOOK_VARS["--dm-tex-on"]} ${LOOK_VARS["--dm-glow"]}`, "0 none");
  assert.equal(`${LOOK_VARS["--dm-flip"]}${LOOK_VARS["--dm-spin"]}`, "00");
});

test("a suit's square (trump choice, TRUMP marker, LEAD box) reads its pips' colour as a tile does, in the look", () => {
  for (const n of [1, 2, 3, 4, 5, 6, 7] as const) {
    const square = suitSquare(n).match(/<circle class="pip" [^>]*style="fill:([^"]+)"/)?.[1];
    const [tilePip] = pips(face(`${n}0`, PLAIN));
    assert.equal(square, tilePip?.fill, String(n));
  }
});

test("every look property a tile reads falls back to its Original value", () => {
  const markup = face("64", PLAIN) + face("64", { trump: true, dim: false }) + face("21", PLAIN) + back();
  const read = [...markup.matchAll(/var\((--dm-[\w-]+),(rgba?\([^)]*\)|[^)]*)\)/g)].map((m) => [m[1], m[2]] as const);
  assert.ok(read.length > 0);
  for (const [name, fallback] of read) assert.equal(fallback, LOOK_VARS[name ?? ""], name);
  const names = new Set(read.map(([name]) => name));
  for (const name of ["--dm-face", "--dm-hi", "--dm-back", "--dm-line", "--dm-tex", "--dm-glow", "--dm-p4"]) {
    assert.ok(names.has(name), name);
  }
});

test("each tile shows its own part of a texture, inside the texture, turned its own way", () => {
  const cuts = DOUBLE_SIX.map(textureCut);
  assert.ok(new Set(cuts.map((c) => `${c.x},${c.y}`)).size > 20);
  for (const c of cuts) {
    assert.ok(c.x >= 0 && c.y >= 0 && c.x <= 24.2 && c.y <= 24.2, JSON.stringify(c));
    assert.ok(c.flip === 0 || c.flip === 180);
    assert.ok(c.spin >= 0 && c.spin < 360);
  }
  assert.ok(cuts.some((c) => c.flip === 180) && cuts.some((c) => c.flip === 0));
});

test("a seven is John's face: the six with one more in the middle, in his bright blue", () => {
  const blue = "rgba(59,130,246,.98)";
  for (const t of DOUBLE_SEVEN.filter((tile) => high(tile) === 7)) {
    const all = pips(face(t, PLAIN));
    const top = all.filter((p) => p.cy < 56);
    assert.equal(top.length, 7, t);
    assert.equal(all.filter((p) => p.cy > 56).length, low(t), t);
    assert.ok(
      top.every((p) => p.fill === `var(--dm-p7,${blue})`),
      t,
    );
  }
  // Steps of 0.27 tile widths from the half's centre (28, 28): both side columns of three, and the middle.
  const step = 0.27 * 56;
  const at = pips(face("70", PLAIN)).map((p) => [Math.round((p.cx - 28) / step), Math.round((p.cy - 28) / step)]);
  const john = [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [0, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ];
  assert.deepEqual(at.map(String).sort(), john.map(String).sort());
  assert.equal(LOOK_VARS["--dm-p7"], blue);
  const square = suitSquare(7);
  assert.equal(square.match(/<circle class="pip" /g)?.length, 7);
  assert.ok(square.includes(`fill:var(--dm-p7,${blue})`));
});
