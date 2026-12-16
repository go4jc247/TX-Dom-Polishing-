// The table: felt, a tile for each of the game's set, the HUD, the choice card, the BONES drawer and the menu. Playback
// hands it one frame at a time (ui/playback.ts); it moves the tiles to the frame, with the frame's sound cues, and
// redraws what is around them. Tapping one of your tiles plays it when that is a legal move; while Texas Moon's bid
// winner chooses, swiping one of their tiles up trades it for the widow on the table, until the card sends the trade.
// Dragging one of your tiles sideways moves it in your hand, and the others slide over (R-054). A long press on one
// lifts it off the table and turns it end for end; it may then be moved, and letting go sets it down (R-055).

import type { Action, GameEvent, GameId } from "../../engine/games.ts";
import type { Tile } from "../../engine/tiles.ts";
import type { RoomInfo } from "../../protocol/messages.ts";
import { boardOf } from "../ui/boards.ts";
import { cuesFor } from "../ui/cues.ts";
import { dominoDefs } from "../ui/domino.ts";
import type { Thinker } from "../ui/hint.ts";
import { askHint, canHint, HINT_MS } from "../ui/hint.ts";
import { historyStrips } from "../ui/history.ts";
import { SORT_PACE, SORT_PAUSE_MS } from "../ui/hand-order.ts";
import { hud, motionOf, nameOf } from "../ui/hud.ts";
import type { Geometry, Insets } from "../ui/layout/frame.ts";
import { atPlace, layout, TILE_W } from "../ui/layout/frame.ts";
import type { SetAlert } from "../ui/set-alert.ts";
import { setWords } from "../ui/set-alert.ts";
import { placeOf } from "../ui/sprites.ts";
import type { Frame } from "../ui/plan.ts";
import type { Screen } from "../ui/playback.ts";
import type { Cast, Step } from "../ui/stage.ts";
import { cast, pile, transition } from "../ui/stage.ts";
import type { Arrangement, Table } from "../ui/table.ts";
import { swipeTrade, withArranged, withTrade } from "../ui/table.ts";
import { TileLayer } from "../ui/tile-layer.ts";
import type { Trial, Tried } from "../ui/try-trump.ts";
import { nextTrial } from "../ui/try-trump.ts";
import type { Reading } from "../ui/viewport.ts";
import { ScreenWatch } from "../ui/viewport.ts";
import { BonesView } from "./bones-view.ts";
import { HandPress, keyOf } from "./hand-press.ts";
import { el, reducedMotion, shown } from "./dom.ts";
import { HudView } from "./hud-view.ts";
import type { Layers } from "./layers.ts";
import type { MenuActions } from "./menu-view.ts";
import { Menu } from "./menu-view.ts";
import type { PanelActions } from "./panel-view.ts";
import { PanelView } from "./panel-view.ts";
import type { SettingsActions } from "./settings-view.ts";
import { SettingsSheet } from "./settings-view.ts";
import type { Sounds } from "./sound.ts";
import { TEXTURES } from "./texture-files.ts";
import "./screens.css";
import "./set-alert.css";
import { SetAlertView } from "./set-alert-view.ts";
import { SignalInfo } from "./signal-info.ts";

/** The phases from the deal until trump is named, when a tap on your tile tries a trump (R-106). */
const TRYING: ReadonlySet<Table["phase"]> = new Set(["bidding", "widow", "contract"]);

export interface GameActions extends PanelActions, MenuActions, SettingsActions {}

/** How you arranged your tiles, with the hand it is for and whether trump was named when you chose it. */
interface Arranged extends Arrangement {
  readonly handNo: number;
  readonly trumped: boolean;
}

