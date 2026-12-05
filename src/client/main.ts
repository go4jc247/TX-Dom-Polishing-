// The page's entry point, bundled by tools/build.ts into index.html: links the service worker and starts the app.

import "./web/style.css";
import { App } from "./app.ts";
import { checkForUpdate, linkWorker, pageLabel, pageVersion } from "./web/worker-link.ts";

const root = document.getElementById("app");
const site = { version: pageVersion(document), label: pageLabel(document), checkForUpdate };
if (root !== null) new App(root, localStorage, site).start();
linkWorker(() => undefined);
// No zooming the app (John, 2026-12-04): iOS still lets a pinch zoom past user-scalable=no, unless its gesture is
// stopped. Double taps are stopped by touch-action in style.css.
for (const gesture of ["gesturestart", "gesturechange"]) {
  document.addEventListener(gesture, (event) => event.preventDefault(), { passive: false });
}
