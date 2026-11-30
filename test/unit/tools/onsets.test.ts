// The onsets the HTMLAudio fallback plays from (src/client/screens/sound-onsets.ts) are the ones tools/onsets.ts
// measured from the sound files as they are now: every file sound-files.ts imports has its entry, and each entry's seal
// matches its file's bytes and its onset. A changed file, or an onset edited by hand, fails here until
// `node tools/onsets.ts` measures it again.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ONSETS } from "../../../src/client/screens/sound-onsets.ts";
import { AUDIO, SOUND_FILES, sealOf, soundFiles } from "../../../tools/onsets.ts";

test("every sound file has an onset, sealed with the bytes it has now", () => {
  const source = readFileSync(SOUND_FILES, "utf8");
  const files = soundFiles(source);
  assert.equal(files.length, source.match(/\.mp3";$/gm)?.length, "every sound file sound-files.ts imports is found");
  assert.deepEqual(
    Object.entries(ONSETS).map(([name, row]) => [name, row.file]),
    files,
    "one entry for each sound, naming its file",
  );
  for (const [name, file] of files) {
    const row = ONSETS[name] ?? assert.fail(`${name} has no onset`);
    assert.equal(sealOf(readFileSync(join(AUDIO, file)), row.onset), row.seal, `${file}: run node tools/onsets.ts`);
  }
});

test("a seal changes with the file's bytes and with its onset", () => {
  const bytes = new Uint8Array([1, 2, 3]);
  assert.notEqual(sealOf(bytes, 0.5637), sealOf(new Uint8Array([1, 2, 4]), 0.5637));
  assert.notEqual(sealOf(bytes, 0.5637), sealOf(bytes, 0));
});
