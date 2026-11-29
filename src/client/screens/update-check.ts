// The Check for Updates button, on the home screen and in the game's menu (E2, E7). The check itself is given to it
// (web/worker-link.ts, through the app): a newer version reloads the page; otherwise the button says "Up to date", or
// "Can't check" when the site can't be reached, for a moment, in its own place (its labels share one box).

import { button, stackedLabels } from "./dom.ts";
import type { Sounds } from "./sound.ts";

/** What a check found. "updated" reloads the page. */
export type UpdateResult = "updated" | "current" | "failed";

const LABELS = ["Check for Updates", "Up to date", "Can't check"] as const;
/** How long the result stays before the button reads Check for Updates again. */
const RESULT_MS = 2500;

export function updateButton(className: string, check: () => Promise<UpdateResult>, sounds: Sounds): HTMLButtonElement {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const node = button("", className, () => {
    sounds.play("click");
    node.disabled = true;
    clearTimeout(timer);
    pick(0);
    check().then(done, () => done("failed"));
  });
  const pick = stackedLabels(node, LABELS);
  const done = (result: UpdateResult): void => {
    if (result === "updated") return;
    node.disabled = false;
    pick(result === "current" ? 1 : 2);
    timer = setTimeout(() => pick(0), RESULT_MS);
  };
  return node;
}
