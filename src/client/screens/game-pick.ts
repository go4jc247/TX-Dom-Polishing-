// Choosing the game on the home screen (John, 2026-12-04): the Texas Dominoes logo spreads into the three games'
// logos side by side (ui/game-pick.ts says where), with "Pick a game" under them, and Back folds them into it again.
// The chosen game's logo is full size and glows; the others are 10% smaller in full colour, and choosing another
// grows it while they make room. It lies over the home screen's logo, which hides while it shows.

import logoHome from "../../../assets/images/home-logo.png";
import logoMoon from "../../../assets/images/logo-moon.png";
import logoT42 from "../../../assets/images/logo-t42.png";
import logoTn51 from "../../../assets/images/logo-tn51.png";
import type { GameId } from "../../engine/games.ts";
import type { Place } from "../ui/game-pick.ts";
import { homeOver, labelAt, PICK_ORDER, slotsFor, startFor } from "../ui/game-pick.ts";
import { GAME_NAMES } from "../ui/rules.ts";
import { glideTransform } from "../ui/splash.ts";
import { el, reducedMotion } from "./dom.ts";
import "./game-pick.css";

/** Each game's logo (the table's watermark uses them too, table-entrance.ts). */
export const GAME_LOGOS: { readonly [Id in GameId]: string } = { t42: logoT42, tn51: logoTn51, moon: logoMoon };
/** The spread's length, and each logo's start after Texas 42's, in ms (the shared entry and exit curves). */
const SPREAD_MS = 420;
const FOLD_MS = 300;
const LATER_MS: { readonly [Id in GameId]: number } = { t42: 0, tn51: 90, moon: 40 };
const ENTRY = "cubic-bezier(0.2, 0, 0, 1)";
const EXIT = "cubic-bezier(0.3, 0, 0.8, 0.15)";

export class GamePick {
  readonly node = el("div", "gamePick off");
  /** A copy of the home logo, which slides left and gives way to Texas 42 on the way. */
  readonly #home = el("img", "pickHome");
  readonly #logos = new Map<GameId, HTMLButtonElement>();
  readonly #label = el("div", "pickLabel", "Pick a game");
  #from: Place = { left: 0, top: 0, width: 0, height: 0 };
  #width = 0;
  #chosen: GameId | null = null;
  #slots: readonly Place[] = [];
  #settled: ReturnType<typeof setTimeout> | undefined;

