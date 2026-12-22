// The first screen: a new game against bots, back to the stored game, or a room to play online (make one or join one
// by its code). New Game, and Create Game in the online form, spread the logo into the three games' logos to choose
// from, and the buttons turn over into Game Settings, Start (or Create) and Back (game-pick.ts; John, 2026-12-04).
// Game Settings opens the house rules (R-029) on the same screen: the logos and sunburst slide up, the rules lie under
// them, and the buttons turn over into Save and Cancel (John, 2026-12-05). The chosen game and its rules are kept
// (rules-card.ts). They and
// the player's name are kept. Quiet About and Check for Updates links sit under the buttons (E7), and John's living
// sunburst turns behind the logo (G1).

import logo from "../../../assets/images/home-logo.png";
import type { GameId, Options } from "../../engine/games.ts";
import { JOIN_CODE_LENGTH, JOIN_CODE_PATTERN, NAME_MAX } from "../../protocol/parse.ts";
import type { KeyValue } from "../net/local-store.ts";
import { readKey, writeKey } from "../net/local-store.ts";
import { LANDING, landingMs, linksAt } from "../ui/splash.ts";
import { stacked } from "../ui/game-pick.ts";
import { AboutCard } from "./about-card.ts";
import { BurstView } from "./burst-view.ts";
import { button, el, shown } from "./dom.ts";
import { GamePick, settle, turnOver, turnOverMs } from "./game-pick.ts";
import type { Layers } from "./layers.ts";
import { RulesCard } from "./rules-card.ts";
import type { Sounds } from "./sound.ts";
import type { SplashTarget } from "./splash-view.ts";
import type { UpdateResult } from "./update-check.ts";
import { updateButton } from "./update-check.ts";
import { offers3d, seen3d, table3dHref } from "./table3d-link.ts";
import "./home.css";

export interface HomeActions {
  newGame(game: GameId, options: Options): void; // solo game vs bots
  resume(): void; // back to the stored solo game
  create(name: string, game: GameId, options: Options): void; // online room
  join(code: string, name: string): void;
  cancel(): void; // gives up a create or join still waiting
  tournament(): void; // the tournament you play in (R-103)
  checkForUpdate(): Promise<UpdateResult>;
  /** The build's version stamp, and the version number people read, for About. */
  readonly version: string;
  readonly label: string;
}

const NAME_KEY = "tx42.name";

type Mode = "solo" | "online";

/** The buttons showing: the main ones, the online form, the game choice's, or Game Settings' (Save, Cancel). */
type View = "main" | "online" | "pick" | "settings";

/** How long the logos take to slide up for Game Settings, and back, in ms: slow and gentle (John: no dizziness). */
const LIFT_MS = 700;
/** The logos slide up this share of the way to the top of the screen, not all of it (John, 2026-12-05). */
const LIFT_SHARE = 0.55;

/** The name trimmed, or null when it is empty or too long. */
function cleanName(text: string): string | null {
  const name = text.trim();
  return name.length > 0 && name.length <= NAME_MAX ? name : null;
}

function textField(className: string, placeholder: string, maxLength: number): HTMLInputElement {
  const input = el("input", `field ${className}`);
  input.type = "text";
  input.placeholder = placeholder;
  input.setAttribute("aria-label", placeholder);
  input.maxLength = maxLength;
  input.autocomplete = "off";
  input.spellcheck = false;
  return input;
}

