// The background music's loop (John, R-070): the old game's songs one after another, round and round, on the sound
// player's output. The sound player (sound.ts) decides when it plays and how loud; this keeps the song going: it
// starts the next song when one ends, starts one later when asked (a new game, after a pause), fades one in when the
// music comes back after a game's end song played out (John, 2026-12-08), and leaves a song that could not start
// (files still loading, or the context held until the first touch) to be tried again with the next sound, so no timer
// keeps it going.

import type { Output, Stop } from "./sound.ts";

/** A song that ended sooner than this after it was started never played (dropped while loading or held). */
export const MUSIC_DROPPED_S = 1;
/** How long the music takes to come back in after a game's end song played to its end, in seconds. */
export const MUSIC_FADE_IN_S = 2;

export class MusicLoop {
  readonly #out: Output;
  readonly #songs: readonly string[];
  #track = 0;
  /** What stops the song playing, or null while none is. */
  #stop: Stop | null = null;
  #level = 0;

  constructor(out: Output, songs: readonly string[]) {
    this.#out = out;
    this.#songs = songs;
  }

  get playing(): boolean {
    return this.#stop !== null;
  }

  /** Plays the next song at `level` unless one plays: brought in from silence with `fadeIn`, at `at` (else now). */
  play(level: number, how: { readonly fadeIn?: boolean; readonly at?: number } = {}): void {
    this.#level = level;
    const url = this.#songs[this.#track];
    if (url === undefined || this.#stop !== null) return;
    this.#out.load(this.#songs);
    const startedAt = Math.max(how.at ?? 0, this.#out.now());
    const stop: Stop = this.#out.start(url, level, startedAt, () => {
      if (this.#stop !== stop) return;
      this.#stop = null;
      if (this.#out.now() - startedAt < MUSIC_DROPPED_S) return;
      this.#track = (this.#track + 1) % this.#songs.length;
      this.play(this.#level);
    });
    this.#stop = stop;
    if (how.fadeIn === true) this.#out.level(stop, level, MUSIC_FADE_IN_S);
  }

  /** The song playing turned to `level` at once. */
  level(level: number): void {
    this.#level = level;
    if (this.#stop !== null) this.#out.level(this.#stop, level);
  }

  /** Stops the song playing, fading it over `fadeS` seconds. */
  stop(fadeS: number): void {
    const stop = this.#stop;
    this.#stop = null;
    stop?.(fadeS);
  }
}
