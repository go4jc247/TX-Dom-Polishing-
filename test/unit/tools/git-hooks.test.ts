import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { GitState } from "../../../tools/git-hooks.ts";
import { HOOKS_PATH, hookAction } from "../../../tools/git-hooks.ts";

const fresh: GitState = { prefix: "", hooksPath: null, ownPreCommit: false };

test("a fresh checkout of the project gets the hooks", () => {
  assert.deepEqual(hookAction(fresh), { kind: "install" });
});

test("outside git, or inside another repository, nothing is done", () => {
  assert.deepEqual(hookAction({ ...fresh, prefix: null }), { kind: "nothing" });
  assert.deepEqual(hookAction({ ...fresh, prefix: "games/tx-dom/" }), { kind: "nothing" });
});

test("a checkout that already uses the hooks is left as it is", () => {
  assert.deepEqual(hookAction({ ...fresh, hooksPath: HOOKS_PATH }), { kind: "nothing" });
});

test("hooks the checkout has of its own are left alone, with a note on adding the check", () => {
  for (const git of [
    { ...fresh, hooksPath: ".husky" },
    { ...fresh, ownPreCommit: true },
  ]) {
    const action = hookAction(git);
    assert.equal(action.kind, "leave");
    assert.match(action.kind === "leave" ? action.note : "", /\.githooks\/pre-commit/);
  }
});

test("the pre-commit hook runs the whole check", () => {
  const hook = readFileSync(new URL(`../../../${HOOKS_PATH}/pre-commit`, import.meta.url), "utf8");
  assert.match(hook, /^#!\/bin\/sh\n/);
  assert.match(hook, /^exec npm run check$/m);
});
