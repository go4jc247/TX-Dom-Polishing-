// The client controller: holds the client state, talks to the host through one transport, and tells the UI about
// every change. On every new connection it resumes the seat it holds, from the last event it has, so a dropped
// connection or a reloaded page carries on where it was. The seat (code and token) is remembered across reloads.
//
// It sends only what the player asked for, and only on an open connection once the host has answered what the client
// is waiting for (state.waiting): a move made while the connection is down is not queued for later, because by then it
// may no longer be the player's move. Create and join wait for the connection, since nothing can go stale before them.
// A refused resume (too many from one address, say) is asked again after a growing pause.

import type { Seat } from "../../engine/seats.ts";
import type { Action, GameId, Options } from "../../engine/games.ts";
import type { ClientMessage, PlayerWho, Reason, ServerMessage } from "../../protocol/messages.ts";
import type { Later, Transport } from "../net/transport.ts";
import { timerLater } from "../net/transport.ts";
import type { Change, ClientState, Seating } from "./state.ts";
import { initialState, received, resumeAfter, wentDown, withoutRoom } from "./state.ts";

/** Where the seat this client holds is kept between page loads. */
export interface SeatMemory {
  load(): Seating | null;
  save(seating: Seating | null): void;
}

export type Listener = (state: ClientState, change: Change | null) => void;

/** The pauses before asking again after a refused resume, in milliseconds; the last one repeats. */
export const RESUME_RETRY_MS: readonly number[] = [1_000, 2_000, 4_000, 8_000];

type Entry = Extract<ClientMessage, { t: "create" | "join" }>;

/** The refusals of a move the game itself makes (core/moves.ts ErrorCode). */
const MOVE_REFUSALS: ReadonlySet<Reason> = new Set<Reason>(["wrongPhase", "notYourTurn", "illegal"]);

/** Messages the player sends from inside a room. */
type InRoom = Exclude<ClientMessage, { t: "create" | "join" | "resume" }>;

export class GameClient {
  readonly #transport: Transport;
  readonly #memory: SeatMemory;
  readonly #later: Later;
  readonly #listeners = new Set<Listener>();
  #state: ClientState;
  /** A create or join asked for while the connection was down, sent when it opens. */
  #entry: Entry | null = null;
  /** The pending resume after a refusal, and how many refusals in a row there have been. */
  #retry: (() => void) | null = null;
  #refusals = 0;
  /** The event number the game was at when this client last made a move; null before any. */
  #actedAt: number | null = null;
  /** Who this player is, sent with create, join and resume for the game logs (protocol/messages.ts PlayerWho). */
  readonly #who: () => PlayerWho | null;

  constructor(
    transport: Transport,
    memory: SeatMemory,
    later: Later = timerLater,
    who: () => PlayerWho | null = () => null,
  ) {
    this.#who = who;
    this.#transport = transport;
    this.#memory = memory;
    this.#later = later;
    this.#state = initialState(memory.load());
    transport.start({
      open: () => this.#opened(),
      message: (message) => this.#received(message),
      down: () => {
        this.#cancelRetry();
        this.#set(wentDown(this.#state), null);
      },
    });
  }

  get state(): ClientState {
    return this.#state;
  }

