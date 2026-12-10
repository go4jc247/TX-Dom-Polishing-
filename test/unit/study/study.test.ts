// The Tennessee 51 sweep study (John, 2026-12-09): its hands, the share of them each phone plays, the same deal for a
// game on every phone, results files that merge, and the scheduler keeping each hand's games in order.

import assert from "node:assert/strict";
import type { Contract } from "../../../src/engine/core/contract.ts";
import { test } from "node:test";
import { allCombos, handOf, holdings, idsFor, idsOf, inShare, trumpOrder } from "../../../src/study/combos.ts";
import { addDeep, DEEP_T42, deepHand, LEVELS, NO_DEEP, playDeep, runnerUp } from "../../../src/study/deep.ts";
import { MOON_LEVELS, moonHand, moonWidows, playDeepMoon, WIDOWS } from "../../../src/study/deep-moon.ts";
import { kitOf, modeOf, versionIn } from "../../../src/study/modes.ts";
import { DISCARDS, OPTIONS, optionNames, optionOf, playMoonCheck } from "../../../src/study/moon-check.ts";
import { deepCsv, fromDeepCsv } from "../../../src/study/deep-results.ts";
import { dealFor, playRange } from "../../../src/study/play.ts";
import { doneCount, fromCsv, merge, toCsv } from "../../../src/study/results.ts";
import type { Done, Job, StudyThread, Tallies } from "../../../src/study/runner.ts";
import { CHUNK, Runner } from "../../../src/study/runner.ts";
import type { Tally } from "../../../src/study/play.ts";
import { addTally, NO_GAMES } from "../../../src/study/play.ts";

const combos = allCombos();

test("a trump suit runs from its double down by the other end", () => {
  assert.deepEqual(trumpOrder(5), ["55", "75", "65", "54", "53", "52", "51", "50"]);
});

test("holdings hold the trump double and two to four of the top six trumps", () => {
  const all = holdings();
  assert.equal(all.length, 25);
  assert.ok(all.every((h) => h[0] === 1 && h.length >= 2 && h.length <= 4 && h.every((p) => p <= 6)));
});

test("a hand is the trumps, the off with its double, and the highest other doubles", () => {
  assert.deepEqual(handOf([1, 2], 5, "41"), ["55", "75", "44", "41", "77", "66"]);
  assert.deepEqual(
    handOf([1, 3], 7, null),
    ["77", "76", "66", "55", "44", "33"].map((t, i) => (i === 1 ? "75" : t)),
  );
  assert.equal(handOf([1, 2], 5, "76"), null, "the 7-6 under the 7-7 can't lose: no off");
});

test("every hand has six different tiles and its own number", () => {
  assert.equal(combos.length, 4200);
  combos.forEach((c, i) => {
    assert.equal(c.id, i);
    assert.equal(new Set(c.hand).size, 6);
  });
});

test("phones split the sections: odd and even, or fours in turn", () => {
  assert.deepEqual(idsFor(8, { size: 1, phones: 2, phone: 2 }), [1, 3, 5, 7]);
  assert.deepEqual(idsFor(20, { size: 4, phones: 2, phone: 1 }), [0, 1, 2, 3, 8, 9, 10, 11, 16, 17, 18, 19]);
  const all = [1, 2, 3].flatMap((phone) => idsFor(100, { size: 5, phones: 3, phone }));
  assert.deepEqual(
    all.sort((a, b) => a - b),
    [...Array(100).keys()],
  );
});

test("a game is the same deal every time, and the hand sits at seat 0 to lead", () => {
  const c = combos[300];
  assert.ok(c !== undefined);
  assert.deepEqual(dealFor(c, 7).hands, dealFor(c, 7).hands);
  assert.notDeepEqual(dealFor(c, 7).hands, dealFor(c, 8).hands);
  assert.deepEqual(dealFor(c, 7).hands[0], c.hand);
  assert.equal(dealFor(c, 7).turn, 0);
});

