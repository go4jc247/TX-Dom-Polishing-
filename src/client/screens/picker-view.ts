// The domino picker (R-017): John's styles and Custom, with a preview that never scrolls away (JOHN-FEEDBACK F1): it
// sits at the top, or at the side when the screen is wider than tall, and only the controls under or beside it scroll.
// Changes go to a draft the preview shows; Use these keeps it, and Cancel, a press outside or Escape drop it. A layer
// with a scrim (layers.ts). Every tile is drawn once: a look only sets the CSS properties the tiles read (domino.ts),
// so the preview, the cards and the number buttons change look by changing those properties.

import "./picker.css";
import type { Tile } from "../../engine/tiles.ts";
import type { DotPip } from "../ui/domino.ts";
import { DOT_PIPS, face } from "../ui/domino.ts";
import type { DotMode, Look, Pattern, StyleId } from "../ui/dominoes.ts";
import {
  DOT_MODES,
  FACE_IDS,
  FACES,
  inkOn,
  lookVars,
  ownerOf,
  PATTERNS,
  STYLE_IDS,
  STYLE_NAMES,
  surprise,
  SWATCHES,
  withFace,
  withMode,
  withPattern,
  withPreset,
  withSwatch,
} from "../ui/dominoes.ts";
import type { ChipGroup } from "./dom.ts";
import { button, chipGroup, el, shown } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import type { Sounds } from "./sound.ts";

/** The look in use, and keeping a new one. */
export interface PickerActions {
  readonly look: Look;
  choose(look: Look): void;
}

const PREVIEW: readonly Tile[] = ["64", "55", "31", "20"];
const CARD_TILES: readonly Tile[] = ["53", "62"];
const PATTERN_LABELS: Readonly<Record<Pattern, string>> = { same: "Same way", flip: "Some flipped", random: "Random" };
const MODE_LABELS: Readonly<Record<DotMode, string>> = {
  one: "All the same",
  each: "Mix & match",
  unique: "All different",
};

/** Sets a look's CSS properties on an element: every tile inside it is drawn in that look. */
export function paintLook(node: HTMLElement, look: Look): void {
  for (const [name, value] of Object.entries(lookVars(look))) node.style.setProperty(name, value);
}

function tiles(list: readonly Tile[]): string {
  return list.map((t) => face(t, { trump: false, dim: false })).join("");
}

export class DominoPicker {
  readonly #actions: PickerActions;
  readonly #sounds: Sounds;
  readonly #scrim = el("div", "scrim off");
  readonly #card = el("div", "picker off");
  readonly #stage = el("div", "pkStage");
  readonly #body = el("div", "pkBody");
  readonly #cards = new Map<StyleId, HTMLButtonElement>();
  readonly #faces: ChipGroup;
  readonly #nums = new Map<DotPip, HTMLButtonElement>();
  readonly #numRow = el("div", "pkNums");
  readonly #swatches = new Map<string, HTMLButtonElement>();
  readonly #pattern: ChipGroup;
  readonly #mode: ChipGroup;
  readonly #layer: Layer;
  #draft: Look;
  #selected: DotPip = 1;

