// What the hand's end card shows above its Next Hand button (panel-view.ts adds the button; ui/panels.ts decides the
// words). Partnerships (R-051): whether you won the hand, the team that bid in its colour with its bid and how it
// went (and, when a hand was laid down, its one-line verdict with "Why?" under it, R-069), then under MARKS each team's
// tally marks in a box, its name on a tab joined to the box's top. Texas Moon: John's round-end scores (R-011).

import type { HandEnd, SideLine, TeamEnd, TeamMarks } from "../ui/panels.ts";
import { tally } from "../ui/tally.ts";
import { button, el, shown } from "./dom.ts";
import "./hand-end.css";

/** A partnership hand's end: headline, bid line, and each team's marks left and right. */
export function teamEndParts(end: TeamEnd, onWhy: (open: boolean) => void): HTMLElement[] {
  const head = el("div", `result ${end.won === null ? "" : end.won ? "good" : "bad"}`.trim(), end.title);
  const nodes: HTMLElement[] = [head];
  if (end.bid !== null) {
    const line = el("div", "bidLine");
    line.append(el("span", `bidTeam team${end.bid.team}`, end.bid.name), ` ${end.bid.text}`);
    nodes.push(line);
  }
  if (end.why !== null) nodes.push(explained(end.why.line, end.why.why, onWhy));
  const sides = el("div", "endSides");
  sides.append(...end.teams.map(teamMarks));
  return [...nodes, el("div", "head", "Marks"), sides];
}

/**
 * A lay-down's verdict, short enough to accept at a glance, with a "Why?" that opens the reason under it and closes it
 * again (John: you don't have to read much, but you can see why). The lay-down card shows it too. `onWhy` hears it
 * open or close: the card goes up over the trick history meanwhile, so it doesn't hide the tiles in play.
 */
export function explained(line: string, why: string, onWhy: (open: boolean) => void): HTMLElement {
  const box = el("div", "whyLine");
  const reason = el("div", "whyText off", why);
  const toggle = button("Why?", "whyBtn", () => {
    const open = reason.classList.contains("off");
    shown(reason, open);
    toggle.setAttribute("aria-expanded", String(open));
    onWhy(open);
  });
  toggle.setAttribute("aria-expanded", "false");
  box.append(el("div", "", line), toggle, reason);
  return box;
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
