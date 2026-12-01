// The sound player on a fake audio context: the on/off choice is kept under its key, turning sound off stops
// everything booked, landings take turns between the two clicks, each file is fetched and decoded once and only after
// the first touch, and a sound starts on the audio clock at its booked time unless it was taken back first, from its
// first audible sample.

import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { test } from "node:test";
import type { Output } from "../../../src/client/screens/sound.ts";
import {
  AUDIBLE_SHARE,
  ElementOut,
  LATE_S,
  onsetOf,
  PRE_ROLL_S,
  SCAN_S,
  Sounds,
  startOf,
  WebAudioOut,
} from "../../../src/client/screens/sound.ts";
import type { SoundName } from "../../../src/client/screens/sound-files.ts";
import { MapStorage } from "./fakes.ts";

const FILES: Record<SoundName, string> = {
  click: "click.mp3",
  collect: "collect.mp3",
  invalid: "invalid.mp3",
  play1: "play1.mp3",
  play3: "play3.mp3",
  shuffle: "shuffle.mp3",
  lose: "lose.mp3",
  win: "win.mp3",
};

/** An output that records what it is asked to play. */
class FakeOutput implements Output {
  time = 3;
  readonly loads: string[][] = [];
  readonly started: { url: string; volume: number; at: number; stopped: boolean; ended: () => void }[] = [];

  now(): number {
    return this.time;
  }

  load(urls: readonly string[]): void {
    this.loads.push([...urls]);
  }

  start(url: string, volume: number, at: number, ended: () => void): () => void {
    const entry = { url, volume, at, stopped: false, ended };
    this.started.push(entry);
    return () => {
      entry.stopped = true;
    };
  }
}

test("the choice is kept under tx42.sound, and sound off books nothing", () => {
  const storage = new MapStorage();
  const out = new FakeOutput();
  const sounds = new Sounds(storage, FILES, out);
  assert.equal(sounds.on, true);
  assert.equal(out.loads.length, 1, "on: the files are wanted");
  sounds.on = false;
  assert.equal(storage.getItem("tx42.sound"), "off");
  sounds.book("collect", 4);
  sounds.play("click");
  assert.equal(out.started.length, 0);
  const again = new Sounds(storage, FILES, new FakeOutput());
  assert.equal(again.on, false, "the choice lasts across page loads");
});

test("turning sound off stops every sound booked or playing", () => {
  const out = new FakeOutput();
  const sounds = new Sounds(new MapStorage(), FILES, out);
  sounds.book("landed", 4);
  sounds.book("collect", 5);
  sounds.play("click");
  sounds.on = false;
  assert.deepEqual(
    out.started.map((s) => s.stopped),
    [true, true, true],
  );
});

test("a sound that has ended is not stopped again; a cue taken back is stopped", () => {
  const out = new FakeOutput();
  const sounds = new Sounds(new MapStorage(), FILES, out);
  sounds.book("shuffle", 4);
  const cancel = sounds.book("collect", 5);
  out.started[0]?.ended();
  cancel();
  assert.equal(out.started[1]?.stopped, true);
  sounds.on = false;
  assert.equal(out.started[0]?.stopped, false);
});

test("landings take turns between the two clicks; buttons play now at their volume", () => {
  const out = new FakeOutput();
  const sounds = new Sounds(new MapStorage(), FILES, out);
  for (let i = 0; i < 4; i += 1) sounds.book("landed", 4 + i);
  sounds.play("click");
  assert.deepEqual(
    out.started.map((s) => [s.url, s.at, s.volume]),
    [
      ["play1.mp3", 4, 1],
      ["play3.mp3", 5, 1],
      ["play1.mp3", 6, 1],
      ["play3.mp3", 7, 1],
      ["click.mp3", 3, 0.4],
    ],
  );
});

/** A source node that records when it was started and stopped. */
class FakeSource {
  buffer: unknown = null;
  startedAt: number | null = null;
  /** How far into its file it started, in seconds. */
  offset = 0;
  stopped = false;
  onended: (() => void) | null = null;
  gain: FakeGain | null = null;

  connect(gain: FakeGain): FakeGain {
    this.gain = gain;
    return gain;
  }

  start(at: number, offset = 0): void {
    this.startedAt = at;
    this.offset = offset;
  }

  stop(): void {
    this.stopped = true;
    this.onended?.();
  }
}

class FakeGain {
  readonly gain = { value: 1 };
  connect(): void {}
}

class FakeContext {
  currentTime = 2;
  outputLatency = 0;
  state = "suspended";
  readonly destination = {};
  readonly sources: FakeSource[] = [];
  decoded = 0;
  /** What every file decodes to: one channel at 1000 samples a second, heard from its first sample unless set. */
  samples: Float32Array = new Float32Array([0.5, 0.2]);

