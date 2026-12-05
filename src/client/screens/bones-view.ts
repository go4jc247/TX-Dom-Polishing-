// The BONES button and its drawer: every tile of the game's set lying flat in the triangle ui/bones.ts gives (the
// doubles across the top, each suit an L in trump order, R-061), faded once played, outlined when in your hand, and
// marked once trump. The tiles are made once a game; draw() changes their classes, and a face only when it turns
// trump or back. The drawer covers the trick history and what lies under it (sideways, the table too), tiles included
// (it is on the card layer, above the tiles); it never pushes anything. It is a layer (layers.ts): a tap outside it
// closes it.

import "./bits.css";
import type { GameId } from "../../engine/games.ts";
import type { Tile } from "../../engine/tiles.ts";
import type { Bone, BoneState } from "../ui/bones.ts";
import { bonePlace, bones } from "../ui/bones.ts";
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
  /** The tiles whose faces are drawn as trump now. */
  readonly #trumps = new Set<Tile>();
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
    const rows = bones(table);
    if (table.game !== this.#game) this.#build(table.game, rows);
    for (const bone of rows.flat()) {
      const cell = this.#tiles.get(bone.tile);
      if (cell === undefined) continue;
      for (const state of STATES) cell.classList.toggle(state, state === bone.state);
      if (this.#trumps.has(bone.tile) !== bone.trump) {
        if (bone.trump) this.#trumps.add(bone.tile);
        else this.#trumps.delete(bone.tile);
        cell.innerHTML = face(bone.tile, { trump: bone.trump, dim: false });
      }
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
   * The game's set in its rows, each tile at its place (ui/bones.ts bonePlace), with as many columns as rows. A tile's
   * face is drawn again only when it becomes trump or stops being trump.
   */
  #build(game: GameId, rows: readonly (readonly Bone[])[]): void {
    this.#game = game;
    for (const cell of this.#tiles.values()) cell.remove();
    this.#tiles.clear();
    this.#trumps.clear();
    this.#drawer.style.setProperty("--rows", String(rows.length));
    for (const { tile: t } of rows.flat()) {
      const cell = el("div", "bone out");
      const { row, col } = bonePlace(t, rows.length - 1);
      cell.style.gridRow = String(row + 1);
      cell.style.gridColumn = String(col + 1);
      cell.innerHTML = face(t, { trump: false, dim: false });
      this.#tiles.set(t, cell);
      this.#drawer.append(cell);
    }
  }
}
