// Which screen shows: home, the lobby or the table, from the way of playing in front and its client's state.

import type { ClientState } from "../state/state.ts";

export type Mode = "home" | "solo" | "online";

export type ScreenName = "home" | "lobby" | "game";

/** The screen a mode's client state calls for. Online without a seat (left, or the entry failed) shows home. */
export function screenOf(mode: Mode, state: ClientState | null): ScreenName {
  if (mode === "home" || state === null) return "home";
  // Single player shows its table first, to pick the bots (R-098), until its game starts.
  if (mode === "solo") return state.seating !== null && state.room?.phase === "lobby" ? "lobby" : "game";
  if (state.seating === null) return "home";
  return state.room?.phase === "lobby" ? "lobby" : "game";
}

/**
 * An online client with no seat, not asking for one, and no problem to show: the player is out of the game. Not while
 * it connects: a create or join asked for before the first connection opens is held by the client until it does.
 */
export function gone(state: ClientState): boolean {
  return state.link === "online" && state.seating === null && state.waiting === null && state.problem === null;
}
