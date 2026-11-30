// When the table's sounds play (R-012). A sound belongs to a moment in the moves the stage made for a frame: the
// shuffle as the deal leaves the pile, a click as a played tile lands, a click as each of a trick's tiles drops into
// the trick history and the collect as the last one does, and the song at the game's end. The tile layer books each
// cue on the audio clock when it starts the moves, so a sound plays when its tile gets there and not on a timer of its
// own; a run cut short takes back the cues not yet heard. This file only decides the cues and their times; the clock is behind `Scheduler`.

import { teamOf } from "../../engine/seats.ts";
import type { GameEvent } from "../../engine/t42/state.ts";
import type { Cast, Step } from "./stage.ts";
import { stepMs } from "./stage.ts";
import type { Table } from "./table.ts";

/** The table's sounds. A landing takes turns between two clicks; the player picks which. */
export type CueSound = "shuffle" | "landed" | "collect" | "win" | "lose";

/**
 * When in its step a cue plays: as the first of its elements starts to move, as its element lands, or as the last of
 * its elements lands (they have gathered where they go). With no elements it plays as the step starts.
 */
export type Moment = "start" | "land" | "gathered";

export interface Cue {
  readonly sound: CueSound;
  /** The step it belongs to, by index. */
  readonly step: number;
  /** The elements whose moves it follows. */
  readonly ids: readonly number[];
  readonly at: Moment;
}

/** A cue's sound and when it plays, in milliseconds from the start of the run at its pace. */
export interface Timed {
  readonly sound: CueSound;
  readonly ms: number;
}

/**
 * The clock sounds are booked on. `now` and `at` are in seconds on that clock; `book` returns what takes the sound
 * back if it has not played yet.
 */
export interface Scheduler {
  now(): number;
  book(sound: CueSound, at: number): () => void;
}

/** A cue due within this many milliseconds when its run is cut short has as good as happened, and is kept. */
export const DUE_MS = 17;

/** The cues for a frame's moves: `cast` is what the steps leave drawn, `table` the frame's table. */
export function cuesFor(event: GameEvent | null, table: Table, cast: Cast, steps: readonly Step[]): Cue[] {
  const step = steps.length - 1;
  const last = steps[step];
  const cues = event === null || last === undefined ? [] : cuesOf(event, table, cast, last);
  return cues.map((cue) => ({ ...cue, step }));
}

/**
 * The event's cues in the last step of its moves, if it makes a sound. A trick taken clicks as each of its tiles lands
 * in the trick history, and is collected as the last one lands.
 */
function cuesOf(event: GameEvent, table: Table, cast: Cast, last: Step): Omit<Cue, "step">[] {
  switch (event.type) {
    case "dealt":
      return [{ sound: "shuffle", ids: last.map((m) => m.id), at: "start" }];
    case "played":
      return [{ sound: "landed", ids: idsOf(cast, [event.tile]), at: "land" }];
    case "trickWon": {
      const ids = idsOf(cast, lastTrick(table));
      return [
        { sound: "collect", ids, at: "gathered" },
        ...ids.map((id) => ({ sound: "landed" as const, ids: [id], at: "land" as const })),
      ];
    }
    case "gameEnded":
      return [{ sound: event.winner === teamOf(table.seat) ? "win" : "lose", ids: [], at: "start" }];
    default:
      return [];
  }
}

function idsOf(cast: Cast, keys: readonly string[]): number[] {
  return keys.flatMap((k) => cast.ids.get(k) ?? []);
}

/** The tiles of the trick just taken. */
function lastTrick(table: Table): string[] {
  return table.tricks.at(-1)?.plays.map((p) => p.tile) ?? [];
}

/**
 * Each cue's time in a run of the steps at `speed`: when its step starts, plus its moment in the step, divided by the
 * speed. With reduced motion the steps take no time, so every cue plays at once. (Catching up is quiet: playback.ts.)
 */
export function cueTimes(steps: readonly Step[], cues: readonly Cue[], speed: number, reduced: boolean): Timed[] {
  if (reduced) return cues.map((c) => ({ sound: c.sound, ms: 0 }));
  const starts = steps.map((_, i) => steps.slice(0, i).reduce((sum, s) => sum + stepMs(s), 0));
  return cues.map((c) => ({ sound: c.sound, ms: ((starts[c.step] ?? 0) + momentOf(steps[c.step] ?? [], c)) / speed }));
}

/** The cue's moment in its step, in milliseconds at the usual pace. Elements that don't move are not waited for. */
function momentOf(step: Step, cue: Cue): number {
  const moves = cue.ids.flatMap((id) => step[id] ?? []);
  const moving = moves.filter((m) => m.ms > 0);
  if (moving.length === 0) return 0;
  if (cue.at === "start") return Math.min(...moving.map((m) => m.delay));
  return Math.max(...moving.map((m) => m.delay + m.ms));
}

/** A cue booked on the clock: its time there, and what takes it back. */
export interface Booked {
  readonly at: number;
  readonly cancel: () => void;
}

/**
 * Takes back the booked cues not yet heard when their run is cut short, keeping those due within DUE_MS, and returns
 * how many it took back. `now` is the clock's time, in seconds.
 */
export function takeBack(booked: readonly Booked[], now: number): number {
  let n = 0;
  for (const b of booked) {
    if (b.at - now > DUE_MS / 1000) {
      b.cancel();
      n += 1;
    }
  }
  return n;
}
