// What the hand's end card shows above its Next Hand button (panel-view.ts adds the button; ui/panels.ts decides the
// words). Partnerships (R-051): whether you won the hand, the team that bid in its colour with its bid and how it
// went, the marks it gained (the scoreboard draws them in, John), and when a hand was laid down its one-line verdict
// with "Why?" beside it (R-069), which opens the reason in its own small box (why-box.ts). Texas Moon: John's round-end
// scores (R-011).

import type { HandEnd, SideLine, TeamEnd } from "../ui/panels.ts";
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
 * Texas Moon's hand end (R-011): the hand's points, each player's side by side with a line between them, then under a
 * rule their scores in the game, in the same order with a dash between them; then, when a hand was laid down, its
 * verdict with "Why?" as in the partnership games.
 */
export function handEndParts(end: HandEnd, onWhy: (why: string) => void): HTMLElement[] {
  const column = (side: SideLine): HTMLElement => {
    const node = el("div", "endTeam");
    node.append(el("div", "endLabel", side.name), el("div", "endPoints", side.points));
    return node;
  };
  const points = el("div", end.sides.length > 2 ? "endSplit three" : "endSplit");
  points.append(...between(end.sides.map(column), () => el("div", "endDivider")));
  const totals = el("div", "endMarksRow");
  totals.append(
    ...between(
      end.sides.map((side) => el("span", "endMarks", String(side.total))),
      () => el("span", "endDash", "-"),
    ),
  );
  const totalsBox = el("div", "endMarksBox");
  totalsBox.append(el("div", "endLabel", end.totals), totals);
  const scores = el("div", "endScores");
  scores.append(el("div", "endLabel", "Points"), points, totalsBox);
  const why = end.why === null ? [] : [explained(end.why.line, end.why.why, onWhy)];
  return [el("div", `head big ${end.good ? "good" : "bad"}`, end.title), scores, ...why];
}

/** Items with a divider between each two. */
function between(items: readonly HTMLElement[], divider: () => HTMLElement): HTMLElement[] {
  return items.flatMap((item, i) => (i === 0 ? [item] : [divider(), item]));
}
