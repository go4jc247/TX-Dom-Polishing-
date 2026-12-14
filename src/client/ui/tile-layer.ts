// The tile elements on the page, one per tile of the set, moved by the browser; each holds a front and a back, so it
// flips for real. The stage decides every pose; this file draws them, at once (`place`) or as moves (`run`).
//
// A run gives each element one animation that holds all its steps, so the steps of a deal can never come apart: the
// browser plays them as one, and pauses them as one when the page is hidden. Each element's end pose is set on it
// before its animation starts, so when an animation ends or is cancelled the element is where the stage last put it.
// A run that cuts into another starts each element from where it is drawn at that moment, worked out from the
// animation it cuts short.
//
// The front has two layers. A face that changes during a run (a deal: the old hand's tile goes to the pile face down,
// the new hand's tile comes out of it) is put in the hidden layer, and the layers trade places at the moment the
// element lies face down on the pile, on the same animation clock.
//
// A run's sound cues (cues.ts) are booked on the scheduler's clock once the browser has started its animations, so
// each plays when its tile lands; whatever stops a run takes back the cues it booked that have not played.

import type { Booked, Cue, Scheduler, Timed } from "./cues.ts";
import { cueTimes, takeBack } from "./cues.ts";
import { back, face } from "./domino.ts";
import type { Curve } from "./routes.ts";
import { EMPHASIZED, easedAt } from "./routes.ts";
import type { Cast, Move, Pose, Step } from "./stage.ts";
import { stepMs } from "./stage.ts";

/** How long an element cut short on its way takes to reach a place the next run leaves it at. */
export const SETTLE_MS = 180;

/** Where an element is drawn: its pose's numbers, with how far it is turned over (0 face up, 180 face down). */
export interface Place {
  readonly x: number;
  readonly y: number;
  readonly rot: number;
  readonly scale: number;
  readonly flip: number;
}

/**
 * One point on an element's path: where it is at `at` milliseconds into the run, and the curve it moves on from here
 * to the next point (null: it holds still, or this is the last point).
 */
export interface Key {
  readonly at: number;
  readonly place: Place;
  readonly ease: Curve | null;
}

/** An element's whole run: its path, and the faces it shows. */
export interface Track {
  readonly keys: readonly Key[];
  /** The front's markup from the start, or null to keep what it shows. */
  readonly face: string | null;
  /** A face that comes later in the run, while the element lies face down: from `at` on it shows `markup`. */
  readonly swap: { readonly at: number; readonly markup: string } | null;
  /** How long the run takes, at its usual pace. */
  readonly total: number;
}

export function placeOf(p: Pose): Place {
  return { x: p.x, y: p.y, rot: p.rot, scale: p.scale, flip: p.face === null ? 180 : 0 };
}

export function transform(p: Place): string {
  return `${restTransform(p)} perspective(600px) rotateY(${p.flip}deg)`;
}

/**
 * The transform of an element at rest (R-034): the same place, but flat, with no turn over. Its class `rest` shows the
 * side it lies on (style.css). A tile kept in 3D at rest is drawn on a 3D layer of its own, and some browsers draw that
 * layer's raster tiles with a see-through seam across the domino; flat, it is painted like any other element.
 */
export function restTransform(p: Place): string {
  return `translate(${p.x}px,${p.y}px) translate(-50%,-50%) rotate(${p.rot}deg) scale(${p.scale})`;
}

export function markupOf(p: Pose): string {
  return p.face === null ? "" : face(p.face, { trump: p.trump, dim: p.dim });
}

/**
 * Element `id`'s run through the steps, from `start` (where it is drawn now) while its front shows `shown`. An element
 * the steps leave still but that is drawn somewhere else (cut short on its way there) settles in SETTLE_MS.
 */
export function track(steps: readonly Step[], id: number, start: Place, shown: string): Track {
  return { ...path(steps, id, start), ...faces(steps, id, shown) };
}

/** Each step's move for element `id`, with the time into the run its step starts at. */
function movesOf(steps: readonly Step[], id: number): { readonly m: Move; readonly t: number }[] {
  let t = 0;
  return steps.map((step) => {
    const m = step[id];
    if (m === undefined) throw new Error(`step has no move for element ${id}`);
    const at = { m, t };
    t += stepMs(step);
    return at;
  });
}

