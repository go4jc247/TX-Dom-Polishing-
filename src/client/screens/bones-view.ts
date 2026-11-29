// The BONES button and its drawer: all 28 tiles lying flat in the triangle ui/bones.ts gives (a row per high end, a
// column per low end), faded once played and outlined when in your hand. The tiles are made once; draw() only
// changes their classes. The drawer covers the trick history and what lies under it (sideways, the table too), tiles
// included (it is on the card layer, above the tiles); it never pushes anything. It is a layer (layers.ts): a tap outside it closes it.

import "./bits.css";
import type { Tile } from "../../engine/tiles.ts";
import { DOUBLE_SIX_PIPS, tile } from "../../engine/tiles.ts";
import type { BoneState } from "../ui/bones.ts";
import { bones } from "../ui/bones.ts";
import { face } from "../ui/domino.ts";
import type { Geometry } from "../ui/layout.ts";
import type { Table } from "../ui/table.ts";
import { button, el, placeAt, shown } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";

const STATES: readonly BoneState[] = ["played", "yours", "out"];
const CLOSED = "▼ BONES";
const OPEN = "▲ BONES";

export class BonesView {
  readonly #button: HTMLButtonElement;
  readonly #drawer = el("div", "bones-drawer off");
  readonly #tiles = new Map<Tile, HTMLElement>();
  readonly #layer: Layer;

  constructor(root: HTMLElement, layers: Layers) {
    this.#button = button(CLOSED, "bones-btn", () => this.#layer.toggle());
    this.#drawer.addEventListener("click", () => this.close());
    this.#build();
    root.append(this.#drawer, this.#button);
    this.#layer = layers.add({
      parts: [this.#drawer],
      toggle: this.#button,
      dismissable: true,
      modal: false,
      show: (open) => this.#show(open),
    });
  }

  /** The button at its box; the drawer where the layout says. */
  place(geo: Geometry): void {
    placeAt(this.#button, geo.bones);
    const { x, y, w } = geo.drawer;
    this.#drawer.style.left = `${x}px`;
    this.#drawer.style.top = `${y}px`;
    this.#drawer.style.width = `${w}px`;
  }

  draw(table: Table): void {
    for (const bone of bones(table).flat()) {
      const cell = this.#tiles.get(bone.tile);
      if (cell === undefined) continue;
      for (const state of STATES) cell.classList.toggle(state, state === bone.state);
    }
  }

  close(): void {
    this.#layer.close();
  }

  #show(open: boolean): void {
    shown(this.#drawer, open);
    this.#button.textContent = open ? OPEN : CLOSED;
  }

  /** Row hi holds hi-0 … hi-hi. Each tile's face is set once: a tile never changes which tile it is. */
  #build(): void {
    for (const hi of DOUBLE_SIX_PIPS) {
      for (const lo of DOUBLE_SIX_PIPS.filter((p) => p <= hi)) {
        const t = tile(hi, lo);
        const cell = el("div", "bone out");
        cell.style.gridRow = String(hi + 1);
        cell.style.gridColumn = String(lo + 1);
        cell.innerHTML = face(t, { trump: false, dim: false });
        this.#tiles.set(t, cell);
        this.#drawer.append(cell);
      }
    }
  }
}
