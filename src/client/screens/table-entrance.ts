// The table coming in as a new game starts from the home screen (John, 2026-12-05): the felt fades in as the home
// screen and its sunburst go, the chosen game's logo flies from where it was chosen to the middle of the felt and
// settles there as a faint watermark, which stays for the game, and then the Menu and BONES buttons, the history, the
// scores, the seats and the tiles come in one after another (screens.css, .game.entering). ui/table-mark.ts places it.

import type { GameId } from "../../engine/games.ts";
import { ASPECT } from "../ui/game-pick.ts";
import type { Box, Geometry } from "../ui/layout/frame.ts";
import { contained, MARK_OPACITY, markBox } from "../ui/table-mark.ts";
import { el, reducedMotion } from "./dom.ts";
import { GAME_LOGOS } from "./game-pick.ts";

/** How long the logo's flight takes, and the table's whole coming in, in ms (the last part's delay and fade). */
const FLY_MS = 700;
const ENTER_MS = 1600;

export class TableMark {
  /** The watermark: the game's logo, faint, in the middle of the felt. */
  readonly node = el("img", "tableMark");
  readonly #root: HTMLElement;
  #game: GameId | null = null;
  #box: Box = { x: 0, y: 0, w: 0, h: 0 };
  #entering: ReturnType<typeof setTimeout> | undefined;

  constructor(root: HTMLElement) {
    this.#root = root;
    this.node.alt = "";
  }

  /** The game the watermark names. */
  setGame(game: GameId): void {
    if (game === this.#game) return;
    this.#game = game;
    this.node.src = GAME_LOGOS[game];
  }

  /** Lays the watermark in the middle of the felt (the layout's table box). */
  place(geo: Geometry): void {
    this.#box = markBox(geo.table);
    this.node.style.left = `${this.#box.x}px`;
    this.node.style.top = `${this.#box.y}px`;
    this.node.style.width = `${this.#box.w}px`;
    this.node.style.height = `${this.#box.h}px`;
  }

  /** The table comes in; from the logo's box on the home screen (the page's terms), the logo flies to the felt. */
  enter(game: GameId, from: DOMRect | null): void {
    this.setGame(game);
    if (reducedMotion()) return;
    this.#root.classList.remove("entering");
    void this.#root.offsetHeight;
    this.#root.classList.add("entering");
    clearTimeout(this.#entering);
    this.#entering = setTimeout(() => this.#root.classList.remove("entering"), ENTER_MS);
    if (from !== null) this.#fly(game, from);
  }

  /** A copy of the chosen logo flies from its box to the watermark's place, fading to the watermark's faintness. */
  #fly(game: GameId, from: DOMRect): void {
    const root = this.#root.getBoundingClientRect();
    const start = { x: from.left - root.left, y: from.top - root.top, w: from.width, h: from.height };
    const end = contained(this.#box, ASPECT[game]);
    const flying = el("img", "flyingLogo");
    flying.src = GAME_LOGOS[game];
    flying.alt = "";
    flying.style.left = `${start.x}px`;
    flying.style.top = `${start.y}px`;
    flying.style.width = `${start.w}px`;
    flying.style.height = `${start.h}px`;
    this.#root.append(flying);
    this.node.style.opacity = "0";
    const scale = start.w > 0 ? end.w / start.w : 1;
    const move = flying.animate(
      [
        { transform: "none", opacity: 1 },
        { transform: `translate(${end.x - start.x}px, ${end.y - start.y}px) scale(${scale})`, opacity: MARK_OPACITY },
      ],
      { duration: FLY_MS, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" },
    );
    let landed = false;
    const land = (): void => {
      if (landed) return;
      landed = true;
      this.node.style.opacity = "";
      flying.remove();
    };
    move.finished.then(land, land);
    // In case the flight never finishes (the page hidden mid-way), the watermark still shows.
    setTimeout(land, FLY_MS + 300);
  }
}
