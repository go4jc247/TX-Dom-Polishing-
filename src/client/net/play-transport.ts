// Playing a study deal yourself on the game's table (bot analysis; John, 2026-12-10). In place of a room host it plays
// the deal live (study/live.ts): your bid is made for you, then the table offers you the trump (or Moon's widow) and
// your plays as in any game, and the bots play the other seats, paced as single player's are. Replay Deal plays the
// same deal again; New Shuffle (Next Hand)
// keeps your hand and deals the others afresh: the study's next deal of the same hand (Moon: with the same widow), so
// each can be compared with the bot's play of that deal. Each hand you finish is kept on this device with your moves and the result, for the analysis page to
// share and compare with the bot's own play of the deal.

import { PACING } from "../../host/pacing.ts";
import type { ClientMessage, SeatInfo, ServerMessage } from "../../protocol/messages.ts";
import type { FeedStep, ReplaySpec } from "../../study/replay.ts";
import { REPLAY_OPTIONS } from "../../study/replay.ts";
import type { LiveHand, Move, MyPlay } from "../../study/live.ts";
import { liveHand, MY_PLAYS_KEY } from "../../study/live.ts";
import type { PacedTransport } from "./replay-transport.ts";
import { REPLAY_CODE, REPLAY_SPEEDS } from "./replay-transport.ts";
import type { Later, TransportEvents } from "./transport.ts";
import { timerLater } from "./transport.ts";

/** The study's deals per hand: Tennessee 51 Deep plays 500; Moon's discard check 50 per widow, 15 widows apart. */
const TN51_DEALS = 500;
const MOON_DEALS = 750;
const MOON_WIDOWS = 15;

/** The next deal of the same hand: the study's next (Moon: the next with the same widow), round again at the end. */
export function nextDeal(spec: ReplaySpec): number {
  return spec.game === "moon" ? (spec.deal + MOON_WIDOWS) % MOON_DEALS : (spec.deal + 1) % TN51_DEALS;
}

/** The bidding goes quicker than the play: your bid and the others' passes are only a lead-in. */
const BID_MS = 400;

export class PlayTransport implements PacedTransport {
  #spec: ReplaySpec;
  readonly nextLabel = "New Shuffle";
  readonly #later: Later;
  readonly #store: Pick<Storage, "getItem" | "setItem"> | null;
  #events: TransportEvents | null = null;
  #hand: ReturnType<typeof liveHand> | null = null;
  #handNo = 1;
  #n = 0;
  #speed = 1;
  #stopped = false;
  #cancel: () => void = () => undefined;

  constructor(spec: ReplaySpec, store: Pick<Storage, "getItem" | "setItem"> | null, later: Later = timerLater) {
    this.#spec = spec;
    this.#store = store;
    this.#later = later;
  }

  get speedName(): string {
    return REPLAY_SPEEDS[this.#speed]?.[0] ?? "Normal";
  }

  cycleSpeed(): void {
    this.#speed = (this.#speed + 1) % REPLAY_SPEEDS.length;
  }

  start(events: TransportEvents): void {
    this.#events = events;
    queueMicrotask(() => {
      if (!this.#stopped) events.open();
    });
  }

  send(message: ClientMessage): void {
    if (message.t === "create" || message.t === "resume") queueMicrotask(() => this.#open());
    if (message.t === "act") this.#yours(message.action);
    if (message.t === "ready" && this.#hand?.over === true) {
      this.#spec = { ...this.#spec, deal: nextDeal(this.#spec) };
      this.#deal();
    }
  }

  /** The same deal again, to play it another way (Replay Deal at the hand's end). */
  replayDeal(): void {
    if (this.#hand?.over === true) this.#deal();
  }

  reconnect(): void {}

  stop(): void {
    this.#stopped = true;
    this.#cancel();
  }

  #open(): void {
    const seats = this.#spec.game === "moon" ? 3 : 6;
    const you: SeatInfo = { kind: "human", name: "You", connected: true, covered: false };
    const room = {
      code: REPLAY_CODE,
      game: this.#spec.game,
      phase: "playing" as const,
      leader: 0 as const,
      options: REPLAY_OPTIONS,
      seats: Array.from({ length: seats }, (_, s): SeatInfo => (s === 0 ? you : { kind: "bot" })),
    };
    this.#emit({ t: "joined", code: REPLAY_CODE, token: "play", seat: 0 });
    this.#emit({ t: "room", room: room as never });
    this.#deal();
  }

  /** The same deal again: a new hand on the table. */
  #deal(): void {
    this.#cancel();
    const hand = liveHand(this.#spec);
    this.#hand = hand;
    this.#update(hand.dealt(this.#handNo++ as never, (this.#spec.game === "moon" ? 2 : 5) as never));
    this.#run();
  }

  /** Plays the moves that aren't yours, each after a wait, until it is your move or the hand is over. */
  #run(): void {
    const hand = this.#hand;
    if (hand === null || this.#stopped) return;
    if (hand.over) return this.#keep(hand);
    const move = hand.next();
    if (move === null) return;
    const wait = (hand.bidding ? BID_MS : PACING.botMs) * (REPLAY_SPEEDS[this.#speed]?.[1] ?? 1);
    this.#cancel = this.#later(wait, () => this.#step(hand, move));
  }

  #step(hand: ReturnType<typeof liveHand>, move: Move): void {
    if (hand !== this.#hand) return;
    const done = hand.play(move);
    if (done === null) return;
    this.#update(done);
    const trick = done.events.some((e) => e.type === "trickWon");
    if (!trick) return this.#run();
    this.#cancel = this.#later(PACING.afterTrickMs - PACING.botMs, () => this.#run());
  }

  /** Your move from the table: made when it is yours and the rules allow it. */
  #yours(action: unknown): void {
    const hand = this.#hand;
    if (hand === null || !hand.yourTurn) return;
    const done = hand.play({ seat: 0, action });
    if (done === null) return;
    this.#update(done);
    this.#run();
  }

  #update(step: FeedStep): void {
    this.#emit({ t: "update", n: this.#n, events: step.events as never, view: step.view });
    this.#n += step.events.length;
    const ended = step.events.find((e) => e.type === "handEnded");
    if (ended?.type === "handEnded") this.#result = ended.result;
    if (ended?.type === "handEnded")
      this.#made = "outcome" in ended.result ? ended.result.outcome === "made" : ended.result.made;
  }

  #made = false;
  #result: unknown = null;

  /** Keeps the hand you just played, once. */
  #keep(hand: LiveHand<unknown>): void {
    if (this.#kept === hand) return;
    this.#kept = hand;
    const at = new Date().toISOString();
    const play: MyPlay = { spec: this.#spec, moves: hand.yours, made: this.#made, result: this.#result, at };
    try {
      const list = JSON.parse(this.#store?.getItem(MY_PLAYS_KEY) ?? "[]") as MyPlay[];
      this.#store?.setItem(MY_PLAYS_KEY, JSON.stringify([...list, play]));
    } catch {
      // A hand not kept is only lost to the analysis; the game goes on.
    }
  }

  #kept: LiveHand<unknown> | null = null;

  #emit(message: ServerMessage): void {
    if (!this.#stopped) this.#events?.message(message);
  }
}
