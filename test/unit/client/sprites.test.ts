// The sprites through real games: all 28 tiles are always on the table under keys that never repeat, your tiles keep
// the places they were dealt to, a played tile keeps its key from your hand, the tiles you can't play are dimmed, each
// seat sits where turn order puts it, the history holds the tricks, and only a laid-down hand glows.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Seat } from "../../../src/engine/seats.ts";
import { seatsOf } from "../../../src/engine/seats.ts";
import { SEATS, partnerOf, seatAfter } from "../../../src/engine/t42/table.ts";
import { TN51 } from "../../../src/engine/tn51/ruleset.ts";
import { view } from "../../../src/engine/t42/view.ts";
import type { Sprite } from "../../../src/client/ui/sprites.ts";
import { atPlace, TILE_H, TILE_W, tileInRow } from "../../../src/client/ui/layout/frame.ts";
import { placeOf, sprites } from "../../../src/client/ui/sprites.ts";
import type { Table } from "../../../src/client/ui/table.ts";
import { fromView, step } from "../../../src/client/ui/table.ts";
import { assertNoOverlaps, footprint, inside } from "./boxes.ts";
import type { Move } from "./games.ts";
import { GAMES, opening, randomGame } from "./games.ts";
import { PHONE as G, SIX_SEAT_PHONE } from "./phone.ts";

function each(check: (before: Table, after: Table, label: string) => void): void {
  for (let n = 1; n <= GAMES; n += 1) {
    for (const move of randomGame(n)) {
      for (const seat of SEATS) {
        const label = `game ${n}, seat ${seat}, ${move.after.phase}`;
        check(fromView(view(move.before, seat)), fromView(view(move.after, seat)), label);
      }
    }
  }
}

function byKey(list: readonly Sprite[]): Map<string, Sprite> {
  return new Map(list.map((s) => [s.key, s]));
}

test("all 28 tiles are on the table, each under its own key", () => {
  each((_, table, label) => {
    const keys = sprites(table, G).map((s) => s.key);
    assert.equal(keys.length, 28, label);
    assert.equal(new Set(keys).size, 28, label);
  });
});

test("your tiles stay put while the hand is played; they move only to sort when trump is named (R-054), or when a lay-down claims them (John)", () => {
  each((before, after, label) => {
    if (before.handNo !== after.handNo || before.hand.length === 0) return;
    if (before.contract === null && after.contract !== null) return;
    const was = byKey(sprites(before, G));
    for (const s of sprites(after, G)) {
      const old = was.get(s.key);
      if (old === undefined || s.face === null || !after.hand.includes(s.face) || s.claimed === true) continue;
      assert.deepEqual([s.x, s.y], [old.x, old.y], `${label}: ${s.key} moved`);
    }
  });
});

test("a played tile keeps its key, and says which seat it came from", () => {
  each((before, after, label) => {
    const was = byKey(sprites(before, G));
    const now = byKey(sprites(after, G));
    for (const { seat, tile } of after.trick) {
      const sprite = now.get(tile);
      assert.equal(sprite?.face, tile, label);
      assert.equal(sprite?.from, seat, label);
      if (seat === after.seat && before.hand.includes(tile))
        assert.ok(was.has(tile), `${label}: ${tile} was not keyed`);
    }
  });
});

test("only your tiles you can't play now are dimmed, and only when you have a play", () => {
  each((_, table, label) => {
    const playable = new Set(table.legal.flatMap((a) => (a.type === "play" ? [a.tile] : [])));
    for (const s of sprites(table, G)) {
      const yours = s.face !== null && table.hand.includes(s.face);
      assert.equal(s.dim, yours && playable.size > 0 && !playable.has(s.face), `${label}: ${s.key}`);
    }
  });
});

test("tiles not yet seen are face down, and other seats' tiles are only face up once shown or played", () => {
  each((_, table, label) => {
    const seen = new Set([
      ...table.hand,
      ...table.trick.map((p) => p.tile),
      ...table.tricks.flatMap((t) => t.plays.map((p) => p.tile)),
      ...table.shown.flatMap((s) => s ?? []),
    ]);
    for (const s of sprites(table, G)) {
      if (s.face === null) assert.match(s.key, /^h[0-3]-\d$/, label);
      else assert.ok(seen.has(s.face), `${label}: ${s.face} is face up`);
    }
  });
});

/** Which side of the LEAD box a seat's tiles are on, from turn order alone: you below, the next seat left. */
function sideOf(seat: Seat, me: Seat): "below" | "left" | "above" | "right" {
  if (seat === me) return "below";
  if (seat === seatAfter(me)) return "left";
  return seat === partnerOf(me) ? "above" : "right";
}

