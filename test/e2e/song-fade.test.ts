// R-066: the win or lose song fades out over a second when the player moves on from a game's end, to the menu (Home)
// or into the next game (New Game). Single player Texas 42 on one phone: a game to 3 marks, played by the engine's own
// bots to the end of a hand at 2 marks each, is stored as the page keeps its game and resumed, so the next hand,
// played through, ends the game whichever side wins it.

import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { test } from "node:test";
import { chooseAction } from "../../src/engine/ai/bot.ts";
import type { Seed } from "../../src/engine/rng.ts";
import type { Seat } from "../../src/engine/seats.ts";
import { DEFAULT_OPTIONS } from "../../src/engine/t42/options.ts";
import type { Match } from "../../src/host/match.ts";
import { dealNext, playMove, startMatch, viewOf } from "../../src/host/match.ts";
import { newRoom } from "../../src/host/room-record.ts";
import { toSaved } from "../../src/host/saved.ts";
import type { Phone } from "./phone.ts";
import { WAIT_MS, openPhone, shotsOnFailure, tapCard, tapOnHome, waitUntil } from "./phone.ts";
import { Player } from "./player.ts";
import { rigFor } from "./rig.ts";
import { playUntil } from "./solo.ts";
import type { Stopped } from "./sounds.ts";
import { noteSounds, noteStops, takeSounds, takeStops } from "./sounds.ts";

const rig = rigFor([42, 6, 6, 1]);

const OPTIONS = { ...DEFAULT_OPTIONS, marksToWin: 3 };
/**
 * The seed is tried from this one up (its first number, which every deal uses, counting on) until the bots reach a
 * hand's end at 2 marks each, so the test holds however strong the bots are.
 */
const FIRST_SEED: Seed = [3, 2, 3, 4];
/** How many seeds are tried. */
const SEEDS_TRIED = 40;
const CODE = "BCDFG";
/** The stored seat's proof of who sits there: any 32 hex digits do. */
const SEAT_PROOF = "e2e0".repeat(8);
const SONGS = ["win-song", "lose-song"];
const FADE_S = 1;
/** How far the audio clock may be off from what was asked: a frame or two of the page's work. */
const SLACK_S = 0.1;

/** The match played by bots from the first seed that reaches a hand's end at 2 marks each. */
function matchAtTwoAll(): Match {
  for (let n = 0; n < SEEDS_TRIED; n++) {
    const match = playedToTwoAll([FIRST_SEED[0] + n, FIRST_SEED[1], FIRST_SEED[2], FIRST_SEED[3]]);
    if (match !== null) return match;
  }
  throw new Error(`no first seed of ${SEEDS_TRIED} reached 2 marks each`);
}

/** The match played by bots from `seed` until a hand has ended at 2 marks each, or null if the game ends first. */
function playedToTwoAll(seed: Seed): Match | null {
  let match = startMatch({
    game: "t42",
    options: OPTIONS,
    seed,
    firstEvent: 0,
  }).match;
  for (let hand = 1; match.game.phase !== "gameOver";) {
    const game = match.game as {
      phase: string;
      marks: readonly number[];
      turn: Seat;
    };
    if (game.phase === "handOver" && game.marks.every((marks) => marks === OPTIONS.marksToWin - 1)) return match;
    if (game.phase === "handOver") {
      match = dealNext(match, [seed[0], hand++, 7, 9]).match;
      continue;
    }
    const step = playMove(match, game.turn, chooseAction(viewOf(match, game.turn)));
    if ("ok" in step) throw new Error(step.message);
    match = step.match;
  }
  return null;
}

/** The single-player room as the page keeps it, at 2 marks each, with the phone's player in seat 0. */
function storedRoom(): string {
  const room = newRoom(CODE, "t42", OPTIONS);
  const you = { name: "You", token: SEAT_PROOF, covered: false };
  return JSON.stringify(
    toSaved({
      ...room,
      leader: 0,
      players: [you, null, null, null],
      match: matchAtTwoAll(),
    }),
  );
}

/** A phone resumes the stored game, plays its last hand, and hears the song at its end. Gives its player. */
async function untilSong(phones: Phone[]): Promise<Player> {
  const phone = await openPhone(rig().browser, "390x844", {
    width: 390,
    height: 844,
  });
  phones.push(phone);
  const page = phone.page;
  await page.goto(rig().server.url);
  const seat = JSON.stringify({ code: CODE, token: SEAT_PROOF, seat: 0 });
  await page.evaluate(
    ([room, seating]: readonly [string, string]) => {
      localStorage.setItem("tx42.solo.room", room);
      localStorage.setItem("tx42.solo.seat", seating);
    },
    [storedRoom(), seat] as const,
  );
  await page.reload();
  await noteSounds(page);
  await noteStops(page);
  await tapOnHome(page.getByRole("button", { name: "Resume" }));
  const player = new Player(phone);
  await playUntil(player, "the game's end", async (table) => table.head === "You won!" || table.head === "You lost");
  await waitUntil("the song at the game's end", WAIT_MS, async () =>
    (await takeSounds(page)).some((name) => SONGS.includes(name)),
  );
  await takeStops(page);
  return player;
}

/** After the tap that moves on, the song is turned down to nothing over FADE_S, set to stop then, and ends then. */
async function checkFades(player: Player): Promise<void> {
  const page = player.phone.page;
  const noted: Stopped[] = [];
  await waitUntil("the song to end", WAIT_MS, async () => {
    noted.push(...(await takeStops(page)));
    return noted.some((s) => SONGS.includes(s.name) && s.what === "ended");
  });
  const song = noted.filter((s) => SONGS.includes(s.name));
  const [fade, stop, ended] = (["fade", "stop", "ended"] as const).map((what) => song.find((s) => s.what === what));
  if (fade === undefined || stop === undefined || ended === undefined)
    throw new Error(`no fade, stop and end for the song: ${JSON.stringify(song)}`);
  assert.ok(Math.abs(fade.overS - FADE_S) < SLACK_S, `turned down to nothing over ${fade.overS} s`);
  assert.ok(Math.abs(stop.overS - FADE_S) < SLACK_S, `set to stop ${stop.overS} s on, not at once`);
  const heard = ended.at - fade.at;
  assert.ok(Math.abs(heard - FADE_S) < SLACK_S, `it ended ${heard} s after the fade began`);
}

async function checkMoveOn(t: TestContext, button: string): Promise<void> {
  const phones: Phone[] = [];
  await shotsOnFailure(
    t.name,
    () => phones,
    async () => {
      const player = await untilSong(phones);
      await tapCard(player.phone.page, button);
      await checkFades(player);
      assert.deepEqual(player.phone.pageErrors, [], "page errors");
      await player.phone.page.context().close();
    },
  );
}

test("Texas 42: the song at a game's end fades out when the player goes Home (R-066)", (t: TestContext) =>
  checkMoveOn(t, "Home"));

test("Texas 42: the song at a game's end fades out when the next game starts (R-066)", (t: TestContext) =>
  checkMoveOn(t, "New Game"));
