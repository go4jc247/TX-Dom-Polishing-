// Draws what the table says around the tiles (ui/hud.ts decides what): the two score boxes with their tally marks,
// each seat's tag, the bids lying at the played spots, the trump marker, the LEAD box and a note. Every element is
// made once and placed from the layout; a frame only changes their text and classes, so nothing jumps.

import type { Team } from "../../engine/seats.ts";
import type { Hud, Mark, Score } from "../ui/hud.ts";
import type { Geometry, PerPlace, Place, TagSpot } from "../ui/layout.ts";
import { TAG_H } from "../ui/layout.ts";
import { pipSquare } from "../ui/domino.ts";
import { el, placeAt, shown } from "./dom.ts";

const PLACES: readonly Place[] = [0, 1, 2, 3];
/** How far a tag is moved back from its anchor, as a share of its own width, so the right part sits there. */
const SHIFT: { readonly [A in TagSpot["align"]]: string } = { start: "0", middle: "-50%", end: "-100%" };
const TEAMS: readonly Team[] = [0, 1];

const LETTERS: { readonly [K in Exclude<Mark["kind"], "pip">]: string } = { doubles: "D", noTrump: "NT", nello: "N" };

/** A suit's marker as markup: a pip square, or a letter on its colour. */
export function markMarkup(mark: Mark): string {
  if (mark.kind === "pip") return pipSquare(mark.pip);
  return `<span class="letter ${mark.kind}">${LETTERS[mark.kind]}</span>`;
}

/** Tally marks in fives: four strokes and one across. */
export function tally(count: number): string {
  const strokes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const group = Math.floor(i / 5);
    const x0 = 2 + group * 22;
    const n = i % 5;
    strokes.push(n < 4 ? line(x0 + n * 4, 2, x0 + n * 4, 18) : line(x0 - 2, 16, x0 + 15, 4));
  }
  const width = 4 + Math.ceil(Math.max(count, 1) / 5) * 22;
  return `<svg class="tally" viewBox="0 0 ${width} 20" width="${width}" height="20" aria-hidden="true">${strokes.join("")}</svg>`;
}

function line(x1: number, y1: number, x2: number, y2: number): string {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`;
}

interface ScoreBox {
  readonly root: HTMLElement;
  readonly points: HTMLElement;
  readonly marks: HTMLElement;
  count: number;
}

function scoreBox(team: Team): ScoreBox {
  const root = el("div", `score team${team}`);
  const points = el("span", "points", "0");
  const marks = el("span", "marks");
  root.append(el("span", "name", `Team ${team + 1}`), points, marks);
  return { root, points, marks, count: -1 };
}

/** A tag as wide as its name, within its limits, its anchor point where the layout says. */
function placeTag(node: HTMLElement, tag: TagSpot): void {
  node.style.left = `${tag.x}px`;
  node.style.top = `${tag.y - TAG_H / 2}px`;
  node.style.height = `${TAG_H}px`;
  node.style.minWidth = `${tag.minW}px`;
  node.style.maxWidth = `${tag.maxW}px`;
  node.style.transform = `translateX(${SHIFT[tag.align]})`;
}

function four<T>(make: (place: number) => T): PerPlace<T> {
  return [make(0), make(1), make(2), make(3)];
}

export class HudView {
  readonly #history = el("div", "history");
  readonly #scores = el("div", "scores");
  readonly #boxes: readonly [ScoreBox, ScoreBox] = [scoreBox(0), scoreBox(1)];
  readonly #tags = four(() => el("div", "tag"));
  readonly #labels = four(() => el("div", "bidLabel off"));
  readonly #trump = el("div", "trump off");
  readonly #trumpMark = el("div", "mark");
  readonly #lead = el("div", "lead");
  readonly #leadMark = el("div", "mark");
  readonly #note = el("div", "note off");
  /** What each marker shows now, so it is only redrawn when it changes. */
  #shown = { trump: "", lead: "" };

  constructor(root: HTMLElement) {
    this.#scores.append(this.#boxes[0].root, this.#boxes[1].root);
    this.#trump.append(this.#trumpMark, el("span", "caption", "TRUMP"));
    this.#lead.append(el("span", "caption", "LEAD"), this.#leadMark);
    root.append(this.#history, this.#scores, ...this.#tags, ...this.#labels, this.#lead, this.#trump, this.#note);
  }

  /** Puts everything where the layout says. */
  place(geo: Geometry): void {
    placeAt(this.#history, geo.history.box);
    placeAt(this.#scores, geo.scores);
    placeAt(this.#trump, geo.trump);
    this.#trump.style.setProperty("--k", String(geo.trumpScale));
    placeAt(this.#lead, geo.lead);
    const below = geo.lead.y + geo.lead.h + 6;
    placeAt(this.#note, { x: geo.lead.x + geo.lead.w / 2 - 90, y: below, w: 180, h: TAG_H });
    for (const place of PLACES) placeTag(this.#tags[place], geo.tags[place]);
    for (const place of PLACES) {
      const p = geo.spots[place];
      placeAt(this.#labels[place], { x: p.x - 40, y: p.y - TAG_H / 2, w: 80, h: TAG_H });
    }
  }

  draw(hud: Hud): void {
    for (const team of TEAMS) this.#score(this.#boxes[team], hud.scores[team]);
    for (const place of PLACES) {
      const tag = hud.tags[place];
      const node = this.#tags[place];
      node.textContent = tag.name;
      node.className = `tag team${tag.team}`;
      node.classList.toggle("turn", tag.turn);
      node.classList.toggle("out", tag.out);
      node.classList.toggle("away", tag.away);
    }
    for (const place of PLACES) {
      const label = hud.labels[place];
      const node = this.#labels[place];
      node.className = `bidLabel ${label?.kind ?? "off"}`;
      if (label !== null) node.textContent = label.text;
    }
    this.#marker("trump", this.#trump, this.#trumpMark, hud.trump);
    this.#marker("lead", this.#lead, this.#leadMark, hud.lead, true);
    shown(this.#note, hud.note !== null);
    if (hud.note !== null) this.#note.textContent = hud.note;
  }

  #score(box: ScoreBox, score: Score): void {
    box.points.textContent = String(score.points);
    if (box.count === score.marks) return;
    box.count = score.marks;
    box.marks.innerHTML = tally(score.marks);
  }

  /** The LEAD box stays in view, empty, between tricks; the trump marker shows only once there is trump. */
  #marker(which: "trump" | "lead", box: HTMLElement, holder: HTMLElement, mark: Mark | null, keep = false): void {
    shown(box, keep || mark !== null);
    const markup = mark === null ? "" : markMarkup(mark);
    if (this.#shown[which] === markup) return;
    this.#shown[which] = markup;
    holder.innerHTML = markup;
  }
}
