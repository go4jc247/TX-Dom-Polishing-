// The sound player's test doubles: a file for every sound, and an output that records what it is asked to play.

import type { Output, Stop } from "../../../src/client/screens/sound.ts";
import type { SoundName } from "../../../src/client/screens/sound-files.ts";

export const FILES: Record<SoundName, string> = {
  click: "click.mp3",
  invalid: "invalid.mp3",
  play1: "play1.mp3",
  play3: "play3.mp3",
  shuffle: "shuffle.mp3",
  lose: "lose.mp3",
  win: "win.mp3",
};

/** An output that records what it is asked to play. */
export class FakeOutput implements Output {
  time = 3;
  readonly loads: string[][] = [];
  readonly started: { url: string; volume: number; at: number; stopped: boolean; fade: number; ended: () => void }[] =
    [];

  now(): number {
    return this.time;
  }

  load(urls: readonly string[]): void {
    this.loads.push([...urls]);
  }

  /** The levels each started sound was turned to since, by its index in `started`. */
  readonly levels = new Map<number, number>();
  readonly #stops: Stop[] = [];

  /** The level and length of each fade asked for, by its sound's index in `started`. */
  readonly fades = new Map<number, [number, number]>();

  level(stop: Stop, volume: number, overS = 0): void {
    const i = this.#stops.indexOf(stop);
    this.levels.set(i, volume);
    if (overS > 0) this.fades.set(i, [volume, overS]);
  }

  start(url: string, volume: number, at: number, ended: () => void): Stop {
    const entry = { url, volume, at, stopped: false, fade: 0, ended };
    this.started.push(entry);
    const stop: Stop = (fadeS = 0) => {
      entry.stopped = true;
      entry.fade = fadeS;
    };
    this.#stops.push(stop);
    return stop;
  }
}