export class GameScreen implements Screen {
  readonly #root = el("div", "game off");
  readonly #sounds: Sounds;
  readonly #actions: GameActions;
  readonly #hud: HudView;
  readonly #tiles: TileLayer;
  readonly #panel: PanelView;
  readonly #bones: BonesView;
  readonly #setAlert: SetAlertView;
  readonly #menu: Menu;
  readonly #settings: SettingsSheet;
  /** Where the Hint's bot thinks. */
  readonly #thinker: Thinker;
  /** A Hint is being thought out. */
  #hinting = false;
  #hintTimer: ReturnType<typeof setTimeout> | undefined;
  readonly #probe = el("div", "insetProbe");
  readonly #watch = new ScreenWatch();
  /** A frame is booked to read the screen. */
  #watching = false;
  /** The game the table is laid out for: Texas 42 until a frame of another game it can draw comes. */
  #game: GameId = "t42";
  #geo: Geometry;
  #cast: Cast | null = null;
  #table: Table | null = null;
  #room: RoomInfo | null = null;
  /** The frame showing is the latest. */
  #frameLatest = false;
  /** Its moves may be made: the latest, and no move sent from it yet. */
  #latest = false;
  /** The game speed the last frame was shown at. */
  #speed = 1;
  /** Texas Moon: the tile swiped up to trade for the widow, shown traded until the trade is sent or the frame moves on. */
  #trade: Tile | null = null;
  readonly #hand: HandPress;
  /**
   * Your tiles' order as you dragged it (R-054) and the tiles you turned (R-055). Trump being named sorts and turns
   * the hand afresh, so what you chose in the bidding goes then; what you chose after holds to the end of the hand.
   */
  #arranged: Arranged | null = null;
  /** The run of taps trying trumps (R-106), so a tile shows both its trumps before no trumps. */
  #trial: Trial | null = null;