test("play goes round clockwise on screen: the next seat on your left, your partner across, the last on your right", () => {
  each((_, table, label) => {
    const { lead } = G;
    const taken = new Set<string>(table.tricks.flatMap((t) => t.plays.map((p) => p.tile)));
    for (const s of sprites(table, G)) {
      if (taken.has(s.key)) continue;
      const seat = s.from ?? Number(s.key.slice(1, 2));
      const side = sideOf(seat as Seat, table.seat);
      const ok = {
        below: s.y > lead.y + lead.h,
        left: s.x < lead.x,
        above: s.y < lead.y,
        right: s.x > lead.x + lead.w,
      }[side];
      assert.ok(ok, `${label}: ${s.key} of seat ${seat} is not ${side} the lead`);
    }
  });
});

test("the trick history holds the tricks taken, each tile in the box and none on another", () => {
  each((_, table, label) => {
    const taken = new Set<string>(table.tricks.flatMap((t) => t.plays.map((p) => p.tile)));
    const boxes = sprites(table, G)
      .filter((s) => taken.has(s.key))
      .map(footprint);
    assert.equal(boxes.length, taken.size, label);
    for (const b of boxes) assert.ok(inside(b, G.history.box), `${label}: a tile is out of the history`);
    assertNoOverlaps(boxes, label);
  });
});

/** One seat through one move's events: after each, the glowing tiles are exactly the hand laid down, if any. */
function assertGlow(move: Move, seat: Seat, label: string): void {
  let table: Table = fromView(view(move.before, seat));
  let laid: { readonly seat: Seat; readonly hand: readonly string[] } | null = null;
  for (const event of move.events) {
    table = step(table, event);
    if (event.type === "laidDown") laid = event;
    const glowing = sprites(table, G).filter((s) => s.glow);
    const where = `${label}, after ${event.type}`;
    assert.deepEqual(glowing.map((s) => s.key).sort(), [...(laid?.hand ?? [])].sort(), where);
    for (const s of glowing) assert.equal(s.from, laid?.seat, where);
  }
}

test("a hand laid down glows while it is shown, through its hand end; nothing else ever glows", () => {
  for (let n = 1; n <= GAMES; n += 1) {
    for (const move of randomGame(n)) {
      for (const seat of SEATS) assertGlow(move, seat, `game ${n}, seat ${seat}`);
    }
  }
});

test("Tennessee 51: each of the six seats sits as many places to your left as it is seats on, with its six tiles", () => {
  const seats = seatsOf(TN51.seatRing);
  const { state } = opening(1, TN51);
  for (const me of seats) {
    const table = fromView(view(state, me));
    assert.deepEqual(
      seats.map((seat) => placeOf(seat, table)),
      seats.map((seat) => (seat - me + 6) % 6),
      `seat ${me}`,
    );
    const list = sprites(table, SIX_SEAT_PHONE);
    assert.equal(list.length, 36, `seat ${me}: every tile of the double-seven set`);
    for (const seat of seats) {
      if (seat === me) {
        assert.equal(list.filter((s) => s.from === me).length, 6, `seat ${me}: your hand`);
        continue;
      }
      const hidden = list.filter((s) => s.key.startsWith(`h${seat}-`));
      assert.equal(hidden.length, 6, `seat ${me}: seat ${seat}'s hand`);
      const first = tileInRow(atPlace(SIX_SEAT_PHONE.rows, (seat - me + 6) % 6), 0, 6);
      assert.deepEqual([hidden[0]?.x, hidden[0]?.y], [first.x, first.y], `seat ${me}: seat ${seat} at its place`);
    }
  }
});

test("a lay-down's claimed tiles grow together and stay whole on the screen (John)", () => {
  let seen = 0;
  each((_, table, label) => {
    for (const s of sprites(table, G).filter((t) => t.claimed === true)) {
      seen += 1;
      const flat = Math.abs(s.rot % 180) === 90;
      const [w, h] = flat ? [TILE_H * s.scale, TILE_W * s.scale] : [TILE_W * s.scale, TILE_H * s.scale];
      const { x, y, w: aw } = G.table;
      const hand = atPlace(G.rows, 0);
      const ah = Math.max(G.table.h, hand.y + (TILE_H * hand.scale) / 2 - y);
      assert.ok(s.x - w / 2 >= x - 0.01 && s.x + w / 2 <= x + aw + 0.01, `${label}: ${s.key} off the felt's side`);
      assert.ok(
        s.y - h / 2 >= y - 0.01 && s.y + h / 2 <= y + ah + 0.01,
        `${label}: ${s.key} off the felt's top or your hand's bottom`,
      );
      assert.ok(s.scale >= atPlace(G.rows, 0).scale, `${label}: ${s.key} grown at least to your hand's size`);
    }
  });
  assert.ok(seen > 0, "the games played lay some hand down");
});
