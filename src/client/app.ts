// The app: which screen shows, and the two ways to play. Single player runs a room host in the page (net/
// local-transport.ts) and keeps it in storage; online talks to the server at /ws. Each has its own GameClient; the
// game screen draws whichever is in front, through that client's playback queue.

import type { GameId, Options, SeatView } from "../engine/games.ts";
import type { Seat } from "../engine/seats.ts";
import { PACING } from "../host/pacing.ts";
import { Rooms } from "../host/rooms.ts";
import { cryptoRandomness, realTimers } from "../host/sources.ts";
import type { KeyValue } from "./net/local-store.ts";
import { HistoryStore } from "../host/history.ts";
import { HistoryDb, historyFile, historyFileName } from "./net/history-db.ts";
import { TourneyRecords } from "./net/tourney-records.ts";
import { zipText } from "./net/zip.ts";
import { tourneyFileName, tourneyFileText } from "./ui/tourney-file.ts";
import { gameLog, LocalStore, readKey } from "./net/local-store.ts";
import { pageDevice, PlayerIdentity } from "./net/player-who.ts";
import { LocalTransport } from "./net/local-transport.ts";
import { SocketTransport } from "./net/socket-transport.ts";
import { timerLater } from "./net/transport.ts";
import { pageThinker } from "./web/bot-thread.ts";
import { tourneyThread } from "./web/tourney-thread.ts";
import type { Level } from "./tourney-run.ts";
import { LEVELS, TourneyRun, watched } from "./tourney-run.ts";
import type { TourneyActions } from "./screens/tourney-view.ts";
import { TourneyView } from "./screens/tourney-view.ts";
import { Banners } from "./screens/banners.ts";
import type { GameActions } from "./screens/game-screen.ts";
import { GameScreen } from "./screens/game-screen.ts";
import type { HomeActions } from "./screens/home.ts";
import { HomeScreen } from "./screens/home.ts";
import { Layers } from "./screens/layers.ts";
import { LobbyScreen } from "./screens/lobby.ts";
import { DominoPicker } from "./screens/picker-view.ts";
import { DevicePrefs } from "./screens/prefs.ts";
import { FILES, MUSIC, ONSET_BY_URL } from "./screens/sound-files.ts";
import { pageOutput, Sounds } from "./screens/sound.ts";
import { showSplash } from "./screens/splash-view.ts";
import { StatusTint } from "./screens/status-tint.ts";
import type { UpdateResult } from "./screens/update-check.ts";
import { GameClient } from "./state/client.ts";
import { storedSeat } from "./state/memory.ts";
import type { Change, ClientState } from "./state/state.ts";
import { initialState } from "./state/state.ts";
import { plan } from "./ui/plan.ts";
import { finishedGame } from "./ui/my-rating.ts";
import { keptOptions } from "./ui/rules.ts";
import { BracketRun } from "./bracket-run.ts";
import type { BracketActions } from "./screens/bracket-view.ts";
import { BracketView } from "./screens/bracket-view.ts";
import { OPTIONS_KEY } from "./screens/rules-card.ts";
import { Playback } from "./ui/playback.ts";
import type { Mode } from "./ui/route.ts";
import { gone, screenOf } from "./ui/route.ts";
import type { Speed } from "./ui/settings.ts";
import { paceOf } from "./ui/settings.ts";

const SOLO_ROOM = "tx42.solo.room";
const SOLO_SEAT = "tx42.solo.seat";
const ONLINE_SEAT = "tx42.online.seat";
const SOLO_NAME = "You";

/** What the page gives the app from outside it: its version stamp, and the check for a newer one. */
export interface Site {
  readonly version: string;
  /** The version number people read, for About ("" when the build couldn't count it). */
  readonly label: string;
  checkForUpdate(): Promise<UpdateResult>;
}

/** A way of playing: its client, the playback queue drawing it, and the view last drawn. */
interface Play {
  readonly client: GameClient;
  readonly playback: Playback;
  drawn: SeatView | null;
  /** The room this client has asked to start, so a solo game is started once. */
  started: string | null;
}

/** How long after your tournament table ends the bracket comes back, over the game's end card. */
const BRACKET_BACK_MS = 3500;

