// The in-game Game Settings sheet (R-019): what a player may change during play (sound, background music, game speed, trump tiles
// marked or not, and the dominoes' look, in the domino picker), a single-player game's log to copy or download (R-067), and
// this game's rules, read-only. A layer with a
// scrim (layers.ts): a press outside, or a swipe down on it, closes it.

import type { RoomInfo } from "../../protocol/messages.ts";
import { ruleLines } from "../ui/rules.ts";
import type { Speed } from "../ui/settings.ts";
import { SPEEDS } from "../ui/settings.ts";
import type { ChipGroup } from "./dom.ts";
import { button, chipGroup, el } from "./dom.ts";
import { LEVEL_NAMES } from "./tourney-view.ts";
import type { HistoryActions } from "./history-row.ts";
import { historyRow } from "./history-row.ts";
import type { Layer, Layers } from "./layers.ts";
import { sheetLayer } from "./layers.ts";
import type { Sounds } from "./sound.ts";

export interface SettingsActions extends HistoryActions {
  readonly speed: Speed;
  setSpeed(speed: Speed): void;
  /** Whether trump tiles are marked (R-024). */
  readonly trumps: boolean;
  setTrumps(on: boolean): void;
  /** Opens the domino picker (R-017). */
  openPicker(): void;
  /** How hard the bot tournament works in the background (R-099), as an index into LEVEL_NAMES. */
  readonly tourneyLevel: number;
  setTourneyLevel(level: number): void;
  /** Opens the bot tournament's screen. */
  openTourney(): void;
  /** This game's log to export (R-067), or null when there is none to give (an online game, or none started). */
  gameLog(): { readonly text: string; readonly fileName: string } | null;
}

const ON_OFF = ["On", "Off"] as const;

/**
 * The Sound and Music chips, repainted whenever sound or the music's level changes, as the sound button's sliders
 * beside the menu change them too (Sounds.watch); music starts off (R-070).
 */
function soundRows(sounds: Sounds): { sound: HTMLElement; music: HTMLElement } {
  const sound = chipGroup(ON_OFF, (i) => {
    sounds.on = i === 0;
    sounds.play("click");
  });
  const paint = (): void => sound.paint(sounds.on ? 0 : 1);
  paint();
  sounds.watch(paint);
  const music = chipGroup(ON_OFF, (i) => {
    sounds.music = i === 0;
    sounds.play("click");
  });
  const paintMusic = (): void => music.paint(sounds.music ? 0 : 1);
  paintMusic();
  sounds.watch(paintMusic);
  return { sound: sound.node, music: music.node };
}

export class SettingsSheet {
  readonly #scrim = el("div", "scrim off");
  readonly #sheet = el("div", "sheet off");
  readonly #rules = el("div", "ruleLines");
  readonly #layer: Layer;
  readonly #actions: SettingsActions;
  readonly #log: HTMLElement;
  readonly #copy: HTMLButtonElement;
  readonly #download: HTMLButtonElement;
  readonly #history: { readonly row: HTMLElement; refresh(): void };
  readonly #tourney: ChipGroup;

