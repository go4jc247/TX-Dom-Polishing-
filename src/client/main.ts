// The page's entry point, bundled by tools/build.ts into index.html. The screens come in step 7c; for now it links
// the service worker and shows the name.

import "./web/style.css";
import { linkWorker } from "./web/worker-link.ts";

const app = document.getElementById("app");
if (app !== null) app.textContent = "Texas 42";
linkWorker(() => undefined);
