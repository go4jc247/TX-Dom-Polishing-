// The game's sound files (the old game's): a tile landing (two clicks), the shuffle, a button, a tile that can't be
// played, the songs at a game's end, and the three background songs (MUSIC, loaded only once music is turned on).
// The build gives each one a hashed URL. Where each one's sound starts was measured by tools/onsets.ts
// (sound-onsets.ts).

import { ONSETS } from "./sound-onsets.ts";
import click from "../../../assets/audio/sfx-click.mp3";
import invalid from "../../../assets/audio/sfx-invalid.mp3";
import play1 from "../../../assets/audio/sfx-play1.mp3";
import play3 from "../../../assets/audio/sfx-play3.mp3";
import shuffle from "../../../assets/audio/sfx-shuffle.mp3";
import lose from "../../../assets/audio/lose-song.mp3";
import win from "../../../assets/audio/win-song.mp3";
import bgm1 from "../../../assets/audio/bgm1.mp3";
import bgm2 from "../../../assets/audio/bgm2.mp3";
import bgm3 from "../../../assets/audio/bgm3.mp3";

export const FILES = { click, invalid, play1, play3, shuffle, lose, win } as const;
export type SoundName = keyof typeof FILES;
/** The background songs, by name, in the order they play round (John). */
const SONGS = { bgm1, bgm2, bgm3 } as const;
export const MUSIC: readonly string[] = Object.values(SONGS);

/** Where each file's sound starts, in seconds, by its URL: for the HTMLAudio fallback, which can't measure it. */
export const ONSET_BY_URL: ReadonlyMap<string, number> = new Map(
  Object.entries({ ...FILES, ...SONGS }).map(([name, url]) => [url, ONSETS[name]?.onset ?? 0]),
);
