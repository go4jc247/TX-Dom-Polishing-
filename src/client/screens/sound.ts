// The game's sounds (the old game's files): a tile landing, the shuffle, a trick collected, a button, a tile that can't
// be played, and the songs at a game's end. Sound is on unless the player turned it off; the choice is kept.

import click from "../../../assets/audio/sfx-click.mp3";
import collect from "../../../assets/audio/sfx-collect.mp3";
import invalid from "../../../assets/audio/sfx-invalid.mp3";
import play1 from "../../../assets/audio/sfx-play1.mp3";
import play3 from "../../../assets/audio/sfx-play3.mp3";
import shuffle from "../../../assets/audio/sfx-shuffle.mp3";
import lose from "../../../assets/audio/lose-song.mp3";
import win from "../../../assets/audio/win-song.mp3";
import type { KeyValue } from "../net/local-store.ts";

const FILES = { click, collect, invalid, play1, play3, shuffle, lose, win } as const;
export type SoundName = keyof typeof FILES;

const VOLUME: Partial<Record<SoundName, number>> = { click: 0.4, invalid: 0.8 };
const KEY = "tx42.sound";

export class Sounds {
  readonly #storage: KeyValue;
  readonly #audio = new Map<SoundName, HTMLAudioElement>();
  #on: boolean;
  /** Tiles landing take turns between the two play sounds. */
  #nextPlay = false;

  constructor(storage: KeyValue) {
    this.#storage = storage;
    this.#on = read(storage) !== "off";
  }

  get on(): boolean {
    return this.#on;
  }

  set on(value: boolean) {
    this.#on = value;
    if (!value) for (const audio of this.#audio.values()) audio.pause();
    try {
      this.#storage.setItem(KEY, value ? "on" : "off");
    } catch {
      // Storage is off: the choice lasts as long as the page.
    }
  }

  play(name: SoundName): void {
    if (!this.#on) return;
    const audio = this.#audio.get(name) ?? new Audio(FILES[name]);
    this.#audio.set(name, audio);
    audio.volume = VOLUME[name] ?? 1;
    audio.currentTime = 0;
    audio.play().catch(() => undefined);
  }

  /** A tile landing on the table. */
  landed(): void {
    this.#nextPlay = !this.#nextPlay;
    this.play(this.#nextPlay ? "play1" : "play3");
  }
}

function read(storage: KeyValue): string | null {
  try {
    return storage.getItem(KEY);
  } catch {
    return null;
  }
}
