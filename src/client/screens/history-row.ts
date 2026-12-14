// Game Settings' "Game history" row (R-086): how many finished games this device keeps, and a button that downloads
// them all as one file, to read how the bots played and tune them (John, 2026-12-13).

import { button, el } from "./dom.ts";
import type { Sounds } from "./sound.ts";

/** What the row needs: the count of kept games, and the file of all of them. */
export interface HistoryActions {
  historyCount(): Promise<number>;
  downloadHistory(): Promise<{ readonly text: string; readonly fileName: string }>;
}

/** The row's label for `count` games. */
export function historyLabel(count: number): string {
  return `Game history: ${count} ${count === 1 ? "game" : "games"} saved`;
}

/** The row, and `refresh`, which reads the count again (each time Game Settings opens). */
export function historyRow(
  sounds: Sounds,
  actions: HistoryActions,
  download: (text: string, fileName: string) => void,
): { readonly row: HTMLElement; refresh(): void } {
  const label = el("div", "ruleName", historyLabel(0));
  const all = button(DOWNLOAD_ALL, "plain", () => {
    sounds.play("click");
    all.textContent = "Preparing…";
    void actions.downloadHistory().then(({ text, fileName }) => {
      download(text, fileName);
      all.textContent = "Downloaded";
    });
  });
  const row = el("div", "rule");
  row.append(label, all);
  const refresh = (): void => {
    all.textContent = DOWNLOAD_ALL;
    void actions.historyCount().then((count) => {
      label.textContent = historyLabel(count);
      all.disabled = count === 0;
    });
  };
  return { row, refresh };
}

const DOWNLOAD_ALL = "Download all games";