/** The front's markup from the start of the run, and the one later face that differs, if any. */
function faces(steps: readonly Step[], id: number, shown: string): Pick<Track, "face" | "swap"> {
  const list = movesOf(steps, id).flatMap(({ m, t }) =>
    m.to.face === null ? [] : [{ at: t, markup: markupOf(m.to) }],
  );
  const face = list.findLast((f) => f.at === 0)?.markup ?? null;
  const swap = list.find((f) => f.at > 0 && f.markup !== (face ?? shown)) ?? null;
  return { face, swap };
}

/**
 * The element's path from `drawn` through the steps, and how long the run takes. Its turn is counted the short way
 * round to where it goes first (a run cut short leaves it part way through a turn), which looks the same.
 */
function path(steps: readonly Step[], id: number, drawn: Place): Pick<Track, "keys" | "total"> {
  const list = movesOf(steps, id);
  const aim = (list.find(({ m }) => m.ms > 0) ?? list.at(-1))?.m.to.rot ?? drawn.rot;
  const start = { ...drawn, rot: drawn.rot + 360 * Math.round((aim - drawn.rot) / 360) };
  const keys: Key[] = [{ at: 0, place: start, ease: null }];
  let end = start;
  for (const { m, t } of list) {
    if (m.ms > 0) keys.push(...legKeys(m, t + m.delay, keys.length === 1 ? start : placeOf(m.from)));
    end = placeOf(m.to);
  }
  const total = steps.reduce((sum, step) => sum + stepMs(step), 0);
  if (keys.length > 1 || transform(start) === transform(end)) return { keys, total };
  return {
    keys: [
      { at: 0, place: start, ease: EMPHASIZED },
      { at: SETTLE_MS, place: end, ease: null },
    ],
    total: Math.max(total, SETTLE_MS),
  };
}

/**
 * The points of one move that starts `from` milliseconds into the run at `first`: through its route's waypoints, each
 * leg on its own curve, or straight on the emphasized curve.
 */
function legKeys(m: Move, from: number, first: Place): Key[] {
  const via = m.route?.via ?? [];
  const keys: Key[] = [{ at: from, place: first, ease: via[0]?.curve ?? m.route?.last ?? EMPHASIZED }];
  let at = from;
  via.forEach((w, i) => {
    at += w.share * m.ms;
    keys.push({ at, place: placeOf(w.pose), ease: via[i + 1]?.curve ?? m.route?.last ?? EMPHASIZED });
  });
  keys.push({ at: from + m.ms, place: placeOf(m.to), ease: null });
  return keys;
}

/** Where the track has the element at `ms` into the run. */
export function placeAt(tr: Track, ms: number): Place {
  const { keys } = tr;
  const next = keys.findIndex((k) => k.at > ms);
  const last = keys.at(-1);
  if (last === undefined) throw new Error("a track has no keys");
  if (next === -1) return last.place;
  const a = keys[next - 1];
  const b = keys[next];
  if (a === undefined || b === undefined) return keys[0]?.place ?? last.place;
  const share = (ms - a.at) / (b.at - a.at);
  const s = a.ease === null ? share : easedAt(a.ease, share);
  const mix = (p: number, q: number): number => p + (q - p) * s;
  return {
    x: mix(a.place.x, b.place.x),
    y: mix(a.place.y, b.place.y),
    rot: mix(a.place.rot, b.place.rot),
    scale: mix(a.place.scale, b.place.scale),
    flip: mix(a.place.flip, b.place.flip),
  };
}

/** An element's run while it may still be moving: its track, its pace, and the browser's animations playing it. */
interface Run {
  readonly track: Track;
  readonly speed: number;
  /** The animation moving the element, or null when only its face changes. */
  readonly motion: Animation | null;
  readonly anims: readonly Animation[];
}

