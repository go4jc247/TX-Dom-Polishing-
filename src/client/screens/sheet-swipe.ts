// Swiping a sheet down closes it (R-030, MW-017); ui/swipe.ts decides, this puts it on the page. The sheet follows the
// finger 1:1 and its scrim fades with it, written once a frame and only as transform and opacity (UI-038). Letting go
// glides on from the finger (Web Animations), then the sheet's layer closes or the sheet rests open. Touch is read as
// touch events, so a move that is the swipe can stop the page from scrolling; a mouse as pointer events. The click a
// swipe's press would end in goes nowhere (UI-027).

import type { PressOwner, PressPlace, Release } from "../ui/swipe.ts";
import { claimPress, FingerTrack, followOffset, holdsScroll, release, scrimOpacity } from "../ui/swipe.ts";
import { reducedMotion } from "./dom.ts";

/** With reduced motion a closing release fades the sheet out this fast (ms), as its reduced-motion close does. */
const FADE_MS = 150;
/** A click from a finger's swipe, if one comes, comes within this long of the finger leaving (ms). */
const CLICK_AFTER_TOUCH_MS = 400;

/** A press on the sheet, followed until it ends. */
interface Press {
  /** The touch's identifier, or the mouse's pointer id. */
  readonly id: number;
  readonly touch: boolean;
  readonly place: PressPlace;
  readonly x: number;
  readonly y: number;
  readonly height: number;
  readonly track: FingerTrack;
  owner: PressOwner;
  /** Where the sheet sits, px down from open. */
  offset: number;
}

/** Where a press on `target` began, for ui/swipe.ts: on a control, or in a list scrolled or at its top, or neither. */
function placeOf(target: EventTarget | null, sheet: HTMLElement): PressPlace {
  if (!(target instanceof Element)) return "still";
  if (target.closest("input, select, textarea") !== null) return "control";
  for (let node: Element | null = target; node !== null && node !== sheet; node = node.parentElement) {
    if (scrolls(node)) return node.scrollTop > 0 ? "scrolled" : "listTop";
  }
  return "still";
}

/** The element scrolls its own content: it has more than it shows, and may scroll it. */
function scrolls(node: Element): boolean {
  if (node.scrollHeight <= node.clientHeight) return false;
  const overflow = getComputedStyle(node).overflowY;
  return overflow === "auto" || overflow === "scroll";
}

class SheetSwipe {
  readonly #sheet: HTMLElement;
  readonly #scrim: HTMLElement;
  readonly #close: () => void;
  #press: Press | null = null;
  #frame = 0;
  #gliding = false;
  /** This press was the swipe: its click goes nowhere, until the next press. */
  #swallowClick = false;

  constructor(sheet: HTMLElement, scrim: HTMLElement, close: () => void) {
    this.#sheet = sheet;
    this.#scrim = scrim;
    this.#close = close;
  }