test("games add up the same in pieces as at once, and every game is a sweep or a loss", () => {
  const c = combos[60];
  assert.ok(c !== undefined);
  const whole = playRange(c, 0, 20);
  const a = playRange(c, 0, 8);
  const b = playRange(c, 8, 20);
  assert.equal(whole.swept, a.swept + b.swept);
  assert.equal(whole.games, 20);
  assert.equal(whole.swept + whole.lostToTrump + whole.lostOther, 20);
});

test("a hand of the top two trumps and four doubles loses only to trumps", () => {
  const c = combos[0];
  assert.ok(c !== undefined && c.off === null);
  const t = playRange(c, 0, 40);
  assert.equal(t.lostOther, 0);
  assert.ok(t.lostToTrump > 0);
});

const tally = (games: number, swept: number): Tally => ({ games, swept, lostToTrump: games - swept, lostOther: 0 });

test("a results file reads back, and merging keeps whichever got further", () => {
  const mine = new Map([
    [0, tally(50, 40)],
    [5, tally(25, 20)],
  ]);
  const back = fromCsv(toCsv(combos, mine));
  assert.deepEqual(back, mine);
  const theirs = new Map([
    [5, tally(50, 41)],
    [9, tally(50, 10)],
  ]);
  const both = merge(mine, theirs);
  assert.deepEqual(
    [...both.keys()].sort((a, b) => a - b),
    [0, 5, 9],
  );
  assert.equal(both.get(5)?.games, 50);
  assert.equal(doneCount([0, 5, 9, 12], both, 50), 3);
  assert.equal(fromCsv("header\n1,x,5,none,10,9,9,9,90\n").size, 0, "a line that doesn't add up is skipped");
});

/** Threads that answer at once from a fake game: each game a sweep. */
function fakeThreads(count: number, jobs: Job[]): StudyThread<Tally>[] {
  return Array.from({ length: count }, () => {
    let reply: (d: Done<Tally>) => void = () => undefined;
    let stopped = false;
    return {
      post: (job) => {
        jobs.push(job);
        if (!stopped)
          queueMicrotask(() =>
            reply({ id: job.id, from: job.from, tally: tally(job.to - job.from, job.to - job.from) }),
          );
      },
      listen: (done) => (reply = done),
      stop: () => (stopped = true),
    };
  });
}

test("the scheduler plays each hand from where it stopped up to the target, in chunks, and stops when done", async () => {
  const results = new Map([[2, tally(10, 10)]]);
  const jobs: Job[] = [];
  let finished = false;
  const kind: Tallies<Tally> = { mode: "sweep", none: NO_GAMES, add: addTally };
  const runner = new Runner(
    kind,
    results,
    () => [1, 2, 3],
    60,
    () => (finished = !runner.running),
  );
  runner.start(fakeThreads(2, jobs));
  while (!finished) await new Promise((r) => setImmediate(r));
  for (const id of [1, 2, 3]) assert.equal(results.get(id)?.games, 60);
  assert.ok(jobs.every((j) => j.to - j.from <= CHUNK));
  assert.deepEqual(
    jobs.filter((j) => j.id === 2).map((j) => j.from),
    [10, 35],
  );
});

test("hand lists are made as needed, and a hand is in exactly one phone's share", () => {
  const share = { size: 4, phones: 3, phone: 2 };
  assert.deepEqual(idsFor(30, share), [4, 5, 6, 7, 16, 17, 18, 19, 28, 29]);
  const first = idsOf(10_000_000, share).next().value;
  assert.equal(first, 4);
  for (let id = 0; id < 50; id++) assert.equal([1, 2, 3].filter((phone) => inShare(id, { ...share, phone })).length, 1);
});

