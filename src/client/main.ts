// The page's entry point, bundled by tools/build.ts into index.html: links the service worker, starts the app and
// shows John's loading screen over it for its first second.

import "./web/style.css";
import { App } from "./app.ts";
import { showSplash } from "./screens/splash-view.ts";
import { checkForUpdate, linkWorker, pageVersion } from "./web/worker-link.ts";

const root = document.getElementById("app");
if (root !== null) new App(root, localStorage, { version: pageVersion(document), checkForUpdate }).start();
showSplash(document.body);
linkWorker(() => undefined);