  listen(): void {
    const sheet = this.#sheet;
    const page = sheet.ownerDocument;
    sheet.addEventListener("touchstart", (e) => this.#touchStart(e), { passive: true });
    sheet.addEventListener("touchmove", (e) => this.#touchMove(e), { passive: false });
    sheet.addEventListener("touchend", (e) => this.#touchEnd(e));
    sheet.addEventListener("touchcancel", (e) => this.#touchEnd(e));
    sheet.addEventListener("pointerdown", (e) => this.#mouseDown(e));
    page.addEventListener("pointermove", (e) => this.#mouseMove(e));
    page.addEventListener("pointerup", (e) => this.#mouseUp(e));
    page.addEventListener("pointercancel", (e) => this.#mouseUp(e));
    page.addEventListener("pointerdown", () => (this.#swallowClick = false), true);
    page.addEventListener("click", (e) => this.#click(e), true);
  }

  #touchStart(e: TouchEvent): void {
    const touch = e.changedTouches[0];
    if (this.#press !== null || touch === undefined) return;
    this.#begin({ id: touch.identifier, touch: true, x: touch.clientX, y: touch.clientY }, e.target, e.timeStamp);
  }

  #touchMove(e: TouchEvent): void {
    const touch = this.#ownTouch(e);
    if (touch === undefined) return;
    if (this.#move(touch.clientX, touch.clientY, e.timeStamp) && e.cancelable) e.preventDefault();
  }

  #touchEnd(e: TouchEvent): void {
    if (this.#ownTouch(e) !== undefined) this.#end(e.timeStamp);
  }

  /** The changed touch that is this press's finger. */
  #ownTouch(e: TouchEvent): Touch | undefined {
    const press = this.#press;
    if (press === null || !press.touch) return undefined;
    return Array.from(e.changedTouches).find((touch) => touch.identifier === press.id);
  }

  #mouseDown(e: PointerEvent): void {
    if (e.pointerType === "touch" || !e.isPrimary || e.button !== 0 || this.#press !== null) return;
    this.#begin({ id: e.pointerId, touch: false, x: e.clientX, y: e.clientY }, e.target, e.timeStamp);
  }

  /** A move with no button held ends the press: its button was let go outside the window, where no pointerup came. */
  #mouseMove(e: PointerEvent): void {
    if (!this.#isMouse(e)) return;
    if (e.buttons === 0) this.#end(e.timeStamp);
    else this.#move(e.clientX, e.clientY, e.timeStamp);
  }

  #mouseUp(e: PointerEvent): void {
    if (this.#isMouse(e)) this.#end(e.timeStamp);
  }

  #isMouse(e: PointerEvent): boolean {
    return this.#press?.touch === false && this.#press.id === e.pointerId;
  }

  #begin(start: Pick<Press, "id" | "touch" | "x" | "y">, target: EventTarget | null, time: number): void {
    if (this.#gliding) return;
    const track = new FingerTrack();
    track.add(start.y, time);
    const place = placeOf(target, this.#sheet);
    this.#press = { ...start, place, height: this.#sheet.offsetHeight, track, owner: "undecided", offset: 0 };
  }

  /** The finger moved; returns whether the page must not scroll for it. */
  #move(x: number, y: number, time: number): boolean {
    const press = this.#press;
    if (press === null) return false;
    const dy = y - press.y;
    press.track.add(y, time);
    if (press.owner === "undecided") press.owner = claimPress(press.place, x - press.x, dy);
    if (press.owner === "other") this.#press = null;
    if (press.owner !== "swipe") return press.owner === "undecided" && holdsScroll(press.place, dy);
    if (!this.#swallowClick) this.#grab();
    press.offset = followOffset(dy);
    if (this.#frame === 0) this.#frame = requestAnimationFrame(() => this.#paint());
    return true;
  }

  /** The press became the swipe: the sheet and scrim now go where the finger puts them, with no transition. */
  #grab(): void {
    this.#swallowClick = true;
    this.#sheet.style.transition = "none";
    this.#scrim.style.transition = "none";
  }

  #paint(): void {
    this.#frame = 0;
    const press = this.#press;
    if (press !== null) this.#place(press.offset, press.height);
  }

  #place(offset: number, height: number): void {
    this.#sheet.style.transform = `translateY(${offset}px)`;
    this.#scrim.style.opacity = String(scrimOpacity(offset, height));
  }

  #end(time: number): void {
    const press = this.#press;
    this.#press = null;
    if (press?.owner !== "swipe") return;
    // A finger's swipe usually ends in no click at all, so its guard lapses soon rather than eat a later one.
    if (press.touch) setTimeout(() => (this.#swallowClick = false), CLICK_AFTER_TOUCH_MS);
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    // The glide starts where the finger let go, even if that frame wasn't painted yet.
    this.#place(press.offset, press.height);
    const plan = release(press.offset, press.track.speed(time), press.height);
    const from = { offset: press.offset, height: press.height };
    const motions = reducedMotion() ? this.#fade(plan, from) : this.#slide(plan, from);
    this.#gliding = true;
    void Promise.allSettled(motions.map((motion) => motion.finished)).then(() => this.#settle(plan.close, motions));
  }

  /** The glide on from the finger: the sheet to where it rests or out, the scrim with it. */
  #slide(plan: Release, from: { offset: number; height: number }): Animation[] {
    const timing: KeyframeAnimationOptions = { duration: plan.durationMs, easing: plan.easing, fill: "forwards" };
    return [
      this.#sheet.animate(
        [{ transform: `translateY(${from.offset}px)` }, { transform: `translateY(${plan.to}px)` }],
        timing,
      ),
      this.#scrim.animate(
        [{ opacity: scrimOpacity(from.offset, from.height) }, { opacity: plan.close ? 0 : 1 }],
        timing,
      ),
    ];
  }

  /** Reduced motion (UI-028): a closing sheet fades out where it is, and one put back returns at once. */
  #fade(plan: Release, from: { offset: number; height: number }): Animation[] {
    if (!plan.close) return [];
    const timing: KeyframeAnimationOptions = { duration: FADE_MS, easing: "linear", fill: "forwards" };
    return [
      this.#sheet.animate([{ opacity: 1 }, { opacity: 0 }], timing),
      this.#scrim.animate([{ opacity: scrimOpacity(from.offset, from.height) }, { opacity: 0 }], timing),
    ];
  }

  /**
   * The glide is over: the layer closes, or the sheet rests open, and the sheet and scrim go back to their styles
   * with transitions still off, so they take them where they already are; then their transitions come back.
   */
  #settle(close: boolean, motions: readonly Animation[]): void {
    if (close) this.#close();
    this.#sheet.style.transform = "";
    this.#scrim.style.opacity = "";
    for (const motion of motions) motion.cancel();
    void getComputedStyle(this.#sheet).transform;
    this.#sheet.style.transition = "";
    this.#scrim.style.transition = "";
    this.#gliding = false;
  }

  #click(e: MouseEvent): void {
    if (!this.#swallowClick) return;
    this.#swallowClick = false;
    e.preventDefault();
    e.stopPropagation();
  }
}

/** Lets a swipe down on `sheet` close it, with `scrim` fading as it goes; `close` closes its layer. */
export function swipeToClose(sheet: HTMLElement, scrim: HTMLElement, close: () => void): void {
  new SheetSwipe(sheet, scrim, close).listen();
}
