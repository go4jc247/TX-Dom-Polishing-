// Which banner a state shows: a problem's card first, then the replaced card, and "Reconnecting…" only for a seat in an online
// game whose link is down and whose seat was not taken back elsewhere.

import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import type { Link, Problem, Seating } from "../../../src/client/state/state.ts";

// banners.ts imports its stylesheet for the bundler; node has no loader for it, so it loads as an empty module.
const EMPTY = { format: "module", source: "", shortCircuit: true } as const;
const load = <R>(url: string, _context: unknown, next: (url: string) => R): R | typeof EMPTY =>
  url.endsWith(".css") ? EMPTY : next(url);
registerHooks({ load });
const { showing } = await import("../../../src/client/screens/banners.ts");

const PROBLEM: Problem = { reason: "lost", message: "Try again." };
const LINKS: readonly Link[] = ["online", "connecting"];
const SEAT: Seating = { code: "ABCDE", token: "t", seat: 0 };

test("a problem shows its card, ahead of the replaced card", () => {
  for (const replaced of [false, true]) {
    assert.equal(showing({ link: "online", problem: PROBLEM, replaced, seating: SEAT }, true).card, "problem");
  }
});

test("a replaced seat shows its card once no problem is waiting", () => {
  assert.equal(showing({ link: "online", problem: null, replaced: true, seating: SEAT }, true).card, "replaced");
  assert.equal(showing({ link: "online", problem: null, replaced: false, seating: SEAT }, true).card, null);
});

test("the pill shows only for a seat in an online game with the link down and the seat still here", () => {
  for (const link of LINKS) {
    for (const online of [false, true]) {
      for (const replaced of [false, true]) {
        for (const seating of [null, SEAT]) {
          const expected = online && seating !== null && link !== "online" && !replaced;
          assert.equal(
            showing({ link, problem: null, replaced, seating }, online).pill,
            expected,
            `${link} ${online} ${replaced} ${seating !== null}`,
          );
        }
      }
    }
  }
});
