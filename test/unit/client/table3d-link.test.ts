// The 3D table's link from Texas 42 (R-200): the 3D choice kept on the device, the "New" tag until it is first chosen,
// and the game kept for the 3D page.

import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import {
  keepLaunch,
  LAUNCH_KEY,
  seen3d,
  set3d,
  table3dHref,
  wants3d,
} from "../../../src/client/screens/table3d-link.ts";
import { MapStorage } from "./fakes.ts";

test("3D is off and new until it is chosen, and only Texas 42 opens the 3D table", () => {
  const storage = new MapStorage();
  assert.equal(wants3d(storage, "t42"), false);
  assert.equal(seen3d(storage), false);
  set3d(storage, true);
  assert.equal(wants3d(storage, "t42"), true);
  assert.equal(wants3d(storage, "tn51"), false);
  assert.equal(wants3d(storage, "moon"), false);
  set3d(storage, false);
  assert.equal(wants3d(storage, "t42"), false);
  assert.equal(seen3d(storage), true, "choosing 3D once takes the New tag away for good");
});

test("the game kept for the 3D page carries the rules, each bot by seat and the time", () => {
  const storage = new MapStorage();
  const rules = { ...DEFAULT_OPTIONS, marksToWin: 3 };
  keepLaunch(storage, rules, [null, "the-professor", "mae", "the-professor"], 1234);
  const kept: unknown = JSON.parse(storage.getItem(LAUNCH_KEY) ?? "null");
  assert.deepEqual(kept, { rules, bots: { 1: "the-professor", 2: "mae", 3: "the-professor" }, at: 1234 });
});

test("the 3D page's address carries the version", () => {
  assert.equal(table3dHref("15.157"), "table-3d.html?v=15.157");
});
