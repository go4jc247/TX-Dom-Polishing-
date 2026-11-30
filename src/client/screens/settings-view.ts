// The in-game Game Settings sheet (R-019): what a player may change during play (sound, game speed, trump tiles
// marked or not, and the dominoes' look, in the domino picker), and this game's rules, read-only. A layer with a scrim (layers.ts): a press outside closes it.

import type { RoomInfo } from "../../protocol/messages.ts";
import { ruleLines } from "../ui/rules.ts";
import type { Speed } from "../ui/settings.ts";
import { SPEEDS } from "../ui/settings.ts";
import { button, chipGroup, el, shown } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import type { Sounds } from "./sound.ts";

export interface SettingsActions {
  readonly speed: Speed;
  setSpeed(speed: Speed): void;
  /** Whether trump tiles are marked (R-024). */
  readonly trumps: boolean;
  setTrumps(on: boolean): void;
  /** Opens the domino picker (R-017). */
  openPicker(): void;
}

const ON_OFF = ["On", "Off"] as const;

export class SettingsSheet {
  readonly #scrim = el("div", "scrim off");
  readonly #sheet = el("div", "sheet off");
  readonly #rules = el("div", "ruleLines");
  readonly #layer: Layer;

  constructor(root: HTMLElement, actions: SettingsActions, sounds: Sounds, layers: Layers) {
    const sound = chipGroup(ON_OFF, (i) => {
      sounds.on = i === 0;
      sound.paint(i);
      sounds.play("click");
    });
    sound.paint(sounds.on ? 0 : 1);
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
    const trumps = chipGroup(ON_OFF, (i) => {
      sounds.play("click");
      actions.setTrumps(i === 0);
      trumps.paint(i);
    });
    trumps.paint(actions.trumps ? 0 : 1);
    const dominoes = button("Dominoes", "plain", () => {
      sounds.play("click");
      this.close();
      actions.openPicker();
    });
    const list = el("div", "rules");
    list.append(
      setting("Sound", sound.node),
      setting("Game speed", speed.node),
      setting("Highlight trumps", trumps.node),
      dominoes,
      el("div", "ruleName", "Rules"),
      this.#rules,
    );
    this.#sheet.append(el("div", "sheetHead", "Game Settings"), list);
    root.append(this.#scrim, this.#sheet);
    this.#layer = layers.add({
      parts: [this.#sheet],
      dismissable: true,
      modal: true,
      show: (open) => {
        shown(this.#scrim, open);
        shown(this.#sheet, open);
      },
    });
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
    this.#layer.open();
  }

  close(): void {
    this.#layer.close();
  }
}

function setting(label: string, control: HTMLElement): HTMLElement {
  const row = el("div", "rule");
  row.append(el("div", "ruleName", label), control);
  return row;
}
