// Small helpers for building the screens' elements. Text always goes in as text, never as markup, so a player's name
// can't put anything on another player's page; markup comes only from this code (the SVG in domino.ts).

import type { Box } from "../ui/layout.ts";

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text: string | null = null,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== "") node.className = className;
  if (text !== null) node.textContent = text;
  return node;
}

/** A button that runs `onTap` when tapped. */
export function button(label: string, className: string, onTap: () => void): HTMLButtonElement {
  const node = el("button", `btn ${className}`.trim(), label);
  node.type = "button";
  node.addEventListener("click", onTap);
  return node;
}

/** Puts an element over a box of the screen. */
export function placeAt(node: HTMLElement, box: Box): void {
  node.style.left = `${box.x}px`;
  node.style.top = `${box.y}px`;
  node.style.width = `${box.w}px`;
  node.style.height = `${box.h}px`;
}

/** Shows or hides an element without moving anything around it: it keeps its box. */
export function shown(node: HTMLElement, visible: boolean): void {
  node.classList.toggle("off", !visible);
}

/** The user asked for less motion. */
export function reducedMotion(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}
