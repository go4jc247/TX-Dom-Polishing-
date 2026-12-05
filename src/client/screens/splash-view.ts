// John's loading screen from his classic app (v12.10.8): the logo on the home gradient, LOADING... and a bar that
// fills. Opening on home, LOADING and the bar fade, the logo glides to its place on home and home takes over (its
// sunburst fades in, its buttons rise); opening anywhere else, the screen fades away. ui/splash.ts sets the timing.

import logo from "../../../assets/images/home-logo.png";
import { glideTransform, landAt, SPLASH, splashEnd } from "../ui/splash.ts";
import { el, reducedMotion } from "./dom.ts";
import "./splash.css";

/** Where the loading screen hands over: home's logo box, and home's part to play once the logo lands. */
export interface SplashTarget {
  logo(): DOMRect;
  land(): void;
}

/** Puts the loading screen over everything in `parent`; it hands over to `target`, or with none fades away. */
export function showSplash(parent: HTMLElement, target: SplashTarget | null): void {
  const screen = el("div", "splash");
  screen.setAttribute("aria-hidden", "true");
  const image = el("img", "splashLogo");
  image.src = logo;
  image.alt = "";
  const fill = el("div", "splashFill");
  fill.style.animation = `splashFill ${SPLASH.fillMs}ms ease-out forwards`;
  const bar = el("div", "splashBar");
  bar.append(fill);
  const words = el("div", "splashWords");
  words.append(el("div", "splashText", "LOADING..."), bar);
  words.style.animation = `splashOut ${SPLASH.textOutMs}ms ease-out ${SPLASH.leaveAtMs}ms forwards`;
  screen.append(image, words);
  parent.append(screen);
  if (target === null) fadeAway(screen);
  else setTimeout(() => glide(screen, image, target), SPLASH.leaveAtMs);
}

/** With nowhere to hand over: the whole screen fades away, then goes. */
function fadeAway(screen: HTMLElement): void {
  screen.style.animation = `splashOut ${SPLASH.fadeMs}ms ease-out ${SPLASH.leaveAtMs}ms forwards`;
  screen.addEventListener("animationend", (event) => {
    if (event.target === screen) screen.remove();
  });
  // In case the fade never runs (animations off), it still goes.
  setTimeout(() => screen.remove(), splashEnd(SPLASH) + 500);
}

/** The logo glides onto home's logo; then home takes over and the loading screen goes. */
function glide(screen: HTMLElement, image: HTMLElement, target: SplashTarget): void {
  // Home's background is the same gradient, so the screen's own can go now: only the logo is left to move.
  screen.classList.add("leaving");
  const handOver = (): void => {
    target.land();
    screen.remove();
  };
  if (reducedMotion()) {
    handOver();
    return;
  }
  const move = image.animate(
    [{ transform: "none" }, { transform: glideTransform(image.getBoundingClientRect(), target.logo()) }],
    {
      duration: SPLASH.glideMs,
      easing: "cubic-bezier(0.4, 0, 0.2, 1)",
      fill: "forwards",
    },
  );
  let done = false;
  const once = (): void => {
    if (done) return;
    done = true;
    handOver();
  };
  move.finished.then(once, once);
  // In case the glide never finishes (the page hidden mid-way), home still takes over.
  setTimeout(once, landAt(SPLASH) - SPLASH.leaveAtMs + 500);
}
