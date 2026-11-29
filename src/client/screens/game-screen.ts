// The table: felt, the 28 tiles, the HUD, the choice card, the BONES drawer and the menu. Playback hands it one frame
// at a time (ui/playback.ts); it moves the tiles to the frame, redraws what is around them and plays the frame's sound.
// Tapping one of your tiles plays it when that is a legal move.

import { teamOf } from "../../engine/seats.ts";
import type { GameEvent } from "../../engine/t42/state.ts";
import type { RoomInfo } from "../../protocol/messages.ts";
import { DOMINO_DEFS } from "../ui/domino.ts";
import { hud } from "../ui/hud.ts";
import type { Geometry, Insets } from "../ui/layout.ts";
import { layout } from "../ui/layout.ts";
import type { Frame } from "../ui/plan.ts";
import type { Screen } from "../ui/playback.ts";
import type { Cast } from "../ui/stage.ts";
import { cast, pile, transition } from "../ui/stage.ts";
import type { Table } from "../ui/table.ts";
import { TileLayer } from "../ui/tile-layer.ts";
import type { Reading } from "../ui/viewport.ts";
import { ScreenWatch } from "../ui/viewport.ts";
import { BonesView } from "./bones-view.ts";
import { button, el, placeAt, reducedMotion, shown } from "./dom.ts";
import { HudView } from "./hud-view.ts";
import type { Layer, Layers } from "./layers.ts";
import type { PanelActions } from "./panel-view.ts";
import { PanelView } from "./panel-view.ts";
import type { Sounds } from "./sound.ts";
import "./screens.css";

export interface GameActions extends PanelActions {
  /** Leaving asks first (an online game: the seat goes to a bot). */
  readonly confirmExit: boolean;
}

/** Frames played faster than this make no sound: catching up would only clatter. */
const QUIET_SPEED = 1.5;

export class GameScreen implements Screen {
  readonly #root = el("div", "game off");
  readonly #sounds: Sounds;
  readonly #actions: GameActions;
  readonly #hud: HudView;
  readonly #tiles: TileLayer;
  readonly #panel: PanelView;
  readonly #bones: BonesView;
  readonly #menu: Menu;
  readonly #probe = el("div", "insetProbe");
  readonly #watch = new ScreenWatch();
  /** A frame is booked to read the screen. */
  #watching = false;
  #geo: Geometry;
  #cast: Cast | null = null;
  #table: Table | null = null;
  #room: RoomInfo | null = null;
  /** The frame showing is the latest. */
  #frameLatest = false;
  /** Its moves may be made: the latest, and no move sent from it yet. */
  #latest = false;

  constructor(parent: HTMLElement, actions: GameActions, sounds: Sounds, layers: Layers) {
    this.#actions = actions;
    this.#sounds = sounds;
    const hudLayer = el("div", "hud");
    const tileLayer = el("div", "tiles");
    const defs = el("div");
    defs.innerHTML = DOMINO_DEFS;
    this.#root.append(defs, el("div", "felt"), hudLayer, tileLayer, this.#probe);
    parent.append(this.#root);
    this.#hud = new HudView(hudLayer);
    this.#tiles = new TileLayer(tileLayer);
    this.#panel = new PanelView(this.#root, actions, sounds);
    this.#bones = new BonesView(this.#root, layers);
    this.#menu = new Menu(this.#root, actions, sounds, layers);
    this.#geo = this.#layOut(this.#read());
    tileLayer.addEventListener("click", (e) => this.#tapped(e.target));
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
    this.#bones.close();
    if (on) this.#menu.refresh();
  }

  /** Forgets what is drawn: the next frame is drawn fresh (a new game, or after the view went away). */
  reset(): void {
    this.#cast = null;
    this.#table = null;
    this.#panel.reset();
    this.#bones.close();
  }

  setRoom(room: RoomInfo | null): void {
    this.#room = room;
    this.#redraw();
  }

  /** A sent move was refused: the card and the tiles may be used again. */
  unlock(): void {
    this.#latest = this.#frameLatest;
    this.#panel.unlock();
  }

  show(frame: Frame, speed: number, latest: boolean): number {
    const table = frame.table;
    this.#table = table;
    this.#frameLatest = latest;
    this.#latest = latest;
    const ms = this.#move(table, frame.event, speed);
    this.#redraw(true);
    if (speed <= QUIET_SPEED) this.#sound(frame.event, table, ms);
    return ms;
  }

  outdated(): void {
    this.#frameLatest = false;
    this.#latest = false;
    this.#panel.outdated();
  }

  /** Moves the tiles to the table: from the pile when the first frame shown is a deal, else from what is drawn. */
  #move(table: Table, event: GameEvent | null, speed: number): number {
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
    return this.#tiles.run(next.steps, speed, reducedMotion());
  }

  /** fresh: a new frame is showing. */
  #redraw(fresh = false): void {
    const table = this.#table;
    if (table === null) return;
    this.#hud.draw(hud(table, this.#room));
    this.#panel.draw(table, this.#room, this.#latest, fresh);
    this.#bones.draw(table);
  }