export class HomeScreen {
  readonly #layer = el("div", "home off");
  readonly #main = el("div", "view");
  readonly #online = el("div", "view off");
  readonly #pick = el("div", "view off");
  /** Game Settings' buttons: Cancel and Save on one line (John, 2026-12-05). */
  readonly #settingsView = el("div", "view sideBySide off");
  /** Game Settings' rules, laid out under the lifted logos. */
  readonly #rulesPanel = el("div", "homeRules off");
  readonly #games = new GamePick((game) => this.#choose(game));
  #at: View = "main";
  readonly #tag3d = el("span", "newTag hover", "New 3-D");
  /** Where New Game or Create Game was tapped: Back from the game choice returns there. */
  #pickFrom: View = "main";
  readonly #pickGo = button("Start", "go", () => this.#tap(() => this.#rules.start()));
  #turning: ReturnType<typeof setTimeout> | undefined;
  readonly #name = textField("name", "Your name", NAME_MAX);
  readonly #code = textField("code", "Code", JOIN_CODE_LENGTH);
  readonly #actions: HomeActions;
  readonly #storage: KeyValue;
  readonly #sounds: Sounds;
  readonly #resume: HTMLButtonElement;
  readonly #create: HTMLButtonElement;
  readonly #join: HTMLButtonElement;
  readonly #rules: RulesCard;
  readonly #about: AboutCard;
  readonly #logo = el("img", "logo");
  readonly #burst = new BurstView((canvas) => {
    const box = this.#logo.getBoundingClientRect();
    return { x: box.left + box.width / 2 - canvas.left, y: box.top + box.height / 2 - canvas.top };
  });
  #mode: Mode = "solo";
  /** A create or join was sent: its buttons wait for reset() or hide(). */
  #busy = false;

  constructor(root: HTMLElement, actions: HomeActions, storage: KeyValue, sounds: Sounds, layers: Layers) {
    this.#actions = actions;
    this.#storage = storage;
    this.#sounds = sounds;
    this.#resume = button("Resume", "blue", () => this.#tap(() => actions.resume()));
    this.#create = button("Create Game", "go", () => this.#openPick("online"));
    this.#join = button("Join", "blue", () => this.#joinTapped());
    this.#rules = new RulesCard(storage, sounds, { go: (game, options) => this.#go(game, options) }, layers);
    this.#about = new AboutCard(actions.label, actions.version, layers);
    this.#logo.src = logo;
    this.#logo.alt = "Texas Dominoes";
    const stage = el("div", "stage");
    stage.append(this.#main, this.#online, this.#pick, this.#settingsView);
    const body = el("div", "homeBody");
    body.append(this.#logo, stage);
    this.#buildMain();
    this.#buildOnline();
    this.#buildPick();
    const over = [this.#games.node, this.#rulesPanel, ...this.#rules.nodes, this.#about.scrim, this.#about.card];
    this.#layer.append(this.#burst.canvas, body, ...over);
    root.append(this.#layer);
  }

  /** Makes it visible; the Resume button shows only if canResume. */
  show(canResume: boolean): void {
    shown(this.#resume, canResume);
    // Called on every change while an entry waits: once shown, the online form and its rules card stay as they are.
    if (!this.#layer.classList.contains("off")) return;
    this.#unpick();
    this.#show("main");
    this.#rules.close();
    this.#busy = false;
    this.#refresh();
    // Settle the hidden layer's insides first, so only the layer itself fades in.
    void this.#layer.offsetHeight;
    shown(this.#layer, true);
    this.#burst.start();
  }

  hide(): void {
    shown(this.#layer, false);
    this.#burst.stop();
    // A hidden screen leaves no layer open: the next press would only close it.
    this.#rules.close();
    this.#about.close();
    this.#unpick();
    this.reset();
  }

  /**
   * For the loading screen (splash-view.ts): the logo, sunburst and buttons wait until it hands over; then the
   * sunburst fades in and the buttons rise from below the screen into place, one after another (John, 2026-12-04).
   */
  intro(): SplashTarget {
    this.#layer.classList.add("intro");
    return { logo: () => this.#logo.getBoundingClientRect(), land: () => this.#land() };
  }

  #land(): void {
    // The buttons rise; the links after them fade in.
    const style = this.#layer.style;
    style.setProperty("--burst-in", `${LANDING.burstMs}ms`);
    style.setProperty("--rise", `${LANDING.riseMs}ms`);
    style.setProperty("--links-in", `${LANDING.linksMs}ms`);
    // Each shown button rises after the one above it, however many there are (Resume, New Game, Multiplayer,
    // Tournament: John, 2026-12-16, "make sure that they all come onto the screen the same way").
    const rising = [...this.#main.children].filter(
      (b): b is HTMLElement => b instanceof HTMLElement && b.classList.contains("btn") && b.offsetParent !== null,
    );
    rising.forEach((b, k) => (b.style.transitionDelay = `${LANDING.staggerMs * k}ms`));
    style.setProperty("--links-at", `${linksAt(LANDING, rising.length)}ms`);
    // Settle the waiting places first, so the change below runs as transitions.
    void this.#layer.offsetHeight;
    this.#layer.classList.replace("intro", "landing");
    this.#burst.burstIn();
    setTimeout(
      () => {
        this.#layer.classList.remove("landing");
        rising.forEach((b) => (b.style.transitionDelay = ""));
      },
      landingMs(LANDING, rising.length) + 100,
    );
  }

  /** Re-enables the buttons after a failed create/join (the app calls it when an error arrives). */
  reset(): void {
    this.#busy = false;
    this.#refresh();
  }

  #buildMain(): void {
    const newGame = button("New Game", "go", () => this.#openPick("solo"));
    const multiplayer = button("Multiplayer", "nello", () => this.#tap(() => this.#show("online")));
    const tournament = button("Tournament", "blue", () => this.#tap(() => this.#actions.tournament()));
    const about = button("About", "link", () => this.#tap(() => this.#about.open()));
    const links = el("div", "homeLinks");
    links.append(
      about,
      el("span", "dot", "·"),
      updateButton("link", () => this.#actions.checkForUpdate(), this.#sounds),
    );
    // Resume on top (John): with no game to resume, its hidden box leaves the space above the buttons, not between.
    // John's 3D table (2026-12-16), on the 3-D UI copy: its own page for now, until it draws the real Texas 42 game.
    const table3d = button("3D Table", "blue", () => this.#tap(() => location.assign(table3dLink(document))));
    this.#main.append(this.#resume, newGame, multiplayer, tournament, table3d, links);
  }

  #buildOnline(): void {
    this.#name.setAttribute("autocomplete", "nickname");
    this.#name.value = readKey(this.#storage, NAME_KEY) ?? "";
    this.#name.addEventListener("input", () => {
      writeKey(this.#storage, NAME_KEY, this.#name.value);
      this.#refresh();
    });
    this.#code.autocapitalize = "characters";
    this.#code.addEventListener("input", () => {
      const at = this.#code.selectionStart;
      this.#code.value = this.#code.value.toUpperCase();
      if (at !== null) this.#code.setSelectionRange(at, at);
      this.#refresh();
    });
    const joinRow = el("div", "pair");
    joinRow.append(this.#code, this.#join);
    const back = button("Back", "plain", () => this.#tap(() => this.#back()));
    this.#online.append(this.#name, this.#create, joinRow, back);
  }

  #tap(then: () => void): void {
    this.#sounds.play("click");
    then();
  }

  /** Back to the main buttons, giving up a create or join that is still waiting. */
  #back(): void {
    if (this.#busy) this.#actions.cancel();
    this.reset();
    this.#show("main");
  }

  #show(view: View): void {
    this.#at = view;
    this.#paintTag3d();
    shown(this.#main, view === "main");
    shown(this.#online, view === "online");
    shown(this.#pick, view === "pick");
    shown(this.#settingsView, view === "settings");
  }

  /** The game choice's buttons, in the places of those before them: Game Settings, Start or Create, then Back. */
  #buildPick(): void {
    const settings = button("Game Settings", "blue tagged", () => this.#tap(() => this.#openSettings()));
    this.#tag3d.setAttribute("aria-hidden", "true");
    settings.append(this.#tag3d);
    const back = button("Back", "plain", () => this.#tap(() => this.#closePick()));
    this.#pick.append(settings, this.#pickGo, back);
    const save = button("Save", "go", () => this.#tap(() => this.#closeSettings(true)));
    const cancel = button("Cancel", "plain", () => this.#tap(() => this.#closeSettings(false)));
    this.#settingsView.append(cancel, save);
  }

  /** Game Settings: the logos and sunburst slide up, the rules lie under them, the buttons turn into Save and Cancel. */
  #openSettings(): void {
    if (this.#at !== "pick") return;
    const layer = this.#layer.getBoundingClientRect();
    const row = this.#games.rowSpan();
    // As high as the home screen's own padding allows (under the clock it keeps clear of it).
    const body = this.#logo.parentElement;
    const top = (body === null ? 16 : Number.parseFloat(getComputedStyle(body).paddingTop) || 16) + 6;
    // On a phone on its side the logos stay stacked on the left and the rules go in the buttons' column on the right.
    const side = stacked(layer.width, layer.height);
    const lift = side ? 0 : (top - row.top) * LIFT_SHARE;
    // Save and Cancel go to the bottom of the screen, leaving the rules the room between (measured before moving).
    const bottomPad = body === null ? 16 : Number.parseFloat(getComputedStyle(body).paddingBottom) || 16;
    const buttons = this.#settingsView.getBoundingClientRect();
    const drop = Math.max(0, layer.bottom - bottomPad - buttons.bottom);
    this.#layer.style.setProperty("--lift", `${lift}px`);
    this.#layer.style.setProperty("--drop", `${drop}px`);
    this.#layer.style.setProperty("--lift-ms", `${LIFT_MS}ms`);
    this.#layer.classList.add("lifted");
    // The row's place is in the layer's terms, as the panel's is.
    const panel = this.#rulesPanel.style;
    const stage = this.#settingsView.parentElement?.getBoundingClientRect();
    if (side && stage !== undefined) {
      panel.top = `${top}px`;
      panel.left = `${stage.left - layer.left}px`;
      panel.right = "auto";
      panel.width = `${stage.width}px`;
    } else {
      panel.top = `${row.bottom + lift + 12}px`;
      panel.left = "";
      panel.right = "";
      panel.width = "";
    }
    panel.bottom = `${layer.bottom - (buttons.top + drop) + 10}px`;
    this.#fillRules();
    this.#rulesPanel.scrollTop = 0;
    shown(this.#rulesPanel, true);
    this.#turnTo("settings");
  }

  /** Save keeps the changed rules, Cancel puts back the old; the logos slide down and the buttons turn back. */
  #closeSettings(save: boolean): void {
    if (this.#at !== "settings") return;
    if (save) this.#rules.endEdit();
    else this.#rules.cancelEdit();
    this.#layer.classList.remove("lifted");
    shown(this.#rulesPanel, false);
    this.#turnTo("pick");
  }

  /** The chosen game's rules, in the panel. */
  #fillRules(): void {
    this.#rulesPanel.replaceChildren(...this.#rules.editRows());
  }

  /**
   * New Game (solo) or Create Game (online): the logo spreads into the three games' logos, and the buttons turn over
   * into the game choice's, with Start or Create.
   */
  #openPick(mode: Mode): void {
    const view: View = mode === "solo" ? "main" : "online";
    if (this.#at !== view) return;
    this.#sounds.play("click");
    this.#mode = mode;
    this.#pickFrom = view;
    this.#pickGo.textContent = mode === "solo" ? "Start" : "Create";
    this.#refresh();
    this.#games.paint(this.#rules.game);
    // The logos lie over the home screen, not in its scrolling body: scrolled down (a short screen), they'd start
    // above the top of the screen.
    this.#logo.parentElement?.scrollTo({ top: 0 });
    const layer = this.#layer.getBoundingClientRect();
    const logo = this.#logo.getBoundingClientRect();
    const from = { left: logo.left - layer.left, top: logo.top - layer.top, width: logo.width, height: logo.height };
    this.#logo.style.visibility = "hidden";
    this.#games.spread(from, layer.width, layer.height);
    this.#turnTo("pick");
  }

  /** Back: the logos fold into the home logo again, and the buttons turn back. */
  #closePick(): void {
    if (this.#at !== "pick") return;
    this.#turnTo(this.#pickFrom);
    this.#games.fold(() => {
      this.#logo.style.visibility = "";
    });
  }

  /** The New 3-D tag shows by Game Settings while Texas 42 is chosen and 3D has never been (R-200). */
  #paintTag3d(): void {
    this.#tag3d.hidden = !offers3d(this.#rules.game) || seen3d(this.#storage);
  }

  #choose(game: GameId): void {
    this.#rules.choose(game);
    this.#paintTag3d();
    this.#games.paint(game);
    // Game Settings open: the rules shown are the newly chosen game's.
    if (this.#at === "settings") this.#fillRules();
  }

  /** Back to the main buttons and the home logo at once (the screen shows again, or hides). */
  #unpick(): void {
    if (this.#at === "settings") this.#rules.endEdit();
    this.#layer.classList.remove("lifted");
    shown(this.#rulesPanel, false);
    this.#games.hide();
    this.#logo.style.visibility = "";
    this.#layer.classList.remove("turning");
  }

  /** Turns the showing buttons over into `view`'s; the old set stays drawn until its buttons have turned away. */
  #turnTo(view: View): void {
    const leaving = [...this.#viewNode(this.#at).children];
    const coming = [...this.#viewNode(view).children];
    const ms = turnOverMs(Math.max(leaving.length, coming.length));
    this.#layer.style.setProperty("--turn-ms", `${ms}ms`);
    this.#layer.classList.add("turning");
    this.#show(view);
    turnOver(leaving, coming);
    clearTimeout(this.#turning);
    this.#turning = setTimeout(() => {
      this.#layer.classList.remove("turning");
      // The old set is hidden now: its turn, held at its end, can go.
      settle(leaving);
    }, ms + 50);
  }

  #viewNode(view: View): HTMLElement {
    const nodes: { readonly [Name in View]: HTMLElement } = {
      main: this.#main,
      online: this.#online,
      pick: this.#pick,
      settings: this.#settingsView,
    };
    return nodes[view];
  }

  #refresh(): void {
    const named = cleanName(this.#name.value) !== null;
    this.#create.disabled = this.#busy || !named;
    this.#join.disabled = this.#busy || !named || !JOIN_CODE_PATTERN.test(this.#code.value.trim());
    // Only an online create waits on the server; a solo game can always start.
    const waiting = this.#busy && this.#mode === "online";
    this.#rules.lock(waiting);
    this.#pickGo.disabled = waiting;
  }

  #go(game: GameId, options: Options): void {
    if (this.#mode === "solo") {
      this.#actions.newGame(game, options);
      return;
    }
    const name = cleanName(this.#name.value);
    if (name === null || this.#busy) return;
    this.#busy = true;
    this.#refresh();
    this.#actions.create(name, game, options);
  }

  #joinTapped(): void {
    this.#sounds.play("click");
    const name = cleanName(this.#name.value);
    const code = this.#code.value.trim().toUpperCase();
    if (name === null || !JOIN_CODE_PATTERN.test(code) || this.#busy) return;
    this.#busy = true;
    this.#refresh();
    this.#actions.join(code, name);
  }
}

/** The 3D table page's address, for this page's version. */
function table3dLink(page: Document): string {
  return table3dHref(page.querySelector('meta[name="tx42-label"]')?.getAttribute("content") ?? "");
}
