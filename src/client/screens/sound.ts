// The game's sounds, played through Web Audio so each one starts on the audio clock exactly when it is booked: the
// table books its cues there (ui/cues.ts), and a button or a refused tile plays at once. HTMLAudio lags 50-200 ms on
// iPhones, so it is only the fallback where Web Audio is missing, started by a timer at the booked time. Sound is on
// unless the player turned it off; the choice is kept, and turning it off stops everything booked. A file's silent
// lead-in is skipped, so what is booked for a moment is heard at that moment (R-037: the pour's file is 0.56 s of
// silence before its first clack).

import type { KeyValue } from "../net/local-store.ts";
import { readKey, writeKey } from "../net/local-store.ts";
import type { CueSound, Scheduler } from "../ui/cues.ts";
import type { SoundName } from "./sound-files.ts";

const VOLUME: Partial<Record<SoundName, number>> = { click: 0.4, invalid: 0.8 };
const KEY = "tx42.sound";
/** A sound whose file was still loading this long after its time is dropped: it would no longer match anything. */
export const LATE_S = 0.1;
/** The most a sound is started early for the output's delay; a bigger reported delay is not trusted. */
export const MAX_LEAD_S = 0.2;
/** A sound is heard from its first sample this share of its loudest: anything quieter before it is lead-in. */
export const AUDIBLE_SHARE = 1 / 16;

/** The samples of a decoded sound, one array per channel, and how many there are a second. */
export interface Samples {
  readonly channels: readonly Float32Array[];
  readonly sampleRate: number;
}

/** How far into a sound, in seconds, it starts to be heard: its first sample at AUDIBLE_SHARE of its peak. */
export function onsetOf(samples: Samples): number {
  let peak = 0;
  for (const channel of samples.channels) for (const x of channel) peak = Math.max(peak, Math.abs(x));
  if (peak === 0) return 0;
  const firsts = samples.channels.map((channel) => {
    const i = channel.findIndex((x) => Math.abs(x) >= peak * AUDIBLE_SHARE);
    return i < 0 ? channel.length : i;
  });
  return Math.min(...firsts) / samples.sampleRate;
}

/** A decoded file and where in it its sound starts. */
interface Loaded {
  readonly buffer: AudioBuffer;
  readonly onset: number;
}

function loaded(buffer: AudioBuffer): Loaded {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  return { buffer, onset: onsetOf({ channels, sampleRate: buffer.sampleRate }) };
}

/** Where sounds are played. Times are in seconds on its clock. */
export interface Output {
  now(): number;
  /** Gets the files ready to play. */
  load(urls: readonly string[]): void;
  /** Plays a file at `at` (at once if that has passed); `ended` is called once it ends. Returns what stops it. */
  start(url: string, volume: number, at: number, ended: () => void): () => void;
}

export class Sounds implements Scheduler {
  readonly #storage: KeyValue;
  readonly #files: Readonly<Record<SoundName, string>>;
  readonly #out: Output;
  /** What stops each sound booked or playing. */
  readonly #playing = new Set<() => void>();
  #on: boolean;
  /** Tiles landing take turns between the two play sounds. */
  #nextPlay = false;

