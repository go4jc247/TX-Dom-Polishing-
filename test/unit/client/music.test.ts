// The background music (John, 2026-12-07, R-070): the old game's three songs, off until the player turns music on, then
// round in turn under everything while sound is on, stepping aside for a game's end song; a song that could not start
// is tried again with the next sound; whoever watches sound hears it turned on or off.

import assert from "node:assert/strict";
import { test } from "node:test";
import { MUSIC_DROPPED_S, MUSIC_VOLUME, SONG_FADE_S, Sounds } from "../../../src/client/screens/sound.ts";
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
  assert.equal(storage.getItem("tx42.music"), "on");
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
  assert.equal(music?.fade, SONG_FADE_S);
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
