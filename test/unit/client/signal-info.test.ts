// The partner signal's sheet (R-087): John's strategy in few words, with both kinds of signal and the setting.

import assert from "node:assert/strict";
import test from "node:test";
import { SIGNAL_INFO } from "../../../src/client/screens/signal-info.ts";

test("the sheet says when to signal, both signals, never to give up a high domino, and where to turn it off", () => {
  assert.match(SIGNAL_INFO.lead, /leads trump/);
  assert.equal(SIGNAL_INFO.cases.length, 2);
  assert.match(SIGNAL_INFO.cases[0], /5-5, throw the 5-2/);
  assert.match(SIGNAL_INFO.cases[1], /neither double/);
  assert.match(SIGNAL_INFO.never, /Never/);
  assert.match(SIGNAL_INFO.setting, /Bots: partner signal/);
  const words = [SIGNAL_INFO.lead, ...SIGNAL_INFO.cases, SIGNAL_INFO.never, SIGNAL_INFO.setting].join(" ").split(/\s+/);
  assert.ok(words.length < 90, `${words.length} words: John asked for few`);
});
