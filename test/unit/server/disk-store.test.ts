import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import { newRoom } from "../../../src/host/room-record.ts";
import type { RoomRecord } from "../../../src/host/room-record.ts";
import { toSaved } from "../../../src/host/saved.ts";
import { DiskStore } from "../../../src/server/disk-store.ts";
import { FakeClock } from "../host/harness.ts";

function folder(t: TestContext): string {
  const dir = mkdtempSync(join(tmpdir(), "tx-dom-store-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

interface Setup {
  readonly dir: string;
  readonly clock: FakeClock;
  readonly lines: string[];
  readonly store: DiskStore;
}

function setup(t: TestContext, dir = folder(t)): Setup {
  const clock = new FakeClock();
  const lines: string[] = [];
  return {
    dir,
    clock,
    lines,
    store: new DiskStore(dir, 500, clock, (line) => lines.push(line)),
  };
}

function room(code: string, name = "Ann"): RoomRecord {
  const rec = newRoom(code, "t42", DEFAULT_OPTIONS);
  return {
    ...rec,
    leader: 0,
    players: [{ name, token: "1".repeat(32), covered: false }, null, null, null],
  };
}

test("changes collect for the delay and are then written, the latest record of each room", (t: TestContext) => {
  const { dir, clock, store } = setup(t);
  store.save(room("BCDFG", "Ann"));
  store.save(room("BCDFG", "Bea"));
  store.save(room("HJKLM"));
  assert.deepEqual(readdirSync(dir), []);
  assert.equal(clock.pending, 1);
  clock.advance(500);
  assert.deepEqual(readdirSync(dir).sort(), ["BCDFG.json", "HJKLM.json"]);
  const saved: unknown = JSON.parse(readFileSync(join(dir, "BCDFG.json"), "utf8"));
  assert.deepEqual(saved, JSON.parse(JSON.stringify(toSaved(room("BCDFG", "Bea")))));
});

test("flush writes at once and cancels the timer", (t: TestContext) => {
  const { dir, clock, store } = setup(t);
  store.save(room("BCDFG"));
  store.flush();
  assert.deepEqual(readdirSync(dir), ["BCDFG.json"]);
  assert.equal(clock.pending, 0);
});

test("remove deletes the file and any change still waiting", (t: TestContext) => {
  const { dir, clock, store } = setup(t);
  store.save(room("BCDFG"));
  store.flush();
  store.save(room("BCDFG", "Bea"));
  store.remove("BCDFG");
  clock.advance(500);
  assert.deepEqual(readdirSync(dir), []);
  store.remove("NOPE");
});

test("loadAll reads back what was saved, in a new store as after a restart", (t: TestContext) => {
  const first = setup(t);
  first.store.save(room("BCDFG", "Bea"));
  first.store.flush();
  const [loaded, ...rest] = setup(t, first.dir).store.loadAll();
  assert.deepEqual(rest, []);
  assert.deepEqual(toSaved(loaded ?? assert.fail("nothing loaded")), toSaved(room("BCDFG", "Bea")));
});

test("a damaged file, or one holding another room, is set aside as .bad and logged", (t: TestContext) => {
  const { dir, lines, store } = setup(t);
  writeFileSync(join(dir, "BCDFG.json"), "{ not json");
  writeFileSync(join(dir, "HJKLM.json"), JSON.stringify(toSaved(room("QRSTV"))));
  writeFileSync(join(dir, "LMNPQ.json"), JSON.stringify({ format: 99 }));
  writeFileSync(join(dir, "notes.txt"), "left alone");
  assert.deepEqual(store.loadAll(), []);
  assert.deepEqual(readdirSync(dir).sort(), ["BCDFG.json.bad", "HJKLM.json.bad", "LMNPQ.json.bad", "notes.txt"]);
  assert.equal(lines.length, 3);
  assert.ok(lines.some((line) => line.includes("HJKLM.json") && line.includes("QRSTV")));
});

test("the folder is made if it is missing", (t: TestContext) => {
  const dir = join(folder(t), "a", "b");
  setup(t, dir);
  assert.ok(existsSync(dir));
});

/** Makes `name` a folder with a file in it, which no file can be written, renamed or removed over. */
function blocker(dir: string, name: string): string {
  const path = join(dir, name);
  mkdirSync(path);
  writeFileSync(join(path, "inside.txt"), "x");
  return path;
}

test("a write that fails is logged once, kept and tried again until it works", (t: TestContext) => {
  const { dir, clock, lines, store } = setup(t);
  const block = blocker(dir, "BCDFG.json");
  store.save(room("BCDFG", "Bea"));
  clock.advance(500);
  clock.advance(500);
  assert.equal(lines.length, 1);
  assert.ok(lines[0]?.includes("could not save room BCDFG"));
  assert.equal(clock.pending, 1);
  rmSync(block, { recursive: true });
  clock.advance(500);
  assert.equal(clock.pending, 0);
  assert.equal(lines.at(-1), "saved room BCDFG again");
  const [loaded] = setup(t, dir).store.loadAll();
  assert.deepEqual(toSaved(loaded ?? assert.fail("nothing loaded")), toSaved(room("BCDFG", "Bea")));
});

test("a file that can't be removed or set aside is logged, never thrown", (t: TestContext) => {
  const { dir, lines, store } = setup(t);
  const block = blocker(dir, "BCDFG.json");
  store.remove("BCDFG");
  rmSync(block, { recursive: true });
  writeFileSync(join(dir, "HJKLM.json"), "{ not json");
  blocker(dir, "HJKLM.json.bad");
  assert.deepEqual(store.loadAll(), []);
  assert.equal(lines.length, 2);
  assert.ok(lines[0]?.includes("could not remove room file BCDFG.json"));
  assert.ok(lines[1]?.includes("HJKLM.json") && lines[1].includes("could not be renamed"));
});
