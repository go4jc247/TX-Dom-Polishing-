// The tournament's board on the page (bracket-board.ts lays it out): one fixed-size board in a window you drag, pinch
// or wheel to zoom, with − and + buttons for a mouse. When results come in since it was last shown, the round's end
// plays (John, 2026-12-15): the new winners turn gold together with a little hello and the losers grey out, then the
// lines to the next round light all at once, then the names land in their new places. A camera moves the window by
// itself (John: "it should be a wide angle show you the whole tree and then it should zoom in on the relevant section
// with you in it"): the whole tree when the screen opens, then a glide to your table; to the tables a round's end
// changes while it plays, then on to your next table. Dragging or zooming stops a glide; the next one moves on.

import "./bracket-board.css";
import type { Board, BoardBox, BoardLine, Changes, Size, View } from "../ui/bracket-board.ts";
import {
  LINE_H,
  STANDING_H,
  between,
  changedRect,
  changesOf,
  clampView,
  isQuiet,
  panBy,
  startView,
  viewOn,
  wideView,
  zoomAt,
} from "../ui/bracket-board.ts";
import { el, reducedMotion } from "./dom.ts";

/** The round's end: winners at once, the lines after, the names after them (ms after the board is shown). */
const STEPS: readonly { readonly at: number; readonly stage: string }[] = [
  { at: 450, stage: "bdWinners" },
  { at: 1750, stage: "bdLines" },
  { at: 2450, stage: "bdNames" },
  { at: 3300, stage: "" },
];
const ZOOM_STEP = 1.25;
/** How long the whole tree shows when the screen opens, before the camera moves in. */
const WIDE_HOLD_MS = 1400;
/** The camera's glides: in to your table, over to a round's end. */
const GLIDE_IN_MS = 1200;
const GLIDE_OVER_MS = 900;
/** A round's end waits for the camera to arrive. */
const PLAY_AFTER_MS = 1000;
/** A pause before what follows a board with nothing playing. */
const SETTLE_MS = 600;

export class BoardView {
  readonly node = el("div", "bdPort");
  readonly #board = el("div", "bdBoard");
  readonly #pointers = new Map<number, { x: number; y: number }>();
  #shown: Board | null = null;
  #waiting: Board | null = null;
  #view: View | null = null;
  #timers: ReturnType<typeof setTimeout>[] = [];
  #playing = false;
  #key = "";
  /** The screen just opened: show the whole tree first. */
  #opening = true;
  #cues: ReturnType<typeof setTimeout>[] = [];
  #glide = 0;
  #after: (() => void)[] = [];

