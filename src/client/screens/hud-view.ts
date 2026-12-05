// Draws what the table says around the tiles (ui/hud.ts decides what): the score boxes (the teams' with their tally
// marks, or Texas Moon's three with their bid and tricks line), each seat's tag, its cutout (the outlined box its
// played tile lies in, drawn like the LEAD box) with its bid inside, the trump marker, the LEAD box, a note, Texas
// Moon's widow caption and the strips along its history's groups. Every element is made once and placed from the
// layout; a frame only changes their text and classes, so nothing jumps. The tiles lie over all of it, so a tile
// played into a cutout covers the bid there until its trick is taken.

import type { BidLabel, Hud, Mark, Score, Tag } from "../ui/hud.ts";
import { tally } from "../ui/hud.ts";
import type { Strip } from "../ui/history.ts";
import type { Geometry, TagSpot } from "../ui/layout/frame.ts";
import { atPlace, TAG_H } from "../ui/layout/frame.ts";
import { noteBox } from "../ui/layout/note.ts";
import { RADIUS, suitSquare } from "../ui/domino.ts";
import { el, placeAt, shown } from "./dom.ts";

/** How far a tag is moved back from its anchor, as a share of its own width, so the right part sits there. */
const SHIFT: { readonly [A in TagSpot["align"]]: string } = { start: "0", middle: "-50%", end: "-100%" };

const LETTERS: { readonly [K in Exclude<Mark["kind"], "pip">]: string } = {
  doubles: "D",
  noTrump: "NT",
  nello: "N",
  nelloDoubles: "N",
};

/** A suit's marker as markup: an end of a tile in the player's look, or a letter on its colour. */
export function markMarkup(mark: Mark): string {
  if (mark.kind === "pip") return suitSquare(mark.pip);
  return `<span class="letter ${mark.kind}">${LETTERS[mark.kind]}</span>`;
}

interface ScoreBox {
  readonly root: HTMLElement;
  readonly name: HTMLElement;
  readonly points: HTMLElement;
  /** The tally marks, or Texas Moon's bid and tricks line. */
  readonly under: HTMLElement;
  /** A team's box: who bid and what (ui/hud.ts Score.bid). */
  readonly bid: HTMLElement;
  /** The marks drawn, so the tally is only drawn again when they change. */
  count: number;
}

/** A score box in its side's colour: name, points, the marks (or Texas Moon's line), and a team's bid line. */
function scoreBox(score: Score): ScoreBox {
  const root = el("div", `score team${score.side}`);
  const name = el("span", "name", score.name);
  const points = el("span", "points", "0");
  const under = el("span", score.marks === null ? "line" : "marks");
  const bid = el("span", "bid");
  root.append(name, points, under);
  if (score.bid !== null) root.append(bid);
  return { root, name, points, under, bid, count: -1 };
}