  resume(): Promise<void> {
    this.state = "running";
    return Promise.resolve();
  }

  decodeAudioData(): Promise<{ numberOfChannels: number; sampleRate: number; getChannelData: () => Float32Array }> {
    this.decoded += 1;
    const samples = this.samples;
    return Promise.resolve({ numberOfChannels: 1, sampleRate: 1000, getChannelData: () => samples });
  }

  createBufferSource(): FakeSource {
    const s = new FakeSource();
    this.sources.push(s);
    return s;
  }

  createGain(): FakeGain {
    return new FakeGain();
  }
}

function webAudio(): { out: WebAudioOut; ctx: FakeContext; fetched: string[] } {
  const ctx = new FakeContext();
  const fetched: string[] = [];
  const out = new WebAudioOut(ctx as unknown as AudioContext, (url) => {
    fetched.push(url);
    return Promise.resolve(new ArrayBuffer(8));
  });
  return { out, ctx, fetched };
}

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

test("files are fetched and decoded once each, after the first touch resumes the context", async () => {
  const { out, ctx, fetched } = webAudio();
  out.load(["a.mp3", "b.mp3"]);
  await tick();
  assert.deepEqual(fetched, [], "nothing loads before the first touch");
  out.unlock();
  out.unlock();
  assert.equal(ctx.state, "running");
  out.start("a.mp3", 1, 2, () => undefined);
  out.start("a.mp3", 1, 2, () => undefined);
  await tick();
  assert.deepEqual(fetched, ["a.mp3", "b.mp3"]);
  assert.equal(ctx.decoded, 2);
});

test("a sound starts on the audio clock at its booked time, through a gain at its volume", async () => {
  const { out, ctx } = webAudio();
  out.unlock();
  out.start("a.mp3", 0.4, 2.35, () => undefined);
  out.start("a.mp3", 1, 1.95, () => undefined);
  await tick();
  assert.deepEqual(
    ctx.sources.map((s) => [s.startedAt, s.gain?.gain.value]),
    [
      [2.35, 0.4],
      [2, 1],
    ],
  );
});

test("a sound taken back never plays, or stops; one too late or with the context held never starts", async () => {
  const { out, ctx } = webAudio();
  out.unlock();
  let ended = 0;
  const done = (): void => {
    ended += 1;
  };
  out.start("a.mp3", 1, 3, done)();
  const stop = out.start("a.mp3", 1, 3, done);
  out.start("a.mp3", 1, ctx.currentTime - LATE_S - 0.01, done);
  await tick();
  assert.equal(ctx.sources.length, 1, "only the second starts");
  stop();
  assert.equal(ctx.sources[0]?.stopped, true);
  ctx.state = "interrupted";
  out.start("a.mp3", 1, 3, done);
  await tick();
  assert.equal(ctx.sources.length, 1);
  assert.equal(ended, 4, "every sound reports its end");
});

test("a press resumes a context the system held again; a sound starts early by the output's delay", async () => {
  const { out, ctx } = webAudio();
  out.unlock();
  ctx.state = "suspended";
  out.unlock();
  assert.equal(ctx.state, "running", "back from the background, the next press resumes it");
  ctx.outputLatency = 0.03;
  out.start("a.mp3", 1, 2.5, () => undefined);
  await tick();
  ctx.outputLatency = 5;
  out.start("a.mp3", 1, 2.5, () => undefined);
  await tick();
  assert.deepEqual(
    ctx.sources.map((s) => Math.round((s.startedAt ?? 0) * 1000)),
    [2470, 2300],
    "the lead is capped",
  );
});

/** `silent` samples of near silence (a hiss below AUDIBLE_SHARE of the peak), then the sound at full loudness. */
function leadIn(silent: number, peak = 0.8): Float32Array {
  const hiss = peak * AUDIBLE_SHARE * 0.9;
  return Float32Array.from({ length: silent + 50 }, (_, i) => (i < silent ? (i % 2 === 0 ? hiss : -hiss) : peak));
}

test("a sound is heard from its first sample at the audible share of its peak, on whichever channel is first", () => {
  assert.equal(onsetOf({ channels: [leadIn(564)], sampleRate: 1000 }), 0.564);
  assert.equal(onsetOf({ channels: [leadIn(300), leadIn(120, 0.4)], sampleRate: 1000 }), 0.12);
  assert.equal(onsetOf({ channels: [new Float32Array(10)], sampleRate: 1000 }), 0, "a silent file starts at its start");
  assert.equal(onsetOf({ channels: [new Float32Array([1, 0, 0])], sampleRate: 1000 }), 0);
});

