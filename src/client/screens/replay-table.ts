// The replay's table (replay-view.ts opens it): every seat round the table with its dominoes face up, the seat chosen
// at the bottom and the others in playing order round from it; each seat's name, its bid and a glow on the seat that
// just moved; the trick in the middle, each domino in front of the seat that played it, the winner marked; the
// contract and the score. Drawn whole from a frame (ui/replay.ts): stepping only redraws.

import type { Tile } from "../../engine/tiles.ts";
import { isTrump } from "../../engine/core/contract.ts";
import type { Frame, Replay } from "../ui/replay.ts";
import { contractWords } from "../ui/tourney-file.ts";
import { face } from "../ui/domino.ts";
import { el } from "./dom.ts";

/** Where seat `seat` sits, as a share of the table's width and height from its top left, with `view` at the bottom. */
export function seatSpot(seat: number, view: number, seats: number): { x: number; y: number } {
  const turn = ((seat - view + seats) % seats) / seats;
  const angle = Math.PI / 2 + turn * 2 * Math.PI;
  return { x: 0.5 + 0.36 * Math.cos(angle), y: 0.5 + 0.38 * Math.sin(angle) };
}

function tile(t: Tile, frame: Frame, extra = ""): HTMLElement {
  const box = el("span", `rpTile ${extra}`.trim());
  const trump = frame.contract !== null && frame.contract.kind !== "nello" && isTrump(t, frame.contract);
  box.innerHTML = face(t, { trump, dim: false });
  return box;
}

function place(node: HTMLElement, at: { x: number; y: number }): void {
  node.style.left = `${(at.x * 100).toFixed(2)}%`;
  node.style.top = `${(at.y * 100).toFixed(2)}%`;
}

/** A seat: its name and bid over its dominoes. */
function seatBox(replay: Replay, frame: Frame, seat: number, view: number): HTMLElement {
  const who = replay.seats[seat];
  const box = el("div", `rpSeat team${who?.team ?? 0}`);
  if (frame.mover === seat) box.classList.add("moved");
  if (frame.winner === seat) box.classList.add("won");
  if (frame.out.includes(seat)) box.classList.add("out");
  const tag = el("div", "rpTag");
  tag.append(el("b", "", who?.name ?? "?"), el("span", "rpBid", frame.bids[seat] ?? ""));
  const hand = el("div", "rpHand");
  hand.append(...(frame.hands[seat] ?? []).map((t) => tile(t, frame)));
  box.append(tag, hand);
  place(box, seatSpot(seat, view, replay.seats.length));
  return box;
}

/** The middle: the trick, each domino in front of its seat; the contract, and the Moon widow once face up. */
function middle(replay: Replay, frame: Frame, view: number): HTMLElement[] {
  const n = replay.seats.length;
  const played = frame.trick.map((p) => {
    const spot = seatSpot(p.seat, view, n);
    const node = tile(p.tile, frame, `rpPlayed${frame.winner === p.seat ? " winning" : ""}`);
    place(node, { x: 0.5 + (spot.x - 0.5) * 0.42, y: 0.5 + (spot.y - 0.5) * 0.4 });
    return node;
  });
  const said = frame.contract === null ? "" : contractWords(frame.contract);
  const centre = el("div", "rpContract", said);
  if (frame.widow !== null) centre.append(el("small", "", ` · widow ${frame.widow[0]}-${frame.widow[1]}`));
  return [centre, ...played];
}

/** The score line: each team's points, or each Moon player's tricks. */
export function scoreLine(replay: Replay, frame: Frame): string {
  if (replay.game === "moon") return replay.seats.map((s, seat) => `${s.name} ${frame.score[seat] ?? 0}`).join(" · ");
  const team = (t: number): string => replay.seats.find((s) => s.team === t && s.letter !== "-")?.name ?? "Team";
  return `${team(0)}'s side ${frame.score[0] ?? 0} · ${team(1)}'s side ${frame.score[1] ?? 0}`;
}

/** Draws `frame` on `table` with seat `view` at the bottom. */
export function drawTable(table: HTMLElement, replay: Replay, frame: Frame, view: number): void {
  const seats = replay.seats.map((_, seat) => seatBox(replay, frame, seat, view));
  table.className = `rpTable seats${replay.seats.length}`;
  table.replaceChildren(...middle(replay, frame, view), ...seats);
}
