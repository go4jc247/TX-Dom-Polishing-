// What the client knows, as plain data, and how each message from the host changes it. Pure functions: the client
// controller (client.ts) holds the state, and the UI draws from it.
//
// The client's rule (docs/REBUILD.md, Protocol): it holds the number of the next event it expects. An update whose `n`
// is that number carries on from what it has, and its events can be animated. Any other `n` means the client's game is
// not the host's: it drops what it had and takes the update's view as it is.

import type { Seat } from "../../engine/seats.ts";
import type { GameEvent } from "../../engine/t42/state.ts";
import type { SeatView } from "../../engine/t42/view.ts";
import type { Reason, RoomInfo, ServerMessage } from "../../protocol/messages.ts";

/** online: a connection is up. connecting: none is, and the transport is trying. */
export type Link = "connecting" | "online";

/**
 * What the client has asked the host and is waiting to hear back about on this connection: a create or join (entry),
 * or taking its seat back (resume). The player can't make moves until the host answers.
 */
export type Waiting = "entry" | "resume" | null;

/** The seat this client holds, and the token that takes it back. */
export interface Seating {
  readonly code: string;
  readonly token: string;
  readonly seat: Seat;
}

export interface ChatLine {
  readonly seat: Seat;
  readonly name: string;
  readonly text: string;
}

/**
 * A refusal or error from the host, or `lost`: the connection dropped before the host answered a create or join, so
 * the player is asked to try again (the host may have made a room or a seat this client never heard about).
 */
export interface Problem {
  readonly reason: Reason | "lost";
  readonly message: string;
}

const LOST: Problem = { reason: "lost", message: "The connection dropped before the game answered. Try again." };

export interface ClientState {
  readonly link: Link;
  readonly waiting: Waiting;
  readonly seating: Seating | null;
  readonly room: RoomInfo | null;
  readonly view: SeatView | null;
  /** The number of the next event this client expects; null when it holds no game. */
  readonly next: number | null;
  readonly chat: readonly ChatLine[];
  /** The last refusal or error from the host, until the player dismisses it. */
  readonly problem: Problem | null;
  /** The seat was taken back on another tab or phone; this client doesn't resume it until the player asks. */
  readonly replaced: boolean;
}

/**
 * What an update did to the game: carried it on with `events` (numbered from `first`), which the UI may animate, or
 * reset it to the new view, which the UI draws as it is.
 */
export type Change =
  | { readonly kind: "events"; readonly first: number; readonly events: readonly GameEvent[] }
  | { readonly kind: "reset" };

export interface Received {
  readonly state: ClientState;
  readonly change: Change | null;
}

/** How many chat lines are kept. */
export const CHAT_KEPT = 100;

/** Refusals that mean the seat this client held is gone: the room closed, or no longer has the seat. */
const SEAT_GONE: ReadonlySet<Reason> = new Set<Reason>(["roomClosed", "noRoom", "badToken"]);

export function initialState(seating: Seating | null): ClientState {
  const room = { room: null, view: null, next: null, chat: [] };
  return { link: "connecting", waiting: null, seating, ...room, problem: null, replaced: false };
}

/** The connection went down: nothing is waited for on it any more, and a create or join lost with it is reported. */
export function wentDown(state: ClientState): ClientState {
  const problem = state.waiting === "entry" ? LOST : state.problem;
  return { ...state, link: "connecting", waiting: null, problem };
}

/** The state with no room: the home screen. */
export function withoutRoom(state: ClientState): ClientState {
  return { ...initialState(null), link: state.link, problem: state.problem };
}

type Update = Extract<ServerMessage, { t: "update" }>;

/** An update of a partnership game (Texas 42, Tennessee 51): its view says so, and its events are that game's too. */
type PartnershipUpdate = Update & { readonly view: SeatView; readonly events: readonly GameEvent[] };

/**
 * Whether this client can draw the update's game. Texas Moon's screen comes in stage 7 of docs/PLAN-TN51-MOON.md;
 * until then no Moon game is offered here, and the update of a Moon room joined by its code is left undrawn.
 */
function drawable(message: Update): message is PartnershipUpdate {
  return message.view.game !== "moon";
}

/**
 * Whether an update carries on the client's game: it starts at the next event the client expects, or the client holds
 * no game yet and the update starts one with a deal, as the first game in a room does (so its deal can be animated).
 */
function carriesOn(state: ClientState, message: PartnershipUpdate): boolean {
  if (state.next === message.n) return true;
  return state.next === null && state.view === null && message.events[0]?.type === "dealt";
}

function updated(state: ClientState, message: Update): Received {
  if (!drawable(message)) return { state, change: null };
  const next = message.n + message.events.length;
  const change: Change = carriesOn(state, message)
    ? { kind: "events", first: message.n, events: message.events }
    : { kind: "reset" };
  return { state: { ...state, view: message.view, next }, change };
}

function joined(state: ClientState, message: Extract<ServerMessage, { t: "joined" }>): ClientState {
  const seating = { code: message.code, token: message.token, seat: message.seat };
  const answered = { ...state, seating, waiting: null, problem: null, replaced: false };
  // Taking the seat back, or moving to another seat, keeps the room; a new room starts with nothing of the last one.
  if (state.seating?.code === seating.code) return answered;
  return { ...answered, room: null, view: null, next: null, chat: [] };
}

/**
 * A refusal. The seat may be gone, or taken on another connection. Refused as too fast while taking the seat back, or
 * told this connection holds no seat while the client thinks it does, the client is still waiting to resume, and the
 * controller asks again after a pause; the player sees nothing but the wait. Any other refusal of a resume means the
 * seat can't be taken back, so it is let go.
 */
function refused(state: ClientState, problem: Problem & { readonly reason: Reason }): ClientState {
  if (SEAT_GONE.has(problem.reason)) return { ...withoutRoom(state), problem };
  if (problem.reason === "replaced") return { ...state, waiting: null, problem, replaced: true };
  const tooFast = problem.reason === "tooFast" && state.waiting === "resume";
  const lostSeat = problem.reason === "notInRoom" && state.seating !== null && !state.replaced;
  if (tooFast || lostSeat) return { ...state, waiting: "resume" };
  if (state.waiting === "resume") return { ...withoutRoom(state), problem };
  return { ...state, waiting: null, problem };
}

/** Room messages that reach a client with no seat were sent before it left, or after it lost its seat: ignored. */
function inRoom(state: ClientState, message: Extract<ServerMessage, { t: "room" | "update" | "chat" }>): Received {
  if (state.seating === null) return { state, change: null };
  switch (message.t) {
    case "room":
      return { state: { ...state, room: message.room }, change: null };
    case "update":
      return updated(state, message);
    case "chat": {
      const line = { seat: message.seat, name: message.name, text: message.text };
      return { state: { ...state, chat: [...state.chat, line].slice(-CHAT_KEPT) }, change: null };
    }
  }
}

export function received(state: ClientState, message: ServerMessage): Received {
  switch (message.t) {
    case "joined":
      return { state: joined(state, message), change: null };
    case "error":
      return { state: refused(state, { reason: message.reason, message: message.message }), change: null };
    default:
      return inRoom(state, message);
  }
}

/** The event number to resume from: the last one this client holds, or null for none. */
export function resumeAfter(state: ClientState): number | null {
  return state.next === null ? null : state.next - 1;
}