interface Tile {
  readonly el: HTMLElement;
  /** The front's two layers; `shown` is the one in view. */
  readonly layers: readonly [HTMLElement, HTMLElement];
  shown: 0 | 1;
  /** Each layer's markup, so it is only rebuilt when it changes. */
  readonly markup: [string, string];
  run: Run | null;
}

/** Opacity keyframes that hold `from`, then change to `to` at `at` (a share of the run). */
function trade(from: number, to: number, at: number): Keyframe[] {
  return [
    { opacity: from, offset: 0 },
    { opacity: from, offset: at },
    { opacity: to, offset: at },
    { opacity: to, offset: 1 },
  ];
}

/**
 * How long a started animation has run, in milliseconds. Its start time is the frame it started on, which can be a few
 * milliseconds before the script runs; on the page's timeline that is the same clock as `performance.now()`.
 */
function ranFor(a: Animation): number {
  if (typeof a.startTime === "number") return performance.now() - a.startTime;
  return typeof a.currentTime === "number" ? a.currentTime : 0;
}

export class TileLayer {
  /** An element per tile of the set being drawn: made as the first cast of a game needs them, then kept. */
  readonly #tiles: Tile[] = [];
  readonly #root: HTMLElement;
  readonly #clock: Scheduler;
  /** The cues the last run booked. */
  #booked: Booked[] = [];
  /** Counts the runs and stops, so a run's cues are not booked once something has stopped it. */
  #runNo = 0;

  constructor(root: HTMLElement, clock: Scheduler) {
    this.#root = root;
    this.#clock = clock;
  }