  #sound(event: GameEvent | null, table: Table, ms: number): void {
    switch (event?.type) {
      case "dealt":
        this.#sounds.play("shuffle");
        return;
      case "played":
        setTimeout(() => this.#sounds.landed(), ms);
        return;
      case "trickWon":
        this.#sounds.play("collect");
        return;
      case "gameEnded":
        this.#sounds.play(event.winner === teamOf(table.seat) ? "win" : "lose");
        return;
      default:
        return;
    }
  }

  #tapped(target: EventTarget | null): void {
    const table = this.#table;
    const id = this.#tiles.idOf(target);
    if (table === null || id === null || this.#cast === null) return;
    const key = [...this.#cast.ids].find(([, i]) => i === id)?.[0];
    const mine = table.hand.find((t) => t === key);
    if (mine === undefined) return;
    const legal = this.#latest && table.legal.some((a) => a.type === "play" && a.tile === mine);
    if (legal && this.#actions.act({ type: "play", tile: mine })) {
      this.#latest = false;
      return;
    }
    if (table.phase === "play") this.#sounds.play("invalid");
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
    return layout(reading.w, reading.h, reading.insets);
  }

  /**
   * Everything placed from the new geometry: the HUD, the card, the BONES button and drawer, the menu and its sheets
   * (open or not), and the tiles. The tiles are drawn at once where the frame showing leaves them on the new layout:
   * a tile part way along a move was crossing the old shape of the screen, so it lands rather than finish that path.
   * Playback keeps its own clock, so the next frame comes when it would have.
   */
  #relayout(reading: Reading): void {
    this.#geo = layout(reading.w, reading.h, reading.insets);
    this.#place();
    if (this.#table !== null && this.#cast !== null) {
      this.#cast = cast(this.#table, this.#geo);
      this.#tiles.place(this.#cast);
    }
  }

  #place(): void {
    this.#hud.place(this.#geo);
    this.#panel.place(this.#geo);
    this.#bones.place(this.#geo);
    this.#menu.place(this.#geo);
  }
}

/**
 * The ☰ Menu button (top left: the owner is left-handed) and its sheet: the way out, and sound on or off. Leaving an
 * online game asks first, on a card of its own in the sheet's place. Both are layers (layers.ts).
 */
class Menu {
  readonly #button: HTMLButtonElement;
  readonly #sheet = el("div", "menuSheet off");
  readonly #ask = el("div", "menuSheet off");
  readonly #exit: HTMLButtonElement;
  readonly #actions: GameActions;
  readonly #menu: Layer;
  readonly #asking: Layer;

  constructor(root: HTMLElement, actions: GameActions, sounds: Sounds, layers: Layers) {
    this.#button = button("☰ Menu", "menuBtn", () => {
      sounds.play("click");
      this.#menu.toggle();
    });
    const sound = button("", "plain", () => {
      sounds.on = !sounds.on;
      label();
      sounds.play("click");
    });
    const label = (): void => {
      sound.textContent = sounds.on ? "Sound: On" : "Sound: Off";
    };
    label();
    const leave = (): void => {
      this.close();
      actions.exit();
    };
    this.#actions = actions;
    this.#exit = button(actions.exitLabel, "plain", () => {
      sounds.play("click");
      if (actions.confirmExit) this.#asking.open();
      else leave();
    });
    this.#ask.append(
      el("div", "menuQ", "Leave this game? A bot takes your seat."),
      button("Leave", "no", leave),
      button("Stay", "plain", () => this.#asking.close()),
    );
    this.#sheet.append(this.#exit, sound);
    root.append(this.#button, this.#sheet, this.#ask);
    this.#menu = layers.add({
      parts: [this.#sheet],
      toggle: this.#button,
      dismissable: true,
      modal: false,
      show: (open) => shown(this.#sheet, open),
    });
    this.#asking = layers.add({
      parts: [this.#ask],
      dismissable: true,
      modal: false,
      show: (open) => shown(this.#ask, open),
    });
  }

  place(geo: Geometry): void {
    placeAt(this.#button, geo.menu);
    for (const card of [this.#sheet, this.#ask]) {
      card.style.left = `${geo.menu.x}px`;
      card.style.top = `${geo.menu.y + geo.menu.h + 6}px`;
    }
  }

  close(): void {
    this.#menu.close();
    this.#asking.close();
  }

  /** The way out is "Home" alone and "Leave" online. */
  refresh(): void {
    this.#exit.textContent = this.#actions.exitLabel;
  }
}
