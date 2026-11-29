// The app: which screen shows, and the two ways to play. Single player runs a room host in the page (net/
// local-transport.ts) and keeps it in storage; online talks to the server at /ws. Each has its own GameClient; the
// game screen draws whichever is in front, through that client's playback queue.

import type { Options } from "../engine/t42/options.ts";
import type { SeatView } from "../engine/t42/view.ts";
import { PACING } from "../host/pacing.ts";
import { Rooms } from "../host/rooms.ts";
import { cryptoRandomness, realTimers } from "../host/sources.ts";
import type { KeyValue } from "./net/local-store.ts";
import { LocalStore } from "./net/local-store.ts";
import { LocalTransport } from "./net/local-transport.ts";
import { SocketTransport } from "./net/socket-transport.ts";
import { timerLater } from "./net/transport.ts";
import { Banners } from "./screens/banners.ts";
import { GameScreen } from "./screens/game-screen.ts";
import { HomeScreen } from "./screens/home.ts";
import { LobbyScreen } from "./screens/lobby.ts";
import { Sounds } from "./screens/sound.ts";
import { GameClient } from "./state/client.ts";
import { storedSeat } from "./state/memory.ts";
import type { Change, ClientState } from "./state/state.ts";
import { initialState } from "./state/state.ts";
import { plan } from "./ui/plan.ts";
import { Playback } from "./ui/playback.ts";

const SOLO_ROOM = "tx42.solo.room";
const SOLO_SEAT = "tx42.solo.seat";
const ONLINE_SEAT = "tx42.online.seat";
const SOLO_NAME = "You";

export type Mode = "home" | "solo" | "online";

/** A way of playing: its client, the playback queue drawing it, and the view last drawn. */
interface Play {
  readonly client: GameClient;
  readonly playback: Playback;
  drawn: SeatView | null;
  /** The room this client has asked to start, so a solo game is started once. */
  started: string | null;
}

export class App {
  readonly #storage: KeyValue;
  readonly #sounds: Sounds;
  readonly #game: GameScreen;
  readonly #home: HomeScreen;
  readonly #lobby: LobbyScreen;
  readonly #banners: Banners;
  #mode: Mode = "home";
  #solo: Play | null = null;
  #online: Play | null = null;

