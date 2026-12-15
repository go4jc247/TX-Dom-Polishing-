// The messages between a client and the room host, as JSON. The host checks every client message (parse.ts) and
// every action against the engine; clients trust the host's messages. Each player receives only their own seat's view.

import type { ErrorCode, GameEvent, GameId, Options, SeatView } from "../engine/games.ts";
import type { PerSeat, Seat } from "../engine/seats.ts";

/**
 * Who a player is, for the game logs (John, 2026-12-13): a tag of PLAYER_TAG_LENGTH letters and digits made once on
 * their device and never shown, which stays when they change their name; and their device in a line (its kind, browser
 * and screen), to tell players apart. Optional: a client from before sends none.
 */
export interface PlayerWho {
  readonly tag: string;
  readonly device: string | null;
}

export type ClientMessage =
  /**
   * Opens a new room for this game with these rules; the creator takes seat 0 and leads the room. A client from before
   * there was a choice of game sends no `game`, which means Texas 42.
   */
  | {
      readonly t: "create";
      readonly game: GameId;
      readonly name: string;
      readonly options: Options;
      readonly who?: PlayerWho;
    }
  | { readonly t: "join"; readonly code: string; readonly name: string; readonly who?: PlayerWho }
  /**
   * Takes back a seat after a dropped connection; `after` is the number of the last event the client has, or null
   * when it has none (a reloaded page), so it is sent only the view.
   */
  | {
      readonly t: "resume";
      readonly code: string;
      readonly token: string;
      readonly after: number | null;
      readonly who?: PlayerWho;
    }
  /** Moves to an empty seat before the game starts. */
  | { readonly t: "sit"; readonly seat: Seat }
  /** The leader starts a game; bots take the empty seats. */
  | { readonly t: "start" }
  /**
   * The leader picks the character a bot plays as in an empty seat (R-098), by its id (engine/ai/characters.ts), before
   * a game or between games.
   */
  | { readonly t: "botAs"; readonly seat: Seat; readonly character: string }
  /** A move; the engine checks it against the seat's legal moves. */
  | { readonly t: "act"; readonly action: unknown }
  /** Done looking at the hand's result; the next hand is dealt once every connected player is ready. */
  | { readonly t: "ready" }
  | { readonly t: "chat"; readonly text: string }
  /** Gives up the seat for good; a bot plays it until the game ends. */
  | { readonly t: "leave" }
  /** After a Texas Moon game: offers the next best-of match (the best of 3, or more once one is won), or agrees to it. */
  | { readonly t: "bestOf" }
  /** Turns down the best-of on offer, for everyone. */
  | { readonly t: "noBestOf" };

/** lobby: no game yet; over: the last game ended and a new one may start. */
export type RoomPhase = "lobby" | "playing" | "over";

/** An empty seat, and a bot's: the character a bot plays as there (R-098); none from a host before characters. */
export type SeatInfo =
  | { readonly kind: "empty"; readonly character?: string }
  | { readonly kind: "bot"; readonly character?: string }
  /** covered: the player dropped and the grace period ran out, so a bot plays for them until they come back. */
  | { readonly kind: "human"; readonly name: string; readonly connected: boolean; readonly covered: boolean };

export interface RoomInfo {
  readonly code: string;
  readonly game: GameId;
  readonly phase: RoomPhase;
  readonly leader: Seat | null;
  readonly options: Options;
  readonly seats: PerSeat<SeatInfo>;
  /** Texas Moon's best-of match: each seat's games won and the wins it takes; null with none on. */
  readonly series: { readonly target: number; readonly wins: PerSeat<number> } | null;
  /** A best-of offered after a game: the wins it would take, and who has agreed; null with none on offer. */
  readonly offer: { readonly target: number; readonly agreed: readonly Seat[] } | null;
}

export type Reason =
  | ErrorCode
  | "badMessage"
  | "noRoom"
  | "roomFull"
  | "inProgress"
  | "badToken"
  | "alreadyInRoom"
  | "notInRoom"
  | "notLeader"
  | "seatTaken"
  | "notPlaying"
  /** The same player resumed on another connection, which now has the seat. */
  | "replaced"
  /** The client sent too much too quickly; the message was dropped. */
  | "tooFast"
  /** The room closed after an error on the server; its connection closes too. */
  | "roomClosed";

export type ServerMessage =
  /** The token takes the seat back after a drop: keep it secret. */
  | { readonly t: "joined"; readonly code: string; readonly token: string; readonly seat: Seat }
  | { readonly t: "room"; readonly room: RoomInfo }
  /**
   * Events numbered from `n`, in order, and the receiver's view after them. After a resume the events are the ones the
   * client missed, or none when they are no longer kept (the client was in an earlier game). An `n` past the client's
   * last event + 1 means events were skipped: drop any event-driven state and start again from the view, which is
   * always complete.
   */
  | { readonly t: "update"; readonly n: number; readonly events: readonly GameEvent[]; readonly view: SeatView }
  | { readonly t: "chat"; readonly seat: Seat; readonly name: string; readonly text: string }
  | { readonly t: "error"; readonly reason: Reason; readonly message: string };
