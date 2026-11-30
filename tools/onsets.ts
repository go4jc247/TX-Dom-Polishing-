// Measures where each sound file starts to be heard, for the HTMLAudio fallback, which can't read samples
// (src/client/screens/sound.ts): ffmpeg decodes each file sound-files.ts imports, and onsetOf, the same search Web Audio
// uses, finds its start. Writes src/client/screens/sound-onsets.ts with each onset and a seal, the SHA-256 of the file's
// bytes and that onset together; test/unit/tools/onsets.test.ts fails once a file or an onset no longer matches its
// seal, so the numbers can't drift from the files or be edited by hand.
// Run after changing a sound file: `node tools/onsets.ts` (needs ffmpeg and ffprobe on the PATH).

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Samples } from "../src/client/screens/sound.ts";
import { onsetOf } from "../src/client/screens/sound.ts";

const HERE = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(HERE), "..");
export const AUDIO = join(ROOT, "assets/audio");
export const SOUND_FILES = join(ROOT, "src/client/screens/sound-files.ts");
const TABLE = join(ROOT, "src/client/screens/sound-onsets.ts");

/** Each sound's name and the file in assets/audio it is, as sound-files.ts imports them. */
export function soundFiles(source: string): [string, string][] {
  return [...source.matchAll(/^import (\w+) from "\.\.\/\.\.\/\.\.\/assets\/audio\/([\w-]+\.mp3)";$/gm)].map(
    (match) => [match[1] ?? "", match[2] ?? ""],
  );
}

/** The SHA-256, in hex, of a file's bytes and the onset measured from them. */
export function sealOf(bytes: Uint8Array, onset: number): string {
  return createHash("sha256").update(bytes).update(`\nonset ${onset}`).digest("hex");
}

/** A file decoded by ffmpeg at its own sample rate, one array per channel. */
function decode(path: string): Samples {
  const show = ["-show_entries", "stream=sample_rate,channels", "-of", "json"];
  const probe = execFileSync("ffprobe", ["-v", "error", "-select_streams", "a:0", ...show, path]);
  const stream = (JSON.parse(probe.toString()) as { streams: { sample_rate: string; channels: number }[] }).streams[0];
  if (stream === undefined) throw new Error(`${path} has no audio`);
  const raw = execFileSync("ffmpeg", ["-hide_banner", "-v", "error", "-i", path, "-f", "f32le", "-"], {
    maxBuffer: 1 << 30,
  });
  const interleaved = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  const count = stream.channels;
  const channels = Array.from({ length: count }, (_, c) => interleaved.filter((_, i) => i % count === c));
  return { channels, sampleRate: Number(stream.sample_rate) };
}

/** The table's source: each sound's file, its onset and its seal. */
export function tableSource(rows: readonly { name: string; file: string; onset: number; seal: string }[]): string {
  const lines = rows.flatMap((row) => [
    `  ${row.name}: {`,
    `    file: "${row.file}",`,
    `    onset: ${row.onset},`,
    `    seal: "${row.seal}",`,
    "  },",
  ]);
  return [
    "// Where each sound file starts to be heard, in seconds, sealed with the file's bytes. Written by",
    "// `node tools/onsets.ts`, not by hand: test/unit/tools/onsets.test.ts fails once a file or an onset changes.",
    "",
    "export const ONSETS: Readonly<Record<string, { file: string; onset: number; seal: string }>> = {",
    ...lines,
    "};",
    "",
  ].join("\n");
}

// Run as a command, not imported by a test.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === HERE) {
  const rows = soundFiles(readFileSync(SOUND_FILES, "utf8")).map(([name, file]) => {
    const bytes = readFileSync(join(AUDIO, file));
    // Rounded down to 0.1 ms, so no sound is cut.
    const onset = Math.floor(onsetOf(decode(join(AUDIO, file))) * 10000) / 10000;
    return { name, file, onset, seal: sealOf(bytes, onset) };
  });
  writeFileSync(TABLE, tableSource(rows));
  for (const row of rows) console.log(`${row.file}: ${row.onset} s`);
}
