// The study's worker thread, bundled on its own and started from the study page (runner.ts): plays the games it is
// asked for and answers with their tally, so the page stays responsive.
//
// TypeScript's worker types can't be loaded beside the page's (both define `self`), so the few parts used are typed
// here.

import { allCombos } from "./combos.ts";
import { DEEP_T42, playDeep } from "./deep.ts";
import { playDeepMoon } from "./deep-moon.ts";
import { playMoonCheck } from "./moon-check.ts";
import { playCheckup } from "./moon-checkup.ts";
import { playOffs } from "./offs.ts";
import { playTune } from "./moon-tune.ts";
import type { Done, Job } from "./runner.ts";
import { playRange } from "./play.ts";

interface WorkerScope {
  onmessage: ((event: { readonly data: Job }) => void) | null;
  postMessage(message: Done): void;
}

const combos = allCombos();
const scope = self as unknown as WorkerScope;
scope.onmessage = (event) => {
  const { mode, id, from, to, brain } = event.data;
  if (mode === "moontune") return scope.postMessage({ id, from, tally: playTune(id, from, to, brain) });
  if (mode === "deep") return scope.postMessage({ id, from, tally: playDeep(id, from, to) });
  if (mode === "deep42") return scope.postMessage({ id, from, tally: playDeep(id, from, to, DEEP_T42) });
  if (mode === "moon") return scope.postMessage({ id, from, tally: playDeepMoon(id, from, to) });
  if (mode === "moonx") return scope.postMessage({ id, from, tally: playMoonCheck(id, from, to) });
  if (mode === "moonfix") return scope.postMessage({ id, from, tally: playCheckup(id, from, to) });
  if (mode === "offs") return scope.postMessage({ id, from, tally: playOffs(id, from, to) });
  const combo = combos[id];
  if (combo !== undefined) scope.postMessage({ id, from, tally: playRange(combo, from, to) });
};
