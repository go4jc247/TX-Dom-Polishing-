// The background music (John, 2026-12-07, R-070): the old game's three songs, off until the player turns music on, then
// round in turn under everything while sound is on, stepping aside for a game's end song; a song that could not start
// is tried again with the next sound; music and the sound effects each have a kept level, which the sound button's
// sliders set; whoever watches sound hears it change.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  levelOf,
  MUSIC_OUT_S,
  MUSIC_VOLUME,
  NEW_GAME_PAUSE_S,
  SONG_OUT_S,
  Sounds,
} from "../../../src/client/screens/sound.ts";
import { MUSIC_DROPPED_S } from "../../../src/client/screens/music.ts";
import { MapStorage } from "./fakes.ts";
import { FakeOutput, FILES } from "./sound-fakes.ts";

const MUSIC = ["bgm1.mp3", "bgm2.mp3", "bgm3.mp3"];

/** The background songs started so far, by file. */
function songsPlayed(out: FakeOutput): string[] {
  return out.started.filter((s) => MUSIC.includes(s.url)).map((s) => s.url);
}

test("background music is off until turned on, then plays its songs round in turn, quietly, and the choice is kept", () => {
  const storage = new MapStorage();
  const out = new FakeOutput();
  const sounds = new Sounds(storage, FILES, out, MUSIC);
  assert.equal(sounds.music, false);
  sounds.play("click");
  assert.deepEqual(songsPlayed(out), [], "off at first: nobody is surprised by it");
  sounds.music = true;
  assert.equal(storage.getItem("tx42.musicVolume"), String(MUSIC_VOLUME));
  assert.ok(
    out.loads.some((urls) => urls.includes("bgm1.mp3")),
    "the songs are loaded once music is on",
  );
  const first = out.started.at(-1);
  assert.equal(first?.url, "bgm1.mp3");
  assert.equal(first?.volume, MUSIC_VOLUME);
  for (const next of ["bgm2.mp3", "bgm3.mp3", "bgm1.mp3"]) {
    out.time += 60;
    out.started.at(-1)?.ended();
    assert.equal(out.started.at(-1)?.url, next);
  }
  assert.equal(new Sounds(storage, FILES, new FakeOutput(), MUSIC).music, true, "kept across page loads");
});

test("a song that could not start is tried again with the next sound, not at once", () => {
  const out = new FakeOutput();
  const sounds = new Sounds(new MapStorage(), FILES, out, MUSIC);
  sounds.music = true;
  out.started.at(-1)?.ended(); // dropped while loading: ended at once
  assert.deepEqual(songsPlayed(out), ["bgm1.mp3"]);
  out.time += MUSIC_DROPPED_S / 2;
  sounds.play("click");
  assert.deepEqual(songsPlayed(out), ["bgm1.mp3", "bgm1.mp3"], "the same song, tried again");
});

test("music steps aside for a game's end song and comes back after it; sound or music off stops it", () => {
  const out = new FakeOutput();
  const sounds = new Sounds(new MapStorage(), FILES, out, MUSIC);
  sounds.music = true;
  const music = out.started.at(-1);
  sounds.book("win", 4);
  assert.equal(music?.stopped, true);
  assert.equal(music?.fade, MUSIC_OUT_S);
  sounds.play("click");
  assert.deepEqual(songsPlayed(out), ["bgm1.mp3"], "not over the song");
  out.started.find((s) => s.url === "win.mp3")?.ended();
  assert.deepEqual(songsPlayed(out), ["bgm1.mp3", "bgm1.mp3"], "back after it");
  sounds.on = false;
  assert.equal(out.started.at(-1)?.stopped, true, "sound off stops the music");
  sounds.on = true;
  assert.equal(songsPlayed(out).length, 3, "and sound on starts it again");
  sounds.music = false;
  assert.equal(out.started.at(-1)?.stopped, true, "music off stops it");
  sounds.play("click");
  assert.equal(songsPlayed(out).length, 3);
});