test("Deep mode: a hand is the same six tiles every time, and its games add up the same in pieces", () => {
  assert.deepEqual(deepHand(12), deepHand(12));
  assert.equal(new Set(deepHand(12)).size, 6);
  const whole = playDeep(3, 0, 6);
  const parts = addDeep(playDeep(3, 0, 2), playDeep(3, 2, 6));
  assert.deepEqual(parts, whole);
  assert.equal(whole.made.length, LEVELS.length);
  if (whole.trump2 !== "")
    assert.deepEqual(
      whole.split,
      LEVELS.map(() => 6),
      "a runner-up plays every game",
    );
  assert.ok(whole.made.every((m, i) => m <= whole.games && (i === 0 || m <= (whole.made[i - 1] ?? 0) + whole.games)));
});

test("a Deep results file reads back with its runner-up columns, reads 15.71's files, and skips a bad line", () => {
  const z = [0, 0, 0, 0, 0, 0];
  const results = new Map([
    [
      7,
      {
        trump: "5",
        trump2: "noTrump",
        games: 10,
        made: [9, 8, 6, 4, 2, 1],
        split: [10, 10, 10, 10, 10, 10],
        top: [9, 8, 6, 4, 2, 1],
        second: [8, 8, 7, 3, 1, 0],
        widows: [],
        choices: [],
      },
    ],
    [2, { ...NO_DEEP, trump: "doubles", games: 4, made: [1, 1, 0, 0, 0, 0], split: z, top: z, second: z }],
  ]);
  const csv = deepCsv(results);
  assert.deepEqual(fromDeepCsv(csv), results);
  assert.ok(csv.split("\n")[1]?.startsWith(`2,${deepHand(2).join(" ")},doubles,4,`));
  const old = fromDeepCsv(`header\n3,${deepHand(3).join(" ")},6,50,40,30,20,10,5,1\n`);
  assert.deepEqual(old.get(3)?.made, [40, 30, 20, 10, 5, 1]);
  assert.deepEqual(old.get(3)?.split, z);
  assert.equal(fromDeepCsv("header\n1,a b,5,3,4,0,0,0,0,0\n").size, 0, "more made than games");
});

test("the runner-up trump is tried only when the bot judges it close to its pick, doubles and no trump included", () => {
  const choices: Contract[] = [{ kind: "pip", pip: 5 }, { kind: "doubles", followMe: true }, { kind: "noTrump" }];
  const pick = choices[0] ?? { kind: "noTrump" };
  const odds = (a: number, b: number, c: number) => (x: Contract) =>
    x.kind === "pip" ? a : x.kind === "doubles" ? b : c;
  assert.deepEqual(runnerUp(choices, pick, odds(0.8, 0.7, 0.2)), [choices[1]]);
  assert.deepEqual(runnerUp(choices, pick, odds(0.8, 0.5, 0.6)), [], "both too far below the pick");
  assert.deepEqual(runnerUp(choices, pick, odds(0.6, 0.2, 0.7)), [choices[2]], "the bot's model may even prefer it");
});

test("Deep mode for Texas 42 and Texas Moon: their own hands, and a Moon hand's games made at most as often as bid", () => {
  assert.equal(deepHand(5, DEEP_T42).length, 7);
  assert.ok(
    deepHand(5, DEEP_T42).every((t) => !t.includes("7")),
    "the double-six set",
  );
  assert.deepEqual(moonHand(9), moonHand(9));
  assert.equal(new Set(moonHand(9)).size, 7);
  const moon = playDeepMoon(9, 0, 3);
  assert.equal(moon.made.length, MOON_LEVELS.length);
  assert.ok(
    moon.made.every((m, i) => m <= moon.games && m <= (moon.made[i - 1] ?? moon.games)),
    "more tricks, fewer made",
  );
});

