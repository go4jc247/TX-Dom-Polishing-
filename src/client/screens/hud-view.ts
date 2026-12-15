// Draws what the table says around the tiles (ui/hud.ts decides what): the score boxes (the teams' with their tally
// marks, or Texas Moon's three with their bid and tricks line), each seat's tag, its cutout (the outlined box its
// played tile lies in, drawn like the LEAD box) with its bid inside, the trump marker, the LEAD box, a note, Texas
// Moon's widow caption and the strips along its history's groups. Every element is made once and placed from the
// layout; a frame only changes their text and classes, so nothing jumps. The tiles lie over all of it, so a tile
// played into a cutout covers the bid there until its trick is taken.

import type { BidLabel, Hud, Mark, Score, Tag } from "../ui/hud.ts";
import { tally } from "../ui/tally.ts";
import type { Strip } from "../ui/history.ts";
import type { Geometry, TagSpot } from "../ui/layout/frame.ts";
import { atPlace, TAG_H } from "../ui/layout/frame.ts";
import { noteBox } from "../ui/layout/note.ts";
import { RADIUS, suitSquare } from "../ui/domino.ts";
import { el, placeAt, reducedMotion, shown } from "./dom.ts";

/** How far a tag is moved back from its anchor, as a share of its own width, so the right part sits there. */
const SHIFT: { readonly [A in TagSpot["align"]]: string } = { start: "0", middle: "-50%", end: "-100%" };

const LETTERS: { readonly [K in Exclude<Mark["kind"], "pip">]: string } = {
  doubles: "D",
  noTrump: "NT",
  nello: "Low",
  nelloDoubles: "Low",
};

/** What the trump marker's caption says: TRUMP, or in a Low hand which way doubles go, a word a line (R-065). */
export function trumpCaption(mark: Mark): string {
  if (mark.kind === "nello") return "Regular";
  if (mark.kind === "nelloDoubles") return "Doubles catch doubles";
  return "TRUMP";
}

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
  /** The marks drawn, so the tally is only drawn again when they change. */
  count: number;
  /** Texas Moon: the points the box is showing or counting toward; null before its first drawing. */
  target: number | null;
}

/** A score box in its side's colour: name, points, and the marks (or Texas Moon's line). */
/** A score box this high or less holds its name, points and marks on one line. */
const THIN_SCORES = 48;
/** Score boxes this wide or less, two to a line (Tennessee 51's side panel), pack their name and points tighter. */
const NARROW_SCORES = 220;

function scoreBox(score: Score): ScoreBox {
  const root = el("div", `score team${score.side}`);
  const name = el("span", "name", score.name);
  const points = el("span", "points", "0");
  const under = el("span", score.marks === null ? "line" : "marks");
  root.append(name, points, under);
  return { root, name, points, under, count: -1, target: null };
}

/** Where a score box's sparkles twinkle, across it from the left, and how long after the flourish starts. */
const SPARKLES: readonly (readonly [string, string, number])[] = [
  ["58%", "20%", 250],
  ["76%", "70%", 500],
  ["90%", "30%", 750],
];

/**
 * A score box that just gained marks (John, 2026-12-08): it swells and glows while its new strokes are drawn in, and
 * sparkles twinkle over it (screens.css .score.gained). Played again on each gain.
 */
function celebrate(root: HTMLElement): void {
  for (const old of root.querySelectorAll(".sparkle")) old.remove();
  root.classList.remove("gained");
  // a frame later, so the flourish plays again from its start
  requestAnimationFrame(() => {
    root.classList.add("gained");
    for (const [left, top, delay] of SPARKLES) {
      const star = el("span", "sparkle");
      star.style.left = left;
      star.style.top = top;
      star.style.animationDelay = `${delay}ms`;
      root.append(star);
    }
  });
}

/** Texas Moon's boxes take their hand's points one after another, this far apart (John, 2026-12-12). */
export const STEP_MS = 900;
/** How long a box's points take to count to their new score. */
const COUNT_MS = 600;
/** How long the small +2 or -6 stays in a box. */
const DELTA_MS = 1800;

/** One box's change of points at a hand's end. */
interface Gain {
  readonly box: ScoreBox;
  readonly from: number;
}

/**
 * A Texas Moon box takes its hand's points (John, 2026-12-12: "one player at a time"): a small +2 or -6 shows in it,
 * its points count to the new score, and it swells with sparkles for a gain, or shakes for a loss.
 */
