// The room before a game: its join code to share, the four seats (partners in a column), and the leader's Start.
// Styles are in home.css, which home.ts loads.

import type { Seat } from "../../engine/seats.ts";
import { SEATS, teamOf } from "../../engine/seats.ts";
import type { RoomInfo, SeatInfo } from "../../protocol/messages.ts";
import { button, el, shown } from "./dom.ts";
import type { Sounds } from "./sound.ts";
import "./home.css";

export interface LobbyActions {
  sit(seat: Seat): void;
  start(): void;
  leave(): void;
}

function seatLabel(info: SeatInfo, mine: boolean): string {
  if (mine) return "You";
  if (info.kind === "human") return info.name;
  return info.kind === "bot" ? "Bot" : "Open";
}

function leaderName(room: RoomInfo): string {
  if (room.leader === null) return "the leader";
  const info = room.seats[room.leader];
  return info.kind === "human" ? info.name : "the leader";
}

export class LobbyScreen {
  readonly #layer = el("div", "home off");
  readonly #code = el("div", "bigCode");
  readonly #seats: readonly HTMLButtonElement[];
  readonly #start: HTMLButtonElement;
  readonly #sounds: Sounds;

  constructor(root: HTMLElement, actions: LobbyActions, sounds: Sounds) {
    this.#sounds = sounds;
    this.#seats = SEATS.map((seat) => this.#seatCard(seat, actions));
    this.#start = button("Start Game", "go wide", () => {
      sounds.play("click");
      this.#start.disabled = true;
      actions.start();
    });
    const leave = button("Leave", "no wide", () => {
      sounds.play("click");
      actions.leave();
    });
    const copy = button("Copy", "plain", () => this.#copy());
    const head = el("div", "codeRow");
    head.append(this.#code, copy);
    const grid = el("div", "seats");
    grid.append(...this.#seats);
    const column = el("div", "column");
    column.append(head, grid, this.#start, leave);
    const body = el("div", "homeBody");
    body.append(column);
    this.#layer.append(body);
    root.append(this.#layer);
  }

  /** Called on every room change while shown. */
  draw(room: RoomInfo, me: Seat): void {
    this.#code.textContent = room.code;
    for (const seat of SEATS) this.#drawSeat(seat, room.seats[seat], seat === me);
    const leading = room.leader === me;
    this.#start.disabled = !leading;
    this.#start.textContent = leading ? "Start Game" : `Waiting for ${leaderName(room)}…`;
    this.#start.classList.toggle("go", leading);
    this.#start.classList.toggle("waiting", !leading);
  }

  show(): void {
    shown(this.#layer, true);
  }

  hide(): void {
    shown(this.#layer, false);
  }

  #seatCard(seat: Seat, actions: LobbyActions): HTMLButtonElement {
    const card = el("button", `seat team${teamOf(seat)}`);
    card.type = "button";
    card.addEventListener("click", () => {
      this.#sounds.play("click");
      actions.sit(seat);
    });
    return card;
  }

  #drawSeat(seat: Seat, info: SeatInfo, mine: boolean): void {
    const card = this.#seats[seat];
    if (card === undefined) return;
    card.textContent = seatLabel(info, mine);
    card.disabled = info.kind !== "empty";
    card.classList.toggle("open", info.kind === "empty");
    card.classList.toggle("away", info.kind === "human" && !info.connected);
  }

  #copy(): void {
    this.#sounds.play("click");
    try {
      navigator.clipboard.writeText(this.#code.textContent).catch(() => undefined);
    } catch {
      // No clipboard here (an insecure page): the code is on screen to read out.
    }
  }
}