test("whoever watches sound hears when it is turned on or off", () => {
  const sounds = new Sounds(new MapStorage(), FILES, new FakeOutput(), MUSIC);
  const heard: boolean[] = [];
  sounds.watch(() => heard.push(sounds.on));
  sounds.on = false;
  sounds.on = true;
  assert.deepEqual(heard, [false, true]);
});

test("music and sound effects each have a level, kept; a playing song turns to its new level at once", () => {
  const storage = new MapStorage();
  const out = new FakeOutput();
  const sounds = new Sounds(storage, FILES, out, MUSIC);
  assert.deepEqual([sounds.musicLevel, sounds.effectsLevel], [0, 1], "music starts at nothing, effects full");
  sounds.musicLevel = 0.6;
  assert.equal(out.started.at(-1)?.volume, 0.6, "music turned up starts it at that level");
  sounds.musicLevel = 0.2;
  assert.equal(out.levels.get(out.started.length - 1), 0.2, "the playing song is turned down, not started again");
  assert.equal(songsPlayed(out).length, 1);
  sounds.effectsLevel = 0.5;
  sounds.play("click");
  assert.equal(out.started.at(-1)?.volume, 0.2, "a click at its own volume (0.4) times the effects' level");
  sounds.effectsLevel = 0;
  const before = out.started.length;
  sounds.play("click");
  assert.equal(out.started.length, before, "effects at nothing: no clicks");
  sounds.musicLevel = 0;
  sounds.music = true;
  assert.equal(sounds.musicLevel, 0.2, "music on comes back at its last level");
  const again = new Sounds(storage, FILES, new FakeOutput(), MUSIC);
  assert.deepEqual([again.musicLevel, again.effectsLevel], [0.2, 0], "both kept across page loads");
});

test("a kept level that is not a number from 0 to 1 reads as the default", () => {
  assert.equal(levelOf(null, 1), 1);
  assert.equal(levelOf("", 1), 1);
  assert.equal(levelOf("loud", 0), 0);
  assert.equal(levelOf("2", 1), 1);
  assert.equal(levelOf("0.25", 1), 0.25);
});

test("at a game's end the music fades to silence before the end song starts: no crossing (John, 2026-12-08)", () => {
  const out = new FakeOutput();
  const sounds = new Sounds(new MapStorage(), FILES, out, MUSIC);
  sounds.music = true;
  const music = out.started.at(-1);
  sounds.book("win", out.time);
  const win = out.started.find((s) => s.url === "win.mp3");
  assert.equal(music?.fade, MUSIC_OUT_S, "the music fades out");
  assert.equal(win?.at, out.time + MUSIC_OUT_S, "the song starts once the music is silent");
});

test("a new game fades the end song out, pauses, then starts the music: no crossing (John, 2026-12-08)", () => {
  const out = new FakeOutput();
  const sounds = new Sounds(new MapStorage(), FILES, out, MUSIC);
  sounds.music = true;
  sounds.book("lose", out.time);
  const lose = out.started.find((s) => s.url === "lose.mp3");
  out.time += 20;
  sounds.book("shuffle", out.time);
  assert.equal(lose?.stopped, true);
  assert.equal(lose?.fade, SONG_OUT_S, "the song fades out over a couple of seconds");
  const back = out.started.at(-1)?.url === "shuffle.mp3" ? out.started.at(-2) : out.started.at(-1);
  assert.ok(back !== undefined && MUSIC.includes(back.url), "the music is booked again");
  assert.equal(back.at, out.time + SONG_OUT_S + NEW_GAME_PAUSE_S, "after the fade and a short pause");
  assert.equal(back.volume, MUSIC_VOLUME, "at its level, not faded in");
  lose?.ended();
  assert.equal(songsPlayed(out).length, 2, "the faded song ending doesn't book the music twice");
});

test("a game's end song plays at the louder of the music and the effects (John)", () => {
  const out = new FakeOutput();
  const sounds = new Sounds(new MapStorage(), FILES, out, MUSIC);
  sounds.musicLevel = 0.6;
  sounds.effectsLevel = 0;
  sounds.book("lose", 4);
  assert.equal(
    out.started.find((s) => s.url === "lose.mp3")?.volume,
    0.6,
    "effects off, music on: the song still plays",
  );
});
