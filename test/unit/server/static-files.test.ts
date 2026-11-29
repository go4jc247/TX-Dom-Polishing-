import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { assetFor, etagOf } from "../../../src/server/static-files.ts";

const ROOT = resolve("dist-test-root");

test("the root serves the page, checked on every load", () => {
  assert.deepEqual(assetFor(ROOT, "/"), {
    file: join(ROOT, "index.html"),
    type: "text/html; charset=utf-8",
    cache: "no-cache",
  });
});

test("a query string is ignored", () => {
  assert.equal(assetFor(ROOT, "/app.js?v=3")?.file, join(ROOT, "app.js"));
});

test("hashed bundles are cached for good; other files are not", () => {
  assert.equal(assetFor(ROOT, "/assets/main-AB23CD45.js")?.cache, "public, max-age=31536000, immutable");
  assert.equal(assetFor(ROOT, "/assets/table-QRST2345.css")?.cache, "public, max-age=31536000, immutable");
  for (const path of ["/assets/wood-AB23CD45.jpg", "/assets/play-AB23CD45.mp3", "/assets/logo-AB23CD45.png"]) {
    assert.equal(assetFor(ROOT, path)?.cache, "public, max-age=31536000, immutable", path);
  }
  for (const path of ["/sw.js", "/assets/main-ab23cd45.js", "/assets/main-AB12CD34.js", "/main-AB23CD45.js"]) {
    assert.equal(assetFor(ROOT, path)?.cache, "no-cache", path);
  }
  assert.equal(assetFor(ROOT, "/my-settings.json")?.cache, "no-cache");
  assert.equal(assetFor(ROOT, "/manifest.webmanifest")?.type, "application/manifest+json");
});

test("a file's tag changes with its size or its modified time", () => {
  const tag = etagOf({ size: 100, mtimeMs: 5_000.7 });
  assert.equal(tag, etagOf({ size: 100, mtimeMs: 5_000.2 }));
  assert.notEqual(tag, etagOf({ size: 101, mtimeMs: 5_000 }));
  assert.notEqual(tag, etagOf({ size: 100, mtimeMs: 5_001 }));
});

test("paths that reach outside the folder are refused", () => {
  for (const path of [
    "/../secret.json",
    "/a/../../secret.json",
    "/%2e%2e/secret.json",
    "/..%2fsecret.json",
    "/..%5csecret.json",
  ]) {
    assert.equal(assetFor(ROOT, path), null, path);
  }
});

test("hidden files, NUL bytes, bad escapes, unknown types and odd paths are refused", () => {
  for (const path of [
    "/.env",
    "/a/.git/config.json",
    "/x%00.js",
    "/%E0%A4%A.js",
    "/notes.txt",
    "/server.ts",
    "app.js",
    "",
  ]) {
    assert.equal(assetFor(ROOT, path), null, path);
  }
});
