// What a person must be able to reach on the table at any screen size: the Menu and BONES buttons, the choice card's
// controls and the tiles in their hand. Each lies wholly on the screen, none overlaps another, and nothing covers its
// middle, where a finger taps it.

import type { Page } from "playwright";

/** A key control as the page lays it out. */
interface Control {
  readonly name: string;
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  /** Nothing else is on top at its middle. */
  readonly reachable: boolean;
}

/** Runs in the page: the key controls, with the hand tiles given by their index among the tile elements. */
function controlsInPage(hand: readonly number[]): Control[] {
  const tiles = [...document.querySelectorAll(".tiles .tile")];
  const shown = (element: Element): boolean => {
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && box.width > 0 && box.height > 0;
  };
  const panel = document.querySelector(".panel:not(.off)");
  const named: [string, Element][] = [
    ...[".menuBtn", ".bones-btn"].flatMap((selector): [string, Element][] => {
      const element = document.querySelector(selector);
      return element === null ? [] : [[selector, element]];
    }),
    ...[...(panel?.querySelectorAll("button, input") ?? [])].map((element): [string, Element] => [
      `card "${element.textContent}"`,
      element,
    ]),
    ...hand.flatMap((index): [string, Element][] => {
      const tile = tiles[index];
      return tile === undefined ? [] : [[`hand tile ${index}`, tile]];
    }),
  ];
  return named
    .filter(([, element]) => shown(element))
    .map(([name, element]) => {
      const box = element.getBoundingClientRect();
      const onTop = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      const reachable = onTop !== null && (element.contains(onTop) || onTop.contains(element));
      return { name, left: box.left, top: box.top, right: box.right, bottom: box.bottom, reachable };
    });
}

/** Half a pixel either way: the browser rounds boxes to fractions of a pixel. */
const SLACK = 0.5;

function overlap(a: Control, b: Control): boolean {
  return a.left < b.right - SLACK && b.left < a.right - SLACK && a.top < b.bottom - SLACK && b.top < a.bottom - SLACK;
}

/** Every problem with the key controls on the page now, as lines; none when the layout is right. */
export async function layoutProblems(page: Page, hand: readonly number[]): Promise<string[]> {
  const controls: Control[] = await page.evaluate(controlsInPage, hand);
  const size = page.viewportSize() ?? { width: 0, height: 0 };
  const problems = [".menuBtn", ".bones-btn", ...hand.map((index) => `hand tile ${index}`)]
    .filter((name) => !controls.some((control) => control.name === name))
    .map((name) => `${name} is not shown`);
  for (const [i, control] of controls.entries()) {
    const off =
      control.left < -SLACK ||
      control.top < -SLACK ||
      control.right > size.width + SLACK ||
      control.bottom > size.height + SLACK;
    if (off) problems.push(`${control.name} is partly off the screen`);
    if (!control.reachable) problems.push(`${control.name} is covered at its middle`);
    for (const other of controls.slice(i + 1)) {
      if (overlap(control, other)) problems.push(`${control.name} overlaps ${other.name}`);
    }
  }
  return problems;
}

/** Whether the element `selector` finds lies wholly on the screen. */
export async function onScreen(page: Page, selector: string): Promise<boolean> {
  const box = await page.locator(selector).boundingBox();
  const size = page.viewportSize();
  if (box === null || size === null) return false;
  return (
    box.x >= -SLACK &&
    box.y >= -SLACK &&
    box.x + box.width <= size.width + SLACK &&
    box.y + box.height <= size.height + SLACK
  );
}
