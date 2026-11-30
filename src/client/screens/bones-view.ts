// The BONES button and its drawer: every tile of the game's set lying flat in the triangle ui/bones.ts gives (a row per
// high end, a column per low end), faded once played and outlined when in your hand. The tiles are made once a game;
// draw() only changes their classes. The drawer covers the trick history and what lies under it (sideways, the table too), tiles
// included (it is on the card layer, above the tiles); it never pushes anything. It is a layer (layers.ts): a tap outside it closes it.

import "./bits.css";
import type { GameId } from "../../engine/games.ts";
import { GAMES } from "../../engine/games.ts";
import type { Tile } from "../../engine/tiles.ts";
import { high, low } from "../../engine/tiles.ts";
import type { BoneState } from "../ui/bones.ts";
import { bones, bonesRows } from "../ui/bones.ts";
import { face } from "../ui/domino.ts";
import type { Geometry } from "../ui/layout/frame.ts";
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
  /** The game whose set the drawer holds. */
  #game: GameId | null = null;

  constructor(root: HTMLElement, layers: Layers) {
    this.#button = button(CLOSED, "bones-btn", () => this.#layer.toggle());
    this.#drawer.addEventListener("click", () => this.close());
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
    if (table.game !== this.#game) this.#build(table.game);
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

  /**
   * The game's set in its rows: row hi holds hi-0 … hi-hi, at row hi and column lo, with as many columns as rows. Each
   * tile's face is set once: a tile never changes which tile it is.
   */
  #build(game: GameId): void {
    this.#game = game;
    for (const cell of this.#tiles.values()) cell.remove();
    this.#tiles.clear();
    const rows = bonesRows(GAMES[game].tiles);
    this.#drawer.style.setProperty("--rows", String(rows.length));
    for (const t of rows.flat()) {
      const cell = el("div", "bone out");
      cell.style.gridRow = String(high(t) + 1);
      cell.style.gridColumn = String(low(t) + 1);
      cell.innerHTML = face(t, { trump: false, dim: false });
      this.#tiles.set(t, cell);
      this.#drawer.append(cell);
    }
  }
}