  /** Makes or drops elements at the end until there are `count`: only when the game, and so its set, changes. */
  #count(count: number): void {
    const doc = this.#root.ownerDocument;
    const div = (className: string): HTMLElement => {
      const el = doc.createElement("div");
      el.className = className;
      return el;
    };
    while (this.#tiles.length < count) {
      const el = div("tile");
      const front = div("front");
      const layers = [div("layer"), div("layer")] as const;
      layers[1].style.opacity = "0";
      front.append(...layers);
      const rear = div("back");
      rear.innerHTML = back();
      el.append(front, rear);
      this.#root.append(el);
      this.#tiles.push({ el, layers, shown: 0, markup: ["", ""], run: null });
    }
    for (const tile of this.#tiles.splice(count)) {
      this.#stop(tile);
      tile.el.remove();
    }
  }

  /** Draws the cast at once, stopping anything moving. */
  place(cast: Cast): void {
    this.#hush();
    this.#count(cast.poses.length);
    cast.poses.forEach((pose, id) => {
      const tile = this.#tile(id);
      this.#stop(tile);
      this.#show(tile, tile.shown, markupOf(pose));
      this.#settle(tile, pose);
      this.#rest(tile, pose);
    });
  }

  /**
   * Runs the steps at `speed` times their pace, with their sound cues, and returns how long they take. With reduced
   * motion everything goes straight to where the last step leaves it, and the cues play at once.
   */
  run(steps: readonly Step[], speed: number, reduced: boolean, cues: readonly Cue[]): number {
    const last = steps.at(-1);
    if (last === undefined) return 0;
    const times = cueTimes(steps, cues, speed, reduced);
    if (reduced) {
      this.place({ ids: new Map(), poses: last.map((m) => m.to), areas: [], handNo: 0 });
      this.#book(times, null);
      return 0;
    }
    this.#hush();
    this.#count(last.length);
    let total = 0;
    let clock: Animation | null = null;
    for (const m of last) {
      const tile = this.#tile(m.id);
      const first = steps[0]?.[m.id] ?? m;
      const tr = track(steps, m.id, this.#where(tile, first.from), tile.markup[tile.shown]);
      this.#stop(tile);
      total = Math.max(total, tr.total);
      this.#start(tile, tr, speed, m.to);
      clock ??= tile.run?.anims[0] ?? null;
    }
    this.#book(times, clock);
    return total / speed;
  }

  /**
   * Books the cues on the scheduler's clock. The browser starts a run's animations together, on a later frame; the
   * cues are booked once `clock`, one of them, has started, counting the time it has already run. With no animation
   * they are booked now.
   */
  #book(times: readonly Timed[], clock: Animation | null): void {
    if (times.length === 0) return;
    const runNo = this.#runNo;
    const book = (elapsed: number): void => {
      if (runNo !== this.#runNo) return;
      const now = this.#clock.now();
      for (const { sound, ms } of times) {
        const at = now + Math.max(0, ms - elapsed) / 1000;
        this.#booked.push({ at, cancel: this.#clock.book(sound, at) });
      }
    };
    if (clock === null) book(0);
    else
      clock.ready.then(
        (a) => book(ranFor(a)),
        () => undefined,
      );
  }

  /** Takes back the cues booked that have not played: what they belonged to will not happen. */
  #hush(): void {
    this.#runNo += 1;
    takeBack(this.#booked, this.#clock.now());
    this.#booked = [];
  }

  /**
   * Holds element `id` under a finger dragging it (R-054): drawn at `at` above every other tile, flat, with anything
   * that was moving it stopped; given `from`, it gets there from `from` in `ms`. A run that starts while it is held
   * moves it too, so hold it again after one.
   */
  hold(id: number, at: Place, from?: Place, ms = SETTLE_MS): void {
    const tile = this.#tile(id);
    this.#stop(tile);
    tile.el.classList.toggle("rest", true);
    tile.el.style.zIndex = String(this.#tiles.length * 3);
    tile.el.style.transform = restTransform(at);
    if (from === undefined) return;
    // Coming from `from` (a long press lifting and turning it, R-055): it moves there in `ms`, then stays held.
    const track: Track = {
      keys: [
        { at: 0, place: from, ease: EMPHASIZED },
        { at: ms, place: at, ease: null },
      ],
      face: null,
      swap: null,
      total: ms,
    };
    const motion = tile.el.animate([{ transform: restTransform(from) }, { transform: restTransform(at) }], {
      duration: ms,
      easing: `cubic-bezier(${EMPHASIZED.join(",")})`,
    });
    tile.run = { track, speed: 1, motion, anims: [motion] };
  }

  /** Lets go of the element held at `from`: it settles into `pose`, its place in the row, in `ms`. */
  drop(id: number, from: Place, pose: Pose, ms = SETTLE_MS): void {
    const tile = this.#tile(id);
    const keys: Key[] = [
      { at: 0, place: from, ease: EMPHASIZED },
      { at: ms, place: placeOf(pose), ease: null },
    ];
    this.#stop(tile);
    this.#start(tile, { keys, face: null, swap: null, total: ms }, 1, pose);
  }

  /** A tile's element by its number (the set alert makes it pop: set-alert-view.ts). */
  element(id: number): HTMLElement | null {
    return this.#tiles[id]?.el ?? null;
  }

  /** Marks one element as the hint (the menu's Hint), or none with null. */
  mark(id: number | null): void {
    this.#tiles.forEach((tile, i) => tile.el.classList.toggle("hint", i === id));
  }

  /** The element a tap landed on, by its number, or null for none. */
  idOf(target: EventTarget | null): number | null {
    const el = target instanceof Element ? target.closest(".tile") : null;
    const id = this.#tiles.findIndex((t) => t.el === el);
    return id < 0 ? null : id;
  }

  /** Where the element is drawn now: mid-move if it is moving, else at the pose the stage last gave it. */
  #where(tile: Tile, pose: Pose): Place {
    const run = tile.run;
    const time = run?.motion?.currentTime;
    if (run === null || typeof time !== "number") return placeOf(pose);
    return placeAt(run.track, time * run.speed);
  }

  /** Starts the element's run: the end pose is set first, then the animations play the way there over it. */
  #start(tile: Tile, tr: Track, speed: number, end: Pose): void {
    // Face down all the way: the front stays hidden while it moves. Moving, it is drawn in 3D, so it can turn over.
    tile.el.classList.toggle("down", tr.face === null && tr.swap === null && end.face === null);
    tile.el.classList.toggle("rest", false);
    if (tr.face !== null) this.#show(tile, tile.shown, tr.face);
    const anims = tr.swap === null ? [] : this.#swap(tile, tr.swap, tr.total, speed);
    this.#settle(tile, end);
    const motion = tr.keys.length > 1 ? this.#animate(tile, tr, end, speed) : null;
    if (motion !== null) {
      anims.unshift(motion);
      this.#lift(tile, motion, end.z);
    }
    tile.run = anims.length > 0 ? { track: tr, speed, motion, anims } : null;
    this.#restAfter(tile, anims, end);
  }

  /**
   * Lifts a moving element above every still one, keeping the moving ones in their own order, and lays it at its
   * place in the stack when it arrives. A run that cuts in sets the stack again.
   */
  #lift(tile: Tile, motion: Animation, z: number): void {
    tile.el.style.zIndex = String(this.#tiles.length + z);
    motion.finished.then(
      () => {
        if (tile.run?.motion === motion) tile.el.style.zIndex = String(z);
      },
      () => undefined,
    );
  }

  /** Puts a later face in the hidden layer and trades the layers' opacity at its time, on the run's clock. */
  #swap(tile: Tile, swap: NonNullable<Track["swap"]>, total: number, speed: number): Animation[] {
    const was = tile.shown;
    const now = was === 0 ? 1 : 0;
    this.#show(tile, now, swap.markup);
    const at = swap.at / total;
    return [
      tile.layers[was].animate(trade(1, 0, at), total / speed),
      tile.layers[now].animate(trade(0, 1, at), total / speed),
    ];
  }

  /** The animation that moves the element along its track and leaves it at `end`. */
  #animate(tile: Tile, tr: Track, end: Pose, speed: number): Animation {
    const frames: Keyframe[] = tr.keys.map((k) => ({
      offset: k.at / tr.total,
      transform: transform(k.place),
      easing: k.ease === null ? "linear" : `cubic-bezier(${k.ease.join(",")})`,
    }));
    if ((tr.keys.at(-1)?.at ?? 0) < tr.total) frames.push({ offset: 1, transform: transform(placeOf(end)) });
    return tile.el.animate(frames, tr.total / speed);
  }

  /** Stops the element's run where it stands: the end pose and face it was given stay set. */
  #stop(tile: Tile): void {
    for (const a of tile.run?.anims ?? []) a.cancel();
    tile.run = null;
  }

  /**
   * An element at rest is drawn flat, at the same place (restTransform, R-034). Face down, it hides its front
   * altogether: the front keeps the last face it showed, for the next flip, and some browsers let a turned-over front
   * show through the back.
   */
  #rest(tile: Tile, pose: Pose): void {
    tile.el.classList.toggle("down", pose.face === null);
    tile.el.classList.toggle("rest", true);
    tile.el.style.transform = restTransform(placeOf(pose));
  }

  /** Lays the element flat once the run ends (at once if nothing moves), unless another run has cut in. */
  #restAfter(tile: Tile, anims: readonly Animation[], end: Pose): void {
    if (anims.length === 0) {
      this.#rest(tile, end);
      return;
    }
    const run = tile.run;
    Promise.all(anims.map((a) => a.finished)).then(
      () => {
        if (tile.run === run) this.#rest(tile, end);
      },
      () => undefined,
    );
  }

  /** Puts markup in a layer and brings that layer into view. Face down keeps the last face: the back hides it. */
  #show(tile: Tile, layer: 0 | 1, markup: string): void {
    if (markup !== "" && markup !== tile.markup[layer]) {
      tile.layers[layer].innerHTML = markup;
      tile.markup[layer] = markup;
    }
    tile.shown = layer;
    tile.layers[layer].style.opacity = "1";
    tile.layers[layer === 0 ? 1 : 0].style.opacity = "0";
  }

  /** Leaves the element at a pose: where it is drawn, its glow (and a lay-down's claimed tile), and which lies on top. */
  #settle(tile: Tile, pose: Pose): void {
    tile.el.classList.toggle("glow", pose.glow);
    tile.el.classList.toggle("claimed", pose.claimed === true);
    tile.el.style.zIndex = String(pose.z);
    tile.el.style.transform = transform(placeOf(pose));
  }

  #tile(id: number): Tile {
    const tile = this.#tiles[id];
    if (tile === undefined) throw new Error(`no tile element ${id}`);
    return tile;
  }
}
