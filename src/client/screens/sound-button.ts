// The sound button beside the menu (John, R-070): a drawn speaker, struck through while nothing can be heard (sound
// off, or music and sound effects both turned down to nothing). A tap opens a card with two sliders, the music's level
// and the sound effects' level; moving either turns sound on. The card is a layer (layers.ts), like the menu's.

import type { Box } from "../ui/layout/frame.ts";
import { button, el, placeAt, shown } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import type { Sounds } from "./sound.ts";

const SVG = "http://www.w3.org/2000/svg";
/** The speaker: its body and cone, then the waves (shown while it can be heard) and the cross (while it can't). */
const BODY = "M4 9h4l5-4v14l-5-4H4z";
const WAVES = ["M16 9.5a3.5 3.5 0 0 1 0 5", "M18.5 7a7 7 0 0 1 0 10"];
const CROSS = ["M16 9l5 6", "M21 9l-5 6"];

function path(d: string, className: string): SVGPathElement {
  const node = document.createElementNS(SVG, "path");
  node.setAttribute("d", d);
  node.setAttribute("class", className);
  return node;
}

/** The speaker icon, drawn (not an emoji, John). */
function speaker(): SVGSVGElement {
  const icon = document.createElementNS(SVG, "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("class", "speaker");
  icon.append(path(BODY, "body"), ...WAVES.map((d) => path(d, "wave")), ...CROSS.map((d) => path(d, "cross")));
  return icon;
}

/** One slider row: its name, and the range from 0 to 100 standing for a level from 0 to 1. */
function levelRow(name: string, level: number, set: (level: number) => void): HTMLElement {
  const row = el("label", "levelRow");
  const slider = el("input", "slider");
  slider.type = "range";
  slider.min = "0";
  slider.max = "100";
  slider.value = String(Math.round(level * 100));
  slider.setAttribute("aria-label", `${name} volume`);
  slider.addEventListener("input", () => set(Number(slider.value) / 100));
  row.append(el("span", "levelName", name), slider);
  return row;
}

export class SoundButton {
  readonly #button: HTMLButtonElement;
  readonly #card = el("div", "menuSheet soundSheet off");
  readonly #sounds: Sounds;
  readonly #layer: Layer;

  constructor(root: HTMLElement, sounds: Sounds, layers: Layers) {
    this.#sounds = sounds;
    this.#button = button("", "menuBtn soundBtn", () => {
      sounds.play("click");
      this.#fill();
      this.#layer.toggle();
    });
    this.#button.append(speaker());
    root.append(this.#button, this.#card);
    this.#layer = layers.add({
      parts: [this.#card],
      toggle: this.#button,
      dismissable: true,
      modal: false,
      show: (open) => shown(this.#card, open),
    });
    this.#paint();
    sounds.watch(() => this.#paint());
  }

  /** The card's sliders, at the levels kept now. */
  #fill(): void {
    const sounds = this.#sounds;
    const heard = (set: () => void): void => {
      if (!sounds.on) sounds.on = true;
      set();
    };
    this.#card.replaceChildren(
      levelRow("Music", sounds.musicLevel, (level) => heard(() => (sounds.musicLevel = level))),
      levelRow("Sound effects", sounds.effectsLevel, (level) => heard(() => (sounds.effectsLevel = level))),
    );
  }

  /** Struck through while nothing can be heard. */
  #paint(): void {
    const sounds = this.#sounds;
    const silent = !sounds.on || (sounds.musicLevel === 0 && sounds.effectsLevel === 0);
    this.#button.classList.toggle("silent", silent);
    this.#button.setAttribute("aria-label", silent ? "Sound is off: volume" : "Volume");
  }

  /** The button in `box`, the card under it, kept on the screen's side the button is on (`right` at the right). */
  place(box: Box, right: boolean, screenW: number): void {
    placeAt(this.#button, box);
    this.#card.style.top = `${box.y + box.h + 6}px`;
    this.#card.style.left = right ? "" : `${box.x}px`;
    this.#card.style.right = right ? `${screenW - box.x - box.w}px` : "";
  }

  close(): void {
    this.#layer.close();
  }
}