  constructor(root: HTMLElement, actions: PickerActions, sounds: Sounds, layers: Layers) {
    this.#actions = actions;
    this.#sounds = sounds;
    this.#draft = actions.look;
    this.#stage.innerHTML = tiles(PREVIEW);
    this.#pattern = chipGroup(
      PATTERNS.map((p) => PATTERN_LABELS[p]),
      (i) => this.#edit(withPattern(this.#draft, PATTERNS[i] ?? "random")),
    );
    this.#mode = chipGroup(
      DOT_MODES.map((m) => MODE_LABELS[m]),
      (i) => this.#edit(withMode(this.#draft, DOT_MODES[i] ?? "each", this.#selected)),
    );
    this.#faces = this.#buildFaces();
    this.#body.append(
      this.#buildCards(),
      label("Pattern direction"),
      this.#pattern.node,
      label("Tile colour"),
      this.#faces.node,
      label("Dots"),
      this.#mode.node,
      this.#buildNums(),
      this.#buildSwatches(),
      button("Surprise me", "plain pkSurprise", () => this.#edit(surprise(this.#draft, Math.random))),
    );
    this.#card.append(el("div", "pkHead", "Dominoes"), this.#main(), this.#foot());
    root.append(this.#scrim, this.#card);
    this.#layer = layers.add({
      parts: [this.#card],
      dismissable: true,
      modal: true,
      show: (open) => {
        shown(this.#scrim, open);
        shown(this.#card, open);
      },
    });
  }

  /** Opens it on the look in use, scrolled to the top. */
  open(): void {
    this.#draft = this.#actions.look;
    this.#selected = 1;
    this.#render();
    this.#body.scrollTop = 0;
    this.#layer.open();
  }

  close(): void {
    this.#layer.close();
  }

  #main(): HTMLElement {
    const main = el("div", "pkMain");
    main.append(this.#stage, this.#body);
    return main;
  }

  #foot(): HTMLElement {
    const foot = el("div", "pkFoot");
    const cancel = button("Cancel", "plain", () => {
      this.#sounds.play("click");
      this.close();
    });
    const use = button("Use these", "go", () => {
      this.#sounds.play("click");
      this.#actions.choose(this.#draft);
      this.close();
    });
    foot.append(cancel, use);
    return foot;
  }

  #buildCards(): HTMLElement {
    const grid = el("div", "pkCards");
    for (const id of STYLE_IDS) {
      const card = button("", "pkCard", () => this.#edit(withPreset(this.#draft, id)));
      const mini = el("div", "pkMini");
      mini.innerHTML = tiles(CARD_TILES);
      card.append(mini, el("span", "pkName", STYLE_NAMES[id]), el("span", "pkCheck", "✓"));
      this.#cards.set(id, card);
      grid.append(card);
    }
    return grid;
  }

  /** The faces as a chip row, each chip with a dot of its colour. */
  #buildFaces(): ChipGroup {
    const group = chipGroup(
      FACE_IDS.map((id) => FACES[id].name),
      (i) => this.#edit(withFace(this.#draft, FACE_IDS[i] ?? "ivory")),
    );
    [...group.node.children].forEach((chip, i) => {
      const dot = el("span", "pkDot");
      dot.style.background = FACES[FACE_IDS[i] ?? "ivory"].face;
      chip.prepend(dot);
    });
    return group;
  }

  #buildNums(): HTMLElement {
    for (const n of DOT_PIPS) {
      const num = button("", "pkNum", () => {
        this.#sounds.play("click");
        this.#selected = n;
        this.#render();
      });
      const mini = el("span", "pkMini");
      mini.innerHTML = tiles([`${n}${n}` as Tile]);
      num.append(mini, el("span", "", String(n)));
      this.#nums.set(n, num);
      this.#numRow.append(num);
    }
    return this.#numRow;
  }

  #buildSwatches(): HTMLElement {
    const row = el("div", "pkSwatches");
    for (const colour of SWATCHES) {
      const swatch = button("", "pkSwatch", () => {
        const next = withSwatch(this.#draft, this.#selected, colour);
        this.#selected = next.selected;
        this.#edit(next.look);
      });
      swatch.style.background = colour;
      swatch.style.color = inkOn(colour);
      swatch.setAttribute("aria-label", `Colour ${colour}`);
      this.#swatches.set(colour, swatch);
      row.append(swatch);
    }
    return row;
  }

  #edit(look: Look): void {
    this.#sounds.play("click");
    this.#draft = look;
    this.#render();
  }

  /** Draws the draft: the preview and Custom's tiles in it, each card in its own look, and what is chosen. */
  #render(): void {
    const draft = this.#draft;
    const custom = draft.custom;
    paintLook(this.#stage, draft);
    for (const [id, card] of this.#cards) {
      paintLook(card, withPreset(draft, id));
      pressed(card, id === draft.preset);
    }
    this.#faces.paint(FACE_IDS.indexOf(custom.face));
    this.#pattern.paint(PATTERNS.indexOf(draft.pattern));
    this.#mode.paint(DOT_MODES.indexOf(custom.mode));
    paintLook(this.#numRow, withPreset(draft, "custom"));
    const one = custom.mode === "one";
    for (const [n, num] of this.#nums) {
      num.disabled = one;
      pressed(num, !one && n === this.#selected);
    }
    const active = one ? custom.one : custom.each[this.#selected];
    for (const [colour, swatch] of this.#swatches) {
      pressed(swatch, colour.toLowerCase() === active?.toLowerCase());
      swatch.textContent = String(ownerOf(custom, this.#selected, colour) ?? "");
    }
  }
}

function label(text: string): HTMLElement {
  return el("div", "pkLabel", text);
}

function pressed(node: HTMLElement, on: boolean): void {
  node.setAttribute("aria-pressed", String(on));
}
