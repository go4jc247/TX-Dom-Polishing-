// What the hand's end card shows above its Next Hand button (panel-view.ts adds the button; ui/panels.ts decides the
// words). Partnerships (R-051): whether you won the hand, the team that bid in its colour with its bid and how it
// went (and, when a hand was laid down, why it was certain), then under MARKS each team's tally marks in a box, its name on a tab joined to the box's top. Texas Moon: John's
// round-end scores (R-011).

import type { HandEnd, SideLine, TeamEnd, TeamMarks } from "../ui/panels.ts";
import { tally } from "../ui/tally.ts";
import { el } from "./dom.ts";
import "./hand-end.css";

/** A partnership hand's end: headline, bid line, and each team's marks left and right. */
export function teamEndParts(end: TeamEnd): HTMLElement[] {
  const head = el("div", `result ${end.won === null ? "" : end.won ? "good" : "bad"}`.trim(), end.title);
  const nodes = [head];
  if (end.bid !== null) {
    const line = el("div", "bidLine");
    line.append(el("span", `bidTeam team${end.bid.team}`, end.bid.name), ` ${end.bid.text}`);
    nodes.push(line);
  }
  if (end.why !== null) nodes.push(el("div", "whyLine", end.why));
  const sides = el("div", "endSides");
  sides.append(...end.teams.map(teamMarks));
  return [...nodes, el("div", "head", "Marks"), sides];
}

/** A team's name on a tab over its box of tally marks, in its colour; the count is there for a screen reader. */
function teamMarks(team: TeamMarks): HTMLElement {
  const box = el("div", "endBox");
  box.innerHTML = tally(team.marks);
  box.append(el("span", "sr", `${team.marks} ${team.marks === 1 ? "mark" : "marks"}`));
  const column = el("div", `endSide team${team.team}`);
  column.append(el("div", "endTab", team.name), box);
  return column;
}

/**
 * Texas Moon's hand end (R-011): the hand's points, each player's side by side with a line between them, then under a
 * rule their scores in the game, in the same order with a dash between them.
 */
export function handEndParts(end: HandEnd): HTMLElement[] {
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
  return [el("div", `head big ${end.good ? "good" : "bad"}`, end.title), scores];
}

/** Items with a divider between each two. */
function between(items: readonly HTMLElement[], divider: () => HTMLElement): HTMLElement[] {
  return items.flatMap((item, i) => (i === 0 ? [item] : [divider(), item]));
}