const ms = (seconds: number | null): number => Math.round((seconds ?? Number.NaN) * 1000);

test("a file with a silent lead-in is heard from its first audible sample at its booked time (R-037)", async () => {
  const { out, ctx } = webAudio();
  out.unlock();
  ctx.samples = leadIn(564);
  out.start("collect.mp3", 1, 2.4, () => undefined);
  await tick();
  assert.deepEqual(
    ctx.sources.map((s) => [ms(s.startedAt), ms(s.offset)]),
    [[2395, 559]],
    "started 5 ms before its first clack and 5 ms early, so the clack is heard at 2.4 s, not 0.564 s after",
  );
});

/** 200 samples of silence, then a sound that swells evenly to its peak over 200 samples (1000 samples a second). */
function softAttack(): Float32Array {
  return Float32Array.from({ length: 600 }, (_, i) => (i < 200 ? 0 : 0.8 * Math.min(1, (i - 200) / 200)));
}

test("a soft attack is kept whole, and the first sample played is below the audible share, so it can't pop", async () => {
  assert.equal(onsetOf({ channels: [softAttack()], sampleRate: 1000 }), 0.202, "its swell is heard from 2 ms in");
  const { out, ctx } = webAudio();
  out.unlock();
  ctx.samples = softAttack();
  out.start("song.mp3", 1, 2.4, () => undefined);
  await tick();
  const offset = ctx.sources[0]?.offset ?? Number.NaN;
  assert.equal(ms(offset), 197);
  assert.ok(Math.abs(softAttack()[Math.round(offset * 1000)] ?? 1) < 0.8 * AUDIBLE_SHARE);
});

test("only a sound's first seconds are searched: a song is not read through, and a louder later part changes nothing", () => {
  const rate = 1000;
  const song = new Float32Array((SCAN_S + 5) * rate);
  song.fill(0.005, 100, SCAN_S * rate);
  song.fill(1, SCAN_S * rate);
  assert.equal(
    onsetOf({ channels: [song], sampleRate: rate }),
    0.1,
    "its quiet intro, 1/200 of its later peak, is kept",
  );
  assert.equal(PRE_ROLL_S, 0.005);
  assert.equal(startOf(0.002), 0, "a sound heard almost at once starts at its start");
});

/** An HTMLAudio element that records how it was played. */
class FakeAudio {
  readonly HAVE_METADATA = 1;
  readonly url: string;
  readyState = 0;
  volume = 1;
  currentTime = 0;
  played = 0;
  onended: (() => void) | null = null;
  readonly #loaded: (() => void)[] = [];

  constructor(url: string) {
    this.url = url;
    madeAudio.push(this);
  }

  addEventListener(_type: "loadedmetadata", listener: () => void): void {
    this.#loaded.push(listener);
  }

  play(): Promise<void> {
    this.played += 1;
    return Promise.resolve();
  }

  pause(): void {}

  /** The file's length is known now. */
  loadMetadata(): void {
    this.readyState = this.HAVE_METADATA;
    for (const listener of this.#loaded) listener();
  }
}

const madeAudio: FakeAudio[] = [];

test("without Web Audio, a file is played from its measured onset, 5 ms early (R-037)", (t: TestContext) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  // The player reads performance.now(); a real clock would let a busy machine eat into the delay.
  let clockMs = 1000;
  t.mock.method(performance, "now", () => clockMs);
  const tick = (step: number): void => {
    clockMs += step;
    t.mock.timers.tick(step);
  };
  const page = globalThis as { Audio?: unknown };
  page.Audio = FakeAudio;
  t.after(() => delete page.Audio);
  const out = new ElementOut(new Map([["collect.mp3", 0.5637]]));
  out.start("collect.mp3", 1, out.now() + 1, () => undefined);
  tick(994);
  assert.equal(madeAudio.length, 0, "not before its time less the pre-roll");
  tick(2);
  const audio = madeAudio[0] ?? assert.fail("no element was made");
  assert.equal(audio.played, 1);
  assert.equal(audio.currentTime, 0, "its length isn't known yet");
  audio.loadMetadata();
  assert.equal(ms(audio.currentTime), 559, "sought once it is");
  out.start("collect.mp3", 1, out.now(), () => undefined);
  audio.currentTime = 2;
  tick(1);
  assert.equal(ms(audio.currentTime), 559, "played again, the loaded element is sought at once");
  out.start("click.mp3", 1, out.now(), () => undefined);
  tick(1);
  assert.equal(madeAudio[1]?.currentTime, 0, "a file with no onset known plays from its start");
});
