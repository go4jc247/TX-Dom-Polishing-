// The game's sound files (the old game's): a tile landing (two clicks), the shuffle, a trick collected, a button, a
// tile that can't be played, and the songs at a game's end. The build gives each one a hashed URL. Where each one's
// sound starts was measured by tools/onsets.ts (sound-onsets.ts).

import { ONSETS } from "./sound-onsets.ts";
import click from "../../../assets/audio/sfx-click.mp3";
import collect from "../../../assets/audio/sfx-collect.mp3";
import invalid from "../../../assets/audio/sfx-invalid.mp3";
import play1 from "../../../assets/audio/sfx-play1.mp3";
import play3 from "../../../assets/audio/sfx-play3.mp3";
import shuffle from "../../../assets/audio/sfx-shuffle.mp3";
import lose from "../../../assets/audio/lose-song.mp3";
import win from "../../../assets/audio/win-song.mp3";

export const FILES = { click, collect, invalid, play1, play3, shuffle, lose, win } as const;
export type SoundName = keyof typeof FILES;

/** Where each file's sound starts, in seconds, by its URL: for the HTMLAudio fallback, which can't measure it. */
export const ONSET_BY_URL: ReadonlyMap<string, number> = new Map(
  Object.entries(FILES).map(([name, url]) => [url, ONSETS[name]?.onset ?? 0]),
);