/** What kind of boxes a HUD's scores need: as many, each with marks or a line. */
function boxesKind(scores: readonly Score[]): string {
  return scores.map((score) => (score.marks === null ? "line" : "marks")).join();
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

/** A bid's writing, biggest first: it lies inside its cutout, the size of the tile at its spot. */
const LABEL_FONTS = [14, 12, 10] as const;

/**
 * Sets the biggest writing at which the bid fits inside its cutout on one line. A bid that doesn't fit even at the
 * smallest (a Nello bid on the smallest tables, any bid on a cramped table's tiny tiles) grows past the cutout,
 * centred on it, rather than be cut off.
 */
function fitText(node: HTMLElement, cutout: HTMLElement): void {
  for (const px of LABEL_FONTS) {
    node.style.fontSize = `${px}px`;
    if (node.offsetWidth <= cutout.clientWidth && node.offsetHeight <= cutout.clientHeight) return;
  }
}

/** A seat's tag as the HUD says: its name, team colour, and whether it moves, sits out or is away. */
function drawTag(node: HTMLElement, tag: Tag): void {
  node.textContent = tag.name;
  node.className = `tag team${tag.side}`;
  node.classList.toggle("turn", tag.turn);
  node.classList.toggle("out", tag.out);
  node.classList.toggle("away", tag.away);
}

/** A bid in its cutout. One going off keeps its writing and colour while it fades. */
function drawLabel(node: HTMLElement, label: BidLabel | null, cutout: HTMLElement): void {
  if (label === null) {
    node.classList.add("off");
    return;
  }
  node.className = `bidLabel ${label.kind}`;
  if (node.textContent === label.text) return;
  node.textContent = label.text;
  fitText(node, cutout);
}

export class HudView {
  readonly #history = el("div", "history");
  readonly #scores = el("div", "scores");
  /** A box per side, made when the HUD first says how many and of which kind. */
  #boxes: ScoreBox[] = [];
  #boxesKind = "";
  readonly #strips = el("div", "strips");
  readonly #widow = el("div", "widowCaption off");
  /**
   * A tag, a cutout and the bid in it per place round the game's table, made when the layout first says how many
   * places.
   */
  #tags: HTMLElement[] = [];
  #cutouts: HTMLElement[] = [];
  #labels: HTMLElement[] = [];
  readonly #trump = el("div", "trump off");
  readonly #trumpMark = el("div", "mark");
  readonly #lead = el("div", "lead");
  readonly #leadMark = el("div", "mark");
  readonly #note = el("div", "note off");
  /** What each marker shows now, so it is only redrawn when it changes. */
  #shown = { trump: "", lead: "" };

  constructor(root: HTMLElement) {
    this.#trump.append(this.#trumpMark, el("span", "caption", "TRUMP"));
    this.#lead.append(el("span", "caption", "LEAD"), this.#leadMark);
    root.append(this.#history, this.#scores, this.#lead, this.#trump, this.#note, this.#widow, this.#strips);
  }

  /** Puts everything where the layout says. */
  place(geo: Geometry): void {
    placeAt(this.#history, geo.history.box);
    placeAt(this.#scores, geo.scores);
    this.#scores.classList.toggle("stacked", geo.sideways);
    if (geo.widow !== null) placeAt(this.#widow, geo.widow.caption);
    placeAt(this.#trump, geo.trump);
    this.#trump.style.setProperty("--k", String(geo.trumpScale));
    placeAt(this.#lead, geo.lead);
    placeAt(this.#note, noteBox(geo));
    this.#seat(geo.tags.length);
    geo.tags.forEach((tag, place) => placeTag(atPlace(this.#tags, place), tag));
    geo.cutouts.forEach((box, place) => {
      const cutout = atPlace(this.#cutouts, place);
      placeAt(cutout, box);
      cutout.style.setProperty("--r", `${RADIUS * geo.played}px`);
      // A tiny cutout (Tennessee 51 on the smallest phones) keeps an outline round an open middle, not a solid bar.
      cutout.style.setProperty("--edge", `${Math.max(1, Math.min(3, Math.min(box.w, box.h) / 6))}px`);
      fitText(atPlace(this.#labels, place), cutout);
    });
  }

  /** Draws the HUD, with the strips along the history's groups where the game has them. */
  draw(hud: Hud, strips: readonly Strip[]): void {
    this.#makeBoxes(hud.scores);
    hud.scores.forEach((score, side) => this.#score(atPlace(this.#boxes, side), score));
    shown(this.#widow, hud.widow !== null);
    if (hud.widow !== null) this.#widow.textContent = hud.widow;
    this.#strips.replaceChildren(
      ...strips.map((strip) => {
        const node = el("div", `strip team${strip.side}`);
        placeAt(node, strip.box);
        return node;
      }),
    );
    hud.tags.forEach((tag, place) => drawTag(atPlace(this.#tags, place), tag));
    hud.labels.forEach((label, place) => drawLabel(atPlace(this.#labels, place), label, atPlace(this.#cutouts, place)));
    this.#marker("trump", this.#trump, this.#trumpMark, hud.trump);
    this.#marker("lead", this.#lead, this.#leadMark, hud.lead, true);
    shown(this.#note, hud.note !== null);
    if (hud.note !== null) this.#note.textContent = hud.note;
  }

  /**
   * A tag and a cutout with its bid for each of `places` places, in the page order the HUD has always had (before the
   * LEAD box), so they stack as before. Made again only when the number of places changes (another game).
   */
  #seat(places: number): void {
    if (this.#tags.length === places) return;
    for (const node of [...this.#tags, ...this.#cutouts]) node.remove();
    this.#tags = Array.from({ length: places }, () => el("div", "tag"));
    this.#labels = Array.from({ length: places }, () => el("div", "bidLabel off"));
    this.#cutouts = this.#labels.map((label) => {
      const cutout = el("div", "cutout");
      cutout.append(label);
      return cutout;
    });
    this.#lead.before(...this.#tags, ...this.#cutouts);
  }

  /** The score boxes the HUD needs, made again only when their number or kind changes (another game). */
  #makeBoxes(scores: readonly Score[]): void {
    const kind = boxesKind(scores);
    if (kind === this.#boxesKind) return;
    this.#boxesKind = kind;
    this.#boxes = scores.map(scoreBox);
    this.#scores.replaceChildren(...this.#boxes.map((box) => box.root));
    this.#scores.classList.toggle("three", scores.length === 3);
  }

  #score(box: ScoreBox, score: Score): void {
    box.points.textContent = String(score.points);
    if (box.name.textContent !== score.name) box.name.textContent = score.name;
    if (score.line !== null) box.under.textContent = score.line;
    if (score.bid !== null && box.bid.textContent !== score.bid) box.bid.textContent = score.bid;
    if (score.marks === null || box.count === score.marks) return;
    box.count = score.marks;
    box.under.innerHTML = tally(score.marks);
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
