// Who the player on this device is (R-086): a hidden ten-letter tag made once and kept, which a name change never
// touches, taken back from a spare only where the device has none; and the device in a line.

import assert from "node:assert/strict";
import test from "node:test";
import { deviceLine, isTag, makeTag, PlayerIdentity } from "../../../src/client/net/player-who.ts";
import { MapStorage } from "./fakes.ts";

const bytes = (n: number): Uint8Array => Uint8Array.from({ length: n }, (_, i) => i * 7 + 1);

test("a tag is ten capital letters and digits from random bytes", () => {
  const tag = makeTag(bytes(10));
  assert.equal(tag, "BIPW3AHOV2");
  assert.ok(isTag(tag));
  assert.equal(isTag("short"), false);
  assert.equal(isTag("abcdefghij"), false, "lower case is not a tag");
});

test("the tag is made once and kept: asked again, or by a new page on the same device, it is the same", () => {
  const storage = new MapStorage();
  let made = 0;
  const random = (n: number): Uint8Array => {
    made += 1;
    return bytes(n);
  };
  const first = new PlayerIdentity(storage, random, () => "a phone");
  const tag = first.tag;
  assert.equal(first.tag, tag);
  assert.equal(new PlayerIdentity(storage, random, () => null).tag, tag);
  assert.equal(made, 1, "made once");
  assert.deepEqual(first.who(), { tag, device: "a phone" });
});

test("a spare tag is taken back only where the device has none", () => {
  const empty = new PlayerIdentity(new MapStorage(), bytes, () => null);
  empty.restore("SPARE12345");
  assert.equal(empty.tag, "SPARE12345");
  empty.restore("OTHER12345");
  assert.equal(empty.tag, "SPARE12345", "a kept tag is never replaced");
  empty.restore("not a tag");
  assert.equal(empty.kept, "SPARE12345");
});

test("the device in a line: its kind, screen, how it runs, its language and the browser's own words", () => {
  const ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
  assert.equal(
    deviceLine({ userAgent: ua, width: 393, height: 852, pixelRatio: 3, standalone: true, language: "en-US" }),
    `iPhone · screen 393x852 @3x · home-screen app · en-US · ${ua}`,
  );
  const android = "Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120 Mobile Safari/537.36";
  assert.match(
    deviceLine({ userAgent: android, width: 412, height: 915, pixelRatio: 2.625, standalone: false, language: "en" }),
    /^Android phone · screen 412x915 @2\.63x · browser · en · /,
  );
});
