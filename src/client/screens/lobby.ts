// The room before a game: its join code to share, its game's seats (team-mates in a column; Texas Moon's three players
// one under another, each in their own colour), and the leader's Start. Under each empty seat, the character its bot
// will play as, which the leader taps to change (R-098). Single player shows it too, without the code, before its game.
// Styles are in home.css, which home.ts loads, and bot-pick.css.

import type { Seat } from "../../engine/seats.ts";
import { atSeat, seatsOf } from "../../engine/seats.ts";
import type { GameId } from "../../engine/games.ts";
import { GAMES } from "../../engine/games.ts";
import type { RoomInfo, SeatInfo } from "../../protocol/messages.ts";
import { leaderName } from "../ui/panels.ts";
import { BotPicker, characterName } from "./bot-pick.ts";
import { button, el, shown } from "./dom.ts";
import type { Layers } from "./layers.ts";
import type { Sounds } from "./sound.ts";
import "./home.css";

export interface LobbyActions {
  sit(seat: Seat): void;
  start(): void;
  leave(): void;
  /** The leader picks the character of an empty seat's bot. */
  botAs(seat: Seat, character: string): void;
}

/** The room shown, and how: whose seat is mine, and single player (no join code, Back instead of Leave). */
interface Shown {
  readonly room: RoomInfo;
  readonly me: Seat;
  readonly solo: boolean;
}

function seatLabel(info: SeatInfo, mine: boolean): string {
  if (mine) return "You";
  if (info.kind === "human") return info.name;
  return info.kind === "bot" ? "Bot" : "Open";
}

/**
 * A seat's place at the table from mine, for single player: a partner or an opponent, numbered round the table from
 * my left when there is more than one.
 */
function seatName(game: GameId, seat: Seat, me: Seat): string {
  const ring = GAMES[game].seatRing;
  const round = seatsOf(ring)
    .map((_, k) => ((me + 1 + k) % ring.seats) as Seat)
    .filter((s) => s !== me);
  const partner = ring.sideOf(seat) === ring.sideOf(me);
  const like = round.filter((s) => (ring.sideOf(s) === ring.sideOf(me)) === partner);
  const word = partner ? "Partner" : "Opponent";
  return like.length > 1 ? `${word} ${like.indexOf(seat) + 1}` : word;
}

export class LobbyScreen {
  readonly #layer = el("div", "home off");
  readonly #code = el("div", "bigCode");
  readonly #grid = el("div", "seats");
  /** A card per seat of the room's game, made when the lobby first shows a room of that game. */
  #seats: readonly HTMLButtonElement[] = [];
  /** Under each seat's card, its bot's character. */
  #chips: readonly HTMLButtonElement[] = [];
  #shown: Shown | null = null;
  readonly #head = el("div", "codeRow");
  readonly #leave: HTMLButtonElement;
  readonly #bots: BotPicker;
  #game: GameId | null = null;
  readonly #start: HTMLButtonElement;
  readonly #actions: LobbyActions;
  readonly #sounds: Sounds;

  constructor(root: HTMLElement, actions: LobbyActions, sounds: Sounds, layers: Layers) {
    this.#actions = actions;
    this.#sounds = sounds;
    this.#start = button("Start Game", "go wide", () => {
      sounds.play("click");
      this.#start.disabled = true;
      actions.start();
    });
    this.#leave = button("Leave", "no wide", () => {
      sounds.play("click");
      actions.leave();
    });
    const copy = button("Copy", "plain", () => this.#copy());
    this.#head.append(this.#code, copy);
    const column = el("div", "column");
    column.append(this.#head, this.#grid, this.#start, this.#leave);
    const body = el("div", "homeBody");
    body.append(column);
    this.#layer.append(body);
    root.append(this.#layer);
    // Inside the lobby's layer, over its seats.
    this.#bots = new BotPicker(this.#layer, sounds, layers);
  }

  /** Called on every room change while shown; `solo` for single player's table before its game. */
  draw(room: RoomInfo, me: Seat, solo = false): void {
    this.#shown = { room, me, solo };
    this.#code.textContent = room.code;
    shown(this.#head, !solo);
    this.#head.hidden = solo;
    this.#leave.textContent = solo ? "Back" : "Leave";
    if (room.game !== this.#game) this.#build(room.game);
    const leading = room.leader === me;
    for (const seat of seatsOf(GAMES[room.game].seatRing)) {
      this.#drawSeat(seat, atSeat(room.seats, seat), seat === me);
      this.#drawChip(seat, atSeat(room.seats, seat), leading);
    }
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
    const seats = seatsOf(GAMES[game].seatRing);
    this.#seats = seats.map((seat) => this.#seatCard(seat, GAMES[game].seatRing.sideOf(seat)));
    this.#chips = seats.map((seat) => this.#chip(seat));
    this.#grid.replaceChildren(
      ...seats.map((seat) => {
        const box = el("div", "seatBox");
        box.append(this.#seats[seat] ?? el("span"), this.#chips[seat] ?? el("span"));
        return box;
      }),
    );
    this.#grid.classList.toggle("three", this.#seats.length === 3);
  }

  /** A seat's card, in its side's colour: its team's, or in Texas Moon its own. */
  #seatCard(seat: Seat, side: number): HTMLButtonElement {
    const card = el("button", `seat team${side}`);

    card.type = "button";
    card.addEventListener("click", () => {
      // Single player has nowhere to move to: an empty seat's card picks its bot instead.
      if (this.#shown?.solo === true) return this.#pickBot(seat);
      this.#sounds.play("click");
      this.#actions.sit(seat);
    });
    return card;
  }

  /** The line under a seat's card naming its bot's character: the leader taps it to change it. */
  #chip(seat: Seat): HTMLButtonElement {
    const chip = el("button", "botChip");
    chip.type = "button";
    chip.addEventListener("click", () => this.#pickBot(seat));
    return chip;
  }

  #drawChip(seat: Seat, info: SeatInfo, leading: boolean): void {
    const chip = this.#chips[seat];
    if (chip === undefined) return;
    // A player's seat keeps the chip's room, unseen, so the rows of seats line up.
    chip.style.visibility = info.kind === "human" ? "hidden" : "";
    chip.disabled = !leading || info.kind === "human";
    const name = info.kind === "human" ? "" : characterName(info.character);
    chip.textContent = leading ? `${name} ▾` : name;
    chip.setAttribute("aria-label", leading ? `Change the bot in this seat, now ${name}` : `The bot here is ${name}`);
  }

  #pickBot(seat: Seat): void {
    const room = this.#shown?.room;
    if (room === undefined || room.leader !== this.#shown?.me) return;
    const info = atSeat(room.seats, seat);
    if (info.kind === "human") return;
    this.#sounds.play("click");
    const label = this.#shown?.solo === true ? seatName(room.game, seat, this.#shown.me) : `seat ${seat + 1}`;
    this.#bots.open(label, room.game, info.character, (id) => this.#actions.botAs(seat, id));
  }

  #drawSeat(seat: Seat, info: SeatInfo, mine: boolean): void {
    const card = this.#seats[seat];
    if (card === undefined) return;
    const solo = this.#shown?.solo === true;
    card.textContent =
      solo && info.kind !== "human" ? seatName(this.#game ?? "t42", seat, this.#shown?.me ?? 0) : seatLabel(info, mine);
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
