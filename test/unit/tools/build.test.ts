import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { assetsOf, versionOf } from "../../../src/client/web/offline.ts";
import type { Built } from "../../../tools/build.ts";
import { buildClient } from "../../../tools/build.ts";

let out = "";
let built: Built;

before(async () => {
  out = mkdtempSync(join(tmpdir(), "tx42-build-"));
  // A bundle from an earlier build, which a page saved on a phone may still refer to.
  mkdirSync(join(out, "assets"));
  writeFileSync(join(out, "assets/old-AAAA1111.png"), "old");
  built = await buildClient(out);
});

after(() => rmSync(out, { recursive: true, force: true }));

test("the page has its script, styles and version inline, with no marks left", () => {
  const html = readFileSync(join(out, "index.html"), "utf8");
  assert.equal(html.includes("{{"), false);
  assert.equal(versionOf(html), built.version);
  // The version number people read: 15.N in a full clone, empty where git can't count the changes (a shallow one).
  assert.match(html, /<meta name="tx42-label" content="(15\.\d+)?" \/>/);
  assert.match(html, /<style>.+<\/style>/s);
  assert.match(html, /<script>.+<\/script>\s*<\/body>/s);
});

test("the worker, manifest and icons are written at their fixed addresses", () => {
  for (const path of [
    "sw.js",
    "manifest.json",
    "icons/icon-192.png",
    "icons/icon-512.png",
    "icons/apple-touch-icon.png",
  ]) {
    assert.ok(existsSync(join(out, path)), path);
    assert.ok(built.files.includes(path), path);
  }
  assert.deepEqual(
    readdirSync(out, { recursive: true, encoding: "utf8" }).filter((name: string) => name.endsWith(".tmp")),
    [],
  );
});

test("every bundle the page refers to was written", () => {
  for (const path of assetsOf(readFileSync(join(out, "index.html"), "utf8"))) {
    assert.ok(existsSync(join(out, path)), path);
  }
});

test("bundles from earlier builds are kept", () => {
  assert.equal(readFileSync(join(out, "assets/old-AAAA1111.png"), "utf8"), "old");
});

test("building again gives the same version", async () => {
  assert.equal((await buildClient(out)).version, built.version);
});
