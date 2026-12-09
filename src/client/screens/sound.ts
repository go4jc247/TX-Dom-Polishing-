// The game's sounds, played through Web Audio so each one starts on the audio clock exactly when it is booked: the
// table books its cues there (ui/cues.ts), and a button or a refused tile plays at once. HTMLAudio lags 50-200 ms on
// iPhones, so it is only the fallback where Web Audio is missing, started by a timer at the booked time. Sound is on
// unless the player turned it off; the choice is kept, and turning it off stops everything booked. A file's silent
// lead-in is skipped, so what is booked for a moment is heard at that moment (R-012: the old pour's file had 0.56 s
// of silence before its first clack). The song at a game's end fades out when the player moves on: to the menu, or
// into the next game as its first deal starts (R-066).
//
// Background music (John, 2026-12-07): the old game's three songs, one after another round and round, quietly under
// everything, only while sound is on and the player turned music up (it starts at nothing, so nobody is surprised by
// it). Music and the sound effects (the songs at a game's end with them) each have a level, kept, from 0 to 1.
// It steps aside while a game's end song plays and comes back after. A song that could not start (the files still
// loading, or the context held until the first touch) is tried again with the next sound, so no timer keeps it going.

import type { KeyValue } from "../net/local-store.ts";
import { readKey, writeKey } from "../net/local-store.ts";
import type { CueSound, Scheduler } from "../ui/cues.ts";
import type { SoundName } from "./sound-files.ts";
import { MusicLoop } from "./music.ts";

const VOLUME: Partial<Record<SoundName, number>> = { click: 0.4, invalid: 0.8 };
const KEY = "tx42.sound";
const MUSIC_KEY = "tx42.musicVolume";
const EFFECTS_KEY = "tx42.effectsVolume";
/** The background music's level when it is turned on without one chosen: under the tiles and the buttons. */
export const MUSIC_VOLUME = 0.35;

/** A sound whose file was still loading this long after its time is dropped: it would no longer match anything. */
export const LATE_S = 0.1;
/** The most a sound is started early for the output's delay; a bigger reported delay is not trusted. */
export const MAX_LEAD_S = 0.2;
/**
 * A sound is heard from its first sample this share of its loudest (-40 dB): anything quieter before it is lead-in.
 * Low enough that a soft attack is kept whole.
 */
export const AUDIBLE_SHARE = 1 / 100;
/** Only a sound's first seconds are searched for its start (and its loudest there), so a song is not read through. */
export const SCAN_S = 2;
/**
 * A sound is started this long before its first audible sample, and that much earlier on the clock, so it is still
 * heard at its time: its first sample played is below AUDIBLE_SHARE of its peak, and starting there cannot pop.
 */
export const PRE_ROLL_S = 0.005;
/** The songs at a game's end (R-066). */
const SONGS: ReadonlySet<SoundName> = new Set(["win", "lose"]);
/** How long a song takes to fade out when the player moves on, in seconds (R-066). */
export const SONG_FADE_S = 1;
/**
 * How the music gives way at a game's end and comes back for the next game (John, 2026-12-08), in seconds: it fades to
 * silence before the end song starts, no crossing; a new game fades the end song out, a short pause, and the music
 * starts again.
 */
export const MUSIC_OUT_S = 1.5;
export const SONG_OUT_S = 2;
export const NEW_GAME_PAUSE_S = 0.8;
/** How often the HTMLAudio fallback turns a fading sound down, in milliseconds. */
export const FADE_STEP_MS = 50;

/** The samples of a decoded sound, one array per channel, and how many there are a second. */
export interface Samples {
  readonly channels: readonly Float32Array[];
  readonly sampleRate: number;
}

/**
 * How far into a sound, in seconds, it starts to be heard: its first sample at AUDIBLE_SHARE of its peak, both within
 * its first SCAN_S seconds. A sound silent all that while starts at its start.
 */
export function onsetOf(samples: Samples): number {
  const scanned = samples.channels.map((channel) => channel.subarray(0, Math.ceil(SCAN_S * samples.sampleRate)));
  let peak = 0;
  for (const channel of scanned) for (const x of channel) peak = Math.max(peak, Math.abs(x));
  if (peak === 0) return 0;
  const firsts = scanned.map((channel) => {
    const i = channel.findIndex((x) => Math.abs(x) >= peak * AUDIBLE_SHARE);
    return i < 0 ? channel.length : i;
  });
  return Math.min(...firsts) / samples.sampleRate;
}

