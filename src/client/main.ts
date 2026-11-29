// The page's entry point, bundled by tools/build.ts into index.html: links the service worker and starts the app.

import "./web/style.css";
import { App } from "./app.ts";
import { checkForUpdate, linkWorker, pageVersion } from "./web/worker-link.ts";

const root = document.getElementById("app");
if (root !== null) new App(root, localStorage, { version: pageVersion(document), checkForUpdate }).start();
linkWorker(() => undefined);
