// The domino markup: the right pips at each end in each number's colour, a white face for trump, faded marks for a
// tile you can't play, and a back with no pips.

import assert from "node:assert/strict";
import { test } from "node:test";
import { DOUBLE_SIX, high, low } from "../../../src/engine/tiles.ts";
import { back, face } from "../../../src/client/ui/domino.ts";

const PLAIN = { trump: false, dim: false };

function pips(markup: string): { readonly cy: number; readonly fill: string }[] {
  return [...markup.matchAll(/<circle class="pip" cx="[\d.]+" cy="([\d.]+)" r="[\d.]+" fill="([^"]+)"/g)].map((m) => ({
    cy: Number(m[1]),
    fill: m[2] ?? "",
  }));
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
});

test("trump is white, a tile you can't play has faded marks, and the back has no pips", () => {
  assert.match(face("64", { trump: true, dim: false }), /fill="#fff" stroke="#e8e8e8"/);
  assert.doesNotMatch(face("64", PLAIN), /opacity="0?\.35"/);
  assert.match(face("64", { trump: false, dim: true }), /<g opacity="0?\.35">/);
  assert.equal(pips(back()).length, 0);
});