/** Where to start playing a sound heard from `onset`: PRE_ROLL_S before it, or its start. */
export function startOf(onset: number): number {
  return Math.max(0, onset - PRE_ROLL_S);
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

/** Stops a sound: at once, or faded out over `fadeS` seconds. */
export type Stop = (fadeS?: number) => void;

/** Where sounds are played. Times are in seconds on its clock. */
export interface Output {
  now(): number;
  /** Gets the files ready to play. */
  load(urls: readonly string[]): void;
  /** Plays a file at `at` (at once if that has passed); `ended` is called once it ends. Returns what stops it. */
  start(url: string, volume: number, at: number, ended: () => void): Stop;
  /** Turns a sound it started (known by what stops it) to `volume` over `overS` seconds, from when it plays. */
  level(stop: Stop, volume: number, overS?: number): void;
}

export class Sounds implements Scheduler {
  readonly #storage: KeyValue;
  readonly #files: Readonly<Record<SoundName, string>>;
  readonly #out: Output;
  /** What stops each sound booked or playing. */
  readonly #playing = new Set<Stop>();
  /** What stops each song booked or playing. */
  readonly #songs = new Set<Stop>();
  #on: boolean;
  /** Tiles landing take turns between the two play sounds. */
  #nextPlay = false;
  /** The background songs, in the order they play. */
  readonly #music: MusicLoop;
  /** The music's level and the sound effects' level, each 0 to 1; music at 0 is off. */
  #musicLevel: number;
  #effectsLevel: number;
  /** The music's level before it was last turned off, to come back to. */
  #lastMusic = MUSIC_VOLUME;
  /** Who repaints when sound is turned on or off: the sound button and the settings sheet. */
  readonly #watchers = new Set<() => void>();

  constructor(
    storage: KeyValue,
    files: Readonly<Record<SoundName, string>>,
    out: Output,
    music: readonly string[] = [],
  ) {
    this.#storage = storage;
    this.#files = files;
    this.#out = out;
    this.#music = new MusicLoop(out, music);
    this.#on = readKey(storage, KEY) !== "off";
    this.#musicLevel = levelOf(readKey(storage, MUSIC_KEY), 0);
    this.#effectsLevel = levelOf(readKey(storage, EFFECTS_KEY), 1);
    if (this.#on) out.load(Object.values(files));
    this.#loopMusic();
  }

  get on(): boolean {
    return this.#on;
  }

  set on(value: boolean) {
    this.#on = value;
    if (value) this.#out.load(Object.values(this.#files));
    else for (const stop of [...this.#playing]) stop();
    writeKey(this.#storage, KEY, value ? "on" : "off");
    if (value) this.#loopMusic();
    else this.#music.stop(0);
    this.#told();
  }

  /** Calls `repaint` whenever sound is turned on or off, or a level changes, wherever from. */
  watch(repaint: () => void): void {
    this.#watchers.add(repaint);
  }

  /** Whether background music plays (while sound is on): its level is above nothing. */
  get music(): boolean {
    return this.#musicLevel > 0;
  }

  /** Music on comes back at its last level (or MUSIC_VOLUME); off turns it to nothing. */
  set music(value: boolean) {
    this.musicLevel = value ? this.#lastMusic : 0;
  }

  get musicLevel(): number {
    return this.#musicLevel;
  }

  /** The music's level, kept; a playing song turns to it at once, and at nothing it fades out. */
  set musicLevel(value: number) {
    const level = levelOf(String(value), 0);
    this.#musicLevel = level;
    if (level > 0) this.#lastMusic = level;
    writeKey(this.#storage, MUSIC_KEY, String(level));
    if (level === 0) this.#music.stop(SONG_FADE_S);
    else if (this.#music.playing) this.#music.level(level);
    else this.#loopMusic();
    this.#told();
  }

  get effectsLevel(): number {
    return this.#effectsLevel;
  }

  /** The sound effects' level (the tiles, the buttons, the songs at a game's end), kept; at nothing none play. */
  set effectsLevel(value: number) {
    this.#effectsLevel = levelOf(String(value), 1);
    writeKey(this.#storage, EFFECTS_KEY, String(this.#effectsLevel));
    this.#told();
  }

  #told(): void {
    for (const watcher of this.#watchers) watcher();
  }

  now(): number {
    return this.#out.now();
  }

  /** Plays a sound now. */
  play(name: SoundName): void {
    this.#start(name, this.#out.now());
    this.#loopMusic();
  }

  /**
   * Fades out the song at a game's end, if one is booked or playing (R-066); after it, a short pause, and the music
   * starts again (John, 2026-12-08: no crossing, so a new game feels like one).
   */
  fadeSongs(): void {
    const songs = [...this.#songs];
    for (const stop of songs) stop(SONG_OUT_S);
    this.#songs.clear();
    if (songs.length > 0) this.#loopMusic({ fadeIn: false, at: this.#out.now() + SONG_OUT_S + NEW_GAME_PAUSE_S });
  }

  /**
   * Books a cue's sound at `at` on the clock; a landing takes the next of the two clicks. A deal starts the next game
   * or hand, so the last game's song fades out (R-066).
   */
  book(sound: CueSound, at: number): () => void {
    if (sound === "shuffle") this.fadeSongs();
    this.#loopMusic();
    // a game's end song is not taken back with the moves: it may wait for the music to fade, and a new game fades it
    if (sound === "win" || sound === "lose") {
      this.#start(sound, at);
      return () => undefined;
    }
    if (sound !== "landed") return this.#start(sound, at);
    this.#nextPlay = !this.#nextPlay;
    return this.#start(this.#nextPlay ? "play1" : "play3", at);
  }

  #start(name: SoundName, at: number): () => void {
    const song = SONGS.has(name);
    // a game's end song is music as much as an effect: it plays at the louder of the two levels (John)
    const level = song ? Math.max(this.#effectsLevel, this.#musicLevel) : this.#effectsLevel;
    if (!this.#on || level === 0) return () => undefined;
    // the music fades to silence first, and only then the end song starts (John: no crossing)
    const after = song && this.#music.playing ? Math.max(at, this.#out.now() + MUSIC_OUT_S) : at;
    if (song) this.#music.stop(MUSIC_OUT_S);
    let stop: Stop = () => undefined;
    stop = this.#out.start(this.#files[name], (VOLUME[name] ?? 1) * level, after, () => {
      this.#playing.delete(stop);
      if (song && this.#songs.delete(stop)) this.#loopMusic({ fadeIn: true });
    });
    this.#playing.add(stop);
    if (song) this.#songs.add(stop);
    return () => stop();
  }

  /** Plays the music, unless it plays, music or sound is off, or a game's end song plays; maybe faded in, or later. */
  #loopMusic(how: { readonly fadeIn?: boolean; readonly at?: number } = {}): void {
    if (!this.#on || !this.music || this.#songs.size > 0) return;
    this.#music.play(this.#musicLevel, how);
  }
}

/** A kept level read back: a number from 0 to 1, or `otherwise` for anything else (nothing kept, or garbled). */
export function levelOf(text: string | null, otherwise: number): number {
  const value = text === null || text.trim() === "" ? Number.NaN : Number(text);
  return Number.isFinite(value) && value >= 0 && value <= 1 ? value : otherwise;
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
  readonly #levels = new WeakMap<Stop, (volume: number, overS: number) => void>();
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

  level(stop: Stop, volume: number, overS = 0): void {
    this.#levels.get(stop)?.(volume, overS);
  }

  start(url: string, volume: number, at: number, ended: () => void): Stop {
    let stopped = false;
    let level = volume;
    let fadeIn = 0;
    let source: { node: AudioBufferSourceNode; gain: GainNode } | null = null;
    void this.#buffer(url).then((file) => {
      const now = this.#ctx.currentTime;
      if (stopped || file === null || this.#ctx.state !== "running" || now - at > LATE_S) {
        ended();
        return;
      }
      const node = this.#ctx.createBufferSource();
      node.buffer = file.buffer;
      const gain = this.#ctx.createGain();
      gain.gain.value = level;
      if (fadeIn > 0) this.#ramp(gain, { from: 0, to: level, at: Math.max(at, now), overS: fadeIn });
      node.connect(gain).connect(this.#ctx.destination);
      node.onended = () => ended();
      const from = startOf(file.onset);
      node.start(Math.max(at - this.#lead() - (file.onset - from), now), from);
      source = { node, gain };
    });
    const stop: Stop = (fadeS = 0) => {
      if (stopped && fadeS > 0) return;
      stopped = true;
      if (source !== null) this.#stop(source.node, source.gain, fadeS);
    };
    this.#levels.set(stop, (to, overS) => {
      level = to;
      if (source === null) fadeIn = overS;
      else if (stopped) return;
      else if (overS > 0)
        this.#ramp(source.gain, { from: source.gain.gain.value, to, at: this.#ctx.currentTime, overS });
      else source.gain.gain.value = to;
    });
    return stop;
  }

  /** Stops a playing sound at once, or turns it down to nothing over `fadeS` seconds and stops it then. */
  /** Turns `gain` from one level to another over a while, from `at` on the context's clock. */
  #ramp(
    gain: GainNode,
    how: { readonly from: number; readonly to: number; readonly at: number; readonly overS: number },
  ): void {
    gain.gain.setValueAtTime(how.from, how.at);
    gain.gain.linearRampToValueAtTime(how.to, how.at + how.overS);
  }

  #stop(node: AudioBufferSourceNode, gain: GainNode, fadeS: number): void {
    if (fadeS <= 0) {
      node.stop();
      return;
    }
    const now = this.#ctx.currentTime;
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + fadeS);
    node.stop(now + fadeS);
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

/**
 * The fallback: one HTMLAudio element per file, started by a timer at the sound's time on the page's clock. It cannot
 * read the samples, so it is given where each file's sound starts (sound-onsets.ts), and plays it from there.
 */
export class ElementOut implements Output {
  readonly #audio = new Map<string, HTMLAudioElement>();
  readonly #levels = new WeakMap<Stop, (volume: number, overS: number) => void>();
  /** Where each file's sound starts, in seconds, by its URL. */
  readonly #onsets: ReadonlyMap<string, number>;

  constructor(onsets: ReadonlyMap<string, number>) {
    this.#onsets = onsets;
  }

  now(): number {
    return performance.now() / 1000;
  }

  load(): void {
    // Each element loads its file when first played.
  }

  level(stop: Stop, volume: number, overS = 0): void {
    this.#levels.get(stop)?.(volume, overS);
  }

  start(url: string, volume: number, at: number, ended: () => void): Stop {
    let level = volume;
    let audio: HTMLAudioElement | null = null;
    let fading: ReturnType<typeof setInterval> | undefined;
    const onset = this.#onsets.get(url) ?? 0;
    const from = startOf(onset);
    const timer = setTimeout(
      () => {
        const element = this.#audio.get(url) ?? new Audio(url);
        this.#audio.set(url, element);
        element.volume = level;
        // A file whose length isn't known yet can't be sought into: seek once it is.
        const seek = (): void => {
          element.currentTime = from;
        };
        if (element.readyState >= element.HAVE_METADATA) seek();
        else element.addEventListener("loadedmetadata", seek, { once: true });
        element.onended = () => ended();
        element.play().catch(() => ended());
        audio = element;
      },
      Math.max(0, (at - (onset - from) - this.now()) * 1000),
    );
    const stop: Stop = (fadeS = 0) => {
      clearTimeout(timer);
      if (fading !== undefined && fadeS > 0) return;
      clearInterval(fading);
      if (audio === null || fadeS <= 0) {
        audio?.pause();
        ended();
        return;
      }
      fading = this.#fade(audio, fadeS, ended);
    };
    // the fallback turns its level at once: an element's volume can't ramp smoothly everywhere
    this.#levels.set(stop, (to) => {
      level = to;
      if (audio !== null && fading === undefined) audio.volume = to;
    });
    return stop;
  }

  /** Turns a playing element down to nothing over `fadeS` seconds, then pauses it. Returns the timer doing it. */
  #fade(audio: HTMLAudioElement, fadeS: number, ended: () => void): ReturnType<typeof setInterval> {
    const from = audio.volume;
    const start = this.now();
    const timer = setInterval(() => {
      const left = 1 - (this.now() - start) / fadeS;
      if (left > 0) {
        audio.volume = from * left;
        return;
      }
      clearInterval(timer);
      audio.pause();
      ended();
    }, FADE_STEP_MS);
    return timer;
  }
}

/**
 * The page's sound output: Web Audio, resumed by any press or key while it isn't running, or HTMLAudio without it,
 * playing each file from `onsets` (where its sound starts, by URL). Every browser the build targets (Safari 16 on) has
 * the unprefixed AudioContext, so the fallback is only for a browser with Web Audio turned off.
 */
export function pageOutput(page: Window & typeof globalThis, onsets: ReadonlyMap<string, number>): Output {
  if (typeof page.AudioContext !== "function") return new ElementOut(onsets);
  const out = new WebAudioOut(new page.AudioContext(), (url) => fetch(url).then((r) => r.arrayBuffer()));
  const unlock = (): void => out.unlock();
  page.addEventListener("pointerdown", unlock, true);
  page.addEventListener("keydown", unlock, true);
  return out;
}