  constructor(storage: KeyValue, files: Readonly<Record<SoundName, string>>, out: Output) {
    this.#storage = storage;
    this.#files = files;
    this.#out = out;
    this.#on = readKey(storage, KEY) !== "off";
    if (this.#on) out.load(Object.values(files));
  }

  get on(): boolean {
    return this.#on;
  }

  set on(value: boolean) {
    this.#on = value;
    if (value) this.#out.load(Object.values(this.#files));
    else for (const stop of [...this.#playing]) stop();
    writeKey(this.#storage, KEY, value ? "on" : "off");
  }

  now(): number {
    return this.#out.now();
  }

  /** Plays a sound now. */
  play(name: SoundName): void {
    this.#start(name, this.#out.now());
  }

  /** Books a cue's sound at `at` on the clock; a landing takes the next of the two clicks. */
  book(sound: CueSound, at: number): () => void {
    if (sound !== "landed") return this.#start(sound, at);
    this.#nextPlay = !this.#nextPlay;
    return this.#start(this.#nextPlay ? "play1" : "play3", at);
  }

  #start(name: SoundName, at: number): () => void {
    if (!this.#on) return () => undefined;
    let stop: () => void = () => undefined;
    stop = this.#out.start(this.#files[name], VOLUME[name] ?? 1, at, () => this.#playing.delete(stop));
    this.#playing.add(stop);
    return stop;
  }
}

/** Fetches a file's bytes. */
export type Fetch = (url: string) => Promise<ArrayBuffer>;

/**
 * One AudioContext. Each file is fetched and decoded once, after the context is unlocked; each sound is a buffer source
 * through its own gain, started at its time on the context's clock. Nothing plays while the context is not running
 * (before the first touch, or while the system holds it), so nothing piles up to play at once when it runs again.
 */
export class WebAudioOut implements Output {
  readonly #ctx: AudioContext;
  readonly #fetch: Fetch;
  readonly #buffers = new Map<string, Promise<Loaded | null>>();
  readonly #wanted = new Set<string>();
  #unlocked = false;

  constructor(ctx: AudioContext, fetch: Fetch) {
    this.#ctx = ctx;
    this.#fetch = fetch;
  }

  now(): number {
    return this.#ctx.currentTime;
  }

  load(urls: readonly string[]): void {
    for (const url of urls) this.#wanted.add(url);
    if (this.#unlocked) for (const url of urls) void this.#buffer(url);
  }

  /**
   * Resumes the context when it isn't running; iOS lets it run only from inside a touch or key press, and holds it
   * again when the app goes to the background, so every press calls this. The first one loads the files wanted.
   */
  unlock(): void {
    if (this.#ctx.state !== "running") this.#ctx.resume().catch(() => undefined);
    if (this.#unlocked) return;
    this.#unlocked = true;
    for (const url of this.#wanted) void this.#buffer(url);
  }

  /** How long after its clock time a sound is heard (the output's delay), so it can start that much earlier. */
  #lead(): number {
    const latency = this.#ctx.outputLatency;
    return typeof latency === "number" && latency > 0 ? Math.min(latency, MAX_LEAD_S) : 0;
  }

  start(url: string, volume: number, at: number, ended: () => void): () => void {
    let stopped = false;
    let source: AudioBufferSourceNode | null = null;
    void this.#buffer(url).then((file) => {
      const now = this.#ctx.currentTime;
      if (stopped || file === null || this.#ctx.state !== "running" || now - at > LATE_S) {
        ended();
        return;
      }
      const node = this.#ctx.createBufferSource();
      node.buffer = file.buffer;
      const gain = this.#ctx.createGain();
      gain.gain.value = volume;
      node.connect(gain).connect(this.#ctx.destination);
      node.onended = () => ended();
      node.start(Math.max(at - this.#lead(), now), file.onset);
      source = node;
    });
    return () => {
      stopped = true;
      source?.stop();
    };
  }

  #buffer(url: string): Promise<Loaded | null> {
    const had = this.#buffers.get(url);
    if (had !== undefined) return had;
    const loading = this.#fetch(url)
      .then((bytes) => this.#ctx.decodeAudioData(bytes))
      .then(loaded)
      .catch(() => null);
    this.#buffers.set(url, loading);
    return loading;
  }
}

/** The fallback: one HTMLAudio element per file, started by a timer at the sound's time on the page's clock. */
export class ElementOut implements Output {
  readonly #audio = new Map<string, HTMLAudioElement>();

  now(): number {
    return performance.now() / 1000;
  }

  load(): void {
    // Each element loads its file when first played.
  }

  start(url: string, volume: number, at: number, ended: () => void): () => void {
    let audio: HTMLAudioElement | null = null;
    const timer = setTimeout(
      () => {
        audio = this.#audio.get(url) ?? new Audio(url);
        this.#audio.set(url, audio);
        audio.volume = volume;
        audio.currentTime = 0;
        audio.onended = () => ended();
        audio.play().catch(() => ended());
      },
      Math.max(0, (at - this.now()) * 1000),
    );
    return () => {
      clearTimeout(timer);
      audio?.pause();
      ended();
    };
  }
}

/** The page's sound output: Web Audio, resumed by any press or key while it isn't running, or HTMLAudio without it. */
export function pageOutput(page: Window & typeof globalThis): Output {
  if (typeof page.AudioContext !== "function") return new ElementOut();
  const out = new WebAudioOut(new page.AudioContext(), (url) => fetch(url).then((r) => r.arrayBuffer()));
  const unlock = (): void => out.unlock();
  page.addEventListener("pointerdown", unlock, true);
  page.addEventListener("keydown", unlock, true);
  return out;
}