  constructor(choose: (game: GameId) => void) {
    this.#home.src = logoHome;
    this.#home.alt = "";
    // Tennessee 51 and Texas Moon lie behind the home logo as they start; Texas 42 on top, as it takes its place.
    const order: GameId[] = ["tn51", "moon"];
    for (const game of order) this.node.append(this.#logo(game, choose));
    this.node.append(this.#home, this.#logo("t42", choose), this.#label);
  }

  /** Marks the chosen game: full size and glowing, the others smaller; once spread, they make room. */
  paint(game: GameId): void {
    this.#chosen = game;
    for (const [id, logo] of this.#logos) {
      logo.classList.toggle("chosen", id === game);
      logo.setAttribute("aria-pressed", String(id === game));
    }
    if (this.node.classList.contains("off")) return;
    // The logos slide and resize into their new places (game-pick.css: transitions once spread).
    this.#layOut(slotsFor(this.#from, this.#width, this.#chosen));
  }

  /** Spreads the logos out of the home logo, whose box (in the layer, `width` wide) is `from`. */
  spread(from: Place, width: number): void {
    this.#from = from;
    this.#width = width;
    this.node.classList.remove("spread");
    const slots = slotsFor(from, width, this.#chosen);
    this.#layOut(slots);
    place(this.#home, from);
    this.node.classList.remove("off");
    clearTimeout(this.#settled);
    if (reducedMotion()) {
      this.node.classList.add("spread");
      return;
    }
    // Once spread, choosing another logo slides and resizes them (game-pick.css).
    this.#settled = setTimeout(() => this.node.classList.add("spread"), SPREAD_MS + 150);
    const left = homeOver(slots[0] ?? from);
    this.#home.animate(
      [
        { transform: "none", opacity: 1 },
        { transform: glideTransform(from, left), opacity: 0 },
      ],
      { duration: SPREAD_MS, easing: ENTRY, fill: "forwards" },
    );
    PICK_ORDER.forEach((game, i) => this.#move(game, slots[i], "in"));
    this.#label.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, delay: SPREAD_MS - 100, fill: "backwards" });
  }

  /** Folds the logos back into the home logo; `done` once it has. */
  fold(done: () => void): void {
    if (reducedMotion()) {
      this.hide();
      done();
      return;
    }
    clearTimeout(this.#settled);
    this.node.classList.remove("spread");
    const slots = PICK_ORDER.map((game) => this.#box(game));
    const left = homeOver(slots[0] ?? this.#from);
    this.#label.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: "forwards" });
    const back = this.#home.animate(
      [
        { transform: glideTransform(this.#from, left), opacity: 0 },
        { transform: "none", opacity: 1 },
      ],
      { duration: FOLD_MS, easing: EXIT, fill: "forwards" },
    );
    PICK_ORDER.forEach((game, i) => this.#move(game, slots[i], "out"));
    let finished = false;
    const end = (): void => {
      if (finished) return;
      finished = true;
      done();
      this.hide();
    };
    back.finished.then(end, end);
    setTimeout(end, FOLD_MS + 200);
  }

  /** Gone at once, with nothing left moving (the screen hides, or a fold has ended). */
  hide(): void {
    this.node.classList.add("off");
    clearTimeout(this.#settled);
    for (const logo of [this.#home, this.#label, ...this.#logos.values()]) {
      for (const move of logo.getAnimations()) move.cancel();
    }
  }

  #logo(game: GameId, choose: (game: GameId) => void): HTMLButtonElement {
    const logo = el("button", "pickLogo");
    logo.type = "button";
    logo.dataset.game = game;
    const image = el("img");
    image.src = GAME_LOGOS[game];
    image.alt = GAME_NAMES[game];
    logo.append(image);
    logo.addEventListener("click", () => choose(game));
    this.#logos.set(game, logo);
    return logo;
  }

  /** The chosen logo's box on the page, while the logos show (or null). */
  chosenBox(): DOMRect | null {
    if (this.#chosen === null || this.node.classList.contains("off")) return null;
    return this.#logos.get(this.#chosen)?.querySelector("img")?.getBoundingClientRect() ?? null;
  }

  /** Where the row of logos lies in the layer, top to bottom (the label not counted). */
  rowSpan(): { readonly top: number; readonly bottom: number } {
    if (this.#slots.length === 0) return { top: this.#from.top, bottom: this.#from.top + this.#from.height };
    return {
      top: Math.min(...this.#slots.map((slot) => slot.top)),
      bottom: Math.max(...this.#slots.map((slot) => slot.top + slot.height)),
    };
  }

  /** Puts each logo in its place, and the label under them. */
  #layOut(slots: readonly Place[]): void {
    this.#slots = slots;
    PICK_ORDER.forEach((game, i) => {
      const logo = this.#logos.get(game);
      const slot = slots[i];
      if (logo !== undefined && slot !== undefined) place(logo, slot);
    });
    const label = labelAt(slots, this.#from);
    this.#label.style.top = `${label.top}px`;
    this.#label.style.left = `${label.middle}px`;
  }

  #box(game: GameId): Place | undefined {
    const logo = this.#logos.get(game);
    if (logo === undefined) return undefined;
    return {
      left: logo.offsetLeft,
      top: logo.offsetTop,
      width: logo.offsetWidth,
      height: logo.offsetHeight,
    };
  }

  /** One logo between its start (in or behind the home logo) and its place: "in" spreads it, "out" folds it. */
  #move(game: GameId, slot: Place | undefined, way: "in" | "out"): void {
    const logo = this.#logos.get(game);
    if (logo === undefined || slot === undefined) return;
    const start = { transform: glideTransform(slot, startFor(game, this.#from)), opacity: 0 };
    const end = { transform: "none", opacity: 1 };
    const spreading = way === "in";
    logo.animate(spreading ? [start, end] : [end, start], {
      duration: spreading ? SPREAD_MS : FOLD_MS,
      delay: spreading ? LATER_MS[game] : 0,
      easing: spreading ? ENTRY : EXIT,
      fill: "both",
    });
  }
}

function place(node: HTMLElement, box: Place): void {
  node.style.left = `${box.left}px`;
  node.style.top = `${box.top}px`;
  node.style.width = `${box.width}px`;
  node.style.height = `${box.height}px`;
}

/** How long each button takes to turn, and how much later each next one starts, in ms. */
const TURN_MS = 140;
const TURN_STAGGER_MS = 45;

/**
 * The buttons in one set of places turn over into the next set's (New Game into Game Settings, Start and Back, and
 * back again), one after another, so it reads as the same buttons changing, not a new card (John, 2026-12-04).
 */
export function turnOver(leaving: readonly Element[], coming: readonly Element[]): void {
  settle([...leaving, ...coming]);
  if (reducedMotion()) return;
  leaving.forEach((node, i) => {
    node.animate(
      [
        { transform: "perspective(500px) rotateX(0deg)", opacity: 1 },
        { transform: "perspective(500px) rotateX(90deg)", opacity: 0 },
      ],
      { duration: TURN_MS, delay: i * TURN_STAGGER_MS, easing: EXIT, fill: "both" },
    );
  });
  coming.forEach((node, i) => {
    node.animate(
      [
        { transform: "perspective(500px) rotateX(-90deg)", opacity: 0 },
        { transform: "perspective(500px) rotateX(0deg)", opacity: 1 },
      ],
      { duration: TURN_MS, delay: TURN_MS + i * TURN_STAGGER_MS, easing: ENTRY, fill: "backwards" },
    );
  });
}

/** Stops any turn still on these buttons, leaving them as their styles say (call once the old set has hidden). */
export function settle(nodes: readonly Element[]): void {
  for (const node of nodes) {
    for (const move of node.getAnimations()) move.cancel();
  }
}

/** How long turnOver takes for `count` buttons a side, in ms: when the old set may hide. */
export function turnOverMs(count: number): number {
  return 2 * TURN_MS + TURN_STAGGER_MS * Math.max(0, count - 1);
}
