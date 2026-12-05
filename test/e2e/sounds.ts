// Which of the game's sound files the page starts through Web Audio, by name (sfx-shuffle, sfx-play1, ...): the page's
// fetch, decodeAudioData and buffer-source start are wrapped to note each file's name as it is decoded and played.
// Install it after the page loads and before the first press, which is when the page fetches and decodes its sounds.
// noteStops adds how each sound is stopped: at once, or turned down over a time first (R-066).

import type { Page } from "playwright";

interface Noted {
  __played: string[];
  /** Each decoded file's name, so noteStops can name what stops. */
  __names: WeakMap<AudioBuffer, string>;
  __stops: Stopped[];
  __noteStop: (source: AudioBufferSourceNode, what: Stopped["what"], until: number) => void;
}

/** A sound the page started stopping, began turning down, or that ended: by name, at its audio clock's time. */
export interface Stopped {
  readonly name: string;
  readonly what: "stop" | "fade" | "ended";
  readonly at: number;
  /** For a stop, how long after `at` it was set to stop; for a fade, how long it takes to reach nothing. */
  readonly overS: number;
}

/** Starts noting the sounds the page plays. */
export async function noteSounds(page: Page): Promise<void> {
  await page.evaluate(() => {
    const noted = window as unknown as Window & Noted;
    noted.__played = [];
    const urlOf = new WeakMap<ArrayBuffer, string>();
    noted.__names = new WeakMap<AudioBuffer, string>();
    const nameOf = noted.__names;
    const read = Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer = function (this: Response): Promise<ArrayBuffer> {
      const url = this.url;
      return read.call(this).then((bytes) => {
        if (url.endsWith(".mp3")) urlOf.set(bytes, url);
        return bytes;
      });
    };
    const decode = BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData = function (
      this: BaseAudioContext,
      bytes: ArrayBuffer,
    ): Promise<AudioBuffer> {
      const url = urlOf.get(bytes) ?? "";
      return decode.call(this, bytes).then((buffer) => {
        nameOf.set(buffer, /([\w-]+?)-[A-Z0-9]+\.mp3$/.exec(url)?.[1] ?? url);
        return buffer;
      });
    } as typeof decode;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (
      this: AudioBufferSourceNode,
      ...args: Parameters<typeof start>
    ): void {
      noted.__played.push(this.buffer === null ? "" : (nameOf.get(this.buffer) ?? ""));
      start.apply(this, args);
    };
  });
}

/** The sounds played since noting began or was last taken, by name, and forgets them. */
export async function takeSounds(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as Window & Noted).__played.splice(0));
}

/** Runs in the page: starts the list of stops, and the way each wrapper below notes one. */
function startNotingStops(): void {
  const noted = window as unknown as Window & Noted;
  noted.__stops = [];
  noted.__noteStop = (source, what, until) => {
    const name = source.buffer === null ? "" : (noted.__names.get(source.buffer) ?? "");
    const at = source.context.currentTime;
    noted.__stops.push({ name, what, at, overS: Math.max(0, until - at) });
  };
}

/** Runs in the page: notes a turn-down to nothing on the gain a buffer source plays through. */
function noteFades(): void {
  const noted = window as unknown as Window & Noted;
  const sourceOf = new WeakMap<AudioParam, AudioBufferSourceNode>();
  const connect = AudioNode.prototype.connect as (this: AudioNode, ...args: unknown[]) => unknown;
  AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]): unknown {
    const [to] = args;
    if (this instanceof AudioBufferSourceNode && to instanceof GainNode) sourceOf.set(to.gain, this);
    return connect.apply(this, args);
  } as typeof AudioNode.prototype.connect;
  const ramp = AudioParam.prototype.linearRampToValueAtTime;
  AudioParam.prototype.linearRampToValueAtTime = function (this: AudioParam, value: number, end: number) {
    const source = sourceOf.get(this);
    if (source !== undefined && value === 0) noted.__noteStop(source, "fade", end);
    return ramp.call(this, value, end);
  };
}

/** Runs in the page: notes a buffer source's stop and when it is set to take effect, and its end. */
function noteEnds(): void {
  const noted = window as unknown as Window & Noted;
  const stop = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.stop = function (this: AudioBufferSourceNode, when?: number): void {
    noted.__noteStop(this, "stop", when ?? 0);
    stop.call(this, when);
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...args: Parameters<typeof start>) {
    this.addEventListener("ended", () => noted.__noteStop(this, "ended", 0));
    start.apply(this, args);
  };
}

/**
 * Starts noting how the page stops its sounds (install after noteSounds): a buffer source's stop and when it is set to
 * take effect, a turn-down to nothing on the gain the source plays through, and the source's end.
 */
export async function noteStops(page: Page): Promise<void> {
  for (const install of [startNotingStops, noteFades, noteEnds]) await page.evaluate(install);
}

/** The stops, fades and ends noted since noting began or was last taken, and forgets them. */
export async function takeStops(page: Page): Promise<Stopped[]> {
  return page.evaluate(() => (window as unknown as Window & Noted).__stops.splice(0));
}
