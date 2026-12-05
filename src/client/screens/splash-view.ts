// John's loading screen from his classic app (v12.10.8): the logo over the home gradient, LOADING... and a bar that
// fills, then the screen fades away to show home. ui/splash.ts sets its timing (about a second).

import logo from "../../../assets/images/home-logo.png";
import { SPLASH, splashEnd } from "../ui/splash.ts";
import { el } from "./dom.ts";
import "./splash.css";

/** Puts the loading screen over everything in `parent`, and takes it away once it has faded. */
export function showSplash(parent: HTMLElement): void {
  const screen = el("div", "splash");
  screen.setAttribute("aria-hidden", "true");
  screen.style.animation = `splashOut ${SPLASH.fadeMs}ms ease-out ${SPLASH.fadeAtMs}ms forwards`;
  const image = el("img", "splashLogo");
  image.src = logo;
  image.alt = "";
  const fill = el("div", "splashFill");
  fill.style.animation = `splashFill ${SPLASH.fillMs}ms ease-out forwards`;
  const bar = el("div", "splashBar");
  bar.append(fill);
  screen.append(image, el("div", "splashText", "LOADING..."), bar);
  screen.addEventListener("animationend", (event) => {
    if (event.target === screen) screen.remove();
  });
  // In case the fade never runs (animations off), it still goes.
  setTimeout(() => screen.remove(), splashEnd(SPLASH) + 500);
  parent.append(screen);
}
