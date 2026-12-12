// What the hand's end card shows above its Next Hand button (panel-view.ts adds the button; ui/panels.ts decides the
// words). Partnerships (R-051): whether you won the hand, the team that bid in its colour with its bid and how it
// went, the marks it gained (the scoreboard draws them in, John), and when a hand was laid down its one-line verdict
// with "Why?" beside it (R-069), which opens the reason in its own small box (why-box.ts). Texas Moon: its outcome
// and each player's points for the hand on a small line (the score boxes take them in, John).

import type { HandEnd, TeamEnd } from "../ui/panels.ts";
import { button, el } from "./dom.ts";
import "./hand-end.css";

/** A partnership hand's end: headline, bid line, the marks gained, and a laid-down hand's verdict. */
export function teamEndParts(end: TeamEnd, onWhy: (why: string) => void): HTMLElement[] {
  const head = el("div", `result ${end.won === null ? "" : end.won ? "good" : "bad"}`.trim(), end.title);
  const nodes: HTMLElement[] = [head];
  if (end.bid !== null) {
    const line = el("div", "bidLine");
    line.append(el("span", `bidTeam team${end.bid.team}`, end.bid.name), ` ${end.bid.text}`);
    nodes.push(line);
  }
  if (end.gained !== null) nodes.push(el("div", "gained", end.gained));
  if (end.why !== null) nodes.push(explained(end.why.line, end.why.why, onWhy));
  return nodes;
}

/**
 * A lay-down's verdict, short enough to accept at a glance, with a "Why?" beside it (John: you don't have to read much,
 * but you can see why). The lay-down card shows it too. `onWhy` is handed the reason to show in its own box.
 */
export function explained(line: string, why: string, onWhy: (why: string) => void): HTMLElement {
  const box = el("div", "whyLine");
  box.append(
    el("div", "", line),
    button("Why?", "whyBtn", () => onWhy(why)),
  );
  return box;
}

/**
 * Texas Moon's hand end: its outcome, then each player's points for the hand on one small line, not the scores: the
 * score boxes take the points one player at a time (hud-view.ts; John, 2026-12-12); then, when a hand was laid down,
 * its verdict with "Why?" as in the partnership games.
 */
export function handEndParts(end: HandEnd, onWhy: (why: string) => void): HTMLElement[] {
  const line = el("div", "endSmall");
  line.append(
    ...between(
      end.sides.map((side) => el("span", "endSide", `${side.name} ${side.points}`)),
      () => el("span", "endDot", "·"),
    ),
  );
  const why = end.why === null ? [] : [explained(end.why.line, end.why.why, onWhy)];
  return [el("div", `head big ${end.good ? "good" : "bad"}`, end.title), line, ...why];
}

/** Items with a divider between each two. */
function between(items: readonly HTMLElement[], divider: () => HTMLElement): HTMLElement[] {
  return items.flatMap((item, i) => (i === 0 ? [item] : [divider(), item]));
}
