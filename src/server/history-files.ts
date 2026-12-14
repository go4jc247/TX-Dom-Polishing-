// The online games' history (R-086): every game as one JSON file, written again as each round ends, in the data
// folder's history/ folder, named by the game's id, so a game kept again is written over itself. The version stamped on each is the served page's.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { HistoryEntry } from "../host/history.ts";
import type { Log } from "../host/sources.ts";

const VERSION = /<meta name="tx42-version" content="([0-9a-f]+)"/;

/** The served page's version stamp, or "unknown" where the built page can't be read. */
export function servedVersion(distDir: string): string {
  try {
    return VERSION.exec(readFileSync(join(distDir, "index.html"), "utf8"))?.[1] ?? "unknown";
  } catch {
    return "unknown";
  }
}

/** Keeps each finished game in `dataDir`/history; a failed write is logged, never thrown. */
export function historyFiles(dataDir: string, log: Log): (entry: HistoryEntry) => void {
  const dir = join(dataDir, "history");
  return (entry) => {
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, `${entry.id}.json`), JSON.stringify(entry));
    } catch (err) {
      log(`a finished game could not be kept in the history: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
}
