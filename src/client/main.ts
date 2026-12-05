// The page's entry point, bundled by tools/build.ts into index.html: links the service worker and starts the app.

import "./web/style.css";
import { App } from "./app.ts";
import { checkForUpdate, linkWorker, pageLabel, pageVersion } from "./web/worker-link.ts";

const root = document.getElementById("app");
const site = { version: pageVersion(document), label: pageLabel(document), checkForUpdate };
if (root !== null) new App(root, localStorage, site).start();
linkWorker(() => undefined);
