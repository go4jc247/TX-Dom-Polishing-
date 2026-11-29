// Rooms on disk, one JSON file per room named by its join code. Changes collect for a short delay and are written
// together, each file written whole to a temporary name and then renamed over the old one, so a crash mid-write
// leaves the last good file. A write that fails keeps its change and is tried again after the delay. Loading reads
// every room file back through `fromSaved`; a file that won't load is renamed to .bad and logged, so one damaged room
// never stops the server. Nothing here throws once the store is open: problems are logged.

import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { RoomRecord } from "../host/room-record.ts";
import { fromSaved, toSaved } from "../host/saved.ts";
import type { Cancel, Log, RoomStore, Timers } from "../host/sources.ts";

const ROOM_FILE = /^([A-Z]+)\.json$/;

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export class DiskStore implements RoomStore {
  readonly #dir: string;
  readonly #delayMs: number;
  readonly #timers: Timers;
  readonly #log: Log;
  readonly #dirty = new Map<string, RoomRecord>();
  /** Rooms whose last write failed, so a failure is logged once and the recovery once. */
  readonly #failing = new Set<string>();
  #flushing: Cancel | null = null;

  constructor(dir: string, delayMs: number, timers: Timers, log: Log) {
    this.#dir = dir;
    this.#delayMs = delayMs;
    this.#timers = timers;
    this.#log = log;
    mkdirSync(dir, { recursive: true });
  }

  save(record: RoomRecord): void {
    this.#dirty.set(record.code, record);
    this.#flushLater();
  }

  remove(code: string): void {
    this.#dirty.delete(code);
    this.#failing.delete(code);
    try {
      rmSync(this.#file(code), { force: true });
    } catch (err) {
      this.#log(`could not remove room file ${code}.json: ${errorText(err)}`);
    }
  }

  /** Writes every waiting change now (also on shutdown). Changes that fail to write wait for the next try. */
  flush(): void {
    this.#flushing?.();
    this.#flushing = null;
    for (const [code, record] of this.#dirty) if (this.#write(record)) this.#dirty.delete(code);
    if (this.#dirty.size > 0) this.#flushLater();
  }

  /** Every saved room that loads; the rest are set aside as .bad. */
  loadAll(): RoomRecord[] {
    const records: RoomRecord[] = [];
    for (const name of readdirSync(this.#dir)) {
      const code = ROOM_FILE.exec(name)?.[1];
      if (code === undefined) continue;
      const loaded = this.#load(code);
      if (typeof loaded === "string") this.#setAside(name, loaded);
      else records.push(loaded);
    }
    return records;
  }

  /** Writes the waiting changes after the delay, unless a write is already timed. */
  #flushLater(): void {
    this.#flushing ??= this.#timers.after(this.#delayMs, () => {
      this.#flushing = null;
      this.flush();
    });
  }

  #load(code: string): RoomRecord | string {
    try {
      const record = fromSaved(JSON.parse(readFileSync(this.#file(code), "utf8")));
      if (typeof record !== "string" && record.code !== code) return `the file holds room ${record.code}`;
      return record;
    } catch (err) {
      return errorText(err);
    }
  }

  #setAside(name: string, reason: string): void {
    try {
      renameSync(join(this.#dir, name), join(this.#dir, `${name}.bad`));
      this.#log(`room file ${name} did not load (${reason}); renamed to ${name}.bad`);
    } catch (err) {
      this.#log(`room file ${name} did not load (${reason}) and could not be renamed: ${errorText(err)}`);
    }
  }

  /** True if the room's file now holds this record. */
  #write(record: RoomRecord): boolean {
    const { code } = record;
    const file = this.#file(code);
    try {
      writeFileSync(`${file}.tmp`, JSON.stringify(toSaved(record)));
      renameSync(`${file}.tmp`, file);
    } catch (err) {
      if (!this.#failing.has(code)) this.#log(`could not save room ${code}, will keep trying: ${errorText(err)}`);
      this.#failing.add(code);
      return false;
    }
    if (this.#failing.delete(code)) this.#log(`saved room ${code} again`);
    return true;
  }

  #file(code: string): string {
    return join(this.#dir, `${code}.json`);
  }
}
