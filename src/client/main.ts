// The page's entry point, bundled by tools/build.ts into index.html: links the service worker and starts the app.

import "./web/style.css";
import { App } from "./app.ts";
import { ReplayTransport } from "./net/replay-transport.ts";
import { REPLAY_OPTIONS, specOf } from "../study/replay.ts";
import { checkForUpdate, linkWorker, pageLabel, pageVersion } from "./web/worker-link.ts";

const root = document.getElementById("app");
const site = { version: pageVersion(document), label: pageLabel(document), checkForUpdate };
// A study game to watch, from the bot analysis page (index.html?replay=tn51.2693.5.34.5), else the game as usual.
const replay = specOf(new URLSearchParams(location.search).get("replay") ?? "");
if (root !== null) {
  const app = new App(root, localStorage, site);
  if (replay === null) app.start();
  else app.replay(new ReplayTransport(replay), replay.game, REPLAY_OPTIONS);
}
linkWorker(() => undefined);
// No zooming the app (John, 2026-12-04): iOS still lets a pinch zoom past user-scalable=no, unless its gesture is
// stopped. Double taps are stopped by touch-action in style.css.
for (const gesture of ["gesturestart", "gesturechange"]) {
  document.addEventListener(gesture, (event) => event.preventDefault(), { passive: false });
}