  /** Calls `listener` on every change from now on; returns the function that stops it. */
  subscribe(listener: Listener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Opens a new room for `game`. False if this client is in one, or already asked to enter one. */
  create(name: string, game: GameId, options: Options): boolean {
    return this.#enter({ t: "create", game, name, options, ...this.#whoField() });
  }

  /** Joins the room with this code. False if this client is in one, or already asked to enter one. */
  join(code: string, name: string): boolean {
    return this.#enter({ t: "join", code, name, ...this.#whoField() });
  }

  sit(seat: Seat): boolean {
    return this.#send({ t: "sit", seat });
  }

  start(): boolean {
    return this.#send({ t: "start" });
  }

  /** Picks the character the bot in an empty seat plays as (R-098); the room's leader only. */
  botAs(seat: Seat, character: string): boolean {
    return this.#send({ t: "botAs", seat, character });
  }

  /** Makes a move; the UI offers only the moves in the view's legal list. */
  act(action: Action): boolean {
    this.#actedAt = this.#state.next;
    return this.#send({ t: "act", action });
  }

  ready(): boolean {
    return this.#send({ t: "ready" });
  }

  /** Offers the next best-of match after a Texas Moon game, or agrees to the one on offer. */
  bestOf(): boolean {
    return this.#send({ t: "bestOf" });
  }

  /** Turns down the best-of on offer. */
  noBestOf(): boolean {
    return this.#send({ t: "noBestOf" });
  }

  chat(text: string): boolean {
    return this.#send({ t: "chat", text });
  }

  /**
   * Gives up the seat, or the room it asked to enter, and goes back to the home screen whether or not the host hears
   * it. The connection is then remade, so nothing the old one still had on its way (an answer to a resume or a join, a
   * bot's move, a chat line) can put the client back in the room.
   */
  leave(): void {
    const { link, seating, waiting } = this.#state;
    if (link === "online" && seating !== null) this.#transport.send({ t: "leave" });
    this.#entry = null;
    this.#cancelRetry();
    this.#memory.save(null);
    this.#set({ ...withoutRoom(this.#state), problem: null }, null);
    if (seating !== null || waiting !== null) this.#transport.reconnect();
  }

  /** After the seat was taken on another tab or phone: takes it back here, on a new connection. */
  takeBack(): void {
    if (!this.#state.replaced) return;
    this.#set({ ...this.#state, replaced: false, problem: null }, null);
    this.#transport.reconnect();
  }

  /** Forgets the last problem the host reported. */
  dismiss(): void {
    if (this.#state.problem !== null) this.#set({ ...this.#state, problem: null }, null);
  }

  /**
   * For a page back from the background: its connection may be dead without saying so, so a new one is made. Not while
   * a create or join is unanswered, whose answer (the new seat) would be lost with the old connection.
   */
  wake(): void {
    if (this.#state.waiting !== "entry") this.#transport.reconnect();
  }

  stop(): void {
    this.#cancelRetry();
    this.#transport.stop();
  }

  #enter(entry: Entry): boolean {
    if (this.#state.seating !== null || this.#state.waiting !== null) return false;
    if (this.#state.link === "online") this.#sendEntry(entry);
    else this.#entry = entry;
    return true;
  }

  /** Sends a create or join on the open connection, waiting for its answer from the same change that says online. */
  #sendEntry(entry: Entry): void {
    this.#set({ ...this.#state, link: "online", waiting: "entry" }, null);
    this.#transport.send(entry);
  }

  #send(message: InRoom): boolean {
    const { link, waiting, seating, replaced } = this.#state;
    if (link !== "online" || waiting !== null || seating === null || replaced) return false;
    this.#transport.send(message);
    return true;
  }

  /**
   * A new connection. The UI hears it is online in the same change that says what the client now waits for, so a
   * listener that sends something on hearing it can't get in ahead of the resume.
   */
  #opened(): void {
    const { seating, replaced } = this.#state;
    const entry = seating === null ? this.#entry : null;
    this.#entry = null;
    if (seating !== null && !replaced) this.#resume(seating);
    else if (entry !== null) this.#sendEntry(entry);
    else this.#set({ ...this.#state, link: "online" }, null);
  }

  #resume({ code, token }: Seating): void {
    this.#set({ ...this.#state, link: "online", waiting: "resume" }, null);
    this.#transport.send({ t: "resume", code, token, after: resumeAfter(this.#state), ...this.#whoField() });
  }

  #whoField(): { readonly who?: PlayerWho } {
    const who = this.#who();
    return who === null ? {} : { who };
  }

  #received(message: ServerMessage): void {
    if (this.#overtaken(message)) return;
    const before = this.#state.seating;
    const { state, change } = received(this.#state, message);
    if (state.seating !== before) this.#memory.save(state.seating);
    this.#set(state, change);
    if (message.t === "joined") this.#refusals = 0;
    if (message.t === "error" && state.waiting === "resume") this.#resumeLater();
  }

  /**
   * Whether `message` refuses a move the game had already moved past: another player's move (a lay-down out of turn,
   * R-068) landed between this client's move and the host reading it. The update that moved it on came first, so the
   * table already shows why; it isn't a problem to show.
   */
  #overtaken(message: ServerMessage): boolean {
    if (message.t !== "error" || !MOVE_REFUSALS.has(message.reason)) return false;
    return this.#actedAt !== null && this.#actedAt !== this.#state.next;
  }

  /** The host refused the resume, or lost the seat: asks again after a pause, on this connection if it lasts. */
  #resumeLater(): void {
    this.#cancelRetry();
    const ms = RESUME_RETRY_MS[Math.min(this.#refusals, RESUME_RETRY_MS.length - 1)] ?? 0;
    this.#refusals += 1;
    this.#retry = this.#later(ms, () => {
      this.#retry = null;
      const { link, waiting, seating } = this.#state;
      if (link === "online" && waiting === "resume" && seating !== null) this.#resume(seating);
    });
  }

  #cancelRetry(): void {
    this.#retry?.();
    this.#retry = null;
  }

  #set(state: ClientState, change: Change | null): void {
    this.#state = state;
    for (const listener of this.#listeners) listener(state, change);
  }
}
