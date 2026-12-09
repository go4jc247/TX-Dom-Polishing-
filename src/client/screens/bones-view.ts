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
import { bonePlace, bones, standingCell } from "../ui/bones.ts";
import { face } from "../ui/domino.ts";
import type { Geometry } from "../ui/layout/frame.ts";
import type { Table } from "../ui/table.ts";
import { button, el, placeAt, shown } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";

const STATES: readonly BoneState[] = ["played", "yours", "out"];
const CLOSED = "▼ BONES";
const OPEN = "▲ BONES";
/** As a strip down the right edge, the word runs down it and the drawer opens to its left. */
const STRIP_CLOSED = "◀ BONES";
const STRIP_OPEN = "▶ BONES";

export class BonesView {
  readonly #button: HTMLButtonElement;
  readonly #drawer = el("div", "bones-drawer off");
  /** Over the side block (standing), the ✕ that closes it. */
  readonly #close: HTMLButtonElement;
  readonly #tiles = new Map<Tile, HTMLElement>();
  /** The tiles whose faces are drawn as trump now. */
  readonly #trumps = new Set<Tile>();
  readonly #layer: Layer;
  /** The game whose set the drawer holds. */
  #game: GameId | null = null;
  /** The set's highest pip, for each tile's place. */
  #top = 0;
  /** Whether the drawer stands (turned a quarter), and the button is a strip. */
  #stands = false;
  #open = false;
  /** The drawer's box, for its cells' size once the set is known. */
  #box: Geometry["drawer"] | null = null;

  constructor(root: HTMLElement, layers: Layers) {
    this.#button = button(CLOSED, "bones-btn", () => this.#layer.toggle());
    this.#close = button("✕", "bones-close", () => this.close());
    this.#close.setAttribute("aria-label", "Close BONES");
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
    const { x, y, w, h } = geo.drawer;
    this.#drawer.style.left = `${x}px`;
    this.#drawer.style.top = `${y}px`;
    this.#drawer.style.width = `${w}px`;
    // Standing it covers the side block and its cells are sized to fill it; lying flat its height follows its width.
    this.#drawer.style.height = geo.drawerStands ? `${h}px` : "";
    this.#box = geo.drawer;
    this.#size();

    if (geo.drawerStands !== this.#stands) {
      this.#stands = geo.drawerStands;
      this.#drawer.classList.toggle("stands", this.#stands);
      this.#button.classList.toggle("strip", this.#stands);
      if (this.#stands) this.#drawer.append(this.#close);
      else this.#close.remove();
      this.#label();
    }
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
    this.#open = open;
    this.#label();
  }

  #label(): void {
    const [closed, open] = this.#stands ? [STRIP_CLOSED, STRIP_OPEN] : [CLOSED, OPEN];
    this.#button.textContent = this.#open ? open : closed;
  }

  /** Standing, each cell as big as the box lets it for the set's rows. */
  #size(): void {
    if (this.#box === null || this.#tiles.size === 0) return;
    this.#drawer.style.setProperty("--cell", `${standingCell(this.#box, this.#top + 1)}px`);
  }

  /** Each tile in its cell, in John's order (ui/bones.ts bonePlace), standing or lying flat. */
  #lay(): void {
    for (const [t, cell] of this.#tiles) {
      const { row, col } = bonePlace(t, this.#top);
      cell.style.gridRow = String(row + 1);
      cell.style.gridColumn = String(col + 1);
    }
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
    this.#top = rows.length - 1;
    for (const { tile: t } of rows.flat()) {
      const cell = el("div", "bone out");
      cell.innerHTML = face(t, { trump: false, dim: false });
      this.#tiles.set(t, cell);
      this.#drawer.append(cell);
    }
    this.#lay();
    this.#size();
  }
}