test("each mode has its own results file, and a mode is read back from a setting", () => {
  const keys = (["sweep", "deep", "deep42", "moon", "moonx"] as const).map((m) => kitOf(m).key);
  assert.equal(new Set(keys).size, 5);
  assert.equal(modeOf("moon"), "moon");
  assert.equal(modeOf(null), "sweep");
  const moon = kitOf("moon");
  const widows = Array.from({ length: 60 }, (_, i) => (i < 3 ? 1 : 0));
  const row = {
    trump: "widow",
    trump2: "widow",
    games: 5,
    made: [5, 4, 2, 1],
    split: [2, 2, 1, 0],
    top: [2, 1, 1, 0],
    second: [1, 1, 0, 0],
    widows,
    choices: Array.from({ length: 60 }, (_, i) => (i % 2 === 0 ? "keep/5" : "64/noTrump")),
  };
  const csv = moon.write(new Map([[3, row]]) as never);
  assert.ok(csv.split("\n")[0]?.startsWith("id,hand,trump,games,made_4,made_5,made_6,made_7,trump2,tried_4"));
  assert.deepEqual(moon.read(csv).get(3), row);
  assert.ok(csv.split("\n")[1]?.includes(`,${moonWidows(3).join(" ")},1,1,1,0,0`), "the widows, then each one's makes");
  assert.ok(csv.trimEnd().endsWith(`,${row.choices.join(" ")}`), "then the bot's choices");
  const older = csv
    .split("\n")
    .map((line) => line.replace(/,[^,]*$/, ""))
    .join("\n");
  const back = moon.read(older).get(3);
  assert.ok(
    back !== undefined && "choices" in back && back.choices.length === 0,
    "15.74's files, without choices, still read",
  );
});

test("Moon's widow is systematic: game G has the hand's (G mod 15)th unseen tile, so 15 games play every widow once", () => {
  assert.equal(WIDOWS, 15);
  const widows = moonWidows(4);
  assert.equal(widows.length, 15);
  assert.ok(widows.every((w) => !moonHand(4).includes(w)));
  const t = playDeepMoon(4, 0, 15);
  assert.equal(t.widows.length, 15 * MOON_LEVELS.length);
  assert.equal(t.choices.length, 15 * MOON_LEVELS.length, "a choice for every widow at every bid");
  assert.ok(t.choices.every((c) => /^(keep|[0-6]{2})\/\w+$/.test(c)));
  assert.deepEqual(playDeepMoon(4, 15, 16).choices, [], "worked out once, with a hand's first games");
  MOON_LEVELS.forEach((_, i) => {
    const each = widows.map((_, w) => t.widows[w * MOON_LEVELS.length + i] ?? 0);
    assert.ok(
      each.every((m) => m <= 1),
      "one game per widow",
    );
    assert.equal(
      each.reduce((a, b) => a + b, 0),
      t.made[i],
    );
  });
});

test("the Moon discard check plays all 120 widow and discard options on the main study's deals", () => {
  assert.equal(OPTIONS, 120);
  const names = optionNames(15);
  assert.equal(names.length, 120);
  assert.deepEqual(names.slice(0, 2), [`${moonWidows(15)[0]}-keep`, `${moonWidows(15)[0]}-x${moonHand(15)[0]}`]);
  assert.equal(optionOf(moonHand(15), "keep/4"), 0);
  assert.equal(optionOf(moonHand(15), `${moonHand(15)[2]}/noTrump`), 3);
  const check = playMoonCheck(15, 0, 1);
  assert.equal(check.widows.length, 120 * MOON_LEVELS.length);
  // The bot's own choice is one of the options, on the same deal as the main study's game (game 0 of widow W = W).
  const main = playDeepMoon(15, 0, 15);
  MOON_LEVELS.forEach((_, i) => {
    let own = 0;
    for (let w = 0; w < 15; w++)
      own += check.widows[(w * 8 + optionOf(moonHand(15), check.choices[w * 4 + i] ?? "")) * 4 + i] ?? 0;
    assert.equal(own, main.made[i]);
  });
  // And its results file reads back.
  const kit = kitOf("moonx");
  const back = kit.read(kit.write(new Map([[15, check]]) as never)).get(15);
  assert.deepEqual(back, check);
  assert.equal(DISCARDS, 8);
});

test("Check for updates reads the version from the study page's text", () => {
  assert.equal(versionIn('<p id="version">Version 15.77</p>'), "15.77");
  assert.equal(versionIn("no version here"), "");
});