  constructor() {
    const zoom = el("div", "bdZoom");
    zoom.append(this.#zoomButton("−", 1 / ZOOM_STEP, "Zoom out"), this.#zoomButton("+", ZOOM_STEP, "Zoom in"));
    this.node.append(this.#board, zoom);
    this.node.addEventListener("pointerdown", (e) => this.#down(e));
    this.node.addEventListener("pointerdown", () => this.#still(), true);
    this.node.addEventListener("wheel", () => this.#still(), true);
    this.node.addEventListener("pointermove", (e) => this.#move(e));
    for (const kind of ["pointerup", "pointercancel", "pointerleave"] as const)
      this.node.addEventListener(kind, (e) => this.#pointers.delete(e.pointerId));
    this.node.addEventListener("wheel", (e) => this.#wheel(e), { passive: false });
    new ResizeObserver(() => this.#fit()).observe(this.node);
  }

  /** Runs `fn` once the round's end playing now (if any) is over. */
  afterward(fn: () => void): void {
    if (this.#playing) this.#after.push(fn);
    else setTimeout(fn, SETTLE_MS);
  }

  /** The screen opened: the next board shown starts on the whole tree. */
  opened(): void {
    this.#opening = true;
  }

  /** Shows `board`, playing the round's end for what changed since the last; `key` names the tournament. */
  show(board: Board, key: string): void {
    if (key !== this.#key) {
      this.#key = key;
      this.#shown = null;
      this.#view = null;
      this.#opening = true;
    }
    if (this.#playing) {
      this.#waiting = board;
      return;
    }
    const changes = changesOf(this.#shown, board);
    this.#shown = board;
    this.#draw(board, changes);
    const port = this.#port();
    if (port.w === 0 || port.h === 0) return;
    const quiet = isQuiet(changes) || reducedMotion();
    if (this.#opening) this.#openOn(board, port, quiet ? null : changes);
    else if (!quiet) this.#follow(board, port, changes, 0);
  }

  /** The whole tree, held a moment, then either the round's end or the glide in to your table. */
  #openOn(board: Board, port: Size, changes: Changes | null): void {
    this.#opening = false;
    this.#still();
    this.#view = wideView(board, port);
    this.#apply();
    if (changes === null) this.#cue(WIDE_HOLD_MS, () => this.#glideTo(startView(board, this.#port()), GLIDE_IN_MS));
    else this.#follow(board, port, changes, WIDE_HOLD_MS);
  }

  /** A round's end: the camera over the tables it changes, the end played there, then on to your next table. */
  #follow(board: Board, port: Size, changes: Changes, after: number): void {
    const rect = changedRect(board, changes);
    if (rect !== null) this.#cue(after, () => this.#glideTo(viewOn(rect, board, this.#port()), GLIDE_OVER_MS));
    this.#play(after + PLAY_AFTER_MS);
  }

  #cue(ms: number, fn: () => void): void {
    this.#cues.push(setTimeout(fn, ms));
  }

  /** The camera glides to `to`; a press or the wheel stops it. */
  #glideTo(to: View, ms: number): void {
    const from = this.#view;
    if (from === null) return;
    cancelAnimationFrame(this.#glide);
    const start = performance.now();
    const step = (now: number): void => {
      const t = (now - start) / ms;
      this.#view = between(from, to, t, this.#port());
      this.#apply();
      if (t < 1) this.#glide = requestAnimationFrame(step);
    };
    this.#glide = requestAnimationFrame(step);
  }

  /** You took over the window: the camera stops where it is until the next thing happens. */
  #still(): void {
    cancelAnimationFrame(this.#glide);
    this.#cues.forEach(clearTimeout);
    this.#cues = [];
  }

  /** Stops a round's end that is playing, leaving the board as it ends. */
  stop(): void {
    this.#still();
    this.#timers.forEach(clearTimeout);
    this.#timers = [];
    this.#playing = false;
    this.#board.className = "bdBoard";
  }

  #play(after: number): void {
    this.#playing = true;
    this.#board.className = "bdBoard bdEven";
    this.#timers = STEPS.map(({ at, stage }) =>
      setTimeout(() => {
        this.#board.className = stage === "" ? "bdBoard" : `bdBoard ${stage}`;
        if (stage === "") this.#done();
      }, after + at),
    );
  }

  #done(): void {
    this.#playing = false;
    this.#timers = [];
    const board = this.#shown;
    if (board !== null && this.#waiting === null) this.#glideTo(startView(board, this.#port()), GLIDE_IN_MS);
    const after = this.#after;
    this.#after = [];
    after.forEach((fn) => fn());
    const next = this.#waiting;
    this.#waiting = null;
    if (next !== null) this.show(next, this.#key);
  }

  #draw(board: Board, changes: Changes): void {
    this.#board.style.width = `${board.width}px`;
    this.#board.style.height = `${board.height}px`;
    const parts: HTMLElement[] = [];
    for (const c of board.columns) parts.push(at(el("div", "bdHead", c.name), c.x, 0, c.w, LINE_H));
    for (const w of board.wires) {
      const fresh = changes.wires.has(w.key) ? " fresh" : "";
      parts.push(at(el("div", `bdWire${w.lit ? " lit" : ""}${fresh}`), w.x, w.y, w.w, w.h));
    }
    for (const box of board.boxes) parts.push(boxNode(box, changes));
    if (board.standings !== null) parts.push(standingsNode(board));
    this.#board.replaceChildren(...parts);
    this.#keep();
  }

  /** The window's size changed: the opening shot if the screen just opened, else the view held. */
  #fit(): void {
    const board = this.#shown;
    const port = this.#port();
    if (board === null || port.w === 0 || port.h === 0) return;
    if (this.#opening && !this.#playing) this.#openOn(board, port, null);
    else this.#keep();
  }

  /** The same view held within the board (the whole tree if there is none yet). */
  #keep(): void {
    const board = this.#shown;
    const port = this.#port();
    if (board === null || port.w === 0 || port.h === 0) return;
    this.#view = this.#view === null ? wideView(board, port) : clampView(this.#view, board, port);
    this.#apply();
  }

  #port(): Size {
    return { w: this.node.clientWidth, h: this.node.clientHeight };
  }

  #apply(): void {
    const v = this.#view;
    if (v !== null) this.#board.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.scale})`;
  }

  #change(to: (v: View, board: Board, port: Size) => View): void {
    const board = this.#shown;
    if (board === null || this.#view === null) return;
    this.#view = to(this.#view, board, this.#port());
    this.#apply();
  }

  #zoomButton(label: string, factor: number, name: string): HTMLButtonElement {
    const b = el("button", "bdZoomBtn", label);
    b.type = "button";
    b.setAttribute("aria-label", name);
    b.addEventListener("pointerdown", (e) => e.stopPropagation());
    b.addEventListener("click", () => {
      const p = this.#port();
      this.#change((v, board, port) => zoomAt(v, factor, { x: p.w / 2, y: p.h / 2 }, board, port));
    });
    return b;
  }

  #down(e: PointerEvent): void {
    this.node.setPointerCapture(e.pointerId);
    this.#pointers.set(e.pointerId, this.#local(e));
  }

  #move(e: PointerEvent): void {
    const was = this.#pointers.get(e.pointerId);
    if (was === undefined) return;
    const now = this.#local(e);
    const other = [...this.#pointers].find(([id]) => id !== e.pointerId)?.[1];
    this.#pointers.set(e.pointerId, now);
    if (other === undefined) {
      this.#change((v, board, port) => panBy(v, now.x - was.x, now.y - was.y, board, port));
      return;
    }
    const before = Math.hypot(was.x - other.x, was.y - other.y);
    const after = Math.hypot(now.x - other.x, now.y - other.y);
    if (before < 1) return;
    const mx = (now.x + other.x) / 2;
    const my = (now.y + other.y) / 2;
    const dx = (now.x - was.x) / 2;
    const dy = (now.y - was.y) / 2;
    this.#change((v, board, port) =>
      panBy(zoomAt(v, after / before, { x: mx, y: my }, board, port), dx, dy, board, port),
    );
  }

  #wheel(e: WheelEvent): void {
    e.preventDefault();
    const p = this.#local(e);
    this.#change((v, board, port) => zoomAt(v, Math.exp(-e.deltaY / 300), p, board, port));
  }

