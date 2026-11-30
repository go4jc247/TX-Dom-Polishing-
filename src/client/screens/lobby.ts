// The room before a game: its join code to share, its game's seats (team-mates in a column; Texas Moon's three players
// one under another, each in their own colour), and the leader's Start.
// Styles are in home.css, which home.ts loads.

import type { Seat } from "../../engine/seats.ts";
import { atSeat, seatsOf } from "../../engine/seats.ts";
import type { GameId } from "../../engine/games.ts";
import { GAMES } from "../../engine/games.ts";
import type { RoomInfo, SeatInfo } from "../../protocol/messages.ts";
import { leaderName } from "../ui/panels.ts";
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

export class LobbyScreen {
  readonly #layer = el("div", "home off");
  readonly #code = el("div", "bigCode");
  readonly #grid = el("div", "seats");
  /** A card per seat of the room's game, made when the lobby first shows a room of that game. */
  #seats: readonly HTMLButtonElement[] = [];
  #game: GameId | null = null;
  readonly #start: HTMLButtonElement;
  readonly #actions: LobbyActions;
  readonly #sounds: Sounds;

  constructor(root: HTMLElement, actions: LobbyActions, sounds: Sounds) {
    this.#actions = actions;
    this.#sounds = sounds;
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
    const column = el("div", "column");
    column.append(head, this.#grid, this.#start, leave);
    const body = el("div", "homeBody");
    body.append(column);
    this.#layer.append(body);
    root.append(this.#layer);
  }

  /** Called on every room change while shown. */
  draw(room: RoomInfo, me: Seat): void {
    this.#code.textContent = room.code;
    if (room.game !== this.#game) this.#build(room.game);
    for (const seat of seatsOf(GAMES[room.game].seatRing)) this.#drawSeat(seat, atSeat(room.seats, seat), seat === me);
    const leading = room.leader === me;
    this.#start.disabled = !leading;
    this.#start.textContent = leading ? "Start Game" : `Waiting for ${leaderName(room, me) ?? "the leader"}…`;
    this.#start.classList.toggle("go", leading);
    this.#start.classList.toggle("waiting", !leading);
  }

  show(): void {
    shown(this.#layer, true);
  }

  hide(): void {
    shown(this.#layer, false);
  }

  /** A card for each seat of the game, in seat order: the grid's two columns put each team in one. */
  #build(game: GameId): void {
    this.#game = game;
    this.#seats = seatsOf(GAMES[game].seatRing).map((seat) => this.#seatCard(seat, GAMES[game].seatRing.sideOf(seat)));
    this.#grid.replaceChildren(...this.#seats);
    this.#grid.classList.toggle("three", this.#seats.length === 3);
  }

  /** A seat's card, in its side's colour: its team's, or in Texas Moon its own. */
  #seatCard(seat: Seat, side: number): HTMLButtonElement {
    const card = el("button", `seat team${side}`);

    card.type = "button";
    card.addEventListener("click", () => {
      this.#sounds.play("click");
      this.#actions.sit(seat);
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
