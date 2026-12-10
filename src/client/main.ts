// The page's entry point, bundled by tools/build.ts into index.html: links the service worker and starts the app.

import "./web/style.css";
import { App } from "./app.ts";
import { PlayTransport } from "./net/play-transport.ts";
import { ReplayTransport } from "./net/replay-transport.ts";
import { REPLAY_OPTIONS, specOf } from "../study/replay.ts";
import { checkForUpdate, linkWorker, pageLabel, pageVersion } from "./web/worker-link.ts";

const root = document.getElementById("app");
const site = { version: pageVersion(document), label: pageLabel(document), checkForUpdate };
// From the bot analysis page: a study game to watch (index.html?replay=tn51.2693.5.34.5) or its deal to play yourself
// (?play=...), else the game as usual.
const query = new URLSearchParams(location.search);
const watch = specOf(query.get("replay") ?? "");
const play = specOf(query.get("play") ?? "");
if (root !== null) {
  const app = new App(root, localStorage, site);
  if (watch !== null) app.replay(new ReplayTransport(watch), watch.game, REPLAY_OPTIONS);
  else if (play !== null) app.replay(new PlayTransport(play, localStorage), play.game, REPLAY_OPTIONS);
  else app.start();
}
linkWorker(() => undefined);
// No zooming the app (John, 2026-12-04): iOS still lets a pinch zoom past user-scalable=no, unless its gesture is
// stopped. Double taps are stopped by touch-action in style.css.
for (const gesture of ["gesturestart", "gesturechange"]) {
  document.addEventListener(gesture, (event) => event.preventDefault(), { passive: false });
}
