// The tournament's results pop-up (John, 2026-12-15, from his picture): a gold-framed card with the game's name, the
// TOURNAMENT plaque and a "Tournament results" ribbon over a podium of the final, two teams or three players, each on
// a gold step with a plaque in its own metal and its trophy; the words under it and Close. Only the trophies move
// (John: "more epic animation instead of bouncy fun"): each comes down out of its spotlight onto its step, 3rd, 2nd,
// then 1st with a burst of light; then the gold cup's rays turn slowly, its glow breathes and a shine passes over it.
// The card is drawn at one size and scaled to the screen. Over the tournament screen, on its own scrim.

import "./podium.css";
import type { Metal, Place } from "../ui/podium.ts";
import { plaqueFont, resultWords, trophySvg } from "../ui/podium.ts";
import { el } from "./dom.ts";
import type { Layer, Layers } from "./layers.ts";
import { scrimLayer } from "./layers.ts";

/** The card's own size, scaled to fit the screen. */
const CARD_W = 390;
const CARD_H = 734;

interface Spot {
  readonly step: readonly [number, number, number];
  readonly plate: readonly [number, number, number, number];
  readonly cup: readonly [number, number, number];
  readonly at: number;
  readonly fontMax: number;
}

/** Where each metal stands: on three steps (Texas Moon's final table), or on two (a team game's final). */
const THREE: { readonly [M in Metal]: Spot } = {
  bronze: { step: [256, 420, 113], plate: [262, 458, 100, 52], cup: [256, 305, 113], at: 300, fontMax: 21 },
  silver: { step: [20, 405, 115], plate: [29, 445, 100, 63], cup: [19, 283, 119], at: 1000, fontMax: 21 },
  gold: { step: [136, 370, 120], plate: [144, 429, 103, 54], cup: [122, 220, 148], at: 1800, fontMax: 36 },
};
const TWO: { readonly [M in Metal]: Spot } = {
  ...THREE,
  silver: { step: [26, 410, 164], plate: [34, 446, 148, 62], cup: [48, 288, 119], at: 800, fontMax: 22 },
  gold: { step: [192, 370, 164], plate: [200, 424, 148, 62], cup: [200, 220, 148], at: 1800, fontMax: 28 },
};
/** The steps' bottom, and the top of the box they rise inside. */
const FLOOR = 550;
const STAGE_TOP = 300;
/** The words under the podium: their largest size, the width they have, and a letter's width at 1 px. */
const SAY_PX = 26;
const SAY_W = 360;
const SAY_CHAR = 0.55;
/** A game's name longer than this ("Tennessee 51") is set smaller, to fit across the card. */
const LONG_TITLE = 10;
const LONG_TITLE_PX = 44;
/** The gold cup's middle in the three-step layout, where the light effects were placed. */
const GOLD_MID = 196;

function at(node: HTMLElement, x: number, y: number, w: number, h: number): HTMLElement {
  node.style.left = `${x}px`;
  node.style.top = `${y}px`;
  node.style.width = `${w}px`;
  node.style.height = `${h}px`;
  return node;
}

export class PodiumView {
  readonly #scrim = el("div", "scrim pdScrim off");
  readonly #card = el("div", "pdCard off");
  readonly #frame = el("div", "pdFrame");
  readonly #layer: Layer;