  constructor(root: HTMLElement, storage: KeyValue) {
    this.#storage = storage;
    this.#sounds = new Sounds(storage);
    const app = this;
    this.#game = new GameScreen(
      root,
      {
        act: (action) => this.#front()?.client.act(action) ?? false,
        ready: () => this.#front()?.client.ready() ?? false,
        start: () => this.#front()?.client.start() ?? false,
        get exitLabel() {
          return app.#mode === "online" ? "Leave" : "Home";
        },
        get confirmExit() {
          return app.#mode === "online";
        },
        exit: () => this.#exit(),
      },
      this.#sounds,
    );
    this.#home = new HomeScreen(
      root,
      {
        newGame: (options) => this.#newGame(options),
        resume: () => this.#show("solo"),
        create: (name, options) => this.#enter((c) => c.create(name, options)),
        join: (code, name) => this.#enter((c) => c.join(code, name)),
      },
      storage,
      this.#sounds,
    );
    this.#lobby = new LobbyScreen(
      root,
      {
        sit: (seat) => this.#online?.client.sit(seat),
        start: () => this.#online?.client.start(),
        leave: () => this.#exit(),
      },
      this.#sounds,
    );
    this.#banners = new Banners(root, {
      dismiss: () => this.#front()?.client.dismiss(),
      takeBack: () => this.#front()?.client.takeBack(),
    });
    document.addEventListener("visibilitychange", () => this.#woke());
  }

  /** Opens where the player left off: an online seat first, else home. */
  start(): void {
    if (storedSeat(this.#storage, ONLINE_SEAT).load() !== null) {
      this.#online = this.#play(new SocketTransport(socketUrl()), ONLINE_SEAT, "online");
      this.#show("online");
      return;
    }
    this.#show("home");
  }

  #front(): Play | null {
    if (this.#mode === "solo") return this.#solo;
    return this.#mode === "online" ? this.#online : null;
  }

  #play(transport: SocketTransport | LocalTransport, seatKey: string, mode: Mode): Play {
    const client = new GameClient(transport, storedSeat(this.#storage, seatKey));
    const play: Play = { client, playback: new Playback(this.#game, timerLater), drawn: null, started: null };
    client.subscribe((state, change) => this.#changed(play, mode, state, change));
    return play;
  }

  #soloPlay(): Play {
    if (this.#solo !== null) return this.#solo;
    const store = new LocalStore(this.#storage, SOLO_ROOM);
    const rooms = new Rooms({ timers: realTimers, random: cryptoRandomness, pacing: PACING, store, log: () => {} });
    rooms.restore(store.load());
    this.#solo = this.#play(new LocalTransport(rooms), SOLO_SEAT, "solo");
    return this.#solo;
  }

  #changed(play: Play, mode: Mode, state: ClientState, change: Change | null): void {
    if (mode === "solo") this.#autoStart(play, state);
    if (this.#mode !== mode) return;
    this.#draw(play, state, change);
    if (state.problem !== null) {
      this.#game.unlock();
      this.#home.reset();
    }
    this.#route();
  }

  /** Draws a change of the client in front: its events through playback, and the room around them. */
  #draw(play: Play, state: ClientState, change: Change | null): void {
    const view = state.view;
    if (view === null) {
      if (play.drawn !== null) this.#game.reset();
    } else if (change !== null) play.playback.push(plan(play.drawn, change, view));
    play.drawn = view;
    this.#game.setRoom(state.room);
  }

  /** Single player starts its game as soon as the room exists; the player leads it. */
  #autoStart(play: Play, state: ClientState): void {
    const room = state.room;
    if (room === null || room.phase !== "lobby" || room.leader !== state.seating?.seat) return;
    if (play.started === room.code) return;
    play.started = room.code;
    play.client.start();
  }

  #newGame(options: Options): void {
    const play = this.#soloPlay();
    if (play.client.state.seating !== null) play.client.leave();
    play.client.create(SOLO_NAME, options);
    this.#show("solo");
  }

  #enter(ask: (client: GameClient) => boolean): void {
    this.#online ??= this.#play(new SocketTransport(socketUrl()), ONLINE_SEAT, "online");
    ask(this.#online.client);
    this.#show("online");
  }

  /** Home from single player keeps the game for Resume; leaving online gives up the seat. */
  #exit(): void {
    const online = this.#online;
    if (this.#mode === "online" && online !== null) {
      online.client.leave();
      online.client.stop();
      online.playback.skip();
      this.#online = null;
    }
    this.#show("home");
  }

  /** Brings a mode to the front, drawing its client's current view fresh. */
  #show(mode: Mode): void {
    this.#mode = mode;
    const play = mode === "solo" ? this.#soloPlay() : this.#front();
    this.#game.reset();
    if (play !== null) {
      play.drawn = null;
      this.#draw(play, play.client.state, { kind: "reset" });
    }
    this.#route();
  }

  /** Shows the screen the front client's state calls for. */
  #route(): void {
    const state = this.#front()?.client.state ?? null;
    if (this.#mode === "online" && state !== null && gone(state)) this.#mode = "home";
    const screen = screenOf(this.#mode, state);
    if (screen === "home") this.#home.show(this.#canResume());
    else this.#home.hide();
    this.#showLobby(screen === "lobby" ? state : null);
    this.#game.visible = screen === "game";
    this.#banners.draw(state ?? initialState(null), this.#mode === "online");
  }

  /** The lobby of the state's room, or none. */
  #showLobby(state: ClientState | null): void {
    const room = state?.room ?? null;
    const seating = state?.seating ?? null;
    if (room === null || seating === null) {
      this.#lobby.hide();
      return;
    }
    this.#lobby.draw(room, seating.seat);
    this.#lobby.show();
  }

  #canResume(): boolean {
    if (this.#solo !== null) return this.#solo.client.state.seating !== null;
    return storedSeat(this.#storage, SOLO_SEAT).load() !== null;
  }

  #woke(): void {
    if (document.visibilityState !== "visible") return;
    for (const play of [this.#solo, this.#online]) {
      play?.client.wake();
      play?.playback.skip();
    }
  }
}

function socketUrl(): string {
  return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;
}

export type ScreenName = "home" | "lobby" | "game";

/** The screen a mode's client state calls for. Online without a seat (left, or the entry failed) shows home. */
export function screenOf(mode: Mode, state: ClientState | null): ScreenName {
  if (mode === "home" || state === null) return "home";
  if (mode === "solo") return "game";
  if (state.seating === null) return "home";
  return state.room?.phase === "lobby" ? "lobby" : "game";
}

/**
 * An online client with no seat, not asking for one, and no problem to show: the player is out of the game. Not while
 * it connects: a create or join asked for before the first connection opens is held by the client until it does.
 */
function gone(state: ClientState): boolean {
  return state.link === "online" && state.seating === null && state.waiting === null && state.problem === null;
}
