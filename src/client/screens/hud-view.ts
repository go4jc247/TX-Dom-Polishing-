// Draws what the table says around the tiles (ui/hud.ts decides what): the two score boxes with their tally marks,
// each seat's tag, the bids lying at the played spots, the trump marker, the LEAD box and a note. Every element is
// made once and placed from the layout; a frame only changes their text and classes, so nothing jumps.

import type { Team } from "../../engine/seats.ts";
import type { BidLabel, Hud, Mark, Score, Tag } from "../ui/hud.ts";
import { tally, teamName } from "../ui/hud.ts";
import type { Geometry, TagSpot } from "../ui/layout/frame.ts";
import { atPlace, TAG_H } from "../ui/layout/frame.ts";
import { pipSquare } from "../ui/domino.ts";
import { el, placeAt, shown } from "./dom.ts";

/** How far a tag is moved back from its anchor, as a share of its own width, so the right part sits there. */
const SHIFT: { readonly [A in TagSpot["align"]]: string } = { start: "0", middle: "-50%", end: "-100%" };
const TEAMS: readonly Team[] = [0, 1];

const LETTERS: { readonly [K in Exclude<Mark["kind"], "pip">]: string } = { doubles: "D", noTrump: "NT", nello: "N" };

/** A suit's marker as markup: a pip square, or a letter on its colour. */
export function markMarkup(mark: Mark): string {
  if (mark.kind === "pip") return pipSquare(mark.pip);
  return `<span class="letter ${mark.kind}">${LETTERS[mark.kind]}</span>`;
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
  root.append(el("span", "name", teamName(team)), points, marks);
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

/** A bid label's writing, biggest first: a side seat's label is only as wide as the tile at its spot. */
const LABEL_FONTS = [14, 12, 10] as const;

/** Sets the biggest writing at which the text fits its box on one line. */
function fitText(node: HTMLElement): void {
  for (const px of LABEL_FONTS) {
    node.style.fontSize = `${px}px`;
    if (node.scrollWidth <= node.clientWidth) return;
  }
}

/** A seat's tag as the HUD says: its name, team colour, and whether it moves, sits out or is away. */
function drawTag(node: HTMLElement, tag: Tag): void {
  node.textContent = tag.name;
  node.className = `tag team${tag.team}`;
  node.classList.toggle("turn", tag.turn);
  node.classList.toggle("out", tag.out);
  node.classList.toggle("away", tag.away);
}

function drawLabel(node: HTMLElement, label: BidLabel | null): void {
  node.className = `bidLabel ${label?.kind ?? "off"}`;
  if (label !== null && node.textContent !== label.text) {
    node.textContent = label.text;
    fitText(node);
  }
}

export class HudView {
  readonly #history = el("div", "history");
  readonly #scores = el("div", "scores");
  readonly #boxes: readonly [ScoreBox, ScoreBox] = [scoreBox(0), scoreBox(1)];
  /** A tag and a bid label per place round the game's table, made when the layout first says how many places. */
  #tags: HTMLElement[] = [];
  #labels: HTMLElement[] = [];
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
    root.append(this.#history, this.#scores, this.#lead, this.#trump, this.#note);
  }

  /** Puts everything where the layout says. */
  place(geo: Geometry): void {
    placeAt(this.#history, geo.history.box);
    placeAt(this.#scores, geo.scores);
    this.#scores.classList.toggle("stacked", geo.sideways);
    placeAt(this.#trump, geo.trump);
    this.#trump.style.setProperty("--k", String(geo.trumpScale));
    placeAt(this.#lead, geo.lead);
    const below = geo.lead.y + geo.lead.h + 6;
    placeAt(this.#note, { x: geo.lead.x + geo.lead.w / 2 - 90, y: below, w: 180, h: TAG_H });
    this.#seat(geo.tags.length);
    geo.tags.forEach((tag, place) => placeTag(atPlace(this.#tags, place), tag));
    geo.labels.forEach((box, place) => {
      const node = atPlace(this.#labels, place);
      placeAt(node, box);
      fitText(node);
    });
  }

  draw(hud: Hud): void {
    for (const team of TEAMS) this.#score(this.#boxes[team], hud.scores[team]);
    hud.tags.forEach((tag, place) => drawTag(atPlace(this.#tags, place), tag));
    hud.labels.forEach((label, place) => drawLabel(atPlace(this.#labels, place), label));
    this.#marker("trump", this.#trump, this.#trumpMark, hud.trump);
    this.#marker("lead", this.#lead, this.#leadMark, hud.lead, true);
    shown(this.#note, hud.note !== null);
    if (hud.note !== null) this.#note.textContent = hud.note;
  }

  /**
   * A tag and a label for each of `places` places, in the page order the HUD has always had (before the LEAD box), so
   * they stack as before. Made again only when the number of places changes (another game).
   */
  #seat(places: number): void {
    if (this.#tags.length === places) return;
    for (const node of [...this.#tags, ...this.#labels]) node.remove();
    this.#tags = Array.from({ length: places }, () => el("div", "tag"));
    this.#labels = Array.from({ length: places }, () => el("div", "bidLabel off"));
    this.#lead.before(...this.#tags, ...this.#labels);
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