function takePoints({ box, from }: Gain): void {
  const to = box.target ?? from;
  const delta = el("span", "delta", to > from ? `+${to - from}` : String(to - from));
  box.root.append(delta);
  setTimeout(() => delta.remove(), DELTA_MS);
  box.root.classList.remove("lost", "gained");
  if (to > from) celebrate(box.root);
  else requestAnimationFrame(() => box.root.classList.add("lost"));
  const start = performance.now();
  const tick = (now: number): void => {
    const done = Math.min(1, (now - start) / COUNT_MS);
    box.points.textContent = String(done < 1 ? Math.round(from + (to - from) * done) : (box.target ?? to));
    if (done < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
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

/** A small robot's head, beside the name of a seat a bot plays (John, 2026-12-13). */
const ROBOT =
  '<svg class="robot" viewBox="0 0 24 24" aria-hidden="true"><line x1="12" y1="2.5" x2="12" y2="6" />' +
  '<circle cx="12" cy="2.5" r="1.6" class="fill" /><rect x="4" y="6" width="16" height="13" rx="4" class="fill" />' +
  '<circle cx="9" cy="12" r="1.9" class="eye" /><circle cx="15" cy="12" r="1.9" class="eye" />' +
  '<rect x="1.5" y="10" width="2.5" height="5" rx="1" class="fill" /><rect x="20" y="10" width="2.5" height="5" rx="1" class="fill" />' +
  '<line x1="9" y1="16" x2="15" y2="16" class="mouth" /></svg>';

/** A seat's tag as the HUD says: its name, team colour, whether it moves, sits out or is away, and a bot's robot. */
function drawTag(node: HTMLElement, tag: Tag): void {
  const name = el("span", "tagName", tag.name);
  node.replaceChildren(name);
  if (tag.bot) node.insertAdjacentHTML("beforeend", ROBOT);
  if (tag.signalInfo) node.append(el("span", "signalInfo", "i"));
  node.setAttribute("aria-label", tag.bot ? `${tag.name}, played by a bot` : tag.name);
  node.className = `tag team${tag.side}`;
  node.classList.toggle("turn", tag.turn);
  node.classList.toggle("out", tag.out);
  node.classList.toggle("away", tag.away);
  node.classList.toggle("bot", tag.bot);
  node.classList.toggle("hasInfo", tag.signalInfo);
  // Too narrow for the name: its initials instead of a cut-off letter or two (John, 2026-12-15).
  if (name.scrollWidth > name.clientWidth + 1) name.textContent = tag.initials;
}

/**
 * A bid in its cutout. One going off keeps its writing and colour while it fades. Answers whether a bid has just been
 * made there (it was off, or said something else), so its cutout can move.
 */
function drawLabel(node: HTMLElement, label: BidLabel | null, cutout: HTMLElement): boolean {
  if (label === null) {
    node.classList.add("off");
    return false;
  }
  const fresh = node.classList.contains("off") || node.textContent !== label.text;
  node.className = `bidLabel ${label.kind}`;
  if (node.textContent === label.text) return fresh;
  node.textContent = label.text;
  fitText(node, cutout);
  return fresh;
}

/** A pass buzzes side to side in place, dying out: four shakes, at about the pace of a bid's wiggle (R-063). */
// A moving cutout sits above the HUD's other boxes (the LEAD box comes after the cutouts on the page), so no outline
// shows through it.
const BUZZ: Keyframe[] = [0, -4, 4, -4, 4, -3, 2, -1, 0].map((x) => ({ translate: `${x}px 0`, zIndex: "1" }));
export const BUZZ_MS = 600;

/**
 * A bid pops up off the table, bigger with a shadow under it (a springy rise that overshoots a touch), wiggles "look at
 * me" while up, and settles back (R-063). Each swing eases in and out on its own, about 135 ms apiece.
 */
const UP = { scale: "1.22", translate: "0 -8px", boxShadow: "0 12px 16px rgba(0, 0, 0, 0.45)", zIndex: "1" };
const DOWN = { scale: "1", translate: "0 0", rotate: "0deg", boxShadow: "0 0 0 rgba(0, 0, 0, 0)", zIndex: "1" };
const SWING = "ease-in-out";
/** A springy rise that overshoots a touch. */
const POP = "cubic-bezier(0.34, 1.56, 0.64, 1)";
const LIFT: Keyframe[] = [
  { ...DOWN, offset: 0, easing: POP },
  { ...UP, rotate: "0deg", offset: 0.14, easing: SWING },
  { ...UP, rotate: "-6deg", offset: 0.23, easing: SWING },
  { ...UP, rotate: "6deg", offset: 0.32, easing: SWING },
  { ...UP, rotate: "-5deg", offset: 0.41, easing: SWING },
  { ...UP, rotate: "4deg", offset: 0.5, easing: SWING },
  { ...UP, rotate: "-2deg", offset: 0.59, easing: SWING },
  { ...UP, rotate: "0deg", offset: 0.66 },
  { ...UP, rotate: "0deg", offset: 0.82, easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
  { ...DOWN, offset: 1 },
];
export const LIFT_MS = 1500;

/**
 * Moves a cutout, the outline and the bid in it together, as a bid or a pass lands there, at `speed` times the usual
 * pace. Answers how long it moves, in milliseconds.
 */
function bump(cutout: HTMLElement, kind: BidLabel["kind"], speed: number): number {
  if (reducedMotion()) return 0;
  for (const a of cutout.getAnimations()) a.cancel();
  const ms = (kind === "pass" ? BUZZ_MS : LIFT_MS) / speed;
  cutout.animate(kind === "pass" ? BUZZ : LIFT, ms);
  return ms;
}

/**
 * The trump just named pops up big in the middle of the table (from `from`, the move there from its corner), wiggles
 * "look at me" as a bid does, holds a moment, then glides down to its corner (R-064). It sits above the HUD's other
 * boxes while it moves. This is the whole marker's rise and glide, caption and all; WIGGLE turns its square alone, so
 * the caption stays level.
 */
function announce(from: { x: number; y: number }): Keyframe[] {
  const mid = `${from.x}px ${from.y}px`;
  const big = { translate: mid, scale: "2.2", opacity: "1", zIndex: "2" };
  return [
    { translate: mid, scale: "0.4", opacity: "0", zIndex: "2", offset: 0, easing: POP },
    { ...big, offset: 0.12 },
    { ...big, offset: 0.64, easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
    { translate: "0 0", scale: "1", opacity: "1", zIndex: "2", offset: 1 },
  ];
}
/** The trump marker's square wiggling while the marker is up, in step with `announce`. */
const WIGGLE: Keyframe[] = [
  { rotate: "0deg", offset: 0 },
  { rotate: "0deg", offset: 0.12, easing: SWING },
  { rotate: "-6deg", offset: 0.19, easing: SWING },
  { rotate: "6deg", offset: 0.26, easing: SWING },
  { rotate: "-5deg", offset: 0.33, easing: SWING },
  { rotate: "3deg", offset: 0.4, easing: SWING },
  { rotate: "0deg", offset: 0.47 },
  { rotate: "0deg", offset: 1 },
];
export const ANNOUNCE_MS = 2000;
/** How long the trump marker's caption takes to fade in once the marker has settled (R-064, R-065). */
export const CAPTION_FADE_MS = 400;

export class HudView {
  readonly #history = el("div", "history");
  readonly #scores = el("div", "scores");
  /** The high bid under the score boxes, "P4 bid 32" (John). */
  readonly #bidLine = el("div", "bidLine");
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
  readonly #trumpCaption = el("span", "caption", "TRUMP");
  readonly #lead = el("div", "lead");
  readonly #leadMark = el("div", "mark");
  readonly #note = el("div", "note off");
  /** What each marker shows now, so it is only redrawn when it changes. */
  #shown = { trump: "", lead: "" };
  /** From the trump marker's corner to the middle of the table (the LEAD box's centre), where it first shows. */
  #trumpFrom = { x: 0, y: 0 };

  /** Called when a tag with the ⓘ is tapped: the partner signal's explanation opens (R-087). */
  readonly #onInfo: () => void;

  constructor(root: HTMLElement, onInfo: () => void = () => {}) {
    this.#onInfo = onInfo;
    this.#trump.append(this.#trumpMark, this.#trumpCaption);
    this.#lead.append(el("span", "caption", "LEAD"), this.#leadMark);
    root.append(this.#history, this.#scores, this.#lead, this.#trump, this.#note, this.#widow, this.#strips);
  }

  /** Puts everything where the layout says. */
  place(geo: Geometry): void {
    placeAt(this.#history, geo.history.box);
    placeAt(this.#scores, geo.scores);
    // Sideways the boxes stack their marks under the name, except in a thin score line (Tennessee 51's).
    this.#scores.classList.toggle("stacked", geo.sideways && geo.scores.h > THIN_SCORES);
    this.#scores.classList.toggle("narrow", geo.sideways && geo.scores.w < NARROW_SCORES);
    // Sideways the two teams' boxes stack one over the other, left of the standing history (R-084).
    this.#scores.classList.toggle("column", geo.sideways && geo.scores.h > geo.scores.w);
    if (geo.widow !== null) placeAt(this.#widow, geo.widow.caption);
    placeAt(this.#trump, geo.trump);
    this.#trump.style.setProperty("--k", String(geo.trumpScale));
    this.#trumpFrom = {
      x: geo.lead.x + geo.lead.w / 2 - (geo.trump.x + geo.trump.w / 2),
      y: geo.lead.y + geo.lead.h / 2 - (geo.trump.y + geo.trump.h / 2),
    };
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

  /**
   * Draws the HUD, with the strips along the history's groups where the game has them. Motion: the speed to move a bid
   * that just landed, when the frame brings one, else null (a bid already on the table doesn't move again). Answers how
   * long the bid moves, in milliseconds.
   */
  draw(hud: Hud, strips: readonly Strip[], motion: number | null = null): number {
    let moving = 0;
    this.#makeBoxes(hud.scores);
    const gains = this.#moonGains(hud.scores);
    hud.scores.forEach((score, side) => this.#score(atPlace(this.#boxes, side), score));
    gains.forEach((gain, i) => setTimeout(() => takePoints(gain), i * STEP_MS));
    this.#bidLine.textContent = hud.bid ?? "";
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
    hud.labels.forEach((label, place) => {
      const cutout = atPlace(this.#cutouts, place);
      const fresh = drawLabel(atPlace(this.#labels, place), label, cutout);
      if (fresh && label !== null && motion !== null) moving = Math.max(moving, bump(cutout, label.kind, motion));
    });
    const trumpWas = this.#shown.trump;
    this.#marker("trump", this.#trump, this.#trumpMark, hud.trump);
    // Kept as it was while the marker fades out at the hand's end.
    if (hud.trump !== null) this.#trumpCaption.textContent = trumpCaption(hud.trump);
    if (motion !== null && trumpWas === "" && hud.trump !== null) moving = Math.max(moving, this.#announce(motion));
    this.#marker("lead", this.#lead, this.#leadMark, hud.lead, true);
    shown(this.#note, hud.note !== null);
    if (hud.note !== null) this.#note.textContent = hud.note;
    return moving;
  }

  /**
   * A tag and a cutout with its bid for each of `places` places, in the page order the HUD has always had (before the
   * LEAD box), so they stack as before. Made again only when the number of places changes (another game).
   */
  #seat(places: number): void {
    if (this.#tags.length === places) return;
    for (const node of [...this.#tags, ...this.#cutouts]) node.remove();
    this.#tags = Array.from({ length: places }, () => {
      const node = el("div", "tag");
      node.onclick = () => {
        if (node.classList.contains("hasInfo")) this.#onInfo();
      };
      return node;
    });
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
    // Two teams' boxes have the bid line under them; Texas Moon's three have none.
    const line = scores.length === 3 ? [] : [this.#bidLine];
    this.#scores.replaceChildren(...this.#boxes.map((box) => box.root), ...line);
    this.#scores.classList.toggle("three", scores.length === 3);
  }

  /**
   * Texas Moon's boxes whose points changed, in seat order, each to take them in its turn; none with reduced motion, at
   * a box's first drawing, or when every score goes back to 0 (a new game). Each box's target is its new score.
   */
  #moonGains(scores: readonly Score[]): Gain[] {
    if (scores.some((score) => score.marks !== null)) return [];
    const fresh = scores.every((score) => score.points === 0);
    const gains: Gain[] = [];
    scores.forEach((score, side) => {
      const box = atPlace(this.#boxes, side);
      const from = box.target;
      box.target = score.points;
      if (from !== null && from !== score.points && !fresh && !reducedMotion()) gains.push({ box, from });
      else if (from !== score.points) box.points.textContent = String(score.points);
    });
    return gains;
  }

  #score(box: ScoreBox, score: Score): void {
    if (score.marks !== null) box.points.textContent = String(score.points);
    if (box.name.textContent !== score.name) box.name.textContent = score.name;
    if (score.line !== null) box.under.textContent = score.line;
    if (score.marks === null || box.count === score.marks) return;
    const before = box.count;
    box.count = score.marks;
    // marks gained in play (not the first drawing, nor a new game's) are drawn in with a flourish (John)
    const gained = before >= 0 && score.marks > before ? score.marks - before : 0;
    box.under.innerHTML = tally(score.marks, gained);
    if (gained > 0) celebrate(box.root);
  }

  /**
   * Shows the trump just named (R-064), at `speed` times the usual pace. Its caption (TRUMP, or in a Low hand Regular
   * or Doubles catch doubles) is hidden until the marker has settled, then fades in (R-064, R-065). Answers how long
   * it moves, in milliseconds.
   */
  #announce(speed: number): number {
    if (reducedMotion()) return 0;
    for (const a of this.#trump.getAnimations({ subtree: true })) a.cancel();
    const ms = ANNOUNCE_MS / speed;
    this.#trump.animate(announce(this.#trumpFrom), ms);
    this.#trumpMark.animate(WIGGLE, ms);
    const fade = CAPTION_FADE_MS / speed;
    const settled = ms / (ms + fade);
    this.#trumpCaption.animate([{ opacity: 0 }, { opacity: 0, offset: settled }, { opacity: 1 }], ms + fade);
    return ms;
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
