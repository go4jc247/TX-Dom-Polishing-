// Small helpers for building the screens' elements. Text always goes in as text, never as markup, so a player's name
// can't put anything on another player's page; markup comes only from this code (the SVG in domino.ts).

import type { Box } from "../ui/layout/frame.ts";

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

/** A row of chips for one choice; paint() marks the chosen one. */
export interface ChipGroup {
  readonly node: HTMLElement;
  paint(chosen: number): void;
}

export function chipGroup(labels: readonly string[], onPick: (index: number) => void): ChipGroup {
  const chips = labels.map((label, i) => button(label, "chip", () => onPick(i)));
  const node = el("div", "chips");
  node.append(...chips);
  return {
    node,
    paint: (chosen) =>
      chips.forEach((chip, i) => {
        chip.classList.toggle("blue", i === chosen);
        chip.classList.toggle("plain", i !== chosen);
        chip.setAttribute("aria-pressed", String(i === chosen));
      }),
  };
}

/**
 * Gives a button several labels in one place, sized to the widest, so changing the label moves nothing (UI-010).
 * Returns the setter: which label shows.
 */
export function stackedLabels(node: HTMLElement, labels: readonly string[]): (index: number) => void {
  const spans = labels.map((label) => el("span", "", label));
  const stack = el("span", "stack");
  stack.append(...spans);
  node.replaceChildren(stack);
  const pick = (index: number): void => spans.forEach((span, i) => shown(span, i === index));
  pick(0);
  return pick;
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

/** `node` with `children` appended. */
export function withChildren(node: HTMLElement, children: readonly HTMLElement[]): HTMLElement {
  node.append(...children);
  return node;
}

/** A card's row of buttons. */
export function row(nodes: readonly HTMLElement[]): HTMLElement {
  return withChildren(el("div", "row"), nodes);
}