  #local(e: MouseEvent): { x: number; y: number } {
    const r = this.node.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
}

function at(node: HTMLElement, x: number, y: number, w: number, h: number): HTMLElement {
  node.style.left = `${x}px`;
  node.style.top = `${y}px`;
  node.style.width = `${w}px`;
  node.style.height = `${h}px`;
  return node;
}

function boxNode(box: BoardBox, changes: Changes): HTMLElement {
  const node = at(el("div", box.next ? "bdBox next" : "bdBox"), box.x, box.y, box.w, box.h);
  box.lines.forEach((line, k) => node.append(lineNode(line, changes, `${box.key}.${k}`)));
  return node;
}

function lineNode(line: BoardLine, changes: Changes, key: string): HTMLElement {
  const classes = ["bdLine", line.state];
  if (line.you) classes.push("you");
  if (changes.results.has(key)) classes.push("fresh");
  if (changes.names.has(key)) classes.push("landing");
  const node = el("div", classes.join(" "));
  node.append(el("span", "bdName", line.state === "open" ? "—" : line.name), el("span", "bdScore", line.score));
  return node;
}

function standingsNode(board: Board): HTMLElement {
  const s = board.standings;
  const node = el("div", "bdStandings");
  if (s === null) return node;
  at(node, s.x, s.y, s.w, (s.rows.length + 1) * STANDING_H + 8);
  const head = el("div", "bdStand head");
  head.append(el("span", "", "Player"), el("span", "", "Won"), el("span", "", "Bids"), el("span", "", "Pts"));
  node.append(head);
  for (const r of s.rows) {
    const row = el("div", r.you ? "bdStand you" : "bdStand");
    row.append(el("span", "", r.name), el("span", "", String(r.won)), el("span", "", String(r.bids)));
    row.append(el("span", "", String(r.points)));
    node.append(row);
  }
  return node;
}
