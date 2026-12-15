// Client messages: each kind accepted in its proper form, cleaned (trimmed, code upper-cased, unknown fields dropped),
// and refused with a reason when malformed.

import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import { CHAT_MAX, NAME_MAX, parseClientMessage } from "../../../src/protocol/parse.ts";

/** A well-formed seat token: 32 lower-case hex digits. */
const TOKEN = "0a".repeat(16);

test("well-formed messages come back typed and cleaned", () => {
  const cases: [unknown, unknown][] = [
    [
      { t: "create", name: " Ann ", options: DEFAULT_OPTIONS, extra: 1 },
      { t: "create", game: "t42", name: "Ann", options: DEFAULT_OPTIONS },
    ],
    [
      { t: "create", game: "t42", name: "Ann", options: DEFAULT_OPTIONS },
      { t: "create", game: "t42", name: "Ann", options: DEFAULT_OPTIONS },
    ],
    [
      { t: "create", game: "tn51", name: "Ann", options: { marksToWin: 3 } },
      { t: "create", game: "tn51", name: "Ann", options: { ...DEFAULT_OPTIONS, marksToWin: 3 } },
    ],
    [
      { t: "join", code: " bcdfg ", name: "Bo" },
      { t: "join", code: "BCDFG", name: "Bo" },
    ],
    [
      { t: "resume", code: "BCDFG", token: TOKEN, after: 12 },
      { t: "resume", code: "BCDFG", token: TOKEN, after: 12 },
    ],
    [
      { t: "resume", code: "BCDFG", token: TOKEN, after: null },
      { t: "resume", code: "BCDFG", token: TOKEN, after: null },
    ],
    [
      { t: "sit", seat: 3 },
      { t: "sit", seat: 3 },
    ],
    [
      { t: "create", name: "Ann" },
      { t: "create", game: "t42", name: "Ann", options: DEFAULT_OPTIONS },
    ],
    [{ t: "start" }, { t: "start" }],
    [
      { t: "act", action: { type: "pass" } },
      { t: "act", action: { type: "pass" } },
    ],
    [{ t: "ready" }, { t: "ready" }],
    [
      { t: "chat", text: " hi " },
      { t: "chat", text: "hi" },
    ],
    [{ t: "leave" }, { t: "leave" }],
  ];
  for (const [raw, expected] of cases) assert.deepEqual(parseClientMessage(raw), expected);
});

test("a new room may be Texas Moon, made with the table options, missing ones taking their defaults", () => {
  assert.deepEqual(
    parseClientMessage({ t: "create", game: "moon", name: "Ann", options: { doublesFollowMe: "off" } }),
    {
      t: "create",
      game: "moon",
      name: "Ann",
      options: { ...DEFAULT_OPTIONS, doublesFollowMe: "off" },
    },
  );
});

test("malformed messages are refused with a reason", () => {
  const bad: unknown[] = [
    null,
    "start",
    [{ t: "start" }],
    {},
    { t: "toString" },
    { t: "create", name: "Ann", options: "fast" },
    { t: "create", game: "Moon", name: "Ann", options: DEFAULT_OPTIONS },
    { t: "create", game: "moon", name: "Ann", options: { doublesFollowMe: "sometimes" } },
    { t: "create", game: null, name: "Ann", options: DEFAULT_OPTIONS },
    { t: "create", name: "Ann", options: { nelloDoubles: "sometimes" } },
    { t: "create", name: "", options: DEFAULT_OPTIONS },
    { t: "create", name: "x".repeat(NAME_MAX + 1), options: DEFAULT_OPTIONS },
    { t: "create", name: "A\nB", options: DEFAULT_OPTIONS },
    { t: "join", code: "BCDF", name: "Bo" },
    { t: "join", code: "BCDFA", name: "Bo" },
    { t: "join", code: 12345, name: "Bo" },
    { t: "resume", code: "BCDFG", token: TOKEN.toUpperCase(), after: 0 },
    { t: "resume", code: "BCDFG", token: TOKEN, after: -1 },
    { t: "resume", code: "BCDFG", token: TOKEN, after: 1.5 },
    { t: "resume", code: "BCDFG", token: TOKEN },
    { t: "sit", seat: 6 },
    { t: "sit", seat: "1" },
    { t: "act" },
    { t: "chat", text: "x".repeat(CHAT_MAX + 1) },
    { t: "chat", text: "   " },
  ];
  for (const raw of bad) assert.equal(typeof parseClientMessage(raw), "string", JSON.stringify(raw));
});

test("who a player is comes with create, join and resume when right, and is dropped when not (R-086)", () => {
  const who = { tag: "AB12CD34EF", device: "iPhone · screen 393x852" };
  assert.deepEqual(parseClientMessage({ t: "join", code: "BCDFG", name: "Ann", who }), {
    t: "join",
    code: "BCDFG",
    name: "Ann",
    who,
  });
  assert.deepEqual(parseClientMessage({ t: "join", code: "BCDFG", name: "Ann", who: { tag: "bad" } }), {
    t: "join",
    code: "BCDFG",
    name: "Ann",
  });
  const long = parseClientMessage({
    t: "join",
    code: "BCDFG",
    name: "Ann",
    who: { tag: "AB12CD34EF", device: "x\n".repeat(400) },
  });
  assert.ok(typeof long !== "string" && "who" in long && (long.who?.device?.length ?? 0) <= 300);
  assert.ok(!(long as { who?: { device?: string } }).who?.device?.includes("\n"), "no control characters");
  const created = parseClientMessage({
    t: "create",
    name: "Ann",
    options: DEFAULT_OPTIONS,
    who: { tag: "AB12CD34EF" },
  });
  assert.deepEqual(typeof created !== "string" && "who" in created ? created.who : null, {
    tag: "AB12CD34EF",
    device: null,
  });
});

test("a bot's character is picked by its id, for a seat at a table (R-098)", () => {
  assert.deepEqual(parseClientMessage({ t: "botAs", seat: 2, character: "hank-jr" }), {
    t: "botAs",
    seat: 2,
    character: "hank-jr",
  });
  for (const bad of [
    { t: "botAs", seat: 2, character: "Hank Jr." },
    { t: "botAs", seat: 2 },
    { t: "botAs", seat: 9, character: "tex" },
  ])
    assert.equal(typeof parseClientMessage(bad), "string", JSON.stringify(bad));
});