  constructor(root: HTMLElement, actions: SettingsActions, sounds: Sounds, layers: Layers) {
    this.#actions = actions;
    const log = logRow(sounds, {
      copy: () => void this.#copyLog(),
      download: () => this.#downloadLog(),
    });
    this.#log = log.row;
    this.#copy = log.copy;
    this.#download = log.download;
    this.#history = historyRow(sounds, actions, download);
    const { sound, music } = soundRows(sounds);
    const speed = speedChips(sounds, actions);
    const trumps = chipGroup(ON_OFF, (i) => {
      sounds.play("click");
      actions.setTrumps(i === 0);
      trumps.paint(i);
    });
    trumps.paint(actions.trumps ? 0 : 1);
    const tourney = tourneyRows(sounds, actions, () => this.close());
    this.#tourney = tourney.chips;
    const dominoes = button("Dominoes", "plain", () => {
      sounds.play("click");
      this.close();
      actions.openPicker();
    });
    const list = el("div", "rules");
    list.append(
      setting("Sound", sound),
      setting("Music", music),
      setting("Game speed", speed.node),
      setting("Highlight trumps", trumps.node),
      dominoes,
      ...tourney.rows,
      this.#log,
      this.#history.row,
      el("div", "ruleName", "Rules"),
      this.#rules,
    );
    this.#sheet.append(el("div", "sheetHead", "Game Settings"), list);
    root.append(this.#scrim, this.#sheet);
    this.#layer = sheetLayer(layers, this.#scrim, this.#sheet);
  }

  /** Opens it, listing the rules of the game being played (none before a room is known). */
  open(room: Pick<RoomInfo, "game" | "options"> | null): void {
    const lines = room === null ? [] : ruleLines(room.game, room.options);
    this.#rules.replaceChildren(
      ...lines.map((line) => {
        const node = el("div", "ruleLine");
        node.append(el("span", "", line.label), el("span", "ruleValue", line.value));
        return node;
      }),
    );
    this.#copy.textContent = COPY;
    this.#download.textContent = DOWNLOAD;
    this.#log.hidden = this.#actions.gameLog() === null;
    this.#history.refresh();
    this.#tourney.paint(this.#actions.tourneyLevel);
    this.#layer.open();
  }

  close(): void {
    this.#layer.close();
  }

  /** Copies the game log to the clipboard (R-067); where the page may not write there, says so. */
  async #copyLog(): Promise<void> {
    const log = this.#actions.gameLog();
    if (log === null) return;
    try {
      await navigator.clipboard.writeText(log.text);
      this.#copy.textContent = "Copied";
    } catch {
      this.#copy.textContent = "Can't copy";
    }
  }

  /** Downloads the game log as a JSON file (R-067). */
  #downloadLog(): void {
    const log = this.#actions.gameLog();
    if (log === null) return;
    download(log.text, log.fileName);
    this.#download.textContent = "Downloaded";
  }
}

const COPY = "Copy";
const DOWNLOAD = "Download JSON";

function download(text: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = el("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // Some browsers start the download after click() returns, so the file's address is given up a little later.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** The "Game log" row (R-067): Copy and Download JSON side by side. */
function logRow(
  sounds: Sounds,
  on: { copy(): void; download(): void },
): { row: HTMLElement; copy: HTMLButtonElement; download: HTMLButtonElement } {
  const tap = (act: () => void) => () => {
    sounds.play("click");
    act();
  };
  const copyButton = button(COPY, "plain", tap(on.copy));
  const downloadButton = button(DOWNLOAD, "plain", tap(on.download));
  const buttons = el("div", "logButtons");
  buttons.append(copyButton, downloadButton);
  return { row: setting("Game log", buttons), copy: copyButton, download: downloadButton };
}

/** The Game speed chips (R-019). */
function speedChips(sounds: Sounds, actions: SettingsActions): ChipGroup {
  const speed = chipGroup(
    SPEEDS.map(([, label]) => label),
    (i) => {
      sounds.play("click");
      const chosen = SPEEDS[i]?.[0];
      if (chosen !== undefined) actions.setSpeed(chosen);
      speed.paint(i);
    },
  );
  speed.paint(SPEEDS.findIndex(([value]) => value === actions.speed));
  return speed;
}

/** The bot tournament's rows (R-099): how hard it works in the background, and its screen. */
function tourneyRows(
  sounds: Sounds,
  actions: SettingsActions,
  close: () => void,
): { rows: HTMLElement[]; chips: ChipGroup } {
  const chips = chipGroup(LEVEL_NAMES, (i) => {
    sounds.play("click");
    actions.setTourneyLevel(i);
    chips.paint(i);
  });
  const open = button("Bot tournament", "plain", () => {
    sounds.play("click");
    close();
    actions.openTourney();
  });
  return { rows: [setting("Background bot games", chips.node), open], chips };
}

function setting(label: string, control: HTMLElement): HTMLElement {
  const row = el("div", "rule");
  row.append(el("div", "ruleName", label), control);
  return row;
}
