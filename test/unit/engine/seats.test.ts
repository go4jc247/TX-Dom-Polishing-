import { test } from "node:test";
import assert from "node:assert/strict";
import type { SeatRing } from "../../../src/engine/seats.ts";
import { atSeat, isSeat, isSeatAt, nextSeat, seatAt, seatsOf, teamOf } from "../../../src/engine/seats.ts";
import { partnerOf, SEATS, seatAfter, T42_SEAT_RING } from "../../../src/engine/t42/table.ts";

const SIX: SeatRing = { seats: 6, sideOf: teamOf };
const THREE: SeatRing = { seats: 3, sideOf: (seat) => seat };

test("a table has its own seats, numbered round from 0", () => {
  assert.deepEqual(seatsOf(SIX), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(seatsOf(THREE), [0, 1, 2]);
  assert.equal(seatAt(SIX, 7), 1);
  assert.equal(seatAt(THREE, -1), 2);
  assert.ok(isSeat(5) && !isSeat(6) && !isSeat("1"));
  assert.ok(isSeatAt(THREE, 2) && !isSeatAt(THREE, 3));
});

test("the next seat goes to the left round the table, passing over every seat sitting out", () => {
  assert.equal(nextSeat(SIX, 5), 0);
  assert.equal(nextSeat(THREE, 2), 0);
  assert.equal(nextSeat(SIX, 1, [2, 4]), 3);
  assert.equal(nextSeat(SIX, 3, [2, 4, 5]), 0, "three seats out of a Tennessee 51 Nello");
});

test("sides: alternate seats are a team, or each seat plays for itself", () => {
  assert.deepEqual(seatsOf(SIX).map(SIX.sideOf), [0, 1, 0, 1, 0, 1]);
  assert.deepEqual(seatsOf(THREE).map(THREE.sideOf), [0, 1, 2]);
});

test("a seat's value is there for every seat at the table; a seat beyond it is a bug", () => {
  assert.equal(atSeat(["a", "b", "c"], 2), "c");
  assert.throws(() => atSeat(["a", "b", "c"], 3), RangeError);
});

test("Texas 42 sits four, partners opposite, exactly as before", () => {
  assert.equal(T42_SEAT_RING.seats, 4);
  assert.deepEqual(SEATS, [0, 1, 2, 3]);
  assert.deepEqual(SEATS.map(T42_SEAT_RING.sideOf), [0, 1, 0, 1]);
  assert.deepEqual(SEATS.map(partnerOf), [2, 3, 0, 1]);
  assert.equal(seatAfter(3), 0);
  assert.equal(seatAfter(1, [2]), 3, "the Nello partner is passed over");
});
