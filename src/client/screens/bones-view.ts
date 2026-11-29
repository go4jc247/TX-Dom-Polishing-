// The BONES button and its drawer: all 28 tiles lying flat in the triangle ui/bones.ts gives (a row per high end, a
// column per low end), faded once played and outlined when in your hand. The tiles are made once; draw() only
// changes their classes. The drawer covers the trick history and what lies under it; it never pushes anything.

import "./bits.css";
import type { Tile } from "../../engine/tiles.ts";
import { PIPS, tile } from "../../engine/tiles.ts";
import type { BoneState } from "../ui/bones.ts";
import { bones } from "../ui/bones.ts";
import { face } from "../ui/domino.ts";
import type { Geometry } from "../ui/layout.ts";
import type { Table } from "../ui/table.ts";
import { button, el, placeAt, shown } from "./dom.ts";

const STATES: readonly BoneState[] = ["played", "yours", "out"];
const CLOSED = "▼ BONES";
const OPEN = "▲ BONES";

export class BonesView {
  readonly #button: HTMLButtonElement;
  readonly #drawer = el("div", "bones-drawer off");
  readonly #tiles = new Map<Tile, HTMLElement>();
  #open = false;

  constructor(root: HTMLElement) {
    this.#button = button(CLOSED, "bones-btn", () => this.#show(!this.#open));
    this.#button.setAttribute("aria-expanded", "false");
    this.#drawer.addEventListener("click", () => this.close());
    this.#build();
    root.append(this.#drawer, this.#button);
  }

  /** The button at its box; the drawer as wide as the trick history, its top at the history's top. */
  place(geo: Geometry): void {
    placeAt(this.#button, geo.bones);
    const box = geo.history.box;
    this.#drawer.style.left = `${box.x}px`;
    this.#drawer.style.top = `${box.y}px`;
    this.#drawer.style.width = `${box.w}px`;
  }

  draw(table: Table): void {
    for (const bone of bones(table).flat()) {
      const cell = this.#tiles.get(bone.tile);
      if (cell === undefined) continue;
      for (const state of STATES) cell.classList.toggle(state, state === bone.state);
    }
  }

  close(): void {
    this.#show(false);
  }

  #show(open: boolean): void {
    this.#open = open;
    shown(this.#drawer, open);
    this.#button.textContent = open ? OPEN : CLOSED;
    this.#button.setAttribute("aria-expanded", String(open));
  }

  /** Row hi holds hi-0 … hi-hi. Each tile's face is set once: a tile never changes which tile it is. */
  #build(): void {
    for (const hi of PIPS) {
      for (const lo of PIPS.filter((p) => p <= hi)) {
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