  constructor(parent: HTMLElement, actions: GameActions, sounds: Sounds, layers: Layers, thinker: Thinker) {
    this.#actions = actions;
    this.#sounds = sounds;
    this.#thinker = thinker;
    const hudLayer = el("div", "hud");
    const tileLayer = el("div", "tiles");
    const defs = el("div");
    defs.innerHTML = dominoDefs(TEXTURES);
    this.#root.append(defs, el("div", "felt"), hudLayer, tileLayer, this.#probe);
    parent.append(this.#root);
    const signalInfo = new SignalInfo(this.#root, layers);
    this.#hud = new HudView(hudLayer, () => {
      sounds.play("click");
      signalInfo.open();
    });
    this.#tiles = new TileLayer(tileLayer, sounds);
    this.#hand = new HandPress(
      {
        shown: () => (this.#table === null ? null : this.#shown()),
        cast: () => this.#cast,
        geo: () => this.#geo,
        arranged: () => this.#arranged,
        arrange: (change) => this.#arrange(change),
        slide: () => this.#slide(),
        unmark: () => this.#unmark(),
        shuffled: () => this.#sounds.play("shuffle"),
      },
      this.#tiles,
    );
    this.#panel = new PanelView(this.#root, actions, sounds);
    this.#panel.onPropose = (tried) => this.#propose(tried);
    this.#bones = new BonesView(this.#root, layers);
    this.#setAlert = new SetAlertView(this.#root);
    const items = { hint: () => this.#hint(), settings: () => this.#settings.open(this.#room) };
    this.#menu = new Menu(this.#root, actions, items, sounds, layers);
    this.#settings = new SettingsSheet(this.#root, actions, sounds, layers);
    this.#geo = this.#layOut(this.#read());
    tileLayer.addEventListener("click", (e) => this.#tapped(e.target));
    tileLayer.addEventListener("pointerdown", (e) => this.#hand.pressed(e));
    // A long press or a right click turns a tile: no menu or callout over it.
    tileLayer.addEventListener("contextmenu", (e) => e.preventDefault());
    // A swipe or a drag ends wherever the finger leaves the screen: a mouse is over the felt by then, a finger still on
    // the tile.
    this.#root.addEventListener("pointermove", (e) => this.#hand.moved(e));
    this.#root.addEventListener("pointerup", (e) => this.#released(e));
    this.#root.addEventListener("pointercancel", () => this.#hand.cancelled());
    this.#place();
    this.#watchScreen();
  }

  /**
   * Set on every change the app routes; the menu and the drawer close only when the screen comes or goes, not on each
   * move. A hidden screen leaves no layer open: the next press would only close it.
   */
  set visible(on: boolean) {
    if (on === !this.#root.classList.contains("off")) return;
    shown(this.#root, on);
    this.#menu.close();
    this.#settings.close();
    this.#bones.close();
    if (on) this.#menu.refresh();
  }

  /** Forgets what is drawn: the next frame is drawn fresh (a new game, or after the view went away). */
  reset(): void {
    this.#cast = null;
    this.#table = null;
    this.#trade = null;
    this.#arranged = null;
    this.#hand.reset();
    this.#panel.reset();
    this.#bones.close();
    this.#unmark();
  }

  setRoom(room: RoomInfo | null): void {
    this.#room = room;
    this.#redraw();
  }

  /** A sent move was refused: the card and the tiles may be used again. */
  unlock(): void {
    this.#latest = this.#frameLatest;
    this.#panel.unlock();
    this.#hintable();
  }

  show(frame: Frame, speed: number, latest: boolean, quiet: boolean): number {
    const table = frame.table;
    const was = this.#table;
    const sorting = was !== null && was.handNo === table.handNo && was.contract === null && table.contract !== null;
    if (table.game !== this.#game) {
      this.#game = table.game;
      this.#cast = null;
      this.#relayout(this.#read());
    }
    this.#table = table;
    this.#frameLatest = latest;
    this.#latest = latest;
    this.#speed = speed;
    this.#keepTrade(table);
    this.#keepArranged(table);
    this.#unmark();
    // Trump named: the hand sorts itself slowly enough to follow, after a moment to see the trump (R-054).
    const pace = sorting ? speed * SORT_PACE : speed;
    const ms = this.#move(this.#shown(), frame.event, pace, quiet, sorting ? SORT_PAUSE_MS * pace : 0);
    this.#hand.holdAgain();
    const drawn = Math.max(ms, this.#redraw(true, motionOf(frame.event, speed, quiet)));
    this.#setAlert.cancel();
    if (frame.alert !== undefined && !quiet) this.#alertWhenLanded(table, frame.alert, frame.ms / speed);
    return drawn;
  }

  /**
   * The set alert (R-096), once the tile that set the bidder has landed (yours may still be on its way from your hand),
   * for what is left of the frame's `ms`: the tile pops, with who is set just above it.
   */
  #alertWhenLanded(table: Table, alert: SetAlert, ms: number): void {
    const id = this.#cast?.ids.get(alert.tile);
    const tile = id === undefined ? null : this.#tiles.element(id);
    if (tile === null) return;
    const ends = performance.now() + ms;
    this.#setAlert.whenStill(tile, () => this.#alerted(table, alert, tile, ends - performance.now()));
  }

  #alerted(table: Table, alert: SetAlert, tile: HTMLElement, ms: number): void {
    if (ms <= 0) return;
    this.#setAlert.pop(tile, ms);
    const spot = atPlace(this.#geo.spots, placeOf(alert.by, table));
    const above = { x: spot.x, y: spot.y - (TILE_W * this.#geo.played * 1.35) / 2 - 6 };
    const name = nameOf(alert.bidder, table.seat, this.#room?.seats[alert.bidder]);
    this.#setAlert.show(above, setWords(alert, name), !alert.yours, ms);
  }

  outdated(): void {
    this.#frameLatest = false;
    this.#latest = false;
    this.#panel.outdated();
    this.#hintable();
  }

  /**
   * The menu's Hint: marks the tile the bot would play for you, or the bid, trump or answer on the card, once it has
   * thought, if the table is still the one it was asked for.
   */
  #hint(): void {
    // One at a time: each is a long think in a hand's first tricks, ahead of the bots' own on the one worker.
    if (this.#hinting) return;
    this.#hinting = true;
    const table = this.#table;
    askHint(table, this.#latest, this.#thinker, (action) => {
      this.#hinting = false;
      if (action !== null && this.#table === table && this.#latest) this.#mark(action);
    });
  }

  #mark(action: Action): void {
    if (action.type !== "play" && action.type !== "swap") {
      this.#panel.hint(action);
      return;
    }
    const id = this.#cast?.ids.get(action.tile);
    if (id === undefined) return;
    this.#tiles.mark(id);
    clearTimeout(this.#hintTimer);
    this.#hintTimer = setTimeout(() => this.#unmark(), HINT_MS);
  }

  #unmark(): void {
    clearTimeout(this.#hintTimer);
    this.#tiles.mark(null);
  }

  /** Hint works only on your move, on the latest frame. */
  #hintable(): void {
    this.#menu.canHint(canHint(this.#table, this.#latest));
  }

  /**
   * Moves the tiles to the table: from the pile when the first frame shown is a deal, else from what is drawn. Quiet:
   * with no sound cues. Pause: how long (at `speed`) the moves wait before they start.
   */
  #move(table: Table, event: GameEvent | null, speed: number, quiet: boolean, pause: number): number {
    if (this.#cast === null) {
      if (event?.type !== "dealt") {
        this.#cast = cast(table, this.#geo);
        this.#tiles.place(this.#cast);
        return 0;
      }
      this.#cast = pile(table, this.#geo);
      this.#tiles.place(this.#cast);
    }
    const next = transition(this.#cast, table, this.#geo);
    this.#cast = next.cast;
    const steps = pause === 0 ? next.steps : paused(next.steps, pause);
    const cues = quiet ? [] : cuesFor(event, table, next.cast, steps);
    return this.#tiles.run(steps, speed, reducedMotion(), cues);
  }

  /**
   * fresh: a new frame is showing. motion: the speed to move a bid that just landed (HudView.draw). Answers how long the
   * HUD moves, in milliseconds.
   */
  #redraw(fresh = false, motion: number | null = null): number {
    const table = this.#table;
    if (table === null) return 0;
    const moving = this.#hud.draw(hud(this.#shown(), this.#room), historyStrips(table, this.#geo.history), motion);
    this.#panel.propose(this.#shown().tried ?? null);
    this.#panel.draw(table, this.#room, this.#latest, fresh);
    this.#bones.draw(table);
    this.#hintable();
    return moving;
  }

  #tapped(target: EventTarget | null): void {
    if (this.#hand.justLetGo) return;
    const table = this.#table;
    const key = keyOf(this.#cast, this.#tiles.idOf(target));
    if (table === null || key === null) return;
    const mine = this.#tappable(key);
    if (mine === undefined || this.#tryTrump(table, mine)) return;
    const legal = this.#latest && table.legal.some((a) => a.type === "play" && a.tile === mine);
    if (legal && this.#actions.act({ type: "play", tile: mine })) {
      this.#latest = false;
      this.#unmark();
      this.#hintable();
      return;
    }
    if (table.phase === "play") this.#sounds.play("invalid");
  }

  /** The tile keyed `key` as shown, if a tap may try it as trump: yours, or in Texas Moon the widow on the table. */
  #tappable(key: string): Tile | undefined {
    const shown = this.#shown();
    if (shown.game === "moon" && shown.widow === key) return shown.widow;
    return shown.hand.find((t) => t === key);
  }

  /**
   * From the deal until trump is named, a tap on your tile sorts your hand under the next trump it tries (R-106): its
   * cycle from the start, or the next in it when the tile is a trump under the one being tried. Trump named drops it.
   */
  #tryTrump(table: Table, tile: Tile): boolean {
    if (table.contract !== null || !TRYING.has(table.phase)) return false;
    const now = this.#shown().tried ?? null;
    const known = now === null || this.#trial?.tried === now ? this.#trial : { tried: now, tile: null, seen: [now] };
    const trial = nextTrial(tile, now === null ? null : known);
    this.#trial = trial;
    this.#arrange({ order: null, turned: [], tried: trial.tried });
    this.#slide(SORT_PACE);
    this.#panel.propose(trial.tried);
    return true;
  }

  /** A trump selected on the trump card: your hand sorts as if you'd tried it with a tap. */
  #propose(tried: Tried): void {
    this.#trial = { tried, tile: null, seen: [tried] };
    this.#arrange({ order: null, turned: [], tried });
    this.#slide(SORT_PACE);
  }

  /** Your tiles arranged with `change`, for the hand showing. */
  #arrange(change: Partial<Arrangement>): void {
    const table = this.#table;
    if (table === null) return;
    const was: Arrangement = this.#arranged ?? { order: null, turned: [] };
    this.#arranged = { ...was, ...change, handNo: table.handNo, trumped: table.contract !== null };
  }

  /**
   * The tiles slide to the table as drawn now, with no sound: a drag or a trade being chosen moved them, or a trump
   * being tried sorted them (at the sort's pace).
   */
  #slide(pace = 1): void {
    if (this.#cast === null) return;
    const next = transition(this.#cast, this.#shown(), this.#geo);
    this.#cast = next.cast;
    this.#tiles.run(next.steps, this.#speed * pace, reducedMotion(), []);
    // The widow spot's word follows the tile in it while a trade is chosen (John): Discard for one swiped down.
    if (this.#table?.phase === "widow") this.#redraw();
  }

  /** A new frame keeps the trade being chosen only while it still offers that trade. */
  #keepTrade(table: Table): void {
    if (this.#trade !== null && withTrade(table, this.#trade) === table) this.#chooseTrade(null);
  }

  /** A new frame keeps the order you chose only for its hand, and one chosen in the bidding only until trump. */
  #keepArranged(table: Table): void {
    const kept = this.#arranged;
    if (kept === null) return;
    if (kept.handNo !== table.handNo || kept.trumped !== (table.contract !== null)) this.#arranged = null;
  }

  /** The table as drawn: the frame, with the trade being chosen and your tiles in the order you chose. */
  #shown(): Table {
    if (this.#table === null) throw new Error("no table showing");
    return withArranged(withTrade(this.#table, this.#trade), this.#arranged);
  }

  #chooseTrade(tile: Tile | null): void {
    this.#trade = tile;
    this.#panel.trade(tile);
  }

  /**
   * A swipe up on one of your tiles while you may trade for the widow: that tile trades places with the widow, or
   * swiping the widow's tile back takes the trade back.
   */
  #released(e: PointerEvent): void {
    const key = this.#hand.released(e);
    const table = this.#table;
    if (key === null || table === null || this.#cast === null || !this.#latest) return;
    const tile = swipeTrade(table, key);
    if (tile === undefined) return;
    this.#sounds.play("click");
    this.#chooseTrade(tile);
    this.#slide();
  }

  /**
   * The table is laid out again whenever the screen's size or safe areas change (R-014, ui/viewport.ts). Each of
   * these says they may have: the table's own box changing size (it covers the screen), the inset probe's padding
   * changing, a resize, a turn of the phone (which may move the insets with no resize), the page coming back.
   */
  #watchScreen(): void {
    const changed = (): void => this.#changed();
    const observer = new ResizeObserver(changed);
    observer.observe(this.#root);
    observer.observe(this.#probe, { box: "border-box" });
    addEventListener("resize", changed);
    // Safari before 16.4 has no screen.orientation; its resize and the observers still say most changes.
    if ("orientation" in screen) screen.orientation.addEventListener("change", changed);
    visualViewport?.addEventListener("resize", changed);
    addEventListener("pageshow", changed);
    document.addEventListener("visibilitychange", changed);
  }

  /** Reads the screen every frame until the readings hold still, laying the table out for each new one. */
  #changed(): void {
    this.#watch.poke();
    if (this.#watching) return;
    this.#watching = true;
    requestAnimationFrame(() => this.#frame());
  }

  #frame(): void {
    const reading = this.#read();
    const verdict = this.#watch.frame(reading);
    if (verdict.relayout) this.#relayout(reading);
    if (verdict.done) this.#watching = false;
    else requestAnimationFrame(() => this.#frame());
  }

  /** The screen's size (the table's own box: it covers the screen) and safe areas, from the probe's padding. */
  #read(): Reading {
    const style = getComputedStyle(this.#probe);
    const px = (v: string): number => Number.parseFloat(v) || 0;
    const insets: Insets = {
      top: px(style.paddingTop),
      right: px(style.paddingRight),
      bottom: px(style.paddingBottom),
      left: px(style.paddingLeft),
    };
    return { w: this.#root.clientWidth || innerWidth, h: this.#root.clientHeight || innerHeight, insets };
  }

  #layOut(reading: Reading): Geometry {
    this.#watch.frame(reading);
    return layout(reading.w, reading.h, reading.insets, boardOf(this.#game));
  }

  /**
   * Everything placed from the new geometry: the HUD, the card, the BONES button and drawer, the menu and its sheets
   * (open or not), and the tiles. The tiles are drawn at once where the frame showing leaves them on the new layout:
   * a tile part way along a move was crossing the old shape of the screen, so it lands rather than finish that path.
   * Playback keeps its own clock, so the next frame comes when it would have.
   */
  #relayout(reading: Reading): void {
    this.#geo = layout(reading.w, reading.h, reading.insets, boardOf(this.#game));
    this.#place();
    if (this.#table !== null && this.#cast !== null) {
      this.#cast = cast(this.#shown(), this.#geo);
      this.#tiles.place(this.#cast);
      this.#hand.holdAgain();
    }
    this.#redraw();
  }

  #place(): void {
    this.#hud.place(this.#geo);
    this.#panel.place(this.#geo, boardOf(this.#game).tricks);
    this.#bones.place(this.#geo);
    this.#menu.place(this.#geo);
  }
}

/** The steps with the first one's moves each waiting `pause` longer before they start. */
function paused(steps: readonly Step[], pause: number): Step[] {
  return steps.map((step, i) => (i === 0 ? step.map((m) => ({ ...m, delay: m.delay + pause })) : step));
}