export class App {
  readonly #storage: KeyValue;
  readonly #sounds: Sounds;
  readonly #game: GameScreen;
  readonly #home: HomeScreen;
  readonly #lobby: LobbyScreen;
  readonly #banners: Banners;
  readonly #picker: DominoPicker;
  readonly #tourneyView: TourneyView;
  readonly #bracket: BracketRun;
  readonly #bracketView: BracketView;
  readonly #tint = new StatusTint(document);
  /** Where the solo room's bots and the Hint think: the page's bot worker (R-043). */
  /** The page's bots and the Hint think here; the bot tournament gives way while they do (R-099). */
  readonly #thinker = watched(
    pageThinker(() => {}),
    (busy) => this.#tourney?.idle(!busy),
  );
  #tourney: TourneyRun | null = null;
  #mode: Mode = "home";
  #solo: Play | null = null;
  /** The bots for the single-player game the menu's New Game is starting; null when none is (R-098). */
  #quickStart: readonly (string | null)[] | null = null;
  #online: Play | null = null;
  readonly #prefs: DevicePrefs;
  readonly #site: Site;
  /** Every game kept on this device, round by round (R-086), and who this player is in them. */
  readonly #history = new HistoryDb(typeof indexedDB === "undefined" ? undefined : indexedDB);
  readonly #identity: PlayerIdentity;

  constructor(root: HTMLElement, storage: KeyValue, site: Site) {
    this.#storage = storage;
    this.#site = site;
    this.#identity = new PlayerIdentity(storage, (n) => crypto.getRandomValues(new Uint8Array(n)), pageDevice);
    void this.#keepTag();
    this.#prefs = new DevicePrefs(storage, document.documentElement);
    this.#sounds = new Sounds(storage, FILES, pageOutput(window, ONSET_BY_URL), MUSIC);
    const layers = new Layers(document);
    const records = new TourneyRecords(typeof indexedDB === "undefined" ? undefined : indexedDB);
    const tourney = new TourneyRun(storage, tourneyThread, navigator.hardwareConcurrency || 2, {
      store: records,
      version: site.label === "" ? site.version : site.label,
    });
    this.#tourney = tourney;
    this.#bracket = new BracketRun(storage, tourney);
    this.#game = new GameScreen(root, this.#gameActions(site), this.#sounds, layers, this.#thinker);
    this.#home = new HomeScreen(root, this.#homeActions(site), storage, this.#sounds, layers);
    this.#lobby = new LobbyScreen(
      root,
      {
        sit: (seat) => this.#front()?.client.sit(seat),
        start: () => this.#front()?.client.start(),
        leave: () => this.#exit(),
        botAs: (seat, character) => this.#front()?.client.botAs(seat, character),
      },
      this.#sounds,
      layers,
    );
    this.#banners = new Banners(root, layers, {
      dismiss: () => this.#front()?.client.dismiss(),
      takeBack: () => this.#front()?.client.takeBack(),
    });
    const app = this;
    this.#picker = new DominoPicker(
      root,
      {
        get look() {
          return app.#prefs.look;
        },
        choose: (look) => {
          this.#prefs.look = look;
        },
      },
      this.#sounds,
      layers,
    );
    // Last, so it lies over the game's table and panels.
    this.#tourneyView = new TourneyView(root, tourneyActions(tourney, records, site), this.#sounds, layers);
    this.#bracketView = new BracketView(root, this.#bracketActions(), this.#sounds, layers);
    document.addEventListener("visibilitychange", () => this.#woke());
  }

  /** What the home screen's buttons do, and the page's version for its About card. */
  #homeActions(site: Site): HomeActions {
    return {
      newGame: (game, options) => this.#newGame(game, options),
      resume: () => this.#show("solo"),
      create: (name, game, options) => this.#enter((c) => c.create(name, game, options)),
      join: (code, name) => this.#enter((c) => c.join(code, name)),
      cancel: () => this.#show("home"),
      tournament: () => this.#bracketView.open(),
      checkForUpdate: () => site.checkForUpdate(),
      version: site.version,
      label: site.label,
    };
  }

  /** What the tournament's screen does (R-103): its bracket kept by BracketRun, your tables played here. */
  #bracketActions(): BracketActions {
    const run = this.#bracket;
    return {
      get bracket() {
        return run.bracket;
      },
      get botsPlaying() {
        return run.botsPlaying;
      },
      start: (setup) => run.start(setup),
      quit: () => run.quit(),
      play: () => this.#playTable(),
      watch: (fn) => run.watch(fn),
    };
  }

  /** Your next tournament table, as a single-player game with its bots, your house rules and the tournament's marks. */
  #playTable(): void {
    const game = this.#bracket.bracket?.game;
    const table = this.#bracket.playYours();
    if (game === undefined || table === null) return;
    this.#bracketView.close();
    const options = { ...keptOptions(readKey(this.#storage, OPTIONS_KEY)), marksToWin: table.target };
    this.#newGame(game, options, table.bots);
  }

  /** What the game screen's card, menu and settings do. */
  #gameActions(site: Site): GameActions {
    const app = this;
    return {
      act: (action) => this.#front()?.client.act(action) ?? false,
      ready: () => this.#front()?.client.ready() ?? false,
      start: () => this.#front()?.client.start() ?? false,
      bestOf: () => this.#front()?.client.bestOf() ?? false,
      noBestOf: () => this.#front()?.client.noBestOf() ?? false,
      get exitLabel() {
        return app.#mode === "online" ? "Leave" : "Home";
      },
      get confirmExit() {
        return app.#mode === "online";
      },
      exit: () => this.#exit(),
      get canRestart() {
        return app.#mode === "solo";
      },
      newGame: () => this.#restart(),
      checkForUpdate: () => site.checkForUpdate(),
      get speed() {
        return app.#prefs.speed;
      },
      setSpeed: (speed) => this.#setSpeed(speed),
      get trumps() {
        return app.#prefs.trumps;
      },
      setTrumps: (on) => {
        this.#prefs.trumps = on;
      },
      openPicker: () => this.#picker.open(),
      get tourneyLevel() {
        return LEVELS.indexOf(app.#tourney?.level ?? "off");
      },
      setTourneyLevel: (level) => {
        if (this.#tourney !== null) this.#tourney.level = LEVELS[level] ?? "off";
      },
      openTourney: () => this.#tourneyView.open(),
      gameLog: () => this.#gameLog(site),
      historyCount: () => this.#history.count(),
      downloadHistory: async () => {
        const now = Date.now();
        return { text: historyFile(await this.#history.all(), site.version, now), fileName: historyFileName(now) };
      },
    };
  }

  /** Takes back the player's tag kept in the history's database, else keeps this device's there as a spare. */
  async #keepTag(): Promise<void> {
    const spare = await this.#history.tag();
    if (spare !== null) this.#identity.restore(spare);
    await this.#history.keepTag(this.#identity.tag);
  }

  /** The single-player game's log for Game Settings to export (R-067); online games keep theirs on the server. */
  #gameLog(site: Site): { text: string; fileName: string } | null {
    const room = this.#solo?.client.state.room ?? null;
    if (this.#mode !== "solo" || room === null) return null;
    const text = gameLog(readKey(this.#storage, SOLO_ROOM), site.version);
    return text === null ? null : { text, fileName: `${room.game}-${room.code}.json` };
  }

  /** Opens where the player left off: an online seat first, else home; John's loading screen shows over it first. */
  start(): void {
    if (storedSeat(this.#storage, ONLINE_SEAT).load() !== null) {
      this.#online = this.#play(new SocketTransport(socketUrl()), ONLINE_SEAT, "online");
      this.#show("online");
      showSplash(document.body, null);
      return;
    }
    this.#show("home");
    showSplash(document.body, this.#home.intro());
  }

  #front(): Play | null {
    if (this.#mode === "solo") return this.#solo;
    return this.#mode === "online" ? this.#online : null;
  }

  #play(transport: SocketTransport | LocalTransport, seatKey: string, mode: Mode): Play {
    const client = new GameClient(transport, storedSeat(this.#storage, seatKey), timerLater, () =>
      this.#identity.who(),
    );
    const playback = new Playback(this.#game, timerLater);
    playback.pace = paceOf(this.#prefs.speed);
    const play: Play = { client, playback, drawn: null, started: null };
    client.subscribe((state, change) => this.#changed(play, mode, state, change));
    return play;
  }

  #soloPlay(): Play {
    if (this.#solo !== null) return this.#solo;
    const local = new LocalStore(this.#storage, SOLO_ROOM);
    // Each game also goes into the history as each of its rounds ends (R-086).
    const place = { version: this.#site.version, where: "single" as const, now: () => Date.now() };
    const store = new HistoryStore(local, place, (entry) => void this.#history.keep(entry));
    const deps = { timers: realTimers, random: cryptoRandomness, pacing: PACING, store, log: () => {} };
    const rooms = new Rooms({ ...deps, thinker: this.#thinker });
    rooms.restore(local.load());
    this.#solo = this.#play(new LocalTransport(rooms), SOLO_SEAT, "solo");
    return this.#solo;
  }

  #changed(play: Play, mode: Mode, state: ClientState, change: Change | null): void {
    if (mode === "solo") this.#autoStart(play, state);
    this.#rate(state);
    const events = change?.kind === "events" ? change.events : [];
    if (mode === "solo" && this.#bracket.seen(state.view, state.room?.code ?? null, events))
      setTimeout(() => this.#bracketView.open(), BRACKET_BACK_MS);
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

  /** A game you finished counts into your rating (R-101), single player and online alike. */
  #rate(state: ClientState): void {
    const { view, room } = state;
    const tourney = this.#tourney;
    if (view === null || room === null || tourney === null) return;
    const done = finishedGame(view, room, tourney.standings);
    if (done !== null) tourney.rate(done.finished, done.key);
  }

  /**
   * The menu's New Game starts its game as soon as the room exists, with the last game's bots (R-098); New Game on
   * the home screen shows the table first, to pick them.
   */
  #autoStart(play: Play, state: ClientState): void {
    const room = state.room;
    const bots = this.#quickStart;
    if (bots === null || room === null || room.phase !== "lobby" || room.leader !== state.seating?.seat) return;
    if (play.started === room.code) return;
    play.started = room.code;
    this.#quickStart = null;
    bots.forEach((id, seat) => {
      if (id !== null && room.seats[seat]?.kind === "empty") play.client.botAs(seat as Seat, id);
    });
    play.client.start();
  }

  #newGame(game: GameId, options: Options, bots: readonly (string | null)[] | null = null): void {
    const play = this.#soloPlay();
    if (play.client.state.seating !== null) play.client.leave();
    this.#quickStart = bots;
    play.client.create(SOLO_NAME, game, options);
    this.#show("solo");
  }

  /** The menu's New Game: a new single-player game of the game being played, with its rules and bots. */
  #restart(): void {
    const room = this.#solo?.client.state.room ?? null;
    if (this.#mode !== "solo" || room === null) return;
    const bots = room.seats.map((info) => (info.kind === "human" ? null : (info.character ?? null)));
    this.#newGame(room.game, room.options, bots);
  }

  #setSpeed(speed: Speed): void {
    this.#prefs.speed = speed;
    for (const play of [this.#solo, this.#online]) if (play !== null) play.playback.pace = paceOf(speed);
  }

  #enter(ask: (client: GameClient) => boolean): void {
    this.#online ??= this.#play(new SocketTransport(socketUrl()), ONLINE_SEAT, "online");
    ask(this.#online.client);
    this.#show("online");
  }

  /** Home from single player keeps the game for Resume; leaving online gives up the seat (#show drops it). */
  #exit(): void {
    this.#show("home");
  }

  /** Gives up the online client: its seat, or a create or join still waiting for the connection. */
  #dropOnline(): void {
    const online = this.#online;
    if (online === null) return;
    this.#online = null;
    online.client.leave();
    online.client.stop();
    online.playback.clear();
  }

  /** Brings a mode to the front, drawing its client's current view fresh; the last game's song fades out (R-066). */
  #show(mode: Mode): void {
    this.#sounds.fadeSongs();
    const left = this.#front();
    this.#mode = mode;
    if (mode !== "online") this.#dropOnline();
    left?.playback.clear();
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
    this.#tint.show(screen);
    if (screen === "home") this.#home.show(this.#canResume());
    else this.#home.hide();
    this.#showLobby(screen === "lobby" ? state : null);
    this.#game.visible = screen === "game";
    if (screen !== "game") this.#picker.close();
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
    this.#lobby.draw(room, seating.seat, this.#mode === "solo");
    this.#lobby.show();
  }

  #canResume(): boolean {
    if (this.#solo !== null) return this.#solo.client.state.seating !== null;
    return storedSeat(this.#storage, SOLO_SEAT).load() !== null;
  }

  #woke(): void {
    // Going away: the tournament's standings are written now, not after the next mini game.
    if (document.visibilityState === "hidden") this.#tourney?.save();
    if (document.visibilityState !== "visible") return;
    for (const play of [this.#solo, this.#online]) play?.client.wake();
    this.#front()?.playback.skip();
  }
}

/** What the tournament's screen shows and changes, from the tournament running. */
function tourneyActions(run: TourneyRun, records: TourneyRecords, site: Site): TourneyActions {
  return {
    async gamesFile() {
      const now = Date.now();
      const [t42, tn51, moon] = await Promise.all([records.all("t42"), records.all("tn51"), records.all("moon")]);
      const text = tourneyFileText({ t42, tn51, moon }, site.label === "" ? site.version : site.label, now);
      return { bytes: await zipText(tourneyFileName(now, "txt"), text), name: tourneyFileName(now, "zip") };
    },
    get standings() {
      return run.standings;
    },
    get mine() {
      return run.mine;
    },
    get level() {
      return LEVELS.indexOf(run.level);
    },
    setLevel: (level) => {
      run.level = LEVELS[level] ?? ("off" satisfies Level);
    },
    get games() {
      return run.games;
    },
    setGame: (game, on) => run.setGame(game, on),
    get threads() {
      return run.threads;
    },
    get paused() {
      return run.paused;
    },
    reset: (games) => run.reset(games),
    watch: (fn) => run.watch(fn),
  };
}

function socketUrl(): string {
  return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;
}