  constructor(root: HTMLElement, layers: Layers, over: Layer) {
    this.#card.setAttribute("role", "dialog");
    this.#card.setAttribute("aria-label", "Tournament results");
    this.#card.append(this.#frame);
    root.append(this.#scrim, this.#card);
    this.#layer = scrimLayer(layers, this.#scrim, this.#card, over);
    addEventListener("resize", () => this.#scale());
  }

  get isOpen(): boolean {
    return this.#layer.isOpen;
  }

  /** Opens the results of a game's tournament, the podium's trophies coming down. */
  open(game: string, places: readonly Place[]): void {
    this.#frame.replaceChildren(...this.#parts(game, places));
    this.#scale();
    this.#card.classList.remove("pdOn");
    void this.#card.offsetWidth;
    this.#card.classList.add("pdOn");
    this.#layer.open();
  }

  close(): void {
    this.#layer.close();
  }

  #scale(): void {
    const s = Math.min(1.4, innerWidth / CARD_W, innerHeight / CARD_H);
    this.#card.style.setProperty("--pd-scale", String(s));
  }

  #parts(game: string, places: readonly Place[]): HTMLElement[] {
    const spots = places.length >= 3 ? THREE : TWO;
    const gold = spots.gold;
    const shift = gold.cup[0] + gold.cup[2] / 2 - GOLD_MID;
    const close = el("button", "pdClose", "Close");
    close.type = "button";
    close.addEventListener("click", () => this.close());
    const title = el("div", "pdGame", game);
    if (game.length > LONG_TITLE) title.style.fontSize = `${LONG_TITLE_PX}px`;
    return [
      title,
      el("div", "pdPlaque", "TOURNAMENT"),
      ribbon(),
      stage(places, spots),
      ...places.map((p) => beam(spots[p.metal], p.metal)),
      at(el("div", "pdRays"), 46 + shift, 144, 300, 300),
      at(el("div", "pdBloom"), 76 + shift, 170, 240, 240),
      ...places.map((p) => plate(p, spots[p.metal])),
      ...places.map((p) => cup(p, spots[p.metal])),
      at(el("div", "pdFlash"), 96 + shift, 190, 200, 200),
      at(el("div", "pdRing"), 146 + shift, 240, 100, 100),
      ...sparks(shift),
      say(resultWords(places)),
      close,
    ];
  }
}

/** The words under the podium, set smaller when long so they stay on one line. */
function say(words: string): HTMLElement {
  const node = el("div", "pdSay", words);
  node.style.fontSize = `${Math.min(SAY_PX, Math.floor(SAY_W / (words.length * SAY_CHAR)))}px`;
  return node;
}

function ribbon(): HTMLElement {
  const box = el("div", "pdRibbon");
  box.append(
    el("div", "pdTail left"),
    el("div", "pdTail right"),
    el("div", "pdFold left"),
    el("div", "pdFold right"),
    el("div", "pdBand", "TOURNAMENT RESULTS"),
  );
  return box;
}

/** The gold steps, inside a box they rise out of. */
function stage(places: readonly Place[], spots: { readonly [M in Metal]: Spot }): HTMLElement {
  const box = at(el("div", "pdStage"), 0, STAGE_TOP, CARD_W, FLOOR - STAGE_TOP + 12);
  for (const p of places) {
    const [x, top, w] = spots[p.metal].step;
    box.append(at(el("div", `pdStep ${p.metal}`), x, top - STAGE_TOP, w, FLOOR - top));
  }
  return box;
}

function beam(spot: Spot, metal: Metal): HTMLElement {
  const w = metal === "gold" ? 172 : 118;
  const [cx, , cw] = spot.cup;
  const node = at(el("div", "pdBeam"), cx + cw / 2 - w / 2, 0, w, spot.step[1] + 10);
  node.style.animationDelay = `${spot.at}ms`;
  return node;
}

function plate(p: Place, spot: Spot): HTMLElement {
  const [x, y, w, h] = spot.plate;
  const node = at(el("div", `pdPlate ${p.metal}`), x, y, w, h);
  node.style.fontSize = `${plaqueFont(p.lines, w - 10, spot.fontMax)}px`;
  p.lines.forEach((line, k) => {
    if (k > 0) node.append(el("br"));
    node.append(line);
  });
  return node;
}

function cup(p: Place, spot: Spot): HTMLElement {
  const [x, y, w] = spot.cup;
  const node = at(el("div", p.metal === "gold" ? "pdCup first" : "pdCup"), x, y, w, Math.round((w * 144) / 140));
  node.style.animationDelay = `${spot.at}ms`;
  node.innerHTML = trophySvg(p.metal, p.place);
  return node;
}

const SPARKS: readonly (readonly [number, number, number, number])[] = [
  [128, 236, 14, 0],
  [262, 250, 10, 700],
  [246, 318, 12, 1400],
  [140, 330, 9, 2100],
];

function sparks(shift: number): HTMLElement[] {
  return SPARKS.map(([x, y, size, wait]) => {
    const node = at(el("div", "pdSpark"), x + shift, y, size, size);
    node.style.animationDelay = `${3000 + wait}ms`;
    return node;
  });
}
